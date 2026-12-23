#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Upgrade highway & trunk road geometries in:
  1) generate_tool/data/china-infra-places.js (tol = 0.008)
  2) generate_tool/data/sea-map-pack.js       (tol = 0.010)
using real OSRM GeoJSON routes fetched via `curl -sL` (bypassing macOS LibreSSL TLS issues).
Also upserts verified Datong & Hunyuan landmark POIs in china-infra-places.js.
"""

import concurrent.futures
import json
import math
import os
import re
import subprocess
import sys
import time
from typing import Dict, List, Optional, Sequence, Tuple

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TOOL_DIR = os.path.dirname(SCRIPT_DIR)
CHINA_INFRA_PATH = os.path.join(TOOL_DIR, "data", "china-infra-places.js")
SEA_PACK_PATH = os.path.join(TOOL_DIR, "data", "sea-map-pack.js")

OSRM_BASE = "https://router.project-osrm.org/route/v1/driving"

Coord = Tuple[float, float]


def haversine_km(a: Sequence[float], b: Sequence[float]) -> float:
    r = 6371.0
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dp = math.radians(b[1] - a[1])
    dl = math.radians(b[0] - a[0])
    x = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(x)))


def to_base36(n: int) -> str:
    if n == 0:
        return "0"
    neg = n < 0
    v = abs(n)
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = []
    while v > 0:
        v, rem = divmod(v, 36)
        out.append(digits[rem])
    s = "".join(reversed(out))
    return "-" + s if neg else s


def encode_delta_pts(pts: Sequence[Sequence[float]], scale: int = 1000) -> str:
    parts = []
    px, py = 0, 0
    for lng, lat in pts:
        ix = int(round(lng * scale))
        iy = int(round(lat * scale))
        dx = ix - px
        dy = iy - py
        if parts and dx == 0 and dy == 0:
            continue
        parts.append(f"{to_base36(dx)},{to_base36(dy)}")
        px, py = ix, iy
    return ";".join(parts)


def douglas_peucker(pts: Sequence[Coord], tol: float) -> List[Coord]:
    n = len(pts)
    if n <= 2:
        return list(pts)
    keep = [False] * n
    keep[0] = True
    keep[n - 1] = True
    stack = [(0, n - 1)]
    tol_sq = tol * tol

    while stack:
        i, j = stack.pop()
        if j - i <= 1:
            continue
        ax, ay = pts[i]
        bx, by = pts[j]
        dx = bx - ax
        dy = by - ay
        len_sq = dx * dx + dy * dy
        max_d_sq = -1.0
        max_k = -1

        for k in range(i + 1, j):
            px, py = pts[k]
            if len_sq <= 1e-18:
                d_sq = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = ((px - ax) * dx + (py - ay) * dy) / len_sq
                if t < 0.0:
                    qx, qy = ax, ay
                elif t > 1.0:
                    qx, qy = bx, by
                else:
                    qx, qy = ax + t * dx, ay + t * dy
                d_sq = (px - qx) ** 2 + (py - qy) ** 2
            if d_sq > max_d_sq:
                max_d_sq = d_sq
                max_k = k

        if max_d_sq > tol_sq and max_k != -1:
            keep[max_k] = True
            stack.append((i, max_k))
            stack.append((max_k, j))

    return [pts[idx] for idx, k in enumerate(keep) if k]


def remove_waypoint_spurs(pts: Sequence[Coord], neck_km: float = 0.35, max_loop_km: float = 28.0) -> List[Coord]:
    """
    Strip accidental out-and-back U-turn spurs caused if an intermediate waypoint sits slightly
    off an expressway ramp (neck <= 350m, loop <= 28km, excursion >= 0.7km).
    Does NOT touch mountain switchbacks where neck separation is wider or non-returning.
    """
    if len(pts) < 6:
        return list(pts)
    # Pre-thin tiny sub-150m vertices for fast O(N) window scan
    thin: List[Coord] = [pts[0]]
    for p in pts[1:-1]:
        if haversine_km(thin[-1], p) >= 0.15:
            thin.append(p)
    thin.append(pts[-1])

    cum = [0.0]
    for k in range(1, len(thin)):
        cum.append(cum[-1] + haversine_km(thin[k - 1], thin[k]))

    out: List[Coord] = []
    i = 0
    n = len(thin)
    while i < n:
        out.append(thin[i])
        best_j = -1
        for j in range(i + 3, n):
            loop_len = cum[j] - cum[i]
            if loop_len > max_loop_km:
                break
            neck = haversine_km(thin[i], thin[j])
            if neck <= neck_km and loop_len >= 1.4:
                excursion = max(haversine_km(thin[i], thin[m]) for m in range(i + 1, j))
                if excursion >= 0.7:
                    best_j = j
        if best_j != -1:
            i = best_j
        else:
            i += 1
    return out


def fetch_osrm_chunk(waypoints: Sequence[Sequence[float]], label: str) -> Tuple[List[Coord], float]:
    coord_str = ";".join(f"{p[0]},{p[1]}" for p in waypoints)
    url = f"{OSRM_BASE}/{coord_str}?overview=full&geometries=geojson"
    last_err = None
    for attempt in range(4):
        try:
            raw = subprocess.check_output(["curl", "-sL", "--max-time", "20", url])
            data = json.loads(raw.decode("utf-8"))
            if data.get("code") == "Ok" and data.get("routes"):
                rt = data["routes"][0]
                coords = [(float(c[0]), float(c[1])) for c in rt["geometry"]["coordinates"]]
                dist_km = float(rt.get("distance", 0.0)) / 1000.0
                for idx, leg in enumerate(rt.get("legs", [])):
                    lh = haversine_km(waypoints[idx], waypoints[idx + 1])
                    ld = float(leg.get("distance", 0.0)) / 1000.0
                    if ld > max(lh * 2.4, lh + 120.0):
                        print(
                            f"  [WARN] {label} leg#{idx} {waypoints[idx]}->{waypoints[idx+1]}: "
                            f"osrm={ld:.0f}km vs straight={lh:.0f}km"
                        )
                return coords, dist_km
            last_err = f"OSRM code={data.get('code')} msg={data.get('message')}"
        except Exception as exc:
            last_err = str(exc)
        time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Failed OSRM fetch for {label}: {last_err}")


def trace_highway(code: str, waypoints: Sequence[Sequence[float]], tol: float) -> Tuple[List[Coord], int, float]:
    # Split long waypoint lists into overlapping chunks of <= 18 waypoints so URL stays compact & fast
    all_coords: List[Coord] = []
    total_km = 0.0
    step = 16
    for start in range(0, len(waypoints) - 1, step):
        chunk = waypoints[start : start + step + 1]
        coords, km = fetch_osrm_chunk(chunk, code)
        if all_coords:
            all_coords.extend(coords[1:])
        else:
            all_coords.extend(coords)
        total_km += km

    raw_n = len(all_coords)
    cleaned = remove_waypoint_spurs(all_coords)
    simplified = douglas_peucker(cleaned, tol)
    rounded = [(round(p[0], 3), round(p[1], 3)) for p in simplified]
    deduped: List[Coord] = []
    for p in rounded:
        if not deduped or p != deduped[-1]:
            deduped.append(p)
    return deduped, raw_n, total_km


# ============================================================================
# 1. China Trunk Expressways & Key Regional/Scenic Highways
#    Beijing & Shanghai radials start at real 5th/6th Ring / Outer Ring interchanges!
# ============================================================================
CHINA_HIGHWAYS = [
    # New North China / Shanxi / Capital Ring expressways
    (
        "S30",
        "京大/孙右高速",
        "0",
        [
            [115.08, 40.58],   # 宣化南 (G6/G7互通)
            [114.42, 40.42],   # 怀安
            [114.08, 40.40],   # 天镇南
            [113.75, 40.28],   # 阳高南
            [113.36, 40.09],   # 大同御东/东王庄
            [113.25, 40.05],   # 大同南 (接G55二广高速)
            [112.48, 39.98],   # 右玉
        ],
    ),
    (
        "G55",
        "二广高速",
        "0",
        [
            [113.13, 40.99],   # 乌兰察布(集宁)
            [113.18, 40.44],   # 丰镇
            [113.25, 40.05],   # 大同西/南
            [113.14, 39.82],   # 怀仁
            [112.88, 39.20],   # 代县/雁门关
            [112.72, 38.42],   # 忻州
            [112.63, 37.85],   # 太原东绕城
            [112.92, 36.85],   # 武乡
            [113.06, 36.20],   # 长治西
            [112.83, 35.50],   # 晋城
            [112.48, 34.62],   # 洛阳
            [112.42, 33.02],   # 南阳西
            [112.08, 32.02],   # 襄阳西
            [112.20, 31.04],   # 荆门
            [112.22, 30.35],   # 荆州
            [111.68, 29.04],   # 常德
            [111.50, 27.24],   # 邵阳
            [111.62, 26.24],   # 永州东
            [112.38, 24.78],   # 连州
            [113.22, 23.38],   # 广州北(花都)
        ],
    ),
    (
        "G18",
        "荣乌高速",
        "0",
        [
            [122.42, 37.16],   # 荣成
            [122.12, 37.45],   # 威海
            [121.35, 37.48],   # 烟台南
            [119.12, 36.88],   # 潍坊北(寿光)
            [118.52, 37.45],   # 东营
            [117.58, 38.38],   # 黄骅
            [117.12, 38.92],   # 天津南(团泊)
            [116.38, 39.12],   # 霸州
            [115.65, 39.06],   # 徐水北
            [114.69, 39.36],   # 涞源
            [114.18, 39.46],   # 灵丘
            [113.68, 39.70],   # 浑源
            [113.18, 39.56],   # 应县
            [112.45, 39.42],   # 山阴/朔州北
            [111.45, 39.62],   # 清水河
            [109.78, 39.62],   # 鄂尔多斯(康巴什)
            [106.82, 39.66],   # 乌海
        ],
    ),
    (
        "G95",
        "首都环线高速",
        "0",
        [
            [115.52, 40.38],   # 张家口怀来
            [115.22, 40.36],   # 涿鹿
            [115.45, 39.66],   # 野三坡/涞水北
            [115.72, 39.42],   # 涞水
            [115.98, 39.46],   # 涿州南
            [116.30, 39.44],   # 固安
            [116.72, 39.56],   # 廊坊北
            [117.08, 40.10],   # 三河/平谷
            [117.52, 40.42],   # 兴隆
            [117.88, 40.92],   # 承德西
        ],
    ),
    # Beijing Radials G1 - G7 (starting at real 5th/6th Ring expressway interchanges)
    (
        "G1",
        "京哈高速",
        "0",
        [
            [116.565, 39.878], # 北京豆各庄/东五环王四营
            [117.32, 39.72],   # 宝坻
            [118.18, 39.75],   # 唐山北
            [119.56, 40.00],   # 秦皇岛北
            [120.82, 40.74],   # 葫芦岛
            [121.15, 41.16],   # 锦州北
            [122.10, 41.28],   # 盘锦北
            [123.35, 41.88],   # 沈阳北绕城
            [123.86, 42.30],   # 铁岭
            [124.40, 43.18],   # 四平
            [125.42, 43.88],   # 长春东绕城
            [126.02, 44.98],   # 扶余
            [126.58, 45.68],   # 哈尔滨南(瓦盆窑)
        ],
    ),
    (
        "G2",
        "京沪高速",
        "0",
        [
            [116.565, 39.755], # 北京亦庄/采育
            [116.98, 39.08],   # 天津西(杨柳青)
            [116.78, 38.32],   # 沧州西
            [116.38, 37.45],   # 德州东
            [117.16, 36.72],   # 济南东(港沟)
            [117.66, 36.20],   # 莱芜
            [117.96, 35.72],   # 蒙阴
            [118.28, 35.10],   # 临沂西
            [118.78, 34.12],   # 沭阳
            [119.08, 33.58],   # 淮安东
            [119.60, 32.52],   # 江都/扬州东
            [120.27, 31.94],   # 江阴长江大桥
            [120.42, 31.58],   # 无锡东
            [120.68, 31.36],   # 苏州工业园北
            [121.18, 31.29],   # 上海安亭
        ],
    ),
    (
        "G3",
        "京台高速",
        "0",
        [
            [116.55, 39.52],   # 廊坊/永清
            [116.78, 38.32],   # 沧州西
            [116.38, 37.45],   # 德州东
            [116.88, 36.66],   # 济南西
            [117.08, 36.16],   # 泰安西
            [117.02, 35.58],   # 曲阜
            [117.30, 34.26],   # 徐州东
            [117.36, 32.88],   # 蚌埠西
            [117.38, 31.86],   # 合肥东(陇西)
            [117.28, 31.26],   # 庐江
            [117.82, 30.90],   # 铜陵长江大桥
            [118.28, 29.74],   # 黄山屯溪
            [118.88, 28.94],   # 衢州南
            [118.52, 27.92],   # 浦城
            [118.32, 27.04],   # 建瓯
            [119.22, 26.12],   # 福州荆溪
        ],
    ),
    (
        "G4",
        "京港澳高速",
        "0",
        [
            [116.165, 39.805], # 北京杜家坎/琉璃河方向
            [115.58, 38.86],   # 保定东
            [114.64, 38.04],   # 石家庄东
            [114.56, 36.62],   # 邯郸东
            [114.42, 36.08],   # 安阳东
            [113.82, 34.74],   # 郑州东(圃田)
            [114.06, 33.00],   # 驻马店
            [114.14, 32.14],   # 信阳东
            [114.12, 30.48],   # 武汉西(军山)
            [113.22, 29.36],   # 岳阳东
            [113.08, 28.18],   # 长沙东
            [112.70, 26.90],   # 衡阳东
            [112.98, 25.78],   # 郴州
            [113.54, 24.76],   # 韶关南
            [113.42, 23.18],   # 广州火村
            [113.82, 22.78],   # 东莞长安
            [114.07, 22.54],   # 深圳皇岗
        ],
    ),
    (
        "G5",
        "京昆高速",
        "0",
        [
            [115.93, 39.55],   # 房山/涿州北
            [115.32, 38.95],   # 保定西(满城)
            [114.32, 38.08],   # 石家庄西(鹿泉)
            [113.58, 37.92],   # 阳泉北(盂县南)
            [112.54, 37.74],   # 太原罗城
            [111.92, 37.02],   # 介休
            [111.48, 36.08],   # 临汾
            [110.52, 35.50],   # 韩城/河津
            [109.18, 34.76],   # 富平
            [108.82, 34.20],   # 西安河池寨
            [108.32, 33.32],   # 宁陕(秦岭服务区南)
            [107.04, 33.04],   # 汉中
            [105.82, 32.42],   # 广元
            [104.70, 31.48],   # 绵阳
            [103.96, 30.62],   # 成都绕城西
            [103.02, 29.98],   # 雅安
            [102.36, 29.23],   # 石棉
            [102.22, 27.88],   # 西昌
            [101.72, 26.58],   # 攀枝花
            [102.42, 25.54],   # 武定
            [102.68, 25.08],   # 昆明西北
        ],
    ),
    (
        "G6",
        "京藏高速",
        "0",
        [
            [116.185, 40.225], # 北京昌平八达岭/南口
            [115.54, 40.39],   # 怀来
            [115.30, 40.50],   # 下花园
            [115.08, 40.58],   # 宣化南
            [114.88, 40.76],   # 张家口
            [113.92, 40.82],   # 兴和
            [113.13, 40.99],   # 集宁(乌兰察布)
            [111.68, 40.88],   # 呼和浩特北
            [109.90, 40.68],   # 包头北
            [107.42, 40.76],   # 临河(巴彦淖尔)
            [106.82, 39.66],   # 乌海
            [106.28, 38.48],   # 银川
            [105.68, 37.48],   # 中宁
            [104.20, 36.54],   # 白银
            [103.82, 36.12],   # 兰州北
            [101.78, 36.64],   # 西宁
            [100.62, 36.28],   # 共和(倒淌河)
            [99.08, 36.78],    # 茶卡
            [97.80, 36.12],    # 都兰香日德
            [94.90, 36.41],    # 格尔木
            [94.05, 35.67],    # 昆仑山口(G109青藏线)
            [92.44, 34.22],    # 沱沱河
            [91.91, 32.40],    # 唐古拉山口
            [92.05, 31.48],    # 那曲
            [91.10, 30.48],    # 当雄
            [91.11, 29.65],    # 拉萨
        ],
    ),
    (
        "G7",
        "京新高速",
        "0",
        [
            [115.30, 40.50],   # 下花园互通(分出G6)
            [115.08, 40.58],   # 宣化
            [114.35, 40.68],   # 怀安北/尚义南
            [113.13, 40.99],   # 集宁(乌兰察布)
            [111.68, 40.90],   # 呼和浩特北
            [109.90, 40.70],   # 包头北
            [107.42, 40.78],   # 临河北
            [104.52, 41.35],   # 乌力吉
            [101.07, 41.96],   # 额济纳旗
            [97.05, 42.18],    # 马鬃山北/明水
            [93.52, 42.85],    # 哈密
            [89.19, 42.96],    # 吐鲁番
            [87.62, 43.82],    # 乌鲁木齐
        ],
    ),
    # Trunk North-South & East-West National Expressways
    (
        "G11",
        "鹤大高速",
        "0",
        [
            [130.28, 47.30],   # 鹤岗
            [130.35, 46.78],   # 佳木斯
            [130.88, 45.78],   # 七台河/勃利
            [129.62, 44.56],   # 牡丹江
            [128.24, 43.36],   # 敦化
            [125.96, 41.72],   # 通化
            [124.34, 40.08],   # 丹东
            [122.96, 39.70],   # 庄河
            [121.62, 39.02],   # 大连后盐
        ],
    ),
    (
        "G15N",
        "沈海高速",
        "0",
        [
            [123.38, 41.68],   # 沈阳南(金宝台)
            [122.94, 41.10],   # 鞍山
            [122.36, 40.64],   # 营口东
            [121.96, 39.62],   # 瓦房店
            [121.56, 38.96],   # 大连
        ],
    ),
    (
        "G15",
        "沈海高速",
        "0",
        [
            [121.34, 37.52],   # 烟台福山
            [120.04, 36.24],   # 青岛胶州
            [119.44, 35.42],   # 日照
            [119.16, 34.58],   # 连云港
            [120.18, 33.38],   # 盐城
            [120.96, 32.02],   # 南通东
            [121.10, 31.48],   # 太仓
            [121.12, 30.68],   # 嘉兴平湖
            [121.22, 30.36],   # 杭州湾跨海大桥
            [121.48, 29.84],   # 宁波西
            [121.30, 28.66],   # 台州
            [120.66, 27.96],   # 温州
            [119.54, 26.68],   # 宁德
            [119.34, 25.96],   # 福州南
            [118.56, 24.92],   # 泉州
            [118.00, 24.54],   # 厦门海沧
            [116.68, 23.38],   # 汕头
            [115.38, 22.82],   # 汕尾
            [113.86, 22.72],   # 深圳宝安
            [113.62, 22.78],   # 虎门/南沙
            [113.04, 22.56],   # 江门
            [111.96, 21.88],   # 阳江
            [110.94, 21.64],   # 茂名
            [110.28, 21.22],   # 湛江西
            [110.18, 20.26],   # 徐闻海安
            [110.20, 20.03],   # 海口
        ],
    ),
    (
        "G20",
        "青银高速",
        "0",
        [
            [120.42, 36.18],   # 青岛辽阳东路/城阳
            [119.12, 36.76],   # 潍坊
            [118.06, 36.84],   # 淄博
            [117.04, 36.78],   # 济南北
            [116.22, 36.88],   # 高唐
            [114.58, 37.94],   # 石家庄南
            [113.58, 37.88],   # 阳泉
            [112.56, 37.76],   # 太原南
            [111.78, 37.26],   # 汾阳
            [111.14, 37.52],   # 吕梁离石
            [110.26, 37.52],   # 绥德
            [108.80, 37.60],   # 靖边
            [107.60, 37.60],   # 定边
            [106.32, 38.46],   # 银川东
        ],
    ),
    (
        "G25",
        "长深高速",
        "0",
        [
            [125.20, 43.88],   # 长春西
            [123.52, 43.52],   # 双辽
            [121.68, 42.02],   # 阜新
            [120.46, 41.56],   # 朝阳
            [117.96, 40.92],   # 承德
            [118.04, 39.64],   # 唐山西
            [117.56, 39.04],   # 天津滨海西
            [118.02, 37.38],   # 滨州
            [118.48, 36.68],   # 青州
            [118.62, 35.02],   # 临沭
            [119.02, 33.58],   # 淮安
            [118.92, 32.14],   # 南京六合/栖霞
            [119.48, 31.42],   # 溧阳
            [120.06, 30.86],   # 湖州
            [120.04, 30.22],   # 杭州绕城西
            [119.68, 29.08],   # 金华
            [119.92, 28.44],   # 丽水
            [119.12, 28.06],   # 龙泉
            [118.18, 26.64],   # 南平
            [117.78, 26.38],   # 三明沙县
            [116.68, 25.18],   # 上杭
            [116.10, 24.28],   # 梅州
            [114.70, 23.74],   # 河源
            [114.40, 23.08],   # 惠州
            [114.22, 22.68],   # 深圳龙岗
        ],
    ),
    (
        "G30",
        "连霍高速",
        "0",
        [
            [119.22, 34.60],   # 连云港
            [117.22, 34.18],   # 徐州南
            [115.66, 34.38],   # 商丘
            [114.36, 34.82],   # 开封
            [113.68, 34.86],   # 郑州北
            [112.46, 34.72],   # 洛阳北
            [111.20, 34.76],   # 三门峡
            [109.52, 34.52],   # 渭南
            [108.94, 34.36],   # 西安北绕城
            [107.20, 34.34],   # 宝鸡
            [105.72, 34.56],   # 天水
            [104.62, 35.58],   # 定西
            [103.82, 36.08],   # 兰州
            [102.64, 37.94],   # 武威
            [100.46, 38.94],   # 张掖
            [98.32, 39.76],    # 酒泉/嘉峪关
            [95.78, 40.52],    # 瓜州
            [93.52, 42.84],    # 哈密
            [89.19, 42.96],    # 吐鲁番
            [87.58, 43.84],    # 乌鲁木齐
            [84.90, 44.44],    # 奎屯
            [81.18, 44.56],    # 赛里木湖
            [80.42, 44.21],    # 霍尔果斯
        ],
    ),
    (
        "G35",
        "济广高速",
        "0",
        [
            [116.90, 36.66],   # 济南殷家林
            [115.48, 35.26],   # 菏泽
            [115.72, 34.40],   # 商丘东
            [115.82, 33.84],   # 亳州
            [115.92, 32.88],   # 阜阳东
            [116.46, 31.74],   # 六安西
            [116.54, 30.64],   # 潜山/岳西
            [117.04, 30.48],   # 东至/安庆长江大桥
            [117.18, 29.30],   # 景德镇
            [117.06, 28.24],   # 鹰潭
            [116.34, 26.84],   # 广昌
            [116.02, 25.88],   # 瑞金
            [115.64, 24.96],   # 寻乌
            [114.28, 23.18],   # 博罗
            [113.46, 23.16],   # 广州萝岗
        ],
    ),
    # Shanghai Radials (starting at real Shanghai Outer Ring / Suburban interchanges)
    (
        "G40",
        "沪陕高速",
        "0",
        [
            [121.615, 31.325], # 上海浦东高东收费站(外环五洲大道)
            [121.82, 31.48],   # 崇明陈家镇
            [121.66, 31.86],   # 启东北
            [120.92, 32.10],   # 南通北
            [119.42, 32.36],   # 扬州南
            [117.32, 31.96],   # 合肥北绕城
            [116.50, 31.78],   # 六安北
            [114.10, 32.14],   # 信阳
            [112.54, 32.96],   # 南阳
            [111.48, 33.30],   # 西峡
            [109.94, 33.86],   # 商洛
            [109.08, 34.28],   # 西安东(灞桥)
        ],
    ),
    (
        "G42",
        "沪蓉高速",
        "0",
        [
            [121.18, 31.29],   # 上海安亭/昆山互通
            [120.62, 31.36],   # 苏州北
            [120.32, 31.60],   # 无锡北
            [119.96, 31.82],   # 常州北
            [118.92, 32.08],   # 南京马群
            [117.28, 31.92],   # 合肥北
            [116.48, 31.76],   # 六安
            [115.04, 31.18],   # 麻城
            [114.32, 30.82],   # 武汉黄陂北
            [112.36, 31.02],   # 荆门北/钟祥
            [111.36, 30.76],   # 宜昌北
            [110.36, 31.06],   # 巴东
            [109.48, 31.04],   # 奉节
            [108.40, 30.80],   # 万州
            [107.36, 30.32],   # 垫江
            [106.64, 30.44],   # 广安
            [106.08, 30.78],   # 南充
            [105.56, 30.52],   # 遂宁
            [104.20, 30.65],   # 成都螺蛳坝
        ],
    ),
    # G45 split into G45N (ending Miyun) + G45S (starting Gu'an/Daxing South) so it never cuts downtown Beijing
    (
        "G45N",
        "大广高速",
        "0",
        [
            [125.10, 46.56],   # 大庆萨尔图机场南
            [124.82, 45.14],   # 松原
            [123.52, 43.52],   # 双辽
            [122.26, 43.60],   # 通辽
            [118.92, 42.26],   # 赤峰
            [117.92, 40.94],   # 承德
            [116.85, 40.37],   # 北京密云十里堡
        ],
    ),
    (
        "G45S",
        "大广高速",
        "0",
        [
            [116.32, 39.48],   # 大兴南/固安界
            [116.12, 38.72],   # 任丘
            [115.72, 37.74],   # 衡水
            [115.16, 36.28],   # 大名
            [115.06, 35.76],   # 濮阳
            [114.48, 34.78],   # 开封杜良
            [114.70, 33.62],   # 周口东
            [115.02, 32.12],   # 潢川
            [115.02, 31.16],   # 麻城
            [115.04, 30.20],   # 黄石鄂东大桥
            [114.56, 29.04],   # 修水
            [114.94, 27.08],   # 吉安
            [114.88, 25.82],   # 赣州南康
            [114.58, 24.36],   # 连平
            [113.58, 23.54],   # 从化
            [113.32, 23.36],   # 广州机场北(蚌湖)
        ],
    ),
    (
        "G50",
        "沪渝高速",
        "0",
        [
            [121.315, 31.175], # 上海青浦徐泾(外环沪青平立交)
            [120.08, 30.86],   # 湖州
            [119.42, 30.90],   # 广德
            [118.76, 30.92],   # 宣城
            [118.38, 31.28],   # 芜湖南
            [117.82, 30.90],   # 铜陵
            [117.48, 30.64],   # 池州
            [117.06, 30.52],   # 安庆长江大桥
            [115.94, 30.08],   # 黄梅
            [115.06, 30.22],   # 黄石
            [114.32, 30.38],   # 武汉江夏/豹澥
            [113.44, 30.34],   # 仙桃
            [112.20, 30.36],   # 荆州
            [111.32, 30.66],   # 宜昌长江大桥
            [109.48, 30.28],   # 恩施
            [108.94, 30.28],   # 利川
            [108.02, 30.30],   # 忠县
            [107.08, 29.86],   # 长寿
            [106.68, 29.62],   # 重庆江北黑石子
        ],
    ),
    (
        "G56",
        "杭瑞高速",
        "0",
        [
            [120.04, 30.24],   # 杭州留下
            [119.70, 30.22],   # 临安
            [118.28, 29.70],   # 黄山屯溪
            [117.86, 29.26],   # 婺源
            [117.18, 29.32],   # 景德镇
            [115.98, 29.68],   # 九江
            [114.04, 29.56],   # 崇阳
            [113.14, 29.42],   # 岳阳君山
            [111.68, 29.06],   # 常德
            [109.72, 28.30],   # 吉首
            [109.18, 27.72],   # 铜仁大兴
            [106.92, 27.68],   # 遵义南白
            [105.28, 27.30],   # 毕节
            [104.84, 26.58],   # 六盘水
            [103.78, 25.50],   # 曲靖
            [102.76, 25.02],   # 昆明
            [101.54, 25.02],   # 楚雄
            [100.24, 25.58],   # 大理下关
            [99.16, 25.12],    # 保山
            [98.58, 24.44],    # 芒市
            [97.86, 24.02],    # 瑞丽
        ],
    ),
    (
        "G60",
        "沪昆高速",
        "0",
        [
            [121.355, 31.085], # 上海松江新桥(莘庄外环南)
            [120.74, 30.78],   # 嘉兴东
            [120.30, 30.24],   # 杭州萧山东
            [119.66, 29.10],   # 金华
            [118.88, 28.96],   # 衢州
            [117.96, 28.46],   # 上饶
            [117.06, 28.26],   # 鹰潭
            [115.92, 28.54],   # 南昌生米/厚田
            [114.92, 27.82],   # 新余
            [113.86, 27.66],   # 萍乡
            [113.18, 27.86],   # 株洲北
            [112.90, 27.84],   # 湘潭殷家坳
            [111.48, 27.22],   # 邵阳
            [109.72, 27.44],   # 芷江/怀化西
            [107.98, 26.56],   # 凯里
            [106.68, 26.52],   # 贵阳南绕城
            [105.94, 26.24],   # 安顺
            [104.48, 25.72],   # 盘州
            [103.78, 25.48],   # 曲靖
            [102.82, 25.02],   # 昆明小庄
        ],
    ),
    (
        "G65",
        "包茂高速",
        "0",
        [
            [109.86, 40.62],   # 包头南(九原)
            [109.98, 39.80],   # 鄂尔多斯东胜
            [109.76, 38.28],   # 榆林
            [108.80, 37.58],   # 靖边
            [109.46, 36.60],   # 延安西
            [109.26, 35.58],   # 黄陵
            [108.96, 34.18],   # 西安曲江
            [109.02, 32.70],   # 安康五里
            [107.48, 31.22],   # 达州徐家坝
            [106.92, 30.34],   # 邻水
            [106.62, 29.52],   # 重庆南岸巴南
            [107.10, 29.16],   # 南川
            [108.76, 29.52],   # 黔江
            [109.70, 28.28],   # 吉首
            [109.96, 27.54],   # 怀化竹田
            [110.24, 25.26],   # 桂林僚田
            [110.48, 24.76],   # 阳朔高田
            [111.54, 24.40],   # 贺州钟山
            [111.28, 23.46],   # 梧州保村
            [110.98, 22.92],   # 岑溪
            [110.93, 21.66],   # 茂名电白
        ],
    ),
    (
        "G70",
        "福银高速",
        "0",
        [
            [119.16, 26.08],   # 福州闽侯上街
            [118.18, 26.62],   # 南平
            [117.80, 26.40],   # 三明沙县
            [117.18, 26.88],   # 泰宁
            [116.34, 27.98],   # 抚州
            [116.02, 28.66],   # 南昌瑶湖东
            [115.96, 29.72],   # 九江八里湖
            [115.92, 30.08],   # 黄梅
            [114.36, 30.78],   # 武汉横店
            [113.36, 31.72],   # 随州
            [112.14, 32.12],   # 襄阳北
            [110.80, 32.64],   # 十堰东
            [109.90, 33.42],   # 山阳漫川关北
            [108.92, 34.36],   # 西安六村堡
            [108.08, 35.04],   # 彬州
            [106.68, 35.54],   # 平凉
            [106.26, 36.02],   # 固原
            [105.68, 37.48],   # 中宁恩和
            [106.26, 38.46],   # 银川银古路
        ],
    ),
    (
        "G75",
        "兰海高速",
        "0",
        [
            [103.82, 35.98],   # 兰州南
            [103.86, 35.38],   # 临洮
            [104.04, 34.42],   # 岷县
            [104.92, 33.38],   # 陇南武都
            [105.84, 32.42],   # 广元罗家沟
            [105.98, 31.56],   # 阆中
            [106.06, 30.78],   # 南充秦家沟
            [106.42, 29.52],   # 重庆北碚/沙坪坝西
            [106.64, 29.02],   # 綦江
            [106.90, 27.68],   # 遵义
            [106.68, 26.58],   # 贵阳小碧
            [107.52, 26.26],   # 都匀
            [108.08, 24.40],   # 河池都安北
            [108.42, 22.82],   # 南宁那容
            [108.64, 21.96],   # 钦州南北枢纽
            [109.22, 21.66],   # 合浦石湾
            [110.28, 21.22],   # 湛江西(遂溪)
            [110.18, 20.26],   # 徐闻海安
            [110.20, 20.03],   # 海口新海
        ],
    ),
    (
        "G76",
        "厦蓉高速",
        "0",
        [
            [118.02, 24.52],   # 厦门海沧西
            [117.64, 24.54],   # 漳州天宝
            [117.02, 25.08],   # 龙岩西
            [116.02, 25.88],   # 瑞金南
            [114.92, 25.84],   # 赣州西
            [113.00, 25.78],   # 郴州水龙
            [111.60, 25.54],   # 道县
            [111.06, 25.92],   # 全州凤凰
            [110.28, 25.34],   # 桂林灵川西
            [109.60, 25.78],   # 三江独峒
            [108.52, 25.94],   # 榕江格龙
            [107.52, 26.24],   # 都匀排田
            [106.64, 26.56],   # 贵阳清镇
            [105.30, 27.30],   # 毕节生机
            [105.42, 28.88],   # 泸州白鹤林
            [105.06, 29.60],   # 内江白马
            [104.64, 30.14],   # 资阳简阳
            [104.20, 30.60],   # 成都龙泉驿
        ],
    ),
    (
        "G80",
        "广昆高速",
        "0",
        [
            [112.92, 23.16],   # 广州南海横江
            [112.48, 23.04],   # 肇庆高要
            [112.04, 22.94],   # 云浮东
            [110.98, 22.92],   # 岑溪筋竹
            [110.18, 22.68],   # 玉林山心
            [109.60, 23.12],   # 贵港瓦塘
            [108.38, 22.80],   # 南宁石埠
            [106.62, 23.88],   # 百色东
            [105.62, 23.62],   # 富宁
            [104.34, 23.60],   # 砚山平远
            [103.30, 24.78],   # 石林鹿阜
            [102.84, 25.00],   # 昆明福德/罗衙
        ],
    ),
    # Iconic Scenic National Highways (type = 1 = "prov")
    (
        "G217",
        "独库公路",
        "1",
        [
            [84.88, 44.33],    # 独山子
            [84.15, 43.62],    # 乔尔玛
            [83.33, 43.30],    # 那拉提
            [84.14, 43.03],    # 巴音布鲁克
            [83.32, 42.36],    # 大小龙池
            [82.98, 41.75],    # 库车
        ],
    ),
    (
        "G331",
        "东北边境公路",
        "1",
        [
            [124.38, 40.12],   # 丹东起点
            [126.19, 41.12],   # 集安
            [126.91, 41.81],   # 临江
            [128.18, 41.42],   # 长白朝鲜族自治县
            [129.85, 42.97],   # 图们
            [130.36, 42.89],   # 珲春
            [131.12, 44.06],   # 东宁
            [131.15, 44.39],   # 绥芬河
            [131.87, 45.54],   # 密山
            [132.97, 45.77],   # 虎林
            [134.02, 46.80],   # 饶河
            [134.29, 48.36],   # 抚远
            [132.51, 47.65],   # 同江
            [130.39, 48.89],   # 嘉荫
            [128.48, 49.58],   # 逊克
            [127.50, 50.24],   # 黑河
            [126.65, 51.72],   # 呼玛
            [124.71, 52.33],   # 塔河
            [122.53, 52.97],   # 漠河北极村方向
        ],
    ),
    (
        "G1111",
        "鹤哈高速",
        "0",
        [
            [126.62, 45.88],   # 哈尔滨松北/呼兰
            [126.98, 46.64],   # 绥化东
            [127.52, 46.88],   # 庆安
            [128.02, 46.98],   # 铁力
            [128.86, 47.72],   # 伊春乌马河
            [129.55, 48.45],   # 汤旺河
            [130.28, 47.32],   # 鹤岗西(鹤伊段)
        ],
    ),
]

# Wait: G1111 goes Harbin -> Suihua -> Tieli -> Yichun -> Hegang (real G1111 Heha Expressway)!
# Fix G1111 waypoint order so it doesn't detour up to Tangwanghe and back down to Hegang:
CHINA_HIGHWAYS[-1] = (
    "G1111",
    "鹤哈高速",
    "0",
    [
        [126.62, 45.88],   # 哈尔滨呼兰
        [126.98, 46.64],   # 绥化东
        [127.52, 46.88],   # 庆安
        [128.02, 46.98],   # 铁力
        [128.86, 47.72],   # 伊春
        [130.26, 47.32],   # 鹤岗
    ],
)

# ============================================================================
# 2. Southeast Asia 10 Trunk Highways (tol = 0.010)
# ============================================================================
SEA_HIGHWAYS: Dict[str, List[List[float]]] = {
    "SEA_AH2": [
        [98.99, 18.79], [99.51, 18.29], [100.12, 15.69], [100.58, 14.36], [100.62, 13.90],
        [100.28, 13.55], [99.95, 12.57], [99.18, 10.50], [99.33, 9.14], [100.44, 7.00],
        [100.42, 6.52], [100.42, 6.12], [100.42, 5.38], [101.09, 4.60], [101.69, 3.14],
        [101.94, 2.73], [102.28, 2.25], [103.32, 1.85], [103.76, 1.46], [103.85, 1.29],
    ],
    "SEA_TH4": [
        [99.18, 10.50], [98.64, 9.96], [98.44, 8.88], [98.52, 8.45], [98.31, 8.15], [98.39, 7.88],
    ],
    "SEA_TH44": [
        [99.33, 9.14], [98.92, 8.36], [98.88, 8.10], [98.53, 8.45],
    ],
    "SEA_TH7": [
        [100.63, 13.75], [100.77, 13.72], [101.00, 13.36], [100.92, 12.93], [101.28, 12.68],
    ],
    "SEA_AH1": [
        [105.85, 20.96], [105.97, 20.25], [105.68, 18.68], [107.59, 16.44], [108.20, 16.02],
        [109.19, 12.24], [108.10, 10.93], [106.75, 10.80], [104.93, 11.56], [103.86, 13.36],
        [102.56, 13.66], [100.63, 13.75],
    ],
    "SEA_VN5B": [
        [105.92, 21.00], [106.68, 20.82], [107.06, 20.96],
    ],
    "SEA_LA13": [
        [101.67, 21.18], [101.99, 20.69], [102.13, 19.89], [102.45, 18.92], [102.62, 17.97],
    ],
    "SEA_MY_BORNEO": [
        [110.35, 1.55], [111.83, 2.29], [113.04, 3.17], [114.00, 4.39], [114.94, 4.89],
        [115.95, 5.75], [116.07, 5.98], [118.00, 5.84], [118.33, 5.03], [118.12, 4.31], [118.61, 4.48],
    ],
    "SEA_ID_JAVA": [
        [106.88, -6.24], [107.61, -6.94], [108.55, -6.73], [110.42, -7.00], [110.37, -7.79],
        [110.82, -7.56], [112.73, -7.28], [114.39, -8.15], [114.44, -8.16], [115.19, -8.65], [115.26, -8.51],
    ],
    "SEA_MM1": [
        [96.15, 16.90], [96.20, 17.33], [96.13, 19.76], [95.88, 20.88], [96.08, 21.96],
    ],
}

DATONG_LANDMARKS_JS = """// --- DATONG_LANDMARKS_START ---
[
  ["大同市博物馆","市博",["市博","大同博物馆"],"museum","平城区",[113.338,40.091],"2h","免费","公众号预约","北魏司马金龙墓漆画与辽金文物精华馆藏"],
  ["大同古城墙","大同古城",["古城墙","上城墙自行车","城墙自行车","大同古城"],"ancient","平城区",[113.296,40.099],"1.5h","免费","免预约","明洪武规制方形城垣，可骑行俯瞰古城全貌"],
  ["大同九龙壁","九龙壁",["九龙壁"],"ancient","平城区",[113.301,40.092],"1h","免费","免预约","明代王府前照壁，中国现存规模最大九龙壁"],
  ["华严寺","华严寺",["大同华严寺","上下华严寺"],"ancient","平城区",[113.29,40.091],"2~3h","¥50","线上购票","辽金皇家巨刹，薄伽教藏殿合掌露齿菩萨与大雄宝殿"],
  ["善化寺","善化寺",["大同善化寺"],"ancient","平城区",[113.295,40.085],"1.5h","免费","免预约","中国现存规模最大、最为完整的辽金时期建筑群"],
  ["大同火山群国家地质公园","大同火山群",["大同火山群","火山群","昊天寺"],"scenic","云州区",[113.635,39.972],"2~3h","免费","免预约","第四纪死火山群地貌，含金山、狼窝山与昊天寺"],
  ["大同煤矿万人坑遗址纪念馆","万人坑纪念馆",["矿工纪念馆","万人坑纪念馆","煤峪口万人坑"],"museum","云冈区",[113.094,40.101],"1.5h","免费","公众号预约","煤峪口近代矿工历史遗址纪念馆"],
  ["玉龙洞（七峰山）","玉龙洞",["玉龙洞","七峰山玉龙洞"],"scenic","云冈区",[113.04,40.052],"1.5h","免费","免预约","七峰山悬崖喀斯特溶洞与山谷观景胜地"],
  ["晋华宫国家矿山公园","晋华宫",["晋华宫矿山公园","晋华宫","探洞体验","井下探秘"],"scenic","云冈区",[113.138,40.1055],"2h","¥85","现场购票","与云冈石窟隔河相望，可换矿工服深入井下巷道探秘"],
  ["云冈石窟","云冈石窟",["云冈"],"scenic","云冈区",[113.1223,40.1097],"3h","¥120","线上购票","世界文化遗产，北魏皇家开凿的大型石窟艺术宝库"],
  ["悬空寺","悬空寺",["悬空寺登临"],"scenic","浑源县",[113.708,39.6597],"2h","¥115","提前7天抢票","恒山金龙峡翠屏峰绝壁上的北魏木构奇观"],
  ["北岳恒山风景名胜区","恒山",["恒山","恒山门口","恒山山门"],"scenic","浑源县",[113.733,39.681],"半天","¥45","线上购票","五岳之北岳恒山主景区与山门登山起点"],
  ["永安禅寺","永安寺",["浑源永安寺","永安寺"],"ancient","浑源县",[113.679,39.704],"1h","¥20","现场购票","浑源古城内元代传法正宗殿与水陆壁画巨作"],
  ["大同国宾大酒店","大同国宾",["大同国宾","国宾酒店"],"hotel","平城区",[113.298,40.075],"1晚","","提前预约","大同古城南门外迎宾街品质住宿酒店"],
  ["1+1面馆","1+1面馆",["1+1削面","早餐1+1面馆"],"food","平城区",[113.291,40.0775],"1h","吃饭","免预约","大同本地地道早餐刀削面老店"],
  ["明月轩火锅","明月轩",["明月轩"],"food","平城区",[113.31,40.082],"1.5h","吃饭","免预约","大同传统老铜锅涮羊肉人气餐饮"],
  ["北魏家宴","北魏家宴",["北魏家宴餐厅"],"food","平城区",[113.318,40.078],"1.5h","吃饭","免预约","大同平城特色晋北融合菜代表餐厅"],
  ["东方削面","东方削面",["浑源东方削面"],"food","浑源县",[113.689,39.701],"1h","吃饭","免预约","浑源县城经典老字号刀削面馆"]
].forEach(d=>{
  const [nm,sh,al,cat,dist,coords,du,pr,bk,intro]=d,keys=new Set([nm,sh,...al]);
  for(let i=placesDB.length-1;i>=0;i--){
    const p=placesDB[i];
    if(p.city==="大同市"&&(keys.has(p.name)||keys.has(p.short_name)))placesDB.splice(i,1);
  }
  placesDB.unshift({name:nm,short_name:sh,aliases:al,category:cat,province:"山西省",city:"大同市",district:dist,coords:coords,visit_duration:du,price_badge:pr,booking_badge:bk,intro:intro});
});
// --- DATONG_LANDMARKS_END ---"""


def update_china_infra() -> None:
    print("=== Tracing 32 China Expressways & Scenic Highways via OSRM (curl -sL, tol=0.008) ===")
    results: Dict[str, Tuple[str, str, List[Coord], int, float]] = {}

    def job(item):
        code, name, rtype, wps = item
        pts, raw_n, km = trace_highway(code, wps, tol=0.008)
        return code, name, rtype, pts, raw_n, km

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(job, item) for item in CHINA_HIGHWAYS]
        for fut in concurrent.futures.as_completed(futs):
            code, name, rtype, pts, raw_n, km = fut.result()
            results[code] = (name, rtype, pts, raw_n, km)
            print(f"  {code:<6} {name:<10} raw={raw_n:>6} -> simplified={len(pts):>4} pts ({km:>6.0f} km)")

    with open(CHINA_INFRA_PATH, "r", encoding="utf-8") as f:
        src = f.read()

    m = re.search(r"const roadNetwork=`([\s\S]*?)`\.split\(\"\\n\"\)\.filter\(Boolean\)\.map\(r=>\{([\s\S]*?)\}\);", src)
    if not m:
        raise RuntimeError("Could not locate roadNetwork block in china-infra-places.js")

    existing_lines = [ln for ln in m.group(1).split("\n") if ln.strip()]
    # Preserve local Anhui/Jiangsu scenic & regional roads before G1..G1111
    replace_prefixes = {item[0] for item in CHINA_HIGHWAYS} | {"G45", "G15"}
    kept_lines = []
    for ln in existing_lines:
        cid = ln.split("|", 1)[0]
        if cid not in replace_prefixes:
            kept_lines.append(ln)

    new_hwy_lines = []
    total_pts = 0
    for code, name, rtype, _ in CHINA_HIGHWAYS:
        nm, rt, pts, _, _ = results[code]
        total_pts += len(pts)
        enc = encode_delta_pts(pts, scale=1000)
        new_hwy_lines.append(f"{code}|{nm}|{rt}|{enc}")

    combined_block = "\n".join(kept_lines + new_hwy_lines)
    new_road_section = (
        f"const roadNetwork=`{combined_block}`"
        '.split("\\n").filter(Boolean).map(r=>{\n'
        '  const a=r.split("|"),id=a[0],cd=id.replace(/[NSEW]$/,""),'
        'nm=a[1]==="="?cd:(a[1].startsWith(cd)?a[1]:cd+" "+a[1]),d=decPts(a[3],1000),m=d.pts[d.pts.length>>1];\n'
        '  return{id:id,name:nm,code:cd,type:a[2]==="1"?"prov":"hwy",path:d.pts,bbox:d.bbox,label_pos:m};\n'
        "});"
    )
    src = src[: m.start()] + new_road_section + src[m.end() :]

    # Remove previous Datong block if re-running idempotently
    src = re.sub(
        r"\n?// --- DATONG_LANDMARKS_START ---[\s\S]*?// --- DATONG_LANDMARKS_END ---\n?",
        "\n",
        src,
    )
    anchor = "const extra={waterLines,waterPolygons,roadNetwork,railways,scenicParks,placesDB};"
    if anchor not in src:
        raise RuntimeError("Could not find `const extra=...` anchor in china-infra-places.js")
    src = src.replace(anchor, DATONG_LANDMARKS_JS + "\n" + anchor, 1)

    with open(CHINA_INFRA_PATH, "w", encoding="utf-8") as f:
        f.write(src)

    sz_kb = os.path.getsize(CHINA_INFRA_PATH) / 1024.0
    print(
        f"Updated china-infra-places.js: kept {len(kept_lines)} regional roads + "
        f"{len(new_hwy_lines)} OSRM trunk roads ({total_pts} simplified pts), size = {sz_kb:.1f} KB"
    )


def update_sea_pack() -> None:
    print("\n=== Tracing 10 Southeast Asia Trunk Highways via OSRM (curl -sL, tol=0.010) ===")
    with open(SEA_PACK_PATH, "r", encoding="utf-8") as f:
        src = f.read()

    m = re.search(r"var P=(\{[\s\S]*?\});\nfunction dec", src)
    if not m:
        raise RuntimeError("Could not locate `var P={...};` in sea-map-pack.js")

    pack_obj = json.loads(m.group(1))
    roads = pack_obj.get("roadNetwork", [])

    traced: Dict[str, Tuple[List[Coord], int, float]] = {}

    def job(rid: str):
        pts, raw_n, km = trace_highway(rid, SEA_HIGHWAYS[rid], tol=0.010)
        return rid, pts, raw_n, km

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(job, r["id"]) for r in roads if r.get("id") in SEA_HIGHWAYS]
        for fut in concurrent.futures.as_completed(futs):
            rid, pts, raw_n, km = fut.result()
            traced[rid] = (pts, raw_n, km)

    total_sea_pts = 0
    for r in roads:
        rid = r.get("id")
        if rid in traced:
            pts, raw_n, km = traced[rid]
            r["path"] = [[p[0], p[1]] for p in pts]
            total_sea_pts += len(pts)
            print(f"  {rid:<15} {r.get('code',''):<8} raw={raw_n:>6} -> simplified={len(pts):>4} pts ({km:>5.0f} km)")

    new_json = json.dumps(pack_obj, ensure_ascii=False, separators=(",", ":"))
    new_src = src[: m.start()] + f"var P={new_json};\nfunction dec" + src[m.end() :]
    with open(SEA_PACK_PATH, "w", encoding="utf-8") as f:
        f.write(new_src)

    sz_kb = os.path.getsize(SEA_PACK_PATH) / 1024.0
    print(f"Updated sea-map-pack.js: {len(traced)} OSRM SEA trunk roads ({total_sea_pts} simplified pts), size = {sz_kb:.1f} KB")


def main() -> None:
    update_china_infra()
    update_sea_pack()


if __name__ == "__main__":
    main()
