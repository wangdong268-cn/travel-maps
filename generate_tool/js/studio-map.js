/**
 * StudioMapController — Live Interactive Vector Map Canvas for Travel Map Studio
 * Renders offline China cities/counties/waters/parks/roads + itinerary routes, pins & pick-mode.
 */
(function (root) {
  "use strict";

  const PASTEL_PALETTE = [
    { fill: "#dbeafe", stroke: "#3b82f6" }, { fill: "#dcfce7", stroke: "#22c55e" }, { fill: "#fef3c7", stroke: "#f59e0b" },
    { fill: "#f3e8ff", stroke: "#a855f7" }, { fill: "#ffe4e6", stroke: "#f43f5e" }, { fill: "#e0f2fe", stroke: "#0ea5e9" },
    { fill: "#ffedd5", stroke: "#f97316" }, { fill: "#e0e7ff", stroke: "#6366f1" }, { fill: "#fef9c3", stroke: "#eab308" },
    { fill: "#fce7f3", stroke: "#ec4899" }, { fill: "#d1fae5", stroke: "#10b981" }, { fill: "#ede9fe", stroke: "#8b5cf6" }
  ];
  const LABEL_SLOTS = [[9,0,false],[-9,0,true],[9,-18,false],[9,18,false],[-9,-18,true],[-9,18,true],[0,-24,false],[0,24,false],[14,-34,false],[14,34,false],[-14,-34,true],[-14,34,true],[18,-50,false],[18,50,false]];
  const esc = v => v == null ? "" : String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const normCity = s => String(s || "").trim().replace(/(?:壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|自治州|地区|府|省|州|邦|市)$/, "");
  const isValidCoord = c => Array.isArray(c) && c.length >= 2 && Number.isFinite(+c[0]) && Number.isFinite(+c[1]) && Math.abs(+c[0]) <= 180 && Math.abs(+c[1]) <= 90;
  const isSpotHotel = s => Boolean(s && (s.is_hotel || s.color_tag === "hotel" || s.category === "stay"));

  function polylineMidCoord(paths) {
    let best = null, bestLen = -1;
    (paths || []).forEach(pts => {
      if (!Array.isArray(pts) || pts.length < 2) return;
      let total = 0;
      for (let i = 1; i < pts.length; i++) {
        if (isValidCoord(pts[i - 1]) && isValidCoord(pts[i])) {
          total += Math.hypot(+pts[i][0] - +pts[i - 1][0], +pts[i][1] - +pts[i - 1][1]);
        }
      }
      if (total > bestLen) { bestLen = total; best = { pts, total }; }
    });
    if (!best) return null;
    if (best.total <= 1e-9) return best.pts[0];
    const half = best.total / 2;
    let acc = 0;
    for (let i = 1; i < best.pts.length; i++) {
      const a = best.pts[i - 1], b = best.pts[i];
      if (!isValidCoord(a) || !isValidCoord(b)) continue;
      const seg = Math.hypot(+b[0] - +a[0], +b[1] - +a[1]);
      if (acc + seg >= half) {
        const t = seg > 0 ? (half - acc) / seg : 0.5;
        return [+a[0] + (+b[0] - +a[0]) * t, +a[1] + (+b[1] - +a[1]) * t];
      }
      acc += seg;
    }
    return best.pts[Math.floor(best.pts.length / 2)];
  }

  function ensureFeatureMeta(feat) {
    if (!feat) return null;
    const props = feat.properties || (feat.properties = {});
    if (props.bbox && props.center) return props;
    if (!feat.geometry) {
      if (!isValidCoord(props.center)) return null;
      const cx = +props.center[0], cy = +props.center[1];
      props.bbox = props.bbox || [cx, cy, cx, cy];
      return props;
    }
    const g = feat.geometry, polys = g.type === "Polygon" ? [g.coordinates] : (g.type === "MultiPolygon" ? g.coordinates : []);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, sx = 0, sy = 0, n = 0, ex = 0, en = 0, wx = 0, wn = 0;
    for (const poly of polys) {
      const ring = poly && poly[0]; if (!ring) continue;
      for (const pt of ring) {
        const x = +pt[0], y = +pt[1]; if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        sx += x; sy += y; n++;
        if (x >= 0) { ex += x; en++; } else { wx += x; wn++; }
      }
    }
    if (!Number.isFinite(x0)) return null;
    props.bbox = props.bbox || [x0, y0, x1, y1];
    if (!props.center) {
      const cx = (x1 - x0 > 300 && (en || wn)) ? (en >= wn ? ex / en : wx / wn) : (n ? sx / n : (x0 + x1) / 2);
      props.center = [+cx.toFixed(4), +(n ? sy / n : (y0 + y1) / 2).toFixed(4)];
    }
    return props;
  }

  const CHINA_PROVS = new Set([
    "北京市", "天津市", "河北省", "山西省", "内蒙古自治区", "辽宁省", "吉林省", "黑龙江省",
    "上海市", "江苏省", "浙江省", "安徽省", "福建省", "江西省", "山东省", "河南省",
    "湖北省", "湖南省", "广东省", "广西壮族自治区", "海南省", "重庆市", "四川省", "贵州省",
    "云南省", "西藏自治区", "陕西省", "甘肃省", "青海省", "宁夏回族自治区", "新疆维吾尔自治区",
    "台湾省", "香港特别行政区", "澳门特别行政区"
  ]);

  function isChinaFeatureProps(pr) {
    if (!pr) return false;
    const ad = Number(pr.adcode) || 0;
    return (ad > 0 && ad < 900000) || CHINA_PROVS.has(String(pr.province || ""));
  }

  function buildAntimeridianSafeRingPath(ring, projectFn) {
    if (!ring || ring.length < 3) return "";
    let hasJump = Math.abs(+ring[0][0] - +ring[ring.length - 1][0]) > 120;
    if (!hasJump) {
      for (let i = 1; i < ring.length; i++) {
        if (Math.abs(+ring[i][0] - +ring[i - 1][0]) > 120) { hasJump = true; break; }
      }
    }
    if (!hasJump) {
      let out = "";
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = projectFn(ring[i][0], ring[i][1]);
        out += (i ? " L" : "M") + x.toFixed(1) + "," + y.toFixed(1);
      }
      return out + "Z";
    }
    const east = [], west = [];
    for (let i = 0; i < ring.length; i++) {
      const cur = ring[i], cx = +cur[0], cy = +cur[1];
      if (i > 0) {
        const prev = ring[i - 1], px = +prev[0], py = +prev[1];
        if (Math.abs(cx - px) > 120) {
          const ux = cx < 0 && px > 0 ? cx + 360 : (cx > 0 && px < 0 ? cx - 360 : cx);
          const bnd = px >= 0 ? 180 : -180;
          const t = Math.max(0, Math.min(1, (bnd - px) / ((ux - px) || 1e-9)));
          const latCross = py + t * (cy - py);
          east.push([180, latCross]);
          west.push([-180, latCross]);
        }
      }
      if (cx >= 0) east.push([cx, cy]); else west.push([cx, cy]);
    }
    const emitSub = sub => {
      if (sub.length < 3) return "";
      for (let i = 1; i < sub.length; i++) if (Math.abs(sub[i][0] - sub[i - 1][0]) > 120) return "";
      if (Math.abs(sub[0][0] - sub[sub.length - 1][0]) > 120) return "";
      let s = "";
      for (let i = 0; i < sub.length; i++) {
        const [x, y] = projectFn(sub[i][0], sub[i][1]);
        s += (i ? " L" : "M") + x.toFixed(1) + "," + y.toFixed(1);
      }
      return s + "Z";
    };
    return [emitSub(east), emitSub(west)].filter(Boolean).join(" ");
  }

  function buildMacroAtlasGroups(cities, inBbox, collapseChina) {
    const groups = new Map();
    for (let i = 0; i < cities.length; i++) {
      const pr = ensureFeatureMeta(cities[i]);
      if (!pr || !pr.center || !pr.bbox || !inBbox(pr.bbox)) continue;
      const rawProv = String(pr.province || pr.name || "").trim();
      if (!rawProv) continue;
      const label = (collapseChina && isChinaFeatureProps(pr)) ? "中国" : rawProv;
      const bb = pr.bbox;
      const spanX = (bb[2] - bb[0]) > 200 ? 35 : Math.max(0.15, bb[2] - bb[0]);
      const spanY = Math.max(0.15, bb[3] - bb[1]);
      const midLat = Math.max(-62, Math.min(62, (bb[1] + bb[3]) * 0.5));
      const area = spanX * Math.max(0.42, Math.cos((midLat * Math.PI) / 180)) * spanY;
      let g = groups.get(label);
      if (!g) { g = { label, totalArea: 0, items: [] }; groups.set(label, g); }
      g.totalArea += area;
      g.items.push({ center: pr.center, area });
    }
    const out = [];
    groups.forEach(g => {
      if (g.items.length === 1) {
        out.push({ label: g.label, center: g.items[0].center, area: g.totalArea });
        return;
      }
      let bestAnchor = g.items[0], bestClusterArea = -1;
      for (let i = 0; i < g.items.length; i++) {
        const c = g.items[i].center;
        let sum = 0;
        for (let j = 0; j < g.items.length; j++) {
          const o = g.items[j].center;
          if (Math.abs(o[0] - c[0]) <= 28 && Math.abs(o[1] - c[1]) <= 24) sum += g.items[j].area;
        }
        if (sum > bestClusterArea) { bestClusterArea = sum; bestAnchor = g.items[i]; }
      }
      let wx = 0, wy = 0, wSum = 0;
      for (let j = 0; j < g.items.length; j++) {
        const it = g.items[j];
        if (Math.abs(it.center[0] - bestAnchor.center[0]) <= 28 && Math.abs(it.center[1] - bestAnchor.center[1]) <= 24) {
          wx += it.center[0] * it.area; wy += it.center[1] * it.area; wSum += it.area;
        }
      }
      out.push({
        label: g.label,
        center: wSum > 0 ? [wx / wSum, wy / wSum] : bestAnchor.center,
        area: g.totalArea
      });
    });
    out.sort((a, b) => b.area - a.area);
    return out;
  }

  function pointInRingLocal(lng, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi)) inside = !inside;
    }
    return inside;
  }

  function pointInGeomLocal(lng, lat, geom) {
    if (!geom) return false;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : (geom.type === "MultiPolygon" ? geom.coordinates : []);
    for (const rings of polys) {
      if (!rings || !rings[0] || !pointInRingLocal(lng, lat, rings[0])) continue;
      let hole = false;
      for (let h = 1; h < rings.length; h++) if (pointInRingLocal(lng, lat, rings[h])) { hole = true; break; }
      if (!hole) return true;
    }
    return false;
  }

  function detectCorridorCitiesFallback(days, feats) {
    if (!Array.isArray(feats) || !feats.length || !Array.isArray(days) || !days.length) return [];
    const landPolys = [];
    let totalKm = 0;
    const addPoly = poly => {
      if (!Array.isArray(poly) || poly.length < 2) return;
      let km = 0;
      for (let i = 1; i < poly.length; i++) {
        if (!isValidCoord(poly[i - 1]) || !isValidCoord(poly[i])) continue;
        const midLat = Math.max(-62, Math.min(62, (+poly[i - 1][1] + +poly[i][1]) * 0.5));
        const cl = Math.max(0.42, Math.cos((midLat * Math.PI) / 180));
        km += Math.hypot((+poly[i][0] - +poly[i - 1][0]) * cl, +poly[i][1] - +poly[i - 1][1]) * 111.32;
      }
      if (km > 0.5) { landPolys.push(poly); totalKm += km; }
    };
    days.forEach(d => {
      if (!d) return;
      if (Array.isArray(d.leg_renders) && d.leg_renders.length > 0) {
        d.leg_renders.forEach(lr => {
          if (!lr || (lr.mode && lr.mode !== "drive") || (Array.isArray(lr.dash) ? lr.dash.length : lr.dash)) return;
          addPoly(lr.path);
        });
        return;
      }
      if (d.transport_mode === "flight" || d.transport_mode === "train" || d.transport_mode === "ferry" || (Array.isArray(d.dash) ? d.dash.length : d.dash)) return;
      (d.paths || []).forEach(addPoly);
    });
    if (totalKm <= 0) return [];
    const stepKm = Math.max(12, totalKm / 48), samples = [];
    for (let p = 0; p < landPolys.length && samples.length < 56; p++) {
      const poly = landPolys[p];
      let nextT = 0, acc = 0;
      for (let i = 1; i < poly.length && samples.length < 56; i++) {
        const a = poly[i - 1], b = poly[i];
        if (!isValidCoord(a) || !isValidCoord(b)) continue;
        const midLat = Math.max(-62, Math.min(62, (+a[1] + +b[1]) * 0.5));
        const cl = Math.max(0.42, Math.cos((midLat * Math.PI) / 180));
        const segKm = Math.hypot((+b[0] - +a[0]) * cl, +b[1] - +a[1]) * 111.32;
        while (segKm > 1e-6 && acc + segKm >= nextT && samples.length < 56) {
          const t = Math.max(0, Math.min(1, (nextT - acc) / segKm));
          samples.push([+a[0] + (+b[0] - +a[0]) * t, +a[1] + (+b[1] - +a[1]) * t]);
          nextT += stepKm;
        }
        acc += segKm;
      }
      const last = poly[poly.length - 1];
      if (isValidCoord(last) && samples.length < 58) samples.push([+last[0], +last[1]]);
    }
    const order = [], counts = new Map();
    samples.forEach(([lng, lat]) => {
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i], pr = ensureFeatureMeta(f), bb = pr && pr.bbox;
        if (!pr || !pr.name || !bb || !f.geometry || lng < bb[0] || lng > bb[2] || lat < bb[1] || lat > bb[3]) continue;
        if (pointInGeomLocal(lng, lat, f.geometry)) {
          const nm = String(pr.name);
          if (!counts.has(nm)) { counts.set(nm, 0); order.push(nm); }
          counts.set(nm, counts.get(nm) + 1);
          break;
        }
      }
    });
    const minHits = totalKm >= 65 ? 2 : 1;
    return order.filter(nm => (counts.get(nm) || 0) >= minHits);
  }

  function extractVisibleHwySubpath(pts, projectFn, w, h) {
    if (!Array.isArray(pts) || pts.length < 2) return null;
    let bestRun = null, bestLen = 0, cur = [], curLen = 0;
    for (let i = 0; i < pts.length; i++) {
      const c = pts[i]; if (!c) continue;
      const p = projectFn(c[0], c[1]);
      if (p[0] > -50 && p[0] < w + 50 && p[1] > -50 && p[1] < h + 50) {
        if (cur.length) curLen += Math.hypot(p[0] - cur[cur.length - 1][0], p[1] - cur[cur.length - 1][1]);
        cur.push(p);
      } else if (cur.length) {
        if (curLen > bestLen) { bestLen = curLen; bestRun = cur; }
        cur = []; curLen = 0;
      }
    }
    if (curLen > bestLen) { bestLen = curLen; bestRun = cur; }
    if (!bestRun || bestRun.length < 2 || bestLen < 85) return null;
    const half = bestLen / 2, winHalf = 75, win = [];
    let acc = 0;
    for (let i = 0; i < bestRun.length; i++) {
      if (i > 0) acc += Math.hypot(bestRun[i][0] - bestRun[i - 1][0], bestRun[i][1] - bestRun[i - 1][1]);
      if (acc >= half - winHalf && acc <= half + winHalf) win.push(bestRun[i]);
    }
    const raw = win.length >= 2 ? win : bestRun;
    const smooth = [raw[0]];
    for (let i = 1; i < raw.length - 1; i++) {
      if (Math.hypot(raw[i][0] - smooth[smooth.length - 1][0], raw[i][1] - smooth[smooth.length - 1][1]) >= 12) smooth.push(raw[i]);
    }
    smooth.push(raw[raw.length - 1]);
    let sLen = 0;
    for (let i = 1; i < smooth.length; i++) sLen += Math.hypot(smooth[i][0] - smooth[i - 1][0], smooth[i][1] - smooth[i - 1][1]);
    if (sLen < 85) return null;
    if (smooth[smooth.length - 1][0] < smooth[0][0]) smooth.reverse();
    return { pts: smooth, mid: smooth[smooth.length >> 1] };
  }

  function ensurePolyBbox(item, key) {
    if (!item || item.bbox) return item ? item.bbox : null;
    const pts = item[key] || item.path || item.coords || item.ring; if (!Array.isArray(pts) || !pts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of pts) if (c) { if (c[0] < x0) x0 = c[0]; if (c[0] > x1) x1 = c[0]; if (c[1] < y0) y0 = c[1]; if (c[1] > y1) y1 = c[1]; }
    return (item.bbox = Number.isFinite(x0) ? [x0, y0, x1, y1] : null);
  }

  function StudioMapController(options) {
    if (!(this instanceof StudioMapController)) return new StudioMapController(options);
    const $ = id => document.getElementById(id);
    Object.assign(this, {
      options: Object.assign({}, options || {}), project: null, lastProjectId: null, hasInitialFit: false,
      activeFilter: "CORE", branchMode: "BOTH", selectedSpotId: null, selectedRouteId: null, selectedSegmentId: null,
      cosLat: 0.848, view: { centerLng: 117.28, centerLat: 31.86, scale: 120 }, renderedView: { centerLng: 117.28, centerLat: 31.86, scale: 120 },
      regionBounds: { ALL: [114.5, 29.3, 119.8, 34.6], CORE: [115.5, 29.6, 119.2, 32.5] }, cityPastel: {}, cityPastelNorm: {},
      pinDragEnabled: true, pickState: null, hitTargets: [], wheelTimer: null, rafPending: false,
      elEditorPane: $("editorPane"), elStage: $("studioMapStage"), elViewport: $("studioMapViewport"), elSvg: $("studioMapSvg"),
      elOverlay: $("studioMarkerOverlay"), elTouch: $("studioTouchLayer"), elDayPills: $("mapDayPills"), elPickBanner: $("pickModeBanner"),
      elPickText: $("pickModeText"), elBtnCancelPick: $("btnCancelPickMode"), elZoomLabel: $("mapZoomLabel"), elCursorCoords: $("mapCursorCoords"),
      elInspector: $("mapInspectorCard"), elBtnPinDrag: $("btnTogglePinDrag"), elBtnCollapse: $("btnToggleCollapseEditor"), elBtnExpand: $("btnExpandEditor"),
      chk: { routes: $("chkMapRoutes"), spots: $("chkMapSpots"), stays: $("chkMapStays"), counties: $("chkMapCounties"), roads: $("chkMapRoads"), waters: $("chkMapWaters"), dist: $("chkMapDist"), cong: $("chkMapCong") }
    });
    this._bindEvents();
    if (this.options.project) this.setProject(this.options.project, { fitView: true }); else this.render();
  }

  StudioMapController.create = opts => new StudioMapController(opts);
  const proto = StudioMapController.prototype;

  proto._toast = function (msg, type) {
    if (typeof this.options.onToast === "function") return this.options.onToast(msg, type || "success");
    const stack = document.getElementById("toastStack"); if (!stack) return;
    const item = Object.assign(document.createElement("div"), { className: "toast-item " + (type || "success"), textContent: msg });
    stack.appendChild(item); setTimeout(() => item.remove(), 2600);
  };
  proto._stageSize = function () { return [(this.elStage && this.elStage.clientWidth) || 800, (this.elStage && this.elStage.clientHeight) || 600]; };
  proto.projectPt = function (lng, lat) { const [w, h] = this._stageSize(); return [w / 2 + (lng - this.view.centerLng) * this.cosLat * this.view.scale, h / 2 - (lat - this.view.centerLat) * this.view.scale]; };
  proto.unprojectPt = function (x, y) { const [w, h] = this._stageSize(); return [this.view.centerLng + (x - w / 2) / (this.cosLat * this.view.scale), this.view.centerLat - (y - h / 2) / this.view.scale]; };
  proto.getViewportBounds = function () { const [w, h] = this._stageSize(), [x0, y0] = this.unprojectPt(0, h), [x1, y1] = this.unprojectPt(w, 0); return [+x0.toFixed(4), +y0.toFixed(4), +x1.toFixed(4), +y1.toFixed(4)]; };
  proto._updateStatusLabels = function (cursor) {
    const zTxt = (this.view.scale < 15 ? (this.view.scale / 100).toFixed(2) : (this.view.scale / 100).toFixed(1)) + "x";
    if (this.elZoomLabel) this.elZoomLabel.textContent = `${this.view.scale >= 165 ? "🔍 详情视图" : "🗺️ 概览视图"} (${zTxt})`;
    if (cursor && this.elCursorCoords) this.elCursorCoords.textContent = `光标: ${cursor[0].toFixed(4)}, ${cursor[1].toFixed(4)}`;
  };
  proto._applyLiveTransform = function () {
    if (!this.elViewport || !this.elStage) return;
    const [w, h] = this._stageSize(), k = this.view.scale / this.renderedView.scale;
    const bx = w / 2 + (this.view.centerLng - this.renderedView.centerLng) * this.cosLat * this.renderedView.scale, by = h / 2 - (this.view.centerLat - this.renderedView.centerLat) * this.renderedView.scale;
    this.elViewport.style.transform = `translate3d(${(w / 2 - bx * k).toFixed(2)}px, ${(h / 2 - by * k).toFixed(2)}px, 0) scale(${k.toFixed(5)})`;
    this._updateStatusLabels();
  };
  proto._computeBounds = function (pts, pad) {
    if (root.GeoRoutingEngine && typeof root.GeoRoutingEngine.computeBounds === "function") return root.GeoRoutingEngine.computeBounds(pts, pad != null ? pad : 0.12);
    const v = (pts || []).filter(isValidCoord); if (!v.length) return [104.0, 30.0, 118.0, 40.0];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    v.forEach(p => { if (p[0] < x0) x0 = +p[0]; if (p[0] > x1) x1 = +p[0]; if (p[1] < y0) y0 = +p[1]; if (p[1] > y1) y1 = +p[1]; });
    const px = Math.max(0.04, (x1 - x0) * (pad || 0.12)), py = Math.max(0.03, (y1 - y0) * (pad || 0.12));
    return [+(x0 - px).toFixed(4), +(y0 - py).toFixed(4), +(x1 + px).toFixed(4), +(y1 + py).toFixed(4)];
  };

  proto._syncDerivedGeo = function () {
    const p = this.project || {}, spots = (p.spots || []).filter(s => isValidCoord(s.coords)), days = Array.isArray(p.days) ? p.days : [];
    const spotMap = new Map(spots.map(s => [String(s.id), s])), allPts = [], corePts = [], hotelPts = [], visitedCities = [];
    const pushVisited = cn => {
      const c = String(cn || "").trim();
      if (!c) return;
      const nk = normCity(c);
      if (!visitedCities.some(v => v === c || (nk && normCity(v) === nk))) visitedCities.push(c);
    };
    spots.forEach(s => {
      const c = [+s.coords[0], +s.coords[1]]; allPts.push(c);
      if (isSpotHotel(s) || s.stay_tag) hotelPts.push(c);
      if (s.day !== "D0" || days.length <= 2) corePts.push(c);
      pushVisited(s.city);
    });
    days.forEach(d => (d.paths || []).forEach(poly => (poly || []).forEach(pt => { if (isValidCoord(pt)) allPts.push([+pt[0], +pt[1]]); })));

    const cityFeats = (root.BUILTIN_CITIES_GEO && root.BUILTIN_CITIES_GEO.features) || (p.geoSlice && p.geoSlice.citiesGeo && p.geoSlice.citiesGeo.features) || [];
    const corridorCities = (root.GeoRoutingEngine && typeof root.GeoRoutingEngine.detectCorridorCities === "function")
      ? root.GeoRoutingEngine.detectCorridorCities(days, cityFeats)
      : detectCorridorCitiesFallback(days, cityFeats);
    corridorCities.forEach(pushVisited);

    const allB = this._computeBounds(allPts, 0.12);
    let candCore = corePts.length ? this._computeBounds(corePts, 0.12) : allB;
    if (spots.length >= 2 && root.GeoRoutingEngine && typeof root.GeoRoutingEngine.haversineKm === "function") {
      const origin = [+spots[0].coords[0], +spots[0].coords[1]];
      const fDay = String(spots[0].day || (days[0] && days[0].day) || "D1");
      const lDay = days.length > 1 ? String(days[days.length - 1].day || "") : "";
      if (fDay === "D0" || fDay === "D1") {
        let hasLongDep = false;
        const destPts = [];
        for (let i = 1; i < spots.length; i++) {
          const s = spots[i], c = [+s.coords[0], +s.coords[1]];
          const dKm = root.GeoRoutingEngine.haversineKm(origin, c);
          if (dKm > 2000 && (s.day === "D0" || s.day === "D1" || s.day === "D2" || i <= 3)) hasLongDep = true;
          if (!(dKm <= 300 && (s.day === "D0" || s.day === fDay || (lDay && s.day === lDay)))) destPts.push(c);
        }
        if (hasLongDep && destPts.length && destPts.every(c => root.GeoRoutingEngine.haversineKm(origin, c) > 2000)) {
          const destB = this._computeBounds(destPts, 0.12);
          const allSpan = (allB[2] - allB[0]) + (allB[3] - allB[1]);
          const destSpan = (destB[2] - destB[0]) + (destB[3] - destB[1]);
          if (allSpan > 15 && destSpan < allSpan * 0.25) candCore = destB;
        }
      }
    }
    const hotelB = hotelPts.length ? this._computeBounds(hotelPts, 0.14) : candCore, savedRb = (p.meta && p.meta.regionBounds) || {};
    const rb = Object.assign({}, (p.geoSlice && p.geoSlice.regionBounds) || {}, { ALL: allB, CORE: candCore, HOTELS: hotelB, WORLD: [-168, -54, 178, 72] });
    if (Array.isArray(savedRb.CORE) && savedRb.CORE.length === 4) rb.CORE = savedRb.CORE.map(Number);
    if (Array.isArray(savedRb.ALL) && savedRb.ALL.length === 4 && !allPts.length) rb.ALL = savedRb.ALL.map(Number);
    days.forEach(d => {
      if (!d.day) return;
      const dPts = [];
      (d.paths || []).forEach(poly => (poly || []).forEach(pt => { if (isValidCoord(pt)) dPts.push(pt); }));
      (d.spot_ids || []).forEach(id => { const s = spotMap.get(String(id)); if (s) dPts.push(s.coords); });
      spots.filter(s => s.day === d.day).forEach(s => dPts.push(s.coords));
      if (dPts.length) rb[d.day] = this._computeBounds(dPts, 0.14);
    });
    this.regionBounds = rb;
    const ref = rb.CORE || rb.ALL || [115, 30, 119, 34];
    const midLat = Math.max(-62, Math.min(62, (+ref[1] + +ref[3]) / 2));
    this.cosLat = Math.max(0.42, Math.cos((midLat * Math.PI) / 180));
    const pastel = Object.assign({}, (p.geoSlice && p.geoSlice.cityPastel) || {}, (p.meta && p.meta.cityPastel) || {});
    this.cityPastelNorm = {};
    Object.keys(pastel).forEach(k => { const nk = normCity(k); if (nk && !this.cityPastelNorm[nk]) this.cityPastelNorm[nk] = pastel[k]; });
    let idx = Object.keys(pastel).length;
    visitedCities.forEach(c => {
      if (!pastel[c]) {
        const nk = normCity(c);
        const col = (nk && this.cityPastelNorm[nk]) ? this.cityPastelNorm[nk] : PASTEL_PALETTE[idx++ % PASTEL_PALETTE.length];
        pastel[c] = col;
        if (nk && !this.cityPastelNorm[nk]) this.cityPastelNorm[nk] = col;
      }
    });
    this.cityPastel = pastel;
  };

  proto.setProject = function (project, opts) {
    const o = opts || {}, nextId = project && project.meta && project.meta.id;
    const isNew = !this.hasInitialFit || Boolean(o.fitView) || (nextId && this.lastProjectId && nextId !== this.lastProjectId);
    this.project = project || { meta: {}, days: [], spots: [] }; this.lastProjectId = nextId || this.lastProjectId;
    const meta = this.project.meta || {};
    if (isNew) {
      this.branchMode = meta.enableBranches ? (meta.defaultBranch || "BOTH") : "BOTH";
      this.activeFilter = meta.defaultFilter || "CORE";
      this.selectedSpotId = this.selectedRouteId = this.selectedSegmentId = null; this._closeInspector();
    } else if (this.selectedSpotId && !(this.project.spots || []).some(s => String(s.id) === String(this.selectedSpotId))) {
      this.selectedSpotId = null; this._closeInspector();
    }
    this._syncDerivedGeo(); this.renderDayPills(); if (this.selectedSpotId) this._renderInspector();
    if (isNew) { this.hasInitialFit = true; this.fitBounds(this.regionBounds[this.activeFilter] || this.regionBounds.CORE || this.regionBounds.ALL); } else this.render();
  };

  proto.renderDayPills = function () {
    if (!this.elDayPills) return;
    const p = this.project || {}, meta = p.meta || {}, seenDays = [];
    (p.days || []).forEach(d => { if (d.day && !seenDays.includes(d.day)) seenDays.push(d.day); });
    const items = [{ k: "ALL", l: "全图" }, { k: "CORE", l: "核心区" }, { k: "HOTELS", l: "🏨已订酒店" }].concat(seenDays.map(d => ({ k: d, l: d })));
    let html = items.map(it => `<button type="button" class="m-pill ${this.activeFilter === it.k ? "active" : ""}" data-day-filter="${esc(it.k)}">${esc(it.l)}</button>`).join("");
    if (meta.enableBranches) {
      const bl = meta.branchLabels || {}, brs = [{ k: "ROUTE_A", l: bl.a || "🔵 A线", c: "#0284c7" }, { k: "ROUTE_B", l: bl.b || "🩷 B线", c: "#db2777" }, { k: "BOTH", l: bl.both || "双线对比", c: "#334155" }];
      html += `<span style="width:1px;height:16px;background:#cbd5e1;margin:0 3px;"></span>` + brs.map(b => `<button type="button" class="m-pill ${this.branchMode === b.k ? "active" : ""}" data-branch-mode="${b.k}" style="${this.branchMode === b.k ? `background:${b.c};color:#fff;` : ""}">${esc(b.l)}</button>`).join("");
    }
    this.elDayPills.innerHTML = html;
  };

  proto.fitBounds = function (bd) {
    if (!Array.isArray(bd) || bd.length < 4) return this.render();
    const [w, h] = this._stageSize();
    const midLat = Math.max(-62, Math.min(62, (+bd[1] + +bd[3]) / 2));
    this.cosLat = Math.max(0.42, Math.cos((midLat * Math.PI) / 180));
    this.view.scale = Math.max(2.2, Math.min(36000, Math.min((w * 0.78) / Math.max(0.02, (bd[2] - bd[0]) * this.cosLat), (h * 0.78) / Math.max(0.02, bd[3] - bd[1]))));
    this.view.centerLng = (bd[0] + bd[2]) / 2; this.view.centerLat = (bd[1] + bd[3]) / 2; this.render();
  };
  proto.fitWorld = function () { this.activeFilter = "WORLD"; this.selectedRouteId = this.selectedSegmentId = null; this.renderDayPills(); this.fitBounds([-168, -54, 178, 72]); };
  proto.fitAll = function () { this.setFilter("ALL"); };
  proto.fitCore = function () { this.setFilter("CORE"); };
  proto.focusDay = function (dayKey) { this.setFilter(dayKey); };
  proto.setFilter = function (dayKey) { this.activeFilter = dayKey || "ALL"; this.selectedRouteId = this.selectedSegmentId = null; this.renderDayPills(); this.fitBounds(this.regionBounds[this.activeFilter] || this.regionBounds.ALL); if (typeof this.options.onFilterChange === "function") this.options.onFilterChange(this.activeFilter, this.branchMode); };
  proto.setBranchMode = function (mode) { this.branchMode = mode || "BOTH"; this.renderDayPills(); this.render(); if (typeof this.options.onFilterChange === "function") this.options.onFilterChange(this.activeFilter, this.branchMode); };
  proto.zoomBy = function (factor, pivotX, pivotY, fast) {
    const [w, h] = this._stageSize(), px = pivotX !== undefined ? pivotX : w / 2, py = pivotY !== undefined ? pivotY : h / 2, [lng0, lat0] = this.unprojectPt(px, py);
    this.view.scale = Math.max(2.2, Math.min(36000, this.view.scale * factor));
    this.view.centerLng = lng0 - (px - w / 2) / (this.cosLat * this.view.scale); this.view.centerLat = lat0 + (py - h / 2) / this.view.scale;
    if (fast) { this._applyLiveTransform(); clearTimeout(this.wheelTimer); this.wheelTimer = setTimeout(() => this.render(), 85); } else this.render();
  };
  proto.saveCoreView = function () {
    if (!this.project) return;
    const meta = this.project.meta || (this.project.meta = {}), rb = meta.regionBounds || (meta.regionBounds = {});
    rb.CORE = this.regionBounds.CORE = this.getViewportBounds();
    if (typeof this.options.onProjectChange === "function") this.options.onProjectChange(this.project, "save_core_view");
    this._toast("📌 已将当前视野保存为导出网页默认【核心区】视野", "success");
  };
  proto.startPickLocation = function (targetLabel, callback) {
    const label = String(targetLabel || "目标地点").trim(); this.pickState = { targetLabel: label, callback };
    if (this.elPickText) this.elPickText.textContent = "🎯 请在地图上点击选择【" + label + "】的位置（按 Esc 取消）";
    if (this.elPickBanner) this.elPickBanner.classList.add("active");
    if (this.elStage) this.elStage.classList.add("picking-mode");
    if (this.elTouch) this.elTouch.style.cursor = "crosshair";
  };
  proto.cancelPickLocation = function () { this.pickState = null; if (this.elPickBanner) this.elPickBanner.classList.remove("active"); if (this.elStage) this.elStage.classList.remove("picking-mode"); if (this.elTouch) this.elTouch.style.cursor = ""; };
  proto.focusCoords = function (coords, minScale) { if (!isValidCoord(coords)) return; this.view.centerLng = +coords[0]; this.view.centerLat = +coords[1]; if (minScale && this.view.scale < minScale) this.view.scale = minScale; this.render(); };
  proto.selectSpot = function (spotId, opts) {
    const o = Object.assign({ pan: false, notify: true, openInspector: true }, opts || {}), spot = (this.project && this.project.spots || []).find(s => String(s.id) === String(spotId));
    if (!spot) return;
    this.selectedSpotId = spot.id; this.selectedSegmentId = null;
    if (o.pan && isValidCoord(spot.coords)) { this.view.centerLng = +spot.coords[0]; this.view.centerLat = +spot.coords[1]; if (this.view.scale < 280) this.view.scale = 340; }
    if (o.openInspector) this._renderInspector();
    this.render(); if (o.notify && typeof this.options.onSelectSpot === "function") this.options.onSelectSpot(spot.id, spot);
  };
  proto.focusSpot = function (spotId) { this.selectSpot(spotId, { pan: true, notify: false, openInspector: true }); };
  proto._closeInspector = function () { if (this.elInspector) { this.elInspector.classList.remove("open"); this.elInspector.innerHTML = ""; } };

  proto._renderInspector = function () {
    if (!this.elInspector || !this.project) return;
    const spot = (this.project.spots || []).find(s => String(s.id) === String(this.selectedSpotId));
    if (!spot) return this._closeInspector();
    const hotel = isSpotHotel(spot), loc = [spot.province, spot.city, spot.district].filter((v, i, a) => v && a.indexOf(v) === i).join(" · ");
    const coordStr = isValidCoord(spot.coords) ? `${(+spot.coords[0]).toFixed(4)}, ${(+spot.coords[1]).toFixed(4)}` : "未设坐标";
    const badge = hotel ? `<span style="background:#4338ca;color:#fff;padding:1px 6px;border-radius:4px;font-size:10.5px;font-weight:800;">${esc(spot.stay_tag || "🏨 已订酒店")}</span>` : `<span style="background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:4px;font-size:10.5px;font-weight:800;">${esc(spot.day_label || spot.day || "景点")}</span>`;
    const price = spot.price_badge ? `<span style="background:#fef3c7;color:#92400e;padding:1px 5px;border-radius:4px;font-size:10.5px;font-weight:700;">${esc(spot.price_badge)}</span>` : "";
    this.elInspector.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px;"><div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">${badge}${price}</div><button type="button" class="btn btn-xs" data-ins-act="close" title="关闭">✕</button></div><div style="font-size:13.5px;font-weight:800;color:#0f172a;margin-bottom:3px;">${esc(spot.name || "未命名地点")}</div><div style="font-size:11px;color:#64748b;margin-bottom:8px;">📍 ${esc(loc || "未知行政区")} · <span style="font-family:ui-monospace,monospace;">${coordStr}</span></div><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><button type="button" class="btn btn-xs btn-primary" data-ins-act="edit">✏️ 在左侧展开编辑</button><button type="button" class="btn btn-xs btn-soft-sky" data-ins-act="zoom">🎯 放大定位</button><button type="button" class="btn btn-xs btn-danger-ghost" data-ins-act="delete">🗑️ 删除</button></div>`;
    this.elInspector.classList.add("open");
  };

  proto._branchOk = function (x) { return !x || !this.project || !(this.project.meta && this.project.meta.enableBranches) || (!(this.branchMode === "ROUTE_A" && x.branch === "ROUTE_B") && !(this.branchMode === "ROUTE_B" && x.branch === "ROUTE_A")); };
  proto._isRouteVisible = function (r) { return this.selectedRouteId ? r.id === this.selectedRouteId : (this._branchOk(r) && (this.activeFilter === "CORE" || this.activeFilter === "ALL" || this.activeFilter === "WORLD" || this.activeFilter === "HOTELS" || r.day === this.activeFilter)); };
  proto._isSpotVisible = function (s, days) {
    if (!isValidCoord(s.coords)) return false;
    if (this.activeFilter === "HOTELS") return isSpotHotel(s) || Boolean(s.stay_tag);
    if (!this._branchOk(s)) return false;
    if (this.activeFilter === "CORE" || this.activeFilter === "ALL" || this.activeFilter === "WORLD") return true;
    const dr = days.filter(r => this._isRouteVisible(r) && r.day === this.activeFilter);
    return dr.length ? dr.some(r => (r.spot_ids || []).includes(s.id)) : s.day === this.activeFilter;
  };

  proto.render = function () {
    if (!this.elSvg || !this.elOverlay || !this.elStage) return;
    const p = this.project || {}, spots = Array.isArray(p.spots) ? p.spots : [], days = Array.isArray(p.days) ? p.days : [];
    const slice = p.geoSlice || {}, extra = root.BUILTIN_MAP_EXTRA || {}, onChk = k => !this.chk[k] || this.chk[k].checked;
    const showRoutes = onChk("routes"), showSpots = onChk("spots"), showStays = onChk("stays"), showCounties = onChk("counties");
    const showRoads = onChk("roads"), showWaters = onChk("waters"), showDist = onChk("dist"), showCong = onChk("cong");
    this.renderedView = { centerLng: this.view.centerLng, centerLat: this.view.centerLat, scale: this.view.scale };
    if (this.elViewport) this.elViewport.style.transform = "none";
    this.hitTargets = []; this._updateStatusLabels();

    const [w, h] = this._stageSize(), isDetail = this.view.scale >= 165, [vMinLng, vMaxLat] = this.unprojectPt(-120, -120), [vMaxLng, vMinLat] = this.unprojectPt(w + 120, h + 120);
    const inBbox = bb => !bb || !(bb[2] < vMinLng || bb[0] > vMaxLng || bb[3] < vMinLat || bb[1] > vMaxLat);
    const projFn = (lng, lat) => this.projectPt(lng, lat);
    const ringToPath = ring => buildAntimeridianSafeRingPath(ring, projFn);
    const geomToPath = g => !g ? "" : g.type === "Polygon" ? g.coordinates.map(ringToPath).filter(Boolean).join(" ") : g.type === "MultiPolygon" ? g.coordinates.map(pl => pl.map(ringToPath).filter(Boolean).join(" ")).filter(Boolean).join(" ") : "";
    const coordsToPath = pts => {
      if (!pts || pts.length < 2) return "";
      let out = "";
      for (let i = 0; i < pts.length; i++) {
        const c = pts[i];
        if (!c) continue;
        const [x, y] = this.projectPt(c[0], c[1]);
        const prev = i > 0 ? pts[i - 1] : null;
        const cmd = (!prev || !out || Math.abs(+c[0] - +prev[0]) > 120) ? "M" : "L";
        out += (out ? " " : "") + cmd + x.toFixed(1) + "," + y.toFixed(1);
      }
      return out;
    };
    const cities = (root.BUILTIN_CITIES_GEO && root.BUILTIN_CITIES_GEO.features) || (slice.citiesGeo && slice.citiesGeo.features) || [];
    const counties = (root.BUILTIN_COUNTIES_GEO && root.BUILTIN_COUNTIES_GEO.features) || (slice.countiesGeo && slice.countiesGeo.features) || [];
    const pickLayer = k => (extra[k] && extra[k].length ? extra[k] : slice[k]) || [], roadNet = pickLayer("roadNetwork");
    const cityStyle = n => n ? (this.cityPastel[n] || this.cityPastelNorm[normCity(n)] || null) : null;
    const inPastelCounty = pr => Boolean(pr && (
      cityStyle(pr.city) ||
      cityStyle(pr.name) ||
      ((!pr.city || /^(?:北京|天津|上海|重庆|海南|香港|澳门|新加坡|台湾)/.test(pr.province || "")) && cityStyle(pr.province))
    ));
    let svg = "", defs = "", hwySvg = "", leaders = "", overlay = "";

    cities.forEach(f => { const pr = ensureFeatureMeta(f); if (f.geometry && pr && inBbox(pr.bbox) && !cityStyle(pr.name)) svg += `<path d="${geomToPath(f.geometry)}" fill="#f4f7fb" stroke="#cbd5e1" stroke-width="1.0" />`; });
    cities.forEach(f => { const pr = ensureFeatureMeta(f), st = pr && cityStyle(pr.name); if (f.geometry && pr && st && inBbox(pr.bbox)) svg += `<path d="${geomToPath(f.geometry)}" fill="${esc(st.fill)}" fill-opacity="0.82" stroke="${esc(st.stroke)}" stroke-width="1.5" />`; });
    if (showCounties && this.view.scale >= 85) counties.forEach(f => {
      const pr = ensureFeatureMeta(f);
      if (f.geometry && pr && inBbox(pr.bbox) && (inPastelCounty(pr) || this.view.scale >= 280)) {
        const d = geomToPath(f.geometry);
        if (d) svg += `<path d="${d}" fill="none" stroke="rgba(100,116,139,0.26)" stroke-width="0.75" />`;
      }
    });
    pickLayer("scenicParks").forEach(sp => { if (inBbox(ensurePolyBbox(sp, "ring"))) svg += `<path d="${ringToPath(sp.ring)}" fill="#b6ecc8" fill-opacity="0.58" stroke="#86efac" stroke-width="0.6" />`; });
    if (showWaters) {
      pickLayer("waterLines").forEach(rv => { if (inBbox(ensurePolyBbox(rv, "coords"))) { const d = coordsToPath(rv.coords); if (d) svg += `<path d="${d}" fill="none" stroke="#93c5fd" stroke-width="${Number(rv.width) || 1.8}" stroke-linecap="round" stroke-linejoin="round" opacity="0.65" />`; } });
      pickLayer("waterPolygons").forEach(wp => { if (inBbox(ensurePolyBbox(wp, "ring"))) svg += `<path d="${ringToPath(wp.ring)}" fill="#bfdbfe" fill-opacity="0.55" stroke="#60a5fa" stroke-width="0.8" />`; });
    }
    if (showRoads && this.view.scale >= 100) {
      if (!isDetail) {
        roadNet.forEach(rn => {
          if (rn.type !== "hwy" || !inBbox(ensurePolyBbox(rn, "path"))) return;
          const d = coordsToPath(rn.path);
          if (d) svg += `<path d="${d}" fill="none" stroke="#d4a359" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" opacity="0.58" /><path d="${d}" fill="none" stroke="#fde68a" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity="0.76" />`;
        });
      } else {
        pickLayer("railways").forEach(rw => { if (inBbox(ensurePolyBbox(rw, "coords"))) { const d = coordsToPath(rw.coords); if (d) svg += `<path d="${d}" fill="none" stroke="#b4bec8" stroke-width="1.4" stroke-linecap="round" opacity="0.55" /><path d="${d}" fill="none" stroke="#fff" stroke-width="0.95" stroke-dasharray="6,6" stroke-linecap="round" opacity="0.78" />`; } });
        roadNet.forEach(rn => { if (rn.type === "prov" && inBbox(ensurePolyBbox(rn, "path"))) { const d = coordsToPath(rn.path); if (d) svg += `<path d="${d}" fill="none" stroke="#d6cbb8" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" opacity="0.62" /><path d="${d}" fill="none" stroke="#fef9c3" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity="0.75" />`; } });
        const hwyPlaced = [];
        roadNet.forEach((rn, idx) => {
          if (rn.type !== "hwy" || !inBbox(ensurePolyBbox(rn, "path"))) return;
          const d = coordsToPath(rn.path);
          if (d) svg += `<path d="${d}" fill="none" stroke="#d4a359" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.68" /><path d="${d}" fill="none" stroke="#fde68a" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.82" />`;
          if (this.view.scale >= 195 && rn.name) {
            const seg = extractVisibleHwySubpath(rn.path, (lng, lat) => this.projectPt(lng, lat), w, h);
            if (seg && !hwyPlaced.some(b => Math.hypot(b[0] - seg.mid[0], b[1] - seg.mid[1]) < 82)) {
              hwyPlaced.push(seg.mid);
              defs += `<path id="s_hwy_${idx}" d="${seg.pts.map((pt, i) => (i ? "L" : "M") + pt[0].toFixed(1) + "," + pt[1].toFixed(1)).join(" ")}" />`;
              hwySvg += `<text class="s-hwy-text" dy="3" style="font-size:9.5px;font-weight:700;fill:#475569;stroke:#ffffff;stroke-width:2.6px;paint-order:stroke;letter-spacing:0.8px;"><textPath href="#s_hwy_${idx}" startOffset="50%" text-anchor="middle">${esc(rn.name)}</textPath></text>`;
            }
          }
        });
      }
    }

    if (showRoutes) {
      const transPlaced = [], transSeen = new Set();
      const emitTransPill = (routeId, mid, modeKey, clr, labelTxt) => {
        if (!mid || !labelTxt) return;
        const dk = routeId + ":" + modeKey + ":" + labelTxt;
        if (transSeen.has(dk)) return;
        transSeen.add(dk);
        let [mx, my] = this.projectPt(mid[0], mid[1]);
        if (mx < -60 || mx > w + 60 || my < -25 || my > h + 25) return;
        while (transPlaced.some(b => Math.abs(b[0] - mx) < 56 && Math.abs(b[1] - my) < 19)) my += 20;
        transPlaced.push([mx, my]);
        const icon = modeKey === "flight" ? "✈️" : (modeKey === "ferry" ? "⛴️" : "🚄");
        const cls = modeKey === "flight" ? "is-flight" : (modeKey === "ferry" ? "is-ferry" : "is-train");
        const pw = Math.max(58, labelTxt.length * 7.5 + 26);
        this.hitTargets.push({ l: mx - pw / 2, r: mx + pw / 2, t: my - 12, b: my + 12, prio: 2, act: () => { this.selectedRouteId = this.selectedRouteId === routeId ? null : routeId; this.render(); } });
        overlay += `<div class="s-trans-pill ${cls}" style="left:${mx.toFixed(1)}px;top:${my.toFixed(1)}px;border-color:${esc(clr)};color:${esc(clr)};">${icon} ${esc(labelTxt)}</div>`;
      };

      days.forEach(r => {
        if (!this._isRouteVisible(r)) return;
        const sel = this.selectedRouteId === r.id, op = this.selectedRouteId ? (sel ? 1 : 0.28) : 0.92, wt = sel ? 5.2 : 3.6;
        const legRenders = Array.isArray(r.leg_renders) ? r.leg_renders.filter(l => l && Array.isArray(l.path) && l.path.length >= 2) : [];
        if (legRenders.length > 0) {
          legRenders.forEach(leg => {
            const d = coordsToPath(leg.path);
            if (!d) return;
            const lClr = leg.color || r.color || "#0284c7";
            const lDash = Array.isArray(leg.dash) ? leg.dash.join(",") : (leg.dash || "");
            svg += `<path d="${d}" fill="none" stroke="#fff" stroke-width="${wt + 2.4}" stroke-linecap="round" stroke-linejoin="round" opacity="${op * 0.9}" /><path d="${d}" fill="none" stroke="${esc(lClr)}" stroke-width="${wt}" ${lDash ? `stroke-dasharray="${esc(lDash)}"` : ""} stroke-linecap="round" stroke-linejoin="round" opacity="${op}" />`;
            const lm = leg.mode || "drive";
            if (lm !== "drive") {
              const lNo = String(leg.transport_no || (lm === "ferry" ? "轮渡" : "")).trim();
              if (lNo) {
                const defClr = lm === "flight" ? "#7c3aed" : (lm === "ferry" ? "#0891b2" : "#ea580c");
                emitTransPill(r.id, polylineMidCoord([leg.path]), lm, leg.color || defClr, lNo);
              }
            }
          });
        } else {
          const dashStr = Array.isArray(r.dash) ? r.dash.join(",") : (r.dash || "");
          (r.paths || []).forEach(pts => { const d = coordsToPath(pts); if (d) svg += `<path d="${d}" fill="none" stroke="#fff" stroke-width="${wt + 2.4}" stroke-linecap="round" stroke-linejoin="round" opacity="${op * 0.9}" /><path d="${d}" fill="none" stroke="${esc(r.color || "#0284c7")}" stroke-width="${wt}" ${dashStr ? `stroke-dasharray="${esc(dashStr)}"` : ""} stroke-linecap="round" stroke-linejoin="round" opacity="${op}" />`; });
          const isFe = r.transport_mode === "ferry" || (!r.transport_mode && dashStr === "3,5");
          const tNo = String(r.transport_no || (isFe ? "轮渡" : "")).trim();
          if (tNo && (r.transport_mode === "train" || r.transport_mode === "flight" || r.transport_mode === "ferry" || dashStr)) {
            const isFl = r.transport_mode === "flight" || (!r.transport_mode && /9,6|8,6/.test(dashStr));
            const modeKey = isFe ? "ferry" : (isFl ? "flight" : "train");
            const clr = r.color || (isFe ? "#0891b2" : (isFl ? "#7c3aed" : "#ea580c"));
            emitTransPill(r.id, polylineMidCoord(r.paths), modeKey, clr, tNo);
          }
        }
      });
      if (!showDist && this.view.scale >= 120) {
        const hwyLblPlaced = [], seenHwyLbl = new Set();
        const candSegs = (p.segmentsOver20km || []).filter(seg => {
          if (!seg || !(Number(seg.distance_km) > 45) || !this._branchOk(seg)) return false;
          if (this.activeFilter !== "CORE" && this.activeFilter !== "ALL" && this.activeFilter !== "WORLD" && this.activeFilter !== "HOTELS" && !String(seg.day || "").startsWith(this.activeFilter)) return false;
          const dr = days.find(r => r.day === seg.day && this._isRouteVisible(r));
          const hasDrv = dr ? (Array.isArray(dr.leg_renders) && dr.leg_renders.length ? dr.leg_renders.some(l => l.mode === "drive") : !(dr.transport_mode === "flight" || dr.transport_mode === "train" || dr.transport_mode === "ferry" || dr.dash)) : true;
          if (!hasDrv) return false;
          return /^[GS]\d/i.test(String(seg.road_name || "").trim());
        }).slice().sort((a, b) => (Number(b.distance_km) || 0) - (Number(a.distance_km) || 0));
        const candItems = [];
        candSegs.forEach(seg => {
          const dr = days.find(r => r.day === seg.day && this._isRouteVisible(r));
          const drvLeg = dr && Array.isArray(dr.leg_renders) ? dr.leg_renders.find(l => l.mode === "drive" && l.color) : null;
          const clr = (drvLeg && drvLeg.color) || (dr && dr.transport_mode === "drive" && dr.color) || "#0369a1";
          const parts = String(seg.road_name || "").split(/\s*(?:→|->|\/|,|，)\s*/).map(s => s.trim()).filter(s => /^[GS]\d/i.test(s));
          const pth = Array.isArray(seg.path) ? seg.path : [];
          if (Number(seg.distance_km) >= 150 && parts.length >= 2 && pth.length >= 8) {
            candItems.push({ raw: parts[0], pt: pth[Math.floor(pth.length * 0.28)], clr });
            candItems.push({ raw: parts[parts.length - 1], pt: pth[Math.floor(pth.length * 0.74)], clr });
          } else if (parts.length >= 1) {
            candItems.push({ raw: parts[0], pt: isValidCoord(seg.mid_coords) ? seg.mid_coords : polylineMidCoord([pth]), clr });
          }
        });
        for (let i = 0; i < candItems.length && hwyLblPlaced.length < 5; i++) {
          const it = candItems[i];
          if (!isValidCoord(it.pt)) continue;
          const lbl = it.raw.replace(/^([GS]\d{1,4})(?=[\u4e00-\u9fa5])/, "$1 ");
          if (seenHwyLbl.has(lbl)) continue;
          const [x, y] = this.projectPt(it.pt[0], it.pt[1]);
          if (x < 24 || x > w - 24 || y < 16 || y > h - 16) continue;
          if (hwyLblPlaced.some(b => Math.abs(b[0] - x) < 92 && Math.abs(b[1] - y) < 24)) continue;
          hwyLblPlaced.push([x, y]); seenHwyLbl.add(lbl);
          overlay += `<div class="s-route-hwy-label" style="position:absolute;left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;transform:translate(-50%,-50%);font-size:10px;font-weight:800;color:${esc(it.clr)};text-shadow:0 0 3px #fff,0 0 3px #fff,0 1px 2px #fff;letter-spacing:0.3px;white-space:nowrap;z-index:5;pointer-events:none;">${esc(lbl)}</div>`;
        }
      }
    }
    if (this.selectedSegmentId) {
      const seg = (p.segmentsOver20km || []).find(s => s.id === this.selectedSegmentId), d = seg && coordsToPath(seg.path);
      if (d) svg += `<path d="${d}" fill="none" stroke="#f59e0b" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" opacity="0.55" /><path d="${d}" fill="none" stroke="#dc2626" stroke-width="3.6" stroke-dasharray="6,4" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    if (this.view.scale < 45) {
      const atlasPlaced = [];
      const isWorldZoom = this.view.scale < 12;
      const tgtW = isWorldZoom ? 34 : 52, tgtH = isWorldZoom ? 13 : 16;
      cities.forEach(f => {
        const pr = ensureFeatureMeta(f);
        if (!pr || !pr.center || !pr.name || !cityStyle(pr.name) || !inBbox(pr.bbox)) return;
        const [x, y] = this.projectPt(pr.center[0], pr.center[1]);
        if (x < -40 || x > w + 40 || y < -20 || y > h + 20) return;
        if (atlasPlaced.some(b => Math.abs(b[0] - x) < tgtW && Math.abs(b[1] - y) < tgtH)) return;
        atlasPlaced.push([x, y]);
        overlay += `<div class="s-city-label" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;">${esc(pr.name)}</div>`;
      });
      const macroGroups = buildMacroAtlasGroups(cities, inBbox, this.view.scale < 14);
      const offsets = isWorldZoom ? [[0, 0], [-24, 6], [0, 14], [0, -14]] : [[0, 0]];
      macroGroups.forEach(mg => {
        const [bx, by] = this.projectPt(mg.center[0], mg.center[1]);
        if (bx < -40 || bx > w + 40 || by < -20 || by > h + 20) return;
        const cw = isWorldZoom ? Math.max(26, mg.label.length * 10 + 6) : 62;
        const ch = isWorldZoom ? 13 : 20;
        for (let k = 0; k < offsets.length; k++) {
          const x = bx + offsets[k][0], y = by + offsets[k][1];
          if (!atlasPlaced.some(b => Math.abs(b[0] - x) < cw && Math.abs(b[1] - y) < ch)) {
            atlasPlaced.push([x, y]);
            overlay += `<div class="s-city-label corridor" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;">${esc(mg.label)}</div>`;
            break;
          }
        }
      });
    } else if (this.view.scale < 80) {
      const tgtPlaced = [];
      cities.forEach(f => {
        const pr = ensureFeatureMeta(f);
        if (!pr || !pr.center || !pr.name || !cityStyle(pr.name) || !inBbox(pr.bbox)) return;
        const [x, y] = this.projectPt(pr.center[0], pr.center[1]);
        if (x >= -40 && x <= w + 40 && y >= -20 && y <= h + 20 && !tgtPlaced.some(b => Math.abs(b[0] - x) < 44 && Math.abs(b[1] - y) < 14)) {
          tgtPlaced.push([x, y]);
          overlay += `<div class="s-city-label" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;">${esc(pr.name)}</div>`;
        }
      });
    } else {
      const cityPlaced = [];
      cities.forEach(f => {
        const pr = ensureFeatureMeta(f);
        if (!pr || !pr.center || !pr.name || !cityStyle(pr.name) || !inBbox(pr.bbox)) return;
        const [x, y] = this.projectPt(pr.center[0], pr.center[1]);
        if (x >= -40 && x <= w + 40 && y >= -20 && y <= h + 20) {
          cityPlaced.push([x, y]);
          overlay += `<div class="s-city-label" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;">${esc(pr.name)}</div>`;
        }
      });
      cities.forEach(f => {
        const pr = ensureFeatureMeta(f);
        if (!pr || !pr.center || !pr.name || cityStyle(pr.name) || !inBbox(pr.bbox)) return;
        const [x, y] = this.projectPt(pr.center[0], pr.center[1]);
        if (x >= -40 && x <= w + 40 && y >= -20 && y <= h + 20 && !cityPlaced.some(b => Math.abs(b[0] - x) < 48 && Math.abs(b[1] - y) < 15)) {
          cityPlaced.push([x, y]);
          overlay += `<div class="s-city-label corridor" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;">${esc(pr.name)}</div>`;
        }
      });
    }
    if (showCounties && isDetail) {
      const placed = [];
      counties.forEach(f => {
        const pr = ensureFeatureMeta(f);
        if (!pr || !pr.center || !pr.name || !inBbox(pr.bbox) || !(inPastelCounty(pr) || this.view.scale >= 280)) return;
        const [x, y] = this.projectPt(pr.center[0], pr.center[1]);
        if (x >= -40 && x <= w + 40 && y >= -20 && y <= h + 20 && (this.view.scale >= 260 || !placed.some(b => Math.abs(b[0] - x) < 46 && Math.abs(b[1] - y) < 15))) {
          placed.push([x, y]); overlay += `<div class="s-county-label" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;">${esc(pr.name)}</div>`;
        }
      });
    }
    if (showRoads && this.view.scale >= 220) {
      const placed = [];
      roadNet.forEach(rn => {
        if (rn.type !== "prov" || !inBbox(rn.bbox)) return;
        let pt = rn.label_pos ? this.projectPt(rn.label_pos[0], rn.label_pos[1]) : null;
        if (!pt || pt[0] < 10 || pt[0] > w - 10 || pt[1] < 10 || pt[1] > h - 10) {
          const seg = extractVisibleHwySubpath(rn.path, (lng, lat) => this.projectPt(lng, lat), w, h);
          pt = seg ? seg.mid : pt;
        }
        if (!pt) return;
        const [x, y] = pt;
        if (x >= -30 && x <= w + 30 && y >= -20 && y <= h + 20 && !placed.some(b => Math.abs(b[0] - x) < 52 && Math.abs(b[1] - y) < 20)) {
          placed.push([x, y]); overlay += `<div class="s-prov-badge" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;font-size:8.5px;font-weight:700;padding:1px 4px;border-radius:3.5px;background:rgba(254,243,199,0.92);border:1px solid #d97706;color:#92400e;">${esc(rn.code || rn.name)}</div>`;
        }
      });
    }
    if ((showDist && isDetail) || this.selectedSegmentId) {
      const placed = [];
      (p.segmentsOver20km || []).forEach(seg => {
        if (!seg || !isValidCoord(seg.mid_coords) || !this._branchOk(seg) || ((!showDist || !isDetail) && this.selectedSegmentId !== seg.id)) return;
        if (this.activeFilter !== "CORE" && this.activeFilter !== "ALL" && this.activeFilter !== "WORLD" && this.activeFilter !== "HOTELS" && !String(seg.day || "").startsWith(this.activeFilter)) return;
        const [x, y] = this.projectPt(seg.mid_coords[0], seg.mid_coords[1]);
        if (x < -50 || x > w + 50 || y < -20 || y > h + 20 || (this.selectedSegmentId !== seg.id && placed.some(b => Math.abs(b[0] - x) < 68 && Math.abs(b[1] - y) < 20))) return;
        placed.push([x, y]);
        const txt = `${String(seg.road_name || "路段").split(" ")[0].split("/")[0]} · ${seg.distance_km}km`, pw = Math.max(64, txt.length * 7.5 + 12), isSel = this.selectedSegmentId === seg.id;
        this.hitTargets.push({ l: x - pw / 2 - 4, r: x + pw / 2 + 4, t: y - 13, b: y + 13, prio: 1, act: () => { this.selectedSegmentId = isSel ? null : seg.id; this.render(); } });
        overlay += `<div class="s-dist-pill ${isSel ? "selected" : ""}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;">${esc(txt)}</div>`;
      });
    }
    if (showCong && isDetail) (p.congestionPoints || []).forEach(cp => {
      if (!cp || !isValidCoord(cp.coords) || !this._branchOk(cp)) return;
      const [x, y] = this.projectPt(cp.coords[0], cp.coords[1]);
      if (x >= -50 && x <= w + 50 && y >= -20 && y <= h + 20) {
        this.hitTargets.push({ l: x - 44, r: x + 44, t: y - 24, b: y + 4, prio: 2, act: () => this.focusCoords(cp.coords, 280) });
        overlay += `<div class="s-cong-pin" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;">🚨 ${esc(String(cp.name || "").split(/[（(]/)[0].slice(0, 7))}</div>`;
      }
    });

    if (showSpots || showStays) {
      const rects = [], microSet = new Set((p.meta && p.meta.microSpotIds) || []), hasAnyStay = spots.some(s => isSpotHotel(s) || Boolean(s.stay_tag));
      spots.forEach(spot => {
        if (!this._isSpotVisible(spot, days)) return;
        const pureHotel = isSpotHotel(spot), hasStay = pureHotel || Boolean(spot.stay_tag), isSel = String(this.selectedSpotId) === String(spot.id);
        if ((pureHotel && !showStays) || (!pureHotel && !showSpots && !(showStays && hasStay))) return;
        const isAnchorHub = spot.category === "city" || spot.price_badge === "出发" || spot.price_badge === "返程";
        const overviewKeep = hasAnyStay ? (hasStay || isAnchorHub) : ((spot.priority || 3) <= 2 || spots.length <= 28);
        if (!isDetail && !overviewKeep && !isSel && (this.activeFilter === "CORE" || this.activeFilter === "ALL" || this.activeFilter === "WORLD")) return;
        const [x, y] = this.projectPt(+spot.coords[0], +spot.coords[1]); if (x < -80 || x > w + 80 || y < -35 || y > h + 35) return;

        const color = pureHotel ? "#4338ca" : ({ blue_route: "#0284c7", pink_route: "#db2777", green: "#16a34a", yellow: "#d97706", fuel: "#64748b" }[spot.color_tag] || "#0284c7");
        const boxCls = pureHotel ? "hotel-box" : ({ green: "green-box", yellow: "yellow-box", pink_route: "pink-box" }[spot.color_tag] || "");
        const baseName = spot.short_name || String(spot.name || "").split(/[（(]/)[0] || "未命名";
        overlay += `<div class="s-pin-dot ${hasStay ? "stay-dot" : ""} ${isSel ? "selected" : ""}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;background:${color};"></div>`;
        this.hitTargets.push({ l: x - 15, r: x + 15, t: y - 15, b: y + 15, prio: 3, spot, act: () => this.selectSpot(spot.id) });
        if (!(isSel || hasStay || !microSet.has(spot.id) || this.activeFilter === spot.day || this.view.scale >= 240)) return;

        const ew = Math.max(58, baseName.length * 12 + (spot.stay_tag && showStays ? 76 : 14)), eh = 21;
        let chosen = LABEL_SLOTS[0];
        for (const s of LABEL_SLOTS) {
          const l = s[2] ? (x + s[0] - ew) : (x + s[0]), t = y + s[1] - eh / 2, rc = { l, r: l + ew, t, b: t + eh };
          if (!rects.some(o => !(rc.r < o.l || rc.l > o.r || rc.b < o.t || rc.t > o.b))) { chosen = s; rects.push(rc); break; }
        }
        const [dx, dy, alignR] = chosen, lx = x + dx, ly = y + dy, fl = alignR ? (lx - ew) : lx, ft = ly - eh / 2;
        this.hitTargets.push({ l: fl - 3, r: fl + ew + 3, t: ft - 3, b: ft + eh + 3, prio: 4, spot, act: () => this.selectSpot(spot.id) });
        if (Math.abs(dy) >= 14 || Math.abs(dx) >= 12) leaders += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${color}" stroke-width="1.1" stroke-dasharray="2,2" opacity="0.75" />`;
        overlay += `<div class="s-pin-label ${boxCls} ${isSel ? "selected" : ""}" style="left:${lx.toFixed(1)}px;top:${ly.toFixed(1)}px;transform:${alignR ? "translate(-100%,-50%)" : "translate(0,-50%)"};">${(showStays && spot.stay_tag) ? `<span class="s-stay-badge">${esc(spot.stay_tag)}</span>` : ""}<span>${esc(baseName)}</span></div>`;
      });
    }
    this.elSvg.innerHTML = (defs ? `<defs>${defs}</defs>` : "") + svg + hwySvg + leaders;
    this.elOverlay.innerHTML = overlay;
  };

  proto._hitAt = function (px, py) {
    let best = null;
    for (let i = this.hitTargets.length - 1; i >= 0; i--) { const h = this.hitTargets[i]; if (px >= h.l && px <= h.r && py >= h.t && py <= h.b && (!best || h.prio >= best.prio)) best = h; }
    return best;
  };

  proto._bindEvents = function () {
    const on = (el, ev, fn, opts) => el && el.addEventListener(ev, fn, opts);
    Object.values(this.chk).forEach(inp => on(inp, "change", () => this.render()));
    on(document.getElementById("btnZoomIn"), "click", () => this.zoomBy(1.4));
    on(document.getElementById("btnZoomOut"), "click", () => this.zoomBy(1 / 1.4));
    on(document.getElementById("btnFitAll"), "click", () => this.fitAll());
    on(document.getElementById("btnFitCore"), "click", () => this.fitCore());
    on(document.getElementById("btnFitWorld" || ""), "click", () => this.fitWorld());
    on(document.getElementById("btnSaveCoreView"), "click", () => this.saveCoreView());
    on(this.elBtnCancelPick, "click", () => this.cancelPickLocation());
    on(this.elBtnPinDrag, "click", () => { this.pinDragEnabled = !this.pinDragEnabled; this.elBtnPinDrag.classList.toggle("active", this.pinDragEnabled); this.elBtnPinDrag.textContent = this.pinDragEnabled ? "✋ 拖拽微调:开" : "✋ 拖拽微调:关"; });

    let wasCollapsed = false;
    on(this.elBtnCollapse, "click", () => { wasCollapsed = Boolean(this.elEditorPane && this.elEditorPane.classList.contains("collapsed")); }, true);
    on(this.elBtnCollapse, "click", () => { if (!this.elEditorPane) return; if (this.elEditorPane.classList.contains("collapsed") === wasCollapsed) this.elEditorPane.classList.toggle("collapsed"); this.elBtnCollapse.textContent = this.elEditorPane.classList.contains("collapsed") ? "▶ 展开编辑" : "◀ 收起编辑"; setTimeout(() => this.render(), 220); });
    on(this.elBtnExpand, "click", () => { if (this.elEditorPane) this.elEditorPane.classList.remove("collapsed"); if (this.elBtnCollapse) this.elBtnCollapse.textContent = "◀ 收起编辑"; setTimeout(() => this.render(), 220); });
    on(this.elDayPills, "click", e => {
      const dayBtn = e.target.closest("[data-day-filter]"), brBtn = e.target.closest("[data-branch-mode]");
      if (dayBtn) this.setFilter(dayBtn.getAttribute("data-day-filter")); else if (brBtn) this.setBranchMode(brBtn.getAttribute("data-branch-mode"));
    });
    on(this.elInspector, "click", e => {
      const btn = e.target.closest("[data-ins-act]"); if (!btn || !this.selectedSpotId) return;
      const act = btn.getAttribute("data-ins-act"), spot = (this.project && this.project.spots || []).find(s => String(s.id) === String(this.selectedSpotId));
      if (act === "close") { this.selectedSpotId = null; this._closeInspector(); this.render(); }
      else if (act === "zoom" && spot) this.focusCoords(spot.coords, Math.max(520, this.view.scale * 1.65));
      else if (act === "edit" && spot) { if (this.elEditorPane) this.elEditorPane.classList.remove("collapsed"); const fn = this.options.onEditSpot || this.options.onSelectSpot; if (typeof fn === "function") fn(spot.id, spot); }
      else if (act === "delete" && spot) {
        if (typeof this.options.onDeleteSpot === "function") return this.options.onDeleteSpot(spot.id, spot);
        if (!this.project) return;
        this.project.spots = (this.project.spots || []).filter(s => String(s.id) !== String(spot.id));
        (this.project.days || []).forEach(d => { if (Array.isArray(d.spot_ids)) d.spot_ids = d.spot_ids.filter(id => String(id) !== String(spot.id)); });
        this.selectedSpotId = null; this._closeInspector(); this._syncDerivedGeo(); this.render();
        if (typeof this.options.onProjectChange === "function") this.options.onProjectChange(this.project, "delete_spot");
      }
    });

    let dragMode = null, startX = 0, startY = 0, moved = false, startLng = 0, startLat = 0, dragSpot = null;
    const revGeo = (lng, lat) => (root.GeoRoutingEngine && root.GeoRoutingEngine.reverseGeocodeOffline) ? root.GeoRoutingEngine.reverseGeocodeOffline(lng, lat) : {};
    on(this.elTouch, "mousedown", e => {
      if (e.button !== 0 || !this.elStage) return;
      const r = this.elStage.getBoundingClientRect(), hit = !this.pickState && this.pinDragEnabled ? this._hitAt(e.clientX - r.left, e.clientY - r.top) : null;
      startX = e.clientX; startY = e.clientY; moved = false;
      if (hit && hit.spot) { dragMode = "pin"; dragSpot = hit.spot; this.elStage.classList.add("dragging-pin"); } else { dragMode = "pan"; startLng = this.view.centerLng; startLat = this.view.centerLat; }
    });
    on(window, "mousemove", e => {
      if (!this.elStage) return;
      const r = this.elStage.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (px >= 0 && px <= r.width && py >= 0 && py <= r.height) {
        this._updateStatusLabels(this.unprojectPt(px, py));
        if (!dragMode && !this.pickState && this.elTouch) { const hit = this._hitAt(px, py); this.elTouch.style.cursor = hit ? (hit.spot && this.pinDragEnabled ? "grab" : "pointer") : ""; }
      }
      if (!dragMode) return;
      const dx = e.clientX - startX, dy = e.clientY - startY; if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      if (dragMode === "pan" && moved) { this.view.centerLng = startLng - dx / (this.cosLat * this.view.scale); this.view.centerLat = startLat + dy / this.view.scale; this._applyLiveTransform(); }
      else if (dragMode === "pin" && dragSpot && moved) {
        const [lng, lat] = this.unprojectPt(px, py); dragSpot.coords = [+lng.toFixed(6), +lat.toFixed(6)];
        if (!this.rafPending) { this.rafPending = true; requestAnimationFrame(() => { this.rafPending = false; this.render(); if (this.selectedSpotId === dragSpot.id) this._renderInspector(); }); }
      }
    });
    on(window, "mouseup", e => {
      if (!dragMode || !this.elStage) return;
      const mode = dragMode, spot = dragSpot; dragMode = dragSpot = null; this.elStage.classList.remove("dragging-pin");
      const r = this.elStage.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (mode === "pin" && spot) {
        if (!moved) return this.selectSpot(spot.id);
        const [lng, lat] = this.unprojectPt(px, py); spot.coords = [+lng.toFixed(6), +lat.toFixed(6)];
        const rev = revGeo(spot.coords[0], spot.coords[1]);
        if (rev.province) spot.province = rev.province; if (rev.city) spot.city = rev.city; if (rev.district) spot.district = rev.district;
        this.selectedSpotId = spot.id; this._syncDerivedGeo(); this._renderInspector(); this.render();
        if (typeof this.options.onSpotMoved === "function") this.options.onSpotMoved(spot);
        return;
      }
      if (moved) return this.render();
      if (this.pickState) {
        const [lng, lat] = this.unprojectPt(px, py), coords = [+lng.toFixed(6), +lat.toFixed(6)], rev = revGeo(coords[0], coords[1]);
        const cb = this.pickState.callback; this.cancelPickLocation();
        if (typeof cb === "function") cb({ coords, province: rev.province || "", city: rev.city || "", district: rev.district || "", label: rev.label || "" });
        return;
      }
      const hit = this._hitAt(px, py); if (hit && hit.act) hit.act();
    });
    on(this.elTouch, "wheel", e => { e.preventDefault(); const r = this.elStage.getBoundingClientRect(); this.zoomBy(e.deltaY < 0 ? 1.22 : 1 / 1.22, e.clientX - r.left, e.clientY - r.top, true); }, { passive: false });
    let tMode = null, tDist = 0, tScale = 120, tLng = 0, tLat = 0, tx0 = 0, ty0 = 0, tMoved = false;
    on(this.elTouch, "touchstart", e => {
      if (!this.elStage) return;
      if (e.touches.length >= 2) {
        e.preventDefault(); tMode = "pinch"; tMoved = true;
        const a = e.touches[0], b = e.touches[1], r = this.elStage.getBoundingClientRect();
        tDist = Math.max(12, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)); tScale = this.view.scale;
        [tLng, tLat] = this.unprojectPt((a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top);
      } else if (e.touches.length === 1) {
        tMode = "pan"; tMoved = false; tx0 = e.touches[0].clientX; ty0 = e.touches[0].clientY; tLng = this.view.centerLng; tLat = this.view.centerLat;
      }
    }, { passive: false });
    on(this.elTouch, "touchmove", e => {
      if (!tMode || !this.elStage) return;
      e.preventDefault();
      const [w, h] = this._stageSize(), r = this.elStage.getBoundingClientRect();
      if (e.touches.length >= 2 && tMode === "pinch") {
        const a = e.touches[0], b = e.touches[1], d = Math.max(12, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY));
        const mx = (a.clientX + b.clientX) / 2 - r.left, my = (a.clientY + b.clientY) / 2 - r.top;
        this.view.scale = Math.max(2.2, Math.min(36000, tScale * (d / tDist)));
        this.view.centerLng = tLng - (mx - w / 2) / (this.cosLat * this.view.scale);
        this.view.centerLat = tLat + (my - h / 2) / this.view.scale;
        this._applyLiveTransform();
      } else if (e.touches.length === 1 && tMode === "pan") {
        const dx = e.touches[0].clientX - tx0, dy = e.touches[0].clientY - ty0;
        if (Math.hypot(dx, dy) > 3) {
          tMoved = true;
          this.view.centerLng = tLng - dx / (this.cosLat * this.view.scale);
          this.view.centerLat = tLat + dy / this.view.scale;
          this._applyLiveTransform();
        }
      }
    }, { passive: false });
    on(this.elTouch, "touchend", e => {
      if (e.touches.length === 0 && tMode) { tMode = null; if (tMoved) this.render(); }
    }, { passive: false });
    on(window, "keydown", e => { if (e.key === "Escape" && this.pickState) this.cancelPickLocation(); });
    if (typeof ResizeObserver !== "undefined" && this.elStage) { this._ro = new ResizeObserver(() => this.render()); this._ro.observe(this.elStage); }
    else on(window, "resize", () => this.render());
  };

  if (root) root.StudioMapController = StudioMapController;
  if (typeof module !== "undefined" && module.exports) module.exports = StudioMapController;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
