#!/usr/bin/env node
/**
 * Build generate_tool/data/presets.js from existing repo trips + starter templates
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..", "..");
const outPath = path.join(root, "generate_tool", "data", "presets.js");

const importer = require(path.join(root, "generate_tool", "js", "importer.js"));

function downsample(pts, maxPts = 70) {
  if (!Array.isArray(pts) || pts.length <= maxPts) return pts;
  const out = [pts[0]];
  const step = (pts.length - 1) / (maxPts - 1);
  for (let i = 1; i < maxPts - 1; i++) {
    const p = pts[Math.round(i * step)];
    out.push([Number(p[0].toFixed(4)), Number(p[1].toFixed(4))]);
  }
  const last = pts[pts.length - 1];
  out.push([Number(last[0].toFixed(4)), Number(last[1].toFixed(4))]);
  return out;
}

function compactProject(proj) {
  delete proj.geoSlice;
  delete proj.extraLayers;
  (proj.days || []).forEach(d => {
    d.paths = (d.paths || []).map(poly => downsample(poly, 70));
  });
  (proj.segmentsOver20km || []).forEach(s => {
    s.path = downsample(s.path || [], 55);
  });
  return proj;
}

const anhuiHtml = fs.readFileSync(path.join(root, "安徽2027", "index.html"), "utf8");
const anhui2027 = compactProject(importer.importFromHtml(anhuiHtml));

const xxlHtml = fs.readFileSync(path.join(root, "小兴安岭2024十一", "index.html"), "utf8");
const xiaoxinganling = compactProject(importer.importFromHtml(xxlHtml));

const weekend3d = importer.normalizeProject({
  meta: {
    id: "preset_weekend3d",
    title: "江浙皖竹海古村3日周末自驾攻略地图",
    brandTitle: "🌿 江浙皖竹海·皖南川藏线3日周末自驾",
    seasonTag: "周末/小长假",
    startDate: "2027-05-01",
    endDate: "2027-05-03",
    defaultFilter: "ALL",
    enableBranches: false,
    ticketAlarmBanner: {
      enabled: true,
      title: "⏰ 行前预约与准备清单",
      items: [
        "提前3天 👉 预订安吉竹博园美宿与宁国青龙湾度假酒店（节假日房源紧俏）",
        "出发前1天 👉 关注“中国宣纸文化园”公众号预约体验名额，满油出发上山"
      ]
    }
  },
  days: [
    {
      id: "D1_MAIN",
      day: "D1",
      day_title: "D1 (5.1 周六)",
      name: "杭州出发 → 安吉云上草原 → 中国大竹海 → 🏨安吉竹博园美宿",
      branch: "MAIN",
      color: "#0284c7",
      total_km: "约 95 km",
      normal_time: "约 1.5 小时",
      festival_time: "假期预计 2.0 小时",
      highway_path: "S14杭长宜高速 → 安吉出口",
      route_order_desc: "杭州出发 → 安吉云上草原 → 中国大竹海 → 入住安吉竹博园美宿",
      spot_ids: ["W_S1", "W_S2", "W_S3", "W_H1"],
      paths: [[[120.1551, 30.2741], [119.88, 30.48], [119.625, 30.525], [119.66, 30.56], [119.6805, 30.638]]]
    },
    {
      id: "D2_MAIN",
      day: "D2",
      day_title: "D2 (5.2 周日)",
      name: "安吉 → 中国宣纸文化园 → 皖南川藏线桃岭六道弯 → 🏨宁国青龙湾度假酒店",
      branch: "MAIN",
      color: "#059669",
      total_km: "约 188 km",
      normal_time: "约 3.5 小时",
      festival_time: "盘山公路预计 4.5 小时",
      highway_path: "G50沪渝高速 → G205 → 皖南川藏线S345",
      route_order_desc: "安吉退房 → 泾县中国宣纸文化园 → 桃岭六道弯 → 入住宁国青龙湾度假酒店",
      spot_ids: ["W_H1", "W_S4", "W_S5", "W_H2"],
      paths: [[[119.6805, 30.638], [119.12, 30.88], [118.4197, 30.6887], [118.5865, 30.4852], [118.9832, 30.6238]]]
    },
    {
      id: "D3_MAIN",
      day: "D3",
      day_title: "D3 (5.3 周一)",
      name: "宁国青龙湾 → 绩溪龙川古村 → 返回杭州",
      branch: "MAIN",
      color: "#7c3aed",
      total_km: "约 245 km",
      normal_time: "约 3.2 小时",
      festival_time: "返程预计 4.0 小时",
      highway_path: "S05宣桐高速 → G56杭瑞高速",
      route_order_desc: "青龙湾晨景 → 绩溪龙川胡氏宗祠 → 返程回杭州",
      spot_ids: ["W_H2", "W_S6", "W_S1"],
      paths: [[[118.9832, 30.6238], [118.6756, 30.0785], [119.45, 30.18], [120.1551, 30.2741]]]
    }
  ],
  spots: [
    { id: "W_S1", day: "D1", day_label: "D1 起点/终点", color_tag: "core", stay_tag: "🏠 出发/返程", name: "杭州武林广场(集合起点)", short_name: "杭州起点", province: "浙江省", city: "杭州市", district: "拱墅区", coords: [120.1551, 30.2741], visit_duration: "出发点", price_badge: "免费", booking_badge: "免预约", intro: "周末自驾出发集结点，沿杭长宜高速直奔安吉竹海。" },
    { id: "W_S2", day: "D1", day_label: "D1 (5.1)", color_tag: "core", name: "安吉云上草原高山旅游度假区", short_name: "云上草原", province: "浙江省", city: "湖州市", district: "安吉县", coords: [119.625, 30.525], visit_duration: "3.5h", is_paid: true, price_badge: "¥180含索道", ticket_adult: "成人套票约180元（含往返索道）", ticket_child_student: "1.2米以下免票，1.2-1.5米优待票", need_booking: true, booking_badge: "线上购票", booking_detail: "建议上午9:30前抵达索道站避开排队。", intro: "海拔1168米高山草甸与悬崖秋千乐园，俯瞰浙北群山。" },
    { id: "W_S3", day: "D1", day_label: "D1 (5.1)", color_tag: "green", name: "安吉中国大竹海(卧虎藏龙取景地)", short_name: "中国大竹海", province: "浙江省", city: "湖州市", district: "安吉县", coords: [119.66, 30.56], visit_duration: "1.5h", is_paid: true, price_badge: "¥58", booking_badge: "随买随入", intro: "万顷翠竹随风起伏，登观竹楼远眺竹海波涛。" },
    { id: "W_H1", day: "D1", day_label: "D1 住宿", is_hotel: true, color_tag: "hotel", stay_tag: "🏨 D1已订美宿", name: "安吉竹博园开元美宿酒店", short_name: "安吉竹博园美宿", province: "浙江省", city: "湖州市", district: "安吉县", coords: [119.6805, 30.638], visit_duration: "入住1晚", is_paid: true, price_badge: "¥520/晚", ticket_adult: "携程已确认：竹景阳台双床房含双早", ticket_extra: "入住前1天18:00前免费取消", booking_badge: "酒店已订妥", booking_detail: "地面停车场免费停车，有充电桩。", intro: "紧邻安吉竹博园，推窗见竹，周边百笋宴农家菜丰富。" },
    { id: "W_S4", day: "D2", day_label: "D2 (5.2)", color_tag: "core", name: "泾县中国宣纸文化园", short_name: "宣纸文化园", province: "安徽省", city: "宣城市", district: "泾县", coords: [118.4197, 30.6887], visit_duration: "2h", is_paid: true, price_badge: "¥60", ticket_adult: "成人票60元，含古法捞纸非遗观摩", need_booking: true, booking_badge: "公众号购票", booking_detail: "园内免费停车，可带娃亲手体验捞宣纸。", intro: "国家级非遗红星宣纸原产地，纯白建筑群拍照极具东方美学。" },
    { id: "W_S5", day: "D2", day_label: "D2 (5.2)", color_tag: "core", name: "皖南川藏线·桃岭六道弯观景台", short_name: "桃岭六道弯", province: "安徽省", city: "宣城市", district: "泾县", coords: [118.5865, 30.4852], visit_duration: "1.5h", price_badge: "免费", booking_badge: "免预约", booking_detail: "山路弯急坡陡，切勿占道会车，建议西向东或错峰通行。", intro: "皖南川藏线最惊险精华的盘山公路段，层叠山脊风光壮丽。" },
    { id: "W_H2", day: "D2", day_label: "D2 住宿", is_hotel: true, color_tag: "hotel", stay_tag: "🏨 D2已订酒店", name: "宁国青龙湾山水度假酒店(储家滩畔)", short_name: "青龙湾度假酒店", province: "安徽省", city: "宣城市", district: "宁国市", coords: [118.9832, 30.6238], visit_duration: "入住1晚", is_paid: true, price_badge: "¥480/晚", ticket_adult: "湖景家庭房含早", booking_badge: "酒店已订妥", booking_detail: "清晨步行5分钟可看储家滩晨雾水墨景致。", intro: "位于皖南川藏线东入口储家滩湖畔，山水环抱静谧宜人。" },
    { id: "W_S6", day: "D3", day_label: "D3 (5.3)", color_tag: "core", name: "绩溪龙川景区(胡氏宗祠木雕)", short_name: "绩溪龙川", province: "安徽省", city: "宣城市", district: "绩溪县", coords: [118.6756, 30.0785], visit_duration: "2h", is_paid: true, price_badge: "¥75", ticket_adult: "成人75元，65岁以上免票", booking_badge: "随买随入", intro: "千年水街徽派古村，胡氏宗祠徽派木雕被誉为“木雕艺术博物馆”，中午必尝胡适一品锅与臭鳜鱼。" }
  ],
  ticketGuide: [
    { id: "W_TG1", spot_id: "W_S2", day: "D1 (5.1)", name: "安吉云上草原", price: "¥180", adult: "¥180含往返索道", child_student: "1.2-1.5米优待票", release_rule: "提前1~3天线上购票更优惠", example: "五一出行建议9:30前换票上索道", channel: "携程/美团/景区公众号", tips: "山顶温差约5℃，备一件防风外套" },
    { id: "W_TG2", spot_id: "W_S4", day: "D2 (5.2)", name: "中国宣纸文化园", price: "¥60", adult: "¥60", child_student: "学生半价¥30", release_rule: "随买随入，研学体验建议提前预约", example: "带娃体验古法捞纸（可邮寄回家）", channel: "中国宣纸文化园公众号", tips: "纯白长廊阶梯非常适合穿汉服或素色衣服拍照" }
  ],
  segmentsOver20km: [
    { id: "W_SEG1", day: "D1", branch: "MAIN", from: "杭州起点", to: "云上草原", from_coords: [120.1551, 30.2741], to_coords: [119.625, 30.525], mid_coords: [119.88, 30.48], distance_km: 78, road_name: "S14杭长宜高速", normal_time: "1.2h", festival_time: "1.7h", congestion_risk: "中", bottleneck_note: "紫金港枢纽出城方向早高峰车多", path: [[120.1551, 30.2741], [119.88, 30.48], [119.625, 30.525]] },
    { id: "W_SEG2", day: "D2", branch: "MAIN", from: "安吉竹博园美宿", to: "宣纸文化园", from_coords: [119.6805, 30.638], to_coords: [118.4197, 30.6887], mid_coords: [119.12, 30.88], distance_km: 132, road_name: "G50沪渝高速 → G205", normal_time: "1.8h", festival_time: "2.3h", congestion_risk: "低", bottleneck_note: "皖浙省界段大车略多，保持车距", path: [[119.6805, 30.638], [119.12, 30.88], [118.4197, 30.6887]] },
    { id: "W_SEG3", day: "D3", branch: "MAIN", from: "绩溪龙川", to: "杭州起点", from_coords: [118.6756, 30.0785], to_coords: [120.1551, 30.2741], mid_coords: [119.45, 30.18], distance_km: 175, road_name: "G56杭瑞高速", normal_time: "2.2h", festival_time: "3.0h", congestion_risk: "中", bottleneck_note: "临安至留下互通返程傍晚易缓行", path: [[118.6756, 30.0785], [119.45, 30.18], [120.1551, 30.2741]] }
  ],
  congestionPoints: [
    { id: "W_C1", day: "D2", branch: "MAIN", name: "桃岭公路六道弯盘山段", road: "皖南川藏线桃岭段", coords: [118.5865, 30.4852], level: "山路易堵", peak_hours: "11:00 - 15:30", reason: "双车道发卡弯连续会车，新手停车拍照易压车", bypass_tip: "建议上午10:30前或下午15:30后上山，过弯提前鸣笛" }
  ],
  expenses: {
    enabled: true,
    panelTitle: "周末3日预算参考",
    label: "TOTAL · 一家三口预估",
    total: 2480,
    currencyUnit: "元",
    note: "3天2晚 · 自驾约 528 km",
    categories: [
      { name: "住宿", amount: 1000, color: "#4338ca" },
      { name: "门票", amount: 660, color: "#059669" },
      { name: "餐饮", amount: 520, color: "#d97706" },
      { name: "油费高速", amount: 300, color: "#0284c7" }
    ],
    daily: [
      { day: "D1", date: "5.1", route: "杭州 → 安吉云上草原/大竹海", amount: 1080 },
      { day: "D2", date: "5.2", route: "安吉 → 泾县宣纸园 → 宁国青龙湾", amount: 880 },
      { day: "D3", date: "5.3", route: "宁国 → 绩溪龙川 → 返杭", amount: 520 }
    ]
  }
});

function createBlankProject() {
  return importer.normalizeProject({
    meta: {
      id: "blank_" + Date.now().toString(36),
      title: "我的自驾旅行攻略地图",
      brandTitle: "🗺️ 我的自驾旅行攻略地图",
      seasonTag: "节假日",
      startDate: "",
      defaultFilter: "ALL",
      enableBranches: false
    },
    days: [
      {
        id: "D1_MAIN",
        day: "D1",
        day_title: "D1 (第1天)",
        name: "第1天行程（请在左侧添加酒店与景点，或点击顶部导入 Excel .xlsx）",
        branch: "MAIN",
        color: "#0284c7",
        spot_ids: [],
        paths: []
      }
    ],
    spots: [],
    ticketGuide: [],
    segmentsOver20km: [],
    congestionPoints: [],
    tips: [],
    expenses: { enabled: false, total: 0, categories: [], daily: [] }
  });
}

const presetsPayload = {
  anhui2027,
  xiaoxinganling,
  weekend3d,
  weekendDemo: weekend3d,
  blank: createBlankProject()
};

const jsCode = `(function(g){
  const data = ${JSON.stringify(presetsPayload)};
  data.createBlankProject = function() {
    return JSON.parse(JSON.stringify(data.blank));
  };
  g.BUILTIN_PRESETS = data;
  if (typeof module !== "undefined" && module.exports) module.exports = data;
})(typeof window !== "undefined" ? window : globalThis);\n`;

fs.writeFileSync(outPath, jsCode, "utf8");
console.log("Wrote presets.js:", (fs.statSync(outPath).size / 1024).toFixed(1), "KB");
