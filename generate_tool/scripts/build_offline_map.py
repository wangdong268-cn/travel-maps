#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Compile nationwide offline vector map & gazetteer data into generate_tool/data/*.js
"""
import glob
import json
import math
import os
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "generate_tool", "data")
os.makedirs(OUT_DIR, exist_ok=True)

DIRECT_PROVS = {110000, 120000, 310000, 500000, 710000, 810000, 820000}


def fetch_json(url, retries=3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=12) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception:
            if attempt == retries - 1:
                return None
    return None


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
        denom = dx * dx + dy * dy
        max_d = -1.0
        idx = -1
        for i in range(s + 1, e):
            px, py = pts[i][0], pts[i][1]
            if denom == 0.0:
                d = (px - x1) ** 2 + (py - y1) ** 2
            else:
                t = ((px - x1) * dx + (py - y1) * dy) / denom
                if t < 0.0:
                    t = 0.0
                elif t > 1.0:
                    t = 1.0
                proj_x = x1 + t * dx
                proj_y = y1 + t * dy
                d = (px - proj_x) ** 2 + (py - proj_y) ** 2
            if d > max_d:
                max_d = d
                idx = i
        if max_d > tol_sq and idx != -1:
            keep[idx] = True
            stack.append((s, idx))
            stack.append((idx, e))
    return [pts[i] for i in range(n) if keep[i]]


def simplify_ring(ring, tol):
    if not ring:
        return []
    simp = dp_simplify(ring, tol)
    out = []
    for pt in simp:
        rc = [round(float(pt[0]), 3), round(float(pt[1]), 3)]
        if not out or out[-1] != rc:
            out.append(rc)
    if len(out) >= 2 and out[0] != out[-1]:
        out.append(out[0])
    return out


def ring_area_approx(ring):
    if len(ring) < 3:
        return 0.0
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return (max(xs) - min(xs)) * (max(ys) - min(ys))


def simplify_geometry(geom, tol):
    if not geom or "type" not in geom or "coordinates" not in geom:
        return None, None
    gtype = geom["type"]
    polys_raw = [geom["coordinates"]] if gtype == "Polygon" else (geom["coordinates"] if gtype == "MultiPolygon" else [])
    best_fallback = None
    best_area = -1.0
    clean_polys = []

    for poly in polys_raw:
        if not poly:
            continue
        outer_orig = poly[0]
        a = ring_area_approx(outer_orig)
        if a > best_area:
            best_area = a
            best_fallback = outer_orig
        new_rings = []
        for r_idx, ring in enumerate(poly):
            sr = simplify_ring(ring, tol)
            if len(sr) >= 4:
                if r_idx == 0 or ring_area_approx(sr) >= (tol * tol * 1.5):
                    new_rings.append(sr)
        if new_rings:
            clean_polys.append(new_rings)

    if not clean_polys and best_fallback:
        sr = simplify_ring(best_fallback, tol * 0.25)
        if len(sr) < 4:
            pts = [[round(float(p[0]), 3), round(float(p[1]), 3)] for p in best_fallback[:6]]
            while len(pts) < 4 and pts:
                pts.append(pts[0])
            sr = pts
        if sr:
            clean_polys = [[sr]]

    if not clean_polys:
        return None, None

    all_x, all_y = [], []
    for poly in clean_polys:
        for ring in poly:
            for p in ring:
                all_x.append(p[0])
                all_y.append(p[1])
    bbox = [round(min(all_x), 3), round(min(all_y), 3), round(max(all_x), 3), round(max(all_y), 3)]
    if len(clean_polys) == 1:
        return {"type": "Polygon", "coordinates": clean_polys[0]}, bbox
    return {"type": "MultiPolygon", "coordinates": clean_polys}, bbox


def bbox_center(bbox):
    if not bbox or len(bbox) < 4:
        return [116.407, 39.904]
    return [round((bbox[0] + bbox[2]) / 2, 3), round((bbox[1] + bbox[3]) / 2, 3)]


def compute_bbox(coords):
    if not coords:
        return [0, 0, 0, 0]
    xs = [c[0] for c in coords]
    ys = [c[1] for c in coords]
    return [round(min(xs), 3), round(min(ys), 3), round(max(xs), 3), round(max(ys), 3)]


def build_geo():
    print("1. Fetching nationwide provinces & cities from Aliyun DataV...")
    china_full = fetch_json("https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json")
    prov_feats = [f for f in (china_full or {}).get("features", []) if f.get("properties", {}).get("name")]

    cities_out = []
    counties_out = []
    seen_cities = set()
    seen_counties = set()

    def fetch_prov_bundle(pf):
        props = pf["properties"]
        adcode = int(props["adcode"])
        pname = props["name"]
        children_num = int(props.get("childrenNum") or 0)
        sub = fetch_json(f"https://geo.datav.aliyun.com/areas_v3/bound/{adcode}_full.json") if children_num > 0 else None
        return adcode, pname, pf, (sub or {}).get("features", [])

    with ThreadPoolExecutor(max_workers=16) as ex:
        prov_bundles = list(ex.map(fetch_prov_bundle, prov_feats))

    city_fetch_tasks = []
    for adcode, pname, pf, sub_feats in prov_bundles:
        if adcode in DIRECT_PROVS or not sub_feats:
            geom, bbox = simplify_geometry(pf.get("geometry"), 0.009)
            if geom:
                center = pf["properties"].get("center") or pf["properties"].get("centroid") or bbox_center(bbox)
                cities_out.append({
                    "type": "Feature",
                    "properties": {
                        "name": pname,
                        "province": pname,
                        "adcode": adcode,
                        "center": [round(float(center[0]), 3), round(float(center[1]), 3)],
                        "bbox": bbox
                    },
                    "geometry": geom
                })
                seen_cities.add(pname)
            for cf in sub_feats:
                cp = cf.get("properties", {})
                cname = cp.get("name")
                if not cname:
                    continue
                cgeom, cbbox = simplify_geometry(cf.get("geometry"), 0.015)
                if cgeom:
                    ccenter = cp.get("center") or cp.get("centroid") or bbox_center(cbbox)
                    key = (pname, cname)
                    if key not in seen_counties:
                        seen_counties.add(key)
                        counties_out.append({
                            "type": "Feature",
                            "properties": {
                                "name": cname,
                                "city": pname,
                                "province": pname,
                                "adcode": int(cp.get("adcode") or 0),
                                "center": [round(float(ccenter[0]), 3), round(float(ccenter[1]), 3)],
                                "bbox": cbbox
                            },
                            "geometry": cgeom
                        })
        else:
            for cf in sub_feats:
                cp = cf.get("properties", {})
                cname = cp.get("name")
                cadcode = int(cp.get("adcode") or 0)
                clevel = cp.get("level", "")
                cchildren = int(cp.get("childrenNum") or 0)
                if not cname:
                    continue
                cgeom, cbbox = simplify_geometry(cf.get("geometry"), 0.009)
                if cgeom:
                    ccenter = cp.get("center") or cp.get("centroid") or bbox_center(cbbox)
                    if cname not in seen_cities:
                        seen_cities.add(cname)
                        cities_out.append({
                            "type": "Feature",
                            "properties": {
                                "name": cname,
                                "province": pname,
                                "adcode": cadcode,
                                "center": [round(float(ccenter[0]), 3), round(float(ccenter[1]), 3)],
                                "bbox": cbbox
                            },
                            "geometry": cgeom
                        })
                    if clevel == "district" or cchildren == 0:
                        key = (pname, cname)
                        if key not in seen_counties:
                            seen_counties.add(key)
                            counties_out.append({
                                "type": "Feature",
                                "properties": {
                                    "name": cname,
                                    "city": cname,
                                    "province": pname,
                                    "adcode": cadcode,
                                    "center": [round(float(ccenter[0]), 3), round(float(ccenter[1]), 3)],
                                    "bbox": cbbox
                                },
                                "geometry": cgeom
                            })
                    if cchildren > 0 and cadcode:
                        city_fetch_tasks.append((pname, cname, cadcode))

    print(f"2. Fetching {len(city_fetch_tasks)} prefecture city county bundles...")
    def fetch_city_counties(task):
        pname, cname, cadcode = task
        data = fetch_json(f"https://geo.datav.aliyun.com/areas_v3/bound/{cadcode}_full.json")
        return pname, cname, (data or {}).get("features", [])

    with ThreadPoolExecutor(max_workers=20) as ex:
        county_bundles = list(ex.map(fetch_city_counties, city_fetch_tasks))

    for pname, cname, dfeats in county_bundles:
        for df in dfeats:
            dp = df.get("properties", {})
            dname = dp.get("name")
            if not dname:
                continue
            dgeom, dbbox = simplify_geometry(df.get("geometry"), 0.016)
            if not dgeom:
                continue
            dcenter = dp.get("center") or dp.get("centroid") or bbox_center(dbbox)
            key = (cname, dname)
            if key not in seen_counties:
                seen_counties.add(key)
                counties_out.append({
                    "type": "Feature",
                    "properties": {
                        "name": dname,
                        "city": cname,
                        "province": pname,
                        "adcode": int(dp.get("adcode") or 0),
                        "center": [round(float(dcenter[0]), 3), round(float(dcenter[1]), 3)],
                        "bbox": dbbox
                    },
                    "geometry": dgeom
                })

    print("3. Merging existing trip HTML geo features & layers...")
    water_lines = {}
    water_polys = {}
    road_net = {}
    railways = {}
    scenic_parks = {}
    places_map = {}

    for html_path in sorted(glob.glob(os.path.join(ROOT, "*", "index.html"))):
        if "generate_tool" in html_path:
            continue
        txt = open(html_path, encoding="utf-8").read()
        m_geo = re.search(r"const GEO_DATA = (\{.*?\});\n", txt)
        if m_geo:
            gd = json.loads(m_geo.group(1))
            for cf in gd.get("citiesGeo", {}).get("features", []):
                nm = cf.get("properties", {}).get("name")
                if nm and nm not in seen_cities:
                    g, bb = simplify_geometry(cf.get("geometry"), 0.009)
                    if g:
                        seen_cities.add(nm)
                        cp = cf["properties"]
                        c = cp.get("center") or bbox_center(bb)
                        cities_out.append({
                            "type": "Feature",
                            "properties": {
                                "name": nm,
                                "province": cp.get("province", nm),
                                "adcode": int(cp.get("adcode") or 0),
                                "center": [round(float(c[0]), 3), round(float(c[1]), 3)],
                                "bbox": bb
                            },
                            "geometry": g
                        })
            for df in gd.get("countiesGeo", {}).get("features", []):
                dp = df.get("properties", {})
                nm = dp.get("name")
                ct = dp.get("city", "")
                if nm and (ct, nm) not in seen_counties:
                    g, bb = simplify_geometry(df.get("geometry"), 0.015)
                    if g:
                        seen_counties.add((ct, nm))
                        c = dp.get("center") or bbox_center(bb)
                        counties_out.append({
                            "type": "Feature",
                            "properties": {
                                "name": nm,
                                "city": ct,
                                "province": dp.get("province", ct),
                                "adcode": int(dp.get("adcode") or 0),
                                "center": [round(float(c[0]), 3), round(float(c[1]), 3)],
                                "bbox": bb
                            },
                            "geometry": g
                        })

        m_wl = re.search(r"const WATER_LINES = (\[.*?\]);\n", txt)
        if m_wl:
            for wl in json.loads(m_wl.group(1)):
                nm = wl.get("name")
                if nm and len(wl.get("coords", [])) > len(water_lines.get(nm, {}).get("coords", [])):
                    coords = [[round(c[0], 3), round(c[1], 3)] for c in wl["coords"]]
                    water_lines[nm] = {"name": nm, "width": wl.get("width", 1.8), "coords": coords, "bbox": compute_bbox(coords)}

        m_wp = re.search(r"const WATER_POLYGONS = (\[.*?\]);\n", txt)
        if m_wp:
            for wp in json.loads(m_wp.group(1)):
                nm = wp.get("name")
                if nm and nm not in water_polys and wp.get("ring"):
                    ring = [[round(c[0], 3), round(c[1], 3)] for c in wp["ring"]]
                    water_polys[nm] = {"name": nm, "ring": ring, "bbox": compute_bbox(ring)}

        m_rd = re.search(r"const ROUTES_DATA = (\{.*?\});\n", txt)
        if m_rd:
            rd = json.loads(m_rd.group(1))
            for rn in rd.get("roadNetwork", []) or []:
                key = rn.get("code") or rn.get("name") or rn.get("id")
                pts = [[round(c[0], 3), round(c[1], 3)] for c in (rn.get("path") or [])]
                if key and len(pts) >= 2 and len(pts) > len(road_net.get(key, {}).get("path", [])):
                    mid = pts[len(pts) // 2]
                    road_net[key] = {
                        "id": rn.get("id") or key,
                        "name": rn.get("name") or key,
                        "code": rn.get("code") or key.split(" ")[0],
                        "type": rn.get("type") or ("hwy" if str(key).startswith("G") and len(str(key)) <= 6 else "prov"),
                        "path": pts,
                        "bbox": compute_bbox(pts),
                        "label_pos": [round(rn["label_pos"][0], 3), round(rn["label_pos"][1], 3)] if rn.get("label_pos") else mid
                    }
            for rw in rd.get("railways", []) or []:
                nm = rw.get("name")
                pts = [[round(c[0], 3), round(c[1], 3)] for c in (rw.get("coords") or [])]
                if nm and len(pts) >= 2 and len(pts) > len(railways.get(nm, {}).get("coords", [])):
                    railways[nm] = {"name": nm, "coords": pts, "bbox": compute_bbox(pts)}
            for sp in rd.get("scenicParks", []) or []:
                nm = sp.get("name")
                ring = [[round(c[0], 3), round(c[1], 3)] for c in (sp.get("ring") or [])]
                if nm and len(ring) >= 3 and nm not in scenic_parks:
                    scenic_parks[nm] = {"name": nm, "center": sp.get("center") or ring[0], "ring": ring, "bbox": compute_bbox(ring)}

        m_sp = re.search(r"const SPOTS = (\[.*?\]);\n", txt)
        if m_sp:
            for s in json.loads(m_sp.group(1)):
                nm = (s.get("name") or "").strip()
                coords = s.get("coords")
                if not nm or not coords or len(coords) < 2:
                    continue
                short = (s.get("short_name") or nm.split("（")[0].split("(")[0]).strip()
                cat = "hotel" if (s.get("color_tag") == "hotel" or s.get("category") == "stay") else (
                    "food" if s.get("color_tag") == "yellow" else "scenic"
                )
                pkey = (nm, s.get("city", ""))
                if pkey not in places_map:
                    places_map[pkey] = {
                        "name": nm,
                        "short_name": short,
                        "aliases": list({short, nm.split("（")[0].strip()} - {nm}),
                        "category": cat,
                        "province": s.get("province", ""),
                        "city": s.get("city", ""),
                        "district": s.get("district", ""),
                        "coords": [round(float(coords[0]), 4), round(float(coords[1]), 4)],
                        "visit_duration": s.get("visit_duration", ""),
                        "price_badge": s.get("price_badge", ""),
                        "booking_badge": s.get("booking_badge", ""),
                        "intro": (s.get("intro") or "")[:180]
                    }

    # Extra nationwide rivers, trunk highways & famous 5A scenic spots (including Fujian, Heilongjiang, Southwest, Northwest, etc.)
    extra_rivers = [
        ("长江", 2.6, [[97.2,33.0],[99.9,28.2],[101.7,26.6],[104.6,28.8],[106.55,29.56],[108.4,30.8],[111.3,30.7],[113.1,29.5],[114.3,30.59],[116.0,29.72],[117.05,30.5],[118.37,31.33],[118.75,32.08],[119.9,32.2],[121.5,31.4]]),
        ("黄河", 2.4, [[97.5,34.8],[100.2,35.6],[103.83,36.06],[105.2,37.5],[106.28,38.47],[107.4,40.75],[109.8,40.6],[111.2,39.4],[110.45,36.1],[110.35,34.6],[112.45,34.85],[113.65,34.9],[115.05,35.25],[117.0,36.72],[118.5,37.45],[119.1,37.75]]),
        ("珠江/西江", 2.2, [[104.9,25.1],[107.2,24.5],[109.4,24.3],[111.3,23.48],[112.47,23.05],[113.26,23.12],[113.6,22.75],[113.8,22.3]]),
        ("松花江", 2.1, [[124.8,45.1],[126.55,45.78],[127.9,46.0],[129.5,46.3],[130.37,46.82],[132.0,47.3],[132.6,47.7]]),
        ("黑龙江", 2.2, [[121.5,53.3],[123.5,53.5],[125.3,53.1],[126.6,51.7],[127.52,50.24],[129.5,49.4],[130.3,48.85],[131.0,48.2],[132.8,47.8],[134.3,48.4]]),
        ("嫩江", 1.8, [[125.2,49.2],[124.8,48.5],[123.95,47.35],[124.2,46.2],[124.8,45.1]]),
        ("闽江", 1.8, [[117.99,26.64],[118.18,26.5],[118.8,26.25],[119.3,26.06],[119.65,26.12]]),
        ("汉江", 1.8, [[107.03,33.07],[109.02,32.68],[110.78,32.65],[112.14,32.04],[112.6,31.2],[114.28,30.57]]),
        ("湘江", 1.8, [[111.6,26.4],[112.6,26.9],[112.9,27.85],[112.97,28.2],[112.9,28.9]]),
        ("赣江", 1.8, [[114.93,25.85],[114.98,27.1],[115.4,27.8],[115.88,28.68],[116.1,29.15]]),
        ("钱塘江/富春江", 1.8, [[118.3,29.7],[118.95,29.55],[119.65,29.8],[119.95,30.05],[120.2,30.22],[120.7,30.32]]),
        ("澜沧江", 1.9, [[97.17,31.15],[98.6,29.2],[99.15,27.5],[99.3,25.8],[100.1,24.2],[100.8,22.0]]),
        ("雅鲁藏布江", 2.0, [[85.2,29.3],[88.88,29.27],[90.9,29.25],[92.5,29.2],[94.36,29.55],[95.0,29.75]]),
        ("塔里木河", 1.7, [[80.9,40.5],[82.5,41.0],[84.2,41.15],[86.2,41.0],[87.6,40.5]]),
        ("漓江", 1.6, [[110.29,25.28],[110.42,25.02],[110.49,24.78],[110.65,24.5]])
    ]
    for nm, w, coords in extra_rivers:
        if nm not in water_lines or len(coords) > len(water_lines[nm]["coords"]):
            water_lines[nm] = {"name": nm, "width": w, "coords": coords, "bbox": compute_bbox(coords)}

    extra_lakes = [
        ("青海湖", [[99.65,37.18],[100.15,37.22],[100.48,36.92],[100.38,36.62],[99.82,36.68],[99.58,36.95]]),
        ("太湖", [[119.95,31.42],[120.38,31.48],[120.52,31.18],[120.28,30.95],[119.92,31.05]]),
        ("鄱阳湖", [[116.02,29.45],[116.38,29.32],[116.52,28.88],[116.18,28.72],[115.98,29.08]]),
        ("洞庭湖", [[112.65,29.38],[113.12,29.42],[113.18,28.95],[112.75,28.85]]),
        ("巢湖", [[117.32,31.65],[117.78,31.62],[117.82,31.46],[117.38,31.48]]),
        ("洱海", [[100.12,25.95],[100.24,25.92],[100.28,25.62],[100.16,25.6]]),
        ("滇池", [[102.62,25.02],[102.78,24.98],[102.75,24.68],[102.6,24.72]]),
        ("纳木错", [[90.25,30.88],[90.98,30.92],[91.02,30.65],[90.32,30.62]]),
        ("赛里木湖", [[81.02,44.68],[81.32,44.66],[81.34,44.48],[81.04,44.5]]),
        ("呼伦湖", [[117.15,49.25],[117.68,49.22],[117.55,48.65],[117.02,48.72]])
    ]
    for nm, ring in extra_lakes:
        if nm not in water_polys:
            water_polys[nm] = {"name": nm, "ring": ring, "bbox": compute_bbox(ring)}

    extra_roads = [
        ("G1", "G1 京哈高速", "hwy", [[116.4,39.9],[118.18,39.63],[119.6,39.93],[121.13,41.1],[123.43,41.8],[124.35,43.16],[125.32,43.82],[126.53,45.8]]),
        ("G2", "G2 京沪高速", "hwy", [[116.4,39.9],[116.86,38.3],[116.36,37.43],[117.02,36.66],[118.35,35.1],[119.02,33.6],[119.41,32.39],[120.31,31.49],[120.58,31.3],[121.47,31.23]]),
        ("G3", "G3 京台高速", "hwy", [[116.4,39.9],[116.36,37.43],[117.0,36.65],[117.13,36.2],[116.99,35.6],[117.18,34.26],[117.36,32.9],[117.28,31.86],[117.85,30.9],[118.17,30.08],[118.33,29.71],[118.52,27.9],[119.3,26.08]]),
        ("G4", "G4 京港澳高速", "hwy", [[116.3,39.9],[115.46,38.87],[114.51,38.04],[114.48,36.6],[113.63,34.75],[114.02,32.98],[114.3,30.59],[113.13,29.36],[112.94,28.23],[113.0,27.83],[113.6,24.81],[113.26,23.13],[114.06,22.54]]),
        ("G5", "G5 京昆高速", "hwy", [[116.3,39.9],[114.5,38.04],[112.55,37.87],[111.52,36.08],[110.98,35.03],[108.94,34.34],[107.02,33.07],[105.84,32.44],[104.68,31.47],[104.07,30.57],[102.27,27.88],[101.72,26.58],[102.83,24.88]]),
        ("G6", "G6 京藏高速", "hwy", [[116.3,39.9],[114.88,40.77],[113.13,41.0],[111.75,40.84],[109.84,40.66],[107.39,40.74],[106.23,38.49],[105.19,37.5],[103.83,36.06],[101.78,36.62],[98.5,36.9],[94.9,36.4],[92.06,31.47],[91.11,29.65]]),
        ("G7", "G7 京新高速", "hwy", [[116.3,39.9],[114.88,40.77],[111.75,40.84],[107.4,40.75],[101.07,41.95],[94.95,43.2],[93.51,42.82],[89.19,42.95],[87.62,43.82]]),
        ("G11", "G11 鹤大高速", "hwy", [[130.29,47.33],[130.37,46.81],[129.63,44.55],[128.5,43.3],[125.94,41.73],[124.35,40.0],[121.61,38.91]]),
        ("G15", "G15 沈海高速", "hwy", [[123.43,41.8],[121.61,38.91],[121.39,37.54],[120.38,36.07],[119.22,34.6],[120.89,31.98],[121.47,31.23],[121.54,29.87],[120.7,28.0],[119.3,26.08],[118.67,24.87],[118.09,24.48],[116.68,23.35],[114.06,22.54],[111.98,21.86],[110.36,21.27],[110.2,20.04]]),
        ("G20", "G20 青银高速", "hwy", [[120.38,36.07],[119.16,36.71],[117.02,36.66],[114.51,38.04],[112.55,37.87],[111.14,37.52],[109.73,38.28],[107.6,37.6],[106.23,38.49]]),
        ("G25", "G25 长深高速", "hwy", [[125.32,43.82],[123.4,42.5],[120.45,41.57],[117.96,40.95],[118.18,39.63],[117.2,39.08],[118.5,36.8],[118.35,35.1],[119.02,33.6],[118.8,32.06],[119.8,31.3],[120.15,30.27],[119.92,28.47],[117.99,26.64],[116.12,24.29],[114.42,23.11],[114.06,22.54]]),
        ("G30", "G30 连霍高速", "hwy", [[119.22,34.6],[117.18,34.26],[115.65,34.41],[114.31,34.8],[113.63,34.75],[112.45,34.62],[111.2,34.77],[108.94,34.34],[107.24,34.36],[105.72,34.58],[103.83,36.06],[102.64,37.93],[100.45,38.93],[98.29,39.77],[95.78,40.52],[93.51,42.82],[89.19,42.95],[87.62,43.82],[84.89,44.45],[81.28,44.6],[80.42,44.21]]),
        ("G35", "G35 济广高速", "hwy", [[117.02,36.66],[115.48,35.23],[115.65,34.41],[115.78,33.84],[115.81,32.89],[116.51,31.74],[117.06,30.53],[117.18,29.27],[117.06,28.3],[116.53,27.22],[116.03,25.85],[116.12,24.29],[113.26,23.13]]),
        ("G40", "G40 沪陕高速", "hwy", [[121.47,31.23],[120.89,31.98],[119.41,32.39],[118.8,32.06],[117.28,31.86],[116.51,31.74],[114.09,32.13],[112.53,33.0],[110.16,33.87],[108.94,34.34]]),
        ("G42", "G42 沪蓉高速", "hwy", [[121.47,31.23],[120.58,31.3],[119.97,31.81],[118.8,32.06],[117.28,31.86],[114.3,30.59],[111.29,30.69],[109.48,30.31],[108.4,30.81],[106.55,29.56],[105.59,30.53],[104.07,30.57]]),
        ("G45", "G45 大广高速", "hwy", [[125.1,46.59],[124.82,45.12],[122.26,43.65],[118.96,42.26],[117.96,40.95],[116.32,39.67],[115.68,37.74],[115.03,35.76],[114.31,34.8],[114.85,33.62],[114.87,30.45],[114.98,27.09],[114.93,25.83],[113.26,23.13]]),
        ("G50", "G50 沪渝高速", "hwy", [[121.47,31.23],[120.09,30.89],[118.76,30.94],[117.49,30.66],[117.06,30.53],[115.99,30.18],[114.3,30.59],[112.24,30.34],[111.29,30.69],[109.48,30.3],[106.55,29.56]]),
        ("G56", "G56 杭瑞高速", "hwy", [[120.15,30.27],[118.34,29.71],[117.18,29.27],[115.99,29.71],[113.13,29.36],[111.69,29.03],[109.73,28.31],[109.18,27.72],[106.93,27.73],[104.83,26.59],[103.8,25.49],[102.83,24.88],[100.23,25.6],[99.16,25.11],[97.85,24.01]]),
        ("G60", "G60 沪昆高速", "hwy", [[121.47,31.23],[120.15,30.27],[118.87,28.97],[117.94,28.45],[115.86,28.68],[114.38,27.8],[113.13,27.83],[112.57,27.73],[109.98,27.55],[107.98,26.58],[106.63,26.65],[105.95,26.25],[103.8,25.49],[102.83,24.88]]),
        ("G65", "G65 包茂高速", "hwy", [[109.84,40.66],[109.78,39.61],[109.73,38.28],[109.49,36.59],[108.94,34.34],[109.03,32.69],[107.47,31.21],[106.55,29.56],[107.75,29.32],[110.29,25.27],[111.06,23.48],[110.93,21.66]]),
        ("G70", "G70 福银高速", "hwy", [[119.3,26.08],[118.18,26.64],[117.46,27.33],[116.65,27.95],[115.86,28.68],[115.99,29.71],[114.3,30.59],[112.14,32.04],[110.78,32.65],[108.94,34.34],[106.67,35.54],[106.23,38.49]]),
        ("G75", "G75 兰海高速", "hwy", [[103.83,36.06],[103.82,35.4],[104.92,33.4],[105.84,32.44],[106.08,30.79],[106.55,29.56],[106.93,27.73],[106.63,26.65],[108.08,24.7],[108.37,22.82],[109.12,21.48],[110.2,20.04]]),
        ("G76", "G76 厦蓉高速", "hwy", [[118.09,24.48],[117.65,24.51],[117.02,25.08],[116.35,25.83],[114.93,25.83],[113.01,25.77],[110.29,25.27],[107.9,25.95],[106.63,26.65],[105.29,27.3],[105.44,28.87],[104.07,30.57]]),
        ("G80", "G80 广昆高速", "hwy", [[113.26,23.13],[112.47,23.05],[111.28,23.48],[109.6,23.1],[108.37,22.82],[106.62,23.9],[104.24,23.37],[102.83,24.88]]),
        ("G318", "G318 川藏南线", "prov", [[104.07,30.57],[103.0,30.01],[101.96,30.05],[100.26,30.0],[99.1,29.75],[98.6,29.68],[97.17,30.7],[95.77,29.86],[94.36,29.65],[91.11,29.65]]),
        ("G217", "G217 独库公路", "prov", [[84.88,44.45],[84.4,43.62],[84.25,43.06],[83.5,42.5],[82.96,41.72]]),
        ("G331", "G331 东北边境公路", "prov", [[124.38,40.12],[126.9,41.8],[128.1,42.0],[130.35,42.9],[131.1,44.4],[133.0,47.5],[130.3,48.85],[127.52,50.24],[124.7,52.3],[122.5,52.97]]),
        ("G1111", "G1111 鹤哈高速", "hwy", [[126.63,45.76],[126.98,46.64],[128.05,47.14],[128.9,47.73],[129.55,48.55]])
    ]
    for code, name, rtype, pts in extra_roads:
        if code not in road_net:
            road_net[code] = {
                "id": code,
                "name": name,
                "code": code,
                "type": rtype,
                "path": pts,
                "bbox": compute_bbox(pts),
                "label_pos": pts[len(pts) // 2]
            }

    # Add curated 5A / regional attractions (especially Fujian, Heilongjiang/Xiaoxinganling, Hainan, Yunnan, Xinjiang, Tibet, etc.)
    curated_spots = [
        ("故宫博物院", "故宫", "museum", "北京市", "北京市", "东城区", [116.397, 39.918], "¥60", "提前7天20:00抢票"),
        ("天坛公园", "天坛", "scenic", "北京市", "北京市", "东城区", [116.4108, 39.8822], "¥34", "公众号预约"),
        ("颐和园", "颐和园", "scenic", "北京市", "北京市", "海淀区", [116.2755, 39.9996], "¥30", "公众号预约"),
        ("八达岭长城", "八达岭", "scenic", "北京市", "北京市", "延庆区", [116.0168, 40.3562], "¥40", "提前预约"),
        ("中国国家博物馆", "国博", "museum", "北京市", "北京市", "东城区", [116.4014, 39.905], "免费", "提前7天17:00抢票"),
        ("哈尔滨圣·索菲亚教堂", "索菲亚教堂", "scenic", "黑龙江省", "哈尔滨市", "道里区", [126.6272, 45.7706], "¥20", "外观全天免费"),
        ("中央大街步行街", "中央大街", "scenic", "黑龙江省", "哈尔滨市", "道里区", [126.617, 45.776], "免费", "免预约"),
        ("斯大林公园", "斯大林公园", "scenic", "黑龙江省", "哈尔滨市", "道里区", [126.6145, 45.7825], "免费", "免预约"),
        ("东北虎林园", "虎园", "scenic", "黑龙江省", "哈尔滨市", "松北区", [126.59, 45.8565], "¥110", "公众号购票"),
        ("黑龙江省博物馆", "黑龙江省博", "museum", "黑龙江省", "哈尔滨市", "南岗区", [126.64, 45.758], "免费", "公众号预约"),
        ("侵华日军第七三一部队罪证陈列馆", "731罪证陈列馆", "museum", "黑龙江省", "哈尔滨市", "平房区", [126.632, 45.606], "免费", "提前预约/周一闭馆"),
        ("横道河子东北虎林园", "横道河子虎园", "scenic", "黑龙江省", "牡丹江市", "海林市", [129.035, 44.818], "¥50", "现场/线上购票"),
        ("横道河子俄罗斯风情小镇", "横道河子", "ancient", "黑龙江省", "牡丹江市", "海林市", [129.051, 44.812], "免费", "免预约"),
        ("横道河子东站", "横道河子东站", "hub", "黑龙江省", "牡丹江市", "海林市", [129.076, 44.805], "车站", "—"),
        ("伊春金山鹿苑/鹿溪牧场", "鹿溪牧场", "scenic", "黑龙江省", "伊春市", "金林区", [129.405, 47.425], "¥57", "现场购票"),
        ("汤旺河林海奇石景区", "汤旺河石林", "scenic", "黑龙江省", "伊春市", "汤旺县", [129.742, 48.452], "¥90", "现场购票"),
        ("茅兰沟国家森林公园", "茅兰沟", "scenic", "黑龙江省", "伊春市", "嘉荫县", [130.145, 48.912], "¥65", "现场购票"),
        ("嘉荫恐龙国家地质公园", "嘉荫恐龙园", "scenic", "黑龙江省", "伊春市", "嘉荫县", [130.268, 48.948], "¥60", "现场购票"),
        ("瑷珲历史陈列馆", "瑷珲纪念馆", "museum", "黑龙江省", "黑河市", "爱辉区", [127.498, 49.978], "免费", "刷身份证入馆"),
        ("瑷珲—腾冲中国人口地理分界线主题公园", "爱辉腾冲分界线", "scenic", "黑龙江省", "黑河市", "爱辉区", [127.515, 50.244], "免费", "免预约"),
        ("黑河黑龙江公园母亲广场", "母亲广场", "scenic", "黑龙江省", "黑河市", "爱辉区", [127.528, 50.245], "免费", "免预约"),
        ("五大连池风景区", "五大连池", "scenic", "黑龙江省", "黑河市", "五大连池市", [126.195, 48.722], "联票", "现场购票"),
        ("五大连池药泉山/二龙眼泉", "药泉山", "scenic", "黑龙江省", "黑河市", "五大连池市", [126.188, 48.715], "免费", "免预约"),
        ("扎龙生态旅游区(丹顶鹤)", "扎龙丹顶鹤", "scenic", "黑龙江省", "齐齐哈尔市", "铁锋区", [124.242, 47.202], "¥75", "关注放飞时间"),
        ("齐齐哈尔督军署旧址", "督军府", "museum", "黑龙江省", "齐齐哈尔市", "建华区", [123.952, 47.348], "¥20", "现场购票"),
        ("铁人王进喜纪念馆", "铁人纪念馆", "museum", "黑龙江省", "大庆市", "让胡路区", [124.845, 46.625], "免费", "公众号预约"),
        ("大庆博物馆", "大庆博物馆", "museum", "黑龙江省", "大庆市", "萨尔图区", [125.125, 46.592], "免费", "公众号预约"),
        ("大庆松基三井(第一口油井)", "第一口井", "scenic", "黑龙江省", "大庆市", "大同区", [124.815, 46.065], "免费", "免预约"),
        ("鼓浪屿风景名胜区", "鼓浪屿", "scenic", "福建省", "厦门市", "思明区", [118.067, 24.447], "船票¥35起", "提前买轮渡票"),
        ("厦门大学/南普陀寺", "厦大南普陀", "scenic", "福建省", "厦门市", "思明区", [118.096, 24.441], "免费", "提前3天预约"),
        ("福建土楼(南靖田螺坑/云水谣)", "漳州土楼", "ancient", "福建省", "漳州市", "南靖县", [117.058, 24.585], "¥90", "现场/线上购票"),
        ("永定初溪土楼群", "初溪土楼", "ancient", "福建省", "龙岩市", "永定区", [117.018, 24.542], "¥65", "现场购票"),
        ("泉州开元寺(东西塔)", "开元寺", "scenic", "福建省", "泉州市", "鲤城区", [118.584, 24.904], "免费", "免预约"),
        ("泉州西街/钟楼", "泉州西街", "ancient", "福建省", "泉州市", "鲤城区", [118.587, 24.903], "免费", "免预约"),
        ("泉州清净寺/关岳庙", "关岳庙清净寺", "scenic", "福建省", "泉州市", "鲤城区", [118.591, 24.892], "¥3/免费", "免预约"),
        ("清源山风景名胜区(老君岩)", "清源山", "scenic", "福建省", "泉州市", "丰泽区", [118.602, 24.948], "¥70", "17:00后免票"),
        ("晋江五店市传统街区", "五店市", "ancient", "福建省", "泉州市", "晋江市", [118.575, 24.808], "免费", "免预约"),
        ("晋江梧林传统村落", "梧林古村落", "ancient", "福建省", "泉州市", "晋江市", [118.622, 24.756], "免费", "免预约"),
        ("安平桥(五里桥)", "安平桥", "ancient", "福建省", "泉州市", "晋江市", [118.458, 24.712], "免费", "免预约"),
        ("蟳埔村簪花围民俗村", "蟳埔村", "ancient", "福建省", "泉州市", "丰泽区", [118.662, 24.861], "免费", "免预约"),
        ("石狮黄金海岸/洛伽寺", "洛伽寺黄金海岸", "scenic", "福建省", "泉州市", "石狮市", [118.758, 24.728], "免费", "免预约"),
        ("湄洲岛妈祖文化旅游区", "妈祖祖庙", "scenic", "福建省", "莆田市", "秀屿区", [119.146, 25.088], "船+门票¥110", "线上购票"),
        ("平潭岛国际旅游岛", "平潭岛", "scenic", "福建省", "福州市", "平潭县", [119.791, 25.503], "免费", "免预约"),
        ("福州三坊七巷历史文化街区", "三坊七巷", "ancient", "福建省", "福州市", "鼓楼区", [119.297, 26.084], "街区免费", "免预约"),
        ("福州上下杭历史文化街区", "上下杭", "ancient", "福建省", "福州市", "台江区", [119.302, 26.058], "免费", "免预约"),
        ("福州烟台山公园/历史风貌区", "烟台山", "scenic", "福建省", "福州市", "仓山区", [119.314, 26.046], "免费", "免预约"),
        ("福建博物院/福州西湖公园", "福建博物院", "museum", "福建省", "福州市", "鼓楼区", [119.288, 26.094], "免费", "公众号预约"),
        ("中国船政文化景区(马尾船政)", "马尾船政", "museum", "福建省", "福州市", "马尾区", [119.451, 25.983], "免费", "预约入园"),
        ("武夷山国家公园", "武夷山", "scenic", "福建省", "南平市", "武夷山市", [117.958, 27.652], "免门票(观光车¥85)", "公众号预约"),
        ("上海迪士尼度假区", "上海迪士尼", "scenic", "上海市", "上海市", "浦东新区", [121.657, 31.144], "¥475起", "官方App预约"),
        ("上海外滩历史文化风貌区", "上海外滩", "scenic", "上海市", "上海市", "黄浦区", [121.4905, 31.2401], "免费", "免预约"),
        ("杭州西湖风景名胜区", "杭州西湖", "scenic", "浙江省", "杭州市", "西湖区", [120.148, 30.242], "免费", "免预约"),
        ("乌镇古镇景区", "乌镇", "ancient", "浙江省", "嘉兴市", "桐乡市", [120.487, 30.747], "西栅¥150", "现场/线上购票"),
        ("普陀山风景名胜区", "普陀山", "scenic", "浙江省", "舟山市", "普陀区", [122.386, 29.996], "¥160+船票", "公众号预约"),
        ("千岛湖风景区", "千岛湖", "scenic", "浙江省", "杭州市", "淳安县", [119.018, 29.605], "¥130", "线上购票"),
        ("苏州拙政园/苏州博物馆", "苏州博物馆", "museum", "江苏省", "苏州市", "姑苏区", [120.628, 31.324], "苏博免费/拙政园¥80", "提前7天8:00抢票"),
        ("扬州瘦西湖风景区", "瘦西湖", "scenic", "江苏省", "扬州市", "邗江区", [119.423, 32.408], "¥100", "线上购票"),
        ("泰山风景名胜区", "泰山", "scenic", "山东省", "泰安市", "泰山区", [117.101, 36.256], "¥115", "提前预约"),
        ("济南趵突泉/大明湖", "趵突泉", "scenic", "山东省", "济南市", "历下区", [117.016, 36.661], "¥40", "线上购票"),
        ("曲阜明故城(三孔)旅游区", "曲阜三孔", "ancient", "山东省", "济宁市", "曲阜市", [116.987, 35.597], "联票¥140", "线上购票"),
        ("青岛崂山风景区", "崂山", "scenic", "山东省", "青岛市", "崂山区", [120.618, 36.165], "¥90", "公众号预约"),
        ("洛阳龙门石窟", "龙门石窟", "scenic", "河南省", "洛阳市", "洛龙区", [112.471, 34.556], "¥90", "公众号预约"),
        ("嵩山少林寺景区", "少林寺", "scenic", "河南省", "郑州市", "登封市", [112.941, 34.508], "¥80", "线上购票"),
        ("秦始皇帝陵博物院(兵马俑)", "兵马俑", "museum", "陕西省", "西安市", "临潼区", [109.278, 34.384], "¥120", "提前预约"),
        ("陕西历史博物馆", "陕历博", "museum", "陕西省", "西安市", "雁塔区", [108.955, 34.223], "免费", "提前5天放票"),
        ("华山风景名胜区", "华山", "scenic", "陕西省", "渭南市", "华阴市", [110.088, 34.477], "¥160", "公众号预约"),
        ("武汉黄鹤楼/湖北省博物馆", "黄鹤楼", "scenic", "湖北省", "武汉市", "武昌区", [114.302, 30.544], "¥70/省博免费", "提前预约"),
        ("恩施大峡谷景区", "恩施大峡谷", "scenic", "湖北省", "恩施土家族苗族自治州", "恩施市", [109.172, 30.442], "¥155", "线上购票"),
        ("张家界武陵源(国家森林公园)", "张家界森林公园", "scenic", "湖南省", "张家界市", "武陵源区", [110.479, 29.345], "¥227(4日有效)", "分时预约"),
        ("凤凰古城旅游区", "凤凰古城", "ancient", "湖南省", "湘西土家族苗族自治州", "凤凰县", [109.599, 27.948], "古城免费", "免预约"),
        ("湖南博物院/橘子洲", "湖南博物院", "museum", "湖南省", "长沙市", "开福区", [112.993, 28.212], "免费", "提前7天20:00抢票"),
        ("庐山风景名胜区", "庐山", "scenic", "江西省", "九江市", "庐山市", [115.992, 29.563], "¥160", "线上购票"),
        ("景德镇中国陶瓷博物馆", "陶瓷博物馆", "museum", "江西省", "景德镇市", "昌江区", [117.165, 29.308], "免费", "提前预约"),
        ("婺源篁岭景区", "婺源篁岭", "ancient", "江西省", "上饶市", "婺源县", [118.125, 29.328], "¥145含索道", "线上购票"),
        ("黄果树大瀑布景区", "黄果树瀑布", "scenic", "贵州省", "安顺市", "镇宁布依族苗族自治县", [105.668, 25.992], "¥160", "提前预约"),
        ("荔波小七孔景区", "小七孔", "scenic", "贵州省", "黔南布依族苗族自治州", "荔波县", [107.738, 25.255], "¥120", "提前预约"),
        ("西江千户苗寨", "千户苗寨", "ancient", "贵州省", "黔东南苗族侗族自治州", "雷山县", [108.176, 26.494], "¥110", "线上购票"),
        ("九寨沟风景名胜区", "九寨沟", "scenic", "四川省", "阿坝藏族羌族自治州", "九寨沟县", [103.918, 33.26], "¥190+观光车¥90", "实名预约"),
        ("稻城亚丁景区", "稻城亚丁", "scenic", "四川省", "甘孜藏族自治州", "稻城县", [100.301, 28.458], "¥146", "线上购票"),
        ("峨眉山风景名胜区", "峨眉山", "scenic", "四川省", "乐山市", "峨眉山市", [103.332, 29.522], "¥160", "实名预约"),
        ("丽江古城/玉龙雪山", "玉龙雪山", "scenic", "云南省", "丽江市", "玉龙纳西族自治县", [100.228, 27.102], "进山¥100", "大索道提前抢票"),
        ("大理古城/喜洲古镇", "大理古城", "ancient", "云南省", "大理白族自治州", "大理市", [100.163, 25.695], "免费", "免预约"),
        ("西双版纳中科院热带植物园", "版纳植物园", "scenic", "云南省", "西双版纳傣族自治州", "勐腊县", [101.254, 21.928], "¥80", "线上购票"),
        ("桂林漓江/阳朔遇龙河", "阳朔遇龙河", "scenic", "广西壮族自治区", "桂林市", "阳朔县", [110.445, 24.782], "竹筏分段计费", "公众号预约"),
        ("北海涠洲岛景区", "涠洲岛", "scenic", "广西壮族自治区", "北海市", "海城区", [109.118, 21.042], "上岛¥98+船票", "提前订船票"),
        ("三亚蜈支洲岛/亚龙湾", "蜈支洲岛", "scenic", "海南省", "三亚市", "海棠区", [109.763, 18.313], "¥140含船票", "线上购票"),
        ("拉萨布达拉宫", "布达拉宫", "scenic", "西藏自治区", "拉萨市", "城关区", [91.117, 29.655], "¥200(旺季)", "提前小程序预约"),
        ("林芝巴松措/雅鲁藏布大峡谷", "雅鲁藏布大峡谷", "scenic", "西藏自治区", "林芝市", "米林市", [94.885, 29.525], "¥150", "线上购票"),
        ("喀纳斯景区/禾木村", "喀纳斯禾木", "scenic", "新疆维吾尔自治区", "阿勒泰地区", "布尔津县", [87.042, 48.568], "联票¥230", "分时预约"),
        ("那拉提旅游风景区", "那拉提草原", "scenic", "新疆维吾尔自治区", "伊犁哈萨克自治州", "新源县", [84.022, 43.312], "¥95(自驾¥200)", "小程序预约"),
        ("天山天池风景区", "天山天池", "scenic", "新疆维吾尔自治区", "昌吉回族自治州", "阜康市", [88.128, 43.886], "¥155含区间车", "线上购票"),
        ("长白山北坡/西坡景区", "长白山天池", "scenic", "吉林省", "延边朝鲜族自治州", "安图县", [128.056, 42.006], "¥225含环保车", "提前7天抢票")
    ]
    for nm, short, cat, prov, city, dist, coords, price, book in curated_spots:
        pkey = (nm, city)
        if pkey not in places_map:
            places_map[pkey] = {
                "name": nm,
                "short_name": short,
                "aliases": [short],
                "category": cat,
                "province": prov,
                "city": city,
                "district": dist,
                "coords": coords,
                "visit_duration": "2~3h",
                "price_badge": price,
                "booking_badge": book,
                "intro": f"{prov}{city}知名代表性地标景区。"
            }

    cities_fc = {"type": "FeatureCollection", "features": cities_out}
    counties_fc = {"type": "FeatureCollection", "features": counties_out}
    extra_obj = {
        "waterLines": list(water_lines.values()),
        "waterPolygons": list(water_polys.values()),
        "roadNetwork": list(road_net.values()),
        "railways": list(railways.values()),
        "scenicParks": list(scenic_parks.values()),
        "placesDB": list(places_map.values())
    }

    def write_global_js(filename, var_name, payload):
        js_path = os.path.join(OUT_DIR, filename)
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        code = (
            f"(function(g){{g.{var_name}={raw};"
            f"if(typeof module!=='undefined'&&module.exports)module.exports=g.{var_name};"
            f"}})(typeof window!=='undefined'?window:globalThis);\n"
        )
        with open(js_path, "w", encoding="utf-8") as f:
            f.write(code)
        print(f"  Wrote {filename}: {os.path.getsize(js_path) / 1024:.1f} KB")

    write_global_js("china-cities-geo.js", "BUILTIN_CITIES_GEO", cities_fc)
    write_global_js("china-counties-geo.js", "BUILTIN_COUNTIES_GEO", counties_fc)
    write_global_js("china-infra-places.js", "BUILTIN_MAP_EXTRA", extra_obj)
    print(f"Summary: {len(cities_out)} cities, {len(counties_out)} counties, {len(extra_obj['placesDB'])} POIs, {len(extra_obj['roadNetwork'])} roads, {len(extra_obj['waterLines'])} rivers.")


if __name__ == "__main__":
    build_geo()
