#!/usr/bin/env node
"use strict";

const fs = require("fs"), path = require("path"), vm = require("vm"), zlib = require("zlib");
const STUDIO_DIR = path.resolve(__dirname, ".."), REPO_ROOT = path.resolve(STUDIO_DIR, "..");

let total = 0, failed = 0;
const failures = [], rounds = {};
const startRound = (id, title) => { rounds[id] = { title, passed: 0, failed: 0 }; console.log(`\n=== ROUND ${id}: ${title} ===`); };
const ok = msg => console.log(`  ✅ ${msg}`);

function assert(cond, msg, r) {
  total++;
  if (cond) { if (r && rounds[r]) rounds[r].passed++; }
  else { failed++; if (r && rounds[r]) rounds[r].failed++; failures.push(`[R${r}] ${msg}`); console.error(`  ❌ FAIL: ${msg}`); }
}

function createBrowserCtx(html) {
  const els = new Map(), store = new Map();
  const mkCls = (init = "") => {
    const s = new Set(String(init || "").split(/\s+/).filter(Boolean));
    return { add: (...a) => a.forEach(x => x && s.add(x)), remove: (...a) => a.forEach(x => s.delete(x)),
      toggle: (c, f) => { const on = f !== undefined ? !!f : !s.has(c); on ? s.add(c) : s.delete(c); return on; }, contains: c => s.has(c) };
  };
  const mkEl = (tag = "div", id = "", cls = "", attrs = {}) => {
    const ds = {}, fn = () => {};
    Object.keys(attrs).forEach(k => { if (k.startsWith("data-")) ds[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = attrs[k]; });
    const el = {
      tagName: tag.toUpperCase(), id, className: cls, classList: mkCls(cls), dataset: ds, attributes: { ...attrs },
      style: { setProperty: fn, removeProperty: fn }, innerHTML: "", textContent: "",
      value: attrs.value || "", checked: "checked" in attrs, disabled: "disabled" in attrs, clientWidth: 960, clientHeight: 680, children: [],
      addEventListener: fn, removeEventListener: fn,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 680, right: 960, bottom: 680 }),
      getAttribute: n => (n === "id" ? el.id : el.attributes[n] ?? null), setAttribute: (n, v) => { el.attributes[n] = String(v); },
      querySelector: () => null, querySelectorAll: () => [], closest: () => null,
      appendChild: c => (el.children.push(c), c), removeChild: c => c, remove: fn, click: fn, focus: fn, blur: fn, scrollIntoView: fn,
      getContext: () => ({ drawImage: fn }), toDataURL: () => "data:image/jpeg;base64,"
    };
    return el;
  };
  for (const m of html.matchAll(/<([a-zA-Z0-9]+)\b([^>]*?)>/g)) {
    const idM = /\bid=["']([^"']+)["']/.exec(m[2]); if (!idM) continue;
    const clsM = /\bclass=["']([^"']+)["']/.exec(m[2]), attrs = {};
    for (const am of m[2].matchAll(/([a-zA-Z_:][\w:.-]*)(?:=["']([^"']*)["'])?/g)) attrs[am[1]] = am[2] ?? "";
    els.set(idM[1], mkEl(m[1], idM[1], clsM ? clsM[1] : "", attrs));
  }
  const doc = {
    readyState: "complete", documentElement: mkEl("html"), body: mkEl("body"), head: mkEl("head"), currentScript: null,
    getElementById: id => els.get(String(id)) || null, createElement: t => mkEl(t),
    querySelector: s => (/^#([\w-]+)$/.test(s) ? els.get(s.slice(1)) || null : null), querySelectorAll: () => [], addEventListener: () => {}
  };
  const sb = {
    console, Math, Date, JSON, Array, Object, String, Number, Boolean, RegExp, Map, Set, WeakMap, WeakSet,
    Promise, Error, TypeError, RangeError, SyntaxError, Uint8Array, Int32Array, Float64Array, ArrayBuffer, DataView,
    TextEncoder, TextDecoder, URL, Blob, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    setTimeout: () => 1, clearTimeout: () => {}, requestAnimationFrame: fn => (typeof fn === "function" && fn(), 1),
    ResizeObserver: function () { this.observe = () => {}; this.disconnect = () => {}; },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    matchMedia: () => ({ matches: false, addEventListener: () => {} }), addEventListener: () => {}, document: doc, process, require
  };
  sb.window = sb.globalThis = sb.self = sb;
  return { ctx: vm.createContext(sb), els };
}

function checkHtml(html, lbl, r) {
  assert(typeof html === "string" && html.length > 2000 && html.startsWith("<!DOCTYPE html>"), `${lbl}: valid HTML`, r);
  assert(!/<script\b[^>]*\bsrc=["']https?:/i.test(html), `${lbl}: zero external CDN`, r);
  let n = 0;
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/type=["']application\/json["']/i.test(m[1] || "")) {
      try { assert(Boolean(JSON.parse(m[2])?.meta), `${lbl}: embedded JSON valid`, r); }
      catch (e) { assert(false, `${lbl}: JSON error: ${e.message}`, r); }
    } else {
      n++;
      try { new vm.Script(m[2], { filename: `${lbl}_${n}.js` }); assert(true, `${lbl}: script #${n} valid`, r); }
      catch (e) { assert(false, `${lbl}: script #${n} syntax error: ${e.message}`, r); }
    }
  }
  assert(n >= 1, `${lbl}: >= 1 inline script`, r);
}

function checkCoords(p, lbl, r) {
  let bad = 0;
  const ck = c => { if (!Array.isArray(c) || c.length < 2 || !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || Math.abs(c[0]) > 180 || Math.abs(c[1]) > 90) bad++; };
  (p.spots || []).forEach(s => ck(s.coords));
  (p.days || []).forEach(d => (d.paths || []).forEach(pl => (pl || []).forEach(ck)));
  (p.segmentsOver20km || []).forEach(g => { ck(g.from_coords); ck(g.to_coords); ck(g.mid_coords); (g.path || []).forEach(ck); });
  (p.congestionPoints || []).forEach(c => ck(c.coords));
  assert(bad === 0, `${lbl}: 0 NaN/Infinity coords (bad=${bad})`, r);
}

const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); return c >>> 0; });
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };

function buildZip(entries, bit3 = false) {
  const lps = [], cps = [];
  let off = 0;
  for (const [name, xml] of Object.entries(entries)) {
    const nb = Buffer.from(name), raw = Buffer.from(xml), comp = zlib.deflateRawSync(raw);
    const crc = crc32(raw), flg = bit3 ? 8 : 0, lh = Buffer.alloc(30), cd = Buffer.alloc(46), dd = bit3 ? Buffer.alloc(16) : Buffer.alloc(0);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(flg, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(bit3 ? 0 : crc, 14); lh.writeUInt32LE(bit3 ? 0 : comp.length, 18); lh.writeUInt32LE(bit3 ? 0 : raw.length, 22); lh.writeUInt16LE(nb.length, 26);
    if (bit3) { dd.writeUInt32LE(0x08074b50, 0); dd.writeUInt32LE(crc, 4); dd.writeUInt32LE(comp.length, 8); dd.writeUInt32LE(raw.length, 12); }
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(flg, 8); cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(comp.length, 20); cd.writeUInt32LE(raw.length, 24); cd.writeUInt16LE(nb.length, 28); cd.writeUInt32LE(off, 42);
    lps.push(lh, nb, comp, dd); cps.push(cd, nb); off += 30 + nb.length + comp.length + dd.length;
  }
  const cdBuf = Buffer.concat(cps), eocd = Buffer.alloc(22), n = Object.keys(entries).length;
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(n, 8); eocd.writeUInt16LE(n, 10); eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...lps, cdBuf, eocd]));
}

async function main() {
  const t0 = Date.now();

  // ROUND 1: All 15 Scripts Load & Offline Geo/Routing Accuracy
  startRound(1, "All 15 Scripts Load & Offline Geo/Routing Accuracy");
  const idxHtml = fs.readFileSync(path.join(STUDIO_DIR, "index.html"), "utf8");
  const links = [...idxHtml.matchAll(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map(m => m[1]);
  const scripts = [...idxHtml.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi)].map(m => m[1]);
  assert(links.length >= 1 && scripts.length === 15 && scripts.includes("data/sea-map-pack.js") && scripts.includes("data/world-map-pack.js"),
    `1 CSS + 15 scripts incl. sea-map-pack.js & world-map-pack.js (${links.length}, ${scripts.length})`, 1);
  links.forEach(h => assert(!/^(?:https?:)?\/\//i.test(h) && fs.existsSync(path.join(STUDIO_DIR, h)), `CSS on disk: ${h}`, 1));

  const { ctx, els } = createBrowserCtx(idxHtml);
  scripts.forEach((src, i) => {
    const fp = path.join(STUDIO_DIR, src);
    assert(!/^(?:https?:)?\/\//i.test(src) && fs.existsSync(fp), `Script #${i + 1} exists: ${src}`, 1);
    try { vm.runInContext(fs.readFileSync(fp, "utf8"), ctx, { filename: fp }); assert(true, `Loaded ${src}`, 1); }
    catch (e) { assert(false, `Load error ${src}: ${e.message}`, 1); }
  });
  ok(`Loaded ${links.length} CSS + ${scripts.length} scripts in exact HTML order.`);

  const { BUILTIN_CITIES_GEO: CG, BUILTIN_COUNTIES_GEO: KTG, BUILTIN_MAP_EXTRA: ME, BUILTIN_PRESETS: PR,
    GeoRoutingEngine: GE, TravelXlsxParser: XP, TravelMapImporter: IM, TravelMapExporter: EX, StudioPanels: SP, StudioMapController: MC } = ctx;

  assert(CG.features.length >= 370, `Cities >= 370`, 1);
  assert(KTG.features.length >= 2850, `Counties >= 2850`, 1);
  assert(ME.placesDB.length >= 600, `placesDB >= 600`, 1);
  assert(PR.anhui2027.spots.length === 67, `anhui2027.spots === 67`, 1);
  assert(PR.xiaoxinganling.days.length === 10, `xiaoxinganling.days === 10`, 1);

  const tHrb = GE.searchOffline("虎园", 5, { contextCities: ["哈尔滨"] })[0], tMdj = GE.searchOffline("虎园", 5, { contextCities: ["牡丹江"] })[0];
  const mHrb = GE.searchOffline("省博", 5, { contextCities: ["哈尔滨"] })[0], mHf = GE.searchOffline("省博", 5, { contextCities: ["合肥"] })[0];
  const ht = GE.searchOffline("汉庭中央大街", 5, { contextCities: ["哈尔滨"] })[0], gly = GE.searchOffline("鼓浪屿", 5, { contextCities: ["厦门"] })[0];
  assert(Boolean(/哈尔滨/.test(tHrb?.city) && /牡丹江/.test(tMdj?.city) && GE.haversineKm(tHrb.coords, tMdj.coords) > 150), `"虎园" disambiguated`, 1);
  assert(Boolean(/哈尔滨/.test(mHrb?.city) && /合肥/.test(mHf?.city) && GE.haversineKm(mHrb.coords, mHf.coords) > 1000), `"省博" disambiguated`, 1);
  assert(Boolean(/哈尔滨/.test(ht?.city) && Math.abs(ht.coords[0] - 126.61) < 0.3), `"汉庭中央大街" in ["哈尔滨"]`, 1);
  assert(Boolean(/厦门/.test(gly?.city) && Math.abs(gly.coords[0] - 118.07) < 0.2), `"鼓浪屿" in ["厦门"]`, 1);
  assert(/黑龙江/.test(GE.reverseGeocodeOffline(126.6213, 45.7732).province) && /福建/.test(GE.reverseGeocodeOffline(118.0894, 24.4798).province), `reverseGeocodeOffline`, 1);
  assert(GE.reverseGeocodeOffline(NaN, NaN).label === "", `reverseGeocodeOffline NaN`, 1);

  const wgs = [116.391349, 39.907375], gcj = GE.wgs84ToGcj02(wgs[0], wgs[1]);
  const pG = GE.parseCoordInput(`${gcj[0]}, ${gcj[1]}`, "GCJ02"), pB = GE.parseCoordInput("116.403963, 39.915119", "BD09"), pS = GE.parseCoordInput("31.8206, 117.2272", "WGS84");
  assert(Boolean(pG && !pG.swapped && Math.hypot(pG.coords[0] - wgs[0], pG.coords[1] - wgs[1]) < 0.0002), `parseCoordInput GCJ02`, 1);
  assert(Boolean(pB && !pB.swapped && Math.hypot(pB.coords[0] - wgs[0], pB.coords[1] - wgs[1]) < 0.001), `parseCoordInput BD09`, 1);
  assert(Boolean(pS && pS.swapped && Math.abs(pS.coords[0] - 117.2272) < 1e-5), `parseCoordInput swapped lat/lng`, 1);
  assert(GE.parseCoordInput("bad_input", "WGS84") === null && GE.parseCoordInput("0,0", "WGS84") === null, `parseCoordInput invalid -> null`, 1);
  ok(`Datasets (${CG.features.length} cities, ${KTG.features.length} counties, ${ME.placesDB.length} POIs) & geocoding/coords verified.`);

  // ROUND 2: All Real .xlsx Files
  startRound(2, "All Real .xlsx Files in /Users/dongwang/Documents/Wangda/travel-maps");
  const xxlPath = path.join(REPO_ROOT, "2024929-1007十一东北小兴安岭赏秋行.xlsx");
  const { project: xxlP } = await XP.parseXlsxToProject(new Uint8Array(fs.readFileSync(xxlPath)), { fileName: path.basename(xxlPath), geoEngine: GE });
  assert(/东北小兴安岭/.test(xxlP.meta.title), `Title contains 东北小兴安岭`, 2);
  assert(xxlP.days.length === 10 && JSON.stringify(xxlP.days.map(d => d.day)) === JSON.stringify(["D0","D1","D2","D3","D4","D5","D6","D7","D8","D9"]), `10 days D0..D9 (合计 excluded)`, 2);
  const hljH = xxlP.spots.filter(s => s.is_hotel && s.coords[0] >= 122 && s.coords[0] <= 135.2 && s.coords[1] >= 43.4 && s.coords[1] <= 53.6);
  const scSp = xxlP.spots.filter(s => !s.is_hotel);
  assert(hljH.length >= 7 && scSp.length >= 15, `HLJ hotels=${hljH.length}, scenic/food=${scSp.length}`, 2);
  assert(xxlP.expenses.total === 14486.17, `expenses.total === 14486.17`, 2);
  assert(xxlP.days.filter(d => d.paths?.some(p => p.length >= 2)).length >= 8 && xxlP.segmentsOver20km.length >= 5, `Offline routes & >20km segments`, 2);
  checkCoords(xxlP, "Xiaoxinganling XLSX", 2);
  checkHtml(EX.generateStandaloneHtml(xxlP), "Xiaoxinganling Export", 2);
  ok(`Deep check: "${xxlP.meta.title}" -> 10 days, ${hljH.length} HLJ hotels, ${scSp.length} spots, ¥${xxlP.expenses.total}.`);

  const otherXlsx = [];
  for (const e of fs.readdirSync(REPO_ROOT, { withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith(".xlsx") && e.name !== path.basename(xxlPath)) otherXlsx.push(path.join(REPO_ROOT, e.name));
    else if (e.isDirectory() && e.name !== "generate_tool" && !e.name.startsWith(".")) {
      for (const f of fs.readdirSync(path.join(REPO_ROOT, e.name))) {
        if (f.endsWith(".xlsx") && !(e.name === "小兴安岭2024十一" && f === path.basename(xxlPath))) otherXlsx.push(path.join(REPO_ROOT, e.name, f));
      }
    }
  }
  otherXlsx.sort();
  assert(otherXlsx.length >= 8, `Found ${otherXlsx.length} other .xlsx files`, 2);
  let otherP = null;
  for (const xf of otherXlsx) {
    const rel = path.relative(REPO_ROOT, xf);
    const { project: p } = await XP.parseXlsxToProject(new Uint8Array(fs.readFileSync(xf)), { fileName: path.basename(xf), geoEngine: GE });
    if (!otherP) otherP = p;
    assert(p.days.length >= 3, `${rel}: >= 3 days`, 2);
    checkCoords(p, rel, 2);
    checkHtml(EX.generateStandaloneHtml(p), rel, 2);
    ok(`${rel}: ${p.days.length} days, ${p.spots.length} spots, ¥${p.expenses.total || 0}`);
  }

  // ROUND 3: Adversarial Edge Cases
  startRound(3, "Adversarial Edge Cases");
  const getRb = h => JSON.parse((/const\s+REGION_BOUNDS\s*=\s*(\{[^\n;]+\});/.exec(h) || [])[1] || "null");

  const eHtml = EX.generateStandaloneHtml(Object.assign(PR.createBlankProject(), { spots: [], days: [] }));
  checkHtml(eHtml, "3.1 Empty 0-spot", 3);
  const eRb = getRb(eHtml);
  assert(Boolean(eRb?.ALL?.every(Number.isFinite) && eRb.ALL[2] > eRb.ALL[0] && eRb.ALL[3] > eRb.ALL[1]), "3.1 Finite REGION_BOUNDS", 3);

  const sHtml = EX.generateStandaloneHtml({
    meta: { title: "单点" }, days: [{ id: "D1_MAIN", day: "D1", spot_ids: ["H1"], paths: [] }],
    spots: [{ id: "H1", day: "D1", is_hotel: true, category: "stay", color_tag: "hotel", name: "单酒店", coords: [118.3125, 29.7085] }]
  });
  checkHtml(sHtml, "3.2 Single-spot", 3);
  const sRb = getRb(sHtml);
  assert(Boolean(sRb?.ALL?.every(Number.isFinite) && (sRb.ALL[2] - sRb.ALL[0]) > 0.05 && (sRb.ALL[3] - sRb.ALL[1]) > 0.05), "3.2 Non-zero bounds", 3);

  const dupP = IM.normalizeProject({
    meta: { title: "同坐标" }, days: [{ id: "D1_MAIN", day: "D1", spot_ids: ["S1", "S2"] }],
    spots: [{ id: "S1", day: "D1", name: "A", coords: [117.28, 31.86] }, { id: "S2", day: "D1", name: "B", coords: [117.28, 31.86] }]
  });
  GE.rebuildAllRoutesOfflineSync(dupP, 20);
  const dLeg = await GE.planLegRoute([117.28, 31.86], [117.28, 31.86], "offline", "drive");
  assert(Number.isFinite(dLeg.distance_km) && dLeg.path.every(c => Number.isFinite(c[0]) && Number.isFinite(c[1])), "3.3 0 NaNs in routing", 3);
  checkCoords(dupP, "3.3 Identical coords", 3);

  const evil = `</script><script>alert(1)</script>"'\\\`\${x}\u2028\u2029`, evilBg = `https://example.com/c.jpg?a=")'\\</style><script>alert(2)</script>\u2028\u2029`;
  const xssP = IM.normalizeProject({
    meta: { id: "x_" + evil, title: evil, brandTitle: evil, coverImage: evilBg, passwordGate: { enabled: true, password: evil, title: evil, ttlHours: 8 } },
    days: [{ id: "D1_MAIN", day: "D1", name: evil, spot_ids: ["HX"] }],
    spots: [{ id: "HX", day: "D1", is_hotel: true, category: "stay", color_tag: "hotel", name: "H" + evil, intro: "I\n" + evil, coords: [118.16, 30.08] }]
  });
  const xssH = EX.generateStandaloneHtml(xssP, { embedProjectJson: true });
  checkHtml(xssH, "3.4 XSS export", 3);
  assert(!xssH.includes("<script>alert(1)</script>") && !xssH.includes("<script>alert(2)</script>"), "3.4 XSS neutralized", 3);
  const xRt = IM.importFromHtml(xssH), xFb = IM.importFromHtml(EX.generateStandaloneHtml(xssP, { embedProjectJson: false }));
  assert(xRt.spots[0].name === xssP.spots[0].name && xRt.spots[0].intro === xssP.spots[0].intro &&
    xRt.meta.coverImage === xssP.meta.coverImage && xRt.meta.passwordGate.password === xssP.meta.passwordGate.password, "3.4 Lossless round-trip", 3);
  assert(xFb.spots[0].name === xssP.spots[0].name && xFb.meta.passwordGate.password === xssP.meta.passwordGate.password, "3.4b Fallback AST round-trip", 3);

  const ssItems = ["合成测试","日期","目的地","具体行程","景点","住宿","名称","门票","价格",
    "<r><t>哈尔滨</t></r><rPh><t>hrb</t></rPh>","<r><t>东北虎林园</t></r><rPh><t>hly</t></rPh>",
    "汉庭中央大街","哈尔滨-牡丹江","横道河子虎园","牡丹江星程酒店","牡丹江-伊春","鹿溪牧场","伊春宾馆"]
    .map(s => `<si>${s.startsWith("<") ? s : `<t>${s}</t>`}</si>`).join("");
  const synBuf = buildZip({
    "xl/workbook.xml": `<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/><sheet name="Sheet2" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet><numFmts><numFmt numFmtId="165" formatCode="m.d"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="165"/></cellXfs></styleSheet>`,
    "xl/sharedStrings.xml": `<sst>${ssItems}</sst>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>空</t></is></c></row></sheetData></worksheet>`,
    "xl/worksheets/sheet2.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row>` +
      `<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="s"><v>2</v></c><c r="C2" t="s"><v>3</v></c><c r="D2" t="s"><v>4</v></c><c r="F2" t="s"><v>5</v></c></row>` +
      `<row r="3"><c r="D3" t="s"><v>6</v></c><c r="E3" t="s"><v>7</v></c><c r="F3" t="s"><v>6</v></c><c r="G3" t="s"><v>8</v></c></row>` +
      `<row r="4"><c r="A4" s="1"><v>45386</v></c><c r="B4" t="s"><v>9</v></c><c r="C4" t="inlineStr"><is><r><t>中央大街</t></r><rPh><t>zy</t></rPh></is></c><c r="D4" t="s"><v>10</v></c><c r="E4"><v>110</v></c><c r="F4" t="s"><v>11</v></c><c r="G4"><v>360</v></c></row>` +
      `<row r="5"><c r="A5" s="1"><v>45387</v></c><c r="B5" t="s"><v>12</v></c><c r="D5" t="s"><v>13</v></c><c r="E5" t="e"><v>#REF!</v></c><c r="F5" t="s"><v>14</v></c><c r="G5"><v>280</v></c></row>` +
      `<row r="6"><c r="A6" s="1"><v>45388</v></c><c r="B6" t="s"><v>15</v></c><c r="D6" t="s"><v>16</v></c><c r="E6"><v>65</v></c><c r="F6" t="s"><v>17</v></c><c r="G6"><v>320</v></c></row>` +
      `</sheetData><mergeCells><mergeCell ref="A2:A3"/><mergeCell ref="B2:B3"/><mergeCell ref="C2:C3"/><mergeCell ref="D2:E2"/><mergeCell ref="F2:G2"/></mergeCells></worksheet>`
  }, true);

  const synRes = await XP.parseXlsxToProject(synBuf, { fileName: "tricky.xlsx", geoEngine: GE }), synP = synRes.project;
  assert(synRes.report.sheetName === "Sheet2", `3.5(a,b) Bit-3 ZIP + Sheet2`, 3);
  assert(JSON.stringify(synP.days.map(d => d.day)) === JSON.stringify(["D1","D2","D3"]), `3.5(g) Auto-increment D1..D3`, 3);
  assert(/4\.4/.test(synP.days[0].day_title), `3.5(e) Serial 45386 -> 4.4`, 3);
  assert(synP.spots.some(s => s.name === "东北虎林园") && !/hrb|hly/i.test(JSON.stringify(synP)), `3.5(c) <rPh> stripped`, 3);
  assert(!JSON.stringify(synP).includes("#REF!"), `3.5(d) #REF! ignored`, 3);
  assert(synP.expenses.total === 1135, `3.5(f) 2-row merged header costs === 1135`, 3);
  checkCoords(synP, "3.5 Synthetic XLSX", 3);
  checkHtml(EX.generateStandaloneHtml(synP), "3.5 Export", 3);
  ok(`Edge cases 3.1..3.5 (including synthetic tricky XLSX a..g) passed.`);

  const htmlTrips = fs.readdirSync(REPO_ROOT, { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name !== "generate_tool" && !e.name.startsWith(".") && fs.existsSync(path.join(REPO_ROOT, e.name, "index.html")))
    .map(e => path.join(REPO_ROOT, e.name, "index.html")).sort();
  assert(htmlTrips.length === 10, `3.6 Found 10 existing */index.html files`, 3);
  for (const hf of htmlTrips) {
    const rel = path.relative(REPO_ROOT, hf), imp = IM.importFromHtml(fs.readFileSync(hf, "utf8"));
    assert(imp.days.length >= 1 && imp.spots.length >= 1, `3.6 ${rel} imported`, 3);
    checkCoords(imp, rel, 3);
    const reH = EX.generateStandaloneHtml(imp, { embedProjectJson: true });
    checkHtml(reH, `re-export ${rel}`, 3);
    const imp2 = IM.importFromHtml(reH);
    assert(imp2.days.length === imp.days.length && imp2.spots.length === imp.spots.length, `3.6 ${rel} round-trip`, 3);
    ok(`Re-exported ${rel}: ${imp.days.length} days, ${imp.spots.length} spots`);
  }

  // ROUND 4: UI Panel Rendering & DOM ID Cross-Check
  startRound(4, "UI Panel Rendering & DOM ID Cross-Check");
  const uiProjs = [["anhui2027", PR.anhui2027], ["xiaoxinganling", PR.xiaoxinganling], ["sea_island", PR.sea_island], ["blank", PR.createBlankProject()], ["xlsx_xxl", xxlP], ["xlsx_other", otherP || synP]];
  const stepHtmls = [];
  for (const [nm, p] of uiProjs) {
    const hId = (p.spots || []).find(s => s.is_hotel)?.id || null, sId = (p.spots || []).find(s => !s.is_hotel)?.id || null;
    for (const ui of [{ expandedDayId: p.days[0]?.id || null, expandedSpotId: hId, spotDayFilter: "ALL", spotCatFilter: "ALL" }, { amapKey: "k", expandedSpotId: sId }]) {
      for (let i = 1; i <= 7; i++) {
        const out = SP["renderStep" + i](p, ui);
        stepHtmls.push(out);
        assert(typeof out === "string" && out.length > 80 && !/\bundefined\b|\bNaN\b|\[object Object\]/.test(out), `${nm} Step${i} clean`, 4);
      }
    }
  }
  ok(`StudioPanels.renderStep1..7 verified on ${uiProjs.length} projects (0 undefined/NaN leaks).`);

  const mapSrc = fs.readFileSync(path.join(STUDIO_DIR, "js/studio-map.js"), "utf8"), appSrc = fs.readFileSync(path.join(STUDIO_DIR, "js/studio-app.js"), "utf8");
  const validIds = new Set(els.keys());
  for (const ch of [...stepHtmls, appSrc]) for (const m of ch.matchAll(/\bid=["']([^"'${}]+)["']/g)) validIds.add(m[1]);

  const scanIds = (src, full) => {
    const s = new Set();
    for (const r of [/getElementById\(\s*["']([^"'${}]+)["']\s*\)/g, /\$\(\s*["']([^"'${}]+)["']\s*\)/g, /\bmodal\(\s*["']([^"'${}]+)["']\s*,/g, /\[\s*["'](badgeCount[A-Za-z]+)["']\s*,/g]) {
      for (const m of src.matchAll(r)) s.add(m[1]);
    }
    if (full) {
      const b = /Object\.entries\(\{([\s\S]*?)\}\)\.forEach\(\(\[id,\s*fn\]\)\s*=>\s*on\(\$\(id\)/.exec(src);
      if (b) for (const m of b[1].matchAll(/\b(btn[A-Za-z0-9_]+)\s*:/g)) s.add(m[1]);
      if (/\$\(\s*["']stepPanel["']\s*\+\s*i\s*\)/.test(src)) for (let i = 1; i <= 7; i++) s.add("stepPanel" + i);
    }
    return [...s];
  };
  const mapIds = scanIds(mapSrc, false), appIds = scanIds(appSrc, true);
  assert(mapIds.length >= 25 && appIds.length >= 50, `Scanned ${mapIds.length} map IDs & ${appIds.length} app IDs`, 4);
  mapIds.forEach(id => assert(validIds.has(id), `studio-map.js #${id} valid`, 4));
  appIds.forEach(id => assert(validIds.has(id), `studio-app.js #${id} valid`, 4));

  const mc = MC.create({ project: PR.anhui2027 });
  uiProjs.forEach(([nm, p]) => { mc.setProject(p, { fitView: true }); mc.zoomBy(1.8); assert(Number.isFinite(mc.view.scale), `Map finite (${nm})`, 4); });
  ok(`Cross-checked ${mapIds.length} studio-map.js IDs & ${appIds.length} studio-app.js IDs -> 100% matched.`);

  // ROUND 5: Southeast Asia 11-Country Map, Transport Auto-Color, Train/Flight Numbers & Date-Note Split
  startRound(5, "Southeast Asia 11-Country Map, Transport Auto-Color, Train/Flight Numbers & Date-Note Split");

  // 5a) All 11 SEA countries in BUILTIN_CITIES_GEO with closed Polygon/MultiPolygon geometries, finite bboxes, 0 NaN & Southern Hemisphere < -5
  const sea11 = ["泰国", "越南", "马来西亚", "新加坡", "印度尼西亚", "菲律宾", "柬埔寨", "老挝", "缅甸", "文莱", "东帝汶"];
  let seaFeatTotal = 0, seaBadRing = 0, seaBadNum = 0, minSeaLat = 90;
  for (const country of sea11) {
    const cfs = CG.features.filter(f => f?.properties?.province === country);
    seaFeatTotal += cfs.length;
    assert(cfs.length >= 1, `5a Country present in BUILTIN_CITIES_GEO: ${country} (${cfs.length})`, 5);
    for (const f of cfs) {
      const bb = f.properties?.bbox;
      if (!Array.isArray(bb) || bb.length !== 4 || !bb.every(Number.isFinite) || bb[2] < bb[0] || bb[3] < bb[1]) seaBadNum++;
      const g = f.geometry;
      const polys = g?.type === "Polygon" ? [g.coordinates] : (g?.type === "MultiPolygon" ? g.coordinates : []);
      if (!polys.length) seaBadRing++;
      for (const poly of polys) {
        for (const ring of poly) {
          if (!Array.isArray(ring) || ring.length < 4) { seaBadRing++; continue; }
          const first = ring[0], last = ring[ring.length - 1];
          if (!first || !last || first[0] !== last[0] || first[1] !== last[1]) seaBadRing++;
          for (const pt of ring) {
            if (!Array.isArray(pt) || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) seaBadNum++;
            else if (pt[1] < minSeaLat) minSeaLat = pt[1];
          }
        }
      }
    }
  }
  assert(seaFeatTotal >= 350 && seaBadRing === 0 && seaBadNum === 0, `5a ${seaFeatTotal} SEA admin-1 features valid (badRing=${seaBadRing}, badNum=${seaBadNum})`, 5);
  assert(minSeaLat < -5, `5a Southern Hemisphere negative latitudes < -5 (minLat=${minSeaLat.toFixed(3)})`, 5);

  // 5b) GE.searchOffline finds all key SEA destinations & IATA airport codes
  const seaQueries = [
    ["曼谷大皇宫", "泰国"], ["普吉岛", "泰国"], ["清迈", "泰国"], ["下龙湾", "越南"], ["富国岛", "越南"],
    ["仙本那", "马来西亚"], ["巴厘岛", "印度尼西亚"], ["吴哥窟", "柬埔寨"], ["长滩岛", "菲律宾"],
    ["琅勃拉邦", "老挝"], ["仰光大金塔", "缅甸"], ["斯里巴加湾", "文莱"], ["BKK", "泰国"], ["SIN", "新加坡"]
  ];
  for (const [q, expCountry] of seaQueries) {
    const hits = GE.searchOffline(q, 5);
    assert(Boolean(hits.length > 0 && hits[0].province === expCountry && Array.isArray(hits[0].coords)), `5b searchOffline("${q}") -> ${hits[0]?.province || "NONE"} (${hits[0]?.name || ""})`, 5);
  }

  // 5c) GE.reverseGeocodeOffline resolves SEA cities & islands including Southern Hemisphere
  const revCases = [
    ["Bangkok", 100.5018, 13.7563, "泰国"],
    ["Bali", 115.1889, -8.4095, "印度尼西亚"],
    ["Semporna/Sabah", 118.611, 4.481, "马来西亚"],
    ["Siem Reap", 103.867, 13.412, "柬埔寨"],
    ["Hanoi", 105.854, 21.028, "越南"]
  ];
  for (const [lbl, lng, lat, expProv] of revCases) {
    const rev = GE.reverseGeocodeOffline(lng, lat);
    assert(rev.province === expProv, `5c reverseGeocodeOffline ${lbl} (${lng}, ${lat}) -> ${rev.province}`, 5);
  }

  // 5d) Overseas GCJ-02 safety vs Mainland China conversion
  const bkkWgs = GE.gcj02ToWgs84(100.5018, 13.7563);
  const baliWgs = GE.gcj02ToWgs84(115.1889, -8.4095);
  const baliParsed = GE.parseCoordInput("-8.4095, 115.1889", "GCJ02");
  const bjConv = GE.gcj02ToWgs84(116.404, 39.915);
  assert(Math.abs(bkkWgs[0] - 100.5018) < 1e-6 && Math.abs(bkkWgs[1] - 13.7563) < 1e-6, `5d Bangkok not shifted by gcj02ToWgs84`, 5);
  assert(Math.abs(baliWgs[0] - 115.1889) < 1e-6 && Math.abs(baliWgs[1] - (-8.4095)) < 1e-6, `5d Bali not shifted by gcj02ToWgs84`, 5);
  assert(Boolean(baliParsed && baliParsed.swapped && Math.abs(baliParsed.coords[0] - 115.1889) < 1e-6 && Math.abs(baliParsed.coords[1] - (-8.4095)) < 1e-6), `5d parseCoordInput("-8.4095, 115.1889", "GCJ02") auto-swaps with 0 Mars distortion`, 5);
  assert(GE.isInMainlandChinaForGcj(116.404, 39.915) && Math.hypot(bjConv[0] - 116.404, bjConv[1] - 39.915) > 0.002, `5d Mainland China Beijing 116.404, 39.915 converts properly`, 5);

  // 5e) sliceGeoDataForProject & EX.generateStandaloneHtml on PR.sea_island & Southern Hemisphere Bali trip
  assert(Boolean(PR.sea_island && PR.sea_island.days.length >= 5 && PR.sea_island.spots.length >= 15), `5e PR.sea_island preset loaded (${PR.sea_island?.days?.length} days)`, 5);
  checkCoords(PR.sea_island, "5e PR.sea_island", 5);
  const seaSlice = GE.sliceGeoDataForProject(PR.sea_island);
  assert(seaSlice.citiesGeo.features.length >= 15 && seaSlice.waterLines.length >= 1 && seaSlice.roadNetwork.length >= 2,
    `5e sliceGeoDataForProject(sea_island) slices ${seaSlice.citiesGeo.features.length} admin polys, ${seaSlice.waterLines.length} rivers, ${seaSlice.roadNetwork.length} roads`, 5);
  const seaHtml = EX.generateStandaloneHtml(PR.sea_island, { embedProjectJson: true });
  checkHtml(seaHtml, "5e sea_island Standalone HTML", 5);
  const seaRb = getRb(seaHtml);
  const seaCosM = /const\s+COS_LAT\s*=\s*([0-9.]+)\s*;/.exec(seaHtml);
  const seaCos = seaCosM ? Number(seaCosM[1]) : NaN;
  assert(Boolean(seaRb?.ALL?.every(Number.isFinite) && seaCos > 0.95 && seaCos <= 1.0), `5e sea_island finite REGION_BOUNDS & equatorial cosLat=${seaCos}`, 5);

  const baliTrip = IM.normalizeProject({
    meta: { title: "巴厘岛南半球环岛游", brandTitle: "🌺 巴厘岛乌布与佩尼达岛4日游" },
    days: [
      { id: "BD1", day: "D1", date_note: "7.18", name: "伍拉赖机场 → 乌鲁瓦图情人崖 → 努沙杜瓦", spot_ids: ["BS1", "BS2", "BH1"] },
      { id: "BD2", day: "D2", date_note: "7.19", name: "努沙杜瓦 → 乌布梯田 → 佩尼达岛", spot_ids: ["BH1", "BS3", "BS4"] }
    ],
    spots: [
      { id: "BS1", day: "D1", name: "巴厘岛伍拉·赖国际机场", coords: [115.1668, -8.7467] },
      { id: "BS2", day: "D1", name: "乌鲁瓦图断崖", coords: [115.0849, -8.8291] },
      { id: "BH1", day: "D1", is_hotel: true, category: "stay", color_tag: "hotel", name: "努沙杜瓦度假酒店", coords: [115.2285, -8.8005] },
      { id: "BS3", day: "D2", name: "乌布德格拉朗梯田", coords: [115.2625, -8.5069] },
      { id: "BS4", day: "D2", name: "佩尼达岛精灵坠崖", coords: [115.4716, -8.7517] }
    ]
  });
  GE.rebuildAllRoutesOfflineSync(baliTrip, 15);
  const baliSlice = GE.sliceGeoDataForProject(baliTrip);
  const baliHtml = EX.generateStandaloneHtml(baliTrip, { sliceData: baliSlice, embedProjectJson: true });
  checkCoords(baliTrip, "5e Bali Southern Hemisphere", 5);
  checkHtml(baliHtml, "5e Bali Export", 5);
  const baliRb = getRb(baliHtml);
  assert(Boolean(baliSlice.citiesGeo.features.some(f => f.properties?.province === "印度尼西亚") && baliRb?.ALL?.[1] < -8 && baliRb?.ALL?.[3] < -8),
    `5e Bali Southern Hemisphere slice & negative latitude REGION_BOUNDS (${JSON.stringify(baliRb?.ALL)})`, 5);

  // 5f) date_note + day split & day_title auto-composition
  const dnProj = IM.normalizeProject({
    meta: { title: "日期拆分测试" },
    days: [
      { id: "T1", day: "D1", day_title: "2026.12.16", name: "旧版纯日期标题" },
      { id: "T2", day: "D1", date_note: "", name: "空备注保持纯净D1" },
      { id: "T3", day: "D2", date_note: "2.5 除夕", name: "自动拼接括号" }
    ],
    spots: []
  });
  assert(dnProj.days[0].date_note === "2026.12.16" && dnProj.days[0].day_title === "D1 (2026.12.16)", `5f Legacy {day:"D1", day_title:"2026.12.16"} -> "${dnProj.days[0].day_title}"`, 5);
  assert(dnProj.days[1].date_note === "" && dnProj.days[1].day_title === "D1", `5f Empty date_note -> day_title:"${dnProj.days[1].day_title}"`, 5);
  assert(dnProj.days[2].date_note === "2.5 除夕" && dnProj.days[2].day_title === "D2 (2.5 除夕)", `5f {day:"D2", date_note:"2.5 除夕"} -> "${dnProj.days[2].day_title}"`, 5);
  const step2EmptyNote = SP.renderStep2({ meta: {}, days: [dnProj.days[1]], spots: [] }, { expandedDayId: "T2" });
  const dnInputM = /<input\b[^>]*data-field="date_note"[^>]*>/.exec(step2EmptyNote);
  assert(Boolean(dnInputM && /value=""/.test(dnInputM[0]) && !/value="D1"/i.test(dnInputM[0])), `5f renderStep2 date_note input has empty value="" (no duplicate D1)`, 5);

  // 5g) transport_mode, auto-color, transport_no, transport_detail & lossless HTML round-trip
  const step2SeaFlight = SP.renderStep2(PR.sea_island, { expandedDayId: "SEA_D3" });
  const step2SeaTrain = SP.renderStep2(PR.sea_island, { expandedDayId: "SEA_D4" });
  assert(/data-field="transport_mode"/.test(step2SeaFlight) && /value="drive"/.test(step2SeaFlight) && /value="train"/.test(step2SeaFlight) && /value="flight"/.test(step2SeaFlight),
    `5g renderStep2 renders transport_mode selector with drive/train/flight`, 5);
  assert(/transport-subbox is-flight/.test(step2SeaFlight) && /data-field="transport_no"[^>]*value="SQ106"/.test(step2SeaFlight) && /data-field="transport_detail"/.test(step2SeaFlight),
    `5g renderStep2 flight day renders transport_no="SQ106" & transport_detail`, 5);
  assert(/transport-subbox is-train/.test(step2SeaTrain) && /data-field="transport_no"[^>]*value="ETS9204"/.test(step2SeaTrain) && /data-field="transport_detail"/.test(step2SeaTrain),
    `5g renderStep2 train day renders transport_no="ETS9204" & transport_detail`, 5);

  assert(seaHtml.includes("SQ106") && seaHtml.includes("ETS9204") && seaHtml.includes("FD3002") &&
    seaHtml.includes("stroke-dasharray") && seaHtml.includes("#7c3aed") && seaHtml.includes("#ea580c") && seaHtml.includes("#0284c7"),
    `5g Exported sea_island HTML contains SQ106/ETS9204/FD3002 badges, stroke-dasharray & purple/orange/blue theme colors`, 5);

  for (const [rtLbl, embedFlag] of [["embedded JSON", true], ["AST fallback", false]]) {
    const rtProj = IM.importFromHtml(EX.generateStandaloneHtml(PR.sea_island, { embedProjectJson: embedFlag }));
    const d3 = rtProj.days.find(d => d.day === "D3"), d4 = rtProj.days.find(d => d.day === "D4"), d1 = rtProj.days.find(d => d.day === "D1");
    assert(Boolean(d3 && d3.transport_mode === "flight" && d3.transport_no === "SQ106" && /樟宜T2/.test(d3.transport_detail) && d3.date_note === "2.7 初二"),
      `5g importFromHtml (${rtLbl}) round-trips flight D3 transport_mode/no/detail/date_note`, 5);
    assert(Boolean(d4 && d4.transport_mode === "train" && d4.transport_no === "ETS9204" && /KL Sentral/.test(d4.transport_detail) && d4.date_note === "2.8 初三"),
      `5g importFromHtml (${rtLbl}) round-trips train D4 transport_mode/no/detail/date_note`, 5);
    assert(Boolean(d1 && d1.transport_mode === "drive" && d1.dash === null && d1.date_note === "2.5 除夕"),
      `5g importFromHtml (${rtLbl}) round-trips drive D1 transport_mode/dash/date_note`, 5);
  }
  const seaSmart = IM.parseSmartText(
    "# 新马泰跨国游\nD1 (2.5)：樟宜机场 -> 鱼尾狮公园 -> 住滨海湾金沙酒店 ¥2600\nD2 (2.6)：新加坡 ✈️ SQ106 直飞吉隆坡 -> 吉隆坡双子塔\nD3 (2.7)：吉隆坡中央站 🚄 ETS9204 城际列车 -> 槟城乔治市",
    GE
  ).project;
  assert(seaSmart.days[1].transport_mode === "flight" && seaSmart.days[1].transport_no === "SQ106" && seaSmart.days[1].color === "#7c3aed" && seaSmart.days[1].dash === "9,6",
    `5g parseSmartText auto-detects flight SQ106 (#7c3aed, dash 9,6)`, 5);
  assert(seaSmart.days[2].transport_mode === "train" && seaSmart.days[2].transport_no === "ETS9204" && seaSmart.days[2].color === "#ea580c" && seaSmart.days[2].dash === "5,5",
    `5g parseSmartText auto-detects train ETS9204 (#ea580c, dash 5,5)`, 5);
  assert(idxHtml.includes('data-preset="sea_island"') && idxHtml.includes('data-smart-sample="sea"') && /东南亚11国/.test(idxHtml),
    `5g index.html wires sea_island preset, sea smart sample & 11-country badge`, 5);
  ok(`Southeast Asia 11-country pack (${seaFeatTotal} regions), GCJ-02 overseas guard, transport auto-color & flight/train numbers verified.`);

  // ROUND 6: Real OSRM Highway Geometries, Multi-Zoom Road Styling & Datong 2024 XLSX Quality
  startRound(6, "Real OSRM Highway Geometries, Multi-Zoom Road Styling & Datong 2024 XLSX Quality");

  // 6a) Real highway geometries in BUILTIN_MAP_EXTRA.roadNetwork (China + SEA)
  assert(Array.isArray(ME.roadNetwork) && ME.roadNetwork.length >= 60, `6a roadNetwork count >= 60 (${ME.roadNetwork?.length})`, 6);
  const badRoads = (ME.roadNetwork || []).filter(r => !Array.isArray(r.path) || r.path.length < 2 || !Array.isArray(r.bbox) || r.bbox.length !== 4 || !r.bbox.every(Number.isFinite));
  assert(badRoads.length === 0, `6a All ${ME.roadNetwork.length} roads have valid path & finite bbox`, 6);

  for (const code of ["G1", "G2", "G4", "G5", "G6", "G45"]) {
    const segs = ME.roadNetwork.filter(r => r.code === code && r.type === "hwy");
    const totalPts = segs.reduce((s, r) => s + r.path.length, 0);
    const minSegPts = segs.length ? Math.min(...segs.map(r => r.path.length)) : 0;
    assert(segs.length >= 1 && minSegPts >= 40 && totalPts >= 40,
      `6a Highway ${code} has real OSRM curve geometry (segs=${segs.length}, minSegPts=${minSegPts}, totalPts=${totalPts} >= 40)`, 6);
  }

  const bjRadials = ["G1", "G2", "G4", "G6"].map(c => ME.roadNetwork.find(r => r.id === c && r.type === "hwy"));
  assert(bjRadials.every(Boolean), `6a G1, G2, G4, G6 expressway records present`, 6);
  const bjStarts = bjRadials.map(r => r.path[0]);
  const startKeys = new Set(bjStarts.map(pt => `${pt[0].toFixed(3)},${pt[1].toFixed(3)}`));
  const hasLegacyCenter = bjStarts.some(pt => (Math.abs(pt[0] - 116.4) < 1e-3 && Math.abs(pt[1] - 39.9) < 1e-3) || (Math.abs(pt[0] - 116.3) < 1e-3 && Math.abs(pt[1] - 39.9) < 1e-3));
  assert(startKeys.size === 4 && !hasLegacyCenter,
    `6a G1/G2/G4/G6 anchored at 4 distinct ring interchanges (unique=${startKeys.size}, legacyCenter=${hasLegacyCenter})`, 6);

  const s30 = ME.roadNetwork.find(r => r.code === "S30" && r.type === "hwy");
  const g55 = ME.roadNetwork.find(r => r.code === "G55" && r.type === "hwy");
  const g18 = ME.roadNetwork.find(r => r.code === "G18" && r.type === "hwy");
  const g95 = ME.roadNetwork.find(r => r.code === "G95" && r.type === "hwy");
  assert(Boolean(s30 && s30.path.length >= 40), `6a S30 京大/孙右高速 exists with >= 40 pts (${s30?.path?.length})`, 6);
  assert(Boolean(g55 && g55.path.length >= 40), `6a G55 二广高速 exists with >= 40 pts (${g55?.path?.length})`, 6);
  assert(Boolean(g18 && g18.path.length >= 40 && g95 && g95.path.length >= 40), `6a G18 (${g18?.path?.length}) & G95 (${g95?.path?.length}) exist with >= 40 pts`, 6);

  const seaHwys = ME.roadNetwork.filter(r => String(r.id || "").startsWith("SEA_"));
  const seaHwyPts = seaHwys.reduce((s, r) => s + r.path.length, 0);
  assert(seaHwys.length === 10 && seaHwyPts >= 1000, `6a 10 SEA trunk highways traced (${seaHwyPts} pts >= 1000)`, 6);

  // 6b) Multi-zoom road styling across StudioMapController & TravelMapExporter (opt-in >=100, detail >=165, labels >=195, shields >=220)
  mc.setProject(PR.anhui2027, { fitView: true });
  if (mc.chk && mc.chk.roads) mc.chk.roads.checked = true;
  const renderAtScale = sc => {
    mc.view.centerLng = 118.18; mc.view.centerLat = 30.25; mc.view.scale = sc; mc.render();
    return { svg: els.get("studioMapSvg")?.innerHTML || "", ov: els.get("studioMarkerOverlay")?.innerHTML || "" };
  };
  const z90 = renderAtScale(90), z110 = renderAtScale(110), z175 = renderAtScale(175), z205 = renderAtScale(205), z235 = renderAtScale(235);
  assert(!z90.svg.includes("#d4a359") && !z90.svg.includes("#d6cbb8") && !z90.svg.includes("s-hwy-text") && !z90.ov.includes("s-prov-badge"),
    `6b scale=90 (<100): background roads & road labels hidden`, 6);
  assert(z110.svg.includes("#d4a359") && z110.svg.includes("#fde68a") && !z110.svg.includes("#d6cbb8") && !z110.svg.includes("s-hwy-text") && !z110.ov.includes("s-prov-badge"),
    `6b scale=110 (100..165): opt-in curved soft-gold highways (#d4a359 + #fde68a) without prov roads or text`, 6);
  assert(z175.svg.includes("#d4a359") && z175.svg.includes("#fde68a") && z175.svg.includes("#d6cbb8") && !z175.svg.includes("s-hwy-text") && !z175.ov.includes("s-prov-badge"),
    `6b scale=175 (165..195): detail gold hwy + ivory prov casings without text clutter`, 6);
  assert(z205.svg.includes("s-hwy-text") && !z205.ov.includes("s-prov-badge"),
    `6b scale=205 (195..220): curved expressway labels shown, prov shields hidden`, 6);
  assert(z235.svg.includes("s-hwy-text") && z235.ov.includes("s-prov-badge"),
    `6b scale=235 (>=220): both curved expressway labels & provincial shields shown`, 6);

  const anhuiExportHtml = EX.generateStandaloneHtml(PR.anhui2027);
  assert(anhuiExportHtml.includes("view.scale >= 100") && anhuiExportHtml.includes("view.scale >= 165") &&
    anhuiExportHtml.includes("view.scale >= 195") && anhuiExportHtml.includes("view.scale >= 220") &&
    anhuiExportHtml.includes("#d4a359") && anhuiExportHtml.includes(".hwy-curve-text") && anhuiExportHtml.includes(".prov-code-badge"),
    `6b Exporter standalone HTML embeds matching multi-zoom road thresholds & styles`, 6);
  ok(`Real highway curves (G1..G6/G45/S30/G55 + 10 SEA) & 4-tier multi-zoom road styling verified.`);

  // 6c) Datong 2024 Qingming XLSX Deep Quality & Integration Check
  const dtPath = path.join(REPO_ROOT, "大同2024清明", "20240404-0406清明大同.xlsx");
  const { project: dtP, report: dtRep } = await XP.parseXlsxToProject(new Uint8Array(fs.readFileSync(dtPath)), { fileName: path.basename(dtPath), geoEngine: GE });

  assert(dtP.meta.startDate === "2024-04-04" && dtP.meta.endDate === "2024-04-06",
    `6c Datong ISO dates: ${dtP.meta.startDate} .. ${dtP.meta.endDate}`, 6);
  assert(Array.isArray(dtRep.unmatchedNames) && dtRep.unmatchedNames.length === 0,
    `6c Datong 0 unmatched tokens (unmatched=${JSON.stringify(dtRep.unmatchedNames)})`, 6);

  const catAmt = re => (dtP.expenses.categories.find(c => re.test(c.name)) || {}).amount || 0;
  const dailySum = (dtP.expenses.daily || []).reduce((s, d) => s + Number(d.amount || 0), 0);
  const catSum = (dtP.expenses.categories || []).reduce((s, c) => s + Number(c.amount || 0), 0);
  assert(dtP.expenses.total === 3492 && dailySum === 3492 && catSum === 3492,
    `6c Datong expenses.total=${dtP.expenses.total}, dailySum=${dailySum}, catSum=${catSum} (all === 3492)`, 6);
  assert(catAmt(/车辆|当地交通/) === 510 && catAmt(/餐饮/) === 1003 && catAmt(/门票/) === 1028 && catAmt(/住宿/) === 595 && catAmt(/其他/) === 356,
    `6c Datong expense categories: car=${catAmt(/车辆|当地交通/)}, food=${catAmt(/餐饮/)}, ticket=${catAmt(/门票/)}, hotel=${catAmt(/住宿/)}, other=${catAmt(/其他/)}`, 6);
  assert((dtP.ticketGuide || []).length === 5 && dtP.ticketGuide.some(t => t.name === "晋华宫矿山公园" && /85\*4/.test(t.adult)) && dtP.ticketGuide.some(t => t.name === "大同古城墙" && t.price === "¥100"),
    `6c Datong ticketGuide has all 5 entries with breakdown notes`, 6);

  const spotById = new Map(dtP.spots.map(s => [s.id, s]));
  const parseKm = s => parseFloat(String(s || "").replace(/[^0-9.]/g, ""));
  const [dtD1, dtD2, dtD3] = dtP.days;
  const d1Spots = dtD1.spot_ids.map(id => spotById.get(id)).filter(Boolean);
  const d2Spots = dtD2.spot_ids.map(id => spotById.get(id)).filter(Boolean);
  const d3Spots = dtD3.spot_ids.map(id => spotById.get(id)).filter(Boolean);

  const d1First = d1Spots[0], d1Last = d1Spots[d1Spots.length - 1];
  assert(Boolean(d1First && /^北京/.test(d1First.name) && d1Last && /大同国宾/.test(d1Last.name) && d1Last.is_hotel && /连住/.test(d1Last.stay_tag || "")),
    `6c D1 starts at ${d1First?.name} and ends at ${d1Last?.name} (${d1Last?.stay_tag})`, 6);

  const d1Foods = d1Spots.filter(s => s.category === "food" && s.color_tag === "yellow").map(s => s.name);
  assert(d1Foods.some(n => /东方削面/.test(n)) && d1Foods.some(n => /明月轩火锅/.test(n)),
    `6c D1 includes yellow food pins 东方削面 & 明月轩火锅 (${JSON.stringify(d1Foods)})`, 6);

  const yld = d1Spots.find(s => /玉龙洞/.test(s.name));
  assert(Boolean(yld && Math.abs(yld.coords[0] - 113.04) < 0.08 && Math.abs(yld.coords[1] - 40.05) < 0.08 && Math.abs(yld.coords[0] - 113.708) > 0.3),
    `6c 玉龙洞 geocoded to Qifengshan [${yld?.coords}] (not Hunyuan 113.708)`, 6);

  const d1Km = parseKm(dtD1.total_km);
  assert(Number.isFinite(d1Km) && d1Km > 300 && d1Km < 560, `6c D1 total_km=${dtD1.total_km} (< 560 km, no double-back)`, 6);

  assert(Boolean(d2Spots[0]?.id === d1Last?.id && d2Spots.some(s => /1\+1面馆/.test(s.name) && s.category === "food" && s.color_tag === "yellow") && dtRep.hotelsCount === 1),
    `6c D2 starts from multi-night hotel (${d2Spots[0]?.short_name}), keeps 1+1面馆 yellow pin, single hotel entity`, 6);

  const d3First = d3Spots[0], d3Last = d3Spots[d3Spots.length - 1];
  const idxMus = d3Spots.findIndex(s => /大同市博物馆/.test(s.name));
  const idxWall = d3Spots.findIndex(s => /大同古城墙/.test(s.name));
  const idxVol = d3Spots.findIndex(s => /火山群/.test(s.name));
  const d3Km = parseKm(dtD3.total_km);
  assert(Boolean(d3First && !/^北京/.test(d3First.name) && /大同国宾/.test(d3First.name)),
    `6c D3 does NOT start from 北京 (starts from ${d3First?.short_name || d3First?.name})`, 6);
  assert(idxMus >= 0 && idxWall > idxMus && idxVol > idxWall && idxVol === d3Spots.length - 2 && d3Last && /^北京家/.test(d3Last.name),
    `6c D3 chronological order: 大同市博物馆(${idxMus}) -> 大同古城墙(${idxWall}) -> 火山群(${idxVol}) -> ${d3Last?.name}(${d3Spots.length - 1})`, 6);
  assert(Number.isFinite(d3Km) && d3Km > 250 && d3Km < 500,
    `6c D3 total_km=${dtD3.total_km} (< 500 km, not 1019 km)`, 6);
  assert((dtP.segmentsOver20km || []).some(g => /S30|G55/.test(g.road_name || "")),
    `6c Datong >20km segments route via upgraded S30/G55 expressways`, 6);

  const dtSlice = GE.sliceGeoDataForProject(dtP);
  const dtHtml = EX.generateStandaloneHtml(dtP, { sliceData: dtSlice, embedProjectJson: true });
  checkHtml(dtHtml, "6c Datong Export", 6);
  const dtRt = IM.importFromHtml(dtHtml);
  assert(dtRt.days.length === 3 && dtRt.expenses.total === 3492 && dtRt.spots.filter(s => s.color_tag === "yellow").length === 6,
    `6c Datong standalone HTML export & import round-trip lossless`, 6);
  ok(`Datong 2024 Qingming XLSX verified: ISO dates, ¥3492 exact categories/daily, 6 yellow food pins, D1=${dtD1.total_km}, D3=${dtD3.total_km}, S30/G55 routing.`);

  // ROUND 7: Real County Polygons, Corridor City Pastel, Spot Color Tags & Default Checkboxes
  startRound(7, "Real County Polygons, Corridor City Pastel, Spot Color Tags & Default Checkboxes");

  // 7a) Real county polygons in BUILTIN_COUNTIES_GEO (>= 12 vertices on target counties, 0 fake octagons)
  const countPolyVerts = geom => {
    if (!geom) return 0;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : (geom.type === "MultiPolygon" ? geom.coordinates : []);
    let verts = 0;
    for (const poly of polys) {
      if (!Array.isArray(poly)) continue;
      for (const ring of poly) {
        if (Array.isArray(ring) && ring.length >= 4) verts += ring.length - 1; // unique ring vertices excluding closing point
      }
    }
    return verts;
  };
  for (const [cName, expCity] of [["宣化区", "张家口"], ["怀安县", "张家口"], ["阳高县", "大同"], ["浑源县", "大同"], ["昌平区", "北京"]]) {
    const feat = KTG.features.find(f => f?.properties?.name === cName && (
      String(f?.properties?.city || "").includes(expCity) || String(f?.properties?.province || "").includes(expCity)
    ));
    const vCount = countPolyVerts(feat?.geometry);
    assert(Boolean(feat && vCount >= 12), `7a Real county polygon ${cName} (${expCity}) has ${vCount} unique vertices (>= 12, no 8-sided octagon)`, 7);
  }
  let polyCounties = 0, pointOnlyCounties = 0, badCountyRings = 0;
  for (const f of KTG.features) {
    const g = f?.geometry;
    const polys = g?.type === "Polygon" ? (g.coordinates?.length ? [g.coordinates] : []) : (g?.type === "MultiPolygon" ? g.coordinates : []);
    if (!polys.length) {
      if (f?.properties?.pointOnly) pointOnlyCounties++;
      else badCountyRings++;
      continue;
    }
    polyCounties++;
    for (const poly of polys) {
      for (const ring of poly) {
        if (!Array.isArray(ring) || ring.length < 4) { badCountyRings++; continue; }
        const a = ring[0], b = ring[ring.length - 1];
        if (!a || !b || a[0] !== b[0] || a[1] !== b[1] || ring.some(pt => !Array.isArray(pt) || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1]))) badCountyRings++;
      }
    }
  }
  assert(polyCounties >= 2870 && badCountyRings === 0,
    `7a ${polyCounties} real county polygons & ${pointOnlyCounties} point-only sub-districts validated (badCountyRings=${badCountyRings})`, 7);

  // 7b) Automatic land-corridor city pastel detection & county scoping on Datong 2024 Qingming XLSX
  const pastelKeys = Object.keys(dtSlice.cityPastel || {});
  const hasPastelCity = kw => pastelKeys.some(k => k.includes(kw));
  assert(hasPastelCity("北京") && hasPastelCity("大同"),
    `7b Datong sliceGeoDataForProject cityPastel includes 北京市 & 大同市 (${JSON.stringify(pastelKeys)})`, 7);
  assert(hasPastelCity("张家口") || hasPastelCity("保定"),
    `7b Datong sliceGeoDataForProject auto-detects corridor city 张家口市 and/or 保定市 in cityPastel (${JSON.stringify(pastelKeys)})`, 7);
  const nonPastelLeak = (dtSlice.countiesGeo?.features || []).filter(f => {
    const pr = f?.properties || {};
    const c = String(pr.city || pr.province || "");
    return !pastelKeys.some(pk => pk.replace(/[市省区县]|特别行政区|自治区/g, "") === c.replace(/[市省区县]|特别行政区|自治区/g, ""));
  });
  assert((dtSlice.countiesGeo?.features?.length || 0) >= 20 && nonPastelLeak.length === 0,
    `7b Datong sliced counties (${dtSlice.countiesGeo?.features?.length}) strictly scoped to cityPastel corridor cities (leaks=${nonPastelLeak.length})`, 7);

  // 7c) Spot color tags on Datong XLSX (green scenic, yellow food, hotel stay, core departure/return hubs) & 4-category legend
  const dtHotels = dtP.spots.filter(s => s.is_hotel);
  const dtFoods = dtP.spots.filter(s => !s.is_hotel && s.category === "food");
  const dtHubs = dtP.spots.filter(s => !s.is_hotel && (/^北京/.test(s.name) || s.category === "transport"));
  const dtScenics = dtP.spots.filter(s => !s.is_hotel && s.category !== "food" && !/^北京/.test(s.name) && s.category !== "transport");
  assert(dtScenics.length >= 10 && dtScenics.every(s => s.color_tag === "green"),
    `7c All ${dtScenics.length} Datong scenic spots have color_tag === "green"`, 7);
  assert(dtFoods.length === 6 && dtFoods.every(s => s.color_tag === "yellow"),
    `7c All ${dtFoods.length} Datong food spots have color_tag === "yellow"`, 7);
  assert(dtHotels.length === 1 && dtHotels.every(s => s.color_tag === "hotel"),
    `7c Datong hotel spot has color_tag === "hotel"`, 7);
  assert(dtHubs.length >= 2 && dtHubs.every(s => s.color_tag === "core"),
    `7c Departure/return hubs (${dtHubs.map(s => s.name).join(", ")}) have color_tag === "core"`, 7);
  assert(dtHtml.includes("主线/起止") && dtHtml.includes("游览景点") && dtHtml.includes("美食打卡") && dtHtml.includes("已订酒店"),
    `7c Exported HTML renders crisp 4-category legend bar`, 7);

  // 7d) Default checkboxes (#chkRoads & #chkDist unchecked by default in exported HTML & Studio index.html)
  const isChkDefaultChecked = (htmlStr, id) => {
    const m = new RegExp(`<input\\b[^>]*\\bid=["']${id}["'][^>]*>`, "i").exec(htmlStr);
    return m ? /\bchecked\b/i.test(m[0]) : null;
  };
  assert(isChkDefaultChecked(dtHtml, "chkRoads") === false && isChkDefaultChecked(dtHtml, "chkDist") === false,
    `7d Exported HTML #chkRoads and #chkDist are unchecked by default`, 7);
  assert(isChkDefaultChecked(dtHtml, "chkRoutes") === true && isChkDefaultChecked(dtHtml, "chkSpots") === true &&
    isChkDefaultChecked(dtHtml, "chkStays") === true && isChkDefaultChecked(dtHtml, "chkCounties") === true && isChkDefaultChecked(dtHtml, "chkCong") === true,
    `7d Exported HTML #chkRoutes/#chkSpots/#chkStays/#chkCounties/#chkCong remain checked by default`, 7);
  assert(isChkDefaultChecked(idxHtml, "chkMapRoads") === false && isChkDefaultChecked(idxHtml, "chkMapDist") === false,
    `7d Studio index.html #chkMapRoads and #chkMapDist are unchecked by default`, 7);
  ok(`Real counties (${polyCounties} polys), corridor pastel (${pastelKeys.join("/")}), green/yellow/hotel/core tags & default unchecked road/dist verified.`);

  // ROUND 8: Global 240-Country Vector Map, Antimeridian Safety & World Landmarks/Airports
  startRound(8, "Global 240-Country Vector Map, Antimeridian Safety & World Landmarks/Airports");
  const uniqueMacroRegions = new Set(CG.features.map(f => f?.properties?.province).filter(Boolean));
  assert(uniqueMacroRegions.size >= 220 && CG.features.length >= 1150 && ME.placesDB.length >= 900,
    `8a Global coverage: ${uniqueMacroRegions.size} countries/provinces, ${CG.features.length} polygons, ${ME.placesDB.length} POIs`, 8);

  const reqCountries = ["日本", "韩国", "法国", "德国", "意大利", "英国", "瑞士", "西班牙", "冰岛", "挪威", "希腊",
    "美国", "加拿大", "墨西哥", "巴西", "阿根廷", "秘鲁", "智利", "埃及", "摩洛哥", "肯尼亚", "南非", "阿联酋", "土耳其", "澳大利亚", "新西兰", "斐济"];
  reqCountries.forEach(cn => {
    assert(uniqueMacroRegions.has(cn), `8a Country present in BUILTIN_CITIES_GEO: ${cn}`, 8);
  });
  const usStates = CG.features.filter(f => f?.properties?.province === "美国").map(f => f.properties.name);
  assert(usStates.length >= 48 && usStates.includes("加利福尼亚州") && usStates.includes("纽约州"),
    `8a USA subdivided into ${usStates.length} states incl. 加利福尼亚州 & 纽约州`, 8);

  let badGlobalRings = 0, crossAntimeridian = 0;
  for (const f of CG.features) {
    const g = f?.geometry;
    const polys = g?.type === "Polygon" ? [g.coordinates] : (g?.type === "MultiPolygon" ? g.coordinates : []);
    if (!polys.length) { badGlobalRings++; continue; }
    for (const poly of polys) {
      for (const ring of poly) {
        if (!Array.isArray(ring) || ring.length < 4) { badGlobalRings++; continue; }
        const a = ring[0], b = ring[ring.length - 1];
        if (!a || !b || a[0] !== b[0] || a[1] !== b[1]) badGlobalRings++;
        for (let i = 0; i < ring.length; i++) {
          const pt = ring[i];
          if (!Array.isArray(pt) || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1]) || Math.abs(pt[0]) > 180 || Math.abs(pt[1]) > 90) badGlobalRings++;
          if (i > 0 && Math.abs(pt[0] - ring[i - 1][0]) > 90) crossAntimeridian++;
        }
      }
    }
  }
  assert(badGlobalRings === 0 && crossAntimeridian === 0,
    `8b Strict global ring & antimeridian integrity: bad=${badGlobalRings}, cross180=${crossAntimeridian}`, 8);

  const worldQueries = [
    ["东京塔", "日本"], ["富士山", "日本"], ["首尔景福宫", "韩国"], ["埃菲尔铁塔", "法国"], ["少女峰", "瑞士"],
    ["罗马斗兽场", "意大利"], ["新天鹅堡", "德国"], ["蓝湖温泉", "冰岛"], ["吉萨金字塔", "埃及"], ["哈利法塔", "阿联酋"],
    ["自由女神像", "美国"], ["科罗拉多大峡谷", "美国"], ["黄石国家公园", "美国"], ["马丘比丘", "秘鲁"],
    ["悉尼歌剧院", "澳大利亚"], ["皇后镇", "新西兰"], ["NRT", "日本"], ["CDG", "法国"], ["LHR", "英国"], ["JFK", "美国"], ["LAX", "美国"], ["SYD", "澳大利亚"]
  ];
  for (const [q, expProv] of worldQueries) {
    const hits = GE.searchOffline(q, 5);
    assert(hits.some(h => String(h.province || "").includes(expProv) || String(h.name || "").includes(expProv)),
      `8c searchOffline("${q}") -> ${expProv}`, 8);
  }
  assert(/日本/.test(GE.reverseGeocodeOffline(139.6917, 35.6895).label), `8c reverseGeocode Tokyo -> 日本`, 8);
  assert(/法国/.test(GE.reverseGeocodeOffline(2.3522, 48.8566).label), `8c reverseGeocode Paris -> 法国`, 8);
  assert(/美国/.test(GE.reverseGeocodeOffline(-74.006, 40.7128).label), `8c reverseGeocode New York -> 美国`, 8);
  assert(/澳大利亚/.test(GE.reverseGeocodeOffline(151.2093, -33.8688).label), `8c reverseGeocode Sydney -> 澳大利亚`, 8);
  assert(/埃及/.test(GE.reverseGeocodeOffline(31.2357, 30.0444).label), `8c reverseGeocode Cairo -> 埃及`, 8);

  const nyGcj = GE.gcj02ToWgs84(-74.006, 40.7128), paGcj = GE.gcj02ToWgs84(2.3522, 48.8566), jpGcj = GE.gcj02ToWgs84(139.6917, 35.6895);
  assert(Math.hypot(nyGcj[0] + 74.006, nyGcj[1] - 40.7128) === 0 && Math.hypot(paGcj[0] - 2.3522, paGcj[1] - 48.8566) === 0 && Math.hypot(jpGcj[0] - 139.6917, jpGcj[1] - 35.6895) === 0,
    `8d Overseas GCJ-02 0-shift in NY, Paris & Tokyo`, 8);
  const pNY = GE.parseCoordInput("40.7128, -74.0060", "GCJ02"), pParis = GE.parseCoordInput("48.8566, 2.3522", "GCJ02");
  assert(Boolean(pNY && pNY.swapped && Math.abs(pNY.coords[0] + 74.006) < 1e-4), `8d parseCoordInput NY Google lat,lng auto-swapped`, 8);
  assert(Boolean(pParis && pParis.swapped && Math.abs(pParis.coords[0] - 2.3522) < 1e-4), `8d parseCoordInput Paris Google lat,lng auto-swapped`, 8);

  mc.fitWorld();
  assert(mc.view.scale >= 2.2 && mc.view.scale < 15, `8e fitWorld() unlocks global overview scale=${mc.view.scale.toFixed(2)}`, 8);
  ok(`Global 240-country map (${CG.features.length} regions, 0 antimeridian tears), 22 world landmarks/IATA codes & fitWorld() verified.`);

  // ROUND 9: Same-Day Mixed-Transport Sub-Legs & Outbound Multi-Currency FX Conversion
  startRound(9, "Same-Day Mixed-Transport Sub-Legs & Outbound Multi-Currency FX Conversion");
  assert(Boolean(PR.euro_alps && PR.euro_alps.days.length === 7), `9a Built-in euro_alps preset loaded (7 days)`, 9);

  // 9a) Mixed-transport sub-legs on a single day (flight + drive + ferry)
  const mixProj = IM.normalizeProject({
    meta: { id: "mix_test", title: "同日混合交通测试" },
    spots: [
      { id: "M1", day: "D1", name: "北京大兴国际机场", short_name: "大兴机场", city: "北京市", coords: [116.4108, 39.5098] },
      { id: "M2", day: "D1", name: "三亚凤凰国际机场", short_name: "三亚机场", city: "三亚市", coords: [109.4122, 18.3029] },
      { id: "M3", day: "D1", name: "蜈支洲岛码头", short_name: "蜈支洲码头", city: "三亚市", coords: [109.7495, 18.3235] },
      { id: "M4", day: "D1", name: "蜈支洲岛", short_name: "蜈支洲岛", city: "三亚市", coords: [109.7630, 18.3130] }
    ],
    days: [{
      id: "D1_MIX", day: "D1", date_note: "5.1", name: "北京飞三亚 → 租车自驾码头 → 轮渡上岛",
      transport_mode: "drive", color: "#0284c7", spot_ids: ["M1", "M2", "M3", "M4"],
      leg_modes: [
        { from_id: "M1", to_id: "M2", mode: "flight", transport_no: "MU5188" },
        { from_id: "M2", to_id: "M3", mode: "drive", transport_no: "" },
        { from_id: "M3", to_id: "M4", mode: "ferry", transport_no: "海岛快艇" }
      ]
    }],
    expenses: {
      enabled: true, baseCurrency: "CNY", fxRates: { EUR: 8.0, JPY: 0.05 },
      categories: [
        { name: "欧洲住宿", currency: "EUR", origAmount: 500 },
        { name: "日本餐饮", currency: "JPY", origAmount: 40000 },
        { name: "国内机票", currency: "CNY", origAmount: 3000, amount: 3000 }
      ],
      daily: [
        { day: "D1", date: "5.1", route: "巴黎住宿", currency: "EUR", origAmount: 500 },
        { day: "D2", date: "5.2", route: "东京怀石", currency: "JPY", origAmount: 40000 },
        { day: "D3", date: "5.3", route: "往返机票", currency: "CNY", origAmount: 3000, amount: 3000 }
      ]
    }
  });
  GE.rebuildAllRoutesOfflineSync(mixProj, 20);
  const mixLegs = mixProj.days[0].leg_renders || [];
  assert(mixLegs.length === 3 && mixLegs[0].mode === "flight" && mixLegs[1].mode === "drive" && mixLegs[2].mode === "ferry",
    `9a Same-day 3 mixed leg_renders: ${mixLegs.map(l => l.mode).join(" -> ")}`, 9);
  assert(mixLegs[0].color === "#7c3aed" && mixLegs[0].dash === "9,6" && mixLegs[2].color === "#0891b2" && mixLegs[2].dash === "3,5" && !mixLegs[1].dash,
    `9a Distinct per-leg colors & dash patterns (flight=#7c3aed/9,6, drive=solid, ferry=#0891b2/3,5)`, 9);

  // Corridor pastel on mixed day should NOT color provinces under airplane (e.g. 湖北省/湖南省), only Sanya/Beijing
  const mixSlice = GE.sliceGeoDataForProject(mixProj);
  const mixPastelKeys = Object.keys(mixSlice.cityPastel || {});
  assert(mixPastelKeys.some(k => k.includes("三亚")) && !mixPastelKeys.some(k => /武汉|长沙|南昌/.test(k)),
    `9a Mixed-day corridor pastel ignores flight flyover cities (${JSON.stringify(mixPastelKeys)})`, 9);

  const step2MixHtml = SP.renderStep2(mixProj, { expandedDayId: "D1_MIX" });
  assert(step2MixHtml.includes('data-entity="dayLeg"') && step2MixHtml.includes("MU5188") && step2MixHtml.includes("海岛快艇"),
    `9a Step 2 renders per-leg .seq-leg-row controls & transport numbers`, 9);

  // 9b) Multi-currency FX conversion & Step 7 / Export / Round-trip
  assert(mixProj.expenses.categories[0].amount === 4000 && mixProj.expenses.categories[1].amount === 2000 && mixProj.expenses.total === 9000,
    `9b Multi-currency FX exact conversion: 500 EUR(x8)=4000 + 40000 JPY(x0.05)=2000 + 3000 CNY = ¥${mixProj.expenses.total}`, 9);
  const step7MixHtml = SP.renderStep7(mixProj, {});
  assert(step7MixHtml.includes('data-entity="fxRate"') && step7MixHtml.includes("EUR") && step7MixHtml.includes("JPY") && !/\bNaN\b|\bundefined\b/.test(step7MixHtml),
    `9b Step 7 renders FX rate converter & dual-currency rows cleanly`, 9);

  const mixExportHtml = EX.generateStandaloneHtml(mixProj, { sliceData: mixSlice, embedProjectJson: true });
  checkHtml(mixExportHtml, "9c Mixed+FX Standalone HTML", 9);
  assert(mixExportHtml.includes("MU5188") && mixExportHtml.includes("3,5") && mixExportHtml.includes("1 EUR") && mixExportHtml.includes("€500"),
    `9c Exported HTML contains mixed leg badges, ferry dotted stroke, FX rate banner & dual-currency labels`, 9);

  const mixRtJson = IM.importFromHtml(mixExportHtml);
  const mixRtAst = IM.importFromHtml(EX.generateStandaloneHtml(mixProj, { sliceData: mixSlice, embedProjectJson: false }));
  assert(mixRtJson.days[0].leg_modes.length === 3 && mixRtJson.expenses.fxRates.EUR === 8 && mixRtJson.expenses.categories[0].origAmount === 500,
    `9c Lossless embedded JSON round-trip for leg_modes & multi-currency fxRates`, 9);
  assert(mixRtAst.days[0].leg_renders.length === 3 && mixRtAst.expenses.fxRates.EUR === 8 && mixRtAst.expenses.categories[0].origAmount === 500,
    `9c Lossless AST fallback round-trip for leg_renders & multi-currency fxRates`, 9);

  // 9d) Intercontinental euro_alps preset export size & CORE/ALL bounds separation
  const euroHtml = EX.generateStandaloneHtml(PR.euro_alps, { embedProjectJson: true });
  checkHtml(euroHtml, "9d euro_alps Intercontinental Export", 9);
  const euroKb = Buffer.byteLength(euroHtml, "utf8") / 1024;
  const euroRb = JSON.parse((/const\s+REGION_BOUNDS\s*=\s*(\{[^\n;]+\});/.exec(euroHtml) || [])[1] || "null");
  assert(euroKb < 750 && euroRb && (euroRb.ALL[2] - euroRb.ALL[0]) > 80 && (euroRb.CORE[2] - euroRb.CORE[0]) < 35,
    `9d euro_alps smart intercontinental slicing (${euroKb.toFixed(0)} KB < 750 KB; ALL span=${(euroRb.ALL[2]-euroRb.ALL[0]).toFixed(1)}°, CORE span=${(euroRb.CORE[2]-euroRb.CORE[0]).toFixed(1)}°)`, 9);
  ok(`Same-day mixed transport (flight+drive+ferry), 18-currency FX converter & euro_alps (${euroKb.toFixed(0)} KB) verified.`);

  console.log(`\n=== SUMMARY (${((Date.now() - t0) / 1000).toFixed(2)}s): ${total - failed}/${total} PASSED ===`);
  for (const [id, st] of Object.entries(rounds)) console.log(`  Round ${id}: ${st.passed} passed, ${st.failed} failed (${st.title})`);
  if (failed > 0) { failures.forEach(f => console.error("  - " + f)); process.exit(1); }
}

main().catch(err => { console.error("FATAL:", err); process.exit(1); });
