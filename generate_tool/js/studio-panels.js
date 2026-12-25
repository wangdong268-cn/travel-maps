/**
 * StudioPanels — Pure HTML Rendering Functions for Travel Map Generator Studio
 */
(function (root) {
 "use strict";

 const PASTELS = [
  ["#dbeafe", "#3b82f6"], ["#dcfce7", "#22c55e"], ["#fef3c7", "#f59e0b"], ["#f3e8ff", "#a855f7"],
  ["#ffe4e6", "#f43f5e"], ["#e0f2fe", "#0ea5e9"], ["#ffedd5", "#f97316"], ["#e0e7ff", "#6366f1"]
 ];
 const TABS = [
  ["daily", "📅 每日行程"], ["tickets", "🎫 门票抢票"], ["expenses", "💰 费用账单"],
  ["segments", "🛣️ >20km路段"], ["congestion", "🚨 易堵绕行"], ["tips", "💡 出行贴士"], ["all_spots", "📍 全部地点"]
 ];
 const CATS = [
  ["core", "🔵 主线必去", ""], ["green", "🟢 绿底可选", "green"],
  ["yellow", "🟡 黄底美食", "yellow"], ["pink_route", "🩷 B线备选", "pink"]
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
 const FX_ORDER = ["EUR", "JPY", "USD", "THB", "MYR", "SGD", "HKD", "MOP", "GBP", "CHF", "AUD", "NZD", "KRW", "CAD", "AED", "VND", "IDR"];

 function fmtMoney(n) {
  const v = Number(n) || 0;
  return v.toLocaleString("en-US", { minimumFractionDigits: v % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
 }

 function fxSmallUnitHint(code, rate) {
  const r = Number(rate) || 0;
  if (!(r > 0 && r < 0.5)) return "";
  const val100 = r * 100;
  const digits = val100 < 0.1 ? 3 : 2;
  return `即 100 ${code} ≈ ${val100.toFixed(digits)} 元`;
 }
 const BCLS = {
  x: "btn-xs", d: "btn-xs btn-danger-ghost", s: "btn-xs btn-soft-sky",
  i: "btn-xs btn-soft-indigo", p: "btn-xs btn-primary", a: "btn-xs btn-soft-amber"
 };

 const arr = v => (Array.isArray(v) ? v : []);
 const fmtC = (v, fb) => (Number.isFinite(+v) ? +(+v).toFixed(4) : fb);
 const isHotelSpot = s => Boolean(s && (s.is_hotel || s.color_tag === "hotel" || s.category === "stay"));

 function startsWithDayCode(str, code) {
  if (!code || !str) return false;
  if (!str.toUpperCase().startsWith(code.toUpperCase())) return false;
  if (/\d$/.test(code) && /^\d/.test(str.slice(code.length))) return false;
  return true;
 }

 function extractDateNote(day, dayTitle, dateNote) {
  if (typeof dateNote === "string") return dateNote;
  const code = String(day || "").trim();
  const raw = String(dayTitle || "").trim();
  if (!raw || raw.toUpperCase() === code.toUpperCase()) return "";
  if (startsWithDayCode(raw, code)) {
   let rest = raw.slice(code.length).trim().replace(/^[·•\-—:：|\s]+/, "").trim();
   rest = rest.replace(/^[（(]([\s\S]*)[)）]$/, "$1").trim();
   return rest;
  }
  return raw;
 }

 function composeDayTitle(day, dateNote) {
  const code = String(day || "").trim() || "D1";
  let note = String(dateNote || "").trim();
  if (!note || note.toUpperCase() === code.toUpperCase()) return code;
  if (startsWithDayCode(note, code)) {
   note = note.slice(code.length).trim().replace(/^[·•\-—:：|\s]+/, "").trim().replace(/^[（(]([\s\S]*)[)）]$/, "$1").trim();
  }
  if (!note) return code;
  return /^[（(].*[)）]$/.test(note) ? `${code} ${note}` : `${code} (${note})`;
 }

 function inferDayMode(d) {
  if (!d) return "drive";
  if (d.transport_mode === "flight" || d.transport_mode === "train" || d.transport_mode === "ferry" || d.transport_mode === "drive") return d.transport_mode;
  if (!d.dash) return "drive";
  const dStr = Array.isArray(d.dash) ? d.dash.join(",") : String(d.dash).replace(/\s+/g, ",");
  const scan = [d.name, d.highway_path, d.transport_no].filter(Boolean).join(" ");
  if (dStr === "3,5" || /⛴️|轮渡|渡轮|游船|航道|\bferry\b/i.test(scan)) return "ferry";
  if (/飞机|航班|航线|飞抵|直飞|机场|\b(?:CA|MU|CZ|HU|ZH|MF|3U|SC|FM|9C|HO|GS|JD|UO|AK|SQ|TR|CX|FD|SL|VN|TG|MH|OD|5J|PR)\d{2,4}\b/i.test(scan)) return "flight";
  if (/动卧|高铁|动车|火车|列车|城际|铁路|\bETS\d{2,4}\b|\b[GZKT]\d{1,4}\b|\bD\d{2,4}\b/i.test(scan)) return "train";
  return (dStr === "4,4" || dStr === "5,5") ? "train" : "flight";
 }

 function formatDaySub(d) {
  const n = arr(d && d.spot_ids).length;
  const km = d && d.total_km ? " · " + d.total_km : "";
  const mode = inferDayMode(d);
  const lrs = arr(d && d.leg_renders);
  const ovs = arr(d && d.leg_modes).filter(m => m && m.mode && m.mode !== "inherit");
  const modeIcons = { drive: "🚗", train: "🚄", flight: "✈️", ferry: "⛴️" };
  const distinct = Array.from(new Set(lrs.length ? lrs.map(l => l && l.mode || mode) : [mode, ...ovs.map(o => o.mode)]));
  if (distinct.length >= 2) {
   return `${distinct.map(m => modeIcons[m] || "🚗").join("+")} 混合分段 · ${n} 站${km}`;
  }
  const eff = distinct[0] || mode;
  const no = String((d && d.transport_no) || (ovs[0] && ovs[0].transport_no) || "").trim();
  if (eff === "flight") return `✈️${no ? " " + no : " 飞机/航班"} · ${n} 站${km}`;
  if (eff === "train") return `🚄${no ? " " + no : " 火车/高铁"} · ${n} 站${km}`;
  if (eff === "ferry") return `⛴️${no ? " " + no : " 轮渡/游船"} · ${n} 站${km}`;
  return `🚗 ${n} 站${km}`;
 }

 function esc(s) {
  return s == null ? "" : String(s)
   .replace(/&/g, "&amp;").replace(/</g, "&lt;")
   .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
 }

 const did = id => `data-id="${esc(id)}"`;
 const ea = (e, k, v, f) => `data-entity="${e}" data-${k}="${esc(v)}" data-field="${f}"`;
 const div = (c, h, ex) => `<div class="${c}"${ex ? " " + ex : ""}>${h}</div>`;
 const grid = (c, h) => div("form-grid cols-" + c, h);
 const ig = (h, st) => div("input-group", h, st ? `style="${st}"` : "");
 const hint = h => div("field-hint", h);
 const clr = (a, v) => `<input type="color" class="color-swatch-inp" ${a} value="${esc(v)}" />`;
 const sel = (a, h, st) => `<select class="sel sel-sm"${st ? ` style="${st}"` : ""} ${a}>${h}</select>`;
 const chk = (a, on, l) => `<label><input type="checkbox" ${a}${on ? " checked" : ""} />${l || ""}</label>`;
 const mapOr = (xs, fn, fb) => (xs.length ? xs.map(fn).join("") : fb);
 const fld = (l, ctrl, sp, st) =>
  div("field" + (sp ? " span-" + sp : ""), div("field-label", l) + ctrl, st ? `style="${st}"` : "");

 function btn(act, l, cls, ex) {
  const c = BCLS[cls] || cls || "";
  return `<button type="button" class="btn${c ? " " + c : ""}" data-act="${act}"${ex ? " " + ex : ""}>${l}</button>`;
 }

 const fDel = (k, id, fc) => btn("focus-" + k, "🎯定位", fc || "s", did(id)) + btn("del-" + k, "✕", "d", did(id));
 const rowHdr = (l, act, bLbl) => div("field-label", `<span>${l}</span>${btn(act, bLbl, "x")}`, `style="margin:8px 0 5px;"`);

 const card = (t, r, b, st, attr) =>
  div("section-card", div("section-card-title", `<span>${t}</span>${r || ""}`) + b, (st ? `style="${st}" ` : "") + (attr || ""));

 function subBox(l, r, b, rose) {
  const bd = rose ? "var(--rose-border);background:#fffafa" : "var(--border);background:var(--bg-subtle)";
  return `<div style="border:1px solid ${bd};border-radius:7px;padding:8px;margin-bottom:7px;">` +
   div("field-label", `<span>${l}</span><span>${r || ""}</span>`, `style="margin-bottom:5px;"`) + b + `</div>`;
 }

 const pHead = (h2, sub, b) =>
  div("panel-header-bar", div("panel-header-title", `<h2>${h2}</h2><p>${sub}</p>`) + (b || ""));

 const swRow = (t, d, bind, on) =>
  div("switch-row", div("switch-info", `<span class="switch-title">${t}</span><span class="switch-desc">${d}</span>`) +
   `<input type="checkbox" data-bind="${bind}"${on ? " checked" : ""} />`, `style="margin-bottom:8px;"`);

 function entCard(o) {
  return div("entity-card" + (o.cls ? " " + o.cls : "") + (o.exp ? " expanded" : ""),
   div("entity-head",
    div("entity-head-left",
     `<span class="entity-badge${o.bCls ? " " + o.bCls : ""}"${o.bSt ? ` style="${o.bSt}"` : ""}>${o.badge}</span>` +
     div("entity-title-wrap", div("entity-title", o.title) + div("entity-subtitle", o.sub))) +
    div("entity-head-actions", o.acts), `data-act="${o.tAct}" ${did(o.id)}`) +
   div("entity-body", o.body), o.attr);
 }

 const spotCard = (s, expId, isH, badge, bCls, sub, body) => entCard({
  cls: isH ? "hotel-entity" : "", exp: expId === s.id, attr: `data-spot-card="${esc(s.id)}"`,
  tAct: "toggle-spot", id: s.id, bCls, badge, title: esc(s.name), sub, acts: fDel("spot", s.id, isH ? "i" : "s"), body
 });

 const opts = (ps, cur) => ps.map(([v, l]) => `<option value="${esc(v)}"${cur === v ? " selected" : ""}>${l}</option>`).join("");

 function dayOpts(days, cur) {
  const cs = [];
  arr(days).forEach(d => { if (d.day && !cs.includes(d.day)) cs.push(d.day); });
  if (cur && !cs.includes(cur)) cs.unshift(cur);
  if (!cs.length) cs.push("D1");
  return opts(cs.map(c => [c, esc(c)]), cur || cs[0]);
 }

 function brOpts(cur, en) {
  const v = cur || "MAIN";
  return !en && v === "MAIN" ? `<option value="MAIN" selected>主线全程</option>`
   : opts([["MAIN", "公共主线"], ["ROUTE_A", "🔵 A线"], ["ROUTE_B", "🩷 B线"]], v);
 }

 function rawInp(attr, val, o) {
  const x = o || {};
  return `<input type="${x.type || "text"}"${x.step ? ` step="${x.step}"` : ""}${x.min != null ? ` min="${x.min}"` : ""}${x.list ? ` list="${x.list}"` : ""} class="${x.cls || "inp inp-sm"}"${x.st ? ` style="${x.st}"` : ""} ${attr} value="${esc(val)}"${x.ph ? ` placeholder="${esc(x.ph)}"` : ""} />`;
 }

 const iRow = (ent, i, del, cs, pre) => ig((pre || "") +
  cs.map(([f, v, o]) => rawInp(ea(ent, "idx", i, f), v, o)).join("") +
  btn(del, "✕", "d", `data-idx="${i}"`), "margin-bottom:5px;");

 function makeForm(attrFn, obj, cls) {
  const src = obj || {};
  const cell = (f, l, o) => {
   const x = typeof o === "string" ? { sel: o } : (o || {}), a = attrFn(f);
   if (x.sel) return fld(l, sel(a, x.sel), x.span);
   if (x.txa) return fld(l, `<textarea class="txa" style="min-height:42px;" ${a}>${esc(src[f])}</textarea>`, x.span);
   return fld(l, rawInp(a, x.val !== undefined ? x.val : src[f], Object.assign({ cls: cls || "inp inp-sm" }, x)), x.span);
  };
  const one = d => {
   if (Array.isArray(d)) return cell(d[0], d[1], d[2]);
   if (d[0] === "<") return d;
   const [lhs, ph] = d.split("@"), m = /^(\w+)([*~#$]?)(\d?):([\s\S]+)$/.exec(lhs);
   return cell(m[1], m[4], { txa: m[2] === "~", type: m[2] === "#" ? "number" : (m[2] === "$" ? "date" : "text"), span: +m[3] || 0, ph });
  };
  const norm = ds => (typeof ds === "string" ? ds.split("|") : ds.flatMap(x => (typeof x === "string" && x[0] !== "<" ? x.split("|") : [x])));
  return { cell, rows: (cols, ds) => grid(cols, norm(ds).map(one).join("")) };
 }

 const bindEnt = (ent, id, obj) => makeForm(f => ea(ent, "id", id, f), obj);
 const bindPath = (pfx, obj, sm) => makeForm(f => `data-bind="${pfx}${f}"`, obj, sm ? "inp inp-sm" : "inp");

 /* 2. Four-in-One Super Locator */
 function renderLocatorWidget(tType, id, item, ui) {
  const st = ui || {}, obj = item || {}, c = arr(obj.coords);
  const lng = fmtC(c[0], 116.4074), lat = fmtC(c[1], 39.9042), F = bindEnt(tType, id, obj);
  const key = `${tType}:${id}`, pick = st.pickingTarget === key, adm = tType !== "congestion";
  const idA = `data-target-type="${esc(tType)}" ${did(id)}`;
  return div("locator-box",
   div("locator-header", `<span class="locator-title">🧭 四合一定位器</span><span class="locator-coord-pill">${lng}, ${lat}</span>`) +
   div("locator-search-row",
    rawInp(`data-loc-search="${esc(key)}" autocomplete="off"`, "", { ph: "🔍 输入地名/景点/酒店搜索离线库或在线库..." }) +
    btn("online-search", "🔎 在线搜", "s", idA) +
    btn("pick-map", pick ? "🎯 选点中..." : "📍 在右侧地图点击选点", "btn-xs btn-pick-map" + (pick ? " picking-active" : ""), idA) +
    `<div class="geo-results-dropdown" id="locDrop_${esc(tType)}_${esc(id)}" style="display:none;"></div>`) +
   div("locator-paste-row",
    rawInp(`data-loc-paste="${esc(key)}"`, "", { st: "flex:1;min-width:140px;", ph: "粘贴经纬度 如 118.16,30.08 或 Google 13.75,100.50" }) +
    sel(`data-loc-crs="${esc(key)}"`, opts([["WGS84", "WGS84"], ["GCJ02", "GCJ02 高德腾讯"], ["BD09", "BD09 百度"]], "GCJ02"), "width:116px;") +
    btn("apply-coord-paste", "解析纠偏", "i", idA)) +
   F.rows(adm ? 3 : 2, [...(adm ? ["province:省份|city:城市|district:区县"] : []),
    ["lng", "经度 Lng", { val: lng, type: "number", step: "0.0001" }],
    ["lat", "纬度 Lat", { val: lat, type: "number", step: "0.0001" }]]),
   `data-locator="${esc(key)}"`);
 }

 /* 3. Step 1 */
 function renderStep1(project, ui) {
  const p = project || {}, st = ui || {}, m = p.meta || {}, M = bindPath("meta.", m);
  const pg = m.passwordGate || {}, br = m.branchLabels || {}, tabs = arr(m.sidebarTabs);
  const cities = [], pm = m.cityPastel || {};
  arr(p.spots).forEach(s => { const c = String(s.city || "").trim(); if (c && !cities.includes(c)) cities.push(c); });
  Object.keys(pm).forEach(c => { if (c && !cities.includes(c)) cities.push(c); });

  const welcome = grid(2,
   subBox("方式一：从空模板手动填写", "", hint("逐项录入每日行程、已订酒店、景点美食与抢票避堵") + ig(btn("goto-step", "👉 去添加每日行程", "s", `data-step="2"`) + btn("new-blank-template", "🧹 新建空模板", "d"), "margin-top:6px;")) +
   subBox("方式二：📊 上传 Excel (.xlsx) 自动生成", "", hint("上传 .xlsx 行程账单或粘贴文字攻略，自动识别并定位") + ig(btn("open-xlsx-modal", "📊 上传 Excel", "btn-xs btn-indigo") + btn("open-smart-modal", "⚡ 智能文本", "i"), "margin-top:6px;"))
  );
  const basic = M.rows(2, [
   "brandTitle*2:攻略大标题@如：🏮 2027春节安徽·皖南自驾攻略|title:网页标题@如：2027春节安徽自驾攻略地图|seasonTag:节假日场景@如：春节 / 五一 / 暑假|startDate$:出发日期",
   fld("快捷推算", btn("auto-calc-dates", "📅 按出发日期自动推算每天日期标签", "btn-soft-sky"), 0, "justify-content:flex-end;"),
   "travelers:出行成员/车辆@如：2大2小 · 自驾SUV|subtitle:副标题摘要@如：10天9晚古村山水环线"
  ]);
  const cover = ig(btn("upload-cover-img", "📂 上传封面", "btn-sm btn-soft-sky") +
   rawInp(`data-bind="meta.coverImage"`, m.coverImage, { st: "flex:1;", ph: "图片路径或 Base64" }) +
   btn("clear-cover-img", "清除", "btn-sm btn-danger-ghost")) +
   div("cover-preview-box", `<div class="cover-thumb" style="${m.coverImage ? `background-image:url('${esc(m.coverImage)}')` : ""}">${m.coverImage ? "" : "无封面"}</div>` + hint("图片自动压缩转为离线 Base64 内嵌。"));

  const branch = swRow("开启 A/B 双路线对比", "支持双方案切换", "meta.enableBranches", m.enableBranches) +
   (m.enableBranches ? bindPath("meta.branchLabels.", { a: br.a || "🔵 A线", b: br.b || "🩷 B线" }, 1).rows(2, "a:A线名称|b:B线名称") : "");

  const tabsHtml = grid(2, [0, 1, 2, 3].map(i => {
   const t = tabs[i] || { type: ["daily", "tickets", "segments", "congestion"][i], label: "" };
   return fld(`标签页 #${i + 1}`, ig(sel(ea("sidebarTab", "idx", i, "type"), opts(TABS, t.type)) +
    rawInp(ea("sidebarTab", "idx", i, "label"), t.label, { st: "width:80px;", ph: "显示名" })));
  }).join(""));

  const sec = swRow("启用访问密码锁", "凭口令解锁查看", "meta.passwordGate.enabled", pg.enabled) +
   (pg.enabled ? bindPath("meta.passwordGate.", { password: pg.password, ttlHours: pg.ttlHours || 8 }, 1).rows(2, "password:访问密码|ttlHours#:免密小时") : "") +
   fld("高德 Web 服务 API Key（存本地，增强酒店门牌搜索）",
    rawInp(`data-act="amap-key-input" autocomplete="off"`, st.amapKey, { type: "password", ph: "选填：在线搜优先走高德 POI" }), 0, "margin-top:8px;");

  const pastel = mapOr(cities, (c, i) => {
   const d = PASTELS[i % PASTELS.length], pal = pm[c] || {};
   return div("city-color-item", `<span>${esc(c)}</span>` + div("color-picker-wrap",
    clr(ea("cityPastel", "city", c, "fill"), pal.fill || d[0]) +
    clr(ea("cityPastel", "city", c, "stroke"), pal.stroke || d[1])));
  }, "");

  return pHead("📋 基础与外观设置", "配置标题、日期、侧边栏模式与城市配色", ig(btn("clear-basic", "🗑️ 清空基础信息", "d") + btn("new-blank-template", "🧹 重置为空模板", "d"))) +
   card("🚀 双模式快速开始", "", welcome, "background:#f0f9ff;border-color:#93c5fd;") +
   card("📋 基本信息", "", basic) + card("🖼️ 背景封面图", "", cover) + card("🔀 A/B 双路线对比", "", branch) +
   card("🗂️ 侧边栏 4 标签页配置", "", tabsHtml) + card("🔒 访问密码锁 & 🔑 高德 Key", "", sec) +
   card("🎨 途经城市马卡龙配色", btn("reset-city-pastel", "🗑️ 清空配色", "d"), pastel ? div("city-color-grid", pastel) : hint("录入城市后自动展示色板。"));
 }

 /* 4. Step 2 */
 function renderStep2(project, ui) {
  const p = project || {}, st = ui || {}, days = arr(p.days), spots = arr(p.spots);
  const smap = new Map(spots.map(s => [String(s.id), s])), enBr = Boolean(p.meta && p.meta.enableBranches);
  const curId = st.expandedDayId !== undefined ? st.expandedDayId : (days[0] && days[0].id);

  const hdrBtns = ig(
   (days.length ? btn("renumber-days", "🔢 重排 D1~Dn", "x", `title="按当前上下顺序重新编号为 D1, D2..."`) + btn("clear-days", "🗑️ 清空行程", "d") : "") +
   btn("add-day", "+ 新增一天行程", "btn-primary")
  );

  const emptyDaysCard = card("📅 当前暂无行程", "", hint("当前行程列表为空。点击右上角「+ 新增一天行程」将自动从 <b>D1</b> 开始创建，或点击顶部「📊 导入 Excel (.xlsx)」一键导入。"));

  return pHead("📅 每日行程", `共 ${days.length} 天行程`, hdrBtns) +
   mapOr(days, (d, idx) => {
    const F = bindEnt("day", d.id, d), sids = arr(d.spot_ids).map(String);
    const cands = spots.filter(s => !sids.includes(String(s.id))), idA = did(d.id), dA = `data-day-id="${esc(d.id)}"`;
    const acts = btn("move-day", "↑", "x", `${idA} data-dir="-1"${idx === 0 ? " disabled" : ""}`) +
     btn("move-day", "↓", "x", `${idA} data-dir="1"${idx === days.length - 1 ? " disabled" : ""}`) +
     btn("dup-day", "复制", "x", idA) + btn("focus-day", "🎯看图", "s", idA) + btn("del-day", "✕", "d", idA);

    const tMode = inferDayMode(d);
    const dateNoteVal = extractDateNote(d.day, d.day_title, d.date_note);
    const cLine = fld("颜色与交通方式", ig(
     clr(ea("day", "id", d.id, "color"), d.color || "#0284c7") +
     sel(ea("day", "id", d.id, "transport_mode"), opts([
      ["drive", "🚗 实线 · 自驾/包车"],
      ["train", "🚄 虚线 · 火车/高铁"],
      ["flight", "✈️ 虚线 · 飞机/航班"],
      ["ferry", "⛴️ 点虚线 · 轮渡/游船"]
     ], tMode), "flex:1;")
    ));

    const transBox = tMode === "train"
     ? div("transport-subbox is-train", F.rows(3, [
        ["transport_no", "🚄 火车/高铁车次号", { ph: "如：G101 / D29 / Z203动卧" }],
        ["transport_detail", "🕒 发车到达时刻 / 席别备注（选填）", { span: 2, ph: "如：08:00 北京南 → 12:28 南京南 · 二等座" }]
       ]))
     : (tMode === "flight"
      ? div("transport-subbox is-flight", F.rows(3, [
         ["transport_no", "✈️ 航班号", { ph: "如：CA1831 / MU5102 / SQ807" }],
         ["transport_detail", "🕒 起降时刻 / 航站楼舱位（选填）", { span: 2, ph: "如：07:35 首都T3 → 11:50 樟宜T3 · 含20kg托运" }]
        ]))
      : (tMode === "ferry"
       ? div("transport-subbox is-ferry", F.rows(3, [
          ["transport_no", "⛴️ 轮渡/船班名称", { ph: "如：琼州海峡轮渡 / 蜈支洲快艇" }],
          ["transport_detail", "🕒 开船时刻 / 码头备注（选填）", { span: 2, ph: "如：09:30 徐闻港 → 11:00 新海港 · 汽车过海提前购票" }]
         ]))
       : ""));

    const hwyLbl = tMode === "flight" ? "✈️ 起降机场 / 航线区间" : (tMode === "train" ? "🚄 乘车区间 / 途经车站" : (tMode === "ferry" ? "⛴️ 航道区间 / 起止码头" : "途经高速/国道"));
    const normLbl = tMode === "flight" ? "飞行时长" : (tMode === "train" ? "运行时长" : (tMode === "ferry" ? "航行时长" : "平日耗时"));
    const festLbl = tMode === "flight" ? "值机/中转提示" : (tMode === "train" ? "候车/换乘提示" : (tMode === "ferry" ? "候船/过海提示" : "节假日耗时"));
    const congLbl = tMode === "drive" ? "避堵总结" : "乘车/乘机/乘船贴士（选填）";

    const modeShortMap = { drive: "🚗自驾", train: "🚄高铁", flight: "✈️航班", ferry: "⛴️轮渡" };
    const modeLabel = modeShortMap[tMode] || "🚗自驾";
    const legModesArr = arr(d.leg_modes);
    const legRendersArr = arr(d.leg_renders);

    const seq = mapOr(sids, (sid, j) => {
     const sp = smap.get(sid), isH = isHotelSpot(sp), sa = `${dA} data-idx="${j}"`;
     const stopHtml = div("seq-item" + (isH ? " is-hotel" : ""),
      div("seq-item-left", `<span class="seq-num">${j + 1}</span><span class="seq-name">${isH ? "🏨" : "📍"} ${esc(sp ? (sp.short_name || sp.name) : sid)}</span>`, `style="cursor:pointer;" data-act="jump-spot" ${did(sid)}`) +
      div("seq-actions", btn("move-day-spot", "◀", "x", `${sa} data-dir="-1"${j === 0 ? " disabled" : ""}`) +
       btn("move-day-spot", "▶", "x", `${sa} data-dir="1"${j === sids.length - 1 ? " disabled" : ""}`) + btn("remove-day-spot", "移除", "d", sa)));
     if (j >= sids.length - 1) return stopHtml;
     const nextSid = sids[j + 1];
     let ov = legModesArr.find(m => m && String(m.from_id) === sid && String(m.to_id) === nextSid);
     if (!ov && legModesArr[j] && (!legModesArr[j].from_id || !legModesArr[j].to_id)) ov = legModesArr[j];
     const lr = legRendersArr.find(x => x && String(x.from_id) === sid && String(x.to_id) === nextSid) || null;
     const ovMode = (ov && ov.mode) ? String(ov.mode) : "inherit";
     const effMode = ovMode !== "inherit" ? ovMode : ((lr && lr.mode) || tMode);
     const legAttr = `data-entity="dayLeg" ${dA} data-from-id="${esc(sid)}" data-to-id="${esc(nextSid)}" data-leg-idx="${j}"`;
     const legSelect = sel(`${legAttr} data-field="mode"`, opts([
      ["inherit", `↳ 同当天默认 (${modeLabel})`],
      ["drive", "🚗 自驾/包车 (实线)"],
      ["train", "🚄 火车/高铁 (橙虚线)"],
      ["flight", "✈️ 飞机/航班 (紫虚线)"],
      ["ferry", "⛴️ 轮渡/快艇 (青点线)"]
     ], ovMode), "width:auto;min-width:146px;");
     const showNo = effMode === "train" || effMode === "flight" || effMode === "ferry";
     const noVal = (ov && ov.transport_no != null) ? ov.transport_no : (ovMode !== "inherit" && lr ? (lr.transport_no || "") : "");
     const noInp = showNo
      ? rawInp(`${legAttr} data-field="transport_no"`, noVal, { cls: "inp inp-sm seq-leg-no", ph: "该段航班/车次/船班(选填)" })
      : "";
     return stopHtml + div(`seq-leg-row mode-${esc(effMode)}${ovMode !== "inherit" ? " is-override" : ""}`,
      `<span class="seq-leg-tag">⇣ 第${j + 1}段</span>` + legSelect + noInp);
    }, hint("当天暂无串联站点。"));

    const topRows = F.rows(3, [
     "day:代号@如 D1",
     ["date_note", "日期/节日备注（选填）", { val: dateNoteVal, ph: "如 2.5 除夕 或 12.16 周三" }],
     ["branch", "分支", brOpts(d.branch, enBr)],
     `name*2:行程标题@${tMode === "flight" ? "如：北京首都T3 → 直飞曼谷素万那普 → 入住酒店" : (tMode === "train" ? "如：北京南站 → 高铁抵南京南 → 入住酒店" : "如：北京出发 → 商丘古城 → 入住酒店")}`,
     cLine
    ]);
    const botRows = F.rows(3, [
     "total_km:总里程",
     ["normal_time", normLbl, { ph: tMode === "flight" ? "如 约 4.5h" : (tMode === "train" ? "如 约 4h28m" : "如 约 3.5h") }],
     ["festival_time", festLbl, { ph: tMode === "flight" ? "如 提前2.5h到机场值机" : (tMode === "train" ? "如 提前25分钟检票进站" : "如 节假日预计 4.5h") }],
     ["highway_path", hwyLbl, { span: 3, ph: tMode === "flight" ? "如：北京首都T3 ➔ 新加坡樟宜T3" : (tMode === "train" ? "如：北京南 ➔ 济南西 ➔ 南京南" : "如：G3京台高速 → G30连霍高速") }],
     ["route_order_desc", `<span>串联文案</span>${btn("autogen-day-desc", "✨ 按当天地点自动生成串联文案", "s", idA)}`, { txa: 1, span: 3 }],
     ["congestion_summary", congLbl, { span: 3 }]
    ]);

    const body = topRows + transBox + `<div style="margin-top:10px;">${botRows}</div>` + div("day-sequencer",
     div("field-label", `<span>🔗 当天串联地点顺序编排器</span>${sids.length ? btn("clear-day-spots", "🗑️ 清空当天站点", "d", dA) : ""}`) + div("seq-list", seq) +
     ig(sel(`data-day-add-select="${esc(d.id)}"`, `<option value="">+ 加入已有酒店/景点...</option>` +
      cands.map(c => `<option value="${esc(c.id)}">[${esc(c.day)}] ${isHotelSpot(c) ? "🏨" : "📍"} ${esc(c.name)}</option>`).join(""), "flex:1;") +
      btn("append-existing-spot", "+ 加入已有酒店/景点", "p", dA), "margin-bottom:6px;") +
     div("filter-bar",
      btn("prepend-prev-hotel", "🔗 设为从上一晚酒店出发", "i", `${dA}${idx === 0 ? " disabled" : ""}`) +
      btn("create-spot-in-day", "+ 在当天新建酒店", "i", `${dA} data-kind="hotel"`) +
      btn("create-spot-in-day", "+ 在当天新建景点", "s", `${dA} data-kind="spot"`), `style="margin:0;"`));

    const dispTitle = d.day_title && startsWithDayCode(d.day_title, d.day) ? d.day_title : composeDayTitle(d.day, dateNoteVal);
    return entCard({
     exp: curId === d.id, attr: `data-day-card="${esc(d.id)}"`, tAct: "toggle-day", id: d.id,
     bSt: `background:${esc(d.color || "#0284c7")}`, badge: esc(d.day || ("D" + (idx + 1))),
     title: `${esc(dispTitle)} · ${esc(d.name || "待填写行程")}`,
     sub: esc(formatDaySub(d)), acts, body
    });
   }, emptyDaysCard);
 }

 /* 5. Step 3 */
 function renderStep3(project, ui) {
  const p = project || {}, st = ui || {}, days = arr(p.days), hotels = arr(p.spots).filter(isHotelSpot);
  const list = mapOr(hotels, h => {
   const F = bindEnt("spot", h.id, h);
   const body = F.rows(3, [
    ["day", "天数", dayOpts(days, h.day)], "stay_tag:住宿角标@🏨 D1已订酒店",
    ["booking_badge", "预订状态", { list: "hotelPresets", ph: "酒店已订妥/待预订/免费取消" }],
    "name*2:酒店全称|short_name:地图简称"
   ]) + renderLocatorWidget("spot", h.id, h, st) + F.rows(2,
    "price_badge:房价与间数@¥480/晚 2间|visit_duration:入住离店晚数|ticket_adult:预订平台与房型详情|ticket_child_student:入住离店日期/含早说明|ticket_extra:免费取消截止政策|booking_detail:停车与充电桩贴士|intro~2:周边位置与配套介绍|doc_note*2:个人订单备注");
   return spotCard(h, st.expandedSpotId, 1, esc(h.stay_tag || ("🏨 " + h.day + "住宿")), "hotel",
    `${esc(h.city || "未填城市")} ${h.price_badge ? "· " + esc(h.price_badge) : ""}`, body);
  }, card("提示", "", hint("暂未添加酒店。")));

  return pHead("🏨 已订酒店专属管理", `共 ${hotels.length} 处住宿/起点`, ig((hotels.length ? btn("clear-hotels", "🗑️ 清空酒店", "d") : "") + btn("add-hotel", "+ 新增已订酒店 / 住宿点", "btn-indigo"))) +
   list + `<datalist id="hotelPresets">${opts([["酒店已订妥", ""], ["待预订", ""], ["免费取消", ""]], "_")}</datalist>`;
 }

 /* 6. Step 4 */
 function renderStep4(project, ui) {
  const p = project || {}, st = ui || {}, days = arr(p.days), enBr = Boolean(p.meta && p.meta.enableBranches);
  const dF = st.spotDayFilter || "ALL", cF = st.spotCatFilter || "ALL", all = arr(p.spots).filter(s => !isHotelSpot(s));
  const cs = ["ALL"];
  days.forEach(d => { if (d.day && !cs.includes(d.day)) cs.push(d.day); });
  all.forEach(s => { if (s.day && !cs.includes(s.day)) cs.push(s.day); });
  const list = all.filter(s => (dF === "ALL" || s.day === dF) && (cF === "ALL" || (s.color_tag || "core") === cF));
  const chips = (act, cur, xs) => div("filter-bar", xs.map(([k, l]) =>
   `<button type="button" class="filter-chip${cur === k ? " active" : ""}" data-act="${act}" data-val="${esc(k)}">${l}</button>`).join(""));

  const cards = mapOr(list, s => {
   const F = bindEnt("spot", s.id, s), cm = CATS.find(x => x[0] === s.color_tag) || CATS[0];
   const body = F.rows(3, [
    ["day", "天数", dayOpts(days, s.day)], ["branch", "分支", brOpts(s.branch, enBr)], ["color_tag", "分类", opts(CATS, s.color_tag || "core")],
    "name:景点/美食名|short_name:地图简称|visit_duration:游玩时长"
   ]) + renderLocatorWidget("spot", s.id, s, st) + F.rows(2, [
    "intro~2:亮点介绍|price_badge:价格角标|booking_badge:预约角标|ticket_adult:成人票|ticket_child_student:儿童/学生票|ticket_extra:附加项|booking_detail:预约详情",
    ["doc_note", `<span>备注</span>${btn("sync-spot-ticket", "🎫 一键同步到【抢票预约】清单", "a", did(s.id))}`, { span: 2 }]
   ]);
   return spotCard(s, st.expandedSpotId, 0, `${esc(s.day)} · ${cm[1]}`, cm[2], `${esc(s.city || "")} · 🎫 ${esc(s.price_badge || "免费")}`, body);
  }, card("提示", "", hint("当前暂无景点或美食打卡点，点击右上角「+ 新增景点 / 美食打卡点」开始添加。")));

  return pHead("📍 景点与美食管理", `共 ${all.length} 处（显示 ${list.length} 处）`, ig((all.length ? btn("clear-spots", "🗑️ 清空景点", "d") : "") + btn("add-spot", "+ 新增景点 / 美食打卡点", "btn-primary"))) +
   chips("filter-spot-day", dF, cs.map(c => [c, c === "ALL" ? "全部天数" : esc(c)])) +
   chips("filter-spot-cat", cF, [["ALL", "全部分类"], ...CATS]) + cards;
 }

 /* 7. Step 5 */
 function renderStep5(project, ui) {
  const p = project || {}, st = ui || {}, days = arr(p.days), segs = arr(p.segmentsOver20km);
  const routed = days.filter(d => arr(d.paths).some(x => x && x.length >= 2)).length;
  const enBr = Boolean(p.meta && p.meta.enableBranches), dis = st.isRouting ? "disabled" : "";

  const rCard = card("🛣️ 路线规划引擎", ig(`<span class="section-card-sub">轨迹 ${routed}/${days.length} 天</span>` + (routed ? btn("clear-route-paths", "🗑️ 清空轨迹", "d") : "")),
   div("filter-bar",
    btn("rebuild-routes-auto", "🛣️ 一键规划真实高速/国道自驾轨迹 (在线OSRM优先，离线自动切换内置高速网)", "btn-emerald", dis) +
    btn("rebuild-routes-offline", "⚡ 纯离线内置高速图谱极速重算", "btn-soft-sky", dis)) +
   hint(esc(st.routeStatusText || "就绪：按站点顺序计算公路折线与 >20km 路段。")),
   "background:#ecfdf5;border-color:#6ee7b7;");

  const sCards = mapOr(segs, sg => card(
   `<span class="entity-badge">${esc(sg.day)}</span> ${esc(sg.from)} → ${esc(sg.to)} (${Number(sg.distance_km) || 0}km)`,
   `<span>${fDel("segment", sg.id)}</span>`,
   bindEnt("segment", sg.id, sg).rows(4, [
    ["day", "天数", dayOpts(days, sg.day)], ["branch", "分支", brOpts(sg.branch, enBr)],
    "from:起点|to:终点|distance_km#:里程km|road_name:高速/国道|normal_time:平日耗时|festival_time:高峰耗时|congestion_risk:风险|bottleneck_note*3:备注"
   ]), "", `data-segment-card="${esc(sg.id)}"`), card("提示", "", hint("暂无长途路段。")));

  return rCard + pHead("📏 >20km 长途路段", `共 ${segs.length} 条`, ig((segs.length ? btn("clear-segments", "🗑️ 清空路段", "d") : "") + btn("add-segment", "+ 手动新增路段", "btn-sm btn-primary"))) + sCards;
 }

 /* 8. Step 6 */
 function renderStep6(project, ui) {
  const p = project || {}, st = ui || {}, days = arr(p.days), meta = p.meta || {};
  const bn = meta.ticketAlarmBanner || {}, alarms = arr(bn.items);
  const tgs = arr(p.ticketGuide), congs = arr(p.congestionPoints), tips = arr(p.tips);
  const totalGuides = alarms.length + tgs.length + congs.length + tips.length;

  const calc = subBox("🧮 抢票日期自动倒推器", btn("calc-ticket-alarm", "➕ 推算并加入抢票闹钟", "a"), grid(4,
   fld("游玩日期", rawInp(`id="calcPlayDate"`, meta.startDate, { type: "date" })) +
   fld("提前天数", rawInp(`id="calcAdvanceDays"`, 7, { type: "number", min: 0 })) +
   fld("放票时间", rawInp(`id="calcReleaseTime"`, "07:00")) +
   fld("景点名", rawInp(`id="calcSpotName"`, "", { ph: "南京博物院" }))
  ));

  const alarmHtml = bindPath("meta.ticketAlarmBanner.", { title: bn.title || "⏰ 核心抢票日历闹钟" }, 1).rows(1, "title:横幅标题") +
   `<div style="margin-top:7px;">${calc}</div>` +
   div("field-label", `<span>提醒条目 (${alarms.length})</span>` + ig((alarms.length ? btn("clear-alarms", "🗑️ 清空提醒", "d") : "") + btn("add-alarm-item", "+ 新增提醒", "x")), `style="margin:8px 0 5px;"`) +
   alarms.map((t, i) => iRow("alarmItem", i, "del-alarm-item", [["text", t, { st: "flex:1;" }]])).join("");

  const tgHtml = mapOr(tgs, tg => subBox(
   chk(ea("ticket", "id", tg.id, "urgent"), tg.urgent, " 🔥 必抢"),
   btn("del-ticket", "删除", "d", did(tg.id)),
   bindEnt("ticket", tg.id, tg).rows(3, "day:天数|name:景点名|price:票价|child_student:优待票|release_rule:放票规则|channel:渠道|example:举例|tips*2:贴士")
  ), hint("暂无抢票项。"));

  const cgHtml = mapOr(congs, cp => subBox(
   `<span class="entity-badge danger">${esc(cp.day)} · ${esc(cp.name)}</span>`, fDel("congestion", cp.id),
   bindEnt("congestion", cp.id, cp).rows(3, [["day", "天数", dayOpts(days, cp.day)], "name:堵点名|road:道路|level:等级|peak_hours*2:高峰时段|reason*3:原因|bypass_tip*3:绕行建议"]) +
   renderLocatorWidget("congestion", cp.id, cp, st), 1), hint("暂无易堵预警点。"));

  const tipHtml = mapOr(tips, tp => subBox(`贴士 #${esc(tp.num)}`,
   btn("del-tip", "删除", "d", did(tp.id)),
   bindEnt("tip", tp.id, tp).rows(3, "num:序号|title*2:标题|content~3:内容")
  ), hint("暂无出行贴士。"));

  return pHead("🎫 抢票 · 避堵 · 出行贴士", `共 ${totalGuides} 条指南与提醒`, totalGuides ? btn("clear-all-guides", "🗑️ 清空本页全部", "d") : "") +
   card("⏰ 抢票闹钟横幅", chk(`data-bind="meta.ticketAlarmBanner.enabled"`, bn.enabled, " 启用"), alarmHtml, "background:var(--amber-soft);border-color:var(--amber-border);") +
   card(`🎫 抢票清单 (${tgs.length})`, ig((tgs.length ? btn("clear-tickets", "🗑️ 清空抢票", "d") : "") + btn("add-ticket", "+ 新增抢票项", "p")), tgHtml) +
   card(`🚨 易堵预警点 (${congs.length})`, ig((congs.length ? btn("clear-congestions", "🗑️ 清空堵点", "d") : "") + btn("add-congestion", "+ 新增易堵预警点", "d")), cgHtml) +
   card(`💡 出行贴士 (${tips.length})`, ig((tips.length ? btn("clear-tips", "🗑️ 清空贴士", "d") : "") + btn("add-tip", "+ 新增出行贴士", "s")), tipHtml);
 }

 function renderHealthChecklist(project) {
  const p = project || {}, days = arr(p.days), spots = arr(p.spots);
  const hotels = spots.filter(isHotelSpot), scenic = spots.filter(s => !isHotelSpot(s));
  const bad = spots.filter(s => {
   const c = s.coords;
   return !Array.isArray(c) || c.length < 2 || !Number.isFinite(+c[0]) || !Number.isFinite(+c[1]) ||
    (Math.abs(+c[0] - 116.4074) < 0.0005 && Math.abs(+c[1] - 39.9042) < 0.0005 && !/北京/.test((s.name || "") + (s.city || "")));
  });
  const multi = days.filter(d => arr(d.spot_ids).length >= 2), routed = multi.filter(d => arr(d.paths).some(x => x && x.length >= 2));
  return div("health-list", [
   [days.length > 0, "📅 每日行程", `${days.length} 天`],
   [hotels.length > 0, "🏨 已订酒店", `${hotels.length} 处`],
   [scenic.length > 0, "📍 景点美食", `${scenic.length} 处`],
   [bad.length === 0, "🧭 坐标检查", bad.length === 0 ? "全部坐标有效" : `${bad.length} 处默认坐标待定位`],
   [multi.length === 0 || routed.length === multi.length, "🛣️ 路线覆盖", `${routed.length}/${multi.length} 天已规划轨迹`]
  ].map(([ok, l, d]) => div("health-item " + (ok ? "ok" : "warn"), `<b>${ok ? "✅" : "⚠️"} ${esc(l)}</b><span>${esc(d)}</span>`)).join(""));
 }

 /* 9. Step 7 */
 function renderStep7(project, ui) {
  const p = project || {}, st = ui || {}, exp = p.expenses || {};
  const cats = arr(exp.categories), daily = arr(exp.daily);
  const fxRates = (exp.fxRates && typeof exp.fxRates === "object") ? exp.fxRates : {};
  const fxEntries = Object.entries(fxRates).filter(([code]) => code && code !== "CNY");
  const activeFxCodes = fxEntries.map(([code]) => code);
  const nextAddCode = FX_ORDER.find(c => !fxRates[c]) || "EUR";
  const allCurList = ["CNY", ...activeFxCodes, ...FX_ORDER.filter(c => !activeFxCodes.includes(c))];
  const curSelOpts = cur => opts(allCurList.map(code => {
   const m = FX_DEFAULTS[code];
   return [code, m ? `${code} ${m.sym}` : code];
  }), cur || "CNY");

  const fxBox = div("fx-subbox",
   div("field-label", `<span>💱 出境游多币种汇率折算</span><span class="field-hint">基准结算币种：人民币 CNY (¥)</span>`, `style="margin-bottom:6px;"`) +
   ig(
    `<select class="sel sel-sm" id="selAddFxCurrency" style="flex:1;">` +
    opts(FX_ORDER.map(code => {
     const m = FX_DEFAULTS[code];
     return [code, `${code} ${m.name} (${m.sym} · 参考 ${m.rate})`];
    }), nextAddCode) +
    `</select>` +
    btn("add-fx-rate", "+ 添加外币汇率", "i"),
    fxEntries.length ? "margin-bottom:7px;" : ""
   ) +
   (fxEntries.length ? div("fx-rate-list", fxEntries.map(([code, rVal]) => {
    const m = FX_DEFAULTS[code] || { code, name: code, rate: 1 };
    const rateNum = Number(rVal) || m.rate;
    const uHint = fxSmallUnitHint(code, rateNum);
    return div("fx-rate-row",
     `<span class="fx-rate-lbl">1 <b>${esc(code)} ${esc(m.name)}</b> =</span>` +
     rawInp(`data-entity="fxRate" data-code="${esc(code)}" data-field="rate"`, rateNum, { type: "number", step: "0.0001", min: 0, cls: "inp inp-sm fx-rate-inp" }) +
     `<span class="fx-rate-unit">元 (CNY)</span>` +
     `<span class="fx-rate-hint">${esc(uHint)}</span>` +
     btn("del-fx-rate", "✕", "d", `data-code="${esc(code)}"`),
     `data-fx-row="${esc(code)}"`);
   }).join("")) : "")
  );

  const base = Math.max(Number(exp.total) || 0, cats.reduce((a, c) => a + (Number(c.amount) || 0), 0), 1);
  const fn = st.exportFilename || (((p.meta && p.meta.brandTitle) || "旅行攻略地图").replace(/[\\/:*?"<>|\s]+/g, "_") + ".html");
  const E = bindPath("expenses.", { panelTitle: exp.panelTitle || "费用总览", total: Number(exp.total) || 0, currencyUnit: exp.currencyUnit || "元", note: exp.note || "" }, 1);

  const expHtml = swRow("启用费用账单模块", "展示分项占比条与每日明细", "expenses.enabled", exp.enabled) +
   E.rows(3, ["panelTitle:标题", ["total", "总额", { type: "number", step: "0.01" }], "currencyUnit:单位|note*3:说明"]) +
   fxBox +
   (cats.length ? div("expense-bar-preview", cats.map(c => `<span style="width:${Math.max(2, ((Number(c.amount) || 0) / base) * 100).toFixed(1)}%;background:${esc(c.color || "#0284c7")}"></span>`).join("")) : "") +
   rowHdr(`📊 分类支出 (${cats.length})`, "add-expense-cat", "+ 新增分类") +
   cats.map((c, i) => {
    const cur = String(c.currency || "CNY").toUpperCase();
    const isFx = cur !== "CNY";
    const inpVal = isFx ? (Number(c.origAmount != null ? c.origAmount : c.amount) || 0) : (Number(c.amount) || 0);
    return ig(
     clr(ea("expenseCat", "idx", i, "color"), c.color || "#0284c7") +
     rawInp(ea("expenseCat", "idx", i, "name"), c.name, { st: "flex:1;min-width:68px;", ph: "分类" }) +
     sel(ea("expenseCat", "idx", i, "currency"), curSelOpts(cur), "width:84px;padding:4px 4px;") +
     rawInp(ea("expenseCat", "idx", i, isFx ? "origAmount" : "amount"), inpVal, { type: "number", step: "0.01", st: "width:78px;" }) +
     (isFx ? `<span class="fx-cny-pill" data-fx-pill="cat_${i}">≈ ¥${esc(fmtMoney(c.amount))}</span>` : "") +
     rawInp(ea("expenseCat", "idx", i, "percent"), c.percent != null ? c.percent : "", { type: "number", step: "0.1", st: "width:54px;", ph: "%" }) +
     btn("del-expense-cat", "✕", "d", `data-idx="${i}"`),
     "margin-bottom:5px;flex-wrap:wrap;"
    );
   }).join("") +
   rowHdr(`📅 每日明细 (${daily.length})`, "add-expense-daily", "+ 新增明细") +
   daily.map((r, i) => {
    const cur = String(r.currency || "CNY").toUpperCase();
    const isFx = cur !== "CNY";
    const inpVal = isFx ? (Number(r.origAmount != null ? r.origAmount : r.amount) || 0) : (Number(r.amount) || 0);
    return ig(
     rawInp(ea("expenseDaily", "idx", i, "day"), r.day, { st: "width:46px;", ph: "D1" }) +
     rawInp(ea("expenseDaily", "idx", i, "date"), r.date, { st: "width:62px;", ph: "日期" }) +
     rawInp(ea("expenseDaily", "idx", i, "route"), r.route, { st: "flex:1;min-width:70px;", ph: "说明" }) +
     sel(ea("expenseDaily", "idx", i, "currency"), curSelOpts(cur), "width:84px;padding:4px 4px;") +
     rawInp(ea("expenseDaily", "idx", i, isFx ? "origAmount" : "amount"), inpVal, { type: "number", step: "0.01", st: "width:76px;" }) +
     (isFx ? `<span class="fx-cny-pill" data-fx-pill="daily_${i}">≈ ¥${esc(fmtMoney(r.amount))}</span>` : "") +
     btn("del-expense-daily", "✕", "d", `data-idx="${i}"`),
     "margin-bottom:5px;flex-wrap:wrap;"
    );
   }).join("");

  const expCenter = renderHealthChecklist(p) +
   fld("导出 HTML 文件名", rawInp(`id="inpExportFilename" data-act="export-filename-input"`, fn, { cls: "inp" }), 0, "margin-top:10px;") +
   div("filter-bar",
    btn("open-preview", "🖥️ 全屏真机沙箱预览", "btn-soft-sky") +
    btn("export-html", "🚀 生成并下载独立 HTML", "btn-primary") +
    btn("save-json", "💾 导出工程 JSON", "btn-soft-indigo"), `style="margin:10px 0 0;"`);

  const hasExpData = Boolean(Number(exp.total) || cats.length || daily.length || fxEntries.length);
  return card("💰 预算账单", ig((hasExpData ? btn("clear-expenses", "🗑️ 清空账单", "d") : "") + btn("recalc-expenses", "🔄 自动汇总重算", "s")), expHtml) +
   card("🩺 工程健康检查清单 & 🚀 导出中心", "", expCenter, "border-color:var(--sky-border);background:#f8fcff;");
 }

 const StudioPanels = {
  FX_DEFAULTS, fmtMoney, fxSmallUnitHint,
  esc, isHotelSpot, extractDateNote, composeDayTitle, inferDayMode, formatDaySub,
  renderLocatorWidget, renderHealthChecklist,
  renderStep1, renderStep2, renderStep3, renderStep4, renderStep5, renderStep6, renderStep7
 };

 root.StudioPanels = StudioPanels;
 if (typeof module !== "undefined" && module.exports) module.exports = StudioPanels;
})(typeof window !== "undefined" ? window : globalThis);
