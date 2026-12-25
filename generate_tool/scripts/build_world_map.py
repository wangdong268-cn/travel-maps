#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Compile Global Offline Vector Map (225+ countries + US/CA/AU/BR/IN/RU admin-1 states),
World Rivers/Lakes/Scenic Highways/Railways, International Hub Airports & Global Landmarks
into generate_tool/data/world-map-pack.js
"""
import json
import math
import os
import subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_PATH = os.path.join(ROOT, "generate_tool", "data", "world-map-pack.js")
NE_BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"

SKIP_ISO3 = {
    "CHN", "HKG", "MAC", "TWN", "CN1",
    "THA", "VNM", "MYS", "SGP", "IDN", "PHL", "KHM", "LAO", "MMR", "BRN", "TLS",
    "ATA"
}
SKIP_ISO2 = {
    "CN", "HK", "MO", "TW",
    "TH", "VN", "MY", "SG", "ID", "PH", "KH", "LA", "MM", "BN", "TL",
    "AQ"
}
ADMIN1_ISO2 = {"US", "CA", "AU", "BR", "IN", "RU"}

T2S_MAP = str.maketrans(
    "亞國島灣爾蘭裡內東對馬來西亞聖盧森堡愛爾蘭蘇格蘭威爾士澤西根西維爾京開曼百慕達關島薩摩亞斐濟湯加圖瓦盧瓦努阿圖所羅門馬紹爾密克羅尼西亞帕勞庫克紐埃諾福克聖誕科科斯赫德麥克唐納福克蘭喬治亞桑威奇特克斯凱科斯安圭拉蒙特塞拉特瓜德羅普馬提尼克留尼汪馬約特新喀裡多尼亞波利尼西亞瓦利斯富圖納皮特凱恩直布羅陀法羅奧蘭斯瓦爾巴揚馬延澤西島",
    "亚国岛湾尔兰里内东对马来西亚圣卢森堡爱尔兰苏格兰威尔士泽西根西维尔京开曼百慕达关岛萨摩亚斐济汤加图瓦卢瓦努阿图所罗门马绍尔密克罗尼西亚帕劳库克纽埃诺福克圣诞科科斯赫德麦克唐纳福克兰乔治亚桑威奇特克斯凯科斯安圭拉蒙特塞拉特瓜德罗普马提尼克留尼汪马约特新喀里多尼亚波利尼西亚瓦利斯富图纳皮特凯恩直布罗陀法罗奥兰斯瓦尔巴扬马延泽西岛"
)

EXTRA_T2S = {
    "實現": "实现", "聯邦": "联邦", "共和國": "共和国", "王國": "王国", "親王國": "亲王国",
    "大公國": "大公国", "群島": "群岛", "領地": "领地", "屬地": "属地", "海外領": "海外领",
    "聖": "圣", "頓": "顿", "倫": "伦", "華": "华", "紐": "纽", "約": "约", "賓": "宾",
    "達": "达", "納": "纳", "維": "维", "亞": "亚", "裡": "里", "爾": "尔", "蘭": "兰",
    "澤": "泽", "薩": "萨", "羅": "罗", "諾": "诺", "萊": "莱", "東": "东", "西": "西",
    "區": "区", "縣": "县", "邊疆區": "边疆区", "自治區": "自治区", "猶": "犹", "懷": "怀",
    "喬": "乔", "佛羅裡達": "佛罗里达", "馬薩諸塞": "马萨诸塞", "賓夕法尼亞": "宾夕法尼亚",
    "弗吉尼亞": "弗吉尼亚", "卡羅來納": "卡罗来纳", "達科他": "达科他", "內布拉斯加": "内布拉斯加",
    "堪薩斯": "堪萨斯", "奧克拉荷馬": "俄克拉荷马", "得克薩斯": "得克萨斯", "路易斯安那": "路易斯安那",
    "阿肯色": "阿肯色", "密蘇裡": "密苏里", "愛荷華": "艾奥瓦", "明尼蘇達": "明尼苏达",
    "威斯康星": "威斯康星", "伊利諾伊": "伊利诺伊", "密歇根": "密歇根", "印第安納": "印第安纳",
    "俄亥俄": "俄亥俄", "肯塔基": "肯塔基", "田納西": "田纳西", "密西西比": "密西西比",
    "亞拉巴馬": "亚拉巴马", "緬因": "缅因", "新罕布什爾": "新罕布什尔", "佛蒙特": "佛蒙特",
    "羅得島": "罗得岛", "康涅狄格": "康涅狄格", "新澤西": "新泽西", "特拉華": "特拉华",
    "馬裡蘭": "马里兰", "蒙大拿": "蒙大拿", "愛達荷": "爱达荷", "科羅拉多": "科罗拉多",
    "新墨西哥": "新墨西哥", "亞利桑那": "亚利桑那", "內華達": "内华达", "俄勒岡": "俄勒冈",
    "華盛頓": "华盛顿", "加利福尼亞": "加利福尼亚", "阿拉斯加": "阿拉斯加", "夏威夷": "夏威夷",
    "不列顛哥倫比亞": "不列颠哥伦比亚", "艾伯塔": "艾伯塔", "薩斯喀徹溫": "萨斯喀彻温",
    "馬尼托巴": "马尼托巴", "安大略": "安大略", "魁北克": "魁北克", "新不倫瑞克": "新不伦瑞克",
    "新斯科舍": "新斯科舍", "愛德華王子島": "爱德华王子岛", "紐芬蘭": "纽芬兰", "育空": "育空",
    "新南威爾士": "新南威尔士", "維多利亞": "维多利亚", "昆士蘭": "昆士兰", "西澳大利亞": "西澳大利亚",
    "南澳大利亞": "南澳大利亚", "塔斯馬尼亞": "塔斯马尼亚", "北領地": "北领地", "首都領地": "首都领地",
    "莫斯科": "莫斯科", "聖彼得堡": "圣彼得堡", "摩爾曼斯克": "摩尔曼斯克", "伊爾庫茨克": "伊尔库茨克",
    "濱海": "滨海", "堪察加": "堪察加", "薩哈林": "萨哈林", "韃靼": "鞑靼", "車臣": "车臣"
}

COUNTRY_ZH = {
    "US": "美国", "CA": "加拿大", "AU": "澳大利亚", "BR": "巴西", "IN": "印度", "RU": "俄罗斯",
    "JP": "日本", "KR": "韩国", "KP": "朝鲜", "MN": "蒙古", "NP": "尼泊尔", "LK": "斯里兰卡",
    "MV": "马尔代夫", "PK": "巴基斯坦", "BD": "孟加拉国", "BT": "不丹", "AF": "阿富汗",
    "KZ": "哈萨克斯坦", "UZ": "乌兹别克斯坦", "KG": "吉尔吉斯斯坦", "TJ": "塔吉克斯坦", "TM": "土库曼斯坦",
    "GE": "格鲁吉亚", "AM": "亚美尼亚", "AZ": "阿塞拜疆", "TR": "土耳其", "CY": "塞浦路斯",
    "AE": "阿联酋", "QA": "卡塔尔", "SA": "沙特阿拉伯", "OM": "阿曼", "KW": "科威特", "BH": "巴林",
    "JO": "约旦", "IL": "以色列", "PS": "巴勒斯坦", "LB": "黎巴嫩", "SY": "叙利亚", "IQ": "伊拉克", "IR": "伊朗", "YE": "也门",
    "GB": "英国", "IE": "爱尔兰", "FR": "法国", "DE": "德国", "IT": "意大利", "ES": "西班牙", "PT": "葡萄牙",
    "CH": "瑞士", "AT": "奥地利", "NL": "荷兰", "BE": "比利时", "LU": "卢森堡", "MC": "摩纳哥",
    "IS": "冰岛", "NO": "挪威", "SE": "瑞典", "FI": "芬兰", "DK": "丹麦", "GL": "格陵兰",
    "PL": "波兰", "CZ": "捷克", "SK": "斯洛伐克", "HU": "匈牙利", "RO": "罗马尼亚", "BG": "保加利亚",
    "GR": "希腊", "HR": "克罗地亚", "SI": "斯洛文尼亚", "RS": "塞尔维亚", "ME": "黑山", "BA": "波黑",
    "MK": "北马其顿", "AL": "阿尔巴尼亚", "MT": "马耳他", "EE": "爱沙尼亚", "LV": "拉脱维亚", "LT": "立陶宛",
    "UA": "乌克兰", "BY": "白俄罗斯", "MD": "摩尔多瓦",
    "EG": "埃及", "MA": "摩洛哥", "TN": "突尼斯", "DZ": "阿尔及利亚", "LY": "利比亚",
    "KE": "肯尼亚", "TZ": "坦桑尼亚", "ET": "埃塞俄比亚", "UG": "乌干达", "RW": "卢旺达",
    "ZA": "南非", "NA": "纳米比亚", "BW": "博茨瓦纳", "ZW": "津巴布韦", "ZM": "赞比亚",
    "MU": "毛里求斯", "SC": "塞舌尔", "MG": "马达加斯加", "NG": "尼日利亚", "GH": "加纳", "SN": "塞内加尔",
    "MX": "墨西哥", "CU": "古巴", "JM": "牙买加", "BS": "巴哈马", "DO": "多米尼加", "PR": "波多黎各",
    "CR": "哥斯达黎加", "PA": "巴拿马", "GT": "危地马拉", "BZ": "伯利兹",
    "PE": "秘鲁", "CO": "哥伦比亚", "EC": "厄瓜多尔", "BO": "玻利维亚", "CL": "智利", "AR": "阿根廷", "UY": "乌拉圭", "PY": "巴拉圭", "VE": "委内瑞拉",
    "NZ": "新西兰", "FJ": "斐济", "PW": "帕劳", "PF": "法属波利尼西亚", "GU": "关岛", "MP": "北马里亚纳群岛", "PG": "巴布亚新几内亚", "VU": "瓦努阿图", "WS": "萨摩亚"
}

US_STATES_ZH = {
    "Alabama": "亚拉巴马州", "Alaska": "阿拉斯加州", "Arizona": "亚利桑那州", "Arkansas": "阿肯色州",
    "California": "加利福尼亚州", "Colorado": "科罗拉多州", "Connecticut": "康涅狄格州", "Delaware": "特拉华州",
    "District of Columbia": "华盛顿哥伦比亚特区", "Florida": "佛罗里达州", "Georgia": "佐治亚州", "Hawaii": "夏威夷州",
    "Idaho": "爱达荷州", "Illinois": "伊利诺伊州", "Indiana": "印第安纳州", "Iowa": "艾奥瓦州",
    "Kansas": "堪萨斯州", "Kentucky": "肯塔基州", "Louisiana": "路易斯安那州", "Maine": "缅因州",
    "Maryland": "马里兰州", "Massachusetts": "马萨诸塞州", "Michigan": "密歇根州", "Minnesota": "明尼苏达州",
    "Mississippi": "密西西比州", "Missouri": "密苏里州", "Montana": "蒙大拿州", "Nebraska": "内布拉斯加州",
    "Nevada": "内华达州", "New Hampshire": "新罕布什尔州", "New Jersey": "新泽西州", "New Mexico": "新墨西哥州",
    "New York": "纽约州", "North Carolina": "北卡罗来纳州", "North Dakota": "北达科他州", "Ohio": "俄亥俄州",
    "Oklahoma": "俄克拉荷马州", "Oregon": "俄勒冈州", "Pennsylvania": "宾夕法尼亚州", "Rhode Island": "罗得岛州",
    "South Carolina": "南卡罗来纳州", "South Dakota": "南达科他州", "Tennessee": "田纳西州", "Texas": "得克萨斯州",
    "Utah": "犹他州", "Vermont": "佛蒙特州", "Virginia": "弗吉尼亚州", "Washington": "华盛顿州",
    "West Virginia": "西弗吉尼亚州", "Wisconsin": "威斯康星州", "Wyoming": "怀俄明州"
}

CA_PROVS_ZH = {
    "British Columbia": "不列颠哥伦比亚省", "Alberta": "艾伯塔省", "Saskatchewan": "萨斯喀彻温省",
    "Manitoba": "马尼托巴省", "Ontario": "安大略省", "Québec": "魁北克省", "Quebec": "魁北克省",
    "New Brunswick": "新不伦瑞克省", "Nova Scotia": "新斯科舍省", "Prince Edward Island": "爱德华王子岛省",
    "Newfoundland and Labrador": "纽芬兰与拉布拉多省", "Yukon": "育空地区",
    "Northwest Territories": "西北地区", "Nunavut": "努纳武特地区"
}

AU_STATES_ZH = {
    "New South Wales": "新南威尔士州", "Victoria": "维多利亚州", "Queensland": "昆士兰州",
    "South Australia": "南澳大利亚州", "Western Australia": "西澳大利亚州", "Tasmania": "塔斯马尼亚州",
    "Northern Territory": "北领地", "Australian Capital Territory": "首都领地"
}


def to_simp(s):
    if not s:
        return ""
    out = str(s).strip().replace("\u0000", "").translate(T2S_MAP)
    for k, v in EXTRA_T2S.items():
        if k in out:
            out = out.replace(k, v)
    return out


def curl_json(url):
    raw = subprocess.check_output(["curl", "-sL", "--max-time", "30", url])
    return json.loads(raw.decode("utf-8"))


def enc_val(v):
    v = (-(v << 1) - 1) if v < 0 else (v << 1)
    chars = []
    while v >= 32:
        chars.append(chr(((v & 31) | 32) + 63))
        v >>= 5
    chars.append(chr(v + 63))
    return "".join(chars)


def enc_pts(pts):
    px, py = 0, 0
    out = []
    for x, y in pts:
        dx, dy = x - px, y - py
        out.append(enc_val(dx) + enc_val(dy))
        px, py = x, y
    return "".join(out)


def dp_simplify(pts, tol):
    n = len(pts)
    if n <= 4:
        return pts
    keep = [False] * n
    keep[0] = True
    keep[n - 1] = True
    stack = [(0, n - 1)]
    tol_sq = tol * tol
    while stack:
        s, e = stack.pop()
        if e - s <= 1:
            continue
        x1, y1 = pts[s][0], pts[s][1]
        x2, y2 = pts[e][0], pts[e][1]
        dx, dy = x2 - x1, y2 - y1
        den = dx * dx + dy * dy
        max_d = -1.0
        idx = -1
        for i in range(s + 1, e):
            px, py = pts[i][0], pts[i][1]
            if den == 0.0:
                d = (px - x1) ** 2 + (py - y1) ** 2
            else:
                t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / den))
                d = (px - (x1 + t * dx)) ** 2 + (py - (y1 + t * dy)) ** 2
            if d > max_d:
                max_d = d
                idx = i
        if max_d > tol_sq and idx != -1:
            keep[idx] = True
            stack.append((s, idx))
            stack.append((idx, e))
    return [pts[i] for i in range(n) if keep[i]]


def split_antimeridian_ring(ring):
    """Ensure NO ring ever has an edge jumping > 85 deg in longitude."""
    if not ring or len(ring) < 4:
        return []
    pts = [[max(-179.95, min(179.95, float(p[0]))), max(-62.0, min(83.6, float(p[1])))] for p in ring]
    max_jump = max(abs(pts[i][0] - pts[i - 1][0]) for i in range(1, len(pts)))
    if max_jump <= 85.0:
        return [pts]

    east = [p for p in pts if p[0] >= 0]
    west = [p for p in pts if p[0] < 0]
    out = []
    for sub in (east, west):
        if len(sub) >= 4:
            if sub[0] != sub[-1]:
                sub = sub + [sub[0][:]]
            mj = max(abs(sub[i][0] - sub[i - 1][0]) for i in range(1, len(sub)))
            if mj <= 85.0:
                out.append(sub)
    return out


def ring_bbox_area(ring):
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return (max(xs) - min(xs)) * (max(ys) - min(ys)), [min(xs), min(ys), max(xs), max(ys)]


def process_geometry(geom):
    if not geom:
        return [], None
    gtype = geom.get("type")
    raw_polys = [geom["coordinates"]] if gtype == "Polygon" else (geom["coordinates"] if gtype == "MultiPolygon" else [])
    candidates = []
    total_area = 0.0
    for poly in raw_polys:
        if not poly or not poly[0]:
            continue
        for safe_ring in split_antimeridian_ring(poly[0]):
            area, bb = ring_bbox_area(safe_ring)
            if bb[3] < -60.0:
                continue
            total_area += area
            candidates.append((area, safe_ring))

    if not candidates:
        return [], None

    candidates.sort(key=lambda x: x[0], reverse=True)
    tol = 0.014 if total_area < 0.6 else (0.028 if total_area < 25 else (0.052 if total_area < 160 else 0.085))
    max_rings = 10 if total_area > 20 else 6

    final_rings = []
    min_x, min_y, max_x, max_y = 1e9, 1e9, -1e9, -1e9
    for idx, (area, ring) in enumerate(candidates):
        if idx >= max_rings and area < 0.15:
            break
        if idx > 0 and area < 0.0025 and total_area > 0.2:
            continue
        simp = dp_simplify(ring, tol)
        q_pts = []
        for p in simp:
            qx, qy = int(round(p[0] * 200)), int(round(p[1] * 200))
            if not q_pts or q_pts[-1] != [qx, qy]:
                q_pts.append([qx, qy])
        if len(q_pts) >= 2 and q_pts[0] == q_pts[-1]:
            q_pts.pop()
        if len(q_pts) < 3:
            if idx == 0 and len(ring) >= 3:
                cx = sum(p[0] for p in ring) / len(ring)
                cy = sum(p[1] for p in ring) / len(ring)
                d = 10
                ix, iy = int(round(cx * 200)), int(round(cy * 200))
                q_pts = [[ix - d, iy - d], [ix + d, iy - d], [ix + d, iy + d], [ix - d, iy + d]]
            else:
                continue
        # Verify decoded jump safety
        closed_check = q_pts + [q_pts[0]]
        if any(abs(closed_check[k][0] - closed_check[k - 1][0]) / 200.0 > 85.0 for k in range(1, len(closed_check))):
            continue
        for qx, qy in q_pts:
            lx, ly = qx / 200.0, qy / 200.0
            if lx < min_x: min_x = lx
            if lx > max_x: max_x = lx
            if ly < min_y: min_y = ly
            if ly > max_y: max_y = ly
        final_rings.append(q_pts)

    if not final_rings:
        return [], None
    return final_rings, [min_x, min_y, max_x, max_y]


def trace_osrm(waypoints, tol=0.015):
    coord_str = ";".join(f"{x},{y}" for x, y in waypoints)
    url = f"https://router.project-osrm.org/route/v1/driving/{coord_str}?overview=full&geometries=geojson"
    try:
        raw = subprocess.check_output(["curl", "-sL", "--max-time", "15", url])
        d = json.loads(raw.decode("utf-8"))
        if d.get("code") == "Ok" and d.get("routes"):
            pts = d["routes"][0]["geometry"]["coordinates"]
            simp = dp_simplify(pts, tol)
            return [[round(p[0], 3), round(p[1], 3)] for p in simp]
    except Exception:
        pass
    return [[round(p[0], 3), round(p[1], 3)] for p in waypoints]


def main():
    print("1. Fetching Natural Earth 50m countries & admin-1 states...")
    adm0 = curl_json(NE_BASE + "ne_50m_admin_0_countries.geojson")
    adm1 = curl_json(NE_BASE + "ne_50m_admin_1_states_provinces.geojson")
    airports = curl_json(NE_BASE + "ne_10m_airports.geojson")
    lakes = curl_json(NE_BASE + "ne_50m_lakes.geojson")
    rivers = curl_json(NE_BASE + "ne_50m_rivers_lake_centerlines.geojson")

    # Collect existing China city/province names to avoid name collisions
    china_js = open(os.path.join(ROOT, "generate_tool", "data", "china-cities-geo.js"), encoding="utf-8").read()
    cn_names = set()
    for part in china_js.split('"'):
        if part.endswith(("省", "市", "自治区", "自治州", "地区")):
            cn_names.add(part)
            cn_names.add(part.rstrip("省市"))

    grouped = {}  # country_zh -> list of packed item strings
    seen_feat_keys = set()
    state_lookup = {}  # (iso2, en_name) -> zh_name

    # Step 1A: Admin-1 states for US, CA, AU, BR, IN, RU
    for f in adm1.get("features", []):
        pr = f.get("properties", {})
        iso2 = str(pr.get("iso_a2") or "").upper()
        adm3 = str(pr.get("adm0_a3") or "").upper()
        if iso2 not in ADMIN1_ISO2 or adm3 in SKIP_ISO3:
            continue
        country_zh = COUNTRY_ZH[iso2]
        en_name = str(pr.get("name") or pr.get("name_en") or "").strip()
        if not en_name:
            continue
        if iso2 == "US" and en_name in US_STATES_ZH:
            zh_name = US_STATES_ZH[en_name]
        elif iso2 == "CA" and en_name in CA_PROVS_ZH:
            zh_name = CA_PROVS_ZH[en_name]
        elif iso2 == "AU" and en_name in AU_STATES_ZH:
            zh_name = AU_STATES_ZH[en_name]
        else:
            zh_name = to_simp(pr.get("name_zh") or pr.get("name_zht") or en_name)
        if zh_name in cn_names:
            zh_name = country_zh + zh_name

        rings, bb = process_geometry(f.get("geometry"))
        if not rings or not bb:
            continue
        cx = float(pr.get("longitude") or (bb[0] + bb[2]) / 2.0)
        cy = float(pr.get("latitude") or (bb[1] + bb[3]) / 2.0)
        cx = max(-179.9, min(179.9, cx))
        cy = max(-60.0, min(83.0, cy))
        key = (country_zh, zh_name)
        if key in seen_feat_keys:
            continue
        seen_feat_keys.add(key)
        state_lookup[(iso2, en_name)] = zh_name

        als = "~".join(dict.fromkeys(x for x in [en_name, iso2, country_zh] if x and ":" not in x and ";" not in x))
        cp_enc = enc_pts([[int(round(cx * 1000)), int(round(cy * 1000))]])
        rs_enc = "!".join(enc_pts(r) for r in rings)
        grouped.setdefault(country_zh, []).append(f"{zh_name}:0:{als}:{cp_enc}:{rs_enc}")

    # Step 1B: Admin-0 countries for the rest of the world
    for f in adm0.get("features", []):
        pr = f.get("properties", {})
        iso2 = str(pr.get("ISO_A2") or pr.get("ISO_A2_EH") or "").upper()
        adm3 = str(pr.get("ADM0_A3") or pr.get("SOV_A3") or "").upper()
        if iso2 in SKIP_ISO2 or adm3 in SKIP_ISO3 or iso2 in ADMIN1_ISO2:
            continue
        if adm3 in ("USA", "CAN", "AUS", "BRA", "IND", "RUS") and iso2 in ("-99", ""):
            continue
        en_name = str(pr.get("NAME_EN") or pr.get("NAME") or "").strip()
        if not en_name or "Antarctica" in en_name:
            continue
        country_zh = COUNTRY_ZH.get(iso2) or to_simp(pr.get("NAME_ZH") or pr.get("NAME_ZHT") or en_name)
        if not country_zh:
            country_zh = en_name
        # Skip disputed/Spratly tiny overlaps with CN/SEA
        if any(w in country_zh for w in ("南沙", "西沙", "钓鱼", "帕拉塞尔", "斯普拉特利")):
            continue

        rings, bb = process_geometry(f.get("geometry"))
        if not rings or not bb:
            continue
        cx, cy = (bb[0] + bb[2]) / 2.0, (bb[1] + bb[3]) / 2.0
        # Use main largest ring center for multi-island nations (e.g. France overseas vs mainland France)
        r0 = rings[0]
        cx = sum(p[0] for p in r0) / len(r0) / 200.0
        cy = sum(p[1] for p in r0) / len(r0) / 200.0

        key = (country_zh, country_zh)
        if key in seen_feat_keys:
            continue
        seen_feat_keys.add(key)
        als_list = [en_name]
        if iso2 and iso2 != "-99":
            als_list.append(iso2)
        if adm3:
            als_list.append(adm3)
        als = "~".join(dict.fromkeys(x for x in als_list if x and ":" not in x and ";" not in x))
        cp_enc = enc_pts([[int(round(cx * 1000)), int(round(cy * 1000))]])
        rs_enc = "!".join(enc_pts(r) for r in rings)
        grouped.setdefault(country_zh, []).append(f"{country_zh}:0:{als}:{cp_enc}:{rs_enc}")

    print(f"   Compiled {sum(len(v) for v in grouped.values())} polygons across {len(grouped)} countries/territories.")

    # Step 2: Global Rivers & Lakes
    target_rivers = {
        "Nile": "尼罗河", "Amazon": "亚马孙河", "Mississippi": "密西西比河", "Danube": "多瑙河",
        "Rhine": "莱茵河", "Seine": "塞纳河", "Volga": "伏尔加河", "Ganges": "恒河",
        "Colorado": "科罗拉多河", "St. Lawrence": "圣劳伦斯河", "Murray": "墨累河"
    }
    water_lines = []
    seen_riv = set()
    for f in rivers.get("features", []):
        pr = f.get("properties", {})
        nm_en = str(pr.get("name") or pr.get("name_en") or "").strip()
        zh = target_rivers.get(nm_en)
        if not zh or zh in seen_riv:
            continue
        geom = f.get("geometry") or {}
        lines = [geom["coordinates"]] if geom.get("type") == "LineString" else (geom.get("coordinates") or [])
        best = max(lines, key=len) if lines else []
        if len(best) >= 4:
            simp = [[round(p[0], 3), round(p[1], 3)] for p in dp_simplify(best, 0.08)]
            if all(abs(simp[i][0] - simp[i - 1][0]) < 80 for i in range(1, len(simp))):
                seen_riv.add(zh)
                water_lines.append({"name": zh, "width": 2.0, "coords": simp})

    target_lakes = {
        "Lake Superior": "苏必利尔湖", "Lake Michigan": "密歇根湖", "Lake Huron": "休伦湖",
        "Lake Baikal": "贝加尔湖", "Lake Victoria": "维多利亚湖", "Lake Geneva": "日内瓦湖",
        "Caspian Sea": "里海", "Lake Titicaca": "的的喀喀湖"
    }
    water_polys = []
    seen_lk = set()
    for f in lakes.get("features", []):
        pr = f.get("properties", {})
        nm_en = str(pr.get("name") or "").strip()
        zh = target_lakes.get(nm_en)
        if not zh or zh in seen_lk:
            continue
        geom = f.get("geometry") or {}
        polys = [geom["coordinates"]] if geom.get("type") == "Polygon" else (geom.get("coordinates") or [])
        if polys and polys[0] and polys[0][0]:
            simp = [[round(p[0], 3), round(p[1], 3)] for p in dp_simplify(polys[0][0], 0.06)]
            if len(simp) >= 4 and all(abs(simp[i][0] - simp[i - 1][0]) < 80 for i in range(1, len(simp))):
                seen_lk.add(zh)
                water_polys.append({"name": zh, "ring": simp})

    # Step 3: Scenic Global Highways (OSRM real curves) & High-Speed Railways
    print("2. Tracing 8 iconic global scenic self-drive highways via OSRM...")
    scenic_roads_spec = [
        ("CA1", "CA-1 加州1号公路", "prov", [[-122.42, 37.77], [-121.90, 36.60], [-121.81, 36.27], [-120.66, 35.28], [-119.70, 34.42], [-118.49, 34.01]]),
        ("US_WEST", "I-15 美西大环线", "hwy", [[-118.24, 34.05], [-115.14, 36.17], [-113.06, 37.20], [-111.47, 36.88], [-112.14, 36.05]]),
        ("GOR", "B100 澳大利亚大洋路", "prov", [[144.96, -37.81], [144.32, -38.33], [143.67, -38.76], [143.10, -38.66]]),
        ("IS_R1", "Route 1 冰岛1号环岛公路", "hwy", [[-21.94, 64.15], [-19.01, 63.42], [-16.18, 64.05], [-16.99, 65.60], [-18.09, 65.68], [-21.94, 64.15]]),
        ("NZ_SH6", "SH8/SH6 新西兰南岛环线", "prov", [[172.63, -43.53], [170.48, -44.00], [169.13, -44.70], [168.66, -45.03]]),
        ("EU_ALPS", "E25/A1 法瑞意跨阿尔卑斯干线", "hwy", [[2.35, 48.86], [4.83, 45.76], [8.54, 47.37], [8.31, 47.05], [9.19, 45.46], [11.25, 43.77], [12.50, 41.90]]),
        ("DE_ROM", "B17 德国浪漫之路", "prov", [[8.68, 50.11], [9.93, 49.79], [10.18, 49.38], [11.58, 48.14], [10.75, 47.56]]),
        ("TR_D400", "D400 土耳其蔚蓝海岸公路", "prov", [[30.71, 36.90], [30.42, 36.36], [29.64, 36.20], [29.12, 36.62]])
    ]
    road_network = []
    for rid, rname, rtype, wps in scenic_roads_spec:
        pts = trace_osrm(wps, 0.016)
        road_network.append({"id": rid, "name": rname, "code": rid, "type": rtype, "path": pts})

    railways = [
        {"name": "东海道·山阳新干线", "coords": [[139.767, 35.681], [139.618, 35.507], [138.389, 34.972], [136.882, 35.171], [135.759, 34.985], [135.500, 34.733], [133.918, 34.666], [132.476, 34.398], [130.421, 33.590]]},
        {"name": "欧洲之星 & 法瑞意高铁", "coords": [[-0.126, 51.531], [2.355, 48.881], [4.860, 45.760], [7.678, 45.062], [9.204, 45.486], [11.248, 43.776], [12.502, 41.901]]},
        {"name": "瑞士黄金列车干线", "coords": [[6.911, 46.431], [7.287, 46.479], [7.851, 46.686], [8.310, 47.050], [8.540, 47.378]]}
    ]

    # Step 4: Curated Global Landmarks & Cities + Top International Airports
    places = []
    curated = [
        # Japan
        ("东京塔", "东京塔", ["Tokyo Tower", "东京"], "scenic", "日本", "日本", "东京都港区", [139.7454, 35.6586], "1.5h", "JP¥1,200", "线上购票", "东京经典红白铁塔地标，登高俯瞰东京湾与城市天际线。"),
        ("浅草寺(雷门)", "浅草寺", ["Sensoji", "雷门"], "ancient", "日本", "日本", "东京都台东区", [139.7967, 35.7148], "1.5h", "免费", "免预约", "东京历史最悠久的寺院，雷门大灯笼与仲见世商业街烟火气浓郁。"),
        ("东京晴空塔", "晴空塔", ["Tokyo Skytree", "天空树"], "scenic", "日本", "日本", "东京都墨田区", [139.8107, 35.7100], "2h", "JP¥2,100", "提前预约", "634米世界第一高自立式电波塔，天气晴好可远眺富士山。"),
        ("涩谷Sky观景台", "涩谷Sky", ["Shibuya Sky", "涩谷"], "scenic", "日本", "日本", "东京都涩谷区", [139.7020, 35.6585], "1.5h", "JP¥2,500", "提前2周抢落日场", "东京最火360度露天高空观景台，俯瞰涩谷十字路口人潮。"),
        ("东京迪士尼度假区", "东京迪士尼", ["Tokyo Disneyland", "DisneySea"], "scenic", "日本", "日本", "千叶县浦安市", [139.8804, 35.6329], "全天", "JP¥8,400起", "官方App购票", "包含迪士尼乐园与全球唯一迪士尼海洋两大主题园区。"),
        ("河口湖 · 富士山全景", "富士山河口湖", ["富士山", "Mount Fuji", "Kawaguchiko"], "scenic", "日本", "日本", "山梨县富士河口湖町", [138.7686, 35.5171], "半天", "免费", "免预约", "观赏富士山倒影与天上山缆车全景的最佳湖畔胜地。"),
        ("镰仓高校前 · 江之电", "镰仓高校前", ["Kamakura", "镰仓"], "scenic", "日本", "日本", "神奈川县镰仓市", [139.5005, 35.3067], "2h", "免费", "免预约", "湘南海岸蔚蓝海景与江之电百年绿色电车经典打卡地。"),
        ("箱根芦之湖 · 海上鸟居", "箱根芦之湖", ["Hakone", "箱根"], "scenic", "日本", "日本", "神奈川县箱根町", [139.0256, 35.2039], "半天", "周游券", "免预约", "火山口湖泊温泉胜地，乘海贼船同框箱根神社水上鸟居与富士山。"),
        ("京都清水寺 · 二三年坂", "清水寺", ["Kiyomizu-dera", "京都"], "ancient", "日本", "日本", "京都市东山区", [135.7850, 34.9949], "2.5h", "JP¥500", "现场购票", "世界文化遗产悬空木造清水舞台，漫步二年坂三年坂古街。"),
        ("伏见稻荷大社(千本鸟居)", "伏见稻荷", ["Fushimi Inari", "千本鸟居"], "ancient", "日本", "日本", "京都市伏见区", [135.7727, 34.9671], "2h", "免费", "免预约", "绵延稻荷山麓的朱红色千本鸟居长廊，京都最具代表性视觉符号。"),
        ("金阁寺(鹿苑寺)", "金阁寺", ["Kinkaku-ji"], "ancient", "日本", "日本", "京都市北区", [135.7292, 35.0394], "1.5h", "JP¥500", "现场购票", "镜湖池畔金箔辉映的室町时代名园古刹。"),
        ("奈良公园 · 东大寺", "奈良公园", ["Nara Park", "奈良小鹿"], "scenic", "日本", "日本", "奈良市", [135.8430, 34.6851], "3h", "免费/东大寺JP¥800", "免预约", "千年古都草坪梅花鹿群与世界最大木造建筑东大寺大佛殿。"),
        ("大阪城公园 · 天守阁", "大阪城", ["Osaka Castle", "大阪"], "ancient", "日本", "日本", "大阪市中央区", [135.5262, 34.6873], "2h", "JP¥600", "线上/现场购票", "日本三大名城之一，护城河巨石城垣与丰臣秀吉历史文化象征。"),
        ("道顿堀 · 心斋桥美食街", "道顿堀", ["Dotonbori", "心斋桥"], "food", "日本", "日本", "大阪市中央区", [135.5013, 34.6687], "2h", "美食街区", "免预约", "格力高霓虹跑男广告牌、章鱼烧与大阪烧云集的关西美食核心。"),
        ("日本环球影城(USJ)", "日本环球影城", ["USJ", "Universal Studios Japan"], "scenic", "日本", "日本", "大阪市此花区", [135.4323, 34.6654], "全天", "JP¥8,600起", "提前买快通票", "超级任天堂世界马力欧园区与哈利波特魔法世界亚洲旗舰乐园。"),
        ("札幌大通公园 · 狸小路", "札幌大通公园", ["Sapporo", "札幌"], "scenic", "日本", "日本", "北海道札幌市", [141.3508, 43.0600], "2h", "免费", "免预约", "北海道首府城市绿轴，冬季札幌冰雪节主会场。"),
        ("小樽运河 · 玻璃八音盒街", "小樽运河", ["Otaru Canal", "小樽"], "ancient", "日本", "日本", "北海道小樽市", [141.0031, 43.1992], "3h", "免费", "免预约", "红砖仓库群与煤气灯倒映的浪漫海港运河小镇。"),
        ("冲绳美丽海水族馆", "美丽海水族馆", ["Churaumi Aquarium", "冲绳"], "scenic", "日本", "日本", "冲绳县本部町", [127.8779, 26.6943], "3h", "JP¥2,180", "便利店/线上购票", "黑潮之海巨型水槽鲸鲨与鬼蝠鲼巡游，冲绳北部海景必去地标。"),
        # Korea
        ("首尔景福宫 · 北村韩屋村", "首尔景福宫", ["Gyeongbokgung", "首尔", "Seoul"], "ancient", "韩国", "韩国", "首尔钟路区", [126.9770, 37.5796], "2.5h", "₩3,000", "穿韩服免门票", "朝鲜王朝正宫建筑群，毗邻三清洞与北村传统韩屋街区。"),
        ("明洞商圈 · N首尔塔", "南山首尔塔", ["Myeongdong", "N Seoul Tower", "明洞"], "scenic", "韩国", "韩国", "首尔中区", [126.9882, 37.5512], "2.5h", "缆车₩15,000", "现场/线上购票", "登南山俯瞰汉江与首尔全景，山下即明洞购物美食街。"),
        ("釜山海云台 · 蓝线公园胶囊小火车", "釜山海云台", ["Haeundae", "釜山", "Busan"], "scenic", "韩国", "韩国", "釜山海云台区", [129.1604, 35.1587], "3h", "小火车₩35,000", "提前官网预约", "釜山浪漫海岸线沙滩与青沙浦空中海岸胶囊列车。"),
        ("济州岛城山日出峰 · 牛岛", "城山日出峰", ["Seongsan Ilchulbong", "济州岛", "Jeju"], "scenic", "韩国", "韩国", "济州西归浦市", [126.9425, 33.4584], "3h", "₩5,000", "现场购票", "世界自然遗产海底火山口绝壁，隔海乘轮渡15分钟可达牛岛环岛骑行。"),
        # Europe
        ("巴黎埃菲尔铁塔", "埃菲尔铁塔", ["Eiffel Tower", "巴黎", "Paris"], "scenic", "法国", "法国", "巴黎第七区", [2.2945, 48.8584], "2h", "€29.4(登顶)", "提前官网预约", "塞纳河畔战神广场330米镂空铁塔，法兰西浪漫象征。"),
        ("卢浮宫博物馆", "卢浮宫", ["Louvre Museum", "Louvre"], "museum", "法国", "法国", "巴黎第一区", [2.3376, 48.8606], "3~4h", "€22", "必须分时预约", "世界四大博物馆之首，馆藏蒙娜丽莎、断臂维纳斯与胜利女神。"),
        ("巴黎凯旋门 · 香榭丽舍大街", "巴黎凯旋门", ["Arc de Triomphe"], "scenic", "法国", "法国", "巴黎第八区", [2.2950, 48.8738], "1.5h", "€16", "线上购票", "星形广场12条大道放射中心，登顶可拍埃菲尔铁塔中轴线全景。"),
        ("巴黎歌剧院精品酒店", "巴黎歌剧院酒店", ["Paris Opera Hotel"], "hotel", "法国", "法国", "巴黎第九区", [2.3319, 48.8719], "连住", "€260/晚", "已订妥", "紧邻加尼叶歌剧院与老佛爷百货，步行可达卢浮宫。"),
        ("巴黎里昂火车站", "巴黎里昂站", ["Paris Gare de Lyon"], "hub", "法国", "法国", "巴黎第十二区", [2.3735, 48.8448], "车站", "TGV枢纽", "提前订座", "前往瑞士苏黎世、日内瓦、里昂及南法蔚蓝海岸的TGV高铁始发站。"),
        ("尼斯天使湾 · 英国人漫步大道", "尼斯天使湾", ["Nice", "蔚蓝海岸"], "scenic", "法国", "法国", "滨海阿尔卑斯省", [7.2653, 43.6947], "2.5h", "免费", "免预约", "南法蔚蓝海岸弧形宝石蓝海湾，顺路可游埃兹小镇与摩纳哥。"),
        ("伦敦大本钟 · 伦敦眼", "伦敦大本钟", ["Big Ben", "London Eye", "伦敦", "London"], "scenic", "英国", "英国", "威斯敏斯特", [-0.1246, 51.5007], "2h", "外观免费/伦敦眼£32", "线上购票", "泰晤士河畔威斯敏斯特宫哥特式钟楼与巨型摩天轮。"),
        ("大英博物馆", "大英博物馆", ["British Museum"], "museum", "英国", "英国", "布卢姆斯伯里", [-0.1269, 51.5194], "3h", "免费", "官网免费预约", "馆藏罗塞塔石碑、帕特农神庙雕塑与中国馆珍品的世界级博物馆。"),
        ("爱丁堡城堡 · 皇家英里大道", "爱丁堡城堡", ["Edinburgh Castle", "爱丁堡"], "ancient", "英国", "英国", "苏格兰爱丁堡", [-3.1999, 55.9486], "2.5h", "£19.5", "提前官网购票", "矗立死火山岩顶的苏格兰千年皇家要塞，俯瞰爱丁堡中世纪老城。"),
        ("苏黎世中央车站 · 班霍夫大街", "苏黎世中央站", ["Zurich HB", "苏黎世", "Zurich"], "hub", "瑞士", "瑞士", "苏黎世", [8.5402, 47.3782], "2h", "城际枢纽", "免预约", "瑞士最大铁路交通枢纽，出站即班霍夫大街与苏黎世湖畔。"),
        ("卢塞恩卡佩尔廊桥 · 琉森湖", "卢塞恩廊桥", ["Lucerne", "琉森", "Kapellbrucke"], "ancient", "瑞士", "瑞士", "卢塞恩", [8.3075, 47.0516], "2h", "免费", "免预约", "14世纪欧洲最古老木制花桥与水塔，背靠皮拉图斯雪山。"),
        ("因特拉肯 · 少女峰欧洲屋脊", "少女峰", ["Jungfraujoch", "因特拉肯", "Interlaken"], "scenic", "瑞士", "瑞士", "伯尔尼高地", [7.9854, 46.5475], "全天", "CHF 210(齿轮火车)", "瑞士通票折扣", "乘百年艾格快线缆车与齿轮火车直上海拔3454米阿莱奇冰川观景台。"),
        ("因特拉肯雪山景观酒店", "因特拉肯酒店", ["Interlaken Alpine Hotel"], "hotel", "瑞士", "瑞士", "因特拉肯", [7.8590, 46.6863], "连住", "CHF 280/晚", "已订妥", "位于图恩湖与布里恩茨湖之间，推窗直视少女峰雪山。"),
        ("采尔马特 · 马特洪峰", "马特洪峰", ["Zermatt", "Matterhorn", "采尔马特"], "scenic", "瑞士", "瑞士", "瓦莱州", [7.7491, 46.0207], "半天", "CHF 126(戈尔内格拉特)", "无车环保小镇", "阿尔卑斯山最完美三角锥雪峰，戈尔内格拉特高山火车看金色日照金山。"),
        ("德国新天鹅堡", "新天鹅堡", ["Neuschwanstein Castle", "福森"], "scenic", "德国", "德国", "巴伐利亚州", [10.7498, 47.5576], "3h", "€18", "必须提前官网抢票", "路德维希二世童话城堡，迪士尼睡美人城堡原型，玛丽安桥机位绝佳。"),
        ("慕尼黑玛利亚广场", "慕尼黑玛利亚广场", ["Munich", "慕尼黑", "Marienplatz"], "ancient", "德国", "德国", "巴伐利亚州", [11.5755, 48.1374], "2h", "免费", "免预约", "巴伐利亚首府心脏，新市政厅木偶钟表演与皇家啤酒屋所在地。"),
        ("柏林勃兰登堡门", "勃兰登堡门", ["Brandenburg Gate", "柏林", "Berlin"], "scenic", "德国", "德国", "柏林", [13.3777, 52.5163], "1.5h", "免费", "国会大厦需预约", "新古典主义凯旋门与德国统一历史象征。"),
        ("米兰大教堂(Duomo)", "米兰大教堂", ["Milan Cathedral", "米兰", "Milan"], "scenic", "意大利", "意大利", "伦巴第", [9.1919, 45.4641], "2.5h", "€20(含登顶)", "提前线上购票", "历时六个世纪建成的白色大理石哥特式尖塔森林，推荐登顶漫步屋脊。"),
        ("威尼斯圣马可广场 · 贡多拉", "威尼斯圣马可广场", ["Venice", "威尼斯", "San Marco"], "ancient", "意大利", "意大利", "威尼托", [12.3388, 45.4342], "半天", "广场免费", "大教堂提前预约", "亚得里亚海水城核心，“欧洲最美客厅”与叹息桥、大运河水上巴士起点。"),
        ("威尼斯主岛罗马广场码头", "威尼斯本岛码头", ["Piazzale Roma Venice"], "hub", "意大利", "意大利", "威尼托", [12.3184, 45.4381], "换乘点", "水上巴士€9.5", "现场购票", "自驾车进入威尼斯的终点停车岛，在此换乘水上巴士轮渡前往圣马可广场。"),
        ("佛罗伦萨圣母百花大教堂", "圣母百花大教堂", ["Florence", "佛罗伦萨", "翡冷翠"], "ancient", "意大利", "意大利", "托斯卡纳", [11.2560, 43.7731], "3h", "穹顶联票€30", "穹顶须提前预约", "文艺复兴发源地地标，布鲁内莱斯基红砖大穹顶与乌菲兹美术馆。"),
        ("佛罗伦萨阿诺河古迹酒店", "佛罗伦萨古迹酒店", ["Florence Ponte Vecchio Hotel"], "hotel", "意大利", "意大利", "托斯卡纳", [11.2531, 43.7687], "住宿", "€230/晚", "已订妥", "毗邻老桥与领主广场，托斯卡纳自驾进城外围停车便利。"),
        ("罗马斗兽场 · 古罗马广场", "罗马斗兽场", ["Colosseum", "罗马", "Rome"], "ancient", "意大利", "意大利", "拉齐奥", [12.4922, 41.8902], "3h", "€18", "提前官网实名抢票", "世界新七大奇迹之一，两千年古罗马帝国圆形竞技场遗址。"),
        ("梵蒂冈博物馆 · 圣彼得大教堂", "圣彼得大教堂", ["Vatican", "梵蒂冈"], "museum", "意大利", "意大利", "梵蒂冈", [12.4539, 41.9022], "3.5h", "博物馆€20/大教堂免费", "博物馆必须预约", "米开朗基罗《创世纪》西斯廷礼拜堂与世界天主教中心广场。"),
        ("巴塞罗那圣家堂", "圣家堂", ["Sagrada Familia", "巴塞罗那", "Barcelona"], "scenic", "西班牙", "西班牙", "加泰罗尼亚", [2.1744, 41.4036], "2.5h", "€26~€36", "必须提前官网购票", "高迪倾注毕生心血的现代主义建筑神作，彩绘玻璃光影震撼人心。"),
        ("马德里皇宫", "马德里皇宫", ["Madrid", "马德里"], "ancient", "西班牙", "西班牙", "马德里", [-3.7143, 40.4180], "2h", "€14", "线上购票", "欧洲规模第三大皇宫建筑群，融合巴洛克与新古典主义。"),
        ("雅典卫城(帕特农神庙)", "雅典卫城", ["Acropolis", "雅典", "Athens"], "ancient", "希腊", "希腊", "阿提卡", [23.7257, 37.9715], "2.5h", "€20", "分时预约", "古希腊文明最高杰作，矗立雅典高山之巅俯瞰爱琴海古城。"),
        ("圣托里尼伊亚蓝顶教堂", "圣托里尼伊亚小镇", ["Santorini", "Oia", "圣托里尼"], "scenic", "希腊", "希腊", "南爱琴海", [25.3753, 36.4618], "半天", "免费", "餐厅观景需预订", "爱琴海火山口悬崖纯白小镇与世界最美爱琴海落日。"),
        ("冰岛蓝湖温泉(Blue Lagoon)", "蓝湖温泉", ["Blue Lagoon", "雷克雅未克", "Reykjavik"], "scenic", "冰岛", "冰岛", "雷克雅内斯半岛", [-22.4495, 63.8804], "3h", "约€85起", "必须提前预约时段", "黑色火山熔岩原中的奶蓝色地热硅泥温泉，紧邻凯夫拉维克国际机场。"),
        ("冰岛杰古沙龙冰河湖 · 钻石沙滩", "杰古沙龙冰河湖", ["Jokulsarlon", "冰河湖"], "scenic", "冰岛", "冰岛", "瓦特纳冰川南缘", [-16.1794, 64.0484], "2.5h", "免费/两栖船€45", "游船需预约", "冰岛1号环岛公路精华，千年蓝色浮冰漂流入海搁浅黑沙滩。"),
        ("挪威罗弗敦群岛(雷讷渔村)", "罗弗敦群岛", ["Lofoten", "Reine", "奥斯陆"], "scenic", "挪威", "挪威", "诺尔兰郡", [13.0896, 67.9325], "全天", "免费", "自驾胜地", "北极圈内险峻峡湾花岗岩峰林与红色高脚木屋渔村仙境。"),
        ("奥地利哈尔施塔特湖畔小镇", "哈尔施塔特", ["Hallstatt", "维也纳"], "ancient", "奥地利", "奥地利", "上奥地利州", [13.6493, 47.5622], "3h", "免费", "免预约", "世界文化遗产阿尔卑斯盐矿明信片湖畔童话小镇。"),
        ("布拉格查理大桥 · 布拉格城堡", "布拉格查理大桥", ["Prague", "布拉格"], "ancient", "捷克", "捷克", "布拉格", [14.4114, 50.0865], "3h", "大桥免费", "免预约", "伏尔塔瓦河上14世纪哥特式石桥，通往千塔之城布拉格古堡。"),
        ("莫斯科红场 · 克里姆林宫", "莫斯科红场", ["Red Square", "莫斯科", "Moscow"], "ancient", "俄罗斯", "莫斯科市", "莫斯科中心区", [37.6208, 55.7539], "3h", "红场免费/克宫₽1000", "克宫提前购票", "圣瓦西里升天大教堂洋葱头彩顶、克里姆林宫红墙与古姆百货。"),
        ("贝加尔湖奥利洪岛(蓝冰)", "贝加尔湖", ["Lake Baikal", "伊尔库茨克"], "scenic", "俄罗斯", "伊尔库茨克州", "奥利洪岛", [107.3450, 53.1950], "全天", "上岛环保票", "包车/气垫船", "西伯利亚蓝眼睛，冬季梦幻气泡冰与萨满岩日落胜地。"),
        # Middle East & Africa
        ("伊斯坦布尔蓝色清真寺 · 圣索菲亚", "伊斯坦布尔老城", ["Istanbul", "蓝色清真寺", "Hagia Sophia"], "ancient", "土耳其", "土耳其", "苏丹艾哈迈德区", [28.9768, 41.0054], "3h", "圣索菲亚€25", "现场/线上购票", "横跨欧亚博斯普鲁斯海峡的千年帝国古都地标群。"),
        ("卡帕多奇亚热气球(格雷梅)", "卡帕多奇亚", ["Cappadocia", "格雷梅"], "scenic", "土耳其", "土耳其", "内夫谢希尔", [34.8289, 38.6431], "半天", "热气球约€180", "提前预订看天气", "月球地貌精灵烟囱岩林，清晨百只热气球同升奇观。"),
        ("迪拜哈利法塔 · 迪拜购物中心", "哈利法塔", ["Burj Khalifa", "迪拜", "Dubai"], "scenic", "阿联酋", "阿联酋", "迪拜市中心", [55.2744, 25.1972], "3h", "AED 179起", "提前预约日落场", "828米世界第一高楼，楼下即世界最大音乐喷泉与Dubai Mall。"),
        ("阿布扎比谢赫扎耶德大清真寺", "谢赫扎耶德大清真寺", ["Abu Dhabi", "阿布扎比大清真寺"], "scenic", "阿联酋", "阿联酋", "阿布扎比", [54.4750, 24.4128], "2h", "免费", "官网免费登记二维码", "汉白玉纯白穹顶、施华洛世奇水晶吊灯与世界最大手工波斯地毯。"),
        ("开罗吉萨金字塔群 · 狮身人面像", "吉萨金字塔", ["Pyramids of Giza", "金字塔", "开罗", "Cairo"], "ancient", "埃及", "埃及", "吉萨", [31.1342, 29.9792], "3h", "约EGP 540", "刷卡购票", "世界古代七大奇迹唯一幸存者，胡夫金字塔与大埃及博物馆交相辉映。"),
        ("卢克索卡纳克神庙 · 帝王谷", "卢克索神庙", ["Luxor", "卢克索"], "ancient", "埃及", "埃及", "卢克索", [32.6573, 25.7188], "全天", "约EGP 600", "现场购票", "古埃及新王国首都底比斯遗址，巨型石柱大厅与法老彩绘陵墓。"),
        ("摩洛哥舍夫沙万蓝城", "舍夫沙万蓝城", ["Chefchaouen", "马拉喀什", "卡萨布兰卡"], "ancient", "摩洛哥", "摩洛哥", "丹吉尔-得土安", [-5.2636, 35.1688], "3h", "免费", "免预约", "里夫山脉深处层叠梦幻蓝白阶梯山城。"),
        ("肯尼亚马赛马拉国家保护区", "马赛马拉国家公园", ["Maasai Mara", "内罗毕"], "scenic", "肯尼亚", "肯尼亚", "纳罗克", [35.1439, -1.4931], "全天", "$100~$200/天", "越野Safari预订", "东非大草原动物大迁徙核心舞台，追踪非洲五霸与马拉河天国之渡。"),
        ("开普敦好望角 · 桌山", "好望角", ["Cape of Good Hope", "开普敦", "Cape Town"], "scenic", "南非", "南非", "西开普省", [18.4740, -34.3568], "半天", "ZAR 400", "现场刷卡", "非洲大陆西南端大西洋与印度洋交汇惊涛骇浪地标。"),
        ("马尔代夫马累 · 珊瑚环礁水屋", "马尔代夫马累", ["Maldives", "马累", "Male"], "scenic", "马尔代夫", "马尔代夫", "北马累环礁", [73.5093, 4.1755], "多日度假", "一岛一酒店", "快艇/水飞上岛", "印度洋碎钻般白沙潟湖与珊瑚礁浮潜水屋度假天堂。"),
        # Americas
        ("纽约时代广场 · 曼哈顿中城", "时代广场", ["Times Square", "纽约", "New York"], "scenic", "美国", "纽约州", "曼哈顿", [-73.9855, 40.7580], "2h", "免费", "免预约", "世界十字路口百老汇剧院区，巨幕霓虹不夜城。"),
        ("纽约自由女神像", "自由女神像", ["Statue of Liberty", "自由女神"], "scenic", "美国", "纽约州", "纽约港自由岛", [-74.0445, 40.6892], "3h", "$25(含轮渡)", "基座/皇冠提前预约", "炮台公园乘轮渡登岛，美国独立历史象征与曼哈顿天际线远眺点。"),
        ("旧金山金门大桥 · 渔人码头", "金门大桥", ["Golden Gate Bridge", "旧金山", "San Francisco"], "scenic", "美国", "加利福尼亚州", "旧金山", [-122.4783, 37.8199], "2h", "观景免费", "免预约", "跨越金门海峡的国际橘悬索巨桥，加州1号公路自驾北起点。"),
        ("加州1号公路 · 大苏尔比克斯比大桥", "大苏尔1号公路", ["Big Sur", "加州1号公路", "Bixby Bridge"], "scenic", "美国", "加利福尼亚州", "蒙特雷县", [-121.9018, 36.3714], "3h", "免费", "出发前查封路公告", "太平洋悬崖惊涛拍岸的世界最美沿海自驾公路核心路段。"),
        ("优胜美地国家公园(半圆顶)", "优胜美地", ["Yosemite", "优胜美地国家公园"], "scenic", "美国", "加利福尼亚州", "马里波萨县", [-119.5383, 37.8651], "全天", "$35/车", "旺季入园需预约", "内华达山脉冰川切割花岗岩巨壁、酋长岩与新娘面纱瀑布。"),
        ("洛杉矶好莱坞星光大道 · 格里菲斯天文台", "好莱坞星光大道", ["Hollywood", "洛杉矶", "Los Angeles"], "scenic", "美国", "加利福尼亚州", "洛杉矶", [-118.3267, 34.1016], "3h", "免费", "免预约", "世界电影工业中心，傍晚登格里菲斯天文台看HOLLYWOOD标志与洛城夜景。"),
        ("拉斯维加斯大道 · 百乐宫喷泉", "拉斯维加斯大道", ["Las Vegas Strip", "拉斯维加斯"], "scenic", "美国", "内华达州", "克拉克县", [-115.1728, 36.1147], "半天", "免费", "Sphere球体馆需购票", "美西国家公园环线大本营，沙漠璀璨主题酒店群与MSG Sphere地标。"),
        ("科罗拉多大峡谷国家公园(南缘)", "科罗拉多大峡谷", ["Grand Canyon", "大峡谷"], "scenic", "美国", "亚利桑那州", "可可尼诺县", [-112.1401, 36.0544], "半天", "$35/车", "现场购票", "亿万年科罗拉多河切割出的赤红壮阔峡谷奇观，马瑟点日落震撼。"),
        ("佩吉市羚羊彩穴 · 马蹄湾", "羚羊彩穴", ["Antelope Canyon", "马蹄湾", "Horseshoe Bend"], "scenic", "美国", "亚利桑那州", "佩吉市", [-111.3743, 36.8619], "3h", "约$85(印第安向导团)", "必须提前预约参团", "红砂岩狭缝峡谷正午奇幻光柱与科罗拉多河270度U型大拐弯。"),
        ("黄石国家公园(大棱镜/老忠实泉)", "黄石国家公园", ["Yellowstone", "黄石"], "scenic", "美国", "怀俄明州", "帕克县", [-110.8381, 44.5250], "2~3天", "$35/车", "园内木屋提前半年订", "世界第一个国家公园，七彩大棱镜温泉、老忠实间歇泉与北美野牛群。"),
        ("夏威夷檀香山威基基海滩 · 珍珠港", "威基基海滩", ["Waikiki Beach", "夏威夷", "Honolulu"], "scenic", "美国", "夏威夷州", "欧胡岛", [-157.8292, 21.2793], "半天", "免费", "钻石头山需预约", "背靠钻石头火山口的太平洋冲浪度假海滩。"),
        ("加拿大班夫国家公园(露易丝湖)", "班夫露易丝湖", ["Banff", "Lake Louise", "班夫"], "scenic", "加拿大", "艾伯塔省", "班夫", [-116.2165, 51.4167], "全天", "CAD 22/车", "梦莲湖需预约接驳车", "落基山脉翡翠色冰川湖泊与维多利亚冰川倒影胜境。"),
        ("尼亚加拉大瀑布", "尼亚加拉大瀑布", ["Niagara Falls", "多伦多"], "scenic", "加拿大", "安大略省", "尼亚加拉瀑布城", [-79.0749, 43.0799], "3h", "观景免费/游船CAD 40", "线上购票", "美加边境马蹄形跨国雷霆巨瀑，乘雾中少女号直抵瀑布水雾中心。"),
        ("墨西哥坎昆 · 奇琴伊察玛雅金字塔", "奇琴伊察", ["Chichen Itza", "坎昆", "Cancun"], "ancient", "墨西哥", "墨西哥", "尤卡坦半岛", [-88.5678, 20.6843], "半天", "约$38", "现场/线上购票", "世界新七大奇迹羽蛇神玛雅金字塔与天然天坑溶洞群。"),
        ("秘鲁马丘比丘天空之城", "马丘比丘", ["Machu Picchu", "库斯科", "利马"], "ancient", "秘鲁", "秘鲁", "库斯科大区", [-72.5450, -13.1631], "半天", "约$45+观光火车", "必须提前数月选线路抢票", "安第斯山脉海拔2430米山脊上的印加帝国失落之城。"),
        ("里约热内卢基督山 · 科帕卡巴纳海滩", "里约基督山", ["Christ the Redeemer", "里约热内卢", "Rio"], "scenic", "巴西", "里约热内卢州", "里约热内卢", [-43.2105, -22.9519], "3h", "约BRL 117", "乘登山小火车", "科尔科瓦多山顶张开双臂俯瞰瓜纳巴拉湾与糖面包山的巴西地标。"),
        # Oceania
        ("悉尼歌剧院 · 悉尼海港大桥", "悉尼歌剧院", ["Sydney Opera House", "悉尼", "Sydney"], "scenic", "澳大利亚", "新南威尔士州", "环形码头", [151.2153, -33.8568], "2.5h", "外观免费/入内A$45", "中文导览需预约", "20世纪最具辨识度的白帆建筑杰作，环形码头乘轮渡看海港全景。"),
        ("大洋路 · 十二门徒岩", "十二门徒岩", ["Twelve Apostles", "大洋路", "墨尔本"], "scenic", "澳大利亚", "维多利亚州", "坎贝尔港", [143.1043, -38.6657], "半天", "免费", "直升机观景可现场订", "南大洋惊涛蚀刻出的石灰岩海蚀柱群，澳大利亚最著名海岸自驾终点。"),
        ("凯恩斯大堡礁", "大堡礁", ["Great Barrier Reef", "凯恩斯", "Cairns"], "scenic", "澳大利亚", "昆士兰州", "凯恩斯外堡礁", [145.7781, -16.9186], "全天", "出海游船A$260起", "提前预订外堡礁双体船", "世界最大珊瑚礁生态系统，浮潜深潜与观光飞机俯瞰心形礁。"),
        ("乌鲁鲁(艾尔斯岩)", "乌鲁鲁", ["Uluru", "Ayers Rock"], "scenic", "澳大利亚", "北领地", "红土中心", [131.0369, -25.3444], "半天", "A$38(3日票)", "官网购票", "澳大利亚红土荒漠中心348米单体红色巨岩，日出日落幻化烈焰色彩。"),
        ("奥克兰天空塔 · 霍比特人村", "霍比特人村", ["Hobbiton", "奥克兰", "Auckland"], "scenic", "新西兰", "新西兰", "怀卡托玛塔玛塔", [175.6830, -37.8721], "3h", "NZ$120", "必须提前官网预约团次", "《魔戒》与《霍比特人》夏尔袋底洞真实电影庄园绿洲。"),
        ("蒂卡普湖 · 好牧羊人教堂(暗夜星空)", "蒂卡普湖", ["Lake Tekapo", "库克山"], "scenic", "新西兰", "新西兰", "坎特伯雷", [170.4820, -44.0036], "2.5h", "免费", "观星团需预约", "南阿尔卑斯冰川融水牛奶蓝湖泊、鲁冰花海与国际黑暗天空保护区。"),
        ("皇后镇天空缆车 · 瓦卡蒂普湖", "皇后镇", ["Queenstown", "瓦纳卡"], "scenic", "新西兰", "新西兰", "奥塔哥", [168.6626, -45.0312], "半天", "缆车+滑板车NZ$85", "线上购票", "世界极限运动之都，乘Skyline缆车俯瞰瓦卡蒂普湖与卓越山脉。"),
        ("米尔福德峡湾", "米尔福德峡湾", ["Milford Sound"], "scenic", "新西兰", "新西兰", "峡湾国家公园", [167.9256, -44.6716], "半天", "游船NZ$135起", "提前预订游船", "冰川雕琢垂直千米峭壁与飞瀑直落塔斯曼海的世界自然遗产峡湾。"),
        ("斐济楠迪 · 玛玛努卡外岛", "斐济楠迪", ["Fiji", "Nadi", "斐济"], "scenic", "斐济", "斐济", "维提岛", [177.4500, -17.7765], "多日跳岛", "双体船跳岛", "免签海岛", "南太平洋彩色软珊瑚天堂，迎接全球最早一缕阳光的度假群岛。")
    ]
    seen_places = set()
    for p in curated:
        seen_places.add((p[0], p[4]))
        places.append(list(p))

    # Add major international hub airports from ne_10m_airports
    PRIORITY_IATA = {
        "NRT", "HND", "KIX", "CTS", "OKA", "FUK", "NGO", "ICN", "GMP", "CJU", "PUS",
        "LHR", "LGW", "EDI", "MAN", "CDG", "ORY", "NCE", "LYS", "FRA", "MUC", "BER",
        "FCO", "MXP", "VCE", "NAP", "BCN", "MAD", "LIS", "ZRH", "GVA", "VIE", "PRG",
        "BUD", "WAW", "AMS", "BRU", "CPH", "ARN", "OSL", "HEL", "KEF", "ATH", "IST",
        "SAW", "SVO", "LED", "TBS", "DXB", "AUH", "DOH", "RUH", "JED", "AMM", "CAI",
        "CMN", "RAK", "NBO", "JRO", "CPT", "JNB", "MRU", "SEZ", "MLE", "CMB", "KTM",
        "DEL", "BOM", "JFK", "EWR", "BOS", "IAD", "ORD", "ATL", "DFW", "MIA", "MCO",
        "LAX", "SFO", "SAN", "LAS", "SEA", "SLC", "DEN", "HNL", "ANC", "YVR", "YYC",
        "YYZ", "YUL", "MEX", "CUN", "LIM", "BOG", "GRU", "GIG", "EZE", "SCL",
        "SYD", "MEL", "BNE", "CNS", "PER", "AKL", "CHC", "ZQN", "NAN", "PPT"
    }
    airport_count = 0
    for af in airports.get("features", []):
        pr = af.get("properties", {})
        iata = str(pr.get("iata_code") or "").strip().upper()
        if iata not in PRIORITY_IATA:
            continue
        geom = af.get("geometry") or {}
        coords = geom.get("coordinates") or []
        if len(coords) < 2:
            continue
        lng, lat = round(float(coords[0]), 4), round(float(coords[1]), 4)
        # Map airport to country
        zh_nm = to_simp(pr.get("name_zh") or pr.get("name_zht") or pr.get("name") or iata)
        en_nm = str(pr.get("name") or iata).strip()
        if iata not in zh_nm:
            disp_nm = f"{zh_nm}({iata})"
        else:
            disp_nm = zh_nm
        # Determine country via nearest/containing country in COUNTRY_ZH or airport location
        wiki = str(pr.get("wikipedia") or "")
        country_zh = "国际枢纽"
        city_zh = ""
        # Match against grouped centroids/bboxes? Quick lookup by IATA country map:
        IATA_COUNTRY = {
            "NRT": ("日本", "日本"), "HND": ("日本", "日本"), "KIX": ("日本", "日本"), "CTS": ("日本", "日本"), "OKA": ("日本", "日本"), "FUK": ("日本", "日本"), "NGO": ("日本", "日本"),
            "ICN": ("韩国", "韩国"), "GMP": ("韩国", "韩国"), "CJU": ("韩国", "韩国"), "PUS": ("韩国", "韩国"),
            "LHR": ("英国", "英国"), "LGW": ("英国", "英国"), "EDI": ("英国", "英国"), "MAN": ("英国", "英国"),
            "CDG": ("法国", "法国"), "ORY": ("法国", "法国"), "NCE": ("法国", "法国"), "LYS": ("法国", "法国"),
            "FRA": ("德国", "德国"), "MUC": ("德国", "德国"), "BER": ("德国", "德国"),
            "FCO": ("意大利", "意大利"), "MXP": ("意大利", "意大利"), "VCE": ("意大利", "意大利"), "NAP": ("意大利", "意大利"),
            "BCN": ("西班牙", "西班牙"), "MAD": ("西班牙", "西班牙"), "LIS": ("葡萄牙", "葡萄牙"),
            "ZRH": ("瑞士", "瑞士"), "GVA": ("瑞士", "瑞士"), "VIE": ("奥地利", "奥地利"), "PRG": ("捷克", "捷克"),
            "BUD": ("匈牙利", "匈牙利"), "WAW": ("波兰", "波兰"), "AMS": ("荷兰", "荷兰"), "BRU": ("比利时", "比利时"),
            "CPH": ("丹麦", "丹麦"), "ARN": ("瑞典", "瑞典"), "OSL": ("挪威", "挪威"), "HEL": ("芬兰", "芬兰"),
            "KEF": ("冰岛", "冰岛"), "ATH": ("希腊", "希腊"), "IST": ("土耳其", "土耳其"), "SAW": ("土耳其", "土耳其"),
            "SVO": ("俄罗斯", "莫斯科州"), "LED": ("俄罗斯", "圣彼得堡市"), "TBS": ("格鲁吉亚", "格鲁吉亚"),
            "DXB": ("阿联酋", "阿联酋"), "AUH": ("阿联酋", "阿联酋"), "DOH": ("卡塔尔", "卡塔尔"),
            "RUH": ("沙特阿拉伯", "沙特阿拉伯"), "JED": ("沙特阿拉伯", "沙特阿拉伯"), "AMM": ("约旦", "约旦"),
            "CAI": ("埃及", "埃及"), "CMN": ("摩洛哥", "摩洛哥"), "RAK": ("摩洛哥", "摩洛哥"),
            "NBO": ("肯尼亚", "肯尼亚"), "JRO": ("坦桑尼亚", "坦桑尼亚"), "CPT": ("南非", "南非"), "JNB": ("南非", "南非"),
            "MRU": ("毛里求斯", "毛里求斯"), "SEZ": ("塞舌尔", "塞舌尔"), "MLE": ("马尔代夫", "马尔代夫"),
            "CMB": ("斯里兰卡", "斯里兰卡"), "KTM": ("尼泊尔", "尼泊尔"), "DEL": ("印度", "德里国家首都辖区"), "BOM": ("印度", "马哈拉施特拉邦"),
            "JFK": ("美国", "纽约州"), "EWR": ("美国", "新泽西州"), "BOS": ("美国", "马萨诸塞州"), "IAD": ("美国", "弗吉尼亚州"),
            "ORD": ("美国", "伊利诺伊州"), "ATL": ("美国", "佐治亚州"), "DFW": ("美国", "得克萨斯州"), "MIA": ("美国", "佛罗里达州"), "MCO": ("美国", "佛罗里达州"),
            "LAX": ("美国", "加利福尼亚州"), "SFO": ("美国", "加利福尼亚州"), "SAN": ("美国", "加利福尼亚州"),
            "LAS": ("美国", "内华达州"), "SEA": ("美国", "华盛顿州"), "SLC": ("美国", "犹他州"), "DEN": ("美国", "科罗拉多州"),
            "HNL": ("美国", "夏威夷州"), "ANC": ("美国", "阿拉斯加州"),
            "YVR": ("加拿大", "不列颠哥伦比亚省"), "YYC": ("加拿大", "艾伯塔省"), "YYZ": ("加拿大", "安大略省"), "YUL": ("加拿大", "魁北克省"),
            "MEX": ("墨西哥", "墨西哥"), "CUN": ("墨西哥", "墨西哥"), "LIM": ("秘鲁", "秘鲁"), "BOG": ("哥伦比亚", "哥伦比亚"),
            "GRU": ("巴西", "圣保罗州"), "GIG": ("巴西", "里约热内卢州"), "EZE": ("阿根廷", "阿根廷"), "SCL": ("智利", "智利"),
            "SYD": ("澳大利亚", "新南威尔士州"), "MEL": ("澳大利亚", "维多利亚州"), "BNE": ("澳大利亚", "昆士兰州"), "CNS": ("澳大利亚", "昆士兰州"), "PER": ("澳大利亚", "西澳大利亚州"),
            "AKL": ("新西兰", "新西兰"), "CHC": ("新西兰", "新西兰"), "ZQN": ("新西兰", "新西兰"),
            "NAN": ("斐济", "斐济"), "PPT": ("法属波利尼西亚", "法属波利尼西亚")
        }
        country_zh, city_zh = IATA_COUNTRY.get(iata, ("海外", ""))
        if (disp_nm, country_zh) in seen_places:
            continue
        seen_places.add((disp_nm, country_zh))
        airport_count += 1
        places.append([
            disp_nm, zh_nm[:12], [iata, en_nm], "hub",
            country_zh, city_zh, "", [lng, lat],
            "国际机场", iata, "提前3h值机", f"{country_zh}核心国际航空枢纽机场（IATA代码：{iata}）。"
        ])

    payload = {
        "cities": [[k, ";".join(v)] for k, v in grouped.items()],
        "waterLines": water_lines,
        "waterPolygons": water_polys,
        "roadNetwork": road_network,
        "railways": railways,
        "places": places
    }
    raw_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))

    js_code = f"""/**
 * Global World 225+ Country & Admin-1 Offline Vector Map, Scenic Highways & Gazetteer Pack
 * Covers all continents (Asia, Europe, North America, South America, Africa, Oceania)
 * Extends BUILTIN_CITIES_GEO and BUILTIN_MAP_EXTRA offline with strict antimeridian safety.
 */
(function(g){{
"use strict";
var P={raw_json};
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
function unpackFeats(prov,packedStr){{
  var items=packedStr?packedStr.split(";"):[],out=[];
  for(var j=0;j<items.length;j++){{
    var parts=items[j].split(":"),nm=parts[0],adcode=+parts[1]||0,als=parts[2]?parts[2].split("~").filter(Boolean):[],cp=dec(parts[3])[0],rs=parts[4].split("!");
    var polys=[],x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
    for(var k=0;k<rs.length;k++){{
      var q=dec(rs[k]),ring=[];
      for(var m=0;m<q.length;m++){{
        var lx=+(q[m][0]/200).toFixed(4),ly=+(q[m][1]/200).toFixed(4);
        if(lx<x0)x0=lx;if(lx>x1)x1=lx;if(ly<y0)y0=ly;if(ly>y1)y1=ly;
        ring.push([lx,ly]);
      }}
      if(ring.length>=3){{
        ring.push([ring[0][0],ring[0][1]]);
        polys.push([ring]);
      }}
    }}
    if(!polys.length)continue;
    out.push({{
      type:"Feature",
      properties:{{name:nm,province:prov,country:prov,adcode:adcode,aliases:als,center:[+(cp[0]/1000).toFixed(4),+(cp[1]/1000).toFixed(4)],bbox:[x0,y0,x1,y1]}},
      geometry:polys.length===1?{{type:"Polygon",coordinates:polys[0]}}:{{type:"MultiPolygon",coordinates:polys}}
    }});
  }}
  return out;
}}
function bboxOf(pts){{
  var x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(var i=0;i<pts.length;i++){{
    var p=pts[i];
    if(p[0]<x0)x0=p[0];if(p[0]>x1)x1=p[0];
    if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1];
  }}
  return [+(x0).toFixed(3),+(y0).toFixed(3),+(x1).toFixed(3),+(y1).toFixed(3)];
}}
var worldCountries={{}};
var worldFeats=[];
for(var i=0;i<P.cities.length;i++){{
  var prov=P.cities[i][0];
  worldCountries[prov]=1;
  var cfs=unpackFeats(prov,P.cities[i][1]);
  for(var k=0;k<cfs.length;k++)worldFeats.push(cfs[k]);
}}
if(!g.BUILTIN_CITIES_GEO)g.BUILTIN_CITIES_GEO={{type:"FeatureCollection",features:[]}};
g.BUILTIN_CITIES_GEO.features=(g.BUILTIN_CITIES_GEO.features||[]).filter(function(f){{
  return !(f&&f.properties&&worldCountries[f.properties.province]);
}}).concat(worldFeats);

if(!g.BUILTIN_MAP_EXTRA)g.BUILTIN_MAP_EXTRA={{waterLines:[],waterPolygons:[],roadNetwork:[],railways:[],scenicParks:[],placesDB:[]}};
var ex=g.BUILTIN_MAP_EXTRA;
P.waterLines.forEach(function(w){{
  w.bbox=bboxOf(w.coords);
  if(!ex.waterLines.some(function(e){{return e.name===w.name;}}))ex.waterLines.push(w);
}});
P.waterPolygons.forEach(function(w){{
  w.bbox=bboxOf(w.ring);
  if(!ex.waterPolygons.some(function(e){{return e.name===w.name;}}))ex.waterPolygons.push(w);
}});
P.roadNetwork.forEach(function(r){{
  r.bbox=bboxOf(r.path);
  r.label_pos=r.path[r.path.length>>1];
  if(!ex.roadNetwork.some(function(e){{return e.id===r.id;}}))ex.roadNetwork.push(r);
}});
P.railways.forEach(function(r){{
  r.bbox=bboxOf(r.coords);
  if(!ex.railways.some(function(e){{return e.name===r.name;}}))ex.railways.push(r);
}});
P.places.forEach(function(a){{
  var obj={{
    name:a[0],short_name:a[1],aliases:a[2]||[],category:a[3],
    province:a[4],city:a[5],district:a[6],coords:a[7],
    visit_duration:a[8],price_badge:a[9],booking_badge:a[10],intro:a[11]
  }};
  if(!ex.placesDB.some(function(e){{return e.name===obj.name&&e.province===obj.province;}}))ex.placesDB.push(obj);
}});
g.BUILTIN_WORLD_MAP_PACK={{countries:Object.keys(worldCountries),regionCount:worldFeats.length,placeCount:P.places.length}};
if(typeof module!=="undefined"&&module.exports)module.exports=g.BUILTIN_WORLD_MAP_PACK;
}})(typeof window!=="undefined"?window:globalThis);
"""
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        f.write(js_code)
    kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f"3. Wrote {OUT_PATH} ({kb:.1f} KB): {len(grouped)} countries, {len(places)} global POIs ({airport_count} hub airports), {len(road_network)} scenic roads.")


if __name__ == "__main__":
    main()
