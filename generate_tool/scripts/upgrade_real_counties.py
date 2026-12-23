#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fetch 100% REAL county/district administrative boundary polygons from Aliyun DataV
(areas_v3/bound), simplify with Douglas-Peucker (tol = 0.012), delta-polyline encode
at scale = 250 (~0.004 deg precision), and write:
  1) generate_tool/data/china-counties-part1.js  (window.__COUNTIES_P1)
  2) generate_tool/data/china-counties-geo.js    (window.BUILTIN_COUNTIES_GEO)

Overseas sub-districts (Malaysia / Philippines Manila / Singapore fallback, plus
Taiwan sub-cities/counties without separate DataV sub-polygons) are stored with
pointOnly: true and empty polygon coordinates so offline geocoding & labels work
without drawing synthetic octagons.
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
DATA_DIR = os.path.join(TOOL_DIR, "data")
CITIES_GEO_PATH = os.path.join(DATA_DIR, "china-cities-geo.js")
PART1_OUT_PATH = os.path.join(DATA_DIR, "china-counties-part1.js")
GEO_OUT_PATH = os.path.join(DATA_DIR, "china-counties-geo.js")

DATAV_BASE = "https://geo.datav.aliyun.com/areas_v3/bound"
CACHE_DIR = os.path.join(os.environ.get("TMPDIR") or "/tmp", "datav_areas_v3_cache")

DP_TOL = 0.012
MIN_ISLAND_AREA_SQ_DEG = 0.0005
MAX_ISLANDS = 3
POLY_SCALE = 250
CENTER_SCALE = 1000

# Provincial-administered county provinces where {prov}_full.json contains direct county polygons
PROV_COUNTY_PARENTS = [410000, 420000, 460000, 650000]

# Direct-administered municipalities / SARs / Taiwan ensured even if city list changes
REQUIRED_SPECIAL_CITIES = [
    ("北京市", "北京市", 110000),
    ("天津市", "天津市", 120000),
    ("上海市", "上海市", 310000),
    ("重庆市", "重庆市", 500000),
    ("台湾省", "台湾省", 710000),
    ("香港特别行政区", "香港特别行政区", 810000),
    ("澳门特别行政区", "澳门特别行政区", 820000),
]

# Prefectures known to have 0 sub-districts on DataV (fetch {adcode}.json directly)
SINGLE_PREF_ADCODES = {441900, 442000, 460400, 620200, 710000}

# Point-only sub-districts (no DataV county polygon; stored with empty coordinates & pointOnly: true)
OVERSEAS_AND_TW_POINT_DISTRICTS: Dict[str, Dict[str, str]] = {
    "台湾省": {
        "台湾省": "台北%9do1xk;新北%9df1xh;桃园%9cy1xf;台中%9b71v3;台南%99x1rw;高雄%9a61qv;基隆%9e61xt;新竹%9c11ww;嘉义%9al1t8;新竹$9c51x0;苗栗$9bm1w8;彰化$9au1uw;南投$9b91uf;云林$9au1tv;嘉义$9a51t6;屏东$9ap1qz;宜兰$9e81ws;花莲$9ds1um;台东$9ci1r8;澎湖$9851th;连江$99720o"
    },
    "马来西亚": {
        "槟城州": "东北$7qn0ez;西南$7qg0et;威北$7qy0f8;威中$7r20ew;威南$7r50eh;乔治%7qp0f1",
        "霹雳州": "怡保7st0cs;太平7ru0dh;宜力7sx0f3;打巴7tb0bo;安顺7sm0b7;实兆远7rq0bq;金宝7sz0bz;江沙7se0d9",
        "吉打州": "亚罗士打7qt0h0;兰卡威7pc0hn;双溪大年7r50fo;居林7rc0ex;古邦巴素7qy0hv",
        "吉兰丹州": "哥打巴鲁7w00h1;兰斗班让7ve0gr;日里7uw0fu;话望生7v90dk;道北7vt0h8",
        "登嘉楼州": "瓜拉登嘉楼7yh0et;士兆7xz0fd;龙运7z80d8;甘马挽7za0br;勿述7wv0g7",
        "彭亨州": "关丹7z10al;文冬7v309s;劳勿7uy0aj;金马仑高原7tm0cf;云顶高原7ur09i;淡马鲁7wi09l",
        "雪兰莪州": "八打灵再也7u908n;莎阿南7u108j;巴生7tt08g;梳邦再也7u608h;雪邦7ui07n;鹅唛7ui091;瓜拉雪兰莪7t909a",
        "吉隆坡": "城中城7uj08s;武吉免登7uj08q;蕉赖7ul08m;白沙罗7ue08r;孟沙7uf08p;甲洞7uc08x",
        "布城": "布城7uh085",
        "森美兰州": "芙蓉7v607l;波德申7us070;汝来7us07u",
        "马六甲州": "马六甲%7w1063;亚罗牙也7vx06m;野新7wj06f",
        "柔佛州": "新山%808045;依斯干达公主城7zv03z;古来7zs04m;峇株巴辖7xx055;麻坡7wx05o;居銮7z005n;丰盛港80g06r",
        "沙巴州": "亚庇8yf0gm;仙本那95h0cg;斗湖93h0bt;山打根9440g8",
        "砂拉越州": "古晋8ii04c;美里8sn0c8",
    },
    "新加坡": {
        "新加坡": "滨海湾80i03k;牛车水80g03k;新加坡河80h03l;乌节路80f03m;小印度80h03n;甘榜格南80i03m;武吉士80i03m;圣淘沙80e03h;红山80e03j;樟宜80v03s;万态80c03w;兀兰80b040;裕廊80603p;淡滨尼80q03r"
    },
    "菲律宾": {
        "马尼拉": "帕赛9c414e;马尼拉%9c214k;马卡蒂9c614f"
    },
}

SUFFIX_MAP = {"#": "区", "$": "县", "%": "市", "&": "自治县", "*": "旗"}


def curl_json(key: str, url: str, retries: int = 5) -> Optional[dict]:
    os.makedirs(CACHE_DIR, exist_ok=True)
    cache_fp = os.path.join(CACHE_DIR, f"{key}.json")
    if os.path.exists(cache_fp) and os.path.getsize(cache_fp) > 20:
        try:
            with open(cache_fp, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass

    for attempt in range(retries):
        try:
            raw = subprocess.check_output(
                [
                    "curl",
                    "-sL",
                    "--max-time",
                    "15",
                    "-H",
                    "Referer: https://datav.aliyun.com/",
                    "-A",
                    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
                    url,
                ],
                stdin=subprocess.DEVNULL,
            )
            if raw and raw.lstrip().startswith(b"{"):
                data = json.loads(raw.decode("utf-8"))
                if isinstance(data, dict) and "features" in data:
                    with open(cache_fp, "w", encoding="utf-8") as f:
                        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
                    return data
            if raw and b"NoSuchKey" in raw:
                return None
        except Exception:
            pass
        time.sleep(0.45 * (attempt + 1))
    return None


def parse_cities_adcodes(js_path: str) -> List[Tuple[str, str, int]]:
    with open(js_path, "r", encoding="utf-8") as f:
        txt = f.read()
    m = re.search(r"var\s+D\s*=\s*(\[\s*\[.*?\]\s*\])\s*;", txt, re.S)
    if not m:
        raise RuntimeError(f"Could not parse var D in {js_path}")
    d_arr = json.loads(m.group(1))

    cities: List[Tuple[str, str, int]] = []
    seen = set()
    for prov, raw in d_arr:
        for item in raw.split(";"):
            parts = item.split(":")
            if len(parts) < 2 or not parts[1]:
                continue
            city_nm = parts[0]
            v = int(parts[1])
            adcode = -v if v < 0 else v * 100
            if adcode > 0 and adcode not in seen:
                seen.add(adcode)
                cities.append((prov, city_nm, adcode))

    for prov, city_nm, adcode in REQUIRED_SPECIAL_CITIES:
        if adcode not in seen:
            seen.add(adcode)
            cities.append((prov, city_nm, adcode))
    return cities


def ring_area_sq_deg(ring: Sequence[Sequence[float]]) -> float:
    n = len(ring)
    if n < 3:
        return 0.0
    area2 = 0.0
    for i in range(n - 1):
        area2 += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
    if ring[0][0] != ring[-1][0] or ring[0][1] != ring[-1][1]:
        area2 += ring[-1][0] * ring[0][1] - ring[0][0] * ring[-1][1]
    return abs(area2) * 0.5


def dp_open(pts: Sequence[Sequence[float]], tol: float) -> List[Tuple[float, float]]:
    # Radial pre-decimation for ultra-dense border rings (>1000 vertices)
    if len(pts) > 1000:
        step_sq = (tol * 0.18) ** 2
        pre = [pts[0]]
        lx, ly = pts[0][0], pts[0][1]
        for p in pts[1:-1]:
            if (p[0] - lx) ** 2 + (p[1] - ly) ** 2 >= step_sq:
                pre.append(p)
                lx, ly = p[0], p[1]
        pre.append(pts[-1])
        pts = pre

    n = len(pts)
    if n <= 2:
        return [(float(p[0]), float(p[1])) for p in pts]

    keep = [False] * n
    keep[0] = True
    keep[n - 1] = True
    stack = [(0, n - 1)]
    tol_sq = tol * tol

    while stack:
        i, j = stack.pop()
        if j - i <= 1:
            continue
        ax, ay = pts[i][0], pts[i][1]
        bx, by = pts[j][0], pts[j][1]
        dx = bx - ax
        dy = by - ay
        len_sq = dx * dx + dy * dy
        max_d = -1.0
        max_k = -1
        for k in range(i + 1, j):
            px, py = pts[k][0], pts[k][1]
            if len_sq <= 1e-18:
                dsq = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = ((px - ax) * dx + (py - ay) * dy) / len_sq
                if t <= 0.0:
                    qx, qy = ax, ay
                elif t >= 1.0:
                    qx, qy = bx, by
                else:
                    qx, qy = ax + t * dx, ay + t * dy
                dsq = (px - qx) ** 2 + (py - qy) ** 2
            if dsq > max_d:
                max_d = dsq
                max_k = k
        if max_d > tol_sq and max_k != -1:
            keep[max_k] = True
            stack.append((i, max_k))
            stack.append((max_k, j))

    return [(float(pts[k][0]), float(pts[k][1])) for k in range(n) if keep[k]]


def simplify_closed_ring(ring: Sequence[Sequence[float]], tol: float) -> List[Tuple[float, float]]:
    pts = list(ring)
    if len(pts) > 1 and pts[0][0] == pts[-1][0] and pts[0][1] == pts[-1][1]:
        pts = pts[:-1]
    if len(pts) <= 4:
        return [(float(p[0]), float(p[1])) for p in pts]

    x0, y0 = pts[0][0], pts[0][1]
    split_idx = max(range(1, len(pts)), key=lambda i: (pts[i][0] - x0) ** 2 + (pts[i][1] - y0) ** 2)
    h1 = dp_open(pts[: split_idx + 1], tol)
    h2 = dp_open(pts[split_idx:] + [pts[0]], tol)
    return h1[:-1] + h2[:-1]


def quantize_ring(pts: Sequence[Tuple[float, float]], scale: int) -> List[Tuple[int, int]]:
    q: List[Tuple[int, int]] = []
    for lng, lat in pts:
        ix = int(round(lng * scale))
        iy = int(round(lat * scale))
        if q and q[-1] == (ix, iy):
            continue
        q.append((ix, iy))
        # Strip A -> B -> A zero-width quantization hairpins
        while len(q) >= 3 and q[-1] == q[-3]:
            q.pop()
            q.pop()

    while len(q) > 1 and q[0] == q[-1]:
        q.pop()
    while len(q) >= 4 and q[-1] == q[1]:
        q.pop(0)
        q.pop()
    return q


def encode_google_pts(int_pts: Sequence[Tuple[int, int]]) -> str:
    out: List[str] = []
    px, py = 0, 0
    for x, y in int_pts:
        for d in (x - px, y - py):
            v = ~(d << 1) if d < 0 else (d << 1)
            while v >= 32:
                out.append(chr((32 | (v & 31)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        px, py = x, y
    return "".join(out)


def encode_county_geometry(geom: dict) -> str:
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    raw_polys = [coords] if gtype == "Polygon" else (coords if gtype == "MultiPolygon" else [])

    outer_rings = [poly[0] for poly in raw_polys if poly and len(poly[0]) >= 4]
    if not outer_rings:
        raise ValueError("Empty geometry rings")

    scored = sorted(((ring_area_sq_deg(r), r) for r in outer_rings), key=lambda x: x[0], reverse=True)
    kept = [r for area, r in scored[:MAX_ISLANDS] if area >= MIN_ISLAND_AREA_SQ_DEG]
    if not kept:
        kept = [scored[0][1]]

    encoded_rings: List[str] = []
    for r_idx, raw_ring in enumerate(kept):
        # Compute max possible distinct grid points on this ring at POLY_SCALE
        raw_q = quantize_ring([(float(p[0]), float(p[1])) for p in raw_ring], POLY_SCALE)
        target_min = min(12, len(raw_q)) if r_idx == 0 else min(5, len(raw_q))

        cur_tol = DP_TOL
        simp = simplify_closed_ring(raw_ring, cur_tol)
        q = quantize_ring(simp, POLY_SCALE)

        # Refine tolerance only for compact urban districts where 0.012 collapses detail
        while len(q) < target_min and cur_tol > 0.0003:
            cur_tol *= 0.5
            simp = simplify_closed_ring(raw_ring, cur_tol)
            q = quantize_ring(simp, POLY_SCALE)

        if len(q) < 4 and len(raw_q) >= 4:
            q = raw_q

        # Tiny enclave / parish (< 0.004 deg span, e.g. Macau parishes) fallback
        if len(q) < 3:
            xs = [float(p[0]) for p in raw_ring]
            ys = [float(p[1]) for p in raw_ring]
            cx = int(round(((min(xs) + max(xs)) * 0.5) * POLY_SCALE))
            cy = int(round(((min(ys) + max(ys)) * 0.5) * POLY_SCALE))
            q = [(cx, cy), (cx + 1, cy), (cx + 1, cy + 1), (cx, cy + 1)]

        encoded_rings.append(encode_google_pts(q))

    return "!".join(encoded_rings)


def compute_fallback_center(geom: dict) -> Tuple[float, float]:
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    raw_polys = [coords] if gtype == "Polygon" else coords
    ring = raw_polys[0][0]
    xs = [float(p[0]) for p in ring]
    ys = [float(p[1]) for p in ring]
    return (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5


def parse_legacy_point_items(raw_str: str) -> List[Tuple[str, float, float]]:
    out: List[Tuple[str, float, float]] = []
    for part in raw_str.split(";"):
        if len(part) <= 6:
            continue
        nm_raw = part[:-6]
        nm = re.sub(r"[#$%&*]", lambda m: SUFFIX_MAP[m.group(0)], nm_raw)
        lng = int(part[-6:-3], 36) / 100.0
        lat = int(part[-3:], 36) / 100.0
        out.append((nm, lng, lat))
    return out


def main() -> None:
    t0 = time.time()
    cities = parse_cities_adcodes(CITIES_GEO_PATH)
    print(f"[1/4] Parsed {len(cities)} city/region adcodes from china-cities-geo.js")

    # 1. Fetch provincial-administered county parent FeatureCollections
    def load_prov_parent(pcode: int) -> Tuple[int, Optional[dict]]:
        return pcode, curl_json(f"{pcode}_full", f"{DATAV_BASE}/{pcode}_full.json")

    prov_direct_features: Dict[int, dict] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for pcode, data in ex.map(load_prov_parent, PROV_COUNTY_PARENTS):
            if not data:
                raise RuntimeError(f"Failed to fetch provincial bound {pcode}_full.json")
            for feat in data.get("features", []):
                fad = int(feat.get("properties", {}).get("adcode") or 0)
                if fad:
                    prov_direct_features[fad] = feat

    # 2. Fetch all city county boundaries concurrently (max_workers=20)
    def fetch_city_counties(item: Tuple[str, str, int]) -> Tuple[str, str, int, List[dict]]:
        prov, city_nm, adcode = item
        if adcode in SINGLE_PREF_ADCODES:
            d_single = curl_json(f"{adcode}", f"{DATAV_BASE}/{adcode}.json")
            return prov, city_nm, adcode, (d_single.get("features", []) if d_single else [])

        # Provincial-administered county-level units (e.g. 419001 Jiyuan, 429xxx Hubei, 469xxx Hainan, 659xxx Xinjiang)
        if adcode % 100 != 0:
            if adcode in prov_direct_features:
                return prov, city_nm, adcode, [prov_direct_features[adcode]]
            d_single = curl_json(f"{adcode}", f"{DATAV_BASE}/{adcode}.json")
            return prov, city_nm, adcode, (d_single.get("features", []) if d_single else [])

        d_full = curl_json(f"{adcode}_full", f"{DATAV_BASE}/{adcode}_full.json")
        if d_full and d_full.get("features"):
            return prov, city_nm, adcode, d_full["features"]

        if adcode in prov_direct_features:
            return prov, city_nm, adcode, [prov_direct_features[adcode]]

        d_single = curl_json(f"{adcode}", f"{DATAV_BASE}/{adcode}.json")
        if d_single and d_single.get("features"):
            return prov, city_nm, adcode, d_single["features"]
        return prov, city_nm, adcode, []

    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as ex:
        city_results = list(ex.map(fetch_city_counties, cities))

    missing_cities = [(p, c, a) for p, c, a, fs in city_results if not fs]
    if missing_cities:
        raise RuntimeError(f"Missing DataV features for cities: {missing_cities}")

    total_raw_counties = sum(len(fs) for _, _, _, fs in city_results)
    print(f"[2/4] Fetched {total_raw_counties} real county/district polygons across {len(city_results)} cities in {time.time() - t0:.1f}s")

    # 3. Simplify & delta-encode all county polygons + append point-only overseas/TW sub-districts
    packed_groups: List[Tuple[str, str, str]] = []
    seen_adcodes = set()
    real_county_count = 0
    point_only_count = 0

    for prov, city_nm, city_adcode, feats in city_results:
        item_strs: List[str] = []
        for feat in feats:
            props = feat.get("properties") or {}
            geom = feat.get("geometry")
            nm = str(props.get("name") or "").strip()
            fad = int(props.get("adcode") or city_adcode)
            if not nm or not geom:
                continue
            if fad in seen_adcodes:
                continue
            seen_adcodes.add(fad)

            for bad_ch in (":", ";", "!"):
                if bad_ch in nm or bad_ch in city_nm or bad_ch in prov:
                    raise ValueError(f"Delimiter {bad_ch!r} found in {prov}/{city_nm}/{nm}")

            cp = props.get("center") or props.get("centroid")
            if isinstance(cp, list) and len(cp) >= 2:
                cx, cy = float(cp[0]), float(cp[1])
            else:
                cx, cy = compute_fallback_center(geom)

            enc_cp = encode_google_pts([(int(round(cx * CENTER_SCALE)), int(round(cy * CENTER_SCALE)))])
            enc_poly = encode_county_geometry(geom)
            item_strs.append(f"{nm}:{fad}:{enc_cp}:{enc_poly}")
            real_county_count += 1

        # Append Taiwan sub-cities/counties as pointOnly under 台湾省 so search & labels work without octagons
        if prov == "台湾省" and city_nm in OVERSEAS_AND_TW_POINT_DISTRICTS.get("台湾省", {}):
            for p_nm, lng, lat in parse_legacy_point_items(OVERSEAS_AND_TW_POINT_DISTRICTS["台湾省"][city_nm]):
                enc_cp = encode_google_pts([(int(round(lng * CENTER_SCALE)), int(round(lat * CENTER_SCALE)))])
                item_strs.append(f"{p_nm}::{enc_cp}:")
                point_only_count += 1

        if item_strs:
            packed_groups.append((prov, city_nm, ";".join(item_strs)))

    # Append overseas sub-districts (Malaysia, Singapore fallback, Philippines Manila) as pointOnly
    for prov, city_map in OVERSEAS_AND_TW_POINT_DISTRICTS.items():
        if prov == "台湾省":
            continue
        for city_nm, raw_pts in city_map.items():
            item_strs = []
            for p_nm, lng, lat in parse_legacy_point_items(raw_pts):
                enc_cp = encode_google_pts([(int(round(lng * CENTER_SCALE)), int(round(lat * CENTER_SCALE)))])
                item_strs.append(f"{p_nm}::{enc_cp}:")
                point_only_count += 1
            if item_strs:
                packed_groups.append((prov, city_nm, ";".join(item_strs)))

    print(f"[3/4] Encoded {real_county_count} real county polygons + {point_only_count} point-only districts")

    # 4. Split cleanly into two balanced halves by serialized byte size
    serialized_rows = [json.dumps([p, c, s], ensure_ascii=False, separators=(",", ":")) for p, c, s in packed_groups]
    total_chars = sum(len(r) for r in serialized_rows)
    half_target = total_chars / 2.0

    acc = 0
    split_at = 0
    for idx, row in enumerate(serialized_rows):
        acc += len(row)
        if acc >= half_target:
            split_at = idx + 1
            break

    p1_rows = serialized_rows[:split_at]
    p2_rows = serialized_rows[split_at:]
    p2_joined = ",\n".join(p2_rows)

    part1_js = (
        "(function(g){\n"
        '"use strict";\n'
        "var P=[\n"
        + ",\n".join(p1_rows)
        + "\n];\n"
        "g.__COUNTIES_P1=P;\n"
        'if(typeof window!=="undefined")window.__COUNTIES_P1=P;\n'
        'if(typeof module!=="undefined"&&module.exports)module.exports=P;\n'
        '})(typeof window!=="undefined"?window:globalThis);\n'
    )

    decoder_js = f"""(function(g){{
"use strict";
var P1=g.__COUNTIES_P1||(typeof window!=="undefined"&&window.__COUNTIES_P1)||(typeof require==="function"?require("./china-counties-part1.js"):[]);
var P2=[
{p2_joined}
];
function dec(s){{
  var i=0,n=s.length,x=0,y=0,out=[];
  while(i<n){{
    var b,sh=0,r=0;
    do{{b=s.charCodeAt(i++)-63;r|=(b&31)<<sh;sh+=5;}}while(b>=32);
    x+=(r&1)?~(r>>1):(r>>1);
    sh=0;r=0;
    do{{b=s.charCodeAt(i++)-63;r|=(b&31)<<sh;sh+=5;}}while(b>=32);
    y+=(r&1)?~(r>>1):(r>>1);
    out.push([x,y]);
  }}
  return out;
}}
function r4(v){{return Math.round(v*10000)/10000;}}
var feats=[];
function unpack(arr){{
  if(!Array.isArray(arr))return;
  for(var i=0;i<arr.length;i++){{
    var row=arr[i],prov=row[0],city=row[1],raw=row[2];
    if(!raw)continue;
    var items=raw.split(";");
    for(var j=0;j<items.length;j++){{
      var parts=items[j].split(":"),nm=parts[0],ad=parts[1]?+parts[1]:0,cp=dec(parts[2])[0];
      var cx=cp[0]/{CENTER_SCALE},cy=cp[1]/{CENTER_SCALE},rStr=parts[3];
      if(!rStr){{
        feats.push({{
          type:"Feature",
          properties:{{name:nm,city:city,province:prov,adcode:ad,center:[cx,cy],bbox:[r4(cx-0.04),r4(cy-0.04),r4(cx+0.04),r4(cy+0.04)],pointOnly:true}},
          geometry:{{type:"Polygon",coordinates:[]}}
        }});
        continue;
      }}
      var rs=rStr.split("!"),polys=[],x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
      for(var k=0;k<rs.length;k++){{
        var q=dec(rs[k]),ring=[];
        for(var m=0;m<q.length;m++){{
          var lx=q[m][0]/{POLY_SCALE},ly=q[m][1]/{POLY_SCALE};
          if(lx<x0)x0=lx;if(lx>x1)x1=lx;if(ly<y0)y0=ly;if(ly>y1)y1=ly;
          ring.push([lx,ly]);
        }}
        ring.push([ring[0][0],ring[0][1]]);
        polys.push([ring]);
      }}
      feats.push({{
        type:"Feature",
        properties:{{name:nm,city:city,province:prov,adcode:ad,center:[cx,cy],bbox:[x0,y0,x1,y1]}},
        geometry:polys.length===1?{{type:"Polygon",coordinates:polys[0]}}:{{type:"MultiPolygon",coordinates:polys}}
      }});
    }}
  }}
}}
unpack(P1);unpack(P2);
var out={{type:"FeatureCollection",features:feats}};
g.BUILTIN_COUNTIES_GEO=out;
if(typeof window!=="undefined")window.BUILTIN_COUNTIES_GEO=out;
if(typeof module!=="undefined"&&module.exports)module.exports=out;
}})(typeof window!=="undefined"?window:globalThis);
"""

    with open(PART1_OUT_PATH, "w", encoding="utf-8") as f:
        f.write(part1_js)
    with open(GEO_OUT_PATH, "w", encoding="utf-8") as f:
        f.write(decoder_js)

    sz1 = os.path.getsize(PART1_OUT_PATH) / 1024.0
    sz2 = os.path.getsize(GEO_OUT_PATH) / 1024.0
    print(f"[4/4] Wrote:\n  - {PART1_OUT_PATH}: {sz1:.1f} KB\n  - {GEO_OUT_PATH}: {sz2:.1f} KB\nDone in {time.time() - t0:.1f}s.")


if __name__ == "__main__":
    main()
