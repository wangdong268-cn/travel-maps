/**
 * StudioApp — Controller & Event Wiring for Travel Map Generator Studio
 * Zero external dependencies · Pinyin IME safe · Live Vector Map sync
 */
(function (root) {
 "use strict";

 const SAVE_KEY = "tm_studio_autosave_v2", AMAP_KEY = "tm_studio_amap_key";
 const COLORS = ["#0284c7", "#2563eb", "#7c3aed", "#059669", "#d97706", "#db2777", "#dc2626", "#0d9488", "#4f46e5", "#ea580c", "#65a30d", "#9333ea"];
 const CATS = { core: ["🔵 主线必去", ""], green: ["🟢 绿底可选", "green"], yellow: ["🟡 黄底美食", "yellow"], pink_route: ["🩷 B线备选", "pink"] };
 const TABS = { daily: "📍每日行程", tickets: "🎫抢票/预约", expenses: "💰费用总览", segments: "📏>20km里程", congestion: "🚨避堵预警", tips: "💡出行贴士", all_spots: "📍全部地点" };
 const TAB_SET = new Set([...Object.values(TABS), "📅 每日行程", "🎫 门票抢票", "💰 费用账单", "🛣️ >20km路段", "🚨 易堵绕行", "💡 出行贴士", "📍 全部地点"]);
 const WKS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
 const SAMPLES = {
  anhui: "# 五一皖南古村3日自驾\nD1 (5.1)：南京 -> 敬亭山（门票50元） -> 中国宣纸文化园（门票60元，需预约） -> 住泾县民宿 ¥460\nD2 (5.2)：泾县 -> 桃岭六道弯 -> 宏村（门票104元） -> 住宏村客栈 ¥580\nD3 (5.3)：宏村 -> 西递（门票104元） -> 屯溪老街（免费） -> 返程",
  shandong: "# 济南泰山曲阜3日游\nD1 (4.3)：北京 -> 趵突泉（门票40元） -> 大明湖 -> 住济南酒店 ¥420\nD2 (4.4)：济南 -> 泰山（门票115元，提前预约） -> 住泰安民宿 ¥480\nD3 (4.5)：泰安 -> 曲阜三孔（门票140元，需预约） -> 返程",
  ganqing: "# 敦煌张掖4日环线\nD1 (7.10)：西宁 -> 青海湖（门票90元） -> 茶卡盐湖（门票60元） -> 住德令哈酒店 ¥380\nD2 (7.11)：德令哈 -> 水上雅丹（门票120元） -> 住敦煌酒店 ¥520\nD3 (7.12)：莫高窟（门票238元，需预约） -> 鸣沙山月牙泉（门票110元） -> 住敦煌酒店 ¥520\nD4 (7.13)：敦煌 -> 张掖七彩丹霞（门票93元） -> 住张掖酒店 ¥360",
  sea: "# 新马泰·巴厘岛跨国海岛5日游\nD1 (2.5)：樟宜机场 -> 鱼尾狮公园 -> 滨海湾花园（门票260元，需预约） -> 住滨海湾金沙酒店 ¥2600\nD2 (2.6)：圣淘沙环球影城（门票430元，提前预约） -> 牛车水 -> 住滨海湾金沙酒店 ¥2600\nD3 (2.7)：新加坡 ✈️ SQ106 直飞吉隆坡 -> 粉红清真寺 -> 吉隆坡双子塔（门票150元） -> 住吉隆坡市中心酒店 ¥780\nD4 (2.8)：吉隆坡 ✈️ AK1920 直飞普吉岛 -> 芭东海滩 -> 神仙半岛 -> 住芭东海景酒店 ¥680\nD5 (2.9)：普吉岛 ✈️ FD3002 飞曼谷 -> 曼谷大皇宫（门票110元） -> 郑王庙 -> 素万那普机场返程",
  world: "# 日本关东·富士山·关西新干线6日游\nD1 (4.1)：北京 ✈️ NH962 直飞东京羽田机场 -> 浅草寺 -> 东京塔（门票JP¥1200） -> 住新宿酒店 ¥950\nD2 (4.2)：东京 -> 镰仓高校前 -> 河口湖富士山全景 -> 住箱根芦之湖温泉酒店 ¥1680\nD3 (4.3)：新干线前往京都 -> 伏见稻荷大社 -> 清水寺（门票JP¥500） -> 住京都酒店 ¥920\nD4 (4.4)：京都 -> 奈良公园 -> 大阪城 -> 道顿堀 -> 住大阪心斋桥酒店 ¥880\nD5 (4.5)：日本环球影城USJ（门票JP¥8600，提前预约） -> 住大阪心斋桥酒店 ¥880\nD6 (4.6)：大阪关西机场 ✈️ NH979 返程北京"
 };

 const $ = id => document.getElementById(id);
 const qs = (s, r = document) => r.querySelector(s);
 const qsa = (s, r = document) => Array.from(r.querySelectorAll(s));
 const qAttr = (a, v) => qsa(`[${a}]`).find(e => e.getAttribute(a) === String(v));
 const on = (el, ev, fn) => el && el.addEventListener(ev, fn);
 const modal = (id, open) => $(id)?.classList.toggle("open", Boolean(open));
 const GE = () => root.GeoRoutingEngine, IM = () => root.TravelMapImporter, EX = () => root.TravelMapExporter, SP = () => root.StudioPanels;
 const esc = s => (SP() ? SP().esc(s) : String(s ?? ""));
 const isH = s => Boolean(SP() ? SP().isHotelSpot(s) : (s && (s.is_hotel || s.color_tag === "hotel" || s.category === "stay")));
 const extractDateNote = (day, dayTitle, dateNote) => SP()?.extractDateNote ? SP().extractDateNote(day, dayTitle, dateNote) : String(dateNote ?? "");
 const composeDayTitle = (day, dateNote) => SP()?.composeDayTitle ? SP().composeDayTitle(day, dateNote) : String(day || "D1");
 const formatDaySub = d => SP()?.formatDaySub ? SP().formatDaySub(d) : `🚗 ${(d.spot_ids || []).length} 站${d.total_km ? " · " + d.total_km : ""}`;
 const clone = o => JSON.parse(JSON.stringify(o));
 const uid = p => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
 const byId = (xs, id) => (xs || []).find(x => String(x.id) === String(id));
 const rmId = (xs, id) => (xs || []).filter(x => String(x.id) !== String(id));

 const ui = {
  amapKey: "", expandedDayId: null, expandedSpotId: null, spotDayFilter: "ALL", spotCatFilter: "ALL",
  pickingTarget: null, isRouting: false, routeStatusText: "", exportFilename: "", customName: false
 };
 let P = null, step = 1, xlsxBuf = null, xlsxName = "", xlsxRes = null, mapCtrl = null, syncT = null, confirmCb = null;
 const locMap = new Map();

 function toast(msg, type = "success") {
  const st = $("toastStack"); if (!st) return;
  const el = Object.assign(document.createElement("div"), { className: "toast-item " + type, textContent: msg });
  st.appendChild(el); setTimeout(() => el.remove(), 2400);
 }

 function askConfirm(title, message, okLabel, onOk) {
  confirmCb = typeof onOk === "function" ? onOk : null;
  if ($("confirmModalTitle")) $("confirmModalTitle").textContent = title || "⚠️ 请确认清空操作";
  if ($("confirmModalMessage")) $("confirmModalMessage").textContent = message || "确定要清空当前内容吗？此操作不可撤销。";
  if ($("btnOkConfirmModal")) $("btnOkConfirmModal").textContent = okLabel || "确认清空";
  modal("confirmModal", 1);
 }

 function closeConfirm() {
  confirmCb = null;
  modal("confirmModal", 0);
 }

 function hasProjectData(proj) {
  if (!proj) return false;
  const m = proj.meta || {}, ex = proj.expenses || {};
  return Boolean(
   (proj.days || []).length || (proj.spots || []).length || (proj.segmentsOver20km || []).length ||
   (proj.ticketGuide || []).length || (proj.congestionPoints || []).length || (proj.tips || []).length ||
   (m.ticketAlarmBanner?.items || []).length || (ex.categories || []).length || (ex.daily || []).length ||
   Object.keys(ex.fxRates || {}).length ||
   Number(ex.total) || m.brandTitle || m.title || m.startDate || m.coverImage || m.travelers || m.subtitle
  );
 }

 function requestNewBlank() {
  const doReset = () => {
   const blank = root.BUILTIN_PRESETS ? root.BUILTIN_PRESETS.createBlankProject() : { meta: { title: "", brandTitle: "" }, days: [], spots: [] };
   blank.meta.id = uid("blank");
   loadProj(blank, "🧹 已新建空模板", false);
  };
  if (!hasProjectData(P)) return doReset();
  askConfirm(
   "🧹 确认新建空模板",
   "确定要清空当前已填写的全部行程、酒店、景点、路线与预算数据，重置为全新的空模板吗？此操作不可撤销。",
   "确认清空并新建",
   doReset
  );
 }

 function save() {
  if (!P) return;
  try { const s = Object.assign({}, P); delete s.geoSlice; localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (_) {}
  const pl = $("autosaveStatus"); if (pl) { pl.className = "autosave-pill saved"; pl.textContent = "✓ 已自动保存"; }
 }

 function syncLater(fitView = false) {
  const pl = $("autosaveStatus"); if (pl) { pl.className = "autosave-pill saving"; pl.textContent = "⏳ 保存中..."; }
  clearTimeout(syncT); syncT = setTimeout(() => { save(); mapCtrl?.setProject(P, { fitView }); }, 140);
 }

 function expName() {
  if (ui.customName && ui.exportFilename) return ui.exportFilename;
  const t = (P?.meta?.brandTitle || "旅行攻略地图").replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, "").replace(/[\\/:*?"<>|\s]+/g, "_");
  return (t || "travel_map") + ".html";
 }

 function badges() {
  const sp = P?.spots || [], h = sp.filter(isH).length;
  const g = (P?.ticketGuide || []).length + (P?.congestionPoints || []).length + (P?.tips || []).length;
  [["badgeCountDays", (P?.days || []).length], ["badgeCountHotels", h], ["badgeCountSpots", sp.length - h], ["badgeCountSegments", (P?.segmentsOver20km || []).length], ["badgeCountGuides", g]]
   .forEach(([id, n]) => { const e = $(id); if (e) e.textContent = String(n); });
 }

 function render() {
  if (!SP() || !P) return;
  qsa("#stepTabsNav .step-tab-btn").forEach(b => b.classList.toggle("active", +b.dataset.step === step));
  for (let i = 1; i <= 7; i++) {
   const pn = $("stepPanel" + i); if (!pn) continue;
   pn.classList.toggle("active", i === step);
   if (i === step) {
    if (!ui.customName) ui.exportFilename = expName();
    pn.innerHTML = SP()["renderStep" + i](P, ui);
   }
  }
  badges();
 }

 const goto = n => { step = Math.max(1, Math.min(7, +n || 1)); render(); };
 const sync = (rerender = true) => { if (rerender) render(); mapCtrl?.setProject(P); save(); };

 function loadProj(raw, msg, autoOff) {
  const norm = IM() ? IM().normalizeProject(raw) : raw;
  if (!norm.meta.id) norm.meta.id = uid("tm");
  if (autoOff && GE() && !(norm.days || []).some(d => (d.paths || []).some(x => x?.length >= 2))) GE().rebuildAllRoutesOfflineSync(norm, 20);
  P = norm;
  Object.assign(ui, { expandedDayId: norm.days?.[0]?.id || null, expandedSpotId: null, spotDayFilter: "ALL", spotCatFilter: "ALL", pickingTarget: null, customName: false });
  ui.exportFilename = expName();
  mapCtrl?.cancelPickLocation(); mapCtrl?.setProject(P, { fitView: true });
  render(); save(); if (msg) toast(msg);
 }

 // 1. IME-Safe In-Place Mutations
 function setPath(o, path, v) {
  const ks = path.split("."); let c = o;
  for (let i = 0; i < ks.length - 1; i++) c = (c[ks[i]] && typeof c[ks[i]] === "object") ? c[ks[i]] : (c[ks[i]] = {});
  c[ks[ks.length - 1]] = v;
 }

 function updPill(el, c) {
  const p = el.closest("[data-locator]")?.querySelector(".locator-coord-pill");
  if (p && c?.length >= 2) p.textContent = `${(+c[0]).toFixed(4)}, ${(+c[1]).toFixed(4)}`;
 }

 function updSpotDom(s) {
  const c = qAttr("data-spot-card", s.id); if (!c) return;
  const b = qs(".entity-badge", c), t = qs(".entity-title", c), sub = qs(".entity-subtitle", c);
  if (t) t.textContent = s.name || "未命名";
  if (isH(s)) {
   if (b) { b.className = "entity-badge hotel"; b.textContent = s.stay_tag || ("🏨 " + s.day + "住宿"); }
   if (sub) sub.textContent = `${s.city || "未填城市"} ${s.price_badge ? "· " + s.price_badge : ""}`;
  } else {
   const cm = CATS[s.color_tag] || CATS.core;
   if (b) { b.className = "entity-badge" + (cm[1] ? " " + cm[1] : ""); b.textContent = `${s.day} · ${cm[0]}`; }
   if (sub) sub.textContent = `${s.city || ""} · 🎫 ${s.price_badge || "免费"}`;
  }
 }

 function updDayDom(d) {
  const c = qAttr("data-day-card", d.id); if (!c) return;
  const b = qs(".entity-badge", c), t = qs(".entity-title", c), sub = qs(".entity-subtitle", c);
  if (b) { b.textContent = d.day || "D1"; b.style.background = d.color || "#0284c7"; }
  if (t) t.textContent = `${d.day_title || d.day} · ${d.name || "待填写行程"}`;
  if (sub) sub.textContent = formatDaySub(d);
 }

 function updExpBar() {
  const bar = qs("#stepPanel7 .expense-bar-preview"), exp = P?.expenses; if (!bar || !exp) return;
  const cs = exp.categories || [], base = Math.max(+exp.total || 0, cs.reduce((a, c) => a + (+c.amount || 0), 0), 1);
  bar.innerHTML = cs.map(c => `<span style="width:${Math.max(2, ((+c.amount || 0) / base) * 100).toFixed(1)}%;background:${esc(c.color || "#0284c7")}"></span>`).join("");
 }

 function ensureTabs() {
  const m = P.meta || (P.meta = {}), fb = ["daily", "tickets", "segments", "congestion"];
  if (!Array.isArray(m.sidebarTabs)) m.sidebarTabs = [];
  while (m.sidebarTabs.length < 4) { const i = m.sidebarTabs.length; m.sidebarTabs.push({ id: "tab_" + (i + 1), type: fb[i], label: TABS[fb[i]] }); }
  return m.sidebarTabs;
 }

 const ensureAlarm = () => { const b = P.meta.ticketAlarmBanner || (P.meta.ticketAlarmBanner = { enabled: true, title: "⏰ 核心抢票日历闹钟", items: [] }); b.enabled = true; b.items = b.items || []; return b; };
 const fxTable = () => SP()?.FX_DEFAULTS || IM()?.FX_DEFAULTS || { CNY: { code: "CNY", name: "人民币", sym: "¥", rate: 1 } };
 const fxRateOf = (exp, code) => {
  const c = String(code || "CNY").toUpperCase();
  if (c === "CNY") return 1;
  return Number(exp?.fxRates?.[c]) || fxTable()[c]?.rate || 1;
 };
 const fmtMoney = n => SP()?.fmtMoney ? SP().fmtMoney(n) : (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
 const ensureExp = () => {
  const e = P.expenses || (P.expenses = { enabled: true, panelTitle: "费用总览", currencyUnit: "元", baseCurrency: "CNY", fxRates: {}, categories: [], daily: [] });
  e.categories = e.categories || [];
  e.daily = e.daily || [];
  e.baseCurrency = e.baseCurrency || "CNY";
  e.fxRates = (e.fxRates && typeof e.fxRates === "object") ? e.fxRates : {};
  return e;
 };

 function onBind(el, isChg) {
  const bind = el.dataset.bind; if (!bind || !P) return;
  const val = el.type === "checkbox" ? Boolean(el.checked) : (el.type === "number" ? (el.value === "" ? 0 : +el.value) : el.value);
  setPath(P, bind, val);
   if (bind === "meta.coverImage") {
    const th = qs("#stepPanel1 .cover-thumb"), safeBg = String(val || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/[\r\n]/g, "");
    if (th) { th.style.backgroundImage = safeBg ? `url('${safeBg}')` : ""; th.textContent = safeBg ? "" : "无封面"; }
   } else if (bind === "expenses.total") updExpBar();
  else if (bind === "meta.brandTitle" && !ui.customName) ui.exportFilename = expName();

  if (isChg && ["meta.enableBranches", "meta.passwordGate.enabled", "meta.ticketAlarmBanner.enabled", "expenses.enabled"].includes(bind)) {
   render(); mapCtrl?.setProject(P); mapCtrl?.renderDayPills(); return save();
  }
  if (isChg && (bind === "meta.branchLabels.a" || bind === "meta.branchLabels.b")) mapCtrl?.renderDayPills();
  syncLater();
 }

 function onEntity(el, isChg) {
  const ds = el.dataset, ent = ds.entity, f = ds.field;
  if (!ent || !f || !P) return;
  const val = el.type === "checkbox" ? Boolean(el.checked) : el.value;

  if (ent === "spot") {
   const s = byId(P.spots, ds.id); if (!s) return;
   if (!Array.isArray(s.coords)) s.coords = [116.4074, 39.9042];
   const wasH = isH(s);
   if (f === "lng" || f === "lat") { if (val !== "" && Number.isFinite(+val)) s.coords[f === "lng" ? 0 : 1] = +val; updPill(el, s.coords); }
   else if (f === "color_tag") { s.color_tag = val; s.is_hotel = val === "hotel"; s.category = s.is_hotel ? "stay" : (val === "yellow" ? "food" : "scenic"); }
   else {
    s[f] = val;
    if (f === "day") s.day_label = (P.days || []).find(d => d.day === val)?.day_title || val;
    else if (f === "price_badge") s.is_paid = Boolean(val && !/^(免费|0元|出发|到达|路过|—|-)$/.test(val.trim()));
    else if (f === "booking_badge") s.need_booking = Boolean(val && !/^(免预约|无需预约|—|-)$/.test(val.trim()));
   }
   updSpotDom(s); badges();
   if (isChg && (wasH !== isH(s) || (f === "day" && ui.spotDayFilter !== "ALL") || (f === "color_tag" && ui.spotCatFilter !== "ALL"))) render();
  } else if (ent === "day") {
   const d = byId(P.days, ds.id); if (!d) return;
   if (f === "date_note") {
    d.date_note = val;
    d.day_title = composeDayTitle(d.day, val);
    (P.spots || []).forEach(s => { if (s.day === d.day) s.day_label = d.day_title; });
    updDayDom(d);
   } else if (f === "day") {
    const oldCode = d.day, note = extractDateNote(oldCode, d.day_title, d.date_note);
    d.day = val;
    d.date_note = note;
    d.day_title = composeDayTitle(d.day, note);
    updDayDom(d);
    if (isChg) mapCtrl?.renderDayPills();
   } else if (f === "transport_mode") {
    d.transport_mode = val;
    d.dash = val === "flight" ? "9,6" : (val === "train" ? "5,5" : (val === "ferry" ? "3,5" : null));
    d.color = val === "flight" ? "#7c3aed" : (val === "train" ? "#ea580c" : (val === "ferry" ? "#0891b2" : "#0284c7"));
    const sw = qAttr("data-day-card", d.id)?.querySelector('input[type="color"][data-field="color"]');
    if (sw) sw.value = d.color;
    if (isChg && GE()?.rebuildDayRouteOfflineSync) GE().rebuildDayRouteOfflineSync(P, d, 20);
    updDayDom(d);
    if (isChg) { render(); syncLater(); return; }
   } else {
    d[f] = f === "dash" ? (val || null) : val;
    if (f === "color" && Array.isArray(d.leg_renders) && d.leg_renders.length) {
     const distinct = new Set(d.leg_renders.map(l => l.mode || "drive"));
     d.leg_renders.forEach(lr => {
      if ((distinct.size <= 1 && lr.mode === (d.transport_mode || "drive")) || (lr.mode === "drive" && (d.transport_mode || "drive") === "drive")) {
       lr.color = val;
      }
     });
    } else if (f === "transport_no" && Array.isArray(d.leg_renders) && d.leg_renders.length) {
     const lms = Array.isArray(d.leg_modes) ? d.leg_modes : [];
     d.leg_renders.forEach(lr => {
      if (lr.mode === (d.transport_mode || "drive")) {
       const ov = lms.find(m => m && String(m.from_id) === String(lr.from_id) && String(m.to_id) === String(lr.to_id));
       if (!ov || !ov.mode || ov.mode === "inherit") lr.transport_no = String(val || "").trim();
      }
     });
    }
    updDayDom(d);
    if (isChg && f === "branch") mapCtrl?.renderDayPills();
   }
  } else if (ent === "dayLeg") {
   const d = byId(P.days, ds.dayId); if (!d) return;
   const lms = Array.isArray(d.leg_modes) ? d.leg_modes : (d.leg_modes = []);
   const fId = String(ds.fromId || ""), tId = String(ds.toId || ""), lIdx = +ds.legIdx || 0;
   let ov = lms.find(m => m && String(m.from_id) === fId && String(m.to_id) === tId);
   if (!ov && lms[lIdx] && (!lms[lIdx].from_id || !lms[lIdx].to_id)) {
    ov = lms[lIdx]; ov.from_id = fId; ov.to_id = tId;
   }
   if (!ov) {
    ov = { from_id: fId, to_id: tId, mode: "inherit", transport_no: "" };
    lms.push(ov);
   }
   if (f === "mode") {
    ov.mode = val;
    if (isChg) {
     if (GE()?.rebuildDayRouteOfflineSync) GE().rebuildDayRouteOfflineSync(P, d, 20);
     else if (GE()?.rebuildAllRoutesOfflineSync) GE().rebuildAllRoutesOfflineSync(P, 20);
     updDayDom(d);
     render();
     syncLater();
     return;
    }
   } else if (f === "transport_no") {
    ov.transport_no = val;
    if (Array.isArray(d.leg_renders)) {
     const lr = d.leg_renders.find(x => x && String(x.from_id) === fId && String(x.to_id) === tId) || d.leg_renders[lIdx];
     if (lr) lr.transport_no = String(val || "").trim();
    }
    updDayDom(d);
    syncLater();
    return;
   }
  } else if (ent === "segment") {
   const sg = byId(P.segmentsOver20km, ds.id); if (!sg) return;
   sg[f] = f === "distance_km" ? (+val || 0) : val;
   const hdr = qs(".section-card-title > span:first-child", qAttr("data-segment-card", sg.id) || document.body);
   if (hdr && qAttr("data-segment-card", sg.id)) hdr.innerHTML = `<span class="entity-badge">${esc(sg.day)}</span> ${esc(sg.from)} → ${esc(sg.to)} (${+sg.distance_km || 0}km)`;
  } else if (ent === "ticket") {
   const tg = byId(P.ticketGuide, ds.id); if (!tg) return;
   if (f === "urgent") tg.urgent = Boolean(val);
   else if (f === "price") tg.price = tg.adult = val;
   else if (f === "release_rule") tg.release_rule = tg.advance_rule = val;
   else tg[f] = val;
  } else if (ent === "congestion") {
   const cp = byId(P.congestionPoints, ds.id); if (!cp) return;
   if (!Array.isArray(cp.coords)) cp.coords = [116.4074, 39.9042];
   if (f === "lng" || f === "lat") { if (val !== "" && Number.isFinite(+val)) cp.coords[f === "lng" ? 0 : 1] = +val; updPill(el, cp.coords); }
   else if (f === "level") cp.level = cp.risk_level = val;
   else if (f === "reason") cp.reason = cp.cause = val;
   else if (f === "bypass_tip") cp.bypass_tip = cp.bypass_advice = val;
   else cp[f] = val;
   const bdg = el.closest("div[style*='border-radius:7px']")?.querySelector(".entity-badge.danger");
   if (bdg) bdg.textContent = `${cp.day} · ${cp.name}`;
  } else if (ent === "tip") {
   const tp = byId(P.tips, ds.id); if (tp) tp[f] = val;
  } else if (ent === "sidebarTab") {
   const idx = +ds.idx, tab = ensureTabs()[idx]; if (!tab) return;
   if (f === "type") {
    const def = !tab.label || TAB_SET.has(tab.label.trim());
    tab.type = val;
    if (def && TABS[val]) { tab.label = TABS[val]; const inp = qs(`input[data-entity="sidebarTab"][data-idx="${idx}"][data-field="label"]`); if (inp) inp.value = tab.label; }
   } else tab.label = val;
  } else if (ent === "cityPastel") {
   const c = ds.city; if (!c) return;
   const pm = P.meta.cityPastel || (P.meta.cityPastel = {});
   if (!pm[c]) { const ins = el.closest(".color-picker-wrap")?.querySelectorAll("input[type='color']") || []; pm[c] = { fill: ins[0]?.value || "#dbeafe", stroke: ins[1]?.value || "#3b82f6" }; }
   pm[c][f] = val; if (P.geoSlice?.cityPastel) P.geoSlice.cityPastel[c] = Object.assign({}, pm[c]);
  } else if (ent === "alarmItem") {
   ensureAlarm().items[+ds.idx] = val;
  } else if (ent === "fxRate") {
   const exp = ensureExp(), code = String(ds.code || "").toUpperCase(), r = +val;
   if (code && r > 0 && Number.isFinite(r)) {
    exp.fxRates[code] = r;
    const hEl = qAttr("data-fx-row", code)?.querySelector(".fx-rate-hint");
    if (hEl) hEl.textContent = SP()?.fxSmallUnitHint ? SP().fxSmallUnitHint(code, r) : "";
    exp.categories.forEach((c, idx) => {
     if (String(c.currency || "CNY").toUpperCase() === code) {
      c.amount = +((+(c.origAmount != null ? c.origAmount : c.amount) || 0) * r).toFixed(2);
      const pill = qAttr("data-fx-pill", "cat_" + idx);
      if (pill) pill.textContent = "≈ ¥" + fmtMoney(c.amount);
     }
    });
    exp.daily.forEach((row, idx) => {
     if (String(row.currency || "CNY").toUpperCase() === code) {
      row.amount = +((+(row.origAmount != null ? row.origAmount : row.amount) || 0) * r).toFixed(2);
      const pill = qAttr("data-fx-pill", "daily_" + idx);
      if (pill) pill.textContent = "≈ ¥" + fmtMoney(row.amount);
     }
    });
    const cSum = exp.categories.reduce((a, c) => a + (+c.amount || 0), 0);
    const dSum = exp.daily.reduce((a, row) => a + (+row.amount || 0), 0);
    if (cSum > 0 || dSum > 0) {
     exp.total = +((cSum > 0 ? cSum : dSum).toFixed(2));
     const totInp = qs('#stepPanel7 input[data-bind="expenses.total"]');
     if (totInp) totInp.value = String(exp.total);
     exp.categories.forEach(c => { c.percent = exp.total > 0 ? +(((+c.amount || 0) / exp.total) * 100).toFixed(1) : 0; });
    }
    updExpBar();
   }
  } else if (ent === "expenseCat") {
   const exp = ensureExp(), idx = +ds.idx, c = exp.categories[idx];
   if (c) {
    if (f === "currency") {
     const nextCur = String(val || "CNY").toUpperCase();
     c.currency = nextCur;
     if (nextCur !== "CNY") {
      if (!exp.fxRates[nextCur]) exp.fxRates[nextCur] = fxTable()[nextCur]?.rate || 1;
      if (!(c.origAmount > 0) && c.amount > 0) c.origAmount = c.amount;
      c.amount = +((+c.origAmount || 0) * fxRateOf(exp, nextCur)).toFixed(2);
     } else {
      c.origAmount = +c.amount || 0;
     }
     updExpBar();
     if (isChg) { render(); syncLater(); return; }
    } else if (f === "origAmount") {
     c.origAmount = +val || 0;
     c.amount = +(c.origAmount * fxRateOf(exp, c.currency)).toFixed(2);
     const pill = qAttr("data-fx-pill", "cat_" + idx);
     if (pill) pill.textContent = "≈ ¥" + fmtMoney(c.amount);
     updExpBar();
    } else if (f === "amount") {
     c.amount = +val || 0;
     if (!c.currency || c.currency === "CNY") c.origAmount = c.amount;
     updExpBar();
    } else if (f === "percent") {
     c.percent = val === "" ? null : +val;
    } else {
     c[f] = val;
     if (f === "color") updExpBar();
    }
   }
  } else if (ent === "expenseDaily") {
   const exp = ensureExp(), idx = +ds.idx, r = exp.daily[idx];
   if (r) {
    if (f === "currency") {
     const nextCur = String(val || "CNY").toUpperCase();
     r.currency = nextCur;
     if (nextCur !== "CNY") {
      if (!exp.fxRates[nextCur]) exp.fxRates[nextCur] = fxTable()[nextCur]?.rate || 1;
      if (!(r.origAmount > 0) && r.amount > 0) r.origAmount = r.amount;
      r.amount = +((+r.origAmount || 0) * fxRateOf(exp, nextCur)).toFixed(2);
     } else {
      r.origAmount = +r.amount || 0;
     }
     if (isChg) { render(); syncLater(); return; }
    } else if (f === "origAmount") {
     r.origAmount = +val || 0;
     r.amount = +(r.origAmount * fxRateOf(exp, r.currency)).toFixed(2);
     const pill = qAttr("data-fx-pill", "daily_" + idx);
     if (pill) pill.textContent = "≈ ¥" + fmtMoney(r.amount);
    } else if (f === "amount") {
     r.amount = +val || 0;
     if (!r.currency || r.currency === "CNY") r.origAmount = r.amount;
    } else {
     r[f] = val;
    }
   }
  }
  syncLater();
 }

 // 2. Locator & Domain Helpers
 const locTgt = (tp, id) => !P ? null : byId(tp === "congestion" ? P.congestionPoints : P.spots, id);
 const ctxCities = t => { const cs = t?.city ? [t.city] : []; (P?.spots || []).forEach(s => { if (s.city && !cs.includes(s.city)) cs.push(s.city); }); return cs; };

 function showDrop(tp, id, hits, wait) {
  const drop = $(`locDrop_${tp}_${id}`); if (!drop) return;
  const key = `${tp}:${id}`;
  if (wait) { drop.innerHTML = `<div class="field-hint" style="padding:8px;">${esc(wait)}</div>`; drop.style.display = "block"; return; }
  locMap.set(key, hits || []);
  drop.innerHTML = hits?.length ? hits.map((h, i) => {
   const cls = /高德/.test(h.source) ? "amap" : (/OSM/.test(h.source) ? "osm" : "offline");
   const sub = [h.province, h.city, h.district].filter(Boolean).join(" · ") || h.typeLabel || "";
   return `<button type="button" class="geo-result-item" data-act="select-geo-hit" data-loc-key="${esc(key)}" data-hit-idx="${i}"><div class="geo-res-main"><div class="geo-res-name">${esc(h.name)}</div><div class="geo-res-sub">${esc(sub)} (${(+h.coords[0]).toFixed(4)}, ${(+h.coords[1]).toFixed(4)})</div></div><span class="geo-source-tag ${cls}">${esc(h.source || "离线")}</span></button>`;
  }).join("") : `<div class="field-hint" style="padding:8px;">无匹配，可点「🔎 在线搜」或地图选点</div>`;
  drop.style.display = "block";
 }

 function setCoords(tp, t, coords, info, pan = true) {
  t.coords = [+coords[0], +coords[1]];
  const g = info || (tp === "spot" && GE() ? GE().reverseGeocodeOffline(t.coords[0], t.coords[1]) : {});
  if (tp === "spot") {
   if (g.province) t.province = g.province; if (g.city) t.city = g.city; if (g.district) t.district = g.district;
   if (g.name && (!t.name || /^(未命名|新景点|新酒店)/.test(t.name))) t.name = g.name;
   if (g.name && (!t.short_name || /^(未命名|新景点|新酒店)/.test(t.short_name))) t.short_name = g.short_name || g.name.slice(0, 12);
   if (!t.price_badge && g.price_badge && !isH(t)) t.price_badge = g.price_badge;
   if (!t.intro && g.intro) t.intro = g.intro;
  } else if (g.name && (!t.name || /^易堵点|^拥堵/.test(t.name))) t.name = g.name;
  sync(true);
  if (pan) { if (tp === "spot") mapCtrl?.focusSpot(t.id); else mapCtrl?.focusCoords(t.coords, 280); }
 }

 function nextDay() {
  const ds = P.days || [];
  if (!ds.length) return "D1";
  const used = new Set();
  let hasD0 = false;
  ds.forEach(d => {
   const m = /^D(\d+)$/i.exec(String(d.day || "").trim());
   if (m) { const n = +m[1]; used.add(n); if (n === 0) hasD0 = true; }
  });
  let k = hasD0 ? 0 : 1;
  while (used.has(k)) k++;
  return "D" + k;
 }

 function renumberDays() {
  const ds = P.days || [];
  if (!ds.length) return;
  const startIdx = /^D0$/i.test(String(ds[0].day || "").trim()) ? 0 : 1;
  const mapOldNew = new Map();
  ds.forEach((d, i) => {
   const oldCode = d.day, nextCode = "D" + (startIdx + i);
   const note = extractDateNote(oldCode, d.day_title, d.date_note);
   if (oldCode && oldCode !== nextCode) mapOldNew.set(oldCode, nextCode);
   d.day = nextCode;
   d.date_note = note;
   d.day_title = composeDayTitle(nextCode, note);
  });
  if (mapOldNew.size) {
   const titleMap = new Map(ds.map(d => [d.day, d.day_title]));
   (P.spots || []).forEach(s => {
    if (mapOldNew.has(s.day)) {
     const oc = s.day, nc = mapOldNew.get(oc);
     s.day = nc;
     s.day_label = titleMap.get(nc) || (s.day_label ? s.day_label.replace(new RegExp("^" + oc + "\\b"), nc) : nc);
     if (s.stay_tag) s.stay_tag = s.stay_tag.replace(oc, nc);
    }
   });
   (P.segmentsOver20km || []).forEach(sg => { if (mapOldNew.has(sg.day)) sg.day = mapOldNew.get(sg.day); });
   (P.ticketGuide || []).forEach(tg => { if (mapOldNew.has(tg.day)) tg.day = mapOldNew.get(tg.day); });
   (P.congestionPoints || []).forEach(cp => { if (mapOldNew.has(cp.day)) cp.day = mapOldNew.get(cp.day); });
   (P.expenses?.daily || []).forEach(r => { if (mapOldNew.has(r.day)) r.day = mapOldNew.get(r.day); });
  }
  sync(true); mapCtrl?.renderDayPills(); toast(`🔢 已按顺序重排为 ${ds[0].day}~${ds[ds.length - 1].day}`);
 }
 function nearCoords(dc) {
  const sp = P.spots || [], same = sp.filter(s => s.day === dc && Array.isArray(s.coords));
  const ref = same.length ? same[same.length - 1].coords : sp[sp.length - 1]?.coords;
  if (Array.isArray(ref)) return [+(ref[0] + 0.025).toFixed(4), +(ref[1] - 0.018).toFixed(4)];
  return mapCtrl?.view ? [+mapCtrl.view.centerLng.toFixed(4), +mapCtrl.view.centerLat.toFixed(4)] : [118.1667, 30.0833];
 }

 function createSpot(kind, dc) {
  const dCode = dc || P.days?.[0]?.day || "D1", md = (P.days || []).find(d => d.day === dCode);
  const h = kind === "hotel", c = nearCoords(dCode), rev = GE()?.reverseGeocodeOffline(c[0], c[1]) || {};
  const tag = h ? "hotel" : (ui.spotCatFilter !== "ALL" ? ui.spotCatFilter : "core");
  const sp = {
   id: uid(h ? dCode + "_H" : dCode + "_S"), seq: P.spots.length + 1, day: dCode, day_label: md?.day_title || dCode,
   branch: md?.branch || "MAIN", category: h ? "stay" : (tag === "yellow" ? "food" : "scenic"), is_hotel: h, color_tag: tag,
   stay_tag: h ? `🏨 ${dCode}住宿` : "", name: h ? `新酒店 (${dCode})` : `新景点 (${dCode})`, short_name: h ? `${dCode}酒店` : `${dCode}景点`,
   province: rev.province || "", city: rev.city || "", district: rev.district || "", coords: c, visit_duration: h ? "1晚" : "1.5h",
   intro: "", is_paid: false, price_badge: h ? "待填房价" : "免费", ticket_adult: "", ticket_child_student: "", ticket_extra: "",
   need_booking: h, booking_badge: h ? "待预订" : "免预约", booking_detail: "", doc_note: "", is_place: true, priority: h ? 1 : 3
  };
  P.spots.push(sp); if (md && !(md.spot_ids || (md.spot_ids = [])).includes(sp.id)) md.spot_ids.push(sp.id);
  return sp;
 }

 function jumpSpot(id, focus = true) {
  const s = byId(P.spots, id); if (!s) return;
  if (!isH(s)) {
   if (ui.spotDayFilter !== "ALL" && ui.spotDayFilter !== s.day) ui.spotDayFilter = "ALL";
   if (ui.spotCatFilter !== "ALL" && ui.spotCatFilter !== s.color_tag) ui.spotCatFilter = "ALL";
  }
  ui.expandedSpotId = s.id; goto(isH(s) ? 3 : 4);
  requestAnimationFrame(() => qAttr("data-spot-card", s.id)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  if (focus) mapCtrl?.focusSpot(s.id);
 }

 function delSpot(id) {
  P.spots = rmId(P.spots, id);
  (P.days || []).forEach(d => {
   if (d.spot_ids && d.spot_ids.some(x => String(x) === String(id))) {
    d.spot_ids = d.spot_ids.filter(x => String(x) !== String(id));
    if (GE()?.rebuildDayRouteOfflineSync) GE().rebuildDayRouteOfflineSync(P, d, 20);
   }
  });
  if (ui.expandedSpotId === id) ui.expandedSpotId = null;
  sync(true); toast("🗑️ 已移除地点");
 }

 function autoDates() {
  const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(String(P.meta?.startDate || "").trim());
  if (!m) return toast("⚠️ 请先选择出发日期", "warn");
  const base = new Date(+m[1], +m[2] - 1, +m[3]), ds = P.days || []; if (!ds.length) return;
  const bNum = +(/^D(\d+)/i.exec(ds[0].day || "")?.[1] ?? 1); let last = "";
  ds.forEach((d, i) => {
   const dayCode = d.day || ("D" + (i + 1));
   const dm = /^D(\d+)/i.exec(dayCode), dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + (dm ? +dm[1] - bNum : i));
   d.day = dayCode;
   d.date_note = `${dt.getMonth() + 1}.${dt.getDate()} ${WKS[dt.getDay()]}`;
   d.day_title = composeDayTitle(dayCode, d.date_note);
   last = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
   (P.spots || []).filter(s => s.day === d.day).forEach(s => { s.day_label = d.day_title; });
  });
  if (last) P.meta.endDate = last;
  render(); save(); toast(`📅 已推算 ${ds.length} 天日期`);
 }

 function recalcExpenses() {
  const exp = ensureExp();
  exp.categories.forEach(c => {
   const cur = String(c.currency || "CNY").toUpperCase();
   if (cur !== "CNY") {
    const rate = fxRateOf(exp, cur);
    exp.fxRates[cur] = rate;
    const orig = c.origAmount != null ? (+c.origAmount || 0) : (+c.amount || 0);
    c.origAmount = orig;
    c.amount = +(orig * rate).toFixed(2);
   } else {
    c.currency = "CNY";
    c.origAmount = +c.amount || 0;
   }
  });
  exp.daily.forEach(r => {
   const cur = String(r.currency || "CNY").toUpperCase();
   if (cur !== "CNY") {
    const rate = fxRateOf(exp, cur);
    exp.fxRates[cur] = rate;
    const orig = r.origAmount != null ? (+r.origAmount || 0) : (+r.amount || 0);
    r.origAmount = orig;
    r.amount = +(orig * rate).toFixed(2);
   } else {
    r.currency = "CNY";
    r.origAmount = +r.amount || 0;
   }
  });

  let cSum = exp.categories.reduce((a, c) => a + (+c.amount || 0), 0), dSum = exp.daily.reduce((a, r) => a + (+r.amount || 0), 0);
  if (!cSum && !dSum) {
   const catAcc = {
    stay: { name: "住宿", color: "#4338ca", cny: 0, orig: 0, curSet: new Set() },
    tkt: { name: "门票", color: "#059669", cny: 0, orig: 0, curSet: new Set() },
    food: { name: "餐饮", color: "#d97706", cny: 0, orig: 0, curSet: new Set() }
   };
   const byD = new Map();
   const parseFn = IM()?.parseCurrencyAmount;
   (P.spots || []).forEach(s => {
    const rawBadge = String(s.price_badge || "");
    const parsed = parseFn
     ? parseFn(rawBadge)
     : (() => { const n = +(/[¥￥]?\s*(\d+(?:\.\d+)?)/.exec(rawBadge.replace(/,/g, ""))?.[1] || 0); return n > 0 ? { currency: "CNY", origAmount: n, cnyAmount: n } : null; })();
    if (!parsed || !(parsed.origAmount > 0)) return;
    const code = parsed.currency || "CNY";
    const rate = code !== "CNY" ? fxRateOf(exp, code) : 1;
    if (code !== "CNY") exp.fxRates[code] = rate;
    const cny = +(parsed.origAmount * rate).toFixed(2);
    const bucket = isH(s) ? catAcc.stay : ((s.color_tag === "yellow" || s.category === "food") ? catAcc.food : catAcc.tkt);
    bucket.cny = +(bucket.cny + cny).toFixed(2);
    bucket.orig = +(bucket.orig + parsed.origAmount).toFixed(2);
    bucket.curSet.add(code);
    const dEnt = byD.get(s.day) || { cny: 0, orig: 0, curSet: new Set() };
    dEnt.cny = +(dEnt.cny + cny).toFixed(2);
    dEnt.orig = +(dEnt.orig + parsed.origAmount).toFixed(2);
    dEnt.curSet.add(code);
    byD.set(s.day, dEnt);
   });
   const totalScanned = catAcc.stay.cny + catAcc.tkt.cny + catAcc.food.cny;
   if (totalScanned > 0) {
    exp.categories = [catAcc.stay, catAcc.tkt, catAcc.food].filter(x => x.cny > 0).map(x => {
     const singleCur = x.curSet.size === 1 ? Array.from(x.curSet)[0] : "CNY";
     return {
      name: x.name,
      amount: x.cny,
      origAmount: singleCur !== "CNY" ? x.orig : x.cny,
      currency: singleCur,
      percent: 0,
      color: x.color
     };
    });
    exp.daily = (P.days || []).map(d => {
     const dEnt = byD.get(d.day);
     if (!dEnt || !(dEnt.cny > 0)) return null;
     const singleCur = dEnt.curSet.size === 1 ? Array.from(dEnt.curSet)[0] : "CNY";
     return {
      day: d.day,
      date: extractDateNote(d.day, d.day_title, d.date_note),
      route: d.name || "",
      amount: dEnt.cny,
      origAmount: singleCur !== "CNY" ? dEnt.orig : dEnt.cny,
      currency: singleCur
     };
    }).filter(Boolean);
    cSum = +(totalScanned.toFixed(2));
   }
  }
  const tot = +((cSum > 0 ? cSum : dSum).toFixed(2));
  exp.total = tot; if (tot > 0) exp.enabled = true;
  exp.categories.forEach(c => { c.percent = tot > 0 ? +(((+c.amount || 0) / tot) * 100).toFixed(1) : 0; });
  render(); save(); toast(`💰 账单折算合计 ¥${fmtMoney(tot)}`);
 }

 async function rebuildRoutes(mode) {
  if (!GE() || ui.isRouting) return;
  if (mode === "offline") {
   GE().rebuildAllRoutesOfflineSync(P, 20);
   ui.routeStatusText = `✅ 离线重算完成（${(P.segmentsOver20km || []).length} 条 >20km 路段）`;
   sync(true); return toast("⚡ 纯离线高速轨迹已重算");
  }
  ui.isRouting = true; ui.routeStatusText = "⏳ 正在规划真实高速/国道轨迹..."; render();
  try {
   await GE().rebuildAllRoutesAndSegments(P, {
    mode: "auto", thresholdKm: 20, overwriteStats: true,
    onProgress: pr => { ui.routeStatusText = `⏳ 规划 ${pr.day || ""} (${pr.completed}/${pr.total})...`; const h = qs("#stepPanel5 .section-card .field-hint"); if (h) h.textContent = ui.routeStatusText; }
   });
   ui.routeStatusText = `✅ 规划完成：共 ${(P.segmentsOver20km || []).length} 条 >20km 路段`;
   toast("🛣️ 全程轨迹与里程已更新");
  } catch (_) {
   GE().rebuildAllRoutesOfflineSync(P, 20);
   ui.routeStatusText = "⚠️ 在线受限，已回退离线高速网";
  } finally { ui.isRouting = false; sync(true); }
 }

 const buildHtml = () => EX().generateStandaloneHtml(P, { embedProjectJson: true });
 function openPreview() {
  try {
   const html = buildHtml(), kb = (new Blob([html]).size / 1024).toFixed(0);
   if ($("previewSizeBadge")) $("previewSizeBadge").textContent = `零外部依赖单文件 · 约 ${kb} KB`;
   if ($("previewIframe")) $("previewIframe").srcdoc = html;
   modal("previewModal", 1);
  } catch (e) { toast("预览失败：" + e.message, "error"); }
 }
 function openExport() {
  const fn = expName(); ui.exportFilename = fn;
  $("exportModalBody").innerHTML = `<p class="field-hint" style="margin-bottom:10px;">打包为<b>零依赖单文件 HTML</b>，支持离线打开与无损二次导入。</p>${SP()?.renderHealthChecklist(P) || ""}<div class="field" style="margin-top:12px;"><div class="field-label">导出文件名</div><input type="text" class="inp" id="modalExportFilenameInp" value="${esc(fn)}" /></div>`;
  modal("exportModal", 1);
 }
 function dlHtml() {
  const v = $("modalExportFilenameInp")?.value.trim(); if (v) { ui.exportFilename = v; ui.customName = true; }
  let fn = expName(); if (!/\.html?$/i.test(fn)) fn += ".html";
  EX().downloadHtml(buildHtml(), fn); modal("exportModal", 0); toast(`🚀 已下载 ${fn}`);
 }
 const saveJson = () => { const fn = expName().replace(/\.html?$/i, "") + ".json"; EX().downloadJson(P, fn); toast(`💾 已保存 ${fn}`); };

 // 3. Action Dispatch Table
 const ACTS = {
  "goto-step": (_, ds) => goto(ds.step),
  "new-blank-template": requestNewBlank,
  "open-xlsx-modal": () => modal("xlsxImportModal", 1),
  "open-smart-modal": () => modal("smartImportModal", 1),
  "auto-calc-dates": autoDates,
  "upload-cover-img": () => $("coverImgInput").click(),
  "clear-cover-img": () => {
   if (!P.meta.coverImage) return;
   askConfirm("🖼️ 确认清除背景封面", "确定要清除当前已设置的背景封面图吗？", "确认清除", () => { P.meta.coverImage = ""; render(); save(); toast("已清除封面图"); });
  },
  "clear-basic": () => askConfirm("🗑️ 确认清空基础与外观信息", "确定要清空标题、日期、出行成员、副标题、封面图、密码锁及城市自定义配色吗？", "确认清空", () => {
   Object.assign(P.meta, { title: "", brandTitle: "", subtitle: "", seasonTag: "", startDate: "", endDate: "", travelers: "", coverImage: "", enableBranches: false, cityPastel: {}, passwordGate: { enabled: false, password: "", title: "", ttlHours: 8 } });
   if (P.geoSlice) P.geoSlice.cityPastel = {};
   sync(true); mapCtrl?.renderDayPills(); toast("🗑️ 已清空基础与外观信息");
  }),
  "reset-city-pastel": () => askConfirm("🎨 确认清空自定义城市配色", "确定要清空所有自定义城市颜色并恢复默认配色吗？", "确认清空", () => {
   P.meta.cityPastel = {}; if (P.geoSlice) P.geoSlice.cityPastel = {}; sync(true); toast("🎨 已重置城市配色");
  }),

  "add-day": () => {
   const c = nextDay();
   const d = {
    id: uid(c), day: c, date_note: "", day_title: c, name: "", branch: "MAIN",
    color: COLORS[P.days.length % COLORS.length], dash: null,
    transport_mode: "drive", transport_no: "", transport_detail: "",
    leg_modes: [], leg_renders: [],
    total_km: "", normal_time: "", festival_time: "", highway_path: "",
    route_order_desc: "", congestion_summary: "", spot_ids: [], paths: [], bbox: null
   };
   P.days.push(d); ui.expandedDayId = d.id; sync(true); mapCtrl?.renderDayPills();
  },
  "renumber-days": renumberDays,
  "clear-days": () => {
   if (!(P.days || []).length) return;
   askConfirm("🗑️ 确认清空全部行程", `确定要清空全部 ${P.days.length} 天行程吗？清空后再次点击「+ 新增一天行程」将自动从 D1 重新开始排序。`, "确认清空行程", () => {
    P.days = []; ui.expandedDayId = null; sync(true); mapCtrl?.renderDayPills(); toast("🗑️ 已清空全部每日行程");
   });
  },
  "clear-day-spots": (_, ds) => {
   const d = byId(P.days, ds.dayId); if (!d || !(d.spot_ids || []).length) return;
   askConfirm("🗑️ 确认清空当天串联站点", `确定要清空【${d.day_title || d.day}】已串联的 ${d.spot_ids.length} 个站点吗？（不会删除地点库中的酒店或景点本身）`, "确认清空", () => {
    d.spot_ids = []; d.paths = []; d.leg_modes = []; d.leg_renders = []; sync(true); toast(`🗑️ 已清空 ${d.day} 串联站点`);
   });
  },
  "toggle-day": (_, ds) => { ui.expandedDayId = ui.expandedDayId === ds.id ? null : ds.id; render(); },
  "move-day": (_, ds) => { const i = P.days.findIndex(d => String(d.id) === String(ds.id)), j = i + (+ds.dir || 0); if (i >= 0 && j >= 0 && j < P.days.length) { [P.days[i], P.days[j]] = [P.days[j], P.days[i]]; sync(true); mapCtrl?.renderDayPills(); } },
  "dup-day": (_, ds) => {
   const i = P.days.findIndex(d => String(d.id) === String(ds.id)); if (i < 0) return;
   const src = P.days[i], c = nextDay(), note = extractDateNote(src.day, src.day_title, src.date_note);
   const cp = Object.assign(clone(src), { id: uid(c), day: c, date_note: note, day_title: composeDayTitle(c, note) });
   P.days.splice(i + 1, 0, cp); ui.expandedDayId = cp.id; sync(true); mapCtrl?.renderDayPills(); toast(`📋 已复制为 ${c}`);
  },
  "focus-day": (_, ds) => { const d = byId(P.days, ds.id); if (d) mapCtrl?.focusDay(d.day); },
  "del-day": (_, ds) => { P.days = rmId(P.days, ds.id); if (ui.expandedDayId === ds.id) ui.expandedDayId = P.days[0]?.id || null; sync(true); mapCtrl?.renderDayPills(); toast("🗑️ 已删除该天行程"); },
  "autogen-day-desc": (_, ds) => {
   const d = byId(P.days, ds.id); if (!d) return;
   const sm = new Map((P.spots || []).map(s => [String(s.id), s])), txt = (d.spot_ids || []).map(id => sm.get(String(id))).filter(Boolean).map(s => `${isH(s) ? "🏨" : "📍"}${s.short_name || s.name}`).join(" → ");
   if (!txt) return toast("当天无串联地点", "warn");
   d.route_order_desc = txt; if (!d.name || /新增行程|未命名|第1天行程/.test(d.name)) d.name = txt;
   render(); save(); toast("✨ 已生成串联文案");
  },
  "jump-spot": (_, ds) => jumpSpot(ds.id, true),
  "move-day-spot": (_, ds) => { const d = byId(P.days, ds.dayId), i = +ds.idx, j = i + (+ds.dir || 0); if (d?.spot_ids && i >= 0 && j >= 0 && j < d.spot_ids.length) { [d.spot_ids[i], d.spot_ids[j]] = [d.spot_ids[j], d.spot_ids[i]]; if (GE()?.rebuildDayRouteOfflineSync) GE().rebuildDayRouteOfflineSync(P, d, 20); render(); syncLater(); } },
  "remove-day-spot": (_, ds) => { const d = byId(P.days, ds.dayId); if (d?.spot_ids) { d.spot_ids.splice(+ds.idx, 1); if (GE()?.rebuildDayRouteOfflineSync) GE().rebuildDayRouteOfflineSync(P, d, 20); render(); syncLater(); } },
  "append-existing-spot": (_, ds) => { const d = byId(P.days, ds.dayId), sid = qAttr("data-day-add-select", ds.dayId)?.value; if (!d || !sid) return toast("请先选择地点", "warn"); if (!(d.spot_ids || (d.spot_ids = [])).includes(sid)) d.spot_ids.push(sid); if (GE()?.rebuildDayRouteOfflineSync) GE().rebuildDayRouteOfflineSync(P, d, 20); render(); syncLater(); },
  "prepend-prev-hotel": (_, ds) => {
   const i = P.days.findIndex(x => String(x.id) === String(ds.dayId)); if (i <= 0) return;
   const prev = P.days[i - 1], cur = P.days[i], sm = new Map((P.spots || []).map(s => [String(s.id), s]));
   const h = (prev.spot_ids || []).map(id => sm.get(String(id))).filter(isH).slice(-1)[0] || (P.spots || []).filter(s => s.day === prev.day && isH(s)).slice(-1)[0];
   if (!h) return toast(`未找到 ${prev.day} 住宿`, "warn");
   cur.spot_ids = [h.id, ...(cur.spot_ids || []).filter(id => String(id) !== String(h.id))];
   if (GE()?.rebuildDayRouteOfflineSync) GE().rebuildDayRouteOfflineSync(P, cur, 20);
   render(); syncLater(); toast(`🔗 已从【${h.short_name || h.name}】出发`);
  },
  "create-spot-in-day": (_, ds) => { const d = byId(P.days, ds.dayId); if (!d) return; const sp = createSpot(ds.kind === "hotel" ? "hotel" : "spot", d.day); mapCtrl?.setProject(P); save(); jumpSpot(sp.id, true); },

  "add-hotel": () => { const sp = createSpot("hotel", P.days?.[0]?.day || "D1"); ui.expandedSpotId = sp.id; sync(true); mapCtrl?.focusSpot(sp.id); toast("🏨 已新增酒店"); },
  "clear-hotels": () => {
   const hs = (P.spots || []).filter(isH); if (!hs.length) return;
   askConfirm("🗑️ 确认清空全部已订酒店", `确定要清空全部 ${hs.length} 处已订酒店/住宿点吗？各天行程中关联的酒店站点也将同步移除。`, "确认清空酒店", () => {
    const hIds = new Set(hs.map(s => String(s.id)));
    P.spots = (P.spots || []).filter(s => !hIds.has(String(s.id)));
    (P.days || []).forEach(d => { if (d.spot_ids) d.spot_ids = d.spot_ids.filter(id => !hIds.has(String(id))); });
    if (GE()?.rebuildAllRoutesOfflineSync) GE().rebuildAllRoutesOfflineSync(P, 20);
    if (ui.expandedSpotId && hIds.has(String(ui.expandedSpotId))) ui.expandedSpotId = null;
    sync(true); toast("🗑️ 已清空全部酒店");
   });
  },
  "add-spot": () => { const sp = createSpot("spot", ui.spotDayFilter !== "ALL" ? ui.spotDayFilter : (P.days?.[0]?.day || "D1")); ui.expandedSpotId = sp.id; sync(true); mapCtrl?.focusSpot(sp.id); toast("📍 已新增景点"); },
  "clear-spots": () => {
   const ss = (P.spots || []).filter(s => !isH(s)); if (!ss.length) return;
   askConfirm("🗑️ 确认清空全部景点与美食", `确定要清空全部 ${ss.length} 处景点与美食打卡点吗？各天行程中关联的景点也将同步移除。`, "确认清空景点", () => {
    const sIds = new Set(ss.map(s => String(s.id)));
    P.spots = (P.spots || []).filter(s => !sIds.has(String(s.id)));
    (P.days || []).forEach(d => { if (d.spot_ids) d.spot_ids = d.spot_ids.filter(id => !sIds.has(String(id))); });
    if (GE()?.rebuildAllRoutesOfflineSync) GE().rebuildAllRoutesOfflineSync(P, 20);
    if (ui.expandedSpotId && sIds.has(String(ui.expandedSpotId))) ui.expandedSpotId = null;
    ui.spotDayFilter = "ALL"; ui.spotCatFilter = "ALL";
    sync(true); toast("🗑️ 已清空全部景点与美食");
   });
  },
  "toggle-spot": (_, ds) => { ui.expandedSpotId = ui.expandedSpotId === ds.id ? null : ds.id; render(); if (ui.expandedSpotId) mapCtrl?.selectSpot(ds.id, { pan: false, notify: false }); },
  "focus-spot": (_, ds) => mapCtrl?.focusSpot(ds.id),
  "del-spot": (_, ds) => delSpot(ds.id),
  "filter-spot-day": (_, ds) => { ui.spotDayFilter = ds.val || "ALL"; render(); },
  "filter-spot-cat": (_, ds) => { ui.spotCatFilter = ds.val || "ALL"; render(); },
  "sync-spot-ticket": (_, ds) => {
   const s = byId(P.spots, ds.id); if (!s) return;
   let tg = (P.ticketGuide || (P.ticketGuide = [])).find(t => String(t.spot_id) === String(s.id) || t.name === s.name);
   const rule = s.booking_detail || s.booking_badge || "提前线上预约";
   if (!tg) { tg = { id: uid("TG"), spot_id: s.id, urgent: true, channel: "官方公众号 / 小程序", example: "" }; P.ticketGuide.push(tg); }
   Object.assign(tg, { day: s.day, name: s.name, price: s.price_badge || s.ticket_adult || "免费", adult: s.ticket_adult || s.price_badge || "免费", child_student: s.ticket_child_student || tg.child_student || "", release_rule: rule, advance_rule: rule, tips: s.doc_note || tg.tips || "" });
   const tabs = ensureTabs(); if (!tabs.some(t => t.type === "tickets")) tabs[1] = { id: "tab_2", type: "tickets", label: TABS.tickets };
   badges(); save(); toast(`🎫 已同步【${s.short_name || s.name}】到抢票清单`);
  },

  "select-geo-hit": (_, ds) => {
   const [tp, id] = String(ds.locKey).split(":"), h = (locMap.get(ds.locKey) || [])[+ds.hitIdx], t = locTgt(tp, id);
   if (h?.coords && t) { setCoords(tp, t, h.coords, h, true); toast(`📍 已定位至【${h.name}】`); }
  },
  "online-search": async (_, ds) => {
   const tp = ds.targetType, id = ds.id, t = locTgt(tp, id);
   const q = qAttr("data-loc-search", `${tp}:${id}`)?.value.trim() || t?.name || "";
   if (!q) return toast("请输入搜索词", "warn");
   showDrop(tp, id, [], "🔎 正在检索离线与在线 POI...");
   showDrop(tp, id, GE() ? await GE().searchHybrid(q, { amapKey: ui.amapKey, city: t?.city, contextCities: ctxCities(t), limit: 10 }) : []);
  },
  "pick-map": (_, ds) => {
   const tp = ds.targetType, id = ds.id, k = `${tp}:${id}`;
   if (ui.pickingTarget === k) { ui.pickingTarget = null; mapCtrl?.cancelPickLocation(); return render(); }
   const t = locTgt(tp, id); if (!t || !mapCtrl) return;
   ui.pickingTarget = k; render();
   mapCtrl.startPickLocation(t.name || id, res => { ui.pickingTarget = null; setCoords(tp, t, res.coords, res, false); toast(`🎯 已拾取 (${res.coords[0].toFixed(4)}, ${res.coords[1].toFixed(4)})`); });
  },
  "apply-coord-paste": (_, ds) => {
   const tp = ds.targetType, id = ds.id, k = `${tp}:${id}`, t = locTgt(tp, id);
   const res = GE()?.parseCoordInput(qAttr("data-loc-paste", k)?.value || "", qAttr("data-loc-crs", k)?.value || "GCJ02");
   if (!res || !t) return toast("⚠️ 未识别有效经纬度", "warn");
   setCoords(tp, t, res.coords, null, true); toast(`✅ 坐标已写入${res.swapped ? "（自动调换纬经）" : ""}`);
  },

  "rebuild-routes-auto": () => rebuildRoutes("auto"),
  "rebuild-routes-offline": () => rebuildRoutes("offline"),
  "clear-route-paths": () => askConfirm("🗑️ 确认清空路线轨迹", "确定要清空所有每日行程已计算的路线折线与自动里程数据吗？", "确认清空轨迹", () => {
   (P.days || []).forEach(d => { d.paths = []; d.leg_renders = []; d.total_km = ""; d.normal_time = ""; d.festival_time = ""; });
   ui.routeStatusText = "已清空路线轨迹。"; sync(true); toast("🗑️ 已清空全部路线轨迹");
  }),
  "clear-segments": () => {
   if (!(P.segmentsOver20km || []).length) return;
   askConfirm("🗑️ 确认清空全部长途路段", `确定要清空全部 ${P.segmentsOver20km.length} 条 >20km 长途路段吗？`, "确认清空路段", () => {
    P.segmentsOver20km = []; if (mapCtrl) mapCtrl.selectedSegmentId = null; sync(true); toast("🗑️ 已清空全部 >20km 路段");
   });
  },
  "add-segment": () => { const c = nearCoords("D1"); P.segmentsOver20km.push({ id: uid("SEG"), day: P.days?.[0]?.day || "D1", branch: "MAIN", from: "起点", to: "终点", from_coords: c, to_coords: c, mid_coords: c, distance_km: 35, road_name: "高速/国道", normal_time: "约 0.5h", festival_time: "约 0.7h", congestion_risk: "低", bottleneck_note: "", path: [] }); render(); syncLater(); },
  "focus-segment": (_, ds) => { const sg = byId(P.segmentsOver20km, ds.id); if (!sg || !mapCtrl) return; mapCtrl.selectedSegmentId = sg.id; if (sg.path?.length >= 2 && GE()) mapCtrl.fitBounds(GE().computeBounds(sg.path, 0.2)); else if (sg.mid_coords) mapCtrl.focusCoords(sg.mid_coords, 220); },
  "del-segment": (_, ds) => { P.segmentsOver20km = rmId(P.segmentsOver20km, ds.id); if (mapCtrl?.selectedSegmentId === ds.id) mapCtrl.selectedSegmentId = null; render(); syncLater(); },

  "clear-all-guides": () => askConfirm("🗑️ 确认清空本页全部指南", "确定要清空本页全部抢票闹钟提醒、抢票清单、易堵预警点与出行贴士吗？", "确认全部清空", () => {
   if (P.meta.ticketAlarmBanner) { P.meta.ticketAlarmBanner.items = []; P.meta.ticketAlarmBanner.enabled = false; }
   P.ticketGuide = []; P.congestionPoints = []; P.tips = []; sync(true); toast("🗑️ 已清空抢票/避堵/贴士全部内容");
  }),
  "clear-alarms": () => askConfirm("🗑️ 确认清空抢票提醒条目", `确定要清空全部 ${(P.meta.ticketAlarmBanner?.items || []).length} 条抢票闹钟提醒吗？`, "确认清空", () => {
   if (P.meta.ticketAlarmBanner) P.meta.ticketAlarmBanner.items = []; render(); save(); toast("🗑️ 已清空抢票提醒");
  }),
  "clear-tickets": () => askConfirm("🗑️ 确认清空抢票清单", `确定要清空全部 ${(P.ticketGuide || []).length} 项抢票预约卡片吗？`, "确认清空", () => {
   P.ticketGuide = []; render(); save(); toast("🗑️ 已清空抢票清单");
  }),
  "clear-congestions": () => askConfirm("🗑️ 确认清空易堵预警点", `确定要清空全部 ${(P.congestionPoints || []).length} 处易堵预警点吗？`, "确认清空", () => {
   P.congestionPoints = []; sync(true); toast("🗑️ 已清空全部易堵预警点");
  }),
  "clear-tips": () => askConfirm("🗑️ 确认清空出行贴士", `确定要清空全部 ${(P.tips || []).length} 条出行贴士吗？`, "确认清空", () => {
   P.tips = []; render(); save(); toast("🗑️ 已清空全部出行贴士");
  }),
  "calc-ticket-alarm": () => {
   const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec($("calcPlayDate")?.value || ""); if (!m) return toast("⚠️ 请选择游玩日期", "warn");
   const adv = Math.max(0, +($("calcAdvanceDays")?.value ?? 7)), rel = ($("calcReleaseTime")?.value || "08:00").trim(), nm = ($("calcSpotName")?.value || "").trim() || "重点景区";
   const pd = new Date(+m[1], +m[2] - 1, +m[3]), bd = new Date(pd.getFullYear(), pd.getMonth(), pd.getDate() - adv);
   ensureAlarm().items.push(`🔔 ${bd.getMonth() + 1}月${bd.getDate()}日(${WKS[bd.getDay()]}) ${rel} 开抢【${nm}】（游览日 ${pd.getMonth() + 1}月${pd.getDate()}日，提前${adv}天放票）`);
   render(); save(); toast("⏰ 已加入抢票闹钟");
  },
  "add-alarm-item": () => { ensureAlarm().items.push("🔔 新增抢票/预约提醒"); render(); save(); },
  "del-alarm-item": (_, ds) => { P.meta.ticketAlarmBanner?.items?.splice(+ds.idx, 1); render(); save(); },
  "add-ticket": () => { P.ticketGuide.push({ id: uid("TG"), spot_id: "", urgent: true, day: P.days?.[0]?.day || "D1", name: "新抢票景点", price: "¥60", adult: "¥60", child_student: "半价", release_rule: "提前7天 08:00 放票", advance_rule: "提前7天 08:00 放票", channel: "官方公众号", example: "", tips: "" }); render(); save(); },
  "del-ticket": (_, ds) => { P.ticketGuide = rmId(P.ticketGuide, ds.id); render(); save(); },
  "add-congestion": () => { const c = nearCoords("D1"); P.congestionPoints.push({ id: uid("CONG"), day: P.days?.[0]?.day || "D1", branch: "MAIN", name: "易堵点", road: "高速出口", coords: c, level: "高峰易缓行", risk_level: "高峰易缓行", peak_hours: "09:00-11:30", reason: "车流汇入", cause: "车流汇入", bypass_tip: "错峰或绕行省道", bypass_advice: "错峰或绕行省道" }); render(); syncLater(); },
  "focus-congestion": (_, ds) => { const cp = byId(P.congestionPoints, ds.id); if (cp) mapCtrl?.focusCoords(cp.coords, 280); },
  "del-congestion": (_, ds) => { P.congestionPoints = rmId(P.congestionPoints, ds.id); render(); syncLater(); },
  "add-tip": () => { P.tips.push({ id: uid("TIP"), num: String((P.tips || []).length + 1).padStart(2, "0"), title: "出行贴士", content: "" }); render(); save(); },
  "del-tip": (_, ds) => { P.tips = rmId(P.tips, ds.id); render(); save(); },

  "clear-expenses": () => askConfirm("🗑️ 确认清空预算账单", "确定要清空全部预算分类支出、每日花费明细并将总额归零吗？", "确认清空账单", () => {
   P.expenses = { enabled: false, panelTitle: "费用总览", label: "TOTAL · 费用合计", total: 0, currencyUnit: "元", baseCurrency: "CNY", fxRates: {}, note: "", categories: [], daily: [], footnote: "" };
   render(); save(); toast("🗑️ 已清空预算账单");
  }),
  "recalc-expenses": recalcExpenses,
  "add-fx-rate": () => {
   const exp = ensureExp();
   const code = String($("selAddFxCurrency")?.value || "EUR").toUpperCase();
   const def = fxTable()[code];
   if (!code || code === "CNY") return;
   if (!exp.fxRates[code]) exp.fxRates[code] = def ? def.rate : 1;
   exp.enabled = true;
   render(); save();
   toast(`💱 已添加 ${code} (${def ? def.name : code}) 汇率：${exp.fxRates[code]}`);
  },
  "del-fx-rate": (_, ds) => {
   const exp = ensureExp(), code = String(ds.code || "").toUpperCase();
   if (!code) return;
   delete exp.fxRates[code];
   exp.categories.forEach(c => { if (c.currency === code) { c.currency = "CNY"; c.origAmount = c.amount; } });
   exp.daily.forEach(r => { if (r.currency === code) { r.currency = "CNY"; r.origAmount = r.amount; } });
   render(); save(); toast(`🗑️ 已移除 ${code} 汇率`);
  },
  "add-expense-cat": () => { const e = ensureExp(); e.enabled = true; e.categories.push({ name: "新分类", amount: 0, origAmount: 0, currency: "CNY", percent: 0, color: COLORS[e.categories.length % COLORS.length] }); render(); save(); },
  "del-expense-cat": (_, ds) => { ensureExp().categories.splice(+ds.idx, 1); render(); save(); },
  "add-expense-daily": () => { const e = ensureExp(); e.enabled = true; e.daily.push({ day: "D" + (e.daily.length + 1), date: "", route: "", amount: 0, origAmount: 0, currency: "CNY" }); render(); save(); },
  "del-expense-daily": (_, ds) => { ensureExp().daily.splice(+ds.idx, 1); render(); save(); },
  "open-preview": openPreview,
  "export-html": openExport,
  "save-json": saveJson
 };

 // 4. Importers, Cover Resize & UI Events
 function repHtml(r, xlsx) {
  const u = (r.unmatchedNames || []).slice(0, 8);
  return `<div class="health-item ok" style="display:block;line-height:1.6;"><b>✅ 解析成功${r.title ? "：《" + esc(r.title) + "》" : ""}</b><br/>识别 <b>${r.daysCount}</b> 天 · <b>${r.spotsCount}</b> 处节点（住宿 <b>${r.hotelsCount || 0}</b>${xlsx ? `、美食 <b>${r.foodCount || 0}</b>` : ""}）${r.totalExpense ? ` · 合计 <b>¥${r.totalExpense}</b>` : ""} · 坐标匹配 <b>${r.matchedCoordsCount}</b> 处${u.length ? `<div class="field-hint" style="margin-top:4px;color:#92400e;">⚠️ 待微调：${esc(u.join("、"))}</div>` : ""}</div>`;
 }

 async function previewXlsx(sheetIdx) {
  if (!xlsxBuf || !root.TravelXlsxParser) return;
  try {
   const res = await root.TravelXlsxParser.parseXlsxToProject(xlsxBuf, { fileName: xlsxName, sheetIndex: sheetIdx != null ? +sheetIdx : undefined, geoEngine: GE() });
   xlsxRes = res;
   const sh = res.report.sheetsList || [], row = $("xlsxSheetRow"), sel = $("xlsxSheetSelect");
   if (row && sel && sh.length) { row.style.display = "flex"; sel.innerHTML = sh.map(s => `<option value="${s.index}"${s.name === res.report.sheetName ? " selected" : ""}>${esc(s.name)} (${s.rowCount}行)</option>`).join(""); }
   const box = $("xlsxReportBox"); if (box) { box.innerHTML = repHtml(res.report, true); box.style.display = "block"; }
   if ($("btnApplyXlsxImport")) $("btnApplyXlsxImport").disabled = false;
  } catch (e) { toast("Excel 解析失败：" + e.message, "error"); }
 }

 async function loadXlsx(file) {
  if (!file) return;
  xlsxName = file.name; xlsxBuf = await file.arrayBuffer();
  modal("xlsxImportModal", 1); await previewXlsx(undefined);
 }

 function resizeCover(file) {
  const rd = new FileReader();
  rd.onload = e => {
   const img = new Image();
   img.onload = () => {
    const m = 1400, r = (img.width > m || img.height > m) ? Math.min(m / img.width, m / img.height) : 1;
    const cv = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * r), height: Math.round(img.height * r) });
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    P.meta.coverImage = cv.toDataURL("image/jpeg", 0.78);
    render(); save(); toast("🖼️ 封面图已压缩内嵌");
   };
   img.src = e.target.result;
  };
  rd.readAsDataURL(file);
 }

 function bindUI() {
  const body = $("editorBody");
  on(body, "input", e => {
   const t = e.target, ds = t.dataset;
   if (ds.bind) return onBind(t, false);
   if (ds.entity) return onEntity(t, false);
   if (ds.act === "amap-key-input") { ui.amapKey = t.value.trim(); try { localStorage.setItem(AMAP_KEY, ui.amapKey); } catch (_) {} }
   else if (ds.act === "export-filename-input") { ui.exportFilename = t.value.trim(); ui.customName = Boolean(ui.exportFilename); }
   else if (ds.locSearch) {
    const [tp, id] = ds.locSearch.split(":"), q = t.value.trim();
    if (!q) { const d = $(`locDrop_${tp}_${id}`); if (d) d.style.display = "none"; return; }
    showDrop(tp, id, GE()?.searchOffline(q, 10, { contextCities: ctxCities(locTgt(tp, id)) }) || []);
   }
  });
  on(body, "change", e => { if (e.target.dataset.bind) onBind(e.target, true); else if (e.target.dataset.entity) onEntity(e.target, true); });
  on(body, "click", e => { const a = e.target.closest("[data-act]"); if (a && P && ACTS[a.dataset.act]) ACTS[a.dataset.act](a, a.dataset); });

  on($("stepTabsNav"), "click", e => { const b = e.target.closest("[data-step]"); if (b) goto(b.dataset.step); });
  on($("btnPresetToggle"), "click", e => { e.stopPropagation(); $("presetDropdownMenu").classList.toggle("open"); });
  on($("presetDropdownMenu"), "click", e => {
   const it = e.target.closest("[data-preset]"); if (!it || !root.BUILTIN_PRESETS) return;
   modal("presetDropdownMenu", 0);
   const k = it.dataset.preset;
   if (k === "blank") return requestNewBlank();
   const src = root.BUILTIN_PRESETS[k];
   if (!src) return toast("未找到预设：" + k, "warn");
   const doLoad = () => { const cp = clone(src); cp.meta.id = uid("preset_" + k); loadProj(cp, `🎯 已载入预设：${cp.meta.brandTitle || cp.meta.title}`, true); };
   if (!hasProjectData(P)) return doLoad();
   askConfirm("🎯 确认切换示例模板", `确定要载入示例《${src.meta?.brandTitle || src.meta?.title || k}》吗？当前未导出的修改将被覆盖。`, "确认载入示例", doLoad);
  });
  on(document, "click", e => {
   if (!e.target.closest("#presetDropdownWrap")) modal("presetDropdownMenu", 0);
   if (!e.target.closest(".locator-search-row")) qsa(".geo-results-dropdown").forEach(d => { d.style.display = "none"; });
  });

  Object.entries({
   btnNewBlank: requestNewBlank,
   btnOpenXlsxImport: () => modal("xlsxImportModal", 1),
   btnOpenSmartImport: () => modal("smartImportModal", 1),
   btnTriggerFileImport: () => { $("hiddenFileInput").value = ""; $("hiddenFileInput").click(); },
   btnSaveJson: saveJson, btnOpenPreview: openPreview, btnExportHtml: openExport,
   btnCloseXlsxModal: () => modal("xlsxImportModal", 0),
   btnCloseSmartImport: () => modal("smartImportModal", 0),
   btnCloseExportModal: () => modal("exportModal", 0),
   btnCloseConfirmModal: closeConfirm,
   btnCancelConfirmModal: closeConfirm,
   btnOkConfirmModal: () => { const fn = confirmCb; closeConfirm(); if (fn) fn(); },
   btnExportPreviewFirst: () => { modal("exportModal", 0); openPreview(); },
   btnExportAlsoJson: saveJson, btnConfirmDownloadHtml: dlHtml,
   btnRefreshPreview: openPreview, btnDownloadFromPreview: dlHtml,
   btnClosePreview: () => modal("previewModal", 0),
   btnCancelPickMode: () => { if (ui.pickingTarget) { ui.pickingTarget = null; render(); } }
  }).forEach(([id, fn]) => on($(id), "click", fn));
  on($("confirmModal"), "click", e => { if (e.target === $("confirmModal")) closeConfirm(); });

  on($("hiddenFileInput"), "change", async e => {
   const f = e.target.files?.[0]; if (!f) return;
   if (/\.xlsx$/i.test(f.name)) return loadXlsx(f);
   try { const txt = await f.text(); loadProj(/\.json$/i.test(f.name) ? IM().importFromJson(txt) : IM().importFromHtml(txt), `📂 已导入 ${f.name}`, true); }
   catch (err) { toast("导入失败：" + err.message, "error"); }
  });
  on($("coverImgInput"), "change", e => { if (e.target.files?.[0]) resizeCover(e.target.files[0]); });

  const dz = $("xlsxDropZone"), xInp = $("xlsxFileInput");
  on(dz, "click", e => { if (e.target !== xInp) { xInp.value = ""; xInp.click(); } });
  on(dz, "dragover", e => { e.preventDefault(); dz.classList.add("dragover"); });
  on(dz, "dragleave", () => dz.classList.remove("dragover"));
  on(dz, "drop", e => { e.preventDefault(); dz.classList.remove("dragover"); if (e.dataTransfer?.files?.[0]) loadXlsx(e.dataTransfer.files[0]); });
  on(xInp, "change", e => { if (e.target.files?.[0]) loadXlsx(e.target.files[0]); });
  on($("xlsxSheetSelect"), "change", e => previewXlsx(e.target.value));
  on($("btnApplyXlsxImport"), "click", async () => {
   if (!xlsxRes) return;
   modal("xlsxImportModal", 0); loadProj(clone(xlsxRes.project), `📊 已导入《${xlsxRes.report.title}》`, true);
   if ($("chkXlsxAutoRoute")?.checked) await rebuildRoutes("auto");
  });

  qsa("[data-smart-sample]").forEach(b => on(b, "click", () => { $("smartImportTextarea").value = SAMPLES[b.dataset.smartSample] || ""; $("btnPreviewSmartParse").click(); }));
  on($("btnPreviewSmartParse"), "click", () => {
   try { const r = IM().parseSmartText($("smartImportTextarea").value, GE()), box = $("smartImportReportBox"); box.innerHTML = repHtml(r.report, false); box.style.display = "block"; }
   catch (e) { toast(e.message, "warn"); }
  });
  on($("btnApplySmartImport"), "click", async () => {
   try {
    const r = IM().parseSmartText($("smartImportTextarea").value, GE());
    modal("smartImportModal", 0); loadProj(r.project, `⚡ 已导入（${r.report.daysCount} 天）`, true);
    if ($("chkSmartAutoRoute")?.checked) await rebuildRoutes("auto");
   } catch (e) { toast(e.message, "warn"); }
  });

  qsa("[data-preview-device]").forEach(btn => on(btn, "click", () => {
   const dev = btn.dataset.previewDevice, stg = $("previewStage");
   stg.classList.remove("mobile-mode", "tablet-mode");
   if (dev === "mobile") stg.classList.add("mobile-mode"); else if (dev === "tablet") stg.classList.add("tablet-mode");
   qsa("[data-preview-device]").forEach(b => b.classList.toggle("accent-preview", b === btn));
  }));

  on(window, "keydown", e => {
   if (e.key === "Escape") {
    if (ui.pickingTarget) { ui.pickingTarget = null; render(); }
    closeConfirm();
    ["smartImportModal", "xlsxImportModal", "exportModal", "previewModal"].forEach(id => modal(id, 0));
   }
  });

  const rz = $("paneResizer"); let drag = false;
  on(rz, "mousedown", e => { e.preventDefault(); drag = true; rz.classList.add("dragging"); });
  on(rz, "dblclick", () => { document.documentElement.style.setProperty("--editor-w", "560px"); mapCtrl?.render(); });
  on(window, "mousemove", e => { if (drag) { document.documentElement.style.setProperty("--editor-w", Math.max(390, Math.min(820, e.clientX)) + "px"); mapCtrl?.render(); } });
  on(window, "mouseup", () => { if (drag) { drag = false; rz.classList.remove("dragging"); mapCtrl?.render(); } });
 }

 function init() {
  try { ui.amapKey = localStorage.getItem(AMAP_KEY) || ""; } catch (_) {}
  try { localStorage.removeItem("tm_studio_autosave_v1"); const sv = localStorage.getItem(SAVE_KEY); if (sv && IM()) P = IM().importFromJson(sv); } catch (_) {}
  if (!P && root.BUILTIN_PRESETS) P = clone(root.BUILTIN_PRESETS.createBlankProject());
  if (!P && IM()) P = IM().normalizeProject({ meta: { title: "", brandTitle: "" }, days: [], spots: [] });

  ui.expandedDayId = P.days?.[0]?.id || null;
  ui.exportFilename = expName();

  mapCtrl = root.StudioMapController.create({
   project: P, onToast: toast,
   onProjectChange: () => { save(); if (step === 7) render(); },
   onSelectSpot: id => { ui.expandedSpotId = id; if (step === 3 || step === 4) render(); },
   onEditSpot: id => jumpSpot(id, false),
   onDeleteSpot: id => delSpot(id),
   onSpotMoved: sp => { if (step === 3 || step === 4) render(); save(); toast(`📍 已微调【${sp.short_name || sp.name}】坐标`); }
  });

  bindUI();
  render();
 }

 if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
 }
})(typeof window !== "undefined" ? window : globalThis);
