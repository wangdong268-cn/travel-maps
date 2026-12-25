/**
 * Built-in Presets & Compact Plain-Chinese Decoder for Travel Map Studio
 * Exposes window.BUILTIN_PRESETS = { anhui2027, xiaoxinganling, weekend3d, weekendDemo, blank, createBlankProject }
 */
(function (g) {
  "use strict";

  function tryRequire(relPath) {
    if (typeof require !== "function") return null;
    try { return require(relPath); } catch (_) { return null; }
  }

  function getImporter() {
    return (g && g.TravelMapImporter) || tryRequire("../js/importer.js") || null;
  }

  function haversineKm(a, b) {
    if (!a || !b) return 0;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(b[1] - a[1]);
    const dLng = toRad(b[0] - a[0]);
    const s1 = Math.sin(dLat / 2);
    const s2 = Math.sin(dLng / 2);
    const h = s1 * s1 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * s2 * s2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function pt4(x, y) {
    return [Number(Number(x).toFixed(4)), Number(Number(y).toFixed(4))];
  }

  function computeBbox(pts, padRatio) {
    if (!pts || !pts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p) continue;
      if (p[0] < x0) x0 = p[0];
      if (p[0] > x1) x1 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[1] > y1) y1 = p[1];
    }
    if (!Number.isFinite(x0)) return null;
    const r = padRatio != null ? padRatio : 0.08;
    const px = Math.max(0.03, (x1 - x0) * r);
    const py = Math.max(0.03, (y1 - y0) * r);
    return [+(x0 - px).toFixed(4), +(y0 - py).toFixed(4), +(x1 + px).toFixed(4), +(y1 + py).toFixed(4)];
  }

  // Smooth Catmull-Rom spline subdivision for natural multi-point map curves
  function subdivideSmooth(ctrlPts, stepsPerSpan) {
    if (!Array.isArray(ctrlPts) || ctrlPts.length < 2) return [];
    const clean = [pt4(ctrlPts[0][0], ctrlPts[0][1])];
    for (let i = 1; i < ctrlPts.length; i++) {
      const p = ctrlPts[i];
      const prev = clean[clean.length - 1];
      if (Math.abs(p[0] - prev[0]) > 1e-5 || Math.abs(p[1] - prev[1]) > 1e-5) {
        clean.push(pt4(p[0], p[1]));
      }
    }
    if (clean.length < 2) return [clean[0], clean[0]];
    if (clean.length === 2) {
      const a = clean[0], b = clean[1];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const dist = Math.hypot(dx, dy);
      const bend = dist > 0.15 ? 0.05 : 0.02;
      const m1 = pt4(a[0] + dx * 0.33 - dy * bend, a[1] + dy * 0.33 + dx * bend);
      const m2 = pt4(a[0] + dx * 0.67 - dy * bend * 0.6, a[1] + dy * 0.67 + dx * bend * 0.6);
      return subdivideSmooth([a, m1, m2, b], stepsPerSpan || 3);
    }
    const steps = stepsPerSpan || 4;
    const out = [];
    for (let i = 0; i < clean.length - 1; i++) {
      const p0 = clean[Math.max(0, i - 1)];
      const p1 = clean[i];
      const p2 = clean[i + 1];
      const p3 = clean[Math.min(clean.length - 1, i + 2)];
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t, t3 = t2 * t;
        const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] - p3[0] + 2 * p3[0]) * t3);
        const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] - p3[1] + 2 * p3[1]) * t3);
        out.push(pt4(x, y));
      }
    }
    out.push(clean[clean.length - 1]);
    return out;
  }

  function weaveSpotCoordsWithHint(spotCoords, hintPoly) {
    if (!spotCoords || spotCoords.length < 2) {
      return hintPoly && hintPoly.length >= 2 ? subdivideSmooth(hintPoly, 4) : [];
    }
    const anchors = [spotCoords[0]];
    for (let i = 0; i < spotCoords.length - 1; i++) {
      const a = spotCoords[i], b = spotCoords[i + 1];
      const km = haversineKm(a, b);
      if (km > 55 && Array.isArray(hintPoly) && hintPoly.length >= 3) {
        const vx = b[0] - a[0], vy = b[1] - a[1];
        const v2 = vx * vx + vy * vy;
        if (v2 > 1e-6) {
          const mids = [];
          for (let k = 1; k < hintPoly.length - 1; k++) {
            const hp = hintPoly[k];
            const t = ((hp[0] - a[0]) * vx + (hp[1] - a[1]) * vy) / v2;
            if (t > 0.14 && t < 0.86) {
              const px = a[0] + vx * t, py = a[1] + vy * t;
              if (Math.hypot(hp[0] - px, hp[1] - py) < Math.sqrt(v2) * 0.45) {
                mids.push({ t, pt: hp });
              }
            }
          }
          mids.sort((m1, m2) => m1.t - m2.t).forEach(m => anchors.push(m.pt));
        }
      }
      anchors.push(b);
    }
    return subdivideSmooth(anchors, anchors.length > 10 ? 3 : 4);
  }

  function formatHours(h) {
    if (!h || h <= 0) return "0.5h";
    return h < 1 ? Math.max(15, Math.round(h * 60)) + "min" : h.toFixed(1) + "h";
  }

  function normalizeIfPossible(proj) {
    const imp = getImporter();
    if (imp && typeof imp.normalizeProject === "function") {
      return imp.normalizeProject(proj);
    }
    return proj;
  }

  function unpack(raw) {
    if (!raw || typeof raw !== "object") return null;
    const locs = Array.isArray(raw.locs) ? raw.locs : [];
    const dayRows = Array.isArray(raw.days) ? raw.days : [];
    const dayPathMap = new Map(Array.isArray(raw.dayPaths) ? raw.dayPaths : []);
    const dayTitleMap = {};
    dayRows.forEach(d => { if (d && d[1] && !dayTitleMap[d[1]]) dayTitleMap[d[1]] = d[2] || d[1]; });

    const spots = (raw.spots || []).map((r, idx) => {
      const id = String(r[0]);
      const day = String(r[1] || "D1");
      const rawTag = String(r[3] || "core");
      const name = String(r[4] || "");
      const shortName = String(r[5] || name);
      const pcd = String(locs[r[6]] || "").split("|");
      const coords = pt4(r[7], r[8]);
      const fl = Number(r[9] || 0);
      const isHotel = Boolean(fl & 1) || rawTag === "hotel";
      const isPaid = Boolean(fl & 2);
      const needBooking = Boolean(fl & 4);
      const isPlace = Boolean(fl & 8);
      const priority = (fl >> 4) || (isHotel ? 1 : 3);
      const category = isHotel
        ? "stay"
        : (rawTag === "city" ? "city" : (rawTag === "food" ? "food" : (rawTag === "fuel" ? "fuel" : "scenic")));
      const colorTag = isHotel
        ? "hotel"
        : (rawTag === "city" ? "core" : (rawTag === "food" ? "yellow" : rawTag));
      const stayTag = r[14] != null && r[14] !== "" ? String(r[14]) : (isHotel ? "🏨 " + day + "住宿" : "");

      return {
        id,
        seq: idx + 1,
        day,
        day_label: String(r[2] || dayTitleMap[day] || day),
        branch: "MAIN",
        category,
        is_hotel: isHotel,
        color_tag: colorTag,
        stay_tag: stayTag,
        name,
        short_name: shortName,
        province: pcd[0] || "",
        city: pcd[1] || "",
        district: pcd[2] || "",
        coords,
        visit_duration: String(r[10] || ""),
        intro: String(r[13] || ""),
        is_paid: isPaid,
        price_badge: String(r[11] || (isHotel ? "" : "免费")),
        ticket_adult: String(r[15] || ""),
        ticket_child_student: "",
        ticket_extra: "",
        need_booking: needBooking,
        booking_badge: String(r[12] || (isHotel ? "" : "免预约")),
        booking_detail: String(r[16] || ""),
        doc_note: "",
        is_place: isPlace,
        priority
      };
    });

    const spotMap = new Map(spots.map(s => [s.id, s]));

    const days = dayRows.map(r => {
      const id = String(r[0]);
      const dayCode = String(r[1] || "D1");
      const spotIds = Array.isArray(r[12]) ? r[12].map(String) : [];
      const daySpots = spotIds.map(sid => spotMap.get(sid)).filter(Boolean);
      const spotCoords = daySpots.map(s => s.coords);
      const hintPolys = dayPathMap.get(id) || [];
      let paths = [];
      if (hintPolys.length >= 2) {
        paths = hintPolys.map(poly => subdivideSmooth(poly, 5)).filter(p => p.length >= 2);
      } else if (spotCoords.length >= 2) {
        paths = [weaveSpotCoordsWithHint(spotCoords, hintPolys[0] || null)];
      } else if (hintPolys.length === 1 && hintPolys[0].length >= 2) {
        paths = [subdivideSmooth(hintPolys[0], 5)];
      }
      const allPts = [];
      paths.forEach(poly => poly.forEach(p => allPts.push(p)));
      spotCoords.forEach(p => allPts.push(p));

      const rawTitle = String(r[2] || dayCode);
      let inferredNote = r[16] != null ? String(r[16]) : "";
      if (r[16] == null && rawTitle && rawTitle.toUpperCase() !== dayCode.toUpperCase()) {
        if (rawTitle.toUpperCase().startsWith(dayCode.toUpperCase()) && !(/\d$/.test(dayCode) && /^\d/.test(rawTitle.slice(dayCode.length)))) {
          inferredNote = rawTitle.slice(dayCode.length).trim().replace(/^[·•\-—:：|\s]+/, "").replace(/^[（(]([\s\S]*)[)）]$/, "$1").trim();
        } else {
          inferredNote = rawTitle;
        }
      }
      const rawDash = r[6] ? String(r[6]).trim().replace(/\s+/g, ",") : null;
      const tMode = r[13] ? String(r[13]) : (!rawDash ? "drive" : (rawDash === "4,4" || rawDash === "5,5" || /高铁|动卧|动车|列车|铁路/.test(String(r[3] || "") + " " + String(r[10] || "")) ? "train" : "flight"));
      return {
        id,
        day: dayCode,
        date_note: inferredNote,
        day_title: rawTitle,
        name: String(r[3] || ""),
        branch: String(r[4] || "MAIN"),
        color: String(r[5] || (tMode === "flight" ? "#7c3aed" : (tMode === "train" ? "#ea580c" : "#0284c7"))),
        dash: rawDash,
        transport_mode: tMode,
        transport_no: String(r[14] || ""),
        transport_detail: String(r[15] || ""),
        total_km: String(r[7] || ""),
        normal_time: String(r[8] || ""),
        festival_time: String(r[9] || ""),
        highway_path: String(r[10] || ""),
        route_order_desc: daySpots.map(s => s.short_name).join(" → "),
        congestion_summary: String(r[11] || ""),
        spot_ids: spotIds,
        paths,
        bbox: computeBbox(allPts, 0.1)
      };
    });

    let segmentsOver20km = [];
    if (Array.isArray(raw.segs) && raw.segs.length > 0) {
      segmentsOver20km = raw.segs.map(s => {
        const fc = pt4(s[4], s[5]);
        const tc = pt4(s[6], s[7]);
        const dayHint = (days.find(d => s[1].indexOf(d.day) === 0) || {}).paths;
        const segPath = weaveSpotCoordsWithHint([fc, tc], dayHint && dayHint[0] ? dayHint[0] : null);
        const mid = segPath[Math.floor(segPath.length / 2)] || pt4((fc[0] + tc[0]) / 2, (fc[1] + tc[1]) / 2);
        return {
          id: String(s[0]),
          day: String(s[1]),
          branch: "MAIN",
          from: String(s[2]),
          to: String(s[3]),
          from_coords: fc,
          to_coords: tc,
          mid_coords: mid,
          distance_km: Number(s[8] || 25),
          road_name: String(s[9] || "高速/主干道"),
          normal_time: String(s[10] || ""),
          festival_time: String(s[11] || ""),
          congestion_risk: String(s[12] || "中"),
          bottleneck_note: String(s[13] || ""),
          path: segPath
        };
      });
    } else {
      days.forEach(d => {
        const ds = d.spot_ids.map(sid => spotMap.get(sid)).filter(Boolean);
        const hint = d.paths && d.paths[0] ? d.paths[0] : null;
        for (let i = 0; i < ds.length - 1; i++) {
          const s1 = ds[i], s2 = ds[i + 1];
          const straightKm = haversineKm(s1.coords, s2.coords);
          const roadKm = Math.round(straightKm * (d.dash ? 1.12 : 1.22));
          if (roadKm >= 20) {
            const segPath = weaveSpotCoordsWithHint([s1.coords, s2.coords], hint);
            const mid = segPath[Math.floor(segPath.length / 2)] || pt4((s1.coords[0] + s2.coords[0]) / 2, (s1.coords[1] + s2.coords[1]) / 2);
            const speed = d.dash ? 145 : (roadKm > 120 ? 82 : 62);
            const normH = roadKm / speed;
            segmentsOver20km.push({
              id: "SEG_" + (segmentsOver20km.length + 1),
              day: d.day,
              branch: d.branch || "MAIN",
              from: s1.short_name || s1.name,
              to: s2.short_name || s2.name,
              from_coords: s1.coords,
              to_coords: s2.coords,
              mid_coords: mid,
              distance_km: roadKm,
              road_name: d.highway_path || "主干道",
              normal_time: formatHours(normH),
              festival_time: formatHours(normH * 1.2),
              congestion_risk: roadKm > 180 ? "中" : "低",
              bottleneck_note: "",
              path: segPath
            });
          }
        }
      });
    }

    const ticketGuide = (raw.ticketGuide || []).map(t => ({
      id: String(t[0]),
      spot_id: String(t[1] || ""),
      urgent: Boolean(t[2]),
      day: String(t[3] || ""),
      name: String(t[4] || ""),
      price: String(t[5] || "免费"),
      adult: String(t[5] || "免费"),
      child_student: "",
      release_rule: String(t[6] || ""),
      advance_rule: String(t[6] || ""),
      example: String(t[7] || ""),
      channel: "",
      tips: ""
    }));

    const congestionPoints = (raw.congestionPoints || []).map(c => ({
      id: String(c[0]),
      day: String(c[1] || ""),
      branch: "MAIN",
      name: String(c[2] || ""),
      road: String(c[3] || ""),
      coords: pt4(c[4], c[5]),
      level: String(c[6] || "易缓行路段"),
      risk_level: String(c[6] || "易缓行路段"),
      peak_hours: String(c[7] || ""),
      predicted_delay: String(c[8] || ""),
      reason: String(c[9] || ""),
      cause: String(c[9] || ""),
      bypass_tip: String(c[10] || ""),
      bypass_advice: String(c[10] || "")
    }));

    const tips = (raw.tips || []).map(t => ({
      id: String(t[0]),
      num: String(t[1]),
      title: String(t[2]),
      content: String(t[3])
    }));

    const proj = {
      meta: Object.assign({
        subtitle: "",
        travelers: "",
        enableBranches: false,
        defaultBranch: "ROUTE_A",
        branchLabels: { a: "🔵 A线", b: "🩷 B线", both: "双线对比" },
        ticketAlarmBanner: { enabled: false, title: "⏰ 核心抢票日历闹钟", items: [] },
        passwordGate: { enabled: false, password: "", title: (raw.meta && raw.meta.brandTitle) || "", ttlHours: 8 },
        coverImage: "",
        attribution: "",
        guideLink: { enabled: false, href: "", label: "图文版" },
        cityPastel: {},
        regionBounds: {},
        microSpotIds: []
      }, raw.meta || {}),
      days,
      spots,
      ticketGuide,
      segmentsOver20km,
      congestionPoints,
      tips,
      expenses: Object.assign({
        enabled: false,
        panelTitle: "费用总览",
        label: "TOTAL · 费用合计",
        total: 0,
        currencyUnit: "元",
        note: "",
        categories: [],
        daily: [],
        footnote: ""
      }, raw.expenses || {})
    };

    if (g && g.GeoRoutingEngine && typeof g.GeoRoutingEngine.rebuildAllRoutesOfflineSync === "function") {
      if (days.some(d => !d.paths || d.paths.length === 0)) {
        g.GeoRoutingEngine.rebuildAllRoutesOfflineSync(proj, 20);
      }
    }

    return normalizeIfPossible(proj);
  }

  // Compact Plain-Chinese Data: 小兴安岭 2024 十一 (10 days, 90 spots, 10 tips, ¥14,486.17 expenses)
  const XIAOXINGANLING_RAW = {
    meta: {
      id: "preset_xiaoxinganling",
      title: "见山河 · 小兴安岭 2024 十一 · 大地图",
      brandTitle: "见山河 · 小兴安岭 2024",
      seasonTag: "十一赏秋",
      startDate: "2024-09-28",
      endDate: "2024-10-07",
      defaultFilter: "ALL",
      enableBranches: false,
      sidebarTabs: [
        { id: "tab_1", type: "daily", label: "每日行程" },
        { id: "tab_2", type: "expenses", label: "费用" },
        { id: "tab_3", type: "tips", label: "路上心法" },
        { id: "tab_4", type: "all_spots", label: "全部景点" }
      ],
      guideLink: { enabled: true, href: "map.html", label: "图文版" },
      cityPastel: {
        "北京市": { fill: "#fee2e2", stroke: "#dc2626" },
        "唐山市": { fill: "#ffedd5", stroke: "#f97316" },
        "秦皇岛市": { fill: "#fef3c7", stroke: "#d97706" },
        "葫芦岛市": { fill: "#ecfccb", stroke: "#65a30d" },
        "锦州市": { fill: "#ede9fe", stroke: "#8b5cf6" },
        "沈阳市": { fill: "#dbeafe", stroke: "#3b82f6" },
        "四平市": { fill: "#fef9c3", stroke: "#ca8a04" },
        "长春市": { fill: "#fce7f3", stroke: "#db2777" },
        "哈尔滨市": { fill: "#e0f2fe", stroke: "#0ea5e9" },
        "绥化市": { fill: "#f1f5f9", stroke: "#64748b" },
        "牡丹江市": { fill: "#dcfce7", stroke: "#22c55e" },
        "佳木斯市": { fill: "#ccfbf1", stroke: "#14b8a6" },
        "伊春市": { fill: "#d9f99d", stroke: "#84cc16" },
        "黑河市": { fill: "#e9d5ff", stroke: "#a855f7" },
        "齐齐哈尔市": { fill: "#ffedd5", stroke: "#ea580c" },
        "大庆市": { fill: "#cffafe", stroke: "#06b6d4" }
      },
      regionBounds: {
        "ALL": [115.5351, 39.1571, 131.8179, 50.8842],
        "CORE": [126.3434, 44.4653, 129.8287, 45.9524],
        "HOTELS": [124.1126, 44.2077, 130.7474, 50.5783],
        "HAERBIN": [115.6341, 39.4201, 130.4349, 46.2379],
        "FOREST": [127.2642, 44.1992, 131.154, 50.5988],
        "WEST": [123.7026, 45.3197, 127.7604, 50.5278],
        "RETURN": [115.7917, 39.5537, 127.2854, 46.0964]
      }
    },
    locs: [
      "北京市|北京市|东城区",
      "河北省|秦皇岛市|山海关区",
      "辽宁省|沈阳市|皇姑区",
      "辽宁省|锦州市|凌河区",
      "黑龙江省|哈尔滨市|南岗区",
      "黑龙江省|哈尔滨市|道里区",
      "黑龙江省|哈尔滨市|松北区",
      "黑龙江省|哈尔滨市|平房区",
      "黑龙江省|牡丹江市|海林市",
      "黑龙江省|牡丹江市|东安区",
      "黑龙江省|牡丹江市|西安区",
      "黑龙江省|牡丹江市|爱民区",
      "黑龙江省|佳木斯市|东风区",
      "黑龙江省|佳木斯市|郊区",
      "黑龙江省|佳木斯市|向阳区",
      "黑龙江省|佳木斯市|前进区",
      "黑龙江省|伊春市|伊美区",
      "黑龙江省|伊春市|金林区",
      "黑龙江省|伊春市|嘉荫县",
      "黑龙江省|黑河市|逊克县",
      "黑龙江省|黑河市|爱辉区",
      "黑龙江省|黑河市|五大连池市",
      "黑龙江省|齐齐哈尔市|富裕县",
      "黑龙江省|齐齐哈尔市|建华区",
      "黑龙江省|齐齐哈尔市|铁锋区",
      "黑龙江省|大庆市|萨尔图区"
    ],
    days: [
      ["day-d0","D0","D0 · 9.28","动卧北上，睡一觉到哈尔滨","","#8c3b2e","7 6","1240.0 km","约 10 小时 30 分","国庆错峰","京哈线 · Z203 动卧","",["D0_1","D0_4","D0_2","D0_3","D0_5"]],
      ["day-d1","D1","D1 · 9.29","老虎、731，和夜幕下的索菲亚","","#2f5d6b","","108.6 km","约 1 小时 48 分","国庆错峰","哈尔滨市区 · 打车 / 地铁","",["D1_1","D1_2","D1_3","D1_4","D1_5","D1_6","D1_7","D1_8","D1_9","D1_10","D1_11","D1_12"]],
      ["day-d2","D2","D2 · 9.30","横道河子，东北北海道的小镇","","#b45309","7 6","330.0 km","约 2 小时 36 分","国庆错峰","哈牡高铁","",["D2_1","D2_2","D2_3","D2_4","D2_5","D2_6","D2_7","D2_8","D2_9"]],
      ["day-d3","D3","D3 · 10.1","休整一天，去佳木斯接人","","#4338ca","","364.2 km","约 4 小时 18 分","国庆错峰","G11 鹤大高速","",["D3_1","D3_2","D3_3","D3_4","D3_5","D3_6","D3_7","D3_8"]],
      ["day-d4","D4","D4 · 10.2","鹿溪牧场，和嘉荫的烟花与星星","","#0f766e","","480.8 km","约 6 小时 30 分","国庆错峰","G11 鹤大 → G1111 鹤哈 → G331","",["D4_1","D4_2","D4_3","D4_4","D4_5","D4_6","D4_7","D4_8","D4_9","D4_10","D4_11"]],
      ["day-d5","D5","D5 · 10.3","G331，醉美边防路","","#a84a2f","","379.2 km","约 4 小时 42 分","国庆错峰","G331 边防路","",["D5_1","D5_2","D5_3","D5_4","D5_5","D5_6","D5_7","D5_8","D5_9","D5_10"]],
      ["day-d6","D6","D6 · 10.4","从瑷珲到五大连池","","#b91c1c","","503.3 km","约 6 小时 30 分","国庆错峰","G1211 吉黑高速 → G202","",["D6_1","D6_2","D6_3","D6_4","D6_5","D6_6","D6_7","D6_8","D6_9","D6_10","D6_11"]],
      ["day-d7","D7","D7 · 10.5","齐齐哈尔不只有烤肉","","#7c3aed","","269.9 km","约 3 小时 36 分","国庆错峰","G10 绥满高速","",["D7_1","D7_2","D7_3","D7_4","D7_5","D7_6","D7_7","D7_8","D7_9","D7_10"]],
      ["day-d8","D8","D8 · 10.6","遍地磕头机，铁人精神","","#0284c7","","196.4 km","约 2 小时 30 分","国庆错峰","G10 绥满高速 → 哈尔滨绕城","",["D8_1","D8_2","D8_3","D8_4","D8_5","D8_6","D8_7","D8_8"]],
      ["day-d9","D9","D9 · 10.7","补上731，动车返京","","#db2777","","112.4 km","约 1 小时 30 分","国庆错峰","哈尔滨市区 · 机场大巴 / 打车","",["D9_1","D9_2","D9_3","D9_4","D9_5","D9_6"]]
    ],
    dayPaths: [
      ["day-d0",[[[116.43,39.9],[118.43,39.81],[120.43,40.49],[122.64,41.56],[124.52,43.54],[126.63,45.76]]]],
      ["day-d1",[[[126.62,45.76],[126.57,45.87],[126.64,45.76],[126.67,45.62],[126.59,45.76],[126.62,45.77]]]],
      ["day-d2",[[[126.63,45.76],[127.14,45.63],[127.64,45.47],[128.13,45.28],[128.61,45.06],[129.08,44.81]],[[129.08,44.81],[129.2,44.78],[129.31,44.74],[129.43,44.69],[129.53,44.63],[129.63,44.56]]]],
      ["day-d3",[[[129.61,44.56],[130.05,44.9],[130.66,45.26],[130.83,45.72],[130.42,46.5],[130.35,46.81]]]],
      ["day-d4",[[[130.36,46.81],[129.61,47.35],[128.91,47.74],[128.86,47.8],[129.58,48.41],[130.1,48.79]]]],
      ["day-d5",[[[130.1,48.79],[129.82,49.09],[129.22,49.26],[128.56,49.54],[127.6,49.71],[127.53,50.25]]]],
      ["day-d6",[[[127.53,50.25],[127.37,49.66],[126.78,48.82],[126.11,48.68],[125.99,48.11],[124.47,47.77]]]],
      ["day-d7",[[[124.47,47.77],[124,47.37],[124.22,47.19],[124.26,47.37],[124.92,46.96],[125.11,46.59]]]],
      ["day-d8",[[[125.11,46.59],[125.12,46.59],[125.46,46.24],[126.13,45.94],[126.58,45.74],[126.65,45.61]]]],
      ["day-d9",[[[126.65,45.61],[126.45,45.65],[126.33,45.63],[126.63,45.65],[126.64,45.72],[126.57,45.7]]]]
    ],
    spots: [
      ["D0_1","D0","","city","北京站","",0,116.427,39.9027,26,"候车 1 小时","20:36 发车","","9.28 晚上 20:36 的 Z203，北京站上车。假一直请…"],
      ["D0_2","D0","","city","山海关","",1,119.753,40.009,24,"城市节点","路过","","夜里过山海关，关城和渤海都看不见，只记得铁轨的声响。出关就算进…"],
      ["D0_3","D0","","city","沈阳北站","沈阳北",2,123.431,41.805,24,"城市节点","路过","","凌晨过沈阳北，车厢里有人下车抽烟，站台灯很亮。再睡一觉，天就快…"],
      ["D0_4","D0","","fuel","Z203 动卧","",3,121.3,41.1,94,"夜车 10.5 小时","¥1,265","已购","Z203 动卧，夕发朝至。四张票 427.5+409.5+30…"],
      ["D0_5","D0","","city","哈尔滨站","",4,126.625,45.76,26,"城市节点","07:01 到达","","7:01 到哈尔滨。出站旁边就是圣伊维尔教堂，先拍照，再在路边…"],
      ["D1_1","D1","","green","圣伊维尔教堂","圣伊维尔",5,126.618,45.766,40,"拍照 20 分钟","","","出哈尔滨站旁边就是圣伊维尔教堂，红砖、绿顶，清晨几乎没人。先拍…"],
      ["D1_2","D1","","food","路边早餐","",4,126.632,45.753,74,"早餐 30 分钟","¥28","","车站附近的路边早餐，28 元。豆腐脑、油条，热气腾腾，吃完步行…"],
      ["D1_3","D1","","hotel","汉庭中央大街","",5,126.606,45.769,63,"过夜","¥217","已住","中央大街旁的汉庭，217 元。位置好，去索菲亚、中央大街、江边…","住"],
      ["D1_4","D1","","green","东北虎林园","",6,126.59,45.8565,46,"游览 2 小时","约 ¥150","现场购票","不到 9 点就到了，赶第一波。惊险车买肉喂老虎，20 元一个，…"],
      ["D1_5","D1","","food","虎园投喂肉","投喂肉",6,126.599,45.862,74,"车上购买","¥100 / 5 块","","车上买肉，20 元一个、100 块 5 大块。上午的老虎还愿意…"],
      ["D1_6","D1","","green","黑龙江省博物馆","省博物馆",4,126.64,45.758,44,"参观 1 小时","","预约","从虎园打车到省博，25.68 元。红墙老建筑，展厅不大，正好歇…"],
      ["D1_7","D1","","food","松雷老厨家锅包肉","老厨家",4,126.646,45.752,74,"午餐 1 小时","¥171","","松雷里的老厨家，锅包肉 171 元。酸甜口，孩子吃得很快；吃完…"],
      ["D1_8","D1","","green","731 罪证陈列馆","731 陈列馆",7,126.632,45.606,44,"参观 2 小时","","必须预约","下午 731，排队很长，提前预约、按时间段进。带娃必去的爱国主…"],
      ["D1_9","D1","","green","中央大街","",5,126.617,45.776,40,"逛街 1 小时","","","晚上回中央大街，面包石路被灯照得发亮。蜜冰 19+饮料 30+…"],
      ["D1_10","D1","","food","山河屯铁锅炖","山河屯",5,126.61,45.781,74,"晚餐 1.5 小时","¥177","","中央大街附近的山河屯，铁锅炖 177 元。一锅炖菜、贴饼子，东…"],
      ["D1_11","D1","","green","斯大林公园 / 松花江","斯大林公园",5,126.6,45.786,40,"江边 40 分钟","","","松花江边的斯大林公园，江风很凉。对岸太阳岛的灯一排排亮着。"],
      ["D1_12","D1","","green","圣索菲亚教堂 · 公主写真","圣索菲亚",5,126.626,45.772,46,"拍照 1.5 小时","写真 ¥240","现场约拍","索菲亚教堂夜景，没经受住公主写真，240 元两个人，拍到快关灯。"],
      ["D2_1","D2","","city","哈尔滨站","",4,126.633,45.766,30,"城市节点","07:03 发车","已购","7:03 动车去横道河子，92 元一张，三个人 276 元。山…"],
      ["D2_2","D2","","city","横道河子东站","横道河子东",8,129.08,44.81,26,"城市节点","09:00 到达","","9:00 到横道河子东站，出站就被美景吸引。寄存行李，走路去虎…"],
      ["D2_3","D2","","green","横道河子镇","横道河子",8,129.02,44.825,40,"小镇 1.5 小时","","","东北北海道的小镇，俄式木刻楞、中东铁路老建筑。国庆观光车不开，…"],
      ["D2_4","D2","","green","横道河子东北虎林园","横道河子虎园",8,129.03,44.832,46,"游览 1.5 小时","¥150","现场购票","虎园就在站对面，绕桥走过去。这里是虎园基地，更大、老虎更多；门…"],
      ["D2_5","D2","","city","牡丹江站","",9,129.635,44.558,24,"城市节点","到达","","12:40 打车回东站，动车到牡丹江。10+10+19+19，…"],
      ["D2_6","D2","","food","牡丹江饺子","",9,129.628,44.566,74,"午餐 1 小时","¥109","","车站附近的饺子馆，109 元。东北的饺子皮薄馅大，吃完去酒店放…"],
      ["D2_7","D2","","hotel","牡丹江星程","",9,129.642,44.549,63,"过夜","¥205","已住","牡丹江站附近的星程，205 元。放行李、吃饺子、洗浴都方便；第…","住"],
      ["D2_8","D2","","green","8号洗浴","",10,129.61,44.552,42,"洗浴 2 小时","¥273.6","","东北洗浴初体验，79.8×2+10+8+19×2+29×2=2…"],
      ["D2_9","D2","","food","俄式大肉串","",10,129.62,44.545,74,"晚餐 1.5 小时","¥146","","晚上俄式烧烤，146 元。大肉串、红肠、格瓦斯，牡丹江的俄式底…"],
      ["D3_1","D3","","food","星程早饭","",9,129.65,44.542,74,"早餐 40 分钟","含早","","星程的早饭，吃完写作业、吹衣服，磨蹭到中午。"],
      ["D3_2","D3","","green","看电影《志愿军》","看电影",9,129.605,44.572,42,"电影 2.5 小时","¥79","","11:35 的电影《志愿军》，79 元。前两天特种兵太累，今天…"],
      ["D3_3","D3","","food","鸭绿江朝鲜族汤饭","鸭绿江汤饭",9,129.618,44.562,74,"午餐 1 小时","¥165","","鸭绿江总店，朝鲜族汤饭 165 元。汤饭热乎，配小菜，吃完去取…"],
      ["D3_4","D3","","fuel","神州租车","",11,129.6,44.58,94,"取车 1 小时","租车 ¥2,470","已预订","神州租车取车，租车 2,470 元。检查车况、拍照，零食店补货…"],
      ["D3_5","D3","","city","佳木斯机场","",12,130.465,46.843,30,"城市节点","机票 ¥1,530","已购","17:30 出发去佳木斯接哥哥，21:00 到机场。北京—佳木…"],
      ["D3_6","D3","","fuel","佳木斯加油","",13,130.4,46.82,90,"补给 15 分钟","¥178","","接到人先在佳木斯加油，178 元，然后回酒店附近吃烧烤。"],
      ["D3_7","D3","","hotel","蓝鼎心悦","",14,130.355,46.815,63,"过夜","¥188","已住","佳木斯蓝鼎心悦，188 元。十点三个娃汇合，一顿小烧烤庆祝。","住"],
      ["D3_8","D3","","food","酒店附近烧烤","佳木斯烧烤",14,130.348,46.822,74,"晚餐 1.5 小时","¥167","","酒店附近的烧烤，167 元。炭火、肉串、啤酒，东北的夜生活开始…"],
      ["D4_1","D4","","city","佳木斯","",15,130.361,46.809,24,"城市节点","出发","","酒店早饭，买自热米饭 46 元，出发。今天开始公路之行，路两边…"],
      ["D4_2","D4","","green","伊春五花山","五花山",16,128.95,47.8,40,"车览 / 停留","","","小兴安岭的五花山，红松、白桦、枫树层层叠叠。国庆人多、堵车，到…"],
      ["D4_3","D4","","green","鹿溪牧场","",17,129.05,47.66,46,"游览 1.5 小时","¥133","现场购票","放弃金山鹿苑，三点多到鹿溪牧场，门票 38+38+57=133…"],
      ["D4_4","D4","","city","嘉荫县","嘉荫",18,130.403,48.889,24,"城市节点","到达","","18:00 到嘉荫县城。边境小城，江对面就是俄罗斯；街上不少俄…"],
      ["D4_5","D4","","green","黑龙江界江公园","界江公园",18,130.412,48.896,40,"江边 40 分钟","","","嘉荫的黑龙江界江公园，江面很宽。晚上路边买烟花，娃们很开心。"],
      ["D4_6","D4","","hotel","嘉荫永盛","",18,130.392,48.88,63,"过夜","¥176","已住","嘉荫永盛，176 元。又贵又差，国庆的边境小城一房难求。","住"],
      ["D4_7","D4","","food","牛肉水饺","",18,130.4,48.902,74,"晚餐 1 小时","¥85","","县城里的牛肉水饺，85 元；又买了三毛冷饮 28 元。吃完沿 …"],
      ["D4_8","D4","","green","嘉荫烟花","",18,130.42,48.902,42,"江边 30 分钟","¥20","","路边买的烟花，20 元。江边放完，娃们心满意足。"],
      ["D4_9","D4","","fuel","茅兰沟夜路","",18,129.72,48.63,90,"夜间行车","夜路","","22:00 去向阳乡，走茅兰沟方向的夜路。山路弯多，雾一阵一阵…"],
      ["D4_10","D4","","city","向阳乡","",18,130.1,48.8,24,"城市节点","到达","","23:30 到向阳乡，沿 G331 多走一点，住宿反而便宜，还…"],
      ["D4_11","D4","","green","向阳乡江边银河","江边银河",18,130.116,48.814,40,"观星 40 分钟","","","江边抬头，满天繁星，银河可见。冷得跺脚，但值得。"],
      ["D5_1","D5","","food","向阳乡早饭馄饨","向阳馄饨",18,130.092,48.792,74,"早餐 40 分钟","¥50","","早饭馄饨 50 元。早饭要趁早，游客多、饭店少。"],
      ["D5_2","D5","","green","向阳乡江边","向阳江边",18,130.108,48.808,40,"江边 40 分钟","","","白天再看黑龙江，才知道昨晚的江边这么美。江水平静，对岸就是俄罗…"],
      ["D5_3","D5","","green","界河滩捡玛瑙","界河滩",18,130.25,48.85,40,"捡石 1.5 小时","","","9:45 到界河边，遇到能下江边的地方就停车捡玛瑙。石头被江水…"],
      ["D5_4","D5","","fuel","G331 醉美边防路","G331 边防路",19,128.6,49.5,90,"自驾 5 小时","边防路","","G331 醉美边防路，个别路段不好，慢一点。中间休息小睡，看日…"],
      ["D5_5","D5","","green","瑷珲-腾冲人口地理分界线公园","人口分界线",20,127.48,49.975,40,"打卡 30 分钟","","","天黑到黑河，先到爱辉腾冲人口地理分界线公园。一条线，从黑河到腾…"],
      ["D5_6","D5","","city","黑河","",20,127.535,50.251,24,"城市节点","到达","","19:00 到黑河。车停酒店，步行去江边母亲广场、界碑。"],
      ["D5_7","D5","","green","黑河母亲广场","母亲广场",20,127.52,50.25,40,"江边 40 分钟","","","母亲广场的雕塑对着黑龙江，对岸就是俄罗斯布拉戈维申斯克（布市）…"],
      ["D5_8","D5","","green","中俄界碑","",20,127.512,50.256,44,"拍照 15 分钟","","带护照","江边的界碑，拍照的人排队。带护照可以报团去对岸，当时问的是 8…"],
      ["D5_9","D5","","food","列娜俄餐","",20,127.527,50.243,78,"晚餐 1.5 小时","¥280","提前预订","列娜俄餐太火，幸亏路上预订了。111+169=280 元，红菜…"],
      ["D5_10","D5","","hotel","黑河如家派柏","如家派柏",20,127.534,50.237,63,"过夜","¥283","已住","黑河如家派柏，283 元。俄罗斯商品街附近，江边、母亲广场、列…","住"],
      ["D6_1","D6","","food","黑河早市","",20,127.543,50.232,74,"早市 1 小时","¥64","","体验东北早市，哪家都排队。28+26=54 元，买了大列巴 1…"],
      ["D6_2","D6","","green","瑷珲历史陈列馆","瑷珲陈列馆",20,127.5,49.99,44,"参观 1.5 小时","","预约","出黑河去瑷珲，爱国主义教育不能少。赶上讲解，很窝火的一段历史。"],
      ["D6_3","D6","","city","五大连池","",21,126.12,48.72,24,"城市节点","到达","","下午到五大连池。火山脚下的新城，空气里有硫磺味。"],
      ["D6_4","D6","","green","五大连池火山博物馆","火山博物馆",21,126.115,48.725,46,"参观 1 小时","门票","现场购票","火山博物馆，14:00 进。熔岩、火山弹、喷发模型，孩子看得很…"],
      ["D6_5","D6","","green","二龙眼泉","",21,126.13,48.73,40,"接水 20 分钟","","","二龙泉接泉水，冰凉甘甜。当地人拎着大桶来接。"],
      ["D6_6","D6","","green","药泉山","",21,126.1,48.75,40,"登顶 40 分钟","","","药泉山可以开上去，山顶看五大连池全景。风大，火山口长满了树。"],
      ["D6_7","D6","","green","白龙湖落日","",21,126.14,48.77,40,"落日 30 分钟","","","本来去白龙桥看落日，路上太阳就下去了，就在一池二池路边看。湖面…"],
      ["D6_8","D6","","fuel","五大连池加油","",21,126.08,48.7,90,"补给 15 分钟","¥287","","五大连池加油 285 元，补气 2 元。然后上高速去齐齐哈尔富…"],
      ["D6_9","D6","","city","富裕县","富裕",22,124.474,47.774,24,"城市节点","到达","","晚上到富裕县，放行李。齐齐哈尔的烤肉，在富裕先吃一顿。"],
      ["D6_10","D6","","food","铁良子烤肉","铁良子",22,124.484,47.781,74,"晚餐 1.5 小时","¥248","","铁良子牛肉店，248 元。现切现拌，炭火一烤，香得不行；香蕉 …"],
      ["D6_11","D6","","hotel","富裕心悦","",22,124.468,47.768,63,"过夜","¥220","已住","富裕心悦，220 元。为了第二天去扎龙，住一晚。","住"],
      ["D7_1","D7","","fuel","补胎","",22,124.465,47.779,90,"临时 40 分钟","¥30","","酒店出来先补胎，30 元。昨天夜里不知道在哪扎的。"],
      ["D7_2","D7","","food","水煮鱼","",22,124.494,47.77,74,"午餐 1 小时","¥158","","中午水煮鱼 158 元，好想你买零食 138 元。东北菜量大，…"],
      ["D7_3","D7","","green","齐齐哈尔督军署旧址","督军署",23,123.93,47.36,40,"参观 1 小时","","","作为曾经的省会，齐齐哈尔还是有些历史。督军署开放，旁边的市博不…"],
      ["D7_4","D7","","green","齐齐哈尔老火车站","老火车站",24,123.92,47.345,40,"拍照 20 分钟","","","老火车站，俄式黄墙、绿顶，像中东铁路的旧时光。"],
      ["D7_5","D7","","green","扎龙丹顶鹤保护区","扎龙",24,124.25,47.22,46,"游览 2 小时","¥202.5","现场购票","扎龙看放飞，127.5+75=202.5 元。人太多，飞就几十…"],
      ["D7_6","D7","","green","飞鹤牧场","",24,124.15,47.25,42,"采购 30 分钟","¥33.89","","飞鹤牧场买奶砖、糯米糍、酸奶，33.89 元。奶味很足，路上慢…"],
      ["D7_7","D7","","city","大庆","",25,125.104,46.59,24,"城市节点","到达","","往大庆走，遍地磕头机。晚上进了一家全是本地人的熏酱馆，东北人的…"],
      ["D7_8","D7","","food","大庆熏酱馆","熏酱馆",25,125.095,46.597,74,"晚餐 1.5 小时","¥180","","熏酱馆 180 元。熏鸡、酱骨、粉肠，配一瓶啤酒，完美。"],
      ["D7_9","D7","","hotel","大庆悦来","",25,125.11,46.582,63,"过夜","¥132","已住","大庆悦来，132 元。住一晚，第二天看铁人馆和博物馆。","住"],
      ["D7_10","D7","","fuel","大庆加油","",25,125.085,46.576,90,"补给 15 分钟","¥202","","大庆加油 202 元。油表见底前加满，明天回哈尔滨。"],
      ["D8_1","D8","","food","大庆早市","",25,125.078,46.582,74,"早市 1 小时","¥98.8","","大庆早市，蛋堡 30+油条 17.6+馄饨 40+红薯 11.…"],
      ["D8_2","D8","","green","松基三井 / 铁人第一口井","第一口井",25,125.07,46.57,40,"参观 40 分钟","","","松基三井、铁人第一口井。从小课本里的铁人精神，这一刻具象化了。"],
      ["D8_3","D8","","green","铁人王进喜纪念馆","铁人纪念馆",25,125.089,46.59,44,"参观 1.5 小时","","预约","铁人王进喜纪念馆，免费。照片、钻机、旧棉袄，孩子听得很认真。"],
      ["D8_4","D8","","green","大庆石油科技馆","石油科技馆",25,125.104,46.61,44,"参观 1 小时","","预约","石油科技馆，互动装置多。从勘探到炼化，一条完整的石油线。"],
      ["D8_5","D8","","green","大庆博物馆","",25,125.12,46.62,44,"参观 1.5 小时","","预约","大庆博物馆，镇馆之宝猛犸象。骨架很大，孩子仰头看了很久。"],
      ["D8_6","D8","","food","华溪家烤肉","华溪家",25,125.09,46.604,74,"晚餐 1.5 小时","¥208","","华溪家烤肉 163+45=208 元。真的没有踩雷，特色坑烤肉…"],
      ["D8_7","D8","","fuel","哈尔滨还车","还车",7,126.668,45.604,90,"还车 40 分钟","加油 ¥101.44","","回哈尔滨还车，还车加油 101.44 元。租车 2,470 元…"],
      ["D8_8","D8","","hotel","汉庭新疆大街","",7,126.66,45.616,63,"过夜","¥209","已住","汉庭新疆大街，209 元。就在 731 附近，第二天补课方便。","住"],
      ["D9_1","D9","","city","哈尔滨太平国际机场","哈尔滨机场",5,126.25,45.623,26,"城市节点","送机","","5:30 去送露露，机场大巴 30 元。天还没亮，机场里已经很…"],
      ["D9_2","D9","","green","731 罪证陈列馆 · 补课","731 补课",7,126.638,45.612,44,"参观 2 小时","","必须预约","8:30 酒店早饭，兵分两路：一个带哥哥去 731 补课，一个…"],
      ["D9_3","D9","","food","偏脸子烧烤","偏脸子",5,126.59,45.745,74,"午餐 1.5 小时","¥175","","中午偏脸子烧烤 175 元。哈尔滨的最后一顿，吃完打车去西站。"],
      ["D9_4","D9","","city","哈尔滨西站","",4,126.569,45.704,30,"城市节点","G948","已购","哈尔滨西站，G948 返京。298×2+595.5×2=1,7…"],
      ["D9_5","D9","","fuel","G948 返京","",3,121.8,41.5,94,"动车 6 小时","¥1,787","已购","G948 动车，21:00 返京。睡一觉，假期结束。"],
      ["D9_6","D9","","city","北京 · 到家","北京",0,116.4074,39.9042,26,"城市节点","返程","","到北京，打车回家 70.7 元。10 天 9 晚，14,486…"]
    ],
    tips: [
      ["TIP_1","01","虎园赶第一波","9 点前到，老虎还愿意扑过来吃肉；下午喂肉都爱搭不理。惊险车进去看好了再排队，车上买肉，20 元一个、100 块 5 大块。"],
      ["TIP_2","02","不要自带食物喂虎","不管车上还是步行区，都有人扔火腿肠；老虎饮食有标准，别随便喂，看好孩子。"],
      ["TIP_3","03","731 按时段预约","提前预约，时间段不对闸机刷不开；孩子不用预约码，可走孩子通道。带娃必去，向前走，别回头。"],
      ["TIP_4","04","伊春堵车","国庆伊春交警全线维持秩序，仍有人逆向；不要跟，慢慢排队。溪水、汤旺河、五营、茅兰沟，下次选一个。"],
      ["TIP_5","05","住宿早订","伊春、嘉荫国庆又贵又差；能早定就早定，或者沿 G331 多走一段到向阳乡农家乐，反而能看星星。"],
      ["TIP_6","06","横道河子观光车停运","国庆观光车不开，虎园基地只能走路逛；小镇本身也好拍，俄式木刻楞值得慢慢走。"],
      ["TIP_7","07","黑河可以报团去俄罗斯","中俄双子城，报团免签，当时问的是 800 两天，管吃住交通；带护照。"],
      ["TIP_8","08","扎龙看放飞别挤","放飞就几十秒，人非常多；没必要为前排占位，溜达鹤更好看。"],
      ["TIP_9","09","早市要趁早","黑河、大庆的早市哪家都排队；大列巴、蛋堡、油条，去晚了就收摊。"],
      ["TIP_10","10","作业见缝插针","哪天有空哪天写，跳绳背着；哥哥来之前写了一点，晚上有空就写，学习和玩不冲突。"]
    ],
    expenses: {
      enabled: true,
      panelTitle: "费用总览 · 一家",
      label: "TOTAL · 2024.9.28—10.7",
      total: 14486.17,
      currencyUnit: "元",
      note: "10 天 9 晚 · 3 娃同行 · 日均约 1,448.62 元",
      categories: [
        { name: "大交通", amount: 4916, percent: 33.9, color: "#8c3b2e" },
        { name: "车辆", amount: 3742.58, percent: 25.8, color: "#0284c7" },
        { name: "吃饭", amount: 3099.49, percent: 21.4, color: "#d97706" },
        { name: "住宿", amount: 1630, percent: 11.3, color: "#4338ca" },
        { name: "门票 / 体验", amount: 1098.1, percent: 7.6, color: "#059669" }
      ],
      daily: [
        { day: "D0", date: "9.28", route: "北京 → 哈尔滨 · Z203 动卧", amount: 0 },
        { day: "D1", date: "9.29", route: "哈尔滨 · 虎园 / 731 / 索菲亚", amount: 2259.44 },
        { day: "D2", date: "9.30", route: "哈尔滨 → 横道河子 → 牡丹江", amount: 1251.6 },
        { day: "D3", date: "10.1", route: "牡丹江 → 佳木斯 · 取车 / 接机", amount: 2551.8 },
        { day: "D4", date: "10.2", route: "佳木斯 → 伊春 → 嘉荫 → 向阳乡", amount: 691 },
        { day: "D5", date: "10.3", route: "向阳乡 → G331 → 黑河", amount: 623 },
        { day: "D6", date: "10.4", route: "黑河 → 五大连池 → 富裕", amount: 829 },
        { day: "D7", date: "10.5", route: "富裕 → 齐齐哈尔 → 大庆", amount: 1076.39 },
        { day: "D8", date: "10.6", route: "大庆 → 哈尔滨 · 还车", amount: 617.24 },
        { day: "D9", date: "10.7", route: "哈尔滨 → 北京 · 租车结算 / G948", amount: 4586.7 }
      ],
      footnote: "大交通 4,916：动卧 1,265、哈尔滨—横道河子/牡丹江动车 334、北京—佳木斯机票 1,530、返程 G948 1,787。 车辆 3,742.58：租车 2,470、加油、停车、补胎等；住宿 1,630：8 晚酒店 + 1 晚动卧；门票 1,098.10 含索菲亚写真 240。 D0 动卧票按 Excel 记在 D1 大交通；D9 计入租车 2,470，故当日金额偏高。数据来源：2024929-1007十一东北小兴安岭赏秋行.xlsx。"
    }
  };

  // Starter Template: 江浙皖竹海古村3日周末自驾
  const WEEKEND3D_RAW = {
    meta: {
      id: "preset_weekend3d",
      title: "江浙皖竹海古村3日周末自驾攻略地图",
      brandTitle: "🌿 江浙皖竹海·皖南川藏线3日周末自驾",
      seasonTag: "周末/小长假",
      startDate: "2027-05-01",
      endDate: "2027-05-03",
      defaultFilter: "ALL",
      enableBranches: false,
      sidebarTabs: [
        { id: "tab_1", type: "daily", label: "📍每日行程" },
        { id: "tab_2", type: "tickets", label: "🎫抢票/预约" },
        { id: "tab_3", type: "segments", label: "📏>20km里程" },
        { id: "tab_4", type: "congestion", label: "🚨避堵预警" }
      ],
      ticketAlarmBanner: {
        enabled: true,
        title: "⏰ 行前预约与准备清单",
        items: [
          "提前3天 👉 预订安吉竹博园美宿与宁国青龙湾度假酒店（节假日房源紧俏）",
          "出发前1天 👉 关注“中国宣纸文化园”公众号预约体验名额，满油出发上山"
        ]
      }
    },
    locs: [
      "浙江省|杭州市|拱墅区",
      "浙江省|湖州市|安吉县",
      "安徽省|宣城市|泾县",
      "安徽省|宣城市|宁国市",
      "安徽省|宣城市|绩溪县"
    ],
    days: [
      ["D1_MAIN","D1","D1 (5.1 周六)","杭州出发 → 安吉云上草原 → 中国大竹海 → 🏨安吉竹博园美宿","","#0284c7","","约 95 km","约 1.5 小时","假期预计 2.0 小时","S14杭长宜高速 → 安吉出口","",["W_S1","W_S2","W_S3","W_H1"]],
      ["D2_MAIN","D2","D2 (5.2 周日)","安吉 → 中国宣纸文化园 → 皖南川藏线桃岭六道弯 → 🏨宁国青龙湾度假酒店","","#059669","","约 188 km","约 3.5 小时","盘山公路预计 4.5 小时","G50沪渝高速 → G205 → 皖南川藏线S345","",["W_H1","W_S4","W_S5","W_H2"]],
      ["D3_MAIN","D3","D3 (5.3 周一)","宁国青龙湾 → 绩溪龙川古村 → 返回杭州","","#7c3aed","","约 245 km","约 3.2 小时","返程预计 4.0 小时","S05宣桐高速 → G56杭瑞高速","",["W_H2","W_S6","W_S1"]]
    ],
    dayPaths: [
      ["D1_MAIN",[[[120.1551,30.2741],[119.88,30.48],[119.625,30.525],[119.66,30.56],[119.6805,30.638]]]],
      ["D2_MAIN",[[[119.6805,30.638],[119.12,30.88],[118.4197,30.6887],[118.5865,30.4852],[118.9832,30.6238]]]],
      ["D3_MAIN",[[[118.9832,30.6238],[118.6756,30.0785],[119.45,30.18],[120.1551,30.2741]]]]
    ],
    spots: [
      ["W_S1","D1","D1 起点/终点","core","杭州武林广场(集合起点)","杭州起点",0,120.1551,30.2741,56,"出发点","","","周末自驾出发集结点，沿杭长宜高速直奔安吉竹海。","🏠 出发/返程"],
      ["W_S2","D1","D1 (5.1)","core","安吉云上草原高山旅游度假区","云上草原",1,119.625,30.525,62,"3.5h","¥180含索道","线上购票","海拔1168米高山草甸与悬崖秋千乐园，俯瞰浙北群山。","","成人套票约180元（含往返索道）","建议上午9:30前抵达索道站避开排队。"],
      ["W_S3","D1","D1 (5.1)","green","安吉中国大竹海(卧虎藏龙取景地)","中国大竹海",1,119.66,30.56,62,"1.5h","¥58","随买随入","万顷翠竹随风起伏，登观竹楼远眺竹海波涛。"],
      ["W_H1","D1","D1 住宿","hotel","安吉竹博园开元美宿酒店","安吉竹博园美宿",1,119.6805,30.638,31,"入住1晚","¥520/晚","酒店已订妥","紧邻安吉竹博园，推窗见竹，周边百笋宴农家菜丰富。","🏨 D1已订美宿","携程已确认：竹景阳台双床房含双早","地面停车场免费停车，有充电桩。"],
      ["W_S4","D2","D2 (5.2)","core","泾县中国宣纸文化园","宣纸文化园",2,118.4197,30.6887,62,"2h","¥60","公众号购票","国家级非遗红星宣纸原产地，纯白建筑群拍照极具东方美学。","","成人票60元，含古法捞纸非遗观摩","园内免费停车，可带娃亲手体验捞宣纸。"],
      ["W_S5","D2","D2 (5.2)","core","皖南川藏线·桃岭六道弯观景台","桃岭六道弯",2,118.5865,30.4852,56,"1.5h","","","皖南川藏线最惊险精华的盘山公路段，层叠山脊风光壮丽。","","","山路弯急坡陡，切勿占道会车。"],
      ["W_H2","D2","D2 住宿","hotel","宁国青龙湾山水度假酒店(储家滩畔)","青龙湾度假酒店",3,118.9832,30.6238,31,"入住1晚","¥480/晚","酒店已订妥","位于皖南川藏线东入口储家滩湖畔，山水环抱静谧宜人。","🏨 D2已订酒店","湖景家庭房含早","清晨步行5分钟可看储家滩晨雾水墨景致。"],
      ["W_S6","D3","D3 (5.3)","core","绩溪龙川景区(胡氏宗祠木雕)","绩溪龙川",4,118.6756,30.0785,62,"2h","¥75","随买随入","千年水街徽派古村，胡氏宗祠徽派木雕被誉为木雕艺术博物馆。","","成人75元，65岁以上免票"]
    ],
    ticketGuide: [
      ["W_TG1","W_S2",0,"D1 (5.1)","安吉云上草原","¥180","提前1~3天线上购票更优惠","五一出行建议9:30前换票上索道"],
      ["W_TG2","W_S4",0,"D2 (5.2)","中国宣纸文化园","¥60","随买随入，研学体验建议提前预约","带娃体验古法捞纸（可邮寄回家）"]
    ],
    segs: [
      ["W_SEG1","D1","杭州起点","云上草原",120.1551,30.2741,119.625,30.525,78,"S14杭长宜高速","1.2h","1.7h","中","紫金港枢纽出城方向早高峰车多"],
      ["W_SEG2","D2","安吉竹博园美宿","宣纸文化园",119.6805,30.638,118.4197,30.6887,132,"G50沪渝高速 → G205","1.8h","2.3h","低","皖浙省界段大车略多，保持车距"],
      ["W_SEG3","D3","绩溪龙川","杭州起点",118.6756,30.0785,120.1551,30.2741,175,"G56杭瑞高速","2.2h","3.0h","中","临安至留下互通返程傍晚易缓行"]
    ],
    congestionPoints: [
      ["W_C1","D2","桃岭公路六道弯盘山段","皖南川藏线桃岭段",118.5865,30.4852,"山路易堵","11:00 - 15:30","缓行20~40min","双车道发卡弯连续会车，新手停车拍照易压车","建议上午10:30前或下午15:30后上山，过弯提前鸣笛"]
    ],
    expenses: {
      enabled: true,
      panelTitle: "周末3日预算参考",
      label: "TOTAL · 一家三口预估",
      total: 2480,
      currencyUnit: "元",
      note: "3天2晚 · 自驾约 528 km",
      categories: [
        { name: "住宿", amount: 1000, percent: 40.3, color: "#4338ca" },
        { name: "门票", amount: 660, percent: 26.6, color: "#059669" },
        { name: "餐饮", amount: 520, percent: 21.0, color: "#d97706" },
        { name: "油费高速", amount: 300, percent: 12.1, color: "#0284c7" }
      ],
      daily: [
        { day: "D1", date: "5.1", route: "杭州 → 安吉云上草原/大竹海", amount: 1080 },
        { day: "D2", date: "5.2", route: "安吉 → 泾县宣纸园 → 宁国青龙湾", amount: 880 },
        { day: "D3", date: "5.3", route: "宁国 → 绩溪龙川 → 返杭", amount: 520 }
      ],
      footnote: ""
    }
  };

  // Starter Template: 新马泰·跨国海岛与南洋文化7日游 (Demonstrating SEA 11-Country Map, Flight/Train/Drive Auto-Colors & Train/Flight Numbers)
  const SEA_ISLAND_RAW = {
    meta: {
      id: "preset_sea_island",
      title: "新马泰·跨国海岛与南洋文化7日游攻略地图",
      brandTitle: "🌴 新马泰·跨国海岛与南洋文化7日游",
      subtitle: "新加坡 ➔ 吉隆坡/槟城 ➔ 普吉岛 ➔ 曼谷 · 免签跨国海岛7天6晚",
      seasonTag: "免签跨国海岛",
      startDate: "2027-02-05",
      endDate: "2027-02-11",
      travelers: "2大1小 · ✈️航班 + 🚄城际列车 + 🚗海岛包车",
      defaultFilter: "ALL",
      enableBranches: false,
      sidebarTabs: [
        { id: "tab_1", type: "daily", label: "📍每日行程" },
        { id: "tab_2", type: "tickets", label: "🎫签证/预约" },
        { id: "tab_3", type: "expenses", label: "💰费用总览" },
        { id: "tab_4", type: "tips", label: "💡出境贴士" }
      ],
      ticketAlarmBanner: {
        enabled: true,
        title: "⏰ 新马泰免签入境电子卡与行前预约清单",
        items: [
          "出发前3天内 👉 在线填报新加坡 SG Arrival Card 与马来西亚 MDAC 电子入境卡（均免费）",
          "出发前7天 👉 预订普吉岛皮皮岛快艇出海与新加坡环球影城门票，锁定跨国航班值机座位"
        ]
      }
    },
    locs: [
      "新加坡|新加坡|樟宜",
      "新加坡|新加坡|滨海湾",
      "新加坡|新加坡|圣淘沙",
      "新加坡|新加坡|中区",
      "马来西亚|雪兰莪州|雪邦",
      "马来西亚|布城|布城",
      "马来西亚|吉隆坡|市中心",
      "马来西亚|吉隆坡|十五碑",
      "马来西亚|槟城州|乔治市",
      "泰国|普吉府|他朗",
      "泰国|普吉府|芭东",
      "泰国|普吉府|拉威",
      "泰国|甲米府|皮皮群岛",
      "泰国|普吉府|普吉镇",
      "泰国|曼谷|廊曼区",
      "泰国|曼谷|拍那空区",
      "泰国|曼谷|曼谷艾区",
      "泰国|曼谷|空讪区",
      "泰国|沙没巴干府|挽披县"
    ],
    days: [
      ["SEA_D1","D1","D1 (2.5 除夕)","抵达星耀樟宜 → 鱼尾狮公园 → 滨海湾花园灯光秀 → 🏨滨海湾金沙酒店","MAIN","#0284c7","","约 24 km","约 40 分钟","地铁/包车顺畅","ECP东海岸公园大道 → 滨海湾","樟宜入境丝滑，刷护照自助通关后顺游星耀樟宜雨漩涡。",["SEA_S1","SEA_S2","SEA_S3","SEA_H1"],"drive","","","2.5 除夕"],
      ["SEA_D2","D2","D2 (2.6 初一)","圣淘沙新加坡环球影城狂欢 → 牛车水南洋年夜饭 → 🏨滨海湾金沙酒店","MAIN","#0284c7","","约 19 km","约 35 分钟","入岛捷运免排队","滨海湾 → 圣淘沙跨海栈道 → 牛车水","建议10:00开门直冲变形金刚与双轨过山车。",["SEA_H1","SEA_S4","SEA_S5","SEA_H1"],"drive","","","2.6 初一"],
      ["SEA_D3","D3","D3 (2.7 初二)","新加坡樟宜 ✈️ SQ106 飞吉隆坡 → 布城粉红清真寺 → 双子塔 → 🏨吉隆坡柏威年酒店","MAIN","#7c3aed","9,6","约 365 km","飞行 1h05m","提前2h到樟宜T2自助托运","新加坡樟宜T2 ➔ 吉隆坡KLIA T1","跨国短途宽体客机，落地吉隆坡顺路打卡布城水上粉红清真寺。",["SEA_S1","SEA_S6","SEA_S7","SEA_S8","SEA_H2"],"flight","SQ106","08:30 新加坡樟宜T2 → 09:35 吉隆坡KLIA · 新航含25kg托运","2.7 初二"],
      ["SEA_D4","D4","D4 (2.8 初三)","吉隆坡独立广场 → 🚄 ETS9204 城际列车北上 → 槟城乔治市壁画街 → 🏨槟城古迹酒店","MAIN","#ea580c","5,5","约 355 km","约 4h05m","提前30分钟到KL Sentral候车","吉隆坡中央站 KL Sentral ➔ 怡保 ➔ 槟城北海站(渡轮过海)","马来铁道ETS电动列车沿途热带棕榈林风光优美，北海站下车步行5分钟换乘百年渡轮登槟城岛。",["SEA_H2","SEA_S9","SEA_S10","SEA_S11","SEA_H3"],"train","ETS9204","09:05 吉隆坡KL Sentral → 13:10 槟城北海站 · KTM商务座","2.8 初三"],
      ["SEA_D5","D5","D5 (2.9 初四)","槟城国际机场 ✈️ AK1920 直飞普吉岛 → 芭东海滩 → 神仙半岛落日 → 🏨芭东海景酒店","MAIN","#7c3aed","9,6","约 395 km","飞行 1h15m","泰国免签盖章丝滑入境","槟城PEN ➔ 普吉国际机场HKT","跨安达曼海直飞普吉岛，傍晚前往神仙半岛静候印度洋橘子海日落。",["SEA_H3","SEA_S12","SEA_S13","SEA_S14","SEA_H4"],"flight","AK1920","10:45 槟城PEN → 11:00 普吉HKT(时差-1h) · 亚航跨国直飞","2.9 初四"],
      ["SEA_D6","D6","D6 (2.10 初五)","普吉包车&快艇出海 → 大小皮皮岛玛雅湾浮潜 → 普吉镇彩色老街 → 🏨芭东海景酒店","MAIN","#0284c7","","约 115 km","船程+包车约 3h","早班双体船避开旅行团高峰","普吉查龙码头 ➔ 皮皮岛玛雅湾 ➔ 普吉老街","出海备好防水袋、涉水鞋与珊瑚友好型防晒霜。",["SEA_H4","SEA_S15","SEA_S16","SEA_H4"],"drive","","","2.10 初五"],
      ["SEA_D7","D7","D7 (2.11 初六)","普吉 ✈️ FD3002 飞曼谷 → 大皇宫玉佛寺 → 郑王庙 → ICONSIAM河畔夜市 → 素万那普返程","MAIN","#7c3aed","9,6","约 725 km","飞行 1h25m","大皇宫需穿有袖上衣及过膝长裤","普吉HKT ➔ 曼谷廊曼DMK · 曼谷素万那普BKK返程","曼谷市区乘湄南河橙旗公交船串联大皇宫、郑王庙与ICONSIAM完全不堵车。",["SEA_S12","SEA_S17","SEA_S18","SEA_S19","SEA_S20","SEA_S21"],"flight","FD3002","09:50 普吉HKT → 11:20 曼谷廊曼DMK · 泰亚航直飞","2.11 初六"]
    ],
    spots: [
      ["SEA_S1","D1","D1 (2.5)","city","新加坡樟宜国际机场与星耀樟宜","樟宜机场",0,103.9915,1.3644,56,"2h","雨漩涡免费","免预约","全球标杆花园机场（IATA: SIN），40米高室内雨漩涡瀑布必打卡。"],
      ["SEA_S2","D1","D1 (2.5)","core","鱼尾狮公园","鱼尾狮公园",1,103.8545,1.2868,56,"1h","免费","免预约","新加坡国家地标，隔湾正对金沙帆船酒店。"],
      ["SEA_S3","D1","D1 (2.5)","core","新加坡滨海湾花园(云雾林/超级树)","滨海湾花园",1,103.8636,1.2816,62,"3h","¥260","线上购票","室内云雾林瀑布与每晚19:45/20:45超级树灯光秀。","","双冷室成人约260元","建议17:00进冷室，天黑后看超级树灯光秀。"],
      ["SEA_H1","D1","D1-D2 连住","hotel","新加坡滨海湾金沙酒店","滨海湾金沙酒店",1,103.8610,1.2834,31,"连住2晚","¥2800/晚","酒店已订妥","57层高空无边泳池俯瞰狮城天际线，直连地铁海湾舫站。","🏨 D1-D2连住","豪华城景房含双早","凭房卡无限次进入57层空中花园无边泳池。"],
      ["SEA_S4","D2","D2 (2.6)","core","圣淘沙名胜世界与新加坡环球影城","圣淘沙环球影城",2,103.8238,1.2540,62,"6h","¥430","官方App预约","东南亚唯一环球影城主题乐园，含变形金刚3D对决与木乃伊过山车。","","成人单日票约430元","旺季可加购快捷通行证Express。"],
      ["SEA_S5","D2","D2 (2.6)","food","牛车水麦士威熟食中心(天天海南鸡饭)","牛车水美食",3,103.8439,1.2836,74,"2h","人均¥55","免预约","新加坡华人历史骑楼街区，品尝米其林推荐海南鸡饭与老伴豆花。"],
      ["SEA_S6","D3","D3 (2.7)","city","吉隆坡国际机场(KLIA)","吉隆坡机场",4,101.7099,2.7456,56,"通关45m","过境","MDAC入境卡","马来西亚核心航空门户（IATA: KUL）。"],
      ["SEA_S7","D3","D3 (2.7)","core","布城粉红清真寺(布特拉清真寺)","粉红清真寺",5,101.6894,2.9606,56,"1.5h","免费","免预约","玫瑰色花岗岩筑成的水上清真寺，门口免费借穿红色长袍。"],
      ["SEA_S8","D3","D3 (2.7)","core","吉隆坡国油双峰塔(双子塔KLCC)","吉隆坡双子塔",6,101.7119,3.1579,62,"2h","登塔¥150","官网提前预约","452米世界最高双塔地标，KLCC公园拍摄全景最佳。"],
      ["SEA_H2","D3","D3 住宿","hotel","吉隆坡柏威年JW万豪酒店","吉隆坡柏威年酒店",6,101.7135,3.1522,31,"入住1晚","¥820/晚","酒店已订妥","位于武吉免登核心区，步行可达阿罗街夜市与双子塔空调天桥。","🏨 D3已订酒店","行政大床房含早","楼下即柏威年广场与十号胡同美食街。"],
      ["SEA_S9","D4","D4 (2.8)","green","吉隆坡独立广场与苏丹阿都沙末大厦","独立广场",6,101.6936,3.1486,56,"1h","免费","免预约","百年摩尔式铜顶钟楼与城市历史长廊。"],
      ["SEA_S10","D4","D4 (2.8)","city","吉隆坡中央车站(KL Sentral)","吉隆坡中央站",7,101.6861,3.1342,56,"候车30m","ETS列车","电子车票扫码","马来西亚城际铁路总枢纽，乘ETS9204北上槟城。"],
      ["SEA_S11","D4","D4 (2.8)","core","槟城乔治市壁画街与姓氏桥","槟城乔治市",8,100.3382,5.4147,56,"3.5h","免费","免预约","世界遗产南洋骑楼老城，姐弟共骑壁画、姓氏桥水上人家与汕头街夜市。"],
      ["SEA_H3","D4","D4 住宿","hotel","槟城乔治市东家南洋古迹酒店","槟城古迹酒店",8,100.3358,5.4232,31,"入住1晚","¥960/晚","酒店已订妥","创立于1885年的南洋传奇海景古迹酒店，推窗即马六甲海峡。","🏨 D4已订酒店","海峡套房含双早","距乔治市壁画街步行约10分钟。"],
      ["SEA_S12","D5","D5 (2.9)","city","普吉国际机场(HKT)","普吉机场",9,98.3169,8.1132,56,"通关45m","免签入境","免预约","安达曼海度假门户机场（IATA: HKT）。"],
      ["SEA_S13","D5","D5 (2.9)","core","普吉岛芭东海滩","芭东海滩",10,98.2965,7.8965,56,"2.5h","免费","免预约","普吉岛最具活力的白沙滩与班赞海鲜市场。"],
      ["SEA_S14","D5","D5 (2.9)","core","神仙半岛(蓬贴海角观日落)","神仙半岛",11,98.3053,7.7635,56,"1.5h","免费","免预约","普吉岛最南端壮丽海角悬崖，俯瞰安达曼海落日熔金。"],
      ["SEA_H4","D5","D5-D6 连住","hotel","普吉芭东海景万豪度假酒店","芭东海景酒店",10,98.2982,7.8920,31,"连住2晚","¥760/晚","酒店已订妥","坐拥热带泻湖泳池与海滩通道，含出海码头接送。","🏨 D5-D6连住","泳池景观房含早","前台可代订机场送机与查龙码头接驳。"],
      ["SEA_S15","D6","D6 (2.10)","core","皮皮岛与玛雅湾快艇浮潜","皮皮岛玛雅湾",12,98.7784,7.7407,62,"6h","出海¥390","提前订船","翡翠色果冻海与喀斯特海上石林，天堂湾游泳浮潜。"],
      ["SEA_S16","D6","D6 (2.10)","food","普吉镇老街(塔朗路彩色骑楼与米其林泰餐)","普吉镇老街",13,98.3879,7.8845,74,"2h","人均¥90","免预约","彩色南洋葡式骑楼街区，必尝One Chun咖喱蟹与芒果糯米饭。"],
      ["SEA_S17","D7","D7 (2.11)","city","曼谷廊曼国际机场(DMK)","曼谷廊曼机场",14,100.6068,13.9126,56,"抵达","FD3002","免预约","曼谷国内及亚航核心机场（IATA: DMK）。"],
      ["SEA_S18","D7","D7 (2.11)","core","曼谷大皇宫与玉佛寺","曼谷大皇宫",15,100.4913,13.7500,62,"2.5h","500泰铢","现场/线上购票","暹罗王室建筑艺术巅峰，金碧辉煌的佛塔与壁画长廊。"],
      ["SEA_S19","D7","D7 (2.11)","core","郑王庙(黎明寺)","郑王庙",16,100.4889,13.7437,62,"1.5h","200泰铢","现场购票","湄南河畔纯白瓷片高棉式佛塔，傍晚亮灯极为出片。"],
      ["SEA_S20","D7","D7 (2.11)","food","暹罗天地ICONSIAM(室内水上市场)","ICONSIAM",17,100.5105,13.7267,74,"2h","人均¥80","免预约","一站式吃遍泰式船面、冬阴功、榴莲糯米饭与湄南河喷泉夜景。"],
      ["SEA_S21","D7","D7 (2.11)","city","曼谷素万那普国际机场(BKK)","素万那普机场",18,100.7501,13.6900,56,"返程值机","退税离境","提前3h值机","泰国最大国际机场（IATA: BKK），办理VAT退税后圆满返程。"]
    ],
    ticketGuide: [
      ["SEA_TG1","SEA_S3",0,"D1 (2.5)","新加坡滨海湾花园双冷室","¥260","提前1~3天线上购票扫码入园","傍晚19:45擎天树灯光秀免费"],
      ["SEA_TG2","SEA_S4",1,"D2 (2.6)","新加坡圣淘沙环球影城","¥430","提前7天锁票，节假日建议加购单次/无限速通","下载Universal SG官方App实时看排队时长"],
      ["SEA_TG3","SEA_S8",1,"D3 (2.7)","吉隆坡双子塔Skybridge观景台","¥150","官网提前7~14天分时段限量放票","若只拍外观，KLCC公园喷泉旁机位免费"],
      ["SEA_TG4","SEA_S15",1,"D6 (2.10)","普吉皮皮岛+玛雅湾双体快艇一日游","¥390","提前3天预订含酒店接送与浮潜装备","每年8-9月玛雅湾生态休养期仅远观不登滩"]
    ],
    tips: [
      ["SEA_TIP1","01","三国免签与电子入境卡","新加坡、马来西亚、泰国对中国普通护照均免签！新加坡需提前3天内在MyICA填SG Arrival Card，马来西亚需填MDAC电子卡，泰国直接持护照+返程机票丝滑盖章入境。"],
      ["SEA_TIP2","02","跨国交通衔接秘籍","新马泰之间廉航（亚航AK/FD）与全服务航空（新航SQ）极密集，注意廉航手提行李限7kg，20寸以上行李箱务必提前官网加购托运额（比柜台便宜一半）。"],
      ["SEA_TIP3","03","打车与支付必备App","三国打车统一装好 Grab（绑定支付宝/微信即可免现金扣款）；新加坡地铁公交直接刷Visa/Master感应卡，曼谷过河多坐湄南河公交船避开晚高峰堵车。"],
      ["SEA_TIP4","04","寺庙礼仪与海岛防晒","进入曼谷大皇宫、卧佛寺及布城粉红清真寺须穿有袖上衣及过膝长裤/长裙；海岛快艇浮潜物理防晒衣比防晒霜更管用。"]
    ],
    expenses: {
      enabled: true,
      panelTitle: "新马泰7日跨国总预算",
      label: "TOTAL · 2大1小家庭预估",
      total: 18680,
      currencyUnit: "元",
      note: "7天6晚 · 含3段跨国航班 + 1段KTM城际列车 + 6晚品质酒店",
      categories: [
        { name: "住宿酒店", amount: 7900, percent: 42.3, color: "#4338ca" },
        { name: "跨国机票列车", amount: 5280, percent: 28.3, color: "#7c3aed" },
        { name: "门票出海", amount: 3120, percent: 16.7, color: "#059669" },
        { name: "餐饮打车", amount: 2380, percent: 12.7, color: "#d97706" }
      ],
      daily: [
        { day: "D1", date: "2.5", route: "抵达新加坡 · 星耀樟宜 / 滨海湾花园", amount: 3480 },
        { day: "D2", date: "2.6", route: "圣淘沙环球影城 / 牛车水", amount: 4260 },
        { day: "D3", date: "2.7", route: "✈️ SQ106 飞吉隆坡 · 粉红清真寺 / 双子塔", amount: 2680 },
        { day: "D4", date: "2.8", route: "🚄 ETS9204 列车北上 · 槟城乔治市", amount: 1890 },
        { day: "D5", date: "2.9", route: "✈️ AK1920 直飞普吉岛 · 芭东 / 神仙半岛", amount: 2450 },
        { day: "D6", date: "2.10", route: "皮皮岛玛雅湾出海 / 普吉老街", amount: 1960 },
        { day: "D7", date: "2.11", route: "✈️ FD3002 飞曼谷 · 大皇宫 / 郑王庙 / 返程", amount: 1960 }
      ],
      footnote: "含新加坡金沙2晚、吉隆坡柏威年1晚、槟城古迹酒店1晚、普吉海景酒店2晚，以及SQ106/ETS9204/AK1920/FD3002跨国城际交通。"
    }
  };

  function createBlankProject() {
    return normalizeIfPossible({
      meta: {
        id: "blank_" + Date.now().toString(36),
        title: "",
        brandTitle: "",
        subtitle: "",
        seasonTag: "",
        startDate: "",
        endDate: "",
        travelers: "",
        defaultFilter: "ALL",
        enableBranches: false,
        defaultBranch: "ROUTE_A",
        branchLabels: { a: "🔵 A线", b: "🩷 B线", both: "双线对比" },
        sidebarTabs: [
          { id: "tab_1", type: "daily", label: "📍每日行程" },
          { id: "tab_2", type: "tickets", label: "🎫抢票/预约" },
          { id: "tab_3", type: "segments", label: "📏>20km里程" },
          { id: "tab_4", type: "congestion", label: "🚨避堵预警" }
        ],
        ticketAlarmBanner: { enabled: false, title: "⏰ 核心抢票日历闹钟", items: [] },
        passwordGate: { enabled: false, password: "", title: "", ttlHours: 8 },
        coverImage: "",
        attribution: "",
        guideLink: { enabled: false, href: "", label: "图文版" },
        cityPastel: {},
        regionBounds: {},
        microSpotIds: []
      },
      days: [],
      spots: [],
      ticketGuide: [],
      segmentsOver20km: [],
      congestionPoints: [],
      tips: [],
      expenses: {
        enabled: false,
        panelTitle: "费用总览",
        label: "TOTAL · 费用合计",
        total: 0,
        currencyUnit: "元",
        note: "",
        categories: [],
        daily: [],
        footnote: ""
      }
    });
  }

  const anhuiRaw = (g && g.__PRESET_ANHUI_RAW)
    || (typeof window !== "undefined" && window.__PRESET_ANHUI_RAW)
    || tryRequire("./presets-anhui.js");

  function createEuroAlpsPreset() {
    const proj = {
      meta: {
        id: "preset_euro_alps",
        title: "法瑞意·阿尔卑斯与水城7日跨洲自驾攻略地图",
        brandTitle: "🌍 法瑞意·阿尔卑斯雪山与水城7日跨洲游",
        subtitle: "同日✈️洲际直飞+🚄欧铁+⛴️威尼斯轮渡+🚗自驾混合线型 · 欧元/瑞郎多币种账单",
        seasonTag: "欧洲跨国自驾&铁道",
        startDate: "2027-06-05",
        endDate: "2027-06-11",
        travelers: "2大1小 · 欧铁+租车自驾",
        defaultFilter: "CORE",
        enableBranches: false,
        sidebarTabs: [
          { id: "tab_1", type: "daily", label: "📍每日行程" },
          { id: "tab_2", type: "expenses", label: "💱多币种账单" },
          { id: "tab_3", type: "tickets", label: "🎫预约抢票" },
          { id: "tab_4", type: "all_spots", label: "📍全部地点" }
        ],
        ticketAlarmBanner: {
          enabled: true,
          title: "⏰ 欧洲核心场馆行前预约提醒",
          items: [
            "提前30天 👉 卢浮宫官网分时预约（周二闭馆）& 埃菲尔铁塔电梯登顶票",
            "提前45天 👉 罗马斗兽场地下层实名抢票 & 梵蒂冈博物馆免排队通道"
          ]
        }
      },
      spots: [
        { id: "EU_D1_1", day: "D1", category: "city", color_tag: "core", name: "北京首都国际机场(PEK)", short_name: "北京首都机场", province: "北京市", city: "北京市", district: "顺义区", coords: [116.5975, 40.0799], visit_duration: "出发", price_badge: "出发", booking_badge: "提前3h值机", intro: "搭乘国航 CA933 洲际宽体客机直飞巴黎戴高乐机场。" },
        { id: "EU_D1_2", day: "D1", category: "hub", color_tag: "core", name: "巴黎夏尔·戴高乐国际机场(CDG)", short_name: "戴高乐机场", province: "法国", city: "法国", district: "鲁瓦西", coords: [2.5479, 49.0097], visit_duration: "落地提车", price_badge: "CDG", booking_badge: "提车点", intro: "落地巴黎戴高乐机场，专车接机或提车前往巴黎市区。" },
        { id: "EU_D1_3", day: "D1", category: "scenic", color_tag: "green", name: "巴黎埃菲尔铁塔", short_name: "埃菲尔铁塔", province: "法国", city: "法国", district: "巴黎第七区", coords: [2.2945, 48.8584], visit_duration: "2h", is_paid: true, price_badge: "€29.4", need_booking: true, booking_badge: "官网预约", intro: "塞纳河畔战神广场330米镂空铁塔，傍晚整点闪烁钻石灯光。" },
        { id: "EU_D1_4", day: "D1", category: "stay", is_hotel: true, color_tag: "hotel", stay_tag: "🏨 D1-D2连住", name: "巴黎歌剧院精品酒店", short_name: "巴黎歌剧院酒店", province: "法国", city: "法国", district: "巴黎第九区", coords: [2.3319, 48.8719], visit_duration: "连住2晚", is_paid: true, price_badge: "€260/晚", booking_badge: "酒店已订妥", intro: "紧邻加尼叶歌剧院与老佛爷百货，步行可达卢浮宫。" },
        { id: "EU_D2_1", day: "D2", category: "museum", color_tag: "green", name: "卢浮宫博物馆", short_name: "卢浮宫", province: "法国", city: "法国", district: "巴黎第一区", coords: [2.3376, 48.8606], visit_duration: "3.5h", is_paid: true, price_badge: "€22", need_booking: true, booking_badge: "必须分时预约", intro: "世界四大博物馆之首，镇馆三宝蒙娜丽莎、断臂维纳斯与胜利女神。" },
        { id: "EU_D2_2", day: "D2", category: "scenic", color_tag: "green", name: "巴黎凯旋门 · 香榭丽舍大街", short_name: "巴黎凯旋门", province: "法国", city: "法国", district: "巴黎第八区", coords: [2.2950, 48.8738], visit_duration: "2h", is_paid: true, price_badge: "€16", booking_badge: "线上购票", intro: "星形广场12条大道放射中心，登顶俯瞰香街与铁塔轴线。" },
        { id: "EU_D3_1", day: "D3", category: "hub", color_tag: "core", name: "巴黎里昂火车站", short_name: "巴黎里昂站", province: "法国", city: "法国", district: "巴黎第十二区", coords: [2.3735, 48.8448], visit_duration: "高铁出发", price_badge: "TGV9211", booking_badge: "电子票", intro: "搭乘 TGV Lyria 双层跨国高铁4小时直抵瑞士苏黎世。" },
        { id: "EU_D3_2", day: "D3", category: "hub", color_tag: "core", name: "苏黎世中央车站(租车提车)", short_name: "苏黎世站", province: "瑞士", city: "瑞士", district: "苏黎世", coords: [8.5402, 47.3782], visit_duration: "提车自驾", price_badge: "提车点", booking_badge: "已订SUV", intro: "出站即班霍夫大街，在此提取自驾车开启瑞士阿尔卑斯与意大利自驾之旅。" },
        { id: "EU_D3_3", day: "D3", category: "ancient", color_tag: "green", name: "卢塞恩卡佩尔廊桥 · 琉森湖", short_name: "卢塞恩廊桥", province: "瑞士", city: "瑞士", district: "卢塞恩", coords: [8.3075, 47.0516], visit_duration: "2h", price_badge: "免费", booking_badge: "免预约", intro: "14世纪欧洲最古老木制鲜花廊桥与天鹅湖畔。" },
        { id: "EU_D3_4", day: "D3", category: "stay", is_hotel: true, color_tag: "hotel", stay_tag: "🏨 D3-D4连住", name: "因特拉肯雪山景观酒店", short_name: "因特拉肯酒店", province: "瑞士", city: "瑞士", district: "因特拉肯", coords: [7.8590, 46.6863], visit_duration: "连住2晚", is_paid: true, price_badge: "CHF 280/晚", booking_badge: "酒店已订妥", intro: "位于图恩湖与布里恩茨湖之间，推窗直视艾格峰与少女峰。" },
        { id: "EU_D4_1", day: "D4", category: "scenic", color_tag: "green", name: "少女峰欧洲屋脊(Jungfraujoch)", short_name: "少女峰", province: "瑞士", city: "瑞士", district: "伯尔尼高地", coords: [7.9854, 46.5475], visit_duration: "5h", is_paid: true, price_badge: "CHF 210", need_booking: true, booking_badge: "登山火车票", intro: "乘艾格快线缆车与百年齿轮火车登上海拔3454米阿莱奇冰川观景台。" },
        { id: "EU_D5_1", day: "D5", category: "scenic", color_tag: "green", name: "米兰大教堂(Duomo)", short_name: "米兰大教堂", province: "意大利", city: "意大利", district: "伦巴第", coords: [9.1919, 45.4641], visit_duration: "2h", is_paid: true, price_badge: "€20", booking_badge: "提前购票", intro: "翻越阿尔卑斯山进入意大利伦巴第，打卡纯白大理石哥特尖塔群。" },
        { id: "EU_D5_2", day: "D5", category: "hub", color_tag: "core", name: "威尼斯主岛罗马广场码头", short_name: "威尼斯码头", province: "意大利", city: "意大利", district: "威尼托", coords: [12.3184, 45.4381], visit_duration: "停车换船", price_badge: "€9.5", booking_badge: "现场买船票", intro: "自驾车停放主岛入口车库，换乘威尼斯大运河1号线水上巴士轮渡入城。" },
        { id: "EU_D5_3", day: "D5", category: "ancient", color_tag: "green", name: "威尼斯圣马可广场 · 叹息桥", short_name: "圣马可广场", province: "意大利", city: "意大利", district: "威尼托", coords: [12.3388, 45.4342], visit_duration: "3h", price_badge: "免费", booking_badge: "免预约", intro: "亚得里亚海百岛水城中心，乘贡多拉穿梭水巷。" },
        { id: "EU_D6_1", day: "D6", category: "ancient", color_tag: "green", name: "佛罗伦萨圣母百花大教堂", short_name: "百花大教堂", province: "意大利", city: "意大利", district: "托斯卡纳", coords: [11.2560, 43.7731], visit_duration: "3h", is_paid: true, price_badge: "€30", need_booking: true, booking_badge: "穹顶需预约", intro: "穿越亚平宁山脉抵达文艺复兴摇篮翡冷翠，顺游老桥与米开朗基罗广场。" },
        { id: "EU_D6_2", day: "D6", category: "stay", is_hotel: true, color_tag: "hotel", stay_tag: "🏨 D6已订酒店", name: "佛罗伦萨阿诺河古迹酒店", short_name: "佛罗伦萨酒店", province: "意大利", city: "意大利", district: "托斯卡纳", coords: [11.2531, 43.7687], visit_duration: "1晚", is_paid: true, price_badge: "€230/晚", booking_badge: "酒店已订妥", intro: "毗邻阿诺河老桥，托斯卡纳T骨牛排名店步行可达。" },
        { id: "EU_D7_1", day: "D7", category: "ancient", color_tag: "green", name: "罗马斗兽场 · 君士坦丁凯旋门", short_name: "罗马斗兽场", province: "意大利", city: "意大利", district: "拉齐奥", coords: [12.4922, 41.8902], visit_duration: "2.5h", is_paid: true, price_badge: "€18", need_booking: true, booking_badge: "实名抢票", intro: "古罗马帝国永恒之城象征。" },
        { id: "EU_D7_2", day: "D7", category: "museum", color_tag: "green", name: "梵蒂冈圣彼得大教堂", short_name: "梵蒂冈大教堂", province: "意大利", city: "意大利", district: "梵蒂冈", coords: [12.4539, 41.9022], visit_duration: "2.5h", price_badge: "€20", need_booking: true, booking_badge: "提前预约", intro: "文艺复兴建筑与米开朗基罗艺术巅峰。" },
        { id: "EU_D7_3", day: "D7", category: "hub", color_tag: "core", name: "罗马菲乌米奇诺国际机场(FCO)", short_name: "罗马机场", province: "意大利", city: "意大利", district: "菲乌米奇诺", coords: [12.2508, 41.8003], visit_duration: "机场还车", price_badge: "CA940返京", booking_badge: "办退税", intro: "机场异地还车、办理欧盟购物退税后搭乘 CA940 直飞返回北京。" }
      ],
      days: [
        {
          id: "EU_D1_MAIN", day: "D1", date_note: "6.5 周六", day_title: "D1 (6.5 周六)",
          name: "北京首都 ✈️ CA933 直飞巴黎 → 🚗 埃菲尔铁塔 → 🏨巴黎歌剧院酒店",
          branch: "MAIN", color: "#0284c7", transport_mode: "drive",
          spot_ids: ["EU_D1_1", "EU_D1_2", "EU_D1_3", "EU_D1_4"],
          leg_modes: [
            { from_id: "EU_D1_1", to_id: "EU_D1_2", mode: "flight", transport_no: "CA933" },
            { from_id: "EU_D1_2", to_id: "EU_D1_3", mode: "drive", transport_no: "" },
            { from_id: "EU_D1_3", to_id: "EU_D1_4", mode: "drive", transport_no: "" }
          ]
        },
        {
          id: "EU_D2_MAIN", day: "D2", date_note: "6.6 周日", day_title: "D2 (6.6 周日)",
          name: "巴黎经典巡礼：卢浮宫博物馆 → 香榭丽舍与凯旋门 → 🏨巴黎歌剧院酒店",
          branch: "MAIN", color: "#2563eb", transport_mode: "drive",
          spot_ids: ["EU_D1_4", "EU_D2_1", "EU_D2_2", "EU_D1_4"]
        },
        {
          id: "EU_D3_MAIN", day: "D3", date_note: "6.7 周一", day_title: "D3 (6.7 周一)",
          name: "巴黎里昂站 🚄 TGV9211 赴苏黎世 → 🚗 提车自驾卢塞恩廊桥 → 🏨因特拉肯",
          branch: "MAIN", color: "#059669", transport_mode: "drive",
          spot_ids: ["EU_D1_4", "EU_D3_1", "EU_D3_2", "EU_D3_3", "EU_D3_4"],
          leg_modes: [
            { from_id: "EU_D1_4", to_id: "EU_D3_1", mode: "drive", transport_no: "" },
            { from_id: "EU_D3_1", to_id: "EU_D3_2", mode: "train", transport_no: "TGV9211" },
            { from_id: "EU_D3_2", to_id: "EU_D3_3", mode: "drive", transport_no: "" },
            { from_id: "EU_D3_3", to_id: "EU_D3_4", mode: "drive", transport_no: "" }
          ]
        },
        {
          id: "EU_D4_MAIN", day: "D4", date_note: "6.8 周二", day_title: "D4 (6.8 周二)",
          name: "阿尔卑斯巅峰：因特拉肯 → 🚄 齿轮火车登顶少女峰 → 🏨因特拉肯",
          branch: "MAIN", color: "#0d9488", transport_mode: "train", transport_no: "少女峰齿轮专列",
          spot_ids: ["EU_D3_4", "EU_D4_1", "EU_D3_4"]
        },
        {
          id: "EU_D5_MAIN", day: "D5", date_note: "6.9 周三", day_title: "D5 (6.9 周三)",
          name: "跨阿尔卑斯自驾米兰大教堂 → 威尼斯码头 ⛴️ 水上轮渡游圣马可广场",
          branch: "MAIN", color: "#4f46e5", transport_mode: "drive",
          spot_ids: ["EU_D3_4", "EU_D5_1", "EU_D5_2", "EU_D5_3"],
          leg_modes: [
            { from_id: "EU_D3_4", to_id: "EU_D5_1", mode: "drive", transport_no: "" },
            { from_id: "EU_D5_1", to_id: "EU_D5_2", mode: "drive", transport_no: "" },
            { from_id: "EU_D5_2", to_id: "EU_D5_3", mode: "ferry", transport_no: "水上巴士1号线" }
          ]
        },
        {
          id: "EU_D6_MAIN", day: "D6", date_note: "6.10 周四", day_title: "D6 (6.10 周四)",
          name: "水城威尼斯 → 托斯卡纳阳光公路 → 佛罗伦萨百花大教堂 → 🏨阿诺河酒店",
          branch: "MAIN", color: "#d97706", transport_mode: "drive",
          spot_ids: ["EU_D5_3", "EU_D5_2", "EU_D6_1", "EU_D6_2"],
          leg_modes: [
            { from_id: "EU_D5_3", to_id: "EU_D5_2", mode: "ferry", transport_no: "水上巴士" },
            { from_id: "EU_D5_2", to_id: "EU_D6_1", mode: "drive", transport_no: "" },
            { from_id: "EU_D6_1", to_id: "EU_D6_2", mode: "drive", transport_no: "" }
          ]
        },
        {
          id: "EU_D7_MAIN", day: "D7", date_note: "6.11 周五", day_title: "D7 (6.11 周五)",
          name: "佛罗伦萨 → 罗马斗兽场 & 梵蒂冈 → 罗马机场 ✈️ CA940 飞返北京",
          branch: "MAIN", color: "#db2777", transport_mode: "drive",
          spot_ids: ["EU_D6_2", "EU_D7_1", "EU_D7_2", "EU_D7_3", "EU_D1_1"],
          leg_modes: [
            { from_id: "EU_D6_2", to_id: "EU_D7_1", mode: "drive", transport_no: "" },
            { from_id: "EU_D7_1", to_id: "EU_D7_2", mode: "drive", transport_no: "" },
            { from_id: "EU_D7_2", to_id: "EU_D7_3", mode: "drive", transport_no: "" },
            { from_id: "EU_D7_3", to_id: "EU_D1_1", mode: "flight", transport_no: "CA940" }
          ]
        }
      ],
      ticketGuide: [
        { id: "EU_TG1", spot_id: "EU_D2_1", urgent: true, day: "D2", name: "卢浮宫博物馆", price: "€22", adult: "€22 (18岁以下免费)", release_rule: "提前30天官网开放分时预约", channel: "ticket.louvre.fr" },
        { id: "EU_TG2", spot_id: "EU_D7_1", urgent: true, day: "D7", name: "罗马斗兽场", price: "€18", adult: "€18 含古罗马广场帕拉蒂尼山", release_rule: "提前30天按场次实名放票", channel: "ticketing.colosseo.it" }
      ],
      segmentsOver20km: [],
      congestionPoints: [],
      tips: [
        { id: "EU_T1", num: "01", title: "意大利 ZTL 历史禁行区防罚单", content: "佛罗伦萨、罗马、比萨等老城核心设有 ZTL 摄像头限行区，自驾务必导航至外围公共车库或提前让酒店报备车牌。" },
        { id: "EU_T2", num: "02", title: "瑞士高速年票贴纸 (Vignette)", content: "从苏黎世提车通常已含瑞士高速电子年票（CHF 40），跨境进入意大利走 A9 高速时注意切换人工/刷卡收费通道。" }
      ],
      expenses: {
        enabled: true,
        panelTitle: "法瑞意跨国多币种预算总览",
        label: "TOTAL · 折合人民币总计",
        baseCurrency: "CNY",
        fxRates: { EUR: 7.85, CHF: 8.15 },
        total: 39186,
        currencyUnit: "元",
        note: "7天6晚 · 含人民币机票 + 欧元(EUR) + 瑞士法郎(CHF)自动折算",
        categories: [
          { name: "洲际往返机票", currency: "CNY", origAmount: 16800, amount: 16800, color: "#7c3aed" },
          { name: "法意酒店与租车", currency: "EUR", origAmount: 1420, amount: 11147, color: "#4338ca" },
          { name: "瑞士住宿与少女峰", currency: "CHF", origAmount: 980, amount: 7987, color: "#059669" },
          { name: "欧铁与当地餐饮门票", currency: "EUR", origAmount: 414.27, amount: 3252, color: "#d97706" }
        ],
        daily: [
          { day: "D1", date: "6.5", route: "北京 ✈️ 巴黎 · 铁塔与酒店", currency: "CNY", origAmount: 16800, amount: 16800 },
          { day: "D2", date: "6.6", route: "巴黎卢浮宫 · 凯旋门 · 法餐", currency: "EUR", origAmount: 460, amount: 3611 },
          { day: "D3", date: "6.7", route: "TGV欧铁赴瑞士 · 卢塞恩自驾", currency: "CHF", origAmount: 490, amount: 3993.5 },
          { day: "D4", date: "6.8", route: "少女峰齿轮火车与雪山住宿", currency: "CHF", origAmount: 490, amount: 3993.5 },
          { day: "D5", date: "6.9", route: "米兰大教堂 · 威尼斯水上巴士", currency: "EUR", origAmount: 480, amount: 3768 },
          { day: "D6", date: "6.10", route: "佛罗伦萨百花大教堂与酒店", currency: "EUR", origAmount: 510, amount: 4003.5 },
          { day: "D7", date: "6.11", route: "罗马斗兽场 · 梵蒂冈 · 租车结算", currency: "EUR", origAmount: 384.27, amount: 3016.5 }
        ],
        footnote: "支持在【预算导出】页随时调整 EUR / CHF 实时汇率，全表自动联动重算人民币总价。"
      }
    };
    const norm = normalizeIfPossible(proj);
    if (g && g.GeoRoutingEngine && typeof g.GeoRoutingEngine.rebuildAllRoutesOfflineSync === "function") {
      g.GeoRoutingEngine.rebuildAllRoutesOfflineSync(norm, 20);
    }
    return norm;
  }

  const anhui2027 = anhuiRaw ? unpack(anhuiRaw) : null;
  const xiaoxinganling = unpack(XIAOXINGANLING_RAW);
  const weekend3d = unpack(WEEKEND3D_RAW);
  const sea_island = unpack(SEA_ISLAND_RAW);
  const euro_alps = createEuroAlpsPreset();
  const blank = createBlankProject();

  const data = {
    anhui2027,
    xiaoxinganling,
    weekend3d,
    weekendDemo: weekend3d,
    sea_island,
    euro_alps,
    blank,
    createBlankProject,
    unpack
  };

  g.__registerPresetRaw = function (key, rawObj) {
    if (key && rawObj) {
      data[key] = unpack(rawObj);
    }
  };

  // Auto-load presets-anhui.js in browser if index.html only included presets.js
  if (!data.anhui2027 && typeof document !== "undefined" && document.createElement) {
    const existing = document.querySelector('script[src*="presets-anhui"]');
    if (!existing) {
      const cur = document.currentScript;
      const src = cur && cur.src ? cur.src.replace(/presets\.js(\?.*)?$/, "presets-anhui.js$1") : "data/presets-anhui.js";
      const s = document.createElement("script");
      s.src = src;
      (document.head || document.documentElement).appendChild(s);
    }
  }

  g.BUILTIN_PRESETS = data;
  if (typeof module !== "undefined" && module.exports) module.exports = data;
})(typeof window !== "undefined" ? window : globalThis);
