/**
 * TravelMapExporter
 * Compiles a TravelProject + map slice into a zero-dependency standalone HTML file.
 */
(function (root) {
  "use strict";

  const PASTEL_PALETTE = [
    { fill: "#dbeafe", stroke: "#3b82f6" }, { fill: "#dcfce7", stroke: "#22c55e" },
    { fill: "#e0f2fe", stroke: "#0ea5e9" }, { fill: "#fef3c7", stroke: "#f59e0b" },
    { fill: "#f3e8ff", stroke: "#a855f7" }, { fill: "#ffedd5", stroke: "#f97316" },
    { fill: "#ffe4e6", stroke: "#f43f5e" }, { fill: "#e0e7ff", stroke: "#6366f1" },
    { fill: "#fef9c3", stroke: "#eab308" }, { fill: "#fce7f3", stroke: "#ec4899" },
    { fill: "#d1fae5", stroke: "#10b981" }, { fill: "#ede9fe", stroke: "#8b5cf6" }
  ];

  const FX_DEFAULTS = {
    CNY: { code: "CNY", name: "人民币", sym: "¥", rate: 1 },
    USD: { code: "USD", name: "美元", sym: "$", rate: 7.20 },
    EUR: { code: "EUR", name: "欧元", sym: "€", rate: 7.85 },
    JPY: { code: "JPY", name: "日元", sym: "JP¥", rate: 0.048 },
    HKD: { code: "HKD", name: "港币", sym: "HK$", rate: 0.92 },
    MOP: { code: "MOP", name: "澳门元", sym: "MOP", rate: 0.90 },
    THB: { code: "THB", name: "泰铢", sym: "฿", rate: 0.21 },
    MYR: { code: "MYR", name: "马币", sym: "RM", rate: 1.62 },
    SGD: { code: "SGD", name: "新币", sym: "S$", rate: 5.38 },
    KRW: { code: "KRW", name: "韩元", sym: "₩", rate: 0.0052 },
    GBP: { code: "GBP", name: "英镑", sym: "£", rate: 9.15 },
    CHF: { code: "CHF", name: "瑞郎", sym: "CHF", rate: 8.15 },
    AUD: { code: "AUD", name: "澳元", sym: "A$", rate: 4.72 },
    NZD: { code: "NZD", name: "纽币", sym: "NZ$", rate: 4.35 },
    CAD: { code: "CAD", name: "加元", sym: "C$", rate: 5.25 },
    AED: { code: "AED", name: "迪拉姆", sym: "AED", rate: 1.96 },
    VND: { code: "VND", name: "越南盾", sym: "₫", rate: 0.00029 },
    IDR: { code: "IDR", name: "印尼盾", sym: "Rp", rate: 0.00046 }
  };

  function escapeHtml(str) {
    if (str == null) return "";
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function nl2brHtml(str) {
    return escapeHtml(str).replace(/\r?\n/g, "<br/>");
  }

  function safeJsonForScript(data) {
    return JSON.stringify(data === undefined ? null : data)
      .replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
      .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  }

  function safeCssUrl(url) {
    const raw = String(url || "").trim();
    if (!raw || /^(?:javascript|vbscript):/i.test(raw)) return "";
    return `url("${raw.replace(/[\r\n\f]/g, "").replace(/(["'()\\])/g, "\\$1").replace(/</g, "%3C").replace(/>/g, "%3E")}")`;
  }

  function formatAmount(num) {
    const n = Number(num) || 0;
    return n.toLocaleString("en-US", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
  }

  function computeCoordsBounds(pts, padRatio) {
    const valid = (pts || []).filter(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])));
    if (!valid.length) return [115.5, 30.0, 119.5, 34.5];
    let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
    valid.forEach(p => {
      const lng = Number(p[0]), lat = Number(p[1]);
      if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    });
    const r = padRatio != null ? padRatio : 0.08;
    const pLng = Math.max(0.04, (maxLng - minLng) * r), pLat = Math.max(0.04, (maxLat - minLat) * r);
    return [
      +Math.max(-180, minLng - pLng).toFixed(4),
      +Math.max(-85, minLat - pLat).toFixed(4),
      +Math.min(180, maxLng + pLng).toFixed(4),
      +Math.min(85, maxLat + pLat).toFixed(4)
    ];
  }

  function fallbackNormalizeDay(d, idx) {
    const code = String((d && d.day) || ("D" + (idx + 1))).trim();
    const rawTitle = String((d && (d.day_title || d.title)) || "").trim();
    const startsCode = Boolean(rawTitle && rawTitle.toUpperCase().startsWith(code.toUpperCase()) && !(/\d$/.test(code) && /^\d/.test(rawTitle.slice(code.length))));
    const dateNote = typeof (d && d.date_note) === "string"
      ? d.date_note.trim()
      : (!rawTitle || rawTitle.toUpperCase() === code.toUpperCase()
          ? ""
          : (startsCode ? rawTitle.slice(code.length).trim().replace(/^[·•\-—:：|\s]+/, "").replace(/^[（(]([\s\S]*)[)）]$/, "$1").trim() : rawTitle));
    const composed = !dateNote ? code : (/^[（(].*[)）]$/.test(dateNote) ? `${code} ${dateNote}` : `${code} (${dateNote})`);
    const day_title = (startsCode && d.date_note === undefined) ? rawTitle : (startsCode && rawTitle.includes(dateNote) ? rawTitle : composed);
    const rawDash = Array.isArray(d && d.dash) ? d.dash.join(",") : (typeof (d && d.dash) === "string" && d.dash.trim() ? d.dash.trim().replace(/\s+/g, ",") : null);
    let mode = String((d && d.transport_mode) || "").trim().toLowerCase();
    if (mode === "boat" || mode === "ship") mode = "ferry";
    if (mode !== "drive" && mode !== "train" && mode !== "flight" && mode !== "ferry") {
      if (!rawDash) mode = "drive";
      else {
        const scan = [d && d.name, d && d.highway_path, d && d.transport_no].filter(Boolean).join(" ");
        mode = /⛴️|轮渡|渡轮|游船|航道|\bferry\b/i.test(scan) || rawDash === "3,5"
          ? "ferry"
          : (/飞机|航班|航线|飞抵|直飞|机场|\b(?:CA|MU|CZ|HU|ZH|MF|3U|SC|FM|9C|HO|GS|JD|UO|AK|SQ|TR|CX|FD|SL|VN|TG|MH|OD|5J|PR|QZ|D7|XJ|VJ|NH|JL|KE|OZ|AF|LH|BA|KL|LX|OS|AY|SK|IB|AZ|TK|SU|EK|QR|EY|SV|MS|ET|UA|AA|DL|AS|HA|AC|AM|LA|QF|JQ|NZ|FJ)\d{2,4}\b/i.test(scan)
            ? "flight"
            : (/动卧|高铁|动车|火车|列车|城际|铁路|新干线|Shinkansen|Nozomi|Hikari|Kodama|KTX|Eurostar|欧洲之星|TGV|ICE|AVE|Frecciarossa|欧铁|冰川快车|黄金列车|\b(?:ETS|TGV|ICE|AVE|KTX)\s*\d{1,4}\b|\b[GZKT]\d{1,4}\b|\bD\d{2,4}\b/i.test(scan) ? "train" : (rawDash === "4,4" || rawDash === "5,5" ? "train" : "flight")));
      }
    }
    const dash = mode === "flight" ? (rawDash || "9,6") : (mode === "train" ? (rawDash || "5,5") : (mode === "ferry" ? (rawDash || "3,5") : null));
    return Object.assign({}, d, {
      day: code,
      date_note: dateNote,
      day_title,
      transport_mode: mode,
      dash,
      transport_no: String((d && d.transport_no) || "").trim(),
      transport_detail: String((d && d.transport_detail) || "").trim(),
      leg_modes: Array.isArray(d && d.leg_modes) ? d.leg_modes : [],
      leg_renders: Array.isArray(d && d.leg_renders) ? d.leg_renders : []
    });
  }

  function fallbackNormalize(raw) {
    if (!raw || typeof raw !== "object") throw new Error("Invalid TravelProject object");
    const src = (raw.project && typeof raw.project === "object") ? raw.project : raw;
    const meta = Object.assign({
      id: "tm_export", title: "自驾旅行攻略地图",
      brandTitle: (src.meta && src.meta.title) || "自驾旅行攻略地图",
      defaultFilter: "CORE", enableBranches: false, defaultBranch: "ROUTE_A",
      branchLabels: { a: "🔵 A线", b: "🩷 B线", both: "双线对比" },
      sidebarTabs: [
        { id: "tab_1", type: "daily", label: "📍每日行程" }, { id: "tab_2", type: "tickets", label: "🎫抢票/预约" },
        { id: "tab_3", type: "segments", label: "📏>20km里程" }, { id: "tab_4", type: "congestion", label: "🚨避堵预警" }
      ],
      ticketAlarmBanner: { enabled: false, title: "⏰ 核心抢票日历闹钟", items: [] },
      passwordGate: { enabled: false, password: "", title: "", ttlHours: 8 },
      coverImage: "", attribution: "", guideLink: { enabled: false, href: "", label: "图文版" },
      cityPastel: {}, regionBounds: {}, microSpotIds: []
    }, src.meta || {});
    return {
      meta, days: Array.isArray(src.days) ? src.days.map(fallbackNormalizeDay) : [], spots: Array.isArray(src.spots) ? src.spots : [],
      ticketGuide: Array.isArray(src.ticketGuide) ? src.ticketGuide : [],
      segmentsOver20km: Array.isArray(src.segmentsOver20km) ? src.segmentsOver20km : [],
      congestionPoints: Array.isArray(src.congestionPoints) ? src.congestionPoints : [],
      tips: Array.isArray(src.tips) ? src.tips : [],
      expenses: Object.assign({ enabled: false, panelTitle: "费用总览", label: "TOTAL · 费用合计", total: 0, currencyUnit: "元", baseCurrency: "CNY", fxRates: {}, note: "", categories: [], daily: [], footnote: "" }, src.expenses || {}),
      geoSlice: src.geoSlice || null, extraLayers: src.extraLayers || null
    };
  }

  function fallbackSlice(project) {
    const base = (project && project.geoSlice && typeof project.geoSlice === "object") ? project.geoSlice : {};
    const spots = Array.isArray(project.spots) ? project.spots : [], days = Array.isArray(project.days) ? project.days : [];
    const allPts = [];
    spots.forEach(s => { if (s.coords) allPts.push(s.coords); });
    days.forEach(d => (d.paths || []).forEach(poly => poly.forEach(pt => allPts.push(pt))));

    const allBounds = computeCoordsBounds(allPts, 0.08);
    const corePts = spots.filter(s => s.day !== "D0" || days.length <= 2).map(s => s.coords).filter(Boolean);
    let candCore = corePts.length >= 2 ? computeCoordsBounds(corePts, 0.08) : allBounds;
    const spanAll = (allBounds[2] - allBounds[0]) + (allBounds[3] - allBounds[1]);
    if (spots.length >= 2 && spots[0].coords) {
      const o = spots[0].coords, fDay = String(spots[0].day || (days[0] && days[0].day) || "D1"), lDay = days.length > 1 ? String(days[days.length - 1].day || "") : "";
      if (fDay === "D0" || fDay === "D1") {
        const hav = (a, b) => {
          const rad = Math.PI / 180, dLat = (b[1] - a[1]) * rad, dLng = (b[0] - a[0]) * rad;
          return 12742 * Math.asin(Math.min(1, Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2)));
        };
        let hasLongDep = false;
        const destPts = [];
        for (let i = 1; i < spots.length; i++) {
          const s = spots[i];
          if (!s.coords) continue;
          const dKm = hav(o, s.coords);
          if (dKm > 2000 && (s.day === "D0" || s.day === "D1" || s.day === "D2" || i <= 3)) hasLongDep = true;
          if (!(dKm <= 300 && (s.day === "D0" || s.day === fDay || (lDay && s.day === lDay)))) destPts.push(s.coords);
        }
        if (hasLongDep && destPts.length && destPts.every(c => hav(o, c) > 2000)) {
          const destB = computeCoordsBounds(destPts, 0.08);
          if (spanAll > 15 && ((destB[2] - destB[0]) + (destB[3] - destB[1])) < spanAll * 0.25) candCore = destB;
        }
      }
    }
    const spanCore = (candCore[2] - candCore[0]) + (candCore[3] - candCore[1]);
    const autoCore = (spanAll > 0.5 && spanCore < spanAll * 0.75) ? candCore : allBounds;

    const regionBounds = Object.assign({ ALL: allBounds, CORE: autoCore }, base.regionBounds || {}, (project.meta && project.meta.regionBounds) || {});
    days.forEach(d => {
      if (d.day && !regionBounds[d.day]) {
        const dPts = [];
        (d.paths || []).forEach(poly => poly.forEach(p => dPts.push(p)));
        spots.filter(s => s.day === d.day).forEach(s => { if (s.coords) dPts.push(s.coords); });
        if (dPts.length) regionBounds[d.day] = computeCoordsBounds(dPts, 0.1);
      }
    });

    const cityPastel = Object.assign({}, base.cityPastel || {}, (project.meta && project.meta.cityPastel) || {});
    const byCity = new Map();
    spots.forEach(s => {
      const c = String(s.city || "").trim();
      if (!c) return;
      if (!byCity.has(c)) byCity.set(c, []);
      if (s.coords) byCity.get(c).push(s.coords);
    });
    let pIdx = 0;
    byCity.forEach((pts, city) => {
      if (!cityPastel[city]) cityPastel[city] = PASTEL_PALETTE[pIdx++ % PASTEL_PALETTE.length];
      if (!regionBounds[city] && pts.length) regionBounds[city] = computeCoordsBounds(pts, 0.15);
    });

    return {
      citiesGeo: base.citiesGeo || { type: "FeatureCollection", features: [] },
      countiesGeo: base.countiesGeo || { type: "FeatureCollection", features: [] },
      provincesGeo: base.provincesGeo || null, cityPastel, regionBounds,
      waterLines: Array.isArray(base.waterLines) ? base.waterLines : [],
      waterPolygons: Array.isArray(base.waterPolygons) ? base.waterPolygons : [],
      roadNetwork: Array.isArray(base.roadNetwork) ? base.roadNetwork : [],
      railways: Array.isArray(base.railways) ? base.railways : [],
      scenicParks: Array.isArray(base.scenicParks) ? base.scenicParks : []
    };
  }

  function renderStaticPanelHtml(tab, project) {
    const type = tab.type;
    if (type === "daily") {
      return `<div class="legend-bar">` +
        `<span class="legend-item">🔵 主线/起止</span>` +
        `<span class="legend-item"><span style="background:#dcfce7;border:1px solid #16a34a;color:#065f46;padding:0 4px;border-radius:3px;font-size:10px;">🟢 游览景点</span></span>` +
        `<span class="legend-item"><span style="background:#fef3c7;border:1px solid #d97706;color:#92400e;padding:0 4px;border-radius:3px;font-size:10px;">🟡 美食打卡</span></span>` +
        `<span class="legend-item"><span class="stay-pill-inline">🏨 已订酒店</span></span>` +
        `</div><div class="js-panel-slot" data-panel-type="daily"></div>`;
    }
    if (type === "expenses") {
      const ex = project.expenses || {}, cats = Array.isArray(ex.categories) ? ex.categories : [], daily = Array.isArray(ex.daily) ? ex.daily : [];
      if (!ex.enabled && !ex.total && !cats.length && !daily.length) return `<div class="empty-state">💰 暂无费用预算或账单明细</div>`;
      const fxMap = {};
      if (ex.fxRates && typeof ex.fxRates === "object") {
        Object.entries(ex.fxRates).forEach(([k, v]) => {
          const code = String(k || "").trim().toUpperCase();
          if (code && code !== "CNY" && Number(v) > 0) fxMap[code] = Number(v);
        });
      }
      [...cats, ...daily].forEach(it => {
        const code = String((it && it.currency) || "CNY").trim().toUpperCase();
        if (code && code !== "CNY" && !fxMap[code]) fxMap[code] = (FX_DEFAULTS[code] && FX_DEFAULTS[code].rate) || 1;
      });
      const fxEntries = Object.entries(fxMap);
      const fxStripHtml = fxEntries.length
        ? `<div class="expense-fx-strip">💱 折算汇率：${fxEntries.map(([code, rate]) => `1 ${escapeHtml(code)} = ¥${escapeHtml(String(rate))}`).join(" · ")}</div>`
        : "";
      const symOf = code => (FX_DEFAULTS[code] && FX_DEFAULTS[code].sym) || (code + " ");
      const bars = cats.length ? `<div class="ex-bars">` + cats.map(c => {
        const pct = c.percent != null ? Number(c.percent) : (ex.total > 0 ? +((c.amount / ex.total) * 100).toFixed(1) : 0);
        const cur = String(c.currency || "CNY").toUpperCase();
        const isFx = cur !== "CNY" && Number(c.origAmount) > 0;
        const fxAttrs = isFx ? ` data-currency="${escapeHtml(cur)}" data-orig="${Number(c.origAmount)}" data-cny="${Number(c.amount)}"` : "";
        const origSub = isFx ? `<small style="color:#64748b;font-size:10px;">(${escapeHtml(symOf(cur))}${formatAmount(c.origAmount)})</small>` : "";
        return `<div class="ex-bar"${fxAttrs}><div class="ex-head"><span>${escapeHtml(c.name)}</span><b>¥${formatAmount(c.amount)}</b>${origSub}<em>${pct}%</em></div><div class="ex-track"><i style="width:${Math.min(100, Math.max(0, pct))}%;background:${escapeHtml(c.color || "#0284c7")}"></i></div></div>`;
      }).join("") + `</div>` : "";
      const rows = daily.length ? `<div class="expense-list">` + daily.map(r => {
        const cur = String(r.currency || "CNY").toUpperCase();
        const isFx = cur !== "CNY" && Number(r.origAmount) > 0;
        const fxAttrs = isFx ? ` data-currency="${escapeHtml(cur)}" data-orig="${Number(r.origAmount)}" data-cny="${Number(r.amount)}"` : "";
        const amtHtml = isFx
          ? `<b>${escapeHtml(symOf(cur))}${formatAmount(r.origAmount)} <small style="color:#64748b;font-weight:600;">(≈¥${formatAmount(r.amount)})</small></b>`
          : `<b>¥${formatAmount(r.amount)}</b>`;
        return `<div class="expense-row"${fxAttrs}><span class="ex-day">${escapeHtml(r.day)}</span><span class="ex-date">${escapeHtml(r.date)}</span><span class="ex-route">${escapeHtml(r.route)}</span>${amtHtml}</div>`;
      }).join("") + `</div>` : "";
      return `<div class="panel-title">${escapeHtml(ex.panelTitle || "费用总览")}</div><div class="expense-summary" data-fx-rates="${escapeHtml(JSON.stringify(fxMap))}">` +
        `<div class="expense-label">${escapeHtml(ex.label || "TOTAL · 费用合计")}</div>` +
        `<div class="expense-total">¥${formatAmount(ex.total)}<small>${escapeHtml(ex.currencyUnit || "元")}</small></div>` +
        (ex.note ? `<div class="expense-note">${escapeHtml(ex.note)}</div>` : "") +
        fxStripHtml + `</div>` + bars + rows +
        (ex.footnote ? `<div class="expense-foot">${nl2brHtml(ex.footnote)}</div>` : "");
    }
    if (type === "tips") {
      const tips = Array.isArray(project.tips) ? project.tips : [];
      if (!tips.length) return `<div class="empty-state">💡 暂无出行贴士记录</div>`;
      return `<div class="panel-title">${escapeHtml(tab.label || "出行贴士")}</div>` + tips.map((t, i) =>
        `<div class="tip-card"><span>${escapeHtml(t.num || String(i + 1).padStart(2, "0"))}</span><div><b>${escapeHtml(t.title)}</b><p>${nl2brHtml(t.content)}</p></div></div>`
      ).join("");
    }
    return `<div class="js-panel-slot" data-panel-type="${escapeHtml(type)}"></div>`;
  }

  function buildStyles(coverUrlCss) {
    const bg = coverUrlCss ? `linear-gradient(rgba(248,250,252,0.92), rgba(248,250,252,0.92)), ${coverUrlCss} center/cover no-repeat fixed` : `var(--bg-page)`;
    return `:root{--bg-page:#f8fafc;--bg-panel:#fff;--text-main:#0f172a;--text-sub:#475569;--border-light:#e2e8f0;--blue-main:#0284c7;--pink-main:#db2777;--green-opt:#059669;--yellow-opt:#d97706;--stay-indigo:#4338ca}
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;background:${bg};color:var(--text-main);height:100vh;height:100dvh;width:100vw;overflow:hidden;display:flex;flex-direction:column;user-select:none;-webkit-tap-highlight-color:transparent}
  #gate{position:fixed;inset:0;background:#1a1a2e;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:9999;gap:14px;padding:20px}
  #gate.hidden{display:none} #gate h2{color:#fff;font-size:1.4rem;text-align:center} #gate input{padding:11px 18px;font-size:1rem;border:none;border-radius:8px;outline:none;width:240px;text-align:center}
  #gate button{padding:11px 32px;font-size:.95rem;font-weight:700;background:#0284c7;color:#fff;border:none;border-radius:8px;cursor:pointer} #gate .error{color:#f87171;font-size:.88rem;min-height:20px}
  header{height:50px;background:#fff;border-bottom:1px solid var(--border-light);display:flex;align-items:center;justify-content:space-between;padding:0 12px;gap:8px;z-index:40;box-shadow:0 1px 4px rgba(15,23,42,.04);flex-shrink:0}
  .h-left,.h-center,.h-right{display:flex;align-items:center;gap:6px}
  .brand-title{font-size:14px;font-weight:800;color:#0f172a;white-space:nowrap}
  .toggle-sb-btn{padding:4px 8px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap}
  .toggle-sb-btn:hover{background:#e2e8f0}
  .branch-group{display:flex;background:#f1f5f9;padding:2px;border-radius:7px;border:1px solid #cbd5e1}
  .b-btn{border:none;background:transparent;padding:3px 8px;border-radius:5px;font-size:11px;font-weight:700;color:#475569;cursor:pointer;white-space:nowrap}
  .b-btn.active-blue{background:#0284c7;color:#fff} .b-btn.active-pink{background:#db2777;color:#fff} .b-btn.active-both{background:#334155;color:#fff}
  .day-pills{display:flex;gap:3px;background:#f8fafc;padding:2px;border-radius:7px;border:1px solid #e2e8f0}
  .day-pill{border:none;background:transparent;padding:3px 7px;border-radius:5px;font-size:11px;font-weight:700;color:#475569;cursor:pointer;white-space:nowrap}
  .day-pill:hover{background:#e2e8f0} .day-pill.active{background:#0f172a;color:#fff}
  .h-right label{font-size:11px;font-weight:600;color:#334155;display:flex;align-items:center;gap:2px;cursor:pointer;white-space:nowrap}
  .city-select{padding:3px 6px;border-radius:6px;border:1px solid #cbd5e1;font-size:11px;font-weight:600;color:#1e293b;background:#fff;cursor:pointer;max-width:170px}
  .workspace{flex:1;display:flex;overflow:hidden;position:relative}
  .sidebar{width:390px;background:#fff;border-right:1px solid var(--border-light);display:flex;flex-direction:column;z-index:25;transition:margin-left .2s ease;flex-shrink:0}
  .sidebar.collapsed{margin-left:-390px}
  .sidebar-tabs{display:grid;grid-template-columns:repeat(4,1fr);border-bottom:1px solid var(--border-light);background:#f8fafc;flex-shrink:0}
  .stab-btn{border:none;background:transparent;padding:9px 4px;font-size:11.5px;font-weight:800;color:#64748b;cursor:pointer;border-bottom:2.5px solid transparent;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .stab-btn.active{color:#0284c7;border-bottom-color:#0284c7;background:#fff}
  .sidebar-body{flex:1;overflow-y:auto;padding:10px;user-select:text}
  .legend-bar{display:flex;flex-wrap:wrap;gap:8px;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;margin-bottom:8px;font-size:11px;font-weight:600;color:#334155}
  .legend-item{display:flex;align-items:center;gap:4px} .dot-swatch{width:9px;height:9px;border-radius:50%;display:inline-block}
  .route-card{border:1px solid #e2e8f0;border-radius:9px;padding:9px 10px;margin-bottom:9px;background:#fff;cursor:pointer;transition:all .15s}
  .route-card:hover{border-color:#94a3b8;box-shadow:0 2px 6px rgba(15,23,42,.05)} .route-card.active{border-color:#0284c7;background:#f0f9ff;box-shadow:0 2px 8px rgba(2,132,199,.12)}
  .rc-head{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px}
  .rc-head-left{display:flex;align-items:center;gap:5px;flex-wrap:wrap;min-width:0}
  .rc-day-badge{font-size:11px;font-weight:800;padding:2px 7px;border-radius:5px;color:#fff} .rc-km{font-size:11px;font-weight:700;color:#475569;white-space:nowrap}
  .rc-trans-badge{font-size:10.5px;font-weight:800;padding:1.5px 6px;border-radius:5px;border:1px solid #fdba74;background:#fff7ed;color:#c2410c;white-space:nowrap}
  .rc-trans-badge.is-flight{border-color:#c4b5fd;background:#f5f3ff;color:#6d28d9}
  .rc-trans-badge.is-ferry{border-color:#67e8f9;background:#ecfeff;color:#0e7490}
  .rc-trans-badge.is-drive{border-color:#7dd3fc;background:#f0f9ff;color:#0369a1}
  .rc-title{font-size:12.5px;font-weight:800;color:#0f172a;margin-bottom:4px;line-height:1.35} .rc-meta{font-size:11px;color:#475569;line-height:1.45;margin-bottom:5px}
  .rc-spots-wrap{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
  .spot-chip{font-size:11px;font-weight:700;padding:2px 7px;border-radius:5px;border:1px solid #cbd5e1;background:#f8fafc;color:#1e293b;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
  .spot-chip:hover{transform:translateY(-1px);box-shadow:0 1px 4px rgba(0,0,0,.08)}
  .spot-chip.green-chip{background:#dcfce7;border-color:#16a34a;color:#065f46} .spot-chip.yellow-chip{background:#fef3c7;border-color:#d97706;color:#92400e}
  .spot-chip.blue-chip{background:#e0f2fe;border-color:#0284c7;color:#075985} .spot-chip.pink-chip{background:#fce7f3;border-color:#db2777;color:#9d174d}
  .spot-chip.hotel-chip{background:#eef2ff;border-color:#4f46e5;color:#312e81}
  .stay-pill-inline{background:#e0e7ff;color:#3730a3;border:1px solid #6366f1;border-radius:4px;padding:0 4px;font-size:10px;font-weight:800}
  .ticket-card,.seg-card,.cong-card{border:1px solid #e2e8f0;border-radius:8px;padding:9px 10px;margin-bottom:8px;background:#fff;cursor:pointer}
  .ticket-card:hover,.seg-card:hover,.cong-card:hover{border-color:#94a3b8;background:#f8fafc} .seg-card.active{border-color:#dc2626;background:#fef2f2}
  .alarm-banner{background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:9px 10px;margin-bottom:9px;font-size:11.5px;line-height:1.55;color:#1e3a8a}
  .alarm-banner-title{font-weight:800;font-size:12.5px;color:#1d4ed8;margin-bottom:4px}
  .panel-title{font-size:12px;font-weight:800;color:#0f172a;margin:2px 0 8px}
  .expense-summary{border:1px solid var(--border-light);border-radius:9px;padding:14px;background:#fff;margin-bottom:9px}
  .expense-label{font-size:10.5px;font-weight:800;letter-spacing:.12em;color:#64748b}
  .expense-total{font-family:Georgia,"Songti SC",serif;font-size:32px;font-weight:700;line-height:1.15;color:#0f172a;margin:3px 0}
  .expense-total small{font-family:-apple-system,sans-serif;font-size:12px;font-weight:600;color:#64748b;margin-left:4px}
  .expense-note{font-size:10.5px;color:#64748b}
  .expense-fx-strip{margin-top:6px;padding:4px 8px;border-radius:6px;background:#f0f9ff;border:1px solid #bae6fd;color:#0369a1;font-size:10.5px;font-weight:700;line-height:1.45}
  .ex-bars{border:1px solid var(--border-light);border-radius:9px;padding:12px 14px;background:#fff;margin-bottom:9px;display:flex;flex-direction:column;gap:10px}
  .ex-head{display:flex;align-items:baseline;gap:8px;font-size:11px;color:#475569} .ex-head span{font-weight:700;min-width:34px}
  .ex-head b{font-weight:800;color:#0f172a} .ex-head em{margin-left:auto;font-style:normal;font-size:10px;color:#94a3b8}
  .ex-track{height:5px;background:#f1f5f9;border-radius:99px;overflow:hidden;margin-top:4px} .ex-track i{display:block;height:100%;border-radius:99px}
  .expense-list{border:1px solid var(--border-light);border-radius:9px;background:#fff;overflow:hidden}
  .expense-row{display:flex;align-items:baseline;gap:6px;padding:7px 9px;border-top:1px solid #f1f5f9;font-size:10.5px} .expense-row:first-child{border-top:none}
  .ex-day{font-weight:800;color:var(--blue-main);flex:0 0 26px} .ex-date{color:#94a3b8;flex:0 0 34px}
  .ex-route{color:#475569;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .expense-row b{font-weight:800;color:#0f172a;flex:0 0 auto}
  .expense-foot{font-size:10.5px;color:#64748b;line-height:1.65;margin-top:9px}
  .tip-card{display:flex;gap:10px;border:1px solid var(--border-light);border-radius:8px;padding:9px 10px;margin-bottom:7px;background:#fff}
  .tip-card>span{font-family:Georgia,serif;font-size:12px;font-weight:700;color:var(--blue-main);flex:0 0 22px}
  .tip-card b{font-size:11.5px;font-weight:800;color:#0f172a;display:block;margin-bottom:2px} .tip-card p{font-size:11px;line-height:1.55;color:#475569}
  .allspots-day{margin-bottom:10px} .allspots-head{font-size:11px;font-weight:800;color:#0f172a;margin:0 0 5px;line-height:1.4} .allspots-head span{color:#64748b;font-weight:600;margin-left:5px}
  .empty-state{padding:24px 14px;text-align:center;color:#64748b;font-size:12px;line-height:1.6;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:9px;margin-top:6px}
  .map-stage{flex:1;position:relative;overflow:hidden;background:#eef4f8;cursor:grab;touch-action:none} .map-stage:active{cursor:grabbing}
  #mapViewport{position:absolute;inset:0;width:100%;height:100%;transform-origin:0 0;will-change:transform;pointer-events:none}
  #mapSvg{width:100%;height:100%;display:block;pointer-events:none} #markerOverlay{position:absolute;inset:0;pointer-events:none;overflow:hidden}
  #touchLayer{position:absolute;inset:0;z-index:24;touch-action:none;-webkit-user-select:none;user-select:none;background:rgba(0,0,0,.001)}
  #mapViewport *,#mapSvg *,#markerOverlay *{pointer-events:none!important}
  .zoom-controls{position:absolute;top:12px;right:12px;display:flex;flex-direction:column;gap:5px;z-index:30}
  .zoom-btn{width:34px;height:34px;border-radius:8px;border:1px solid #cbd5e1;background:rgba(255,255,255,.95);color:#0f172a;font-size:16px;font-weight:800;cursor:pointer;box-shadow:0 2px 6px rgba(15,23,42,.08)}
  .scale-indicator{position:absolute;bottom:12px;left:12px;background:rgba(255,255,255,.92);border:1px solid #cbd5e1;border-radius:6px;padding:4px 8px;font-size:11px;font-weight:700;color:#334155;z-index:25;pointer-events:none}
  .guide-link{position:absolute;top:12px;right:54px;z-index:30;background:rgba(255,255,255,.95);border:1px solid #cbd5e1;border-radius:8px;padding:6px 10px;font-size:11.5px;font-weight:800;color:#0f172a;text-decoration:none}
  .map-attribution{position:absolute;bottom:12px;right:12px;z-index:25;background:rgba(255,255,255,.82);padding:2px 7px;border-radius:5px;font-size:10px;color:#64748b;pointer-events:none}
  .city-map-label{position:absolute;transform:translate(-50%,-50%);font-size:12px;font-weight:800;color:rgba(30,41,59,.55);text-shadow:0 0 4px #fff,0 0 4px #fff;white-space:nowrap;z-index:2}
  .city-map-label.corridor{font-size:10.5px;font-weight:600;color:rgba(100,116,139,.42)}
  .county-map-label{position:absolute;transform:translate(-50%,-50%);font-size:10.5px;font-weight:700;color:rgba(71,85,105,.68);text-shadow:0 0 3px #fff,0 0 3px #fff;white-space:nowrap;z-index:3}
  .geo-map-label{font-size:11px;font-weight:700;fill:rgba(100,116,139,.55);letter-spacing:2px;pointer-events:none}
  .prov-code-badge{position:absolute;transform:translate(-50%,-50%);font-size:8.5px;font-weight:700;padding:1px 4px;border-radius:3.5px;background:rgba(254,243,199,.92);border:1px solid #d97706;color:#92400e;white-space:nowrap;z-index:5}
  .hwy-curve-text{font-size:9.5px;font-weight:700;fill:#475569;stroke:#ffffff;stroke-width:2.6px;paint-order:stroke;letter-spacing:.8px;pointer-events:none}
  .route-hwy-label{position:absolute;transform:translate(-50%,-50%);font-size:10px;font-weight:800;color:#0369a1;text-shadow:0 0 3px #fff,0 0 3px #fff,0 1px 2px #fff;letter-spacing:.3px;white-space:nowrap;z-index:6;pointer-events:none}
  .dist-map-pill{position:absolute;transform:translate(-50%,-50%);background:rgba(255,255,255,.94);border:1px solid #94a3b8;color:#1e293b;font-size:10px;font-weight:700;padding:1.5px 5px;border-radius:10px;white-space:nowrap;z-index:7;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  .route-trans-pill{position:absolute;transform:translate(-50%,-50%);background:rgba(255,255,255,.96);border:1.5px solid #ea580c;color:#c2410c;font-size:10.5px;font-weight:800;padding:1.5px 7px;border-radius:999px;white-space:nowrap;z-index:13;box-shadow:0 2px 6px rgba(15,23,42,.12)}
  .route-trans-pill.is-flight{background:rgba(245,243,255,.97)}
  .route-trans-pill.is-train{background:rgba(255,247,237,.97)}
  .route-trans-pill.is-ferry{background:rgba(236,254,255,.97)}
  .cong-map-pin{position:absolute;transform:translate(-50%,-100%);background:#fef2f2;border:1.2px solid #ef4444;color:#991b1b;font-size:10px;font-weight:800;padding:1.5px 5px;border-radius:5px;white-space:nowrap;z-index:12;box-shadow:0 1px 4px rgba(239,68,68,.2)}
  .map-pin-dot{position:absolute;width:10px;height:10px;border-radius:50%;border:2px solid #fff;transform:translate(-50%,-50%);box-shadow:0 1px 4px rgba(15,23,42,.35);z-index:15}
  .map-pin-dot.stay-dot{width:13px;height:13px;border:2.2px solid #fff;box-shadow:0 0 0 2px #4338ca,0 2px 5px rgba(0,0,0,.3);z-index:19}
  .map-pin-dot.selected{width:15px;height:15px;box-shadow:0 0 0 3px #f59e0b,0 2px 8px rgba(0,0,0,.4);z-index:30}
  .pin-label-box{position:absolute;transform:translate(0,-50%);background:rgba(255,255,255,.96);border:1.2px solid #94a3b8;color:#0f172a;font-size:11px;font-weight:700;padding:2px 6px;border-radius:5px;white-space:nowrap;box-shadow:0 1px 4px rgba(15,23,42,.12);display:inline-flex;align-items:center;gap:4px;z-index:16}
  .pin-label-box.green-box{background:#dcfce7;border-color:#16a34a;color:#065f46} .pin-label-box.yellow-box{background:#fef3c7;border-color:#d97706;color:#92400e}
  .pin-label-box.blue-box{background:#e0f2fe;border-color:#0284c7;color:#0c4a6e} .pin-label-box.pink-box{background:#fce7f3;border-color:#db2777;color:#831843}
  .pin-label-box.hotel-box{background:#eef2ff;border:1.6px solid #4f46e5;color:#312e81;box-shadow:0 2px 6px rgba(79,70,229,.22);z-index:21}
  .pin-label-box.selected{border:2px solid #f59e0b;box-shadow:0 2px 10px rgba(245,158,11,.35);z-index:34!important}
  .stay-badge{background:#4338ca;color:#fff;font-size:10px;font-weight:800;padding:1px 4.5px;border-radius:3.5px}
  .detail-drawer{position:absolute;right:14px;bottom:14px;width:390px;max-height:calc(100% - 70px);background:#fff;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 10px 30px rgba(15,23,42,.16);display:none;flex-direction:column;z-index:38;overflow:hidden;user-select:text}
  .detail-drawer.open{display:flex}
  .detail-header{padding:11px 13px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:flex-start;gap:8px;background:#f8fafc}
  .detail-meta-row{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px} .d-badge{font-size:10px;font-weight:800;padding:1.5px 6px;border-radius:4px}
  .detail-name{font-size:14.5px;font-weight:800;color:#0f172a;line-height:1.3} .detail-loc{font-size:11px;color:#64748b;margin-top:2px}
  .close-drawer-btn{border:none;background:#e2e8f0;color:#334155;width:24px;height:24px;border-radius:6px;cursor:pointer;font-weight:800;flex-shrink:0}
  .detail-body{padding:11px 13px;overflow-y:auto;font-size:12px;line-height:1.55;color:#334155;display:flex;flex-direction:column;gap:8px}
  .info-block{background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;padding:7px 9px}
  .info-block-title{font-size:11px;font-weight:800;color:#0f172a;margin-bottom:3px}
  .doc-quote{font-size:11px;background:#eff6ff;border-left:3px solid #2563eb;padding:5px 8px;color:#1e3a8a;border-radius:0 5px 5px 0}
  .mobile-sheet-handle,.mobile-rotate-tip{display:none}
  @media (max-width:820px) and (orientation:portrait){
    header{height:auto;flex-wrap:wrap;padding:6px 8px;gap:5px} .brand-title{font-size:12.5px}
    .h-left,.h-center,.h-right{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}
    .h-left{justify-content:space-between} .h-left::-webkit-scrollbar,.h-center::-webkit-scrollbar,.h-right::-webkit-scrollbar{display:none}
    .day-pills{width:max-content} .day-pill{padding:4px 8px;font-size:11.5px} .h-right{padding-bottom:1px;gap:8px}
    .workspace{flex-direction:column-reverse}
    .sidebar{width:100%;height:44%;border-right:none;border-top:1.5px solid #cbd5e1;border-radius:14px 14px 0 0;box-shadow:0 -4px 16px rgba(15,23,42,.1);transition:height .22s ease;margin-left:0!important}
    .sidebar.collapsed{height:34px!important;margin-left:0!important;overflow:hidden}
    .mobile-sheet-handle{display:flex;flex-direction:column;align-items:center;justify-content:center;height:32px;background:#f1f5f9;border-bottom:1px solid #e2e8f0;border-radius:14px 14px 0 0;cursor:pointer;flex-shrink:0;gap:2px}
    .sheet-bar{width:36px;height:4px;background:#94a3b8;border-radius:2px} .sheet-text{font-size:10.5px;font-weight:800;color:#334155}
    .detail-drawer{left:8px;right:8px;bottom:8px;width:auto;max-height:68%;z-index:60}
    .scale-indicator{bottom:8px;left:8px;font-size:10px;padding:3px 6px} .map-attribution{display:none}
    .mobile-rotate-tip{display:inline-flex;align-items:center;gap:6px;position:absolute;top:8px;left:8px;background:rgba(15,23,42,.82);color:#fff;font-size:10.5px;font-weight:700;padding:4px 9px;border-radius:20px;z-index:28;backdrop-filter:blur(4px)}
  }
  @media (max-width:960px) and (orientation:landscape),(max-height:520px){
    header{height:38px;padding:0 8px;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:none;gap:8px} header::-webkit-scrollbar{display:none}
    .brand-title{font-size:12px} .sidebar{width:270px} .sidebar.collapsed{margin-left:-270px} .stab-btn{padding:6px 2px;font-size:10.5px}
    .detail-drawer{right:8px;bottom:8px;width:300px;max-height:calc(100% - 16px)} .zoom-btn{width:30px;height:30px;font-size:14px}
    .scale-indicator{bottom:6px;left:8px;font-size:10px;padding:2px 6px}
  }`;
  }

  function buildBodyMarkup(project, regionBounds, hasDistinctCore, initialFilter, visitedCities) {
    const meta = project.meta, pg = meta.passwordGate || {};
    const hasHotels = project.spots.some(s => s.is_hotel || s.color_tag === "hotel" || s.category === "stay" || Boolean(s.stay_tag));
    const uniqueDays = [];
    project.days.forEach(d => { if (d.day && !uniqueDays.includes(d.day)) uniqueDays.push(d.day); });

    const defBranch = meta.defaultBranch || (meta.enableBranches ? "BOTH" : "ROUTE_A");
    const bl = meta.branchLabels || { a: "🔵 A线", b: "🩷 B线", both: "双线对比" };
    const branchHtml = meta.enableBranches ? `<div class="branch-group" id="branchGroup">` +
      `<button class="b-btn${defBranch === "ROUTE_A" ? " active-blue" : ""}" id="btnBranchA" onclick="setBranchMode('ROUTE_A')">${escapeHtml(bl.a)}</button>` +
      `<button class="b-btn${defBranch === "ROUTE_B" ? " active-pink" : ""}" id="btnBranchB" onclick="setBranchMode('ROUTE_B')">${escapeHtml(bl.b)}</button>` +
      `<button class="b-btn${defBranch === "BOTH" ? " active-both" : ""}" id="btnBranchBoth" onclick="setBranchMode('BOTH')">${escapeHtml(bl.both)}</button></div>` : "";

    const pills = [];
    if (hasDistinctCore) pills.push({ key: "CORE", label: "核心区" });
    pills.push({ key: "ALL", label: "全图" });
    if (hasHotels) pills.push({ key: "HOTELS", label: "🏨已订酒店" });
    uniqueDays.forEach(d => pills.push({ key: d, label: d }));
    const pillsHtml = pills.map(p => `<button class="day-pill${p.key === initialFilter ? " active" : ""}" data-day="${escapeHtml(p.key)}" onclick="filterByDay(this.dataset.day)">${escapeHtml(p.label)}</button>`).join("");

    const resetTarget = hasDistinctCore ? "CORE" : "ALL";
    const regionOpts = [`<option value="${resetTarget}">📍快速定位区域...</option>`];
    if (hasDistinctCore) regionOpts.push(`<option value="CORE">🏔️ 核心游览区</option>`);
    regionOpts.push(`<option value="ALL">🗺️ 全图总览</option>`);
    visitedCities.forEach(c => { if (regionBounds[c]) regionOpts.push(`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`); });

    const tabs = (meta.sidebarTabs || []).slice(0, 4);
    const tabBtns = tabs.map((t, i) => `<button class="stab-btn${i === 0 ? " active" : ""}" id="tabBtn${i + 1}" onclick="switchSidebarTab(${i + 1})">${escapeHtml(t.label)}</button>`).join("");
    const tabPanels = tabs.map((t, i) => `<div class="sidebar-body" id="sidebarPanel${i + 1}"${i === 0 ? "" : ' style="display:none;"'}>${renderStaticPanelHtml(t, project)}</div>`).join("");

    const gateHtml = (pg.enabled && pg.password)
      ? `<div id="gate"><h2>${escapeHtml(pg.title || meta.brandTitle || meta.title)}</h2><input type="password" id="pwd" placeholder="请输入密码" autofocus /><button type="button" onclick="checkPwd()">进入</button><div class="error" id="err"></div></div>`
      : "";
    const guideHtml = (meta.guideLink && meta.guideLink.enabled && meta.guideLink.href && !/^(?:javascript|vbscript):/i.test(meta.guideLink.href))
      ? `<a class="guide-link" href="${escapeHtml(meta.guideLink.href)}">${escapeHtml(meta.guideLink.label || "图文版")}</a>` : "";
    const attrHtml = meta.attribution ? `<div class="map-attribution">${escapeHtml(meta.attribution)}</div>` : "";

    return `${gateHtml}
<header>
  <div class="h-left"><button class="toggle-sb-btn" id="toggleSbBtn" onclick="toggleSidebar()">◀ 收起列表</button><span class="brand-title">${escapeHtml(meta.brandTitle || meta.title || "🗺️ 自驾旅行攻略地图")}</span>${branchHtml}</div>
  <div class="h-center"><div class="day-pills" id="dayPills">${pillsHtml}</div></div>
  <div class="h-right">
    <label><input type="checkbox" id="chkRoutes" checked onchange="renderMap()" />🚗路线</label>
    <label><input type="checkbox" id="chkSpots" checked onchange="renderMap()" />📍景点</label>
    <label><input type="checkbox" id="chkStays" checked onchange="renderMap()" />🏨住宿</label>
    <label><input type="checkbox" id="chkCounties" checked onchange="renderMap()" />🏘️区县名</label>
    <label><input type="checkbox" id="chkRoads" onchange="renderMap()" />🛣️路网</label>
    <label><input type="checkbox" id="chkDist" onchange="renderMap()" />📏里程</label>
    <label><input type="checkbox" id="chkCong" checked onchange="renderMap()" />🚨堵点</label>
    <select class="city-select" onchange="focusRegion(this.value)">${regionOpts.join("")}</select>
  </div>
</header>
<div class="workspace">
  <aside class="sidebar" id="sidebarEl">
    <div class="mobile-sheet-handle" onclick="toggleSidebar()"><span class="sheet-bar"></span><span class="sheet-text" id="sheetHandleText">▼ 点击收起行程面板 · 全屏看地图</span></div>
    <div class="sidebar-tabs">${tabBtns}</div>
    ${tabPanels}
  </aside>
  <main class="map-stage" id="mapStage">
    <div class="mobile-rotate-tip" id="mobileRotateTip" onclick="this.style.display='none'"><span>🔄 支持单指拖动/双指缩放 · 横屏看图更宽广</span><span style="opacity:.8">✕</span></div>
    <div class="zoom-controls">
      <button class="zoom-btn" title="放大" onclick="zoomBy(1.45)">＋</button>
      <button class="zoom-btn" title="缩小" onclick="zoomBy(1/1.45)">－</button>
      <button class="zoom-btn" title="复位视图" style="font-size:11px" onclick="focusRegion('${resetTarget}')">复位</button>
    </div>
    <div class="scale-indicator" id="scaleIndicator">缩放: 1.0x</div>
    <div id="mapViewport"><svg id="mapSvg"></svg><div id="markerOverlay"></div></div>
    <div id="touchLayer"></div>
    <div class="detail-drawer" id="detailDrawer">
      <div class="detail-header">
        <div style="flex:1;min-width:0"><div class="detail-meta-row" id="drawerBadges"></div><div class="detail-name" id="drawerTitle"></div><div class="detail-loc" id="drawerLoc"></div></div>
        <button class="close-drawer-btn" onclick="closeDetailDrawer()">✕</button>
      </div>
      <div class="detail-body" id="drawerBody"></div>
    </div>
    ${guideHtml}${attrHtml}
  </main>
</div>`;
  }

  function buildClientScript(b) {
    const gateJs = (b.passwordGate && b.passwordGate.enabled && b.passwordGate.password) ? `(function(){
  const gate = document.getElementById("gate"), key = "tm_unlock_" + ${safeJsonForScript(b.projectId)}, ttl = ${Math.max(0.1, Number(b.passwordGate.ttlHours) || 8)} * 3600000;
  try { if (Date.now() - parseInt(localStorage.getItem(key) || "0", 10) < ttl) gate.classList.add("hidden"); } catch (_) {}
  window.checkPwd = function() {
    const pwd = document.getElementById("pwd").value;
    if (pwd === ${safeJsonForScript(b.passwordGate.password)}) { try { localStorage.setItem(key, String(Date.now())); } catch (_) {} gate.classList.add("hidden"); }
    else { document.getElementById("err").textContent = "密码错误，请重试"; document.getElementById("pwd").value = ""; }
  };
  document.getElementById("pwd").addEventListener("keydown", e => { if (e.key === "Enter") window.checkPwd(); });
})();` : "";

    return `<script>
const GEO_DATA = ${safeJsonForScript(b.geoData)};
const SPOTS = ${safeJsonForScript(b.spots)};
const ROUTES_DATA = ${safeJsonForScript(b.routesData)};
const CITY_PASTEL = ${safeJsonForScript(b.cityPastel)};
const WATER_LINES = ${safeJsonForScript(b.waterLines)};
const WATER_POLYGONS = ${safeJsonForScript(b.waterPolygons)};
const REGION_BOUNDS = ${safeJsonForScript(b.regionBounds)};
const S218_MICRO_IDS = new Set(${safeJsonForScript(b.microSpotIds)});
const ALARM_BANNER = ${safeJsonForScript(b.alarmBanner)};
const DEFAULT_OVERVIEW = ${safeJsonForScript(b.defaultOverview)};

let branchMode = ${safeJsonForScript(b.defaultBranch)}, activeDayFilter = ${safeJsonForScript(b.initialFilter)};
let selectedSpotId = null, selectedRouteId = null, selectedSegmentId = null, wheelTimer = null, hitTargets = [], touchMode = null;
const COS_LAT = ${b.cosLat};
let view = { centerLng: 117.15, centerLat: 32.15, scale: 110 }, renderedView = { centerLng: 117.15, centerLat: 32.15, scale: 110 };
const mapStage = document.getElementById("mapStage"), mapViewport = document.getElementById("mapViewport");
const mapSvg = document.getElementById("mapSvg"), markerOverlay = document.getElementById("markerOverlay"), touchLayer = document.getElementById("touchLayer");
const HAS_ANY_STAY = SPOTS.some(s => s.is_hotel || s.color_tag === "hotel" || s.category === "stay" || Boolean(s.stay_tag));
${gateJs}
const esc = v => v == null ? "" : String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const nl2br = v => esc(v).replace(/\\r?\\n/g, "<br/>");
const normCity = s => String(s || "").trim().replace(/(?:壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|自治州|地区|盟|府|省|州|邦|市)$/, "");
const CITY_PASTEL_NORM = {};
Object.keys(CITY_PASTEL || {}).forEach(k => { const nk = normCity(k); if (nk && !CITY_PASTEL_NORM[nk]) CITY_PASTEL_NORM[nk] = CITY_PASTEL[k]; });
const cityStyle = n => n ? (CITY_PASTEL[n] || CITY_PASTEL_NORM[normCity(n)] || null) : null;
const inPastelCounty = pr => Boolean(pr && (cityStyle(pr.city) || cityStyle(pr.name) || ((!pr.city || /^(?:北京|天津|上海|重庆|海南|香港|澳门|新加坡|台湾)/.test(pr.province || "")) && cityStyle(pr.province))));
const branchOk = x => !(x.branch === "ROUTE_A" && branchMode === "ROUTE_B") && !(x.branch === "ROUTE_B" && branchMode === "ROUTE_A");
const isSpotHotel = s => Boolean(s.is_hotel || s.color_tag === "hotel" || s.category === "stay");

const fmtZoom = sc => (sc < 15 ? (sc / 100).toFixed(2) : (sc / 100).toFixed(1)) + "x";
const CHINA_PROVS = new Set(["北京市","天津市","河北省","山西省","内蒙古自治区","辽宁省","吉林省","黑龙江省","上海市","江苏省","浙江省","安徽省","福建省","江西省","山东省","河南省","湖北省","湖南省","广东省","广西壮族自治区","海南省","重庆市","四川省","贵州省","云南省","西藏自治区","陕西省","甘肃省","青海省","宁夏回族自治区","新疆维吾尔自治区","台湾省","香港特别行政区","澳门特别行政区"]);
const isChinaProvProps = pr => Boolean(pr && (((Number(pr.adcode) || 0) > 0 && (Number(pr.adcode) || 0) < 900000) || CHINA_PROVS.has(String(pr.province || ""))));

function applyLiveTransform() {
  const w = mapStage.clientWidth || 800, h = mapStage.clientHeight || 600, k = view.scale / renderedView.scale;
  const bx = w / 2 + (view.centerLng - renderedView.centerLng) * COS_LAT * renderedView.scale;
  const by = h / 2 - (view.centerLat - renderedView.centerLat) * renderedView.scale;
  mapViewport.style.transform = \`translate3d(\${(w / 2 - bx * k).toFixed(2)}px, \${(h / 2 - by * k).toFixed(2)}px, 0) scale(\${k.toFixed(5)})\`;
  const el = document.getElementById("scaleIndicator");
  if (el) el.textContent = \`当前放大倍率: \${fmtZoom(view.scale)} (支持双指/滚轮无损缩放)\`;
}

function updateToggleBtnLabel() {
  const isCol = document.getElementById("sidebarEl").classList.contains("collapsed");
  const btn = document.getElementById("toggleSbBtn"), st = document.getElementById("sheetHandleText");
  if (window.matchMedia("(max-width: 820px) and (orientation: portrait)").matches) {
    btn.textContent = isCol ? "▲ 展开行程" : "▼ 全屏看图";
    if (st) st.textContent = isCol ? "▲ 点击展开行程与工具面板" : "▼ 点击收起面板 · 全屏看地图";
  } else btn.textContent = isCol ? "▶ 展开列表" : "◀ 收起列表";
}
function toggleSidebar() { document.getElementById("sidebarEl").classList.toggle("collapsed"); updateToggleBtnLabel(); setTimeout(renderMap, 230); }

function project(lng, lat) { return [(mapStage.clientWidth || 800) / 2 + (lng - view.centerLng) * COS_LAT * view.scale, (mapStage.clientHeight || 600) / 2 - (lat - view.centerLat) * view.scale]; }
function unproject(x, y) { return [view.centerLng + (x - (mapStage.clientWidth || 800) / 2) / (COS_LAT * view.scale), view.centerLat - (y - (mapStage.clientHeight || 600) / 2) / view.scale]; }
function ringToPath(ring) {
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
      const [x, y] = project(ring[i][0], ring[i][1]);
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
      const [x, y] = project(sub[i][0], sub[i][1]);
      s += (i ? " L" : "M") + x.toFixed(1) + "," + y.toFixed(1);
    }
    return s + "Z";
  };
  return [emitSub(east), emitSub(west)].filter(Boolean).join(" ");
}
function geomToPath(g) { return !g ? "" : g.type === "Polygon" ? g.coordinates.map(ringToPath).filter(Boolean).join(" ") : g.type === "MultiPolygon" ? g.coordinates.map(p => p.map(ringToPath).filter(Boolean).join(" ")).filter(Boolean).join(" ") : ""; }
function coordsToSvgPath(pts) {
  if (!pts || pts.length < 2) return "";
  let out = "";
  for (let i = 0; i < pts.length; i++) {
    const c = pts[i];
    if (!c) continue;
    const [x, y] = project(c[0], c[1]);
    const prev = i > 0 ? pts[i - 1] : null;
    const cmd = (!prev || !out || Math.abs(+c[0] - +prev[0]) > 120) ? "M" : "L";
    out += (out ? " " : "") + cmd + x.toFixed(1) + "," + y.toFixed(1);
  }
  return out;
}
function buildMacroAtlasGroups(cities, inBboxFn, collapseChina) {
  const groups = new Map();
  for (let i = 0; i < cities.length; i++) {
    const pr = cities[i] && cities[i].properties;
    if (!pr || !pr.center || !pr.bbox || !inBboxFn(pr.bbox)) continue;
    const rawProv = String(pr.province || pr.name || "").trim();
    if (!rawProv) continue;
    const label = (collapseChina && isChinaProvProps(pr)) ? "中国" : rawProv;
    const bb = pr.bbox, spanX = (bb[2] - bb[0]) > 200 ? 35 : Math.max(0.15, bb[2] - bb[0]), spanY = Math.max(0.15, bb[3] - bb[1]);
    const midLat = Math.max(-62, Math.min(62, (bb[1] + bb[3]) * 0.5));
    const area = spanX * Math.max(0.42, Math.cos((midLat * Math.PI) / 180)) * spanY;
    let g = groups.get(label);
    if (!g) { g = { label, totalArea: 0, items: [] }; groups.set(label, g); }
    g.totalArea += area;
    g.items.push({ center: pr.center, area });
  }
  const out = [];
  groups.forEach(g => {
    if (g.items.length === 1) { out.push({ label: g.label, center: g.items[0].center, area: g.totalArea }); return; }
    let bestAnchor = g.items[0], bestSum = -1;
    for (let i = 0; i < g.items.length; i++) {
      const c = g.items[i].center; let sum = 0;
      for (let j = 0; j < g.items.length; j++) {
        const o = g.items[j].center;
        if (Math.abs(o[0] - c[0]) <= 28 && Math.abs(o[1] - c[1]) <= 24) sum += g.items[j].area;
      }
      if (sum > bestSum) { bestSum = sum; bestAnchor = g.items[i]; }
    }
    let wx = 0, wy = 0, wSum = 0;
    for (let j = 0; j < g.items.length; j++) {
      const it = g.items[j];
      if (Math.abs(it.center[0] - bestAnchor.center[0]) <= 28 && Math.abs(it.center[1] - bestAnchor.center[1]) <= 24) {
        wx += it.center[0] * it.area; wy += it.center[1] * it.area; wSum += it.area;
      }
    }
    out.push({ label: g.label, center: wSum > 0 ? [wx / wSum, wy / wSum] : bestAnchor.center, area: g.totalArea });
  });
  out.sort((a, b) => b.area - a.area);
  return out;
}
function extractVisibleHwySubpath(pts, w, h) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  let bestRun = null, bestLen = 0, cur = [], curLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const c = pts[i]; if (!c) continue;
    const p = project(c[0], c[1]);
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
function polylineMidCoord(paths) {
  let best = null, bestLen = -1;
  (paths || []).forEach(pts => {
    if (!Array.isArray(pts) || pts.length < 2) return;
    let total = 0;
    for (let i = 1; i < pts.length; i++) if (pts[i - 1] && pts[i]) total += Math.hypot(+pts[i][0] - +pts[i - 1][0], +pts[i][1] - +pts[i - 1][1]);
    if (total > bestLen) { bestLen = total; best = { pts, total }; }
  });
  if (!best) return null;
  if (best.total <= 1e-9) return best.pts[0];
  const half = best.total / 2;
  let acc = 0;
  for (let i = 1; i < best.pts.length; i++) {
    const a = best.pts[i - 1], b = best.pts[i];
    if (!a || !b) continue;
    const seg = Math.hypot(+b[0] - +a[0], +b[1] - +a[1]);
    if (acc + seg >= half) { const t = seg > 0 ? (half - acc) / seg : 0.5; return [+a[0] + (+b[0] - +a[0]) * t, +a[1] + (+b[1] - +a[1]) * t]; }
    acc += seg;
  }
  return best.pts[Math.floor(best.pts.length / 2)];
}

function isRouteVisible(r) {
  if (selectedRouteId) return r.id === selectedRouteId;
  if (!branchOk(r)) return false;
  return activeDayFilter === "CORE" || activeDayFilter === "ALL" || activeDayFilter === "HOTELS" || r.day === activeDayFilter;
}
function isSpotVisible(s) {
  if (selectedRouteId) { const sr = ROUTES_DATA.dailyRoutes.find(r => r.id === selectedRouteId); if (sr && sr.spot_ids) return sr.spot_ids.includes(s.id); }
  if (activeDayFilter === "HOTELS") return isSpotHotel(s) || Boolean(s.stay_tag);
  if (!branchOk(s)) return false;
  if (activeDayFilter === "CORE" || activeDayFilter === "ALL") return true;
  const dr = ROUTES_DATA.dailyRoutes.filter(r => isRouteVisible(r) && r.day === activeDayFilter);
  return dr.length ? dr.some(r => (r.spot_ids || []).includes(s.id)) : s.day === activeDayFilter;
}
function getSpotColor(s) {
  if (isSpotHotel(s)) return "#4338ca";
  return { blue_route: "#0284c7", pink_route: "#db2777", green: "#16a34a", yellow: "#d97706", fuel: "#64748b" }[s.color_tag] || "#0284c7";
}
function getTagClass(s, sfx) {
  if (isSpotHotel(s)) return "hotel-" + sfx;
  if ((!s.color_tag || s.color_tag === "core") && sfx === "chip") return "blue-chip";
  const m = { green: "green-", yellow: "yellow-", blue_route: "blue-", pink_route: "pink-" }[s.color_tag];
  return m ? m + sfx : "";
}

function renderMap() {
  const showRoutes = document.getElementById("chkRoutes").checked, showSpots = document.getElementById("chkSpots").checked;
  const showStays = document.getElementById("chkStays").checked, showCounties = document.getElementById("chkCounties").checked;
  const showRoads = document.getElementById("chkRoads").checked, showDist = document.getElementById("chkDist").checked, showCong = document.getElementById("chkCong").checked;
  renderedView = { centerLng: view.centerLng, centerLat: view.centerLat, scale: view.scale };
  mapViewport.style.transform = "none"; hitTargets = [];

  const isDetailZoom = view.scale >= 165, w = mapStage.clientWidth || 800, h = mapStage.clientHeight || 600;
  const scaleEl = document.getElementById("scaleIndicator");
  if (scaleEl) scaleEl.textContent = isDetailZoom ? \`🔍 详情视图 (\${fmtZoom(view.scale)})：已展示具体景点与路网细节\` : \`🗺️ 概览视图 (\${fmtZoom(view.scale)})：展示核心节点与住宿 ｜ 放大至 1.7x 显示全部景点\`;

  const [vMinLng, vMaxLat] = unproject(-120, -120), [vMaxLng, vMinLat] = unproject(w + 120, h + 120);
  const inBbox = bb => !bb || !(bb[2] < vMinLng || bb[0] > vMaxLng || bb[3] < vMinLat || bb[1] > vMaxLat);
  let svgHtml = "", defsHtml = "", hwyTextSvg = "", overlayHtml = "", leaderLinesSvg = "";
  const cities = (GEO_DATA.citiesGeo && GEO_DATA.citiesGeo.features) || [], counties = (GEO_DATA.countiesGeo && GEO_DATA.countiesGeo.features) || [];

  cities.forEach(f => { const n = f.properties && f.properties.name; if (f.geometry && n && !cityStyle(n) && inBbox(f.properties.bbox)) svgHtml += \`<path d="\${geomToPath(f.geometry)}" fill="#f4f7fb" stroke="#cbd5e1" stroke-width="1.0" />\`; });
  cities.forEach(f => { const n = f.properties && f.properties.name, st = n && cityStyle(n); if (f.geometry && st && inBbox(f.properties.bbox)) svgHtml += \`<path d="\${geomToPath(f.geometry)}" fill="\${esc(st.fill)}" fill-opacity="0.82" stroke="\${esc(st.stroke)}" stroke-width="1.5" />\`; });
  if (showCounties && view.scale >= 85) counties.forEach(f => {
    const pr = f.properties;
    if (f.geometry && inBbox(pr && pr.bbox) && (inPastelCounty(pr) || view.scale >= 280)) {
      const d = geomToPath(f.geometry);
      if (d) svgHtml += \`<path d="\${d}" fill="none" stroke="rgba(100,116,139,0.26)" stroke-width="0.75" />\`;
    }
  });
  (ROUTES_DATA.scenicParks || []).forEach(sp => { if (inBbox(sp.bbox)) svgHtml += \`<path d="\${ringToPath(sp.ring)}" fill="#b6ecc8" fill-opacity="0.58" stroke="#86efac" stroke-width="0.6" />\`; });
  (WATER_LINES || []).forEach(rv => { const p = coordsToSvgPath(rv.coords); if (p) svgHtml += \`<path d="\${p}" fill="none" stroke="#93c5fd" stroke-width="\${Number(rv.width) || 1.8}" stroke-linecap="round" stroke-linejoin="round" opacity="0.65" />\`; });
  (WATER_POLYGONS || []).forEach(wp => { if (inBbox(wp.bbox)) svgHtml += \`<path d="\${ringToPath(wp.ring)}" fill="#bfdbfe" fill-opacity="0.55" stroke="#60a5fa" stroke-width="0.8" />\`; });
  (ROUTES_DATA.geoLabels || []).forEach(g => { if (!g.coords) return; const [x, y] = project(g.coords[0], g.coords[1]); if (x > -100 && x < w + 100 && y > -30 && y < h + 30) svgHtml += \`<text class="geo-map-label" x="\${x.toFixed(1)}" y="\${y.toFixed(1)}" text-anchor="middle" transform="rotate(\${Number(g.rotate) || 0} \${x.toFixed(1)} \${y.toFixed(1)})">\${esc(g.text)}</text>\`; });

  if (showRoads && view.scale >= 100) {
    if (!isDetailZoom) {
      (ROUTES_DATA.roadNetwork || []).forEach(rn => {
        if (rn.type !== "hwy" || !inBbox(rn.bbox)) return;
        const p = coordsToSvgPath(rn.path);
        if (p) svgHtml += \`<path d="\${p}" fill="none" stroke="#d4a359" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" opacity="0.58" /><path d="\${p}" fill="none" stroke="#fde68a" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity="0.76" />\`;
      });
    } else {
      (ROUTES_DATA.railways || []).forEach(rw => { if (inBbox(rw.bbox)) { const p = coordsToSvgPath(rw.coords); if (p) svgHtml += \`<path d="\${p}" fill="none" stroke="#b4bec8" stroke-width="1.4" stroke-linecap="round" opacity="0.55" /><path d="\${p}" fill="none" stroke="#fff" stroke-width="0.95" stroke-dasharray="6,6" stroke-linecap="round" opacity="0.78" />\`; } });
      (ROUTES_DATA.roadNetwork || []).forEach(rn => { if (rn.type === "prov" && inBbox(rn.bbox)) { const p = coordsToSvgPath(rn.path); if (p) svgHtml += \`<path d="\${p}" fill="none" stroke="#d6cbb8" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" opacity="0.62" /><path d="\${p}" fill="none" stroke="#fef9c3" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" opacity="0.75" />\`; } });
      const hwyPlaced = [];
      (ROUTES_DATA.roadNetwork || []).forEach((rn, idx) => {
        if (rn.type !== "hwy" || !inBbox(rn.bbox)) return;
        const p = coordsToSvgPath(rn.path);
        if (p) svgHtml += \`<path d="\${p}" fill="none" stroke="#d4a359" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.68" /><path d="\${p}" fill="none" stroke="#fde68a" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.82" />\`;
        if (view.scale >= 195 && rn.name) {
          const seg = extractVisibleHwySubpath(rn.path, w, h);
          if (seg && !hwyPlaced.some(b => Math.hypot(b[0] - seg.mid[0], b[1] - seg.mid[1]) < 82)) {
            hwyPlaced.push(seg.mid);
            const pid = "hwy_tp_" + idx;
            defsHtml += \`<path id="\${pid}" d="\${seg.pts.map((pt, i) => (i ? "L" : "M") + pt[0].toFixed(1) + "," + pt[1].toFixed(1)).join(" ")}" />\`;
            hwyTextSvg += \`<text class="hwy-curve-text" dy="3"><textPath href="#\${pid}" startOffset="50%" text-anchor="middle">\${esc(rn.name)}</textPath></text>\`;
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
      let [mx, my] = project(mid[0], mid[1]);
      if (mx < -60 || mx > w + 60 || my < -25 || my > h + 25) return;
      while (transPlaced.some(b => Math.abs(b[0] - mx) < 56 && Math.abs(b[1] - my) < 19)) my += 20;
      transPlaced.push([mx, my]);
      const icon = modeKey === "flight" ? "✈️" : (modeKey === "ferry" ? "⛴️" : "🚄");
      const cls = modeKey === "flight" ? "is-flight" : (modeKey === "ferry" ? "is-ferry" : "is-train");
      const pw = Math.max(58, labelTxt.length * 7.5 + 26);
      hitTargets.push({ l: mx - pw / 2, r: mx + pw / 2, t: my - 12, b: my + 12, prio: 2, act: () => selectRoute(routeId, false) });
      overlayHtml += \`<div class="route-trans-pill \${cls}" style="left:\${mx.toFixed(1)}px;top:\${my.toFixed(1)}px;border-color:\${esc(clr)};color:\${esc(clr)};">\${icon} \${esc(labelTxt)}</div>\`;
    };
    ROUTES_DATA.dailyRoutes.forEach(r => {
      if (!isRouteVisible(r)) return;
      const sel = selectedRouteId === r.id, op = selectedRouteId ? (sel ? 1 : 0.25) : 0.92, wt = sel ? 5.2 : 3.6;
      const legRenders = Array.isArray(r.leg_renders) ? r.leg_renders.filter(l => l && Array.isArray(l.path) && l.path.length >= 2) : [];
      if (legRenders.length > 0) {
        legRenders.forEach(leg => {
          const p = coordsToSvgPath(leg.path);
          if (!p) return;
          const lClr = leg.color || r.color || "#0284c7";
          const lDash = Array.isArray(leg.dash) ? leg.dash.join(",") : (leg.dash || "");
          svgHtml += \`<path d="\${p}" fill="none" stroke="#fff" stroke-width="\${wt + 2.4}" stroke-linecap="round" stroke-linejoin="round" opacity="\${op * 0.9}" /><path d="\${p}" fill="none" stroke="\${esc(lClr)}" stroke-width="\${wt}" \${lDash ? \`stroke-dasharray="\${esc(lDash)}"\` : ""} stroke-linecap="round" stroke-linejoin="round" opacity="\${op}" />\`;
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
        (r.paths || []).forEach(pts => {
          const p = coordsToSvgPath(pts);
          if (p) svgHtml += \`<path d="\${p}" fill="none" stroke="#fff" stroke-width="\${wt + 2.4}" stroke-linecap="round" stroke-linejoin="round" opacity="\${op * 0.9}" /><path d="\${p}" fill="none" stroke="\${esc(r.color || "#0284c7")}" stroke-width="\${wt}" \${dashStr ? \`stroke-dasharray="\${esc(dashStr)}"\` : ""} stroke-linecap="round" stroke-linejoin="round" opacity="\${op}" />\`;
        });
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
    if (!showDist && view.scale >= 120) {
      const hwyLblPlaced = [], seenHwyLbl = new Set();
      const effDay = selectedRouteId ? ((ROUTES_DATA.dailyRoutes.find(r => r.id === selectedRouteId) || {}).day || activeDayFilter) : activeDayFilter;
      const candSegs = (ROUTES_DATA.segmentsOver20km || []).filter(seg => {
        if (!seg || !(Number(seg.distance_km) > 45) || !branchOk(seg)) return false;
        if (effDay !== "CORE" && effDay !== "ALL" && effDay !== "HOTELS" && !String(seg.day || "").startsWith(effDay)) return false;
        const dr = ROUTES_DATA.dailyRoutes.find(r => r.day === seg.day && isRouteVisible(r));
        const hasDrv = dr ? (Array.isArray(dr.leg_renders) && dr.leg_renders.length ? dr.leg_renders.some(l => l.mode === "drive") : !(dr.transport_mode === "flight" || dr.transport_mode === "train" || dr.transport_mode === "ferry" || dr.dash)) : true;
        if (!hasDrv) return false;
        return /^[GS]\\d/i.test(String(seg.road_name || "").trim());
      }).slice().sort((a, b) => (Number(b.distance_km) || 0) - (Number(a.distance_km) || 0));
      const candItems = [];
      candSegs.forEach(seg => {
        const dr = ROUTES_DATA.dailyRoutes.find(r => r.day === seg.day && isRouteVisible(r));
        const drvLeg = dr && Array.isArray(dr.leg_renders) ? dr.leg_renders.find(l => l.mode === "drive" && l.color) : null;
        const clr = (drvLeg && drvLeg.color) || (dr && dr.transport_mode === "drive" && dr.color) || "#0369a1";
        const parts = String(seg.road_name || "").split(/\\s*(?:→|->|\\/|\\,|，)\\s*/).map(s => s.trim()).filter(s => /^[GS]\\d/i.test(s));
        const pth = Array.isArray(seg.path) ? seg.path : [];
        if (Number(seg.distance_km) >= 150 && parts.length >= 2 && pth.length >= 8) {
          candItems.push({ raw: parts[0], pt: pth[Math.floor(pth.length * 0.28)], clr });
          candItems.push({ raw: parts[parts.length - 1], pt: pth[Math.floor(pth.length * 0.74)], clr });
        } else if (parts.length >= 1) {
          const mid = (Array.isArray(seg.mid_coords) && seg.mid_coords.length >= 2) ? seg.mid_coords : polylineMidCoord([pth]);
          candItems.push({ raw: parts[0], pt: mid, clr });
        }
      });
      for (let i = 0; i < candItems.length && hwyLblPlaced.length < 5; i++) {
        const it = candItems[i];
        if (!Array.isArray(it.pt) || it.pt.length < 2) continue;
        const lbl = it.raw.replace(/^([GS]\\d{1,4})(?=[\\u4e00-\\u9fa5])/, "$1 ");
        if (seenHwyLbl.has(lbl)) continue;
        const [x, y] = project(it.pt[0], it.pt[1]);
        if (x < 24 || x > w - 24 || y < 16 || y > h - 16) continue;
        if (hwyLblPlaced.some(b => Math.abs(b[0] - x) < 92 && Math.abs(b[1] - y) < 24)) continue;
        hwyLblPlaced.push([x, y]); seenHwyLbl.add(lbl);
        overlayHtml += \`<div class="route-hwy-label" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;color:\${esc(it.clr)};">\${esc(lbl)}</div>\`;
      }
    }
  }
  if (selectedSegmentId) {
    const seg = (ROUTES_DATA.segmentsOver20km || []).find(s => s.id === selectedSegmentId);
    const p = seg && coordsToSvgPath(seg.path);
    if (p) svgHtml += \`<path d="\${p}" fill="none" stroke="#f59e0b" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" opacity="0.55" /><path d="\${p}" fill="none" stroke="#dc2626" stroke-width="3.6" stroke-dasharray="6,4" stroke-linecap="round" stroke-linejoin="round" />\`;
  }

  if (view.scale < 45) {
    const atlasPlaced = [], isWorldZoom = view.scale < 12;
    const tgtW = isWorldZoom ? 34 : 52, tgtH = isWorldZoom ? 13 : 16;
    cities.forEach(f => {
      const pr = f.properties, c = pr && pr.center, n = pr && pr.name;
      if (!c || !n || !cityStyle(n) || !inBbox(pr.bbox)) return;
      const [x, y] = project(c[0], c[1]);
      if (x < -40 || x > w + 40 || y < -20 || y > h + 20 || atlasPlaced.some(b => Math.abs(b[0] - x) < tgtW && Math.abs(b[1] - y) < tgtH)) return;
      atlasPlaced.push([x, y]);
      overlayHtml += \`<div class="city-map-label" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">\${esc(n)}</div>\`;
    });
    const offsets = isWorldZoom ? [[0, 0], [-24, 6], [0, 14], [0, -14]] : [[0, 0]];
    buildMacroAtlasGroups(cities, inBbox, view.scale < 14).forEach(mg => {
      const [bx, by] = project(mg.center[0], mg.center[1]);
      if (bx < -40 || bx > w + 40 || by < -20 || by > h + 20) return;
      const cw = isWorldZoom ? Math.max(26, mg.label.length * 10 + 6) : 62, ch = isWorldZoom ? 13 : 20;
      for (let k = 0; k < offsets.length; k++) {
        const x = bx + offsets[k][0], y = by + offsets[k][1];
        if (!atlasPlaced.some(b => Math.abs(b[0] - x) < cw && Math.abs(b[1] - y) < ch)) {
          atlasPlaced.push([x, y]);
          overlayHtml += \`<div class="city-map-label corridor" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">\${esc(mg.label)}</div>\`;
          break;
        }
      }
    });
  } else if (view.scale < 80) {
    const tgtPlaced = [];
    cities.forEach(f => {
      const pr = f.properties, c = pr && pr.center, n = pr && pr.name;
      if (!c || !n || !cityStyle(n) || !inBbox(pr.bbox)) return;
      const [x, y] = project(c[0], c[1]);
      if (x >= -40 && x <= w + 40 && y >= -20 && y <= h + 20 && !tgtPlaced.some(b => Math.abs(b[0] - x) < 44 && Math.abs(b[1] - y) < 14)) {
        tgtPlaced.push([x, y]);
        overlayHtml += \`<div class="city-map-label" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">\${esc(n)}</div>\`;
      }
    });
  } else {
    const cityPlaced = [];
    cities.forEach(f => {
      const pr = f.properties, c = pr && pr.center, n = pr && pr.name;
      if (!c || !n || !cityStyle(n) || !inBbox(pr.bbox)) return;
      const [x, y] = project(c[0], c[1]);
      if (x >= -40 && x <= w + 40 && y >= -20 && y <= h + 20) {
        cityPlaced.push([x, y]);
        overlayHtml += \`<div class="city-map-label" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">\${esc(n)}</div>\`;
      }
    });
    cities.forEach(f => {
      const pr = f.properties, c = pr && pr.center, n = pr && pr.name;
      if (!c || !n || cityStyle(n) || !inBbox(pr.bbox)) return;
      const [x, y] = project(c[0], c[1]);
      if (x >= -40 && x <= w + 40 && y >= -20 && y <= h + 20 && !cityPlaced.some(b => Math.abs(b[0] - x) < 48 && Math.abs(b[1] - y) < 15)) {
        cityPlaced.push([x, y]);
        overlayHtml += \`<div class="city-map-label corridor" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">\${esc(n)}</div>\`;
      }
    });
  }
  if (showCounties && isDetailZoom) {
    const placed = [];
    counties.forEach(f => {
      const pr = f.properties, c = pr && pr.center, n = pr && pr.name;
      if (!c || !n || !inBbox(pr.bbox) || !(inPastelCounty(pr) || view.scale >= 280)) return;
      const [x, y] = project(c[0], c[1]);
      if (x < -40 || x > w + 40 || y < -20 || y > h + 20 || (view.scale < 260 && placed.some(b => Math.abs(b[0] - x) < 46 && Math.abs(b[1] - y) < 15))) return;
      placed.push([x, y]); overlayHtml += \`<div class="county-map-label" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">\${esc(n)}</div>\`;
    });
  }
  if (showRoads && view.scale >= 220) {
    const placed = [];
    (ROUTES_DATA.roadNetwork || []).forEach(rn => {
      if (rn.type !== "prov" || !inBbox(rn.bbox)) return;
      let pt = rn.label_pos ? project(rn.label_pos[0], rn.label_pos[1]) : null;
      if (!pt || pt[0] < 10 || pt[0] > w - 10 || pt[1] < 10 || pt[1] > h - 10) {
        const seg = extractVisibleHwySubpath(rn.path, w, h);
        pt = seg ? seg.mid : pt;
      }
      if (!pt) return;
      const [x, y] = pt;
      if (x < -30 || x > w + 30 || y < -20 || y > h + 20 || placed.some(b => Math.abs(b[0] - x) < 52 && Math.abs(b[1] - y) < 20)) return;
      placed.push([x, y]); overlayHtml += \`<div class="prov-code-badge" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">\${esc(rn.code || rn.name)}</div>\`;
    });
  }
  if ((showDist && isDetailZoom) || selectedSegmentId) {
    const placed = [];
    (ROUTES_DATA.segmentsOver20km || []).forEach(seg => {
      if (((!showDist || !isDetailZoom) && selectedSegmentId !== seg.id) || !branchOk(seg)) return;
      const effDay = selectedRouteId ? ((ROUTES_DATA.dailyRoutes.find(r => r.id === selectedRouteId) || {}).day || activeDayFilter) : activeDayFilter;
      if (effDay !== "CORE" && effDay !== "ALL" && effDay !== "HOTELS" && !String(seg.day || "").startsWith(effDay)) return;
      if (!Array.isArray(seg.mid_coords) || seg.mid_coords.length < 2) return;
      const [x, y] = project(seg.mid_coords[0], seg.mid_coords[1]);
      if (x < -50 || x > w + 50 || y < -20 || y > h + 20 || (placed.some(b => Math.abs(b[0] - x) < 68 && Math.abs(b[1] - y) < 20) && selectedSegmentId !== seg.id)) return;
      placed.push([x, y]);
      const txt = \`\${String(seg.road_name || "").split(" ")[0].split("/")[0]} · \${seg.distance_km}km\`, pw = Math.max(64, txt.length * 7.5 + 12);
      hitTargets.push({ l: x - pw / 2 - 4, r: x + pw / 2 + 4, t: y - 14, b: y + 14, prio: 1, act: () => selectSegment(seg.id) });
      overlayHtml += \`<div class="dist-map-pill" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">\${esc(txt)}</div>\`;
    });
  }
  if (showCong && isDetailZoom) {
    (ROUTES_DATA.congestionPoints || []).forEach(cp => {
      if (!branchOk(cp) || !Array.isArray(cp.coords) || cp.coords.length < 2) return;
      const [x, y] = project(cp.coords[0], cp.coords[1]);
      if (x < -50 || x > w + 50 || y < -20 || y > h + 20) return;
      hitTargets.push({ l: x - 42, r: x + 42, t: y - 24, b: y + 4, prio: 2, act: () => openCongestionDetail(cp.id) });
      overlayHtml += \`<div class="cong-map-pin" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;">🚨 \${esc(String(cp.name || "").split(/[（(]/)[0].slice(0, 7))}</div>\`;
    });
  }
  if (showSpots || showStays) {
    const rects = [], SLOTS = [[9,0,false],[-9,0,true],[9,-18,false],[9,18,false],[-9,-18,true],[-9,18,true],[0,-24,false],[0,24,false],[14,-34,false],[14,34,false],[-14,-34,true],[-14,34,true],[18,-50,false],[18,50,false]];
    SPOTS.forEach(spot => {
      if (!isSpotVisible(spot)) return;
      const pureHotel = isSpotHotel(spot), hasStay = pureHotel || Boolean(spot.stay_tag), isSel = selectedSpotId === spot.id;
      if ((pureHotel && !showStays) || (!pureHotel && !showSpots && !(showStays && hasStay))) return;
      const isAnchorHub = spot.category === "city" || spot.price_badge === "出发" || spot.price_badge === "返程";
      const overviewKeep = HAS_ANY_STAY ? (hasStay || isAnchorHub) : ((spot.priority || 3) <= 2 || SPOTS.length <= 24);
      if (!isDetailZoom && !overviewKeep && !isSel && (activeDayFilter === "CORE" || activeDayFilter === "ALL")) return;
      if (!Array.isArray(spot.coords) || spot.coords.length < 2) return;
      const [x, y] = project(spot.coords[0], spot.coords[1]);
      if (x < -80 || x > w + 80 || y < -35 || y > h + 35) return;

      const color = getSpotColor(spot), baseName = spot.short_name || String(spot.name || "").split(/[（(]/)[0];
      overlayHtml += \`<div class="map-pin-dot \${hasStay ? "stay-dot" : ""} \${isSel ? "selected" : ""}" style="left:\${x.toFixed(1)}px;top:\${y.toFixed(1)}px;background:\${color};" title="\${esc(spot.name)}"></div>\`;
      hitTargets.push({ l: x - 16, r: x + 16, t: y - 16, b: y + 16, prio: 3, act: () => selectSpot(spot.id) });
      if (!(isSel || hasStay || !S218_MICRO_IDS.has(spot.id) || activeDayFilter === spot.day || view.scale >= 240)) return;

      const ew = Math.max(58, baseName.length * 12 + (spot.stay_tag && showStays ? 78 : 14)), eh = 21;
      let chosen = SLOTS[0];
      for (const s of SLOTS) {
        const l = s[2] ? (x + s[0] - ew) : (x + s[0]), t = y + s[1] - eh / 2, rc = { l, r: l + ew, t, b: t + eh };
        if (!rects.some(o => !(rc.r < o.l || rc.l > o.r || rc.b < o.t || rc.t > o.b))) { chosen = s; rects.push(rc); break; }
      }
      const [dx, dy, alignR] = chosen, lx = x + dx, ly = y + dy, fl = alignR ? (lx - ew) : lx, ft = ly - eh / 2;
      hitTargets.push({ l: fl - 4, r: fl + ew + 4, t: ft - 4, b: ft + eh + 4, prio: 4, act: () => selectSpot(spot.id) });
      if (Math.abs(dy) >= 14 || Math.abs(dx) >= 12) leaderLinesSvg += \`<line x1="\${x.toFixed(1)}" y1="\${y.toFixed(1)}" x2="\${lx.toFixed(1)}" y2="\${ly.toFixed(1)}" stroke="\${color}" stroke-width="1.1" stroke-dasharray="2,2" opacity="0.75" />\`;
      const stayHtml = (showStays && spot.stay_tag) ? \`<span class="stay-badge">\${esc(spot.stay_tag)}</span>\` : "";
      overlayHtml += \`<div class="pin-label-box \${getTagClass(spot, "box")} \${isSel ? "selected" : ""}" style="left:\${lx.toFixed(1)}px;top:\${ly.toFixed(1)}px;transform:\${alignR ? "translate(-100%,-50%)" : "translate(0,-50%)"};">\${stayHtml}<span>\${esc(baseName)}</span></div>\`;
    });
  }
  mapSvg.innerHTML = (defsHtml ? \`<defs>\${defsHtml}</defs>\` : "") + svgHtml + hwyTextSvg + leaderLinesSvg;
  markerOverlay.innerHTML = overlayHtml;
}

function renderPanelByType(type) {
  if (type === "daily") {
    const routes = ROUTES_DATA.dailyRoutes.filter(branchOk);
    if (!routes.length) return \`<div class="empty-state">📍 暂无每日行程路线</div>\`;
    return routes.map(r => {
      const chips = (r.spot_ids || []).map(id => SPOTS.find(s => s.id === id)).filter(Boolean).map(s =>
        \`<span class="spot-chip \${getTagClass(s, "chip")}" data-id="\${esc(s.id)}" onclick="event.stopPropagation();selectSpot(this.dataset.id)">\${s.stay_tag ? \`<span class="stay-pill-inline">\${esc(s.stay_tag)}</span>\` : ""}\${esc(s.short_name || String(s.name || "").split(/[（(]/)[0])}</span>\`
      ).join("");
      const tMode = (r.transport_mode === "flight" || r.transport_mode === "train" || r.transport_mode === "ferry")
        ? r.transport_mode
        : (r.dash ? (r.dash === "3,5" || /⛴️|轮渡|渡轮/.test((r.name || "") + " " + (r.highway_path || "")) ? "ferry" : (/飞机|航班|航线|飞抵|直飞|机场/.test((r.name || "") + " " + (r.highway_path || "")) ? "flight" : "train")) : "drive");
      const lrs = Array.isArray(r.leg_renders) ? r.leg_renders : [];
      const distinctLegModes = Array.from(new Set(lrs.map(l => l && l.mode || "drive")));
      const hasLegOv = Array.isArray(r.leg_modes) && r.leg_modes.some(m => m && m.mode && m.mode !== "inherit");
      let transBadge = "";
      if (lrs.length > 0 && (distinctLegModes.length >= 2 || hasLegOv)) {
        const seenBadges = new Set();
        const badgeList = [];
        lrs.forEach(l => {
          const lm = (l && l.mode) || "drive";
          if (lm === "drive") {
            if (distinctLegModes.length >= 2) {
              const drvTxt = distinctLegModes.includes("flight") ? "落地自驾" : "分段自驾";
              const key = "drive:" + drvTxt;
              if (!seenBadges.has(key)) {
                seenBadges.add(key);
                badgeList.push(\`<span class="rc-trans-badge is-drive">🚗 \${esc(drvTxt)}</span>\`);
              }
            }
          } else {
            const icon = lm === "flight" ? "✈️ " : (lm === "ferry" ? "⛴️ " : "🚄 ");
            const cls = lm === "flight" ? "is-flight" : (lm === "ferry" ? "is-ferry" : "is-train");
            const txt = l.transport_no || (lm === "flight" ? "航班" : (lm === "ferry" ? "轮渡" : "高铁"));
            const key = lm + ":" + txt;
            if (!seenBadges.has(key)) {
              seenBadges.add(key);
              badgeList.push(\`<span class="rc-trans-badge \${cls}">\${icon}\${esc(txt)}</span>\`);
            }
          }
        });
        transBadge = badgeList.join("");
      } else if (tMode === "flight" || tMode === "train" || tMode === "ferry") {
        const cls = tMode === "flight" ? "is-flight" : (tMode === "ferry" ? "is-ferry" : "is-train");
        const icon = tMode === "flight" ? "✈️ " : (tMode === "ferry" ? "⛴️ " : "🚄 ");
        const fbTxt = tMode === "flight" ? "航班航线" : (tMode === "ferry" ? "轮渡航线" : "铁路列车");
        transBadge = \`<span class="rc-trans-badge \${cls}">\${icon}\${esc(r.transport_no || fbTxt)}</span>\`;
      }
      const meta = [];
      if (r.transport_detail && tMode !== "drive") meta.push(\`🕒 <b>\${tMode === "flight" ? "航班时刻：" : (tMode === "ferry" ? "船班时刻：" : "车次时刻：")}</b>\${esc(r.transport_detail)}\`);
      if (r.highway_path) meta.push(\`\${distinctLegModes.length >= 2 ? "🧭 <b>分段交通：</b>" : (tMode === "flight" ? "✈️ <b>航线区间：</b>" : (tMode === "train" ? "🚄 <b>乘车区间：</b>" : (tMode === "ferry" ? "⛴️ <b>航道区间：</b>" : "🛣️ <b>优选路线：</b>")))}\${esc(r.highway_path)}\`);
      if (r.normal_time || r.festival_time) {
        const tmTxt = tMode === "drive" ? [r.normal_time ? "平日 " + r.normal_time : "", r.festival_time].filter(Boolean).join(" ｜ ") : [r.normal_time, r.festival_time].filter(Boolean).join(" ｜ ");
        meta.push(\`⏱️ <b>\${tMode === "drive" ? "耗时参考：" : "时长参考："}</b>\${esc(tmTxt)}\`);
      }
      if (r.route_order_desc) meta.push(\`🧭 <b>顺路串联：</b>\${esc(r.route_order_desc)}\`);
      if (r.congestion_summary) meta.push(\`<span style="color:#b45309">\${esc(r.congestion_summary)}</span>\`);
      return \`<div class="route-card \${selectedRouteId === r.id ? "active" : ""}" data-id="\${esc(r.id)}" onclick="selectRoute(this.dataset.id, true)"><div class="rc-head"><div class="rc-head-left"><span class="rc-day-badge" style="background:\${esc(r.color || "#0284c7")}">\${esc(r.day_title || r.day)}</span>\${transBadge}</div><span class="rc-km">\${esc(r.total_km)}</span></div><div class="rc-title">\${esc(r.name)}</div>\${meta.length ? \`<div class="rc-meta">\${meta.join("<br/>")}</div>\` : ""}<div class="rc-spots-wrap">\${chips}</div></div>\`;
    }).join("");
  }
  if (type === "tickets") {
    const alarm = (ALARM_BANNER && ALARM_BANNER.enabled && Array.isArray(ALARM_BANNER.items) && ALARM_BANNER.items.length)
      ? \`<div class="alarm-banner"><div class="alarm-banner-title">\${esc(ALARM_BANNER.title || "⏰ 核心抢票日历闹钟")}</div>\${ALARM_BANNER.items.map(i => "• " + esc(i)).join("<br/>")}</div>\` : "";
    const list = ROUTES_DATA.ticketGuide || [];
    if (!list.length) return alarm + \`<div class="empty-state">🎫 当前行程暂无需要提前抢票或预约的项目</div>\`;
    return alarm + list.map(tg => \`<div class="ticket-card" data-spot-id="\${esc(tg.spot_id || "")}" onclick="if(this.dataset.spotId)selectSpot(this.dataset.spotId)"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px"><span style="font-size:12.5px;font-weight:800;color:#0f172a">🎫 \${esc(tg.name)}</span>\${tg.day ? \`<span style="font-size:10.5px;font-weight:800;background:#fef3c7;color:#92400e;padding:2px 6px;border-radius:4px">\${esc(tg.day)}</span>\` : ""}</div><div style="font-size:11px;color:#b45309;font-weight:700;margin-bottom:3px">⏰ 放票规则：\${esc(tg.release_rule || tg.advance_rule)}</div>\${tg.example ? \`<div style="font-size:11px;color:#0369a1;background:#f0f9ff;padding:4px 6px;border-radius:5px;margin-bottom:4px">💡 <b>实操举例：</b>\${esc(tg.example)}</div>\` : ""}<div style="font-size:11px;color:#334155;line-height:1.45">💰 <b>成人票：</b>\${esc(tg.adult || tg.price)}\${tg.child_student ? \`<br/>🧒 <b>儿童/学生：</b>\${esc(tg.child_student)}\` : ""}\${(tg.channel || tg.tips) ? \`<br/>📌 <b>渠道与贴士：</b>\${esc([tg.channel, tg.tips].filter(Boolean).join(" — "))}\` : ""}</div></div>\`).join("");
  }
  if (type === "segments") {
    const segs = (ROUTES_DATA.segmentsOver20km || []).filter(branchOk);
    if (!segs.length) return \`<div class="empty-state">📏 当前行程暂无超过 20km 的长途路段</div>\`;
    return segs.map(seg => \`<div class="seg-card \${selectedSegmentId === seg.id ? "active" : ""}" data-id="\${esc(seg.id)}" onclick="selectSegment(this.dataset.id)"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px"><span style="font-size:11px;font-weight:800;color:#0284c7">\${esc(seg.day)} ｜ \${esc(seg.road_name)}</span><span style="font-size:12px;font-weight:800;color:#dc2626">\${esc(seg.distance_km)} km</span></div><div style="font-size:12px;font-weight:800;color:#0f172a;margin-bottom:3px">\${esc(seg.from)} ➔ \${esc(seg.to)}</div>\${(seg.normal_time || seg.festival_time) ? \`<div style="font-size:11px;color:#475569">⏱️ \${seg.normal_time ? "平日 " + esc(seg.normal_time) : ""}\${seg.festival_time ? \` ｜ 节假预计 <b>\${esc(seg.festival_time)}</b>\` : ""}</div>\` : ""}\${seg.bottleneck_note ? \`<div style="font-size:11px;color:#9a3412;margin-top:3px">⚠️ \${esc(seg.bottleneck_note)}</div>\` : ""}</div>\`).join("");
  }
  if (type === "congestion") {
    const cps = (ROUTES_DATA.congestionPoints || []).filter(branchOk);
    if (!cps.length) return \`<div class="empty-state">🚨 当前行程暂无拥堵预警点，祝旅途畅通！</div>\`;
    return cps.map(cp => \`<div class="cong-card" data-id="\${esc(cp.id)}" onclick="openCongestionDetail(this.dataset.id)"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px"><span style="font-size:12px;font-weight:800;color:#991b1b">🚨 \${esc(cp.name)}</span><span style="font-size:10.5px;font-weight:800;background:#fee2e2;color:#991b1b;padding:1.5px 6px;border-radius:4px">\${esc(cp.day)} · \${esc(cp.level)}</span></div>\${cp.peak_hours ? \`<div style="font-size:11px;color:#b91c1c;font-weight:700;margin-bottom:3px">🕒 易堵时段：\${esc(cp.peak_hours)}</div>\` : ""}\${cp.reason ? \`<div style="font-size:11px;color:#334155;line-height:1.45"><b>原因：</b>\${esc(cp.reason)}</div>\` : ""}\${cp.bypass_tip ? \`<div style="font-size:11px;color:#065f46;background:#ecfdf5;padding:4px 6px;border-radius:5px;margin-top:4px">💡 <b>避堵方案：</b>\${esc(cp.bypass_tip)}</div>\` : ""}</div>\`).join("");
  }
  if (type === "all_spots") {
    const vis = SPOTS.filter(branchOk);
    if (!vis.length) return \`<div class="empty-state">📍 暂无地点标记数据</div>\`;
    const groups = new Map();
    ROUTES_DATA.dailyRoutes.forEach(r => { if (!groups.has(r.day)) groups.set(r.day, { title: r.day_title || r.day, sub: r.name, items: [] }); });
    vis.forEach(s => { if (!groups.has(s.day)) groups.set(s.day, { title: s.day_label || s.day, sub: "", items: [] }); groups.get(s.day).items.push(s); });
    let html = "";
    groups.forEach(g => {
      if (!g.items.length) return;
      const chips = g.items.map(s => \`<span class="spot-chip \${getTagClass(s, "chip") || "blue-chip"}" data-id="\${esc(s.id)}" onclick="selectSpot(this.dataset.id)">\${s.stay_tag ? \`<span class="stay-pill-inline">\${esc(s.stay_tag)}</span>\` : ""}\${esc(s.short_name || s.name)}</span>\`).join("");
      html += \`<div class="allspots-day"><div class="allspots-head">\${esc(g.title)}<span>\${esc(g.sub)}</span></div><div class="rc-spots-wrap">\${chips}</div></div>\`;
    });
    return html || \`<div class="empty-state">📍 暂无地点标记数据</div>\`;
  }
  return null;
}

function renderSidebar() {
  document.querySelectorAll(".js-panel-slot").forEach(el => { const h = renderPanelByType(el.getAttribute("data-panel-type")); if (h !== null) el.innerHTML = h; });
}
function switchSidebarTab(n) {
  [1, 2, 3, 4].forEach(i => {
    const b = document.getElementById("tabBtn" + i), p = document.getElementById("sidebarPanel" + i);
    if (b) b.classList.toggle("active", i === n); if (p) p.style.display = i === n ? "block" : "none";
  });
}
function setBranchMode(m) {
  branchMode = m;
  const bA = document.getElementById("btnBranchA"), bB = document.getElementById("btnBranchB"), bBoth = document.getElementById("btnBranchBoth");
  if (bA) bA.className = "b-btn" + (m === "ROUTE_A" ? " active-blue" : "");
  if (bB) bB.className = "b-btn" + (m === "ROUTE_B" ? " active-pink" : "");
  if (bBoth) bBoth.className = "b-btn" + (m === "BOTH" ? " active-both" : "");
  renderSidebar(); renderMap();
}
function computeRouteAndSpotBounds(list) {
  const pts = [];
  list.forEach(r => { (r.paths || []).forEach(p => p.forEach(c => pts.push(c))); (r.spot_ids || []).forEach(id => { const s = SPOTS.find(x => x.id === id); if (s && s.coords) pts.push(s.coords); }); });
  if (!pts.length) return null;
  const lngs = pts.map(p => p[0]), lats = pts.map(p => p[1]);
  const px = Math.max(0.03, (Math.max(...lngs) - Math.min(...lngs)) * 0.08), py = Math.max(0.03, (Math.max(...lats) - Math.min(...lats)) * 0.08);
  return [Math.min(...lngs) - px, Math.min(...lats) - py, Math.max(...lngs) + px, Math.max(...lats) + py];
}
function syncDayPills(k) { document.querySelectorAll(".day-pill").forEach(b => b.classList.toggle("active", b.getAttribute("data-day") === k)); }
function fitBounds(bd) {
  if (!bd) return;
  const [minX, minY, maxX, maxY] = bd, w = mapStage.clientWidth || 800, h = mapStage.clientHeight || 600;
  view.scale = Math.max(2.2, Math.min(36000, Math.min((w * 0.78) / Math.max(0.02, (maxX - minX) * COS_LAT), (h * 0.78) / Math.max(0.02, maxY - minY))));
  view.centerLng = (minX + maxX) / 2; view.centerLat = (minY + maxY) / 2; renderMap();
}
function filterByDay(dayKey) {
  touchMode = null; if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  document.getElementById("detailDrawer").classList.remove("open");
  activeDayFilter = dayKey; selectedRouteId = null; selectedSegmentId = null; selectedSpotId = null;
  syncDayPills(dayKey); renderSidebar();
  if (dayKey === "CORE" || dayKey === "ALL") return fitBounds(REGION_BOUNDS[dayKey] || REGION_BOUNDS.ALL);
  if (dayKey === "HOTELS") {
    const hp = SPOTS.filter(s => isSpotHotel(s) || Boolean(s.stay_tag)).map(s => s.coords).filter(Boolean);
    if (hp.length >= 2) { const xs = hp.map(p => p[0]), ys = hp.map(p => p[1]); return fitBounds([Math.min(...xs) - 0.08, Math.min(...ys) - 0.08, Math.max(...xs) + 0.08, Math.max(...ys) + 0.08]); }
    return fitBounds(REGION_BOUNDS[DEFAULT_OVERVIEW] || REGION_BOUNDS.ALL);
  }
  const b = computeRouteAndSpotBounds(ROUTES_DATA.dailyRoutes.filter(r => isRouteVisible(r) && r.day === dayKey)) || REGION_BOUNDS[dayKey];
  if (b) fitBounds(b); else renderMap();
}
function focusRegion(key) {
  selectedRouteId = null; selectedSegmentId = null;
  activeDayFilter = (key === "CORE" || key === "ALL") ? key : DEFAULT_OVERVIEW;
  syncDayPills(activeDayFilter); renderSidebar();
  if (REGION_BOUNDS[key]) fitBounds(REGION_BOUNDS[key]);
}
function selectRoute(routeId, shouldZoom) {
  touchMode = null; document.getElementById("detailDrawer").classList.remove("open");
  if (selectedRouteId === routeId) { selectedRouteId = null; activeDayFilter = DEFAULT_OVERVIEW; syncDayPills(DEFAULT_OVERVIEW); renderSidebar(); return fitBounds(REGION_BOUNDS[DEFAULT_OVERVIEW] || REGION_BOUNDS.ALL); }
  const r = ROUTES_DATA.dailyRoutes.find(x => x.id === routeId); if (!r) return;
  selectedRouteId = routeId; selectedSegmentId = null; activeDayFilter = r.day; syncDayPills(r.day); renderSidebar();
  if (shouldZoom) { const b = computeRouteAndSpotBounds([r]); if (b) return fitBounds(b); }
  renderMap();
}
function selectSegment(segId) {
  selectedSegmentId = selectedSegmentId === segId ? null : segId; selectedRouteId = null; renderSidebar();
  const seg = selectedSegmentId && (ROUTES_DATA.segmentsOver20km || []).find(s => s.id === selectedSegmentId);
  if (seg && seg.path && seg.path.length) { const xs = seg.path.map(p => p[0]), ys = seg.path.map(p => p[1]); return fitBounds([Math.min(...xs) - 0.03, Math.min(...ys) - 0.03, Math.max(...xs) + 0.03, Math.max(...ys) + 0.03]); }
  renderMap();
}

function selectSpot(spotId) {
  const spot = SPOTS.find(s => s.id === spotId); if (!spot) return;
  selectedSpotId = spotId; view.centerLng = spot.coords[0]; view.centerLat = spot.coords[1];
  if (view.scale < 260) view.scale = 340; renderMap();

  const isHotel = isSpotHotel(spot);
  let badges = \`<span class="d-badge" style="background:#e0f2fe;color:#0369a1">\${esc(spot.day_label || spot.day)}</span>\`;
  if (spot.color_tag === "green") badges += \`<span class="d-badge" style="background:#dcfce7;color:#065f46;border:1px solid #16a34a">🟢 游览景点</span>\`;
  else if (spot.color_tag === "yellow") badges += \`<span class="d-badge" style="background:#fef3c7;color:#92400e;border:1px solid #d97706">🟡 美食打卡</span>\`;
  if (spot.stay_tag) badges += \`<span class="d-badge" style="background:#4338ca;color:#fff">\${esc(spot.stay_tag)}</span>\`;
  else if (isHotel) badges += \`<span class="d-badge" style="background:#4338ca;color:#fff">🏨 已订住宿</span>\`;
  if (spot.price_badge) badges += \`<span class="d-badge" style="background:#f1f5f9;color:#334155">\${esc(spot.price_badge)}</span>\`;
  if (spot.booking_badge) badges += \`<span class="d-badge" style="background:#fef3c7;color:#b45309">\${esc(spot.booking_badge)}</span>\`;

  document.getElementById("drawerBadges").innerHTML = badges;
  document.getElementById("drawerTitle").textContent = spot.name;
  const locs = []; [spot.province, spot.city, spot.district].forEach(p => { if (p && !locs.includes(p)) locs.push(p); });
  const dur = spot.visit_duration ? (isHotel ? "🕒 入住/停留：" : "⏱️ 建议游览：") + spot.visit_duration : "";
  document.getElementById("drawerLoc").textContent = [locs.length ? "📍 " + locs.join(" · ") : "", dur].filter(Boolean).join(" ｜ ");

  const blocks = [];
  if (spot.intro) blocks.push(\`<div class="info-block"><div class="info-block-title">\${isHotel ? "🏨 酒店位置、房型与周边配套" : "📖 景点深度介绍与看点"}</div><div>\${nl2br(spot.intro)}</div></div>\`);
  if (spot.ticket_adult || spot.ticket_child_student || spot.ticket_extra) {
    let fh = \`<div class="info-block"><div class="info-block-title">\${isHotel ? "💳 房价参考与早餐/加床政策" : "💰 门票政策（成人 / 儿童 / 学生 / 老人）"}</div>\`;
    if (spot.ticket_adult) fh += \`<div><b>• \${isHotel ? "房型/房价" : "成人票"}：</b>\${nl2br(spot.ticket_adult)}</div>\`;
    if (spot.ticket_child_student) fh += \`<div style="margin-top:3px"><b>• \${isHotel ? "儿童/早餐政策" : "儿童/学生/老人"}：</b>\${nl2br(spot.ticket_child_student)}</div>\`;
    if (spot.ticket_extra) fh += \`<div style="margin-top:3px;color:#b45309"><b>• 补充说明：</b>\${nl2br(spot.ticket_extra)}</div>\`;
    blocks.push(fh + \`</div>\`);
  }
  if (spot.booking_detail) blocks.push(\`<div class="info-block"><div class="info-block-title">\${isHotel ? "🅿️ 办理入住、退房与停车指南" : "📱 预约放票规则与停车指南"}</div><div>\${nl2br(spot.booking_detail)}</div></div>\`);
  if (spot.doc_note) blocks.push(\`<div class="doc-quote">📝 <b>\${isHotel ? "住宿备注" : "行程备注"}：</b>\${nl2br(spot.doc_note)}</div>\`);
  if (!blocks.length) blocks.push(\`<div class="info-block"><div class="info-block-title">📍 坐标信息</div><div>经纬度：\${spot.coords[0]}, \${spot.coords[1]}</div></div>\`);
  document.getElementById("drawerBody").innerHTML = blocks.join("");
  document.getElementById("detailDrawer").classList.add("open");
}

function openCongestionDetail(cpId) {
  const cp = (ROUTES_DATA.congestionPoints || []).find(x => x.id === cpId); if (!cp) return;
  view.centerLng = cp.coords[0]; view.centerLat = cp.coords[1]; if (view.scale < 220) view.scale = 280; renderMap();
  document.getElementById("drawerBadges").innerHTML = \`<span class="d-badge" style="background:#fee2e2;color:#991b1b">🚨 易堵预警 · \${esc(cp.level)}</span><span class="d-badge" style="background:#f1f5f9;color:#334155">\${esc(cp.day)}</span>\`;
  document.getElementById("drawerTitle").textContent = cp.name;
  document.getElementById("drawerLoc").textContent = cp.peak_hours ? \`🕒 高峰时段：\${cp.peak_hours}\` : "";
  const body = [];
  if (cp.reason) body.push(\`<div class="info-block"><div class="info-block-title">⚠️ 拥堵原因分析</div><div>\${nl2br(cp.reason)}</div></div>\`);
  if (cp.bypass_tip) body.push(\`<div class="info-block" style="background:#ecfdf5;border-color:#a7f3d0"><div class="info-block-title" style="color:#065f46">💡 绕行与错峰实操方案</div><div style="color:#065f46">\${nl2br(cp.bypass_tip)}</div></div>\`);
  document.getElementById("drawerBody").innerHTML = body.join("");
  document.getElementById("detailDrawer").classList.add("open");
}
function closeDetailDrawer() { document.getElementById("detailDrawer").classList.remove("open"); selectedSpotId = null; renderMap(); }

function zoomBy(factor, pivotX, pivotY, fast) {
  const w = mapStage.clientWidth || 800, h = mapStage.clientHeight || 600, px = pivotX !== undefined ? pivotX : w / 2, py = pivotY !== undefined ? pivotY : h / 2;
  const [lng0, lat0] = unproject(px, py);
  view.scale = Math.max(2.2, Math.min(36000, view.scale * factor));
  view.centerLng = lng0 - (px - w / 2) / (COS_LAT * view.scale); view.centerLat = lat0 + (py - h / 2) / view.scale;
  if (fast) { applyLiveTransform(); clearTimeout(wheelTimer); wheelTimer = setTimeout(renderMap, 90); } else renderMap();
}
function forwardTapAt(cx, cy) {
  const r = mapStage.getBoundingClientRect(), px = cx - r.left, py = cy - r.top;
  let best = null;
  for (let i = hitTargets.length - 1; i >= 0; i--) { const h = hitTargets[i]; if (px >= h.l && px <= h.r && py >= h.t && py <= h.b && (!best || h.prio > best.prio)) best = h; }
  if (best && best.act) best.act();
}

let isDragging = false, dragStartX = 0, dragStartY = 0, mouseMoved = false, startLng = 0, startLat = 0;
touchLayer.addEventListener("mousedown", e => { if (e.button === 0) { isDragging = true; mouseMoved = false; dragStartX = e.clientX; dragStartY = e.clientY; startLng = view.centerLng; startLat = view.centerLat; } });
window.addEventListener("mousemove", e => {
  if (!isDragging) return;
  const dx = e.clientX - dragStartX, dy = e.clientY - dragStartY;
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) mouseMoved = true;
  view.centerLng = startLng - dx / (COS_LAT * view.scale); view.centerLat = startLat + dy / view.scale; applyLiveTransform();
});
window.addEventListener("mouseup", e => { if (!isDragging) return; isDragging = false; if (mouseMoved) renderMap(); else forwardTapAt(e.clientX, e.clientY); });
touchLayer.addEventListener("wheel", e => { e.preventDefault(); const r = mapStage.getBoundingClientRect(); zoomBy(e.deltaY < 0 ? 1.22 : 1 / 1.22, e.clientX - r.left, e.clientY - r.top, true); }, { passive: false });

let tStartX = 0, tStartY = 0, tMaxMove = 0, tStartLng = 0, tStartLat = 0, pDist = 0, pScale = 110, pLng = 117.15, pLat = 32.15, lastTap = 0, lastX = 0, lastY = 0;
function initPinch(t0, t1) {
  touchMode = "pinch"; tMaxMove = 999; pDist = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)); pScale = view.scale;
  const r = mapStage.getBoundingClientRect(); [pLng, pLat] = unproject((t0.clientX + t1.clientX) / 2 - r.left, (t0.clientY + t1.clientY) / 2 - r.top);
}
touchLayer.addEventListener("touchstart", e => {
  e.preventDefault();
  if (e.touches.length === 1) { const t = e.touches[0]; touchMode = "pan"; tMaxMove = 0; tStartX = t.clientX; tStartY = t.clientY; tStartLng = view.centerLng; tStartLat = view.centerLat; }
  else if (e.touches.length >= 2) initPinch(e.touches[0], e.touches[1]);
}, { passive: false });
touchLayer.addEventListener("touchmove", e => {
  e.preventDefault();
  if (e.touches.length >= 2) {
    if (touchMode !== "pinch") return initPinch(e.touches[0], e.touches[1]);
    const t0 = e.touches[0], t1 = e.touches[1], dist = Math.max(12, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
    const r = mapStage.getBoundingClientRect(), mx = (t0.clientX + t1.clientX) / 2 - r.left, my = (t0.clientY + t1.clientY) / 2 - r.top;
    view.scale = Math.max(2.2, Math.min(36000, pScale * (dist / pDist)));
    view.centerLng = pLng - (mx - (mapStage.clientWidth || 800) / 2) / (COS_LAT * view.scale);
    view.centerLat = pLat + (my - (mapStage.clientHeight || 600) / 2) / view.scale; applyLiveTransform();
  } else if (touchMode === "pan" && e.touches.length === 1) {
    const t = e.touches[0], dx = t.clientX - tStartX, dy = t.clientY - tStartY, md = Math.hypot(dx, dy);
    if (md > tMaxMove) tMaxMove = md;
    if (md > 2) { view.centerLng = tStartLng - dx / (COS_LAT * view.scale); view.centerLat = tStartLat + dy / view.scale; applyLiveTransform(); }
  }
}, { passive: false });
touchLayer.addEventListener("touchend", e => {
  e.preventDefault();
  if (e.touches.length === 0) {
    const moved = tMaxMove >= 8 || touchMode === "pinch", prev = touchMode; touchMode = null;
    if (moved) renderMap();
    else if (prev === "pan" && e.changedTouches.length) {
      const t = e.changedTouches[0], now = Date.now();
      if (now - lastTap < 300 && Math.hypot(t.clientX - lastX, t.clientY - lastY) < 30) { const r = mapStage.getBoundingClientRect(); zoomBy(1.7, t.clientX - r.left, t.clientY - r.top, false); lastTap = 0; }
      else { lastTap = now; lastX = t.clientX; lastY = t.clientY; forwardTapAt(t.clientX, t.clientY); }
    }
  } else if (e.touches.length === 1) { touchMode = "pan"; tMaxMove = 999; tStartX = e.touches[0].clientX; tStartY = e.touches[0].clientY; tStartLng = view.centerLng; tStartLat = view.centerLat; }
}, { passive: false });
touchLayer.addEventListener("touchcancel", () => { touchMode = null; renderMap(); });
window.addEventListener("resize", () => { updateToggleBtnLabel(); renderMap(); });

updateToggleBtnLabel(); renderSidebar(); filterByDay(activeDayFilter);
</script>`;
  }

  function generateStandaloneHtml(rawProject, options = { sliceData: null, embedProjectJson: true }) {
    const opts = Object.assign({ sliceData: null, embedProjectJson: true }, options || {});
    const importer = (root && root.TravelMapImporter) || (typeof window !== "undefined" && window.TravelMapImporter) || null;
    const project = (importer && typeof importer.normalizeProject === "function") ? importer.normalizeProject(rawProject) : fallbackNormalize(rawProject);

    const geoEngine = (root && root.GeoRoutingEngine) || (typeof window !== "undefined" && window.GeoRoutingEngine) || null;
    if (geoEngine && typeof geoEngine.rebuildSingleDayOfflineSync === "function") {
      (project.days || []).forEach(d => {
        const hasExplicitLegOv = Array.isArray(d.leg_modes) && d.leg_modes.some(m => m && m.mode && m.mode !== "inherit");
        if (hasExplicitLegOv && (!Array.isArray(d.leg_renders) || d.leg_renders.length === 0)) {
          geoEngine.rebuildSingleDayOfflineSync(project, d, 20);
        }
      });
    }
    const rawSlice = opts.sliceData || (geoEngine && typeof geoEngine.sliceGeoDataForProject === "function" ? geoEngine.sliceGeoDataForProject(project) : fallbackSlice(project));
    const fb = fallbackSlice(project);

    const regionBounds = Object.assign({}, fb.regionBounds, (rawSlice && rawSlice.regionBounds) || {}, project.meta.regionBounds || {});
    if (!regionBounds.ALL) regionBounds.ALL = fb.regionBounds.ALL;
    if (!regionBounds.CORE) regionBounds.CORE = regionBounds.ALL;
    const cityPastel = Object.assign({}, fb.cityPastel, (rawSlice && rawSlice.cityPastel) || {}, project.meta.cityPastel || {});

    const hasDistinctCore = Boolean(regionBounds.CORE && regionBounds.ALL && regionBounds.CORE.some((v, i) => Math.abs(Number(v) - Number(regionBounds.ALL[i])) > 0.03));
    const defaultOverview = hasDistinctCore ? "CORE" : "ALL";
    let initialFilter = project.meta.defaultFilter || defaultOverview;
    if (initialFilter === "CORE" && !hasDistinctCore) initialFilter = "ALL";

    const visitedCities = [];
    project.spots.forEach(s => { if (s.city && !visitedCities.includes(s.city)) visitedCities.push(s.city); });
    Object.keys(regionBounds).forEach(k => { if (k !== "CORE" && k !== "ALL" && k !== "WORLD" && k !== "HOTELS" && !/^D\d/i.test(k) && !visitedCities.includes(k)) visitedCities.push(k); });

    const refB = regionBounds[defaultOverview] || regionBounds.ALL || [115, 30, 119, 34];
    const midLat = Math.max(-62, Math.min(62, (Number(refB[1]) + Number(refB[3])) / 2));
    const cosLat = +Math.max(0.42, Math.cos((midLat * Math.PI) / 180)).toFixed(4);

    const geoData = {
      citiesGeo: (rawSlice && rawSlice.citiesGeo) || { type: "FeatureCollection", features: [] },
      countiesGeo: (rawSlice && rawSlice.countiesGeo) || { type: "FeatureCollection", features: [] }
    };
    if (rawSlice && rawSlice.provincesGeo) geoData.provincesGeo = rawSlice.provincesGeo;

    const extra = project.extraLayers || {};
    const routesData = {
      dailyRoutes: project.days, ticketGuide: project.ticketGuide,
      segmentsOver20km: project.segmentsOver20km, congestionPoints: project.congestionPoints,
      roadNetwork: (rawSlice && rawSlice.roadNetwork) || [], railways: (rawSlice && rawSlice.railways) || [],
      scenicParks: (rawSlice && rawSlice.scenicParks) || []
    };
    if (Array.isArray(extra.geoLabels) && extra.geoLabels.length) routesData.geoLabels = extra.geoLabels;
    if (Array.isArray(extra.spurs) && extra.spurs.length) routesData.spurs = extra.spurs;

    const embedProject = Object.assign({}, project);
    delete embedProject.geoSlice;
    const embedTag = opts.embedProjectJson !== false ? `\n<script id="tm-project-source" type="application/json">${safeJsonForScript(embedProject)}</script>` : "";

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<title>${escapeHtml(project.meta.title || project.meta.brandTitle || "自驾旅行攻略地图")}</title>
<style>
  ${buildStyles(safeCssUrl(project.meta.coverImage))}
</style>
</head>
<body>
${buildBodyMarkup(project, regionBounds, hasDistinctCore, initialFilter, visitedCities)}${embedTag}
${buildClientScript({
      geoData, spots: project.spots, routesData, cityPastel,
      waterLines: (rawSlice && rawSlice.waterLines) || [], waterPolygons: (rawSlice && rawSlice.waterPolygons) || [],
      regionBounds, microSpotIds: project.meta.microSpotIds || [], alarmBanner: project.meta.ticketAlarmBanner,
      passwordGate: project.meta.passwordGate, projectId: project.meta.id || "trip",
      defaultBranch: project.meta.defaultBranch || (project.meta.enableBranches ? "BOTH" : "ROUTE_A"),
      initialFilter, defaultOverview, cosLat
    })}
</body>
</html>`;
  }

  function exportProjectJson(rawProject) {
    const importer = (root && root.TravelMapImporter) || (typeof window !== "undefined" && window.TravelMapImporter) || null;
    const clean = Object.assign({}, (importer && typeof importer.normalizeProject === "function") ? importer.normalizeProject(rawProject) : fallbackNormalize(rawProject));
    delete clean.geoSlice;
    return JSON.stringify(clean, null, 2);
  }

  function validateProject(rawProject) {
    const importer = (root && root.TravelMapImporter) || (typeof window !== "undefined" && window.TravelMapImporter) || null;
    const p = (importer && typeof importer.normalizeProject === "function") ? importer.normalizeProject(rawProject) : fallbackNormalize(rawProject);
    const warnings = [];
    if (!p.days.length) warnings.push("当前工程尚未添加每日行程（days）。");
    if (!p.spots.length) warnings.push("当前工程尚未添加任何景点或住宿标记（spots）。");
    return { valid: true, warnings, project: p };
  }

  function triggerDownload(content, filename, mimeType) {
    if (typeof document === "undefined") return;
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const a = Object.assign(document.createElement("a"), { href: url, download: filename });
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  const TravelMapExporter = {
    generateStandaloneHtml, exportProjectJson, validateProject,
    downloadHtml: (html, name) => triggerDownload(html, name || "index.html", "text/html;charset=utf-8"),
    downloadJson: (proj, name) => triggerDownload(exportProjectJson(proj), name || "travel-project.json", "application/json;charset=utf-8"),
    escapeHtml, safeJsonForScript, fallbackSlice
  };

  if (root) root.TravelMapExporter = TravelMapExporter;
  if (typeof module !== "undefined" && module.exports) module.exports = TravelMapExporter;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
