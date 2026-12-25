/**
 * TravelMapImporter
 * Supports:
 *  1. importFromJson(jsonText)
 *  2. importFromHtml(htmlText) — lossless via #tm-project-source or full AST/regex extraction from any trip index.html
 *  3. parseSmartText(rawText, geoEngine) — Chinese itinerary / Markdown / TSV smart parser + offline geocoding
 */
(function (root) {
  "use strict";

  const DAY_COLORS = [
    "#0284c7",
    "#2563eb",
    "#7c3aed",
    "#059669",
    "#d97706",
    "#db2777",
    "#dc2626",
    "#0d9488",
    "#4f46e5",
    "#ea580c",
    "#65a30d",
    "#9333ea"
  ];

  const EXPENSE_COLORS = [
    "#0284c7",
    "#4338ca",
    "#059669",
    "#d97706",
    "#7c3aed",
    "#ca8a04",
    "#64748b",
    "#db2777"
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

  const FX_PARSE_RULES = [
    ["JPY", /(?:JP[¥￥]|\bJPY\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:日元|円|\bJPY\b)/i],
    ["HKD", /(?:HK\$|\bHKD\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:港币|港元|\bHKD\b)/i],
    ["MOP", /(?:\bMOP\$?)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:澳门元|葡币|\bMOP\b)/i],
    ["NZD", /(?:NZ\$|\bNZD\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:纽币|新西兰元|\bNZD\b)/i],
    ["SGD", /(?:S\$|\bSGD\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:新币|新加坡元|\bSGD\b)/i],
    ["AUD", /(?:A\$|\bAUD\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:澳元|澳币|\bAUD\b)/i],
    ["CAD", /(?:C\$|\bCAD\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:加元|加币|\bCAD\b)/i],
    ["CHF", /\bCHF\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:瑞郎|瑞士法郎|\bCHF\b)/i],
    ["AED", /\bAED\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:迪拉姆|\bAED\b)/i],
    ["EUR", /(?:€|\bEUR\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:€|欧元|\bEUR\b)/i],
    ["GBP", /(?:£|\bGBP\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:£|英镑|\bGBP\b)/i],
    ["THB", /(?:฿|\bTHB\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:฿|泰铢|\bTHB\b)/i],
    ["MYR", /(?:\bRM|\bMYR\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:马币|林吉特|令吉|\bRM\b|\bMYR\b)/i],
    ["KRW", /(?:₩|\bKRW\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:₩|韩元|韩币|\bKRW\b)/i],
    ["VND", /(?:₫|\bVND\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:₫|越南盾|\bVND\b)/i],
    ["IDR", /(?:\bRp|\bIDR\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:印尼盾|\bIDR\b)/i],
    ["USD", /(?:US\$|\bUSD\b|\$)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:美元|美金|\bUSD\b|\$)/i]
  ];

  function parseCurrencyAmount(rawStr) {
    const clean = String(rawStr || "").replace(/,/g, "").trim();
    if (!clean || /^(?:免费|免票|0元|出发|到达|返程|打卡|美食|路过|—|-)$/.test(clean)) return null;
    for (let i = 0; i < FX_PARSE_RULES.length; i++) {
      const [code, re] = FX_PARSE_RULES[i];
      const m = re.exec(clean);
      if (m) {
        const origAmount = Number(m[1] || m[2] || 0);
        if (origAmount > 0 && Number.isFinite(origAmount)) {
          const def = FX_DEFAULTS[code];
          return {
            currency: code,
            origAmount,
            rate: def ? def.rate : 1,
            sym: def ? def.sym : code,
            cnyAmount: Number((origAmount * (def ? def.rate : 1)).toFixed(2))
          };
        }
      }
    }
    const cnyM = /(?:[¥￥]|\bCNY\b|\bRMB\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|人民币)?/.exec(clean);
    if (cnyM) {
      const n = Number(cnyM[1] || cnyM[2] || 0);
      if (n > 0 && Number.isFinite(n)) {
        return { currency: "CNY", origAmount: n, rate: 1, sym: "¥", cnyAmount: n };
      }
    }
    return null;
  }

  const CN_NUM_MAP = {
    "零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4,
    "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10
  };

  // Compact built-in fallback gazetteer when geoEngine is absent or misses a major city/landmark
  const FALLBACK_GAZETTEER = [
    { keys: ["北京", "北京市", "北京大兴", "天安门"], coords: [116.4074, 39.9042], province: "北京市", city: "北京市", district: "东城区", intro: "首都北京，历史文化名城与交通枢纽。" },
    { keys: ["上海", "上海市", "外滩"], coords: [121.4737, 31.2304], province: "上海市", city: "上海市", district: "黄浦区", intro: "国际化大都市，长三角核心枢纽。" },
    { keys: ["杭州", "杭州市", "杭州西湖", "西湖"], coords: [120.1551, 30.2741], province: "浙江省", city: "杭州市", district: "西湖区", intro: "江南山水名城，西湖文化景观所在地。" },
    { keys: ["南京", "南京市", "夫子庙"], coords: [118.7969, 32.0603], province: "江苏省", city: "南京市", district: "玄武区", intro: "六朝古都、十朝都会，文博与钟山胜迹云集。" },
    { keys: ["南京博物院", "南博"], coords: [118.8246, 32.0406], province: "江苏省", city: "南京市", district: "玄武区", intro: "中国三大博物馆之一，“一院六馆”格局，馆藏逾43万件。" },
    { keys: ["中山陵", "钟山风景区", "明孝陵"], coords: [118.8535, 32.0645], province: "江苏省", city: "南京市", district: "玄武区", intro: "钟山风景区核心名胜，融汇山水城林与近代建筑杰作。" },
    { keys: ["苏州", "苏州市", "拙政园", "平江路"], coords: [120.5853, 31.2989], province: "江苏省", city: "苏州市", district: "姑苏区", intro: "江南园林之城，小桥流水人家。" },
    { keys: ["无锡", "无锡市", "鼋头渚"], coords: [120.3119, 31.4912], province: "江苏省", city: "无锡市", district: "滨湖区", intro: "太湖明珠，江南山水人文胜地。" },
    { keys: ["常州", "常州市"], coords: [119.9741, 31.8107], province: "江苏省", city: "常州市", district: "天宁区", intro: "江南历史文化名城。" },
    { keys: ["扬州", "扬州市", "瘦西湖"], coords: [119.4129, 32.3942], province: "江苏省", city: "扬州市", district: "邗江区", intro: "淮左名都，竹西佳处，早茶与园林名城。" },
    { keys: ["徐州", "徐州市", "徐州博物馆", "云龙湖"], coords: [117.1848, 34.2618], province: "江苏省", city: "徐州市", district: "云龙区", intro: "两汉文化发源地，五省通衢。" },
    { keys: ["龟山汉墓"], coords: [117.1338, 34.2902], province: "江苏省", city: "徐州市", district: "鼓楼区", intro: "西汉第六代楚王刘注夫妻合葬墓，以惊世开凿精度著称。" },
    { keys: ["合肥", "合肥市", "安徽省博物院"], coords: [117.2272, 31.8206], province: "安徽省", city: "合肥市", district: "蜀山区", intro: "安徽省会，“三国故地、包拯家乡”。" },
    { keys: ["黄山", "黄山风景区", "汤口"], coords: [118.1667, 30.0833], province: "安徽省", city: "黄山市", district: "黄山区", intro: "世界文化与自然双重遗产，奇松怪石云海温泉。" },
    { keys: ["屯溪", "屯溪老街", "黎阳in巷", "黄山市"], coords: [118.3375, 29.7147], province: "安徽省", city: "黄山市", district: "屯溪区", intro: "徽州中心城区，新安江畔流动的清明上河图。" },
    { keys: ["宏村"], coords: [117.9866, 30.0014], province: "安徽省", city: "黄山市", district: "黟县", intro: "世界文化遗产“中国画里乡村”，牛形水系徽派古村典范。" },
    { keys: ["西递"], coords: [117.9912, 29.9036], province: "安徽省", city: "黄山市", district: "黟县", intro: "世界文化遗产，明清徽派民居博物馆。" },
    { keys: ["徽州古城", "歙县"], coords: [118.4345, 29.8673], province: "安徽省", city: "黄山市", district: "歙县", intro: "中国四大古城之一，徽学与鱼灯民俗核心地。" },
    { keys: ["呈坎"], coords: [118.2825, 29.9322], province: "安徽省", city: "黄山市", district: "徽州区", intro: "千年八卦古村，“游呈坎一生无坎”。" },
    { keys: ["宣城", "宣城市", "敬亭山"], coords: [118.7588, 30.9408], province: "安徽省", city: "宣城市", district: "宣州区", intro: "中国文房四宝之城，江南诗山敬亭山所在地。" },
    { keys: ["泾县", "中国宣纸文化园", "宣纸文化园", "查济"], coords: [118.4197, 30.6887], province: "安徽省", city: "宣城市", district: "泾县", intro: "中国宣纸之乡，皖南山水与古村落秘境。" },
    { keys: ["宁国", "宁国市", "青龙湾", "储家滩"], coords: [118.9832, 30.6238], province: "安徽省", city: "宣城市", district: "宁国市", intro: "皖南川藏线东入口，青龙湾生态湖光山色。" },
    { keys: ["桃岭六道弯", "皖南川藏线", "桃岭公路"], coords: [118.5865, 30.4852], province: "安徽省", city: "宣城市", district: "泾县", intro: "皖南川藏线精华盘山路段，竹海山脊连续发卡弯。" },
    { keys: ["绩溪", "绩溪龙川", "龙川景区", "龙川"], coords: [118.6756, 30.0785], province: "安徽省", city: "宣城市", district: "绩溪县", intro: "徽厨之乡、徽墨名邑，胡氏宗祠木雕艺术殿堂。" },
    { keys: ["池州", "池州市", "九华山", "杏花村"], coords: [117.4916, 30.6648], province: "安徽省", city: "池州市", district: "贵池区", intro: "千载诗人地，九华佛国与杏花村文化名城。" },
    { keys: ["亳州", "亳州市", "曹操地下运兵道", "花戏楼"], coords: [115.7787, 33.8446], province: "安徽省", city: "亳州市", district: "谯城区", intro: "中华药都，三朝古都，曹魏故里。" },
    { keys: ["安吉", "安吉云上草原", "云上草原", "竹博园", "中国大竹海"], coords: [119.6805, 30.6380], province: "浙江省", city: "湖州市", district: "安吉县", intro: "“绿水青山就是金山银山”理念诞生地，万顷竹海与高山草甸胜境。" },
    { keys: ["湖州", "湖州市", "莫干山", "南浔古镇"], coords: [120.0868, 30.8943], province: "浙江省", city: "湖州市", district: "吴兴区", intro: "太湖南岸山水清远之城。" },
    { keys: ["宁波", "宁波市"], coords: [121.5440, 29.8683], province: "浙江省", city: "宁波市", district: "鄞州区", intro: "东海港城，天一阁藏书文化重镇。" },
    { keys: ["绍兴", "绍兴市", "鲁迅故里"], coords: [120.5802, 30.0303], province: "浙江省", city: "绍兴市", district: "越城区", intro: "没有围墙的博物馆，黄酒乌篷船水乡。" },
    { keys: ["济南", "济南市", "趵突泉", "大明湖"], coords: [117.0199, 36.6612], province: "山东省", city: "济南市", district: "历下区", intro: "泉城济南，“四面荷花三面柳，一城山色半城湖”。" },
    { keys: ["泰安", "泰安市", "泰山", "泰山红门", "岱庙"], coords: [117.1290, 36.1950], province: "山东省", city: "泰安市", district: "泰山区", intro: "五岳独尊泰山所在地，国泰民安。" },
    { keys: ["曲阜", "曲阜三孔", "三孔", "孔庙"], coords: [116.9865, 35.5967], province: "山东省", city: "济宁市", district: "曲阜市", intro: "孔子故里，世界文化遗产孔庙、孔府、孔林。" },
    { keys: ["青岛", "青岛市", "栈桥", "崂山"], coords: [120.3826, 36.0671], province: "山东省", city: "青岛市", district: "市南区", intro: "红瓦绿树，碧海蓝天。" },
    { keys: ["德州", "德州市"], coords: [116.3594, 37.4341], province: "山东省", city: "德州市", district: "德城区", intro: "九达天衢、神京门户，扒鸡美食名城。" },
    { keys: ["商丘", "商丘市", "商丘古城"], coords: [115.6505, 34.4142], province: "河南省", city: "商丘市", district: "睢阳区", intro: "殷商之源，“城摞城、外圆内方、水中城”明清古城。" },
    { keys: ["开封", "开封市", "清明上河园", "万岁山武侠城"], coords: [114.3076, 34.7973], province: "河南省", city: "开封市", district: "龙亭区", intro: "八朝古都汴梁，宋韵市井文化鲜活。" },
    { keys: ["郑州", "郑州市"], coords: [113.6253, 34.7466], province: "河南省", city: "郑州市", district: "金水区", intro: "中原腹地交通枢纽，河南博物院所在地。" },
    { keys: ["洛阳", "洛阳市", "龙门石窟", "白马寺"], coords: [112.4540, 34.6197], province: "河南省", city: "洛阳市", district: "洛龙区", intro: "十三朝古都，龙门石窟与牡丹花城。" },
    { keys: ["西安", "西安市", "兵马俑", "大雁塔"], coords: [108.9398, 34.3416], province: "陕西省", city: "西安市", district: "雁塔区", intro: "十三朝古都长安，丝绸之路起点。" },
    { keys: ["太原", "太原市", "晋祠"], coords: [112.5489, 37.8706], province: "山西省", city: "太原市", district: "迎泽区", intro: "龙城太原，晋商与古建文化重镇。" },
    { keys: ["大同", "大同市", "云冈石窟", "悬空寺"], coords: [113.3001, 40.0768], province: "山西省", city: "大同市", district: "平城区", intro: "北魏京华、辽金陪都，古建与石窟艺术宝库。" },
    { keys: ["运城", "运城市", "解州关帝庙", "永乐宫"], coords: [111.0074, 35.0261], province: "山西省", city: "运城市", district: "盐湖区", intro: "河东古郡，晋南壁画与古建精华聚集地。" },
    { keys: ["武汉", "武汉市", "黄鹤楼"], coords: [114.3054, 30.5931], province: "湖北省", city: "武汉市", district: "武昌区", intro: "九省通衢，江城武汉。" },
    { keys: ["长沙", "长沙市", "岳麓山", "橘子洲"], coords: [112.9388, 28.2282], province: "湖南省", city: "长沙市", district: "岳麓区", intro: "楚汉名城，湘江北去橘子洲头。" },
    { keys: ["成都", "成都市", "宽窄巷子", "都江堰"], coords: [104.0665, 30.5723], province: "四川省", city: "成都市", district: "锦江区", intro: "天府之国，巴蜀文化与美食之都。" },
    { keys: ["重庆", "重庆市", "洪崖洞"], coords: [106.5516, 29.5630], province: "重庆市", city: "重庆市", district: "渝中区", intro: "两江交汇立体山城。" },
    { keys: ["广州", "广州市", "广州塔"], coords: [113.2644, 23.1291], province: "广东省", city: "广州市", district: "天河区", intro: "千年商都，岭南食在广州。" },
    { keys: ["深圳", "深圳市"], coords: [114.0579, 22.5431], province: "广东省", city: "深圳市", district: "福田区", intro: "南海之滨创新之城。" },
    { keys: ["厦门", "厦门市", "鼓浪屿"], coords: [118.0894, 24.4798], province: "福建省", city: "厦门市", district: "思明区", intro: "海上花园城市，闽南风情。" },
    { keys: ["福州", "福州市", "三坊七巷"], coords: [119.2965, 26.0745], province: "福建省", city: "福州市", district: "鼓楼区", intro: "有福之州，三坊七巷半部近代史。" },
    { keys: ["泉州", "泉州市", "开元寺"], coords: [118.6757, 24.8741], province: "福建省", city: "泉州市", district: "鲤城区", intro: "宋元中国的世界海洋商贸中心，半城烟火半城仙。" },
    { keys: ["昆明", "昆明市", "滇池"], coords: [102.8329, 24.8801], province: "云南省", city: "昆明市", district: "五华区", intro: "四季如春高原春城。" },
    { keys: ["大理", "大理古城", "洱海"], coords: [100.1647, 25.6953], province: "云南省", city: "大理白族自治州", district: "大理市", intro: "苍山洱海风花雪月。" },
    { keys: ["丽江", "丽江古城", "玉龙雪山"], coords: [100.2330, 26.8721], province: "云南省", city: "丽江市", district: "古城区", intro: "雪山脚下的纳西古城。" },
    { keys: ["兰州", "兰州市", "中山桥"], coords: [103.8343, 36.0611], province: "甘肃省", city: "兰州市", district: "城关区", intro: "黄河穿城而过的西北重镇。" },
    { keys: ["敦煌", "莫高窟", "鸣沙山月牙泉"], coords: [94.6618, 40.1421], province: "甘肃省", city: "酒泉市", district: "敦煌市", intro: "丝路明珠，莫高窟壁画与大漠清泉。" },
    { keys: ["张掖", "张掖七彩丹霞", "七彩丹霞"], coords: [100.4498, 38.9259], province: "甘肃省", city: "张掖市", district: "甘州区", intro: "塞上江南，丹霞地貌奇观。" },
    { keys: ["西宁", "西宁市", "塔尔寺"], coords: [101.7782, 36.6171], province: "青海省", city: "西宁市", district: "城中区", intro: "青藏高原门户夏都。" },
    { keys: ["青海湖", "茶卡盐湖"], coords: [100.1814, 36.8833], province: "青海省", city: "海南藏族自治州", district: "共和县", intro: "高原蓝宝石湖泊胜境。" },
    { keys: ["沈阳", "沈阳市", "沈阳故宫"], coords: [123.4315, 41.8057], province: "辽宁省", city: "沈阳市", district: "沈河区", intro: "一朝发祥地，两代帝王都。" },
    { keys: ["长春", "长春市", "伪满皇宫"], coords: [125.3235, 43.8171], province: "吉林省", city: "长春市", district: "南关区", intro: "北国春城，汽车与电影摇篮。" },
    { keys: ["哈尔滨", "哈尔滨市", "中央大街"], coords: [126.5350, 45.8038], province: "黑龙江省", city: "哈尔滨市", district: "道里区", intro: "冰城夏都，松花江畔欧陆风情。" },
    { keys: ["桂林", "桂林市", "阳朔", "漓江"], coords: [110.2902, 25.2736], province: "广西壮族自治区", city: "桂林市", district: "秀峰区", intro: "桂林山水甲天下。" },
    { keys: ["三亚", "三亚市", "亚龙湾"], coords: [109.5120, 18.2528], province: "海南省", city: "三亚市", district: "吉阳区", intro: "热带滨海度假胜地。" },
    { keys: ["香港", "维多利亚港", "尖沙咀", "HKG"], coords: [114.1694, 22.3193], province: "香港", city: "香港", district: "油尖旺区", intro: "东方之珠，维港海景与都市风情。" },
    { keys: ["澳门", "大三巴", "氹仔", "MFM"], coords: [113.5439, 22.1987], province: "澳门", city: "澳门", district: "澳门半岛", intro: "中西文化交融的世界旅游休闲中心。" },
    { keys: ["曼谷", "大皇宫", "素万那普", "Bangkok", "BKK"], coords: [100.5018, 13.7563], province: "泰国", city: "曼谷", district: "拍那空县", intro: "泰国首都，金碧辉煌的佛寺与湄南河夜市之都。" },
    { keys: ["清迈", "清迈府", "清迈古城", "宁曼路", "Chiang Mai", "CNX"], coords: [98.9853, 18.7883], province: "泰国", city: "清迈", district: "清迈古城", intro: "泰北玫瑰，慢生活古城与山林佛寺。" },
    { keys: ["普吉岛", "普吉", "普吉府", "芭东海滩", "Phuket", "HKT"], coords: [98.3923, 7.8804], province: "泰国", city: "普吉岛", district: "普吉镇", intro: "安达曼海上的明珠，海岛度假胜地。" },
    { keys: ["新加坡", "樟宜机场", "滨海湾", "鱼尾狮", "圣淘沙", "Singapore", "SIN"], coords: [103.8545, 1.2868], province: "新加坡", city: "新加坡", district: "滨海湾", intro: "花园城市国家，多元文化与亲子度假胜地。" },
    { keys: ["吉隆坡", "双子塔", "Kuala Lumpur", "KUL"], coords: [101.6869, 3.1390], province: "马来西亚", city: "吉隆坡", district: "市中心", intro: "马来西亚首都，双子塔与南洋美食汇聚。" },
    { keys: ["槟城", "乔治市", "Penang", "PEN"], coords: [100.3327, 5.4141], province: "马来西亚", city: "槟城", district: "乔治市", intro: "世界遗产南洋老城，街头壁画与美食天堂。" },
    { keys: ["亚庇", "沙巴", "沙巴州", "哥打京那巴鲁", "Kota Kinabalu", "BKI"], coords: [116.0735, 5.9804], province: "马来西亚", city: "亚庇", district: "沙巴", intro: "风下之乡沙巴首府，世界级落日与跳岛胜地。" },
    { keys: ["巴厘岛", "巴厘", "巴厘省", "乌布", "库塔", "Bali", "DPS"], coords: [115.1889, -8.4095], province: "印度尼西亚", city: "巴厘岛", district: "登巴萨", intro: "南纬8°众神之岛，梯田火山与悬崖海景。" },
    { keys: ["河内", "还剑湖", "Hanoi", "HAN"], coords: [105.8542, 21.0285], province: "越南", city: "河内", district: "还剑郡", intro: "越南首都，千年古街与法式风情。" },
    { keys: ["岘港", "美溪海滩", "会安", "Da Nang", "DAD"], coords: [108.2022, 16.0544], province: "越南", city: "岘港", district: "山茶郡", intro: "越南中部黄金海岸与会安古镇门户。" },
    { keys: ["胡志明市", "西贡", "Ho Chi Minh", "SGN"], coords: [106.6297, 10.8231], province: "越南", city: "胡志明市", district: "第一郡", intro: "东方小巴黎，南越繁华都会。" },
    { keys: ["暹粒", "暹粒省", "吴哥窟", "Siem Reap", "REP"], coords: [103.8564, 13.3633], province: "柬埔寨", city: "暹粒", district: "吴哥古迹区", intro: "世界遗产吴哥窟所在地，高棉微笑千年古迹。" },
    { keys: ["琅勃拉邦", "Luang Prabang", "LPQ"], coords: [102.1347, 19.8856], province: "老挝", city: "琅勃拉邦", district: "古城区", intro: "湄公河畔世界遗产古都，清晨布施与光西瀑布。" },
    { keys: ["马尼拉", "Manila", "MNL"], coords: [120.9842, 14.5995], province: "菲律宾", city: "马尼拉", district: "王城区", intro: "菲律宾首都，马尼拉湾日落与西班牙王城。" },
    { keys: ["东京", "浅草寺", "东京塔", "晴空塔", "成田机场", "羽田机场", "Tokyo", "NRT", "HND"], coords: [139.6917, 35.6895], province: "日本", city: "东京", district: "千代田区", intro: "日本首都，传统寺社与现代都市文化交融。" },
    { keys: ["大阪", "道顿堀", "心斋桥", "日本环球影城", "关西机场", "Osaka", "KIX"], coords: [135.5023, 34.6937], province: "日本", city: "大阪", district: "中央区", intro: "关西美食与活力之都。" },
    { keys: ["京都", "清水寺", "伏见稻荷大社", "金阁寺", "岚山", "Kyoto"], coords: [135.7681, 35.0116], province: "日本", city: "京都", district: "东山区", intro: "千年古都，神社古刹与四季枫樱名胜。" },
    { keys: ["札幌", "北海道", "小樽", "Sapporo", "CTS"], coords: [141.3545, 43.0618], province: "日本", city: "札幌", district: "中央区", intro: "北国雪国花海门户。" },
    { keys: ["冲绳", "那霸", "Okinawa", "OKA"], coords: [127.6809, 26.2124], province: "日本", city: "那霸", district: "冲绳本岛", intro: "琉球群岛碧海珊瑚度假胜地。" },
    { keys: ["河口湖", "富士山", "Mount Fuji"], coords: [138.7686, 35.4982], province: "日本", city: "富士河口湖", district: "山梨县", intro: "富士山北麓绝景湖畔。" },
    { keys: ["首尔", "明洞", "景福宫", "仁川机场", "Seoul", "ICN"], coords: [126.9780, 37.5665], province: "韩国", city: "首尔", district: "钟路区", intro: "汉江之畔潮流与古宫并存之都。" },
    { keys: ["伦敦", "大英博物馆", "伦敦眼", "大本钟", "希思罗机场", "London", "LHR"], coords: [-0.1278, 51.5074], province: "英国", city: "伦敦", district: "威斯敏斯特", intro: "泰晤士河畔世界文化与历史名城。" },
    { keys: ["爱丁堡", "爱丁堡城堡", "Edinburgh"], coords: [-3.1883, 55.9533], province: "英国", city: "爱丁堡", district: "旧城区", intro: "苏格兰高地门户与中世纪山城。" },
    { keys: ["巴黎", "埃菲尔铁塔", "卢浮宫", "凯旋门", "戴高乐机场", "Paris", "CDG"], coords: [2.3522, 48.8566], province: "法国", city: "巴黎", district: "塞纳河畔", intro: "艺术与浪漫之都，塞纳河两岸世界遗产。" },
    { keys: ["尼斯", "蔚蓝海岸", "Nice"], coords: [7.2620, 43.7102], province: "法国", city: "尼斯", district: "天使湾", intro: "南法地中海蔚蓝海岸明珠。" },
    { keys: ["柏林", "勃兰登堡门", "Berlin"], coords: [13.4050, 52.5200], province: "德国", city: "柏林", district: "米特区", intro: "德国首都，历史与现代艺术重镇。" },
    { keys: ["慕尼黑", "新天鹅堡", "Munich", "MUC"], coords: [11.5820, 48.1351], province: "德国", city: "慕尼黑", district: "巴伐利亚", intro: "阿尔卑斯北麓巴伐利亚首府。" },
    { keys: ["法兰克福", "Frankfurt", "FRA"], coords: [8.6821, 50.1109], province: "德国", city: "法兰克福", district: "美因河畔", intro: "欧洲大陆核心航空与金融枢纽。" },
    { keys: ["罗马", "罗马斗兽场", "古罗马斗兽场", "梵蒂冈", "Rome", "FCO"], coords: [12.4964, 41.9028], province: "意大利", city: "罗马", district: "历史中心", intro: "永恒之城，古罗马与文艺复兴瑰宝。" },
    { keys: ["米兰", "米兰大教堂", "Milan", "MXP"], coords: [9.1900, 45.4642], province: "意大利", city: "米兰", district: "伦巴第", intro: "时尚与哥特建筑艺术之都。" },
    { keys: ["威尼斯", "圣马可广场", "Venice"], coords: [12.3155, 45.4408], province: "意大利", city: "威尼斯", district: "泻湖主岛", intro: "亚得里亚海上的百岛水城。" },
    { keys: ["佛罗伦萨", "圣母百花大教堂", "托斯卡纳", "Florence"], coords: [11.2558, 43.7696], province: "意大利", city: "佛罗伦萨", district: "托斯卡纳", intro: "文艺复兴摇篮翡翠花城。" },
    { keys: ["巴塞罗那", "圣家堂", "圣家族大教堂", "Barcelona", "BCN"], coords: [2.1734, 41.3851], province: "西班牙", city: "巴塞罗那", district: "加泰罗尼亚", intro: "高迪建筑奇迹与地中海阳光海岸。" },
    { keys: ["马德里", "Madrid", "MAD"], coords: [-3.7038, 40.4168], province: "西班牙", city: "马德里", district: "市中心", intro: "伊比利亚半岛艺术皇城。" },
    { keys: ["阿姆斯特丹", "Amsterdam", "AMS"], coords: [4.9041, 52.3676], province: "荷兰", city: "阿姆斯特丹", district: "运河区", intro: "北方威尼斯运河风车之都。" },
    { keys: ["苏黎世", "Zurich", "ZRH"], coords: [8.5417, 47.3769], province: "瑞士", city: "苏黎世", district: "苏黎世湖", intro: "瑞士门户湖畔名城。" },
    { keys: ["因特拉肯", "少女峰", "Interlaken", "Jungfrau"], coords: [7.8632, 46.6863], province: "瑞士", city: "因特拉肯", district: "伯尔尼高地", intro: "两湖之间少女峰雪山门户。" },
    { keys: ["卢塞恩", "琉森", "采尔马特", "马特洪峰", "Lucerne", "Zermatt"], coords: [8.3093, 47.0502], province: "瑞士", city: "卢塞恩", district: "四森林州湖", intro: "瑞士湖光雪山经典画卷。" },
    { keys: ["维也纳", "美泉宫", "Vienna", "VIE"], coords: [16.3738, 48.2082], province: "奥地利", city: "维也纳", district: "内城区", intro: "多瑙河畔世界音乐之都。" },
    { keys: ["布拉格", "查理大桥", "Prague"], coords: [14.4378, 50.0755], province: "捷克", city: "布拉格", district: "老城广场", intro: "伏尔塔瓦河畔千塔童话古都。" },
    { keys: ["雅典", "雅典卫城", "圣托里尼", "Athens", "Santorini"], coords: [23.7275, 37.9838], province: "希腊", city: "雅典", district: "阿提卡", intro: "西方文明摇篮与爱琴海蓝白岛屿。" },
    { keys: ["雷克雅未克", "冰岛", "蓝湖温泉", "冰岛1号环岛公路", "Reykjavik", "Iceland", "KEF"], coords: [-21.9426, 64.1466], province: "冰岛", city: "雷克雅未克", district: "首都区", intro: "世界最北首都，极光冰川火山奇境。" },
    { keys: ["莫斯科", "红场", "圣彼得堡", "Moscow", "SVO"], coords: [37.6173, 55.7558], province: "俄罗斯", city: "莫斯科", district: "红场", intro: "俄罗斯首都，红场克里姆林宫建筑群。" },
    { keys: ["伊斯坦布尔", "蓝色清真寺", "Istanbul", "IST"], coords: [28.9784, 41.0082], province: "土耳其", city: "伊斯坦布尔", district: "博斯普鲁斯", intro: "横跨欧亚两洲的千年帝国古都。" },
    { keys: ["迪拜", "哈利法塔", "阿布扎比", "Dubai", "DXB"], coords: [55.2708, 25.2048], province: "阿联酋", city: "迪拜", district: "市中心", intro: "波斯湾畔未来奇迹沙漠绿洲。" },
    { keys: ["开罗", "吉萨金字塔", "卢克索", "Cairo", "CAI"], coords: [31.2357, 30.0444], province: "埃及", city: "开罗", district: "尼罗河畔", intro: "尼罗河古埃及文明与金字塔奇迹。" },
    { keys: ["卡萨布兰卡", "马拉喀什", "Casablanca", "Marrakech"], coords: [-7.5898, 33.5731], province: "摩洛哥", city: "卡萨布兰卡", district: "大西洋岸", intro: "北非花园摩洛哥风情门户。" },
    { keys: ["内罗毕", "开普敦", "Nairobi", "Cape Town"], coords: [36.8219, -1.2921], province: "肯尼亚", city: "内罗毕", district: "东非高原", intro: "东非野生动物大迁徙门户。" },
    { keys: ["纽约", "自由女神像", "时代广场", "New York", "JFK"], coords: [-74.0060, 40.7128], province: "美国", city: "纽约", district: "曼哈顿", intro: "世界金融文化大都会。" },
    { keys: ["华盛顿", "波士顿", "芝加哥", "迈阿密", "奥兰多", "Washington"], coords: [-77.0369, 38.9072], province: "美国", city: "华盛顿", district: "哥伦比亚特区", intro: "美国首都与史密森尼博物馆群。" },
    { keys: ["洛杉矶", "好莱坞", "好莱坞环球影城", "加州1号公路", "Los Angeles", "LAX"], coords: [-118.2437, 34.0522], province: "美国", city: "洛杉矶", district: "加利福尼亚", intro: "加州阳光海岸与影视之都。" },
    { keys: ["旧金山", "旧金山金门大桥", "金门大桥", "San Francisco", "SFO"], coords: [-122.4194, 37.7749], province: "美国", city: "旧金山", district: "湾区", intro: "金门海湾山城。" },
    { keys: ["拉斯维加斯", "科罗拉多大峡谷", "Las Vegas", "LAS"], coords: [-115.1398, 36.1699], province: "美国", city: "拉斯维加斯", district: "内华达", intro: "美西国家公园大环线枢纽。" },
    { keys: ["檀香山", "夏威夷", "Honolulu", "HNL"], coords: [-157.8583, 21.3069], province: "美国", city: "檀香山", district: "欧胡岛", intro: "太平洋夏威夷群岛度假天堂。" },
    { keys: ["温哥华", "班夫", "多伦多", "Vancouver", "YVR"], coords: [-123.1207, 49.2827], province: "加拿大", city: "温哥华", district: "不列颠哥伦比亚", intro: "太平洋海岸与落基山脉门户。" },
    { keys: ["坎昆", "墨西哥城", "利马", "库斯科", "里约热内卢", "布宜诺斯艾利斯", "Cancun"], coords: [-86.8515, 21.1619], province: "墨西哥", city: "坎昆", district: "尤卡坦", intro: "加勒比海碧蓝海岸与玛雅文明。" },
    { keys: ["悉尼", "悉尼歌剧院", "墨尔本", "布里斯班", "凯恩斯", "Sydney", "SYD"], coords: [151.2093, -33.8688], province: "澳大利亚", city: "悉尼", district: "新南威尔士", intro: "南半球海港明珠歌剧院之城。" },
    { keys: ["皇后镇", "奥克兰", "基督城", "Queenstown", "Auckland", "AKL"], coords: [168.6626, -45.0312], province: "新西兰", city: "皇后镇", district: "南岛", intro: "南阿尔卑斯山湖泊与峡湾户外天堂。" }
  ];

  function toNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function validCoords(c) {
    if (!Array.isArray(c) || c.length < 2) return null;
    const lng = Number(c[0]);
    const lat = Number(c[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return null;
    if (lng === 0 && lat === 0) return null;
    return [Number(lng.toFixed(5)), Number(lat.toFixed(5))];
  }

  function haversineKm(a, b) {
    if (!a || !b) return 0;
    const toRad = d => (d * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(b[1] - a[1]);
    const dLng = toRad(b[0] - a[0]);
    const s1 = Math.sin(dLat / 2);
    const s2 = Math.sin(dLng / 2);
    const h = s1 * s1 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * s2 * s2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function decodeHtmlEntities(str) {
    if (!str) return "";
    return String(str)
      .replace(/&gt;/g, ">")
      .replace(/&lt;/g, "<")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");
  }

  function stripHtmlTags(str) {
    if (!str) return "";
    return decodeHtmlEntities(String(str).replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
  }

  function defaultTabLabel(type) {
    switch (type) {
      case "daily": return "📍每日行程";
      case "tickets": return "🎫抢票/预约";
      case "expenses": return "💰费用总览";
      case "segments": return "📏>20km里程";
      case "congestion": return "🚨避堵预警";
      case "tips": return "💡出行贴士";
      case "all_spots": return "📍全部地点";
      default: return "📍每日行程";
    }
  }

  function inferTabTypeFromLabel(label, index) {
    const s = String(label || "");
    if (/每日|行程/.test(s)) return "daily";
    if (/抢票|买票|预约|门票/.test(s)) return "tickets";
    if (/费用|预算|账单|开销/.test(s)) return "expenses";
    if (/20km|里程|路段/.test(s)) return "segments";
    if (/堵点|避堵|拥堵|预警/.test(s)) return "congestion";
    if (/心法|贴士|锦囊|注意|经验|小事/.test(s)) return "tips";
    if (/全部景点|全部地点|所有点|节点汇总/.test(s)) return "all_spots";
    const defaults = ["daily", "tickets", "segments", "congestion"];
    return defaults[index] || "daily";
  }

  function normalizeSidebarTabs(rawTabs, hasExpenses, hasTips, hasTickets, hasCongestion) {
    if (Array.isArray(rawTabs) && rawTabs.length > 0) {
      const out = rawTabs.slice(0, 4).map((t, idx) => {
        if (typeof t === "string") {
          const known = ["daily", "tickets", "expenses", "segments", "congestion", "tips", "all_spots"];
          const type = known.includes(t) ? t : inferTabTypeFromLabel(t, idx);
          const label = known.includes(t) ? defaultTabLabel(type) : t;
          return { id: "tab_" + (idx + 1), type, label };
        }
        if (t && typeof t === "object") {
          const type = t.type || inferTabTypeFromLabel(t.label || t.title, idx);
          return {
            id: t.id || "tab_" + (idx + 1),
            type,
            label: t.label || t.title || defaultTabLabel(type)
          };
        }
        const fallbackType = ["daily", "tickets", "segments", "congestion"][idx] || "daily";
        return { id: "tab_" + (idx + 1), type: fallbackType, label: defaultTabLabel(fallbackType) };
      });
      while (out.length < 4) {
        const idx = out.length;
        const fallbackType = ["daily", "tickets", "segments", "congestion"][idx];
        out.push({ id: "tab_" + (idx + 1), type: fallbackType, label: defaultTabLabel(fallbackType) });
      }
      return out;
    }

    const tab2 = (!hasTickets && hasExpenses) ? "expenses" : "tickets";
    const tab3 = "segments";
    const tab4 = (!hasCongestion && hasTips) ? "tips" : "congestion";
    return [
      { id: "tab_1", type: "daily", label: defaultTabLabel("daily") },
      { id: "tab_2", type: tab2, label: defaultTabLabel(tab2) },
      { id: "tab_3", type: tab3, label: defaultTabLabel(tab3) },
      { id: "tab_4", type: tab4, label: defaultTabLabel(tab4) }
    ];
  }

  function startsWithDayCode(str, code) {
    if (!code || !str) return false;
    if (!str.toUpperCase().startsWith(code.toUpperCase())) return false;
    if (/\d$/.test(code) && /^\d/.test(str.slice(code.length))) return false;
    return true;
  }

  function extractDateNote(day, dayTitle, dateNote) {
    if (typeof dateNote === "string") return dateNote.trim();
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

  const FLIGHT_CODE_RE = /\b(?:CA|MU|CZ|HU|ZH|MF|3U|SC|FM|9C|HO|GS|JD|UO|AK|SQ|TR|CX|FD|SL|VN|TG|MH|OD|5J|PR|QZ|D7|XJ|VJ|NH|JL|KE|OZ|AF|LH|BA|KL|LX|OS|AY|SK|IB|AZ|TK|SU|EK|QR|EY|SV|MS|ET|UA|AA|DL|AS|HA|AC|AM|LA|QF|JQ|NZ|FJ)\d{2,4}\b/i;
  const TRAIN_CODE_RE = /\b(?:(?:ETS|TGV|ICE|AVE|KTX|Eurostar|Nozomi|Hikari|Kodama|Frecciarossa)\s*\d{1,4}|[GDZKT]\d{1,4})\b/i;
  const TRAIN_KW_RE = /动卧|高铁|动车|火车|列车|城际|铁路|新干线|Shinkansen|Nozomi|Hikari|Kodama|KTX|Eurostar|欧洲之星|TGV|ICE|AVE|Frecciarossa|欧铁|冰川快车|黄金列车/i;
  const FERRY_KW_RE = /⛴️|轮渡|渡轮|海峡轮渡|游轮|邮轮|船班|航道|\bferry\b/i;

  function normalizeDashValue(rawDash) {
    if (Array.isArray(rawDash)) {
      const s = rawDash.map(x => String(x).trim()).filter(Boolean).join(",");
      return s || null;
    }
    if (typeof rawDash === "string") {
      const s = rawDash.trim().replace(/\s+/g, ",");
      return s || null;
    }
    return null;
  }

  function normalizeModeToken(raw) {
    const m = String(raw || "").trim().toLowerCase();
    if (m === "air" || m === "flight") return "flight";
    if (m === "rail" || m === "train") return "train";
    if (m === "boat" || m === "ship" || m === "ferry") return "ferry";
    if (m === "drive") return "drive";
    if (m === "inherit") return "inherit";
    return "";
  }

  function normalizeDayTransport(d) {
    const rawDash = normalizeDashValue(d && d.dash);
    const rawMode = normalizeModeToken(d && d.transport_mode);

    let transport_mode;
    if (rawMode === "drive" || rawMode === "train" || rawMode === "flight" || rawMode === "ferry") {
      transport_mode = rawMode;
    } else if (!rawDash) {
      transport_mode = "drive";
    } else {
      const scan = [d && d.name, d && d.highway_path, d && d.transport_no]
        .filter(Boolean)
        .join(" ")
        .replace(/\bD\d{1,2}\b/gi, "")
        .replace(/\b[GS]\d{1,4}\s*(?:高速|国道|省道|公路|环线)/gi, "");
      if (FERRY_KW_RE.test(scan) || rawDash === "3,5" || rawDash === "2,4") {
        transport_mode = "ferry";
      } else if (/飞机|航班|航线|飞抵|直飞|机场/.test(scan) || FLIGHT_CODE_RE.test(scan)) {
        transport_mode = "flight";
      } else if (TRAIN_KW_RE.test(scan) || TRAIN_CODE_RE.test(scan)) {
        transport_mode = "train";
      } else {
        transport_mode = (rawDash === "4,4" || rawDash === "5,5") ? "train" : "flight";
      }
    }

    const dash = transport_mode === "flight"
      ? (rawDash || "9,6")
      : (transport_mode === "train"
          ? (rawDash || "5,5")
          : (transport_mode === "ferry" ? (rawDash || "3,5") : null));

    return { transport_mode, dash };
  }

  function normalizeDayLegModes(rawLegModes, spotIds) {
    const out = [];
    if (Array.isArray(rawLegModes)) {
      rawLegModes.forEach((item, idx) => {
        if (!item || typeof item !== "object") return;
        const mode = normalizeModeToken(item.mode) || "inherit";
        const fromId = String(item.from_id != null ? item.from_id : (spotIds[idx] || ""));
        const toId = String(item.to_id != null ? item.to_id : (spotIds[idx + 1] || ""));
        const transportNo = String(item.transport_no || "").trim();
        if (mode === "inherit" && !transportNo && !fromId && !toId) return;
        out.push({ from_id: fromId, to_id: toId, mode, transport_no: transportNo });
      });
    } else if (rawLegModes && typeof rawLegModes === "object") {
      Object.entries(rawLegModes).forEach(([key, val]) => {
        const parts = String(key).split("->");
        const fromId = String(parts[0] || "").trim();
        const toId = String(parts[1] || "").trim();
        if (typeof val === "string") {
          const mode = normalizeModeToken(val) || "inherit";
          out.push({ from_id: fromId, to_id: toId, mode, transport_no: "" });
        } else if (val && typeof val === "object") {
          const mode = normalizeModeToken(val.mode) || "inherit";
          out.push({
            from_id: String(val.from_id || fromId),
            to_id: String(val.to_id || toId),
            mode,
            transport_no: String(val.transport_no || "").trim()
          });
        }
      });
    }
    return out;
  }

  function normalizeDayLegRenders(rawLegRenders) {
    if (!Array.isArray(rawLegRenders)) return [];
    return rawLegRenders.map(lr => {
      if (!lr || typeof lr !== "object") return null;
      const path = Array.isArray(lr.path) ? lr.path.map(validCoords).filter(Boolean) : [];
      if (path.length < 2) return null;
      const mode = normalizeModeToken(lr.mode);
      const effMode = (mode && mode !== "inherit") ? mode : "drive";
      return {
        from_id: String(lr.from_id || ""),
        to_id: String(lr.to_id || ""),
        mode: effMode,
        color: String(lr.color || ""),
        dash: normalizeDashValue(lr.dash),
        transport_no: String(lr.transport_no || "").trim(),
        distance_km: toNum(lr.distance_km, 0),
        road_name: String(lr.road_name || ""),
        path
      };
    }).filter(Boolean);
  }

  /**
   * Validates and normalizes any raw object into a clean TravelProject
   */
  function normalizeProject(raw) {
    if (!raw || typeof raw !== "object") {
      throw new Error("无效的项目数据结构：需要 JSON 对象。");
    }
    const src = (raw.project && typeof raw.project === "object" && Array.isArray(raw.project.days))
      ? raw.project
      : raw;

    const rawMeta = src.meta || {};
    const rawDays = Array.isArray(src.days)
      ? src.days
      : (src.routesData && Array.isArray(src.routesData.dailyRoutes)
          ? src.routesData.dailyRoutes
          : (Array.isArray(src.dailyRoutes) ? src.dailyRoutes : []));
    const rawSpots = Array.isArray(src.spots) ? src.spots : [];
    const rawTicketGuide = Array.isArray(src.ticketGuide)
      ? src.ticketGuide
      : (src.routesData && Array.isArray(src.routesData.ticketGuide) ? src.routesData.ticketGuide : []);
    const rawSegments = Array.isArray(src.segmentsOver20km)
      ? src.segmentsOver20km
      : (src.routesData && Array.isArray(src.routesData.segmentsOver20km) ? src.routesData.segmentsOver20km : []);
    const rawCongestion = Array.isArray(src.congestionPoints)
      ? src.congestionPoints
      : (src.routesData && Array.isArray(src.routesData.congestionPoints) ? src.routesData.congestionPoints : []);
    const rawTips = Array.isArray(src.tips) ? src.tips : [];
    const rawExpenses = (src.expenses && typeof src.expenses === "object") ? src.expenses : {};

    // Normalize spots
    const spots = rawSpots.map((s, idx) => {
      const isHotel = Boolean(
        s.is_hotel ||
        s.color_tag === "hotel" ||
        s.category === "stay" ||
        (s.stay_tag && /酒店|民宿|美宿|宾馆|客栈|连住|住宿/.test(s.stay_tag))
      );
      const name = String(s.name || ("未命名地点 " + (idx + 1))).trim();
      const shortName = String(
        s.short_name || name.split(/[（(]/)[0].trim().slice(0, 14) || name
      ).trim();
      const day = String(s.day || "D1").trim();
      const colorTag = isHotel
        ? "hotel"
        : (s.color_tag || (s.category === "scenic" ? "core" : (s.category === "food" ? "yellow" : (s.category === "fuel" ? "fuel" : "core"))));
      const category = s.category || (isHotel ? "stay" : (colorTag === "fuel" ? "fuel" : "scenic"));
      let stayTag = s.stay_tag != null ? String(s.stay_tag).trim() : "";
      if (isHotel && !stayTag) {
        stayTag = "🏨 " + day + "住宿";
      }
      const coords = validCoords(s.coords) || validCoords([s.lng, s.lat]) || [116.4074, 39.9042];

      return {
        id: String(s.id || (day + "_" + (idx + 1))),
        seq: toNum(s.seq, idx + 1),
        day,
        day_label: String(s.day_label || day),
        branch: String(s.branch || "MAIN"),
        category,
        is_hotel: isHotel,
        color_tag: colorTag,
        stay_tag: stayTag,
        name,
        short_name: shortName,
        province: String(s.province || ""),
        city: String(s.city || ""),
        district: String(s.district || ""),
        coords,
        visit_duration: String(s.visit_duration || ""),
        intro: String(s.intro || ""),
        is_paid: Boolean(s.is_paid || (s.price_badge && !/^(免费|0元|出发|到达|路过|—|-)$/.test(String(s.price_badge).trim()))),
        price_badge: String(s.price_badge || (isHotel ? "" : "免费")),
        ticket_adult: String(s.ticket_adult || ""),
        ticket_child_student: String(s.ticket_child_student || ""),
        ticket_extra: String(s.ticket_extra || ""),
        need_booking: Boolean(s.need_booking || (s.booking_badge && !/^(免预约|无需预约|—|-)$/.test(String(s.booking_badge).trim()))),
        booking_badge: String(s.booking_badge || ""),
        booking_detail: String(s.booking_detail || ""),
        doc_note: String(s.doc_note || ""),
        is_place: s.is_place !== undefined ? Boolean(s.is_place) : true,
        priority: toNum(s.priority, isHotel ? 1 : 3)
      };
    });

    // Normalize days
    let days = rawDays.map((d, idx) => {
      const dayCode = String(d.day || ("D" + (idx + 1))).trim();
      const branch = String(d.branch || "MAIN").trim();
      const id = String(d.id || (dayCode + "_" + branch + (idx > 0 ? "_" + idx : "")));
      let spotIds = Array.isArray(d.spot_ids) ? d.spot_ids.map(String) : [];
      if (spotIds.length === 0) {
        spotIds = spots
          .filter(s => s.day === dayCode && (branch === "MAIN" || s.branch === "MAIN" || s.branch === branch))
          .map(s => s.id);
      }
      const rawPaths = Array.isArray(d.paths)
        ? d.paths
        : (Array.isArray(d.path) && d.path.length > 0 && Array.isArray(d.path[0]) && typeof d.path[0][0] === "number"
            ? [d.path]
            : []);
      const paths = rawPaths
        .map(poly => Array.isArray(poly) ? poly.map(validCoords).filter(Boolean) : [])
        .filter(poly => poly.length >= 2);

      const rawTitle = String(d.day_title || d.title || "").trim();
      const dateNote = extractDateNote(dayCode, rawTitle, d.date_note);
      const keepRawTitle = Boolean(
        rawTitle &&
        startsWithDayCode(rawTitle, dayCode) &&
        (d.date_note === undefined || extractDateNote(dayCode, rawTitle, undefined) === dateNote)
      );
      const dayTitle = keepRawTitle ? rawTitle : composeDayTitle(dayCode, dateNote);
      const { transport_mode, dash } = normalizeDayTransport(d);
      const defaultColor = transport_mode === "flight"
        ? "#7c3aed"
        : (transport_mode === "train"
            ? "#ea580c"
            : (transport_mode === "ferry" ? "#0891b2" : DAY_COLORS[idx % DAY_COLORS.length]));
      const leg_modes = normalizeDayLegModes(d.leg_modes, spotIds);
      const leg_renders = normalizeDayLegRenders(d.leg_renders);
      if (paths.length === 0 && leg_renders.length > 0) {
        const merged = [];
        leg_renders.forEach(lr => {
          for (let k = (merged.length === 0 ? 0 : 1); k < lr.path.length; k++) merged.push(lr.path[k]);
        });
        if (merged.length >= 2) paths.push(merged);
      }

      return {
        id,
        day: dayCode,
        date_note: dateNote,
        day_title: dayTitle,
        name: String(d.name || (dayCode + " 行程")),
        branch,
        color: String(d.color || defaultColor),
        dash,
        transport_mode,
        transport_no: String(d.transport_no || "").trim(),
        transport_detail: String(d.transport_detail || "").trim(),
        leg_modes,
        leg_renders,
        total_km: String(d.total_km || ""),
        normal_time: String(d.normal_time || ""),
        festival_time: String(d.festival_time || ""),
        highway_path: String(d.highway_path || ""),
        route_order_desc: String(d.route_order_desc || ""),
        congestion_summary: String(d.congestion_summary || ""),
        spot_ids: spotIds,
        paths,
        bbox: Array.isArray(d.bbox) && d.bbox.length === 4 ? d.bbox.map(Number) : null
      };
    });

    const hasExplicitDays = Array.isArray(src.days);
    if (!hasExplicitDays && days.length === 0 && spots.length > 0) {
      const grouped = new Map();
      spots.forEach(s => {
        if (!grouped.has(s.day)) grouped.set(s.day, []);
        grouped.get(s.day).push(s);
      });
      let dIdx = 0;
      grouped.forEach((daySpots, dayCode) => {
        const poly = daySpots.map(s => s.coords).filter(Boolean);
        const rawLbl = daySpots[0].day_label || dayCode;
        const dateNote = extractDateNote(dayCode, rawLbl, undefined);
        const dayTitle = startsWithDayCode(rawLbl, dayCode) ? rawLbl : composeDayTitle(dayCode, dateNote);
        days.push({
          id: dayCode + "_MAIN",
          day: dayCode,
          date_note: dateNote,
          day_title: dayTitle,
          name: daySpots.map(s => s.short_name).join(" → "),
          branch: "MAIN",
          color: DAY_COLORS[dIdx % DAY_COLORS.length],
          dash: null,
          transport_mode: "drive",
          transport_no: "",
          transport_detail: "",
          leg_modes: [],
          leg_renders: [],
          total_km: "",
          normal_time: "",
          festival_time: "",
          highway_path: "",
          route_order_desc: daySpots.map(s => s.short_name).join(" → "),
          congestion_summary: "",
          spot_ids: daySpots.map(s => s.id),
          paths: poly.length >= 2 ? [poly] : [],
          bbox: null
        });
        dIdx++;
      });
    }

    if (!hasExplicitDays && days.length === 0) {
      days = [{
        id: "D1_MAIN",
        day: "D1",
        date_note: "",
        day_title: "D1",
        name: "第1天行程",
        branch: "MAIN",
        color: DAY_COLORS[0],
        dash: null,
        transport_mode: "drive",
        transport_no: "",
        transport_detail: "",
        leg_modes: [],
        leg_renders: [],
        total_km: "",
        normal_time: "",
        festival_time: "",
        highway_path: "",
        route_order_desc: "",
        congestion_summary: "",
        spot_ids: [],
        paths: [],
        bbox: null
      }];
    }

    // Normalize ticketGuide
    const ticketGuide = rawTicketGuide.map((tg, idx) => {
      const price = String(tg.price || tg.adult || "免费");
      const adult = String(tg.adult || tg.price || "免费");
      const releaseRule = String(tg.release_rule || tg.advance_rule || "无需提前抢票，现场或线上随买随入");
      const advanceRule = String(tg.advance_rule || tg.release_rule || releaseRule);
      return {
        id: String(tg.id || ("TG_" + (idx + 1))),
        spot_id: String(tg.spot_id || ""),
        urgent: Boolean(tg.urgent),
        day: String(tg.day || ""),
        name: String(tg.name || "景点门票预约"),
        price,
        adult,
        child_student: String(tg.child_student || ""),
        release_rule: releaseRule,
        advance_rule: advanceRule,
        example: String(tg.example || ""),
        channel: String(tg.channel || ""),
        tips: String(tg.tips || "")
      };
    });

    // Normalize >20km segments
    const segmentsOver20km = rawSegments.map((seg, idx) => {
      const path = Array.isArray(seg.path) ? seg.path.map(validCoords).filter(Boolean) : [];
      const fromCoords = validCoords(seg.from_coords) || (path.length ? path[0] : null);
      const toCoords = validCoords(seg.to_coords) || (path.length ? path[path.length - 1] : null);
      let midCoords = validCoords(seg.mid_coords);
      if (!midCoords) {
        if (path.length > 0) {
          midCoords = path[Math.floor(path.length / 2)];
        } else if (fromCoords && toCoords) {
          midCoords = [
            Number(((fromCoords[0] + toCoords[0]) / 2).toFixed(4)),
            Number(((fromCoords[1] + toCoords[1]) / 2).toFixed(4))
          ];
        } else {
          midCoords = [116.4074, 39.9042];
        }
      }
      return {
        id: String(seg.id || ("SEG_" + (idx + 1))),
        day: String(seg.day || "D1"),
        branch: String(seg.branch || "MAIN"),
        from: String(seg.from || "起点"),
        to: String(seg.to || "终点"),
        from_coords: fromCoords || midCoords,
        to_coords: toCoords || midCoords,
        mid_coords: midCoords,
        distance_km: toNum(seg.distance_km, 25),
        road_name: String(seg.road_name || "高速/主干道"),
        normal_time: String(seg.normal_time || ""),
        festival_time: String(seg.festival_time || ""),
        congestion_risk: String(seg.congestion_risk || "低"),
        bottleneck_note: String(seg.bottleneck_note || ""),
        path
      };
    });

    // Normalize congestionPoints (support both level/reason/bypass_tip and risk_level/cause/bypass_advice)
    const congestionPoints = rawCongestion.map((cp, idx) => {
      const level = String(cp.level || cp.risk_level || "易缓行路段");
      const reason = String(cp.reason || cp.cause || "");
      const bypassTip = String(cp.bypass_tip || cp.bypass_advice || "");
      const coords = validCoords(cp.coords) || [116.4074, 39.9042];
      return {
        id: String(cp.id || ("C" + String(idx + 1).padStart(2, "0"))),
        day: String(cp.day || "D1"),
        branch: String(cp.branch || "MAIN"),
        name: String(cp.name || "拥堵预警点"),
        road: String(cp.road || ""),
        coords,
        level,
        risk_level: level,
        peak_hours: String(cp.peak_hours || "节假日出行高峰"),
        predicted_delay: String(cp.predicted_delay || ""),
        reason,
        cause: reason,
        bypass_tip: bypassTip,
        bypass_advice: bypassTip
      };
    });

    // Normalize tips
    const tips = rawTips.map((t, idx) => ({
      id: String(t.id || ("TIP_" + (idx + 1))),
      num: String(t.num || String(idx + 1).padStart(2, "0")),
      title: String(t.title || ("出行贴士 " + (idx + 1))),
      content: String(t.content || t.body || t.text || "")
    }));

    // Normalize expenses (including multi-currency FX conversion to CNY)
    const baseCurrency = String(rawExpenses.baseCurrency || "CNY").trim().toUpperCase() || "CNY";
    const fxRates = {};
    if (rawExpenses.fxRates && typeof rawExpenses.fxRates === "object") {
      Object.entries(rawExpenses.fxRates).forEach(([k, v]) => {
        const code = String(k || "").trim().toUpperCase();
        if (code && code !== "CNY") {
          const defRate = (FX_DEFAULTS[code] && FX_DEFAULTS[code].rate) || 1;
          const r = toNum(v, defRate);
          if (r > 0) fxRates[code] = r;
        }
      });
    }

    const normalizeFxItem = item => {
      const currency = String((item && item.currency) || "CNY").trim().toUpperCase() || "CNY";
      let amount = toNum(item && item.amount, 0);
      const origAmount = (item && item.origAmount != null) ? toNum(item.origAmount, amount) : amount;
      if (currency !== "CNY") {
        const defRate = (FX_DEFAULTS[currency] && FX_DEFAULTS[currency].rate) || 1;
        const rate = toNum(fxRates[currency], defRate);
        fxRates[currency] = rate;
        if (origAmount > 0 && (!amount || Math.abs(amount - origAmount * rate) > 0.05)) {
          amount = Number((origAmount * rate).toFixed(2));
        }
      }
      return { currency, origAmount, amount };
    };

    const categories = Array.isArray(rawExpenses.categories)
      ? rawExpenses.categories.map((c, idx) => {
          const fx = normalizeFxItem(c);
          return {
            name: String(c.name || c.label || ("分类" + (idx + 1))),
            amount: fx.amount,
            origAmount: fx.origAmount,
            currency: fx.currency,
            percent: c.percent != null ? toNum(c.percent, 0) : null,
            color: String(c.color || EXPENSE_COLORS[idx % EXPENSE_COLORS.length])
          };
        })
      : [];
    const dailyExpenses = Array.isArray(rawExpenses.daily)
      ? rawExpenses.daily.map(r => {
          const fx = normalizeFxItem(r);
          return {
            day: String(r.day || ""),
            date: String(r.date || ""),
            route: String(r.route || r.desc || ""),
            amount: fx.amount,
            origAmount: fx.origAmount,
            currency: fx.currency
          };
        })
      : [];
    const computedCatTotal = categories.reduce((acc, c) => acc + c.amount, 0);
    const computedDailyTotal = dailyExpenses.reduce((acc, d) => acc + d.amount, 0);
    let rawTotalNum = typeof rawExpenses.total === "string"
      ? toNum(rawExpenses.total.replace(/[,¥￥\s元]/g, ""), 0)
      : toNum(rawExpenses.total, 0);
    if (!rawTotalNum && (computedCatTotal > 0 || computedDailyTotal > 0)) {
      rawTotalNum = Number((computedCatTotal || computedDailyTotal).toFixed(2));
    }
    if (rawTotalNum > 0 && categories.length > 0) {
      categories.forEach(c => {
        if (c.percent == null || !Number.isFinite(c.percent)) {
          c.percent = Number(((c.amount / rawTotalNum) * 100).toFixed(1));
        }
      });
    }
    const hasExpenses = Boolean(rawExpenses.enabled || rawTotalNum > 0 || categories.length > 0 || dailyExpenses.length > 0);
    const expenses = {
      enabled: hasExpenses,
      panelTitle: String(rawExpenses.panelTitle || "费用总览"),
      label: String(rawExpenses.label || "TOTAL · 费用合计"),
      total: rawTotalNum,
      currencyUnit: String(rawExpenses.currencyUnit || "元"),
      baseCurrency,
      fxRates,
      note: String(rawExpenses.note || ""),
      categories,
      daily: dailyExpenses,
      footnote: String(rawExpenses.footnote || "")
    };

    const usesBranches = Boolean(
      rawMeta.enableBranches ||
      days.some(d => d.branch === "ROUTE_A" || d.branch === "ROUTE_B") ||
      spots.some(s => s.branch === "ROUTE_A" || s.branch === "ROUTE_B") ||
      segmentsOver20km.some(s => s.branch === "ROUTE_A" || s.branch === "ROUTE_B") ||
      congestionPoints.some(c => c.branch === "ROUTE_A" || c.branch === "ROUTE_B")
    );

    const title = rawMeta.title === "" ? "" : String(rawMeta.title || src.title || "自驾旅行攻略地图").trim();
    const brandTitle = rawMeta.brandTitle === "" ? "" : String(rawMeta.brandTitle || rawMeta.brand_title || title || "🗺️ 自驾旅行攻略地图").trim();
    const pg = rawMeta.passwordGate || {};

    const meta = {
      id: String(rawMeta.id || ("tm_" + Date.now().toString(36))),
      title,
      brandTitle,
      subtitle: String(rawMeta.subtitle || ""),
      seasonTag: String(rawMeta.seasonTag || ""),
      startDate: String(rawMeta.startDate || ""),
      endDate: String(rawMeta.endDate || ""),
      travelers: String(rawMeta.travelers || ""),
      defaultFilter: String(rawMeta.defaultFilter || "CORE"),
      enableBranches: usesBranches,
      defaultBranch: String(rawMeta.defaultBranch || (usesBranches ? "BOTH" : "ROUTE_A")),
      branchLabels: {
        a: (rawMeta.branchLabels && rawMeta.branchLabels.a) || "🔵 A线",
        b: (rawMeta.branchLabels && rawMeta.branchLabels.b) || "🩷 B线",
        both: (rawMeta.branchLabels && rawMeta.branchLabels.both) || "双线对比"
      },
      sidebarTabs: normalizeSidebarTabs(
        rawMeta.sidebarTabs,
        hasExpenses,
        tips.length > 0,
        ticketGuide.length > 0,
        congestionPoints.length > 0
      ),
      ticketAlarmBanner: rawMeta.ticketAlarmBanner && typeof rawMeta.ticketAlarmBanner === "object"
        ? {
            enabled: Boolean(rawMeta.ticketAlarmBanner.enabled),
            title: String(rawMeta.ticketAlarmBanner.title || "⏰ 核心抢票日历闹钟"),
            items: Array.isArray(rawMeta.ticketAlarmBanner.items)
              ? rawMeta.ticketAlarmBanner.items.map(String)
              : []
          }
        : { enabled: false, title: "⏰ 核心抢票日历闹钟", items: [] },
      passwordGate: {
        enabled: Boolean(pg.enabled),
        password: String(pg.password || ""),
        title: String(pg.title || brandTitle),
        ttlHours: toNum(pg.ttlHours, 8)
      },
      coverImage: String(rawMeta.coverImage || ""),
      attribution: String(rawMeta.attribution || ""),
      guideLink: rawMeta.guideLink && typeof rawMeta.guideLink === "object"
        ? {
            enabled: Boolean(rawMeta.guideLink.enabled),
            href: String(rawMeta.guideLink.href || "map.html"),
            label: String(rawMeta.guideLink.label || "图文版")
          }
        : { enabled: false, href: "", label: "图文版" },
      cityPastel: (rawMeta.cityPastel && typeof rawMeta.cityPastel === "object") ? rawMeta.cityPastel : {},
      regionBounds: (rawMeta.regionBounds && typeof rawMeta.regionBounds === "object") ? rawMeta.regionBounds : {},
      microSpotIds: Array.isArray(rawMeta.microSpotIds) ? rawMeta.microSpotIds.map(String) : []
    };

    const result = {
      meta,
      days,
      spots,
      ticketGuide,
      segmentsOver20km,
      congestionPoints,
      tips,
      expenses
    };

    if (src.geoSlice && typeof src.geoSlice === "object") {
      result.geoSlice = src.geoSlice;
    }
    if (src.extraLayers && typeof src.extraLayers === "object") {
      result.extraLayers = src.extraLayers;
    }
    return result;
  }

  /**
   * 1. importFromJson(jsonText)
   */
  function importFromJson(jsonText) {
    if (jsonText && typeof jsonText === "object") {
      return normalizeProject(jsonText);
    }
    if (typeof jsonText !== "string" || !jsonText.trim()) {
      throw new Error("JSON 内容为空，请粘贴或选择有效的项目 JSON 文件。");
    }
    let cleaned = jsonText.replace(/^\uFEFF/, "").trim();
    const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenceMatch) {
      cleaned = fenceMatch[1].trim();
    }
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (err) {
      throw new Error("JSON 解析失败，请检查括号或引号格式：" + err.message);
    }
    if (Array.isArray(parsed)) {
      return normalizeProject({ spots: parsed });
    }
    return normalizeProject(parsed);
  }

  /**
   * Balanced bracket/brace extractor for `const VAR_NAME = ...;` inside existing HTML files
   */
  function extractJsConstLiteral(htmlText, varName) {
    const re = new RegExp("(?:const|let|var)\\s+" + varName + "\\s*=\\s*", "m");
    const m = re.exec(htmlText);
    if (!m) return null;

    let i = m.index + m[0].length;
    const len = htmlText.length;
    while (i < len && /\s/.test(htmlText[i])) i++;

    // Handle `new Set([...])`
    let isNewSet = false;
    if (htmlText.slice(i, i + 7) === "new Set") {
      const parenIdx = htmlText.indexOf("(", i);
      if (parenIdx === -1) return null;
      i = parenIdx + 1;
      while (i < len && /\s/.test(htmlText[i])) i++;
      if (htmlText[i] === ")") return [];
      isNewSet = true;
    }

    const startChar = htmlText[i];
    if (startChar !== "{" && startChar !== "[") {
      return null;
    }

    const startIdx = i;
    let depth = 0;
    let inStr = false;
    let quoteChar = "";
    let escaped = false;

    for (; i < len; i++) {
      const ch = htmlText[i];
      if (inStr) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === quoteChar) {
          inStr = false;
          quoteChar = "";
        }
        continue;
      }

      if (ch === '"' || ch === "'" || ch === "`") {
        inStr = true;
        quoteChar = ch;
        continue;
      }

      // Skip // line comments or /* block comments */ outside strings
      if (ch === "/" && htmlText[i + 1] === "/") {
        const nl = htmlText.indexOf("\n", i + 2);
        if (nl === -1) break;
        i = nl;
        continue;
      }
      if (ch === "/" && htmlText[i + 1] === "*") {
        const endC = htmlText.indexOf("*/", i + 2);
        if (endC === -1) break;
        i = endC + 1;
        continue;
      }

      if (ch === "{" || ch === "[") {
        depth++;
      } else if (ch === "}" || ch === "]") {
        depth--;
        if (depth === 0) {
          const literal = htmlText.slice(startIdx, i + 1);
          try {
            return JSON.parse(literal);
          } catch (_) {
            try {
              const fn = new Function("return (" + literal + ");");
              const val = fn();
              return isNewSet && val instanceof Set ? Array.from(val) : val;
            } catch (e2) {
              return null;
            }
          }
        }
      }
    }
    return null;
  }

  function extractInnerBlockById(htmlText, id) {
    const startRe = new RegExp('<div[^>]*\\bid=["\']' + id + '["\'][^>]*>', "i");
    const m = startRe.exec(htmlText);
    if (!m) return "";
    let idx = m.index + m[0].length;
    const contentStart = idx;
    let depth = 1;
    const tagRe = /<\/?div\b[^>]*>/gi;
    tagRe.lastIndex = idx;
    let tm;
    while ((tm = tagRe.exec(htmlText)) !== null) {
      const token = tm[0];
      if (token.startsWith("</")) {
        depth--;
        if (depth === 0) {
          return htmlText.slice(contentStart, tm.index);
        }
      } else if (!token.endsWith("/>")) {
        depth++;
      }
    }
    return "";
  }

  function parseExpensesFromHtmlPanel(panelHtml) {
    if (!panelHtml || !panelHtml.includes("expense-summary")) {
      return null;
    }
    const titleMatch = panelHtml.match(/class=["']panel-title["'][^>]*>([\s\S]*?)<\/div>/i);
    const labelMatch = panelHtml.match(/class=["']expense-label["'][^>]*>([\s\S]*?)<\/div>/i);
    const totalMatch = panelHtml.match(/class=["']expense-total["'][^>]*>([\s\S]*?)<\/div>/i);
    const noteMatch = panelHtml.match(/class=["']expense-note["'][^>]*>([\s\S]*?)<\/div>/i);
    const footMatch = panelHtml.match(/class=["']expense-foot["'][^>]*>([\s\S]*?)<\/div>/i);

    let totalVal = 0;
    let currencyUnit = "元";
    if (totalMatch) {
      const smallMatch = totalMatch[1].match(/<small[^>]*>([\s\S]*?)<\/small>/i);
      if (smallMatch) currencyUnit = stripHtmlTags(smallMatch[1]) || "元";
      const numRaw = stripHtmlTags(totalMatch[1].replace(/<small[\s\S]*?<\/small>/gi, ""));
      totalVal = toNum(numRaw.replace(/[,¥￥\s元]/g, ""), 0);
    }

    let fxRates = {};
    const fxAttrM = panelHtml.match(/class=["'][^"']*expense-summary[^"']*["'][^>]*\bdata-fx-rates=["']([^"']*)["']/i)
      || panelHtml.match(/\bdata-fx-rates=["']([^"']*)["'][^>]*class=["'][^"']*expense-summary[^"']*["']/i);
    if (fxAttrM && fxAttrM[1]) {
      try {
        const parsedFx = JSON.parse(decodeHtmlEntities(fxAttrM[1]));
        if (parsedFx && typeof parsedFx === "object") fxRates = parsedFx;
      } catch (_) {
        fxRates = {};
      }
    }

    const categories = [];
    const barRe = /<div\s+class=["']ex-bar["']([^>]*)>([\s\S]*?)<\/div>\s*<\/div>/gi;
    let bm;
    while ((bm = barRe.exec(panelHtml)) !== null) {
      const attrs = bm[1] || "";
      const block = bm[2];
      const nameM = block.match(/<span[^>]*>([\s\S]*?)<\/span>/i);
      const amtM = block.match(/<b[^>]*>([\s\S]*?)<\/b>/i);
      const pctM = block.match(/<em[^>]*>([\s\S]*?)<\/em>/i);
      const colorM = block.match(/background\s*:\s*([^;"'\s]+)/i);
      const curM = attrs.match(/\bdata-currency=["']([^"']+)["']/i);
      const origM = attrs.match(/\bdata-orig=["']([^"']+)["']/i);
      const cnyM = attrs.match(/\bdata-cny=["']([^"']+)["']/i);
      if (nameM && amtM) {
        const parsedCny = cnyM ? toNum(cnyM[1], 0) : toNum(stripHtmlTags(amtM[1]).replace(/[,¥￥\s元]/g, ""), 0);
        const currency = curM ? String(curM[1]).trim().toUpperCase() : "CNY";
        const origAmount = origM ? toNum(origM[1], parsedCny) : parsedCny;
        categories.push({
          name: stripHtmlTags(nameM[1]),
          amount: parsedCny,
          origAmount,
          currency,
          percent: pctM ? toNum(stripHtmlTags(pctM[1]).replace(/%/g, ""), null) : null,
          color: colorM ? colorM[1] : EXPENSE_COLORS[categories.length % EXPENSE_COLORS.length]
        });
      }
    }

    const daily = [];
    const rowRe = /<div\s+class=["']expense-row["']([^>]*)>([\s\S]*?)<\/div>/gi;
    let rm;
    while ((rm = rowRe.exec(panelHtml)) !== null) {
      const attrs = rm[1] || "";
      const row = rm[2];
      const dM = row.match(/class=["']ex-day["'][^>]*>([\s\S]*?)<\/span>/i);
      const dtM = row.match(/class=["']ex-date["'][^>]*>([\s\S]*?)<\/span>/i);
      const rtM = row.match(/class=["']ex-route["'][^>]*>([\s\S]*?)<\/span>/i);
      const bM = row.match(/<b[^>]*>([\s\S]*?)<\/b>/i);
      const curM = attrs.match(/\bdata-currency=["']([^"']+)["']/i);
      const origM = attrs.match(/\bdata-orig=["']([^"']+)["']/i);
      const cnyM = attrs.match(/\bdata-cny=["']([^"']+)["']/i);
      let amount = 0;
      if (cnyM) {
        amount = toNum(cnyM[1], 0);
      } else if (bM) {
        const approxM = stripHtmlTags(bM[1]).match(/≈\s*¥\s*([\d,.]+)/);
        amount = approxM ? toNum(approxM[1].replace(/,/g, ""), 0) : toNum(stripHtmlTags(bM[1]).replace(/[,¥￥\s元]/g, ""), 0);
      }
      const currency = curM ? String(curM[1]).trim().toUpperCase() : "CNY";
      const origAmount = origM ? toNum(origM[1], amount) : amount;
      daily.push({
        day: dM ? stripHtmlTags(dM[1]) : "",
        date: dtM ? stripHtmlTags(dtM[1]) : "",
        route: rtM ? stripHtmlTags(rtM[1]) : "",
        amount,
        origAmount,
        currency
      });
    }

    return {
      enabled: true,
      panelTitle: titleMatch ? stripHtmlTags(titleMatch[1]) : "费用总览",
      label: labelMatch ? stripHtmlTags(labelMatch[1]) : "TOTAL",
      total: totalVal,
      currencyUnit,
      baseCurrency: "CNY",
      fxRates,
      note: noteMatch ? stripHtmlTags(noteMatch[1]) : "",
      categories,
      daily,
      footnote: footMatch ? stripHtmlTags(footMatch[1]) : ""
    };
  }

  function parseTipsFromHtmlPanel(panelHtml) {
    const tips = [];
    if (!panelHtml || !panelHtml.includes("tip-card")) return tips;
    const cardRe = /<div\s+class=["']tip-card["'][^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>\s*<div[^>]*>\s*<b[^>]*>([\s\S]*?)<\/b>\s*<p[^>]*>([\s\S]*?)<\/p>\s*<\/div>\s*<\/div>/gi;
    let cm;
    while ((cm = cardRe.exec(panelHtml)) !== null) {
      tips.push({
        id: "TIP_" + (tips.length + 1),
        num: stripHtmlTags(cm[1]) || String(tips.length + 1).padStart(2, "0"),
        title: stripHtmlTags(cm[2]),
        content: stripHtmlTags(cm[3])
      });
    }
    return tips;
  }

  function parseTicketAlarmBannerFromScript(htmlText) {
    const m = htmlText.match(/let\s+html2\s*=\s*`([\s\S]*?)`\s*;/);
    if (!m) return null;
    const raw = m[1];
    const lines = raw
      .split(/<br\s*\/?>/i)
      .map(s => stripHtmlTags(s).replace(/^[•·\-\s]+/, "").trim())
      .filter(Boolean);
    if (lines.length < 2) return null;
    return {
      enabled: true,
      title: lines[0],
      items: lines.slice(1)
    };
  }

  /**
   * 2. importFromHtml(htmlText)
   * Restores losslessly from #tm-project-source if present, otherwise extracts SPOTS, ROUTES_DATA,
   * CITY_PASTEL, REGION_BOUNDS, sidebar tabs, expenses, tips, password gate, etc. from any repo HTML!
   */
  function importFromHtml(htmlText) {
    if (typeof htmlText !== "string" || !htmlText.trim()) {
      throw new Error("HTML 内容为空，请选择有效的旅行地图 HTML 文件。");
    }

    // 1) Check embedded lossless JSON source block first
    const embedMatch = htmlText.match(
      /<script[^>]*\bid=["']tm-project-source["'][^>]*>([\s\S]*?)<\/script>/i
    );
    if (embedMatch && embedMatch[1].trim()) {
      const jsonStr = embedMatch[1].trim();
      try {
        return normalizeProject(JSON.parse(jsonStr));
      } catch (e) {
        // Fallback to HTML extraction if embedded script was manually corrupted
      }
    }

    // 2) Parse existing standalone map HTML (e.g. 安徽2027, 港澳马来, 东北双城, 青甘陕自驾2021, etc.)
    const spots = extractJsConstLiteral(htmlText, "SPOTS");
    const routesData = extractJsConstLiteral(htmlText, "ROUTES_DATA");
    if (!spots && !routesData) {
      throw new Error("未在 HTML 中识别到旅行地图数据（缺少 tm-project-source 或 SPOTS / ROUTES_DATA）。");
    }

    const cityPastel = extractJsConstLiteral(htmlText, "CITY_PASTEL") || {};
    const regionBounds = extractJsConstLiteral(htmlText, "REGION_BOUNDS") || {};
    const geoData = extractJsConstLiteral(htmlText, "GEO_DATA") || null;
    const waterLines = extractJsConstLiteral(htmlText, "WATER_LINES") || [];
    const waterPolygons = extractJsConstLiteral(htmlText, "WATER_POLYGONS") || [];
    const microSpotIds = extractJsConstLiteral(htmlText, "S218_MICRO_IDS") || [];

    const titleMatch = htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const brandMatch = htmlText.match(/class=["']brand-title["'][^>]*>([\s\S]*?)<\/span>/i);
    const activePillMatch = htmlText.match(/class=["'][^"']*day-pill[^"']*active[^"']*["'][^>]*data-day=["']([^"']+)["']/i)
      || htmlText.match(/data-day=["']([^"']+)["'][^>]*class=["'][^"']*day-pill[^"']*active[^"']*["']/i);

    const tabMatches = [...htmlText.matchAll(/id=["']tabBtn([1-4])["'][^>]*>([\s\S]*?)<\/button>/gi)];
    const sidebarTabs = tabMatches
      .sort((a, b) => Number(a[1]) - Number(b[1]))
      .map((m, idx) => {
        const label = decodeHtmlEntities(stripHtmlTags(m[2]));
        const type = inferTabTypeFromLabel(label, idx);
        return { id: "tab_" + (idx + 1), type, label };
      });

    // Check panels 2 & 3 for expenses / tips
    const panel2Html = extractInnerBlockById(htmlText, "sidebarPanel2");
    const panel3Html = extractInnerBlockById(htmlText, "sidebarPanel3");
    const panel4Html = extractInnerBlockById(htmlText, "sidebarPanel4");
    const parsedExpenses = parseExpensesFromHtmlPanel(panel2Html) || parseExpensesFromHtmlPanel(panel3Html);
    const parsedTips = [
      ...parseTipsFromHtmlPanel(panel2Html),
      ...parseTipsFromHtmlPanel(panel3Html),
      ...parseTipsFromHtmlPanel(panel4Html)
    ];
    const ticketAlarmBanner = parseTicketAlarmBannerFromScript(htmlText);

    // Optional password gate detection
    let passwordGate = { enabled: false, password: "", title: "", ttlHours: 8 };
    if (/id=["']gate["']/i.test(htmlText)) {
      const pwdMatch = htmlText.match(/pwd\s*===\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/);
      const gateTitleM = htmlText.match(/id=["']gate["'][\s\S]*?<h2[^>]*>([\s\S]*?)<\/h2>/i);
      if (pwdMatch) {
        let decodedPwd = pwdMatch[1];
        try {
          decodedPwd = decodedPwd.startsWith('"') ? JSON.parse(decodedPwd) : decodedPwd.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, "\\");
        } catch (_) {
          decodedPwd = decodedPwd.slice(1, -1);
        }
        passwordGate = {
          enabled: true,
          password: String(decodedPwd),
          title: gateTitleM ? stripHtmlTags(gateTitleM[1]) : "",
          ttlHours: 8
        };
      }
    }

    const attrMatch = htmlText.match(/class=["']map-attribution["'][^>]*>([\s\S]*?)<\/div>/i);
    const guideMatch = htmlText.match(/<a[^>]*class=["']guide-link["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);

    const rd = routesData || {};
    const projectRaw = {
      meta: {
        id: "imported_" + Date.now().toString(36),
        title: titleMatch ? stripHtmlTags(titleMatch[1]) : "导入的自驾攻略地图",
        brandTitle: brandMatch ? stripHtmlTags(brandMatch[1]) : (titleMatch ? stripHtmlTags(titleMatch[1]) : "自驾攻略地图"),
        defaultFilter: activePillMatch ? activePillMatch[1] : "CORE",
        sidebarTabs: sidebarTabs.length ? sidebarTabs : undefined,
        ticketAlarmBanner: ticketAlarmBanner || undefined,
        passwordGate,
        attribution: attrMatch ? stripHtmlTags(attrMatch[1]) : "",
        guideLink: guideMatch ? { enabled: true, href: guideMatch[1], label: stripHtmlTags(guideMatch[2]) } : { enabled: false, href: "", label: "图文版" },
        cityPastel,
        regionBounds,
        microSpotIds: Array.isArray(microSpotIds) ? microSpotIds : []
      },
      days: Array.isArray(rd.dailyRoutes) ? rd.dailyRoutes : [],
      spots: Array.isArray(spots) ? spots : [],
      ticketGuide: Array.isArray(rd.ticketGuide) ? rd.ticketGuide : [],
      segmentsOver20km: Array.isArray(rd.segmentsOver20km) ? rd.segmentsOver20km : [],
      congestionPoints: Array.isArray(rd.congestionPoints) ? rd.congestionPoints : [],
      tips: parsedTips,
      expenses: parsedExpenses || { enabled: false }
    };

    // Preserve sliced map layers from original HTML as fallback sliceData if re-exported offline
    if (geoData) {
      projectRaw.geoSlice = {
        citiesGeo: geoData.citiesGeo || { type: "FeatureCollection", features: [] },
        countiesGeo: geoData.countiesGeo || { type: "FeatureCollection", features: [] },
        provincesGeo: geoData.provincesGeo || null,
        cityPastel,
        waterLines,
        waterPolygons,
        roadNetwork: Array.isArray(rd.roadNetwork) ? rd.roadNetwork : [],
        railways: Array.isArray(rd.railways) ? rd.railways : [],
        scenicParks: Array.isArray(rd.scenicParks) ? rd.scenicParks : [],
        regionBounds
      };
    }

    if (rd.geoLabels || rd.routeLabels || rd.spurs) {
      projectRaw.extraLayers = {
        geoLabels: rd.geoLabels || [],
        routeLabels: rd.routeLabels || [],
        spurs: rd.spurs || []
      };
    }

    return normalizeProject(projectRaw);
  }

  /**
   * Smart Text Parser Helpers
   */
  function parseChineseDayNum(cn) {
    if (/^\d+$/.test(cn)) return parseInt(cn, 10);
    if (cn.length === 1 && CN_NUM_MAP[cn] !== undefined) return CN_NUM_MAP[cn];
    if (cn === "十") return 10;
    if (cn.startsWith("十") && cn.length === 2) return 10 + (CN_NUM_MAP[cn[1]] || 0);
    if (cn.endsWith("十") && cn.length === 2) return (CN_NUM_MAP[cn[0]] || 1) * 10;
    if (cn.length === 3 && cn[1] === "十") {
      return (CN_NUM_MAP[cn[0]] || 1) * 10 + (CN_NUM_MAP[cn[2]] || 0);
    }
    return null;
  }

  function matchDayHeader(line) {
    const s = line.replace(/^[#*\->\s•·]+/, "").trim();
    // Match D0, D1, Day 1, DAY 02, 第1天, 第一天
    const m1 = s.match(/^(?:D|Day|DAY)\s*(\d{1,2})(?:\b|[\s:：(\uff08\-—·.,，]|$)(.*)$/i);
    if (m1) {
      const num = parseInt(m1[1], 10);
      return extractDateFromRest("D" + num, m1[2].trim());
    }
    const m2 = s.match(/^第\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})\s*[天日](?:[\s:：(\uff08\-—·.,，]|$)(.*)$/);
    if (m2) {
      const n = parseChineseDayNum(m2[1]);
      if (n !== null) {
        return extractDateFromRest("D" + n, m2[2].trim());
      }
    }
    return null;
  }

  function extractDateFromRest(dayCode, rest) {
    let dateStr = "";
    let remain = rest;
    // Leading parenthesized date e.g. "(5.1)" or "（2.4 腊月廿八）"
    const parenM = remain.match(/^[(\uff08]([^)\uff09]{1,22})[)\uff09]\s*[:：\-—]?\s*(.*)$/);
    if (parenM && /\d|月|初|除夕|腊月/.test(parenM[1])) {
      dateStr = parenM[1].trim();
      remain = parenM[2].trim();
    } else {
      const inlineDateM = remain.match(/^[:：·\s]*(?:(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}日?|\d{1,2}\.\d{1,2})(?:\s*[(\uff08][^)\uff09]{1,10}[)\uff09])?)\s*[:：\-—]?\s*(.*)$/);
      if (inlineDateM) {
        dateStr = inlineDateM[1].trim();
        remain = inlineDateM[2].trim();
      } else {
        remain = remain.replace(/^[:：\-—\s]+/, "").trim();
      }
    }
    return {
      dayCode,
      dateStr,
      dayTitle: dateStr ? `${dayCode} (${dateStr})` : dayCode,
      rest: remain
    };
  }

  const HOTEL_KEYWORDS_RE = /(?:酒店|民宿|客栈|宾馆|大饭店|度假村|美宿|青旅|露营地|营地|山庄|公馆|服务公寓|驿站|招待所|温泉度假|亚朵|全季|汉庭|如家|维也纳|希尔顿|万豪|凯悦|洲际|喜来登|皇冠假日|智选假日|星程|桔子|锦江之星|馨乐庭|开元名都|开元芳草地|温德姆|香格里拉|悦榕庄|Resort|Hotel|Inn|Hostel)/i;
  const HOTEL_PREFIX_RE = /^(?:🏨\s*)?(?:晚上住|夜宿|入住|下榻|连住|宿|住)\s*[:：]?\s*/;

  function queryOfflineGeo(name, geoEngine, contextCity) {
    const clean = String(name || "")
      .replace(/(?:🏨|📍|🚗|✈️|🚄|⛴️|🍜|🎫)/g, "")
      .trim();
    if (!clean) return null;

    const candidates = [clean];
    const noParen = clean.replace(/[（(][^）)]*[）)]/g, "").trim();
    if (noParen && !candidates.includes(noParen)) candidates.push(noParen);

    // Strip common hotel suffixes to try matching the landmark/area if exact hotel isn't in offline POI DB
    const strippedHotel = noParen
      .replace(/(?:国际大酒店|度假酒店|主题酒店|精品民宿|大酒店|大饭店|度假村|酒店|民宿|客栈|宾馆|美宿|山庄|营地|Hotel|Resort).*$/i, "")
      .trim();
    if (strippedHotel && strippedHotel.length >= 2 && !candidates.includes(strippedHotel)) {
      candidates.push(strippedHotel);
    }

    const engine = geoEngine || (root && root.GeoRoutingEngine ? root.GeoRoutingEngine : null);
    if (engine && typeof engine.searchOffline === "function") {
      for (let i = 0; i < candidates.length; i++) {
        const q = candidates[i];
        try {
          const res = engine.searchOffline(q, contextCity ? { city: contextCity } : undefined);
          const hit = Array.isArray(res) ? res[0] : res;
          if (hit) {
            const c = validCoords(hit.coords) || validCoords([hit.lng, hit.lat]) || validCoords(hit.center);
            if (c) {
              return {
                coords: c,
                province: hit.province || "",
                city: hit.city || "",
                district: hit.district || hit.county || "",
                intro: hit.intro || hit.desc || hit.summary || "",
                exact: i <= 1
              };
            }
          }
        } catch (_) {
          // Continue to next candidate
        }
      }
    }

    // Fallback to built-in gazetteer
    for (let i = 0; i < candidates.length; i++) {
      const q = candidates[i];
      for (const entry of FALLBACK_GAZETTEER) {
        if (entry.keys.some(k => k === q || (q.length >= 2 && (q.includes(k) || k.includes(q))))) {
          return {
            coords: entry.coords.slice(),
            province: entry.province,
            city: entry.city,
            district: entry.district,
            intro: entry.intro,
            exact: entry.keys.includes(q)
          };
        }
      }
    }

    return null;
  }

  function splitRouteTokens(text) {
    if (!text) return [];
    // Split on arrows first (`->`, `-->`, `→`, `➔`, `➜`, `=>`, `—>`, `--`)
    const arrowNormalized = text
      .replace(/\s*(?:-->|->|=>|—>|→|➔|➜|⟶|——|--)\s*/g, " -> ")
      // Split clauses like `，住xxx` or `, 入住xxx` into a separate stop
      .replace(/[，,；;]\s*(?=(?:🏨\s*)?(?:晚上住|夜宿|入住|下榻|连住|宿|住)\S)/g, " -> ");

    const rawParts = arrowNormalized.split(" -> ");
    const out = [];
    rawParts.forEach(part => {
      const trimmed = part.trim();
      if (!trimmed) return;
      // If a single segment contains multiple `、` separated spots (outside parentheses), split gently
      if (!trimmed.includes("(") && !trimmed.includes("（") && trimmed.includes("、") && trimmed.length <= 36) {
        trimmed.split("、").map(s => s.trim()).filter(Boolean).forEach(s => out.push(s));
      } else {
        out.push(trimmed);
      }
    });
    return out;
  }

  function parseSingleStopToken(rawToken, dayCode, dayTitle) {
    let token = String(rawToken || "")
      .replace(/^(?:上午|中午|下午|傍晚|晚上|夜里|清晨|早起|随后|接着|前往|抵达|到达|游览|打卡|顺路去)\s*[:：]?\s*/, "")
      .trim();
    if (!token) return null;

    // Extract trailing/inline notes in parentheses
    const notes = [];
    token = token.replace(/[（(]([^）)]+)[）)]/g, (full, inner) => {
      // Keep store/branch names like `(商丘站店)` or `(淮河路步行街店)` attached if it ends with 店/馆/门/区/站
      if (/(?:店|分店|校区|景区|新馆|旧馆|老馆|南门|北门|东门|西门)$/.test(inner.trim()) && !/[¥￥元门票预约可选备选]/.test(inner)) {
        return full;
      }
      notes.push(inner.trim());
      return "";
    }).trim();

    // Extract price expressions (`¥420`, `420元`, `门票140`)
    let priceAmount = null;
    let priceBadge = "";
    const fullContext = token + " " + notes.join("；");

    const yenM = fullContext.match(/[¥￥]\s*(\d+(?:\.\d+)?)/);
    const yuanM = fullContext.match(/(?:门票|票价|人均|房价|住宿|费用)?\s*(\d+(?:\.\d+)?)\s*元/);
    const ticketNumM = fullContext.match(/门票\s*[:：]?\s*(\d+(?:\.\d+)?)/);

    if (yenM) {
      priceAmount = Number(yenM[1]);
      priceBadge = "¥" + yenM[1];
    } else if (yuanM) {
      priceAmount = Number(yuanM[1]);
      priceBadge = "¥" + yuanM[1];
    } else if (ticketNumM) {
      priceAmount = Number(ticketNumM[1]);
      priceBadge = "¥" + ticketNumM[1];
    } else if (/免费|免票|0元/.test(fullContext)) {
      priceAmount = 0;
      priceBadge = "免费";
    }

    // Remove trailing price text from place name
    token = token
      .replace(/[¥￥]\s*\d+(?:\.\d+)?(?:\s*\/\s*[间晚人套])?/g, "")
      .replace(/\b\d+(?:\.\d+)?\s*元(?:\s*\/\s*[间晚人套])?/g, "")
      .replace(/[，,。；;！!]+$/g, "")
      .trim();

    if (!token) return null;

    // Detect return/noise tokens
    if (/^(?:返程|回程|回家|返回温馨的家|结束行程|解散)$/.test(token)) {
      return { isReturnMarker: true, raw: rawToken };
    }

    const hadHotelPrefix = HOTEL_PREFIX_RE.test(token);
    if (hadHotelPrefix) {
      token = token.replace(HOTEL_PREFIX_RE, "").trim();
    }
    const isHotel = Boolean(hadHotelPrefix || HOTEL_KEYWORDS_RE.test(token));
    if (hadHotelPrefix && token.length <= 3 && !HOTEL_KEYWORDS_RE.test(token)) {
      token = token + "酒店（待定）";
    }

    const isOptional = /可选|备选|机动|视体力|二选一/.test(fullContext);
    const needBooking = /提前\s*\d*\s*[天日]?预约|提前预约|必抢|抢票|需预约|实名预约|公众号预约/.test(fullContext);

    return {
      isReturnMarker: false,
      name: token,
      day: dayCode,
      day_label: dayTitle,
      is_hotel: isHotel,
      is_optional: isOptional,
      priceAmount,
      priceBadge: priceBadge || (isHotel ? "待确认房价" : "免费"),
      needBooking,
      notes: notes.join("；")
    };
  }

  function tryParseTsvRows(lines) {
    const tabLines = lines.filter(l => l.includes("\t"));
    if (tabLines.length < 2 || tabLines.length < lines.length * 0.6) return null;

    const rows = tabLines.map(l => l.split("\t").map(c => c.trim()));
    let startIdx = 0;
    const header = rows[0].join("|");
    let colDay = 0, colDate = -1, colName = 1, colHotel = -1, colPrice = -1, colNote = -1;

    if (/天|Day|日期|景点|行程|地点|名称/i.test(header)) {
      startIdx = 1;
      rows[0].forEach((h, idx) => {
        if (/^(?:天数|第几天|Day|日程|阶段)$/i.test(h)) colDay = idx;
        else if (/日期|时间/.test(h)) colDate = idx;
        else if (/景点|地点|行程|名称|目的地|路线/.test(h)) colName = idx;
        else if (/住宿|酒店|下榻/.test(h)) colHotel = idx;
        else if (/费用|门票|价格|金额|预算/.test(h)) colPrice = idx;
        else if (/备注|说明|预约|贴士/.test(h)) colNote = idx;
      });
    }

    const dayBuckets = new Map();
    let currentDay = "D1";
    let currentDate = "";

    for (let r = startIdx; r < rows.length; r++) {
      const cols = rows[r];
      if (cols.every(c => !c)) continue;
      const rawDayCell = cols[colDay] || "";
      const dh = matchDayHeader(rawDayCell);
      if (dh) {
        currentDay = dh.dayCode;
        if (dh.dateStr) currentDate = dh.dateStr;
      } else if (/^\d{1,2}$/.test(rawDayCell)) {
        currentDay = "D" + rawDayCell;
      }
      if (colDate >= 0 && cols[colDate]) {
        currentDate = cols[colDate];
      }
      const dayTitle = currentDate ? `${currentDay} (${currentDate})` : currentDay;
      if (!dayBuckets.has(currentDay)) {
        dayBuckets.set(currentDay, { dayCode: currentDay, dayTitle, tokens: [] });
      }
      const bucket = dayBuckets.get(currentDay);

      const nameCell = cols[colName] || (dh ? dh.rest : "");
      const priceSuffix = (colPrice >= 0 && cols[colPrice]) ? (" ¥" + cols[colPrice].replace(/^[¥￥]/, "")) : "";
      const noteSuffix = (colNote >= 0 && cols[colNote]) ? ("（" + cols[colNote] + "）") : "";

      if (nameCell) {
        const subTokens = splitRouteTokens(nameCell);
        subTokens.forEach((st, idx) => {
          bucket.tokens.push(st + (idx === subTokens.length - 1 ? priceSuffix + noteSuffix : ""));
        });
      }
      if (colHotel >= 0 && cols[colHotel]) {
        bucket.tokens.push("住" + cols[colHotel]);
      }
    }

    return dayBuckets.size > 0 ? Array.from(dayBuckets.values()) : null;
  }

  /**
   * 3. parseSmartText(rawText, geoEngine)
   * Parses Chinese itinerary text / Markdown lists / TSV rows, geocodes offline via geoEngine.searchOffline,
   * and returns both the normalized TravelProject and `{ daysCount, spotsCount, hotelsCount, matchedCoordsCount, unmatchedNames }`.
   */
  function parseSmartText(rawText, geoEngine) {
    if (typeof rawText !== "string" || !rawText.trim()) {
      throw new Error("请输入或粘贴行程文本后再解析。");
    }

    const lines = rawText
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map(l => l.trim())
      .filter(Boolean);

    let customTitle = "";
    // Check if first line is a title (no arrows, not a Day header, e.g. `# 五一山东自驾4日游`)
    if (lines.length > 1 && !matchDayHeader(lines[0]) && !/->|→|➔|=>|\t/.test(lines[0])) {
      const candidate = lines[0].replace(/^[#*]+\s*/, "").trim();
      if (candidate.length >= 3 && candidate.length <= 40) {
        customTitle = candidate;
        lines.shift();
      }
    }

    let dayGroups = tryParseTsvRows(lines);

    if (!dayGroups) {
      const map = new Map();
      let curDay = null;
      let autoDayIdx = 1;

      lines.forEach(line => {
        const dh = matchDayHeader(line);
        if (dh) {
          curDay = dh.dayCode;
          if (!map.has(curDay)) {
            map.set(curDay, { dayCode: curDay, dayTitle: dh.dayTitle, tokens: [] });
          } else if (dh.dateStr && map.get(curDay).dayTitle === curDay) {
            map.get(curDay).dayTitle = dh.dayTitle;
          }
          if (dh.rest) {
            splitRouteTokens(dh.rest).forEach(t => map.get(curDay).tokens.push(t));
          }
        } else {
          if (!curDay) {
            // If line has arrows (`A -> B -> C`), treat each arrow line as sequential D1, D2... if multiple arrow lines exist without D headers
            curDay = "D" + autoDayIdx;
            if (/->|→|➔|=>/.test(line)) autoDayIdx++;
          }
          if (!map.has(curDay)) {
            map.set(curDay, { dayCode: curDay, dayTitle: curDay, tokens: [] });
          }
          const cleanedBullet = line.replace(/^[-*•·\d.)、]+\s*/, "");
          splitRouteTokens(cleanedBullet).forEach(t => map.get(curDay).tokens.push(t));
        }
      });

      dayGroups = Array.from(map.values());
    }

    const spots = [];
    const days = [];
    const ticketGuide = [];
    const segmentsOver20km = [];
    const unmatchedNames = [];
    let matchedCoordsCount = 0;
    let hotelsCount = 0;
    let totalHotelSpend = 0;
    let totalTicketSpend = 0;
    const dailyExpenseRows = [];

    let lastMatchedCoords = null;
    let lastContextCity = "";
    let originSpot = null;
    let seqCounter = 1;

    dayGroups.forEach((group, dIdx) => {
      const dayCode = group.dayCode;
      const dayTitle = group.dayTitle || dayCode;
      const daySpots = [];
      let daySpend = 0;
      let hasReturnAtEnd = false;

      group.tokens.forEach(rawTok => {
        const parsed = parseSingleStopToken(rawTok, dayCode, dayTitle);
        if (!parsed) return;
        if (parsed.isReturnMarker) {
          hasReturnAtEnd = true;
          return;
        }

        const geoHit = queryOfflineGeo(parsed.name, geoEngine, lastContextCity);
        let coords;
        let province = "";
        let city = "";
        let district = "";
        let intro = "";

        if (geoHit && geoHit.coords) {
          matchedCoordsCount++;
          // Apply tiny deterministic offset if hotel shares exact city center coords with another spot
          const jitter = parsed.is_hotel && !geoHit.exact ? 0.008 * ((seqCounter % 5) - 2) : 0;
          coords = [
            Number((geoHit.coords[0] + jitter).toFixed(5)),
            Number((geoHit.coords[1] - jitter * 0.7).toFixed(5))
          ];
          province = geoHit.province || "";
          city = geoHit.city || "";
          district = geoHit.district || "";
          intro = geoHit.intro || "";
          lastMatchedCoords = coords;
          if (city) lastContextCity = city;
        } else {
          if (!unmatchedNames.includes(parsed.name)) {
            unmatchedNames.push(parsed.name);
          }
          const base = lastMatchedCoords || [116.4074, 39.9042];
          coords = [
            Number((base[0] + 0.06 * ((daySpots.length + 1) % 4) + 0.02).toFixed(5)),
            Number((base[1] - 0.04 * ((dIdx + daySpots.length) % 3) - 0.015).toFixed(5))
          ];
          city = lastContextCity;
          intro = "待补充景点/住宿详细介绍（可在右侧编辑器中搜索定位精准坐标）。";
        }

        if (parsed.is_hotel) {
          hotelsCount++;
          if (parsed.priceAmount) {
            totalHotelSpend += parsed.priceAmount;
            daySpend += parsed.priceAmount;
          }
        } else if (parsed.priceAmount) {
          totalTicketSpend += parsed.priceAmount;
          daySpend += parsed.priceAmount;
        }

        const spotId = parsed.is_hotel
          ? `${dayCode}_HOTEL_${seqCounter}`
          : `${dayCode}_${seqCounter}`;
        const shortName = parsed.name.split(/[（(]/)[0].trim().slice(0, 14) || parsed.name;

        const spotObj = {
          id: spotId,
          seq: seqCounter++,
          day: dayCode,
          day_label: dayTitle,
          branch: "MAIN",
          category: parsed.is_hotel ? "stay" : "scenic",
          is_hotel: parsed.is_hotel,
          color_tag: parsed.is_hotel ? "hotel" : (parsed.is_optional ? "green" : "core"),
          stay_tag: parsed.is_hotel ? `🏨 ${dayCode}住宿` : "",
          name: parsed.name,
          short_name: shortName,
          province,
          city,
          district,
          coords,
          visit_duration: parsed.is_hotel ? `${dayCode} 入住 1 晚` : "1.5~2.5h",
          intro: parsed.notes
            ? (intro ? `${intro}（行程备注：${parsed.notes}）` : parsed.notes)
            : (intro || (parsed.is_hotel ? `【${dayCode} 预订住宿】${parsed.name}` : `${parsed.name}游览打卡点。`)),
          is_paid: Boolean(parsed.priceAmount && parsed.priceAmount > 0),
          price_badge: parsed.priceBadge,
          ticket_adult: parsed.is_hotel
            ? (parsed.priceAmount ? `预订参考价：¥${parsed.priceAmount}/晚` : "待录入房型与价格")
            : (parsed.priceAmount ? `成人门票参考：¥${parsed.priceAmount}` : (parsed.priceBadge === "免费" ? "免费开放" : "")),
          ticket_child_student: "",
          ticket_extra: parsed.notes || "",
          need_booking: parsed.needBooking || parsed.is_hotel,
          booking_badge: parsed.is_hotel
            ? "住宿点"
            : (parsed.needBooking ? "需提前预约" : "免预约/随买随入"),
          booking_detail: parsed.notes || (parsed.needBooking ? "建议提前在官方微信公众号或小程序实名预约。" : ""),
          doc_note: rawTok.trim()
        };

        if (!originSpot) originSpot = spotObj;
        spots.push(spotObj);
        daySpots.push(spotObj);

        if (!parsed.is_hotel && (parsed.needBooking || (parsed.priceAmount && parsed.priceAmount > 0))) {
          ticketGuide.push({
            id: "TG_" + (ticketGuide.length + 1),
            spot_id: spotId,
            urgent: parsed.needBooking,
            day: dayTitle,
            name: parsed.name,
            price: parsed.priceBadge || "免费",
            adult: parsed.priceBadge || "免费",
            child_student: "儿童/学生按景区优待政策执行",
            release_rule: parsed.needBooking ? (parsed.notes || "需提前线上预约") : "现场或线上随买随入",
            advance_rule: parsed.needBooking ? (parsed.notes || "需提前线上预约") : "现场或线上随买随入",
            example: parsed.notes || `建议出发前确认【${parsed.name}】开放时间与门票预约。`,
            channel: "官方公众号 / 美团 / 携程",
            tips: ""
          });
        }
      });

      // Connect previous day's last stop (typically overnight hotel) to today's stops
      const prevDaySpots = dIdx > 0 ? spots.filter(s => s.day === dayGroups[dIdx - 1].dayCode) : [];
      const prevAnchor = prevDaySpots.length > 0 ? prevDaySpots[prevDaySpots.length - 1] : null;
      const chain = [];
      if (prevAnchor && daySpots.length > 0 && haversineKm(prevAnchor.coords, daySpots[0].coords) > 1.5) {
        chain.push(prevAnchor);
      }
      daySpots.forEach(s => chain.push(s));
      if (hasReturnAtEnd && originSpot && chain.length > 0) {
        chain.push(originSpot);
      }

      let dayKm = 0;
      const polyCoords = chain.map(s => s.coords);
      for (let k = 1; k < chain.length; k++) {
        const a = chain[k - 1];
        const b = chain[k];
        const estRoadKm = Math.round(haversineKm(a.coords, b.coords) * 1.26);
        dayKm += estRoadKm;
        if (estRoadKm >= 20) {
          const hrs = (estRoadKm / 78).toFixed(1);
          segmentsOver20km.push({
            id: `SEG_${dayCode}_${k}`,
            day: dayCode,
            branch: "MAIN",
            from: a.short_name,
            to: b.short_name,
            from_coords: a.coords,
            to_coords: b.coords,
            mid_coords: [
              Number(((a.coords[0] + b.coords[0]) / 2).toFixed(4)),
              Number(((a.coords[1] + b.coords[1]) / 2).toFixed(4))
            ],
            distance_km: estRoadKm,
            road_name: estRoadKm >= 80 ? "高速主干线" : "省道/城际快速路",
            normal_time: `约 ${hrs}h`,
            festival_time: `节假日约 ${(Number(hrs) * 1.25).toFixed(1)}h`,
            congestion_risk: estRoadKm >= 150 ? "中" : "低",
            bottleneck_note: `${a.short_name} 至 ${b.short_name} 区间车程，可在编辑器点击「一键生成真实导航轨迹」精准测算。`,
            path: [a.coords, b.coords]
          });
        }
      }

      const routeHeadline = daySpots.length > 0
        ? daySpots.map(s => (s.is_hotel ? "🏨" + s.short_name : s.short_name)).join(" → ") + (hasReturnAtEnd ? " → 返程" : "")
        : `${dayCode} 待添加行程`;

      if (daySpend > 0) {
        dailyExpenseRows.push({
          day: dayCode,
          date: dayTitle.replace(/^D\d+\s*[(\uff08]?|[)\uff09]$/g, ""),
          route: routeHeadline,
          amount: daySpend
        });
      }

      const rawDayText = group.tokens.join(" ").replace(/\bD\d{1,2}\b/gi, "").replace(/\b[GS]\d{1,4}\s*(?:高速|国道|省道|公路|环线)/gi, "");
      const flMatch = rawDayText.match(FLIGHT_CODE_RE);
      const trMatch = rawDayText.match(TRAIN_CODE_RE);
      const smartMode = (flMatch || /✈️|直飞|航班|飞抵|乘机/.test(rawDayText))
        ? "flight"
        : ((trMatch || /🚄/.test(rawDayText) || TRAIN_KW_RE.test(rawDayText))
            ? "train"
            : (FERRY_KW_RE.test(rawDayText) ? "ferry" : "drive"));
      const smartNo = smartMode === "flight"
        ? (flMatch ? flMatch[0].replace(/\s+/g, "").toUpperCase() : "")
        : (smartMode === "train" ? (trMatch ? trMatch[0].replace(/\s+/g, "").toUpperCase() : "") : "");
      const smartColor = smartMode === "flight"
        ? "#7c3aed"
        : (smartMode === "train"
            ? "#ea580c"
            : (smartMode === "ferry" ? "#0891b2" : DAY_COLORS[dIdx % DAY_COLORS.length]));
      const smartDash = smartMode === "flight" ? "9,6" : (smartMode === "train" ? "5,5" : (smartMode === "ferry" ? "3,5" : null));

      days.push({
        id: `${dayCode}_MAIN`,
        day: dayCode,
        day_title: dayTitle,
        name: routeHeadline,
        branch: "MAIN",
        color: smartColor,
        dash: smartDash,
        transport_mode: smartMode,
        transport_no: smartNo,
        transport_detail: "",
        total_km: dayKm > 0 ? `约 ${dayKm} km` : "",
        normal_time: dayKm > 0 ? `约 ${(dayKm / 75).toFixed(1)}h` : "",
        festival_time: smartMode === "drive" && dayKm > 0 ? `节假日预计 ${(dayKm / 60).toFixed(1)}h` : "",
        highway_path: chain.length >= 2 ? `${chain[0].short_name} ➔ ${chain[chain.length - 1].short_name}` : "",
        route_order_desc: routeHeadline,
        congestion_summary: "",
        spot_ids: daySpots.map(s => s.id),
        paths: polyCoords.length >= 2 ? [polyCoords] : []
      });
    });

    const visitedCities = [...new Set(spots.map(s => (s.city || "").replace(/市$/, "")).filter(Boolean))];
    const autoTitle = customTitle || (
      visitedCities.length > 0
        ? `${visitedCities.slice(0, 4).join("·")}${days.length}日自驾攻略地图`
        : `${days.length}日自驾旅行攻略地图`
    );

    const totalParsedSpend = totalHotelSpend + totalTicketSpend;
    const expCategories = [];
    if (totalHotelSpend > 0) expCategories.push({ name: "住宿", amount: totalHotelSpend, color: "#4338ca" });
    if (totalTicketSpend > 0) expCategories.push({ name: "门票", amount: totalTicketSpend, color: "#059669" });

    const project = normalizeProject({
      meta: {
        id: "smart_" + Date.now().toString(36),
        title: autoTitle,
        brandTitle: "🗺️ " + autoTitle,
        defaultFilter: "ALL"
      },
      days,
      spots,
      ticketGuide,
      segmentsOver20km,
      congestionPoints: [],
      tips: [],
      expenses: {
        enabled: totalParsedSpend > 0,
        panelTitle: "已识别费用汇总",
        label: "TOTAL · 住宿与门票预估",
        total: totalParsedSpend,
        currencyUnit: "元",
        note: `共 ${days.length} 天 · 识别住宿 ${hotelsCount} 处`,
        categories: expCategories,
        daily: dailyExpenseRows,
        footnote: "由智能文本解析自动汇总文本中的房价与门票金额，可在费用面板继续补充油费与餐饮。"
      }
    });

    const report = {
      daysCount: project.days.length,
      spotsCount: project.spots.length,
      hotelsCount,
      matchedCoordsCount,
      unmatchedNames
    };

    // Return object supporting both `const { project, report } = parseSmartText(...)` and direct property access
    return Object.assign({}, project, {
      project,
      report,
      summary: report,
      daysCount: report.daysCount,
      spotsCount: report.spotsCount,
      hotelsCount: report.hotelsCount,
      matchedCoordsCount: report.matchedCoordsCount,
      unmatchedNames: report.unmatchedNames
    });
  }

  const TravelMapImporter = {
    FX_DEFAULTS,
    parseCurrencyAmount,
    extractDateNote,
    composeDayTitle,
    normalizeDayTransport,
    normalizeProject,
    importFromJson,
    importFromHtml,
    parseSmartText
  };

  if (root) {
    root.TravelMapImporter = TravelMapImporter;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = TravelMapImporter;
  }
})(typeof window !== "undefined" ? window : globalThis);
