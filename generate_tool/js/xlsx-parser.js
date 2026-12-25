/**
 * TravelXlsxParser — Zero-Dependency Browser & Node.js .xlsx Reader + Smart Travel Sheet Interpreter
 * Exports: window.TravelXlsxParser & module.exports = { readXlsxWorkbook, parseXlsxToProject, interpretSheet }
 */
(function (root) {
  "use strict";

  const DAY_COLORS = [
    "#0284c7", "#2563eb", "#7c3aed", "#059669", "#d97706", "#db2777",
    "#dc2626", "#0d9488", "#4f46e5", "#ea580c", "#65a30d", "#9333ea"
  ];
  const EXPENSE_COLORS = {
    "大交通": "#0284c7", "当地交通/车辆": "#059669", "住宿": "#4338ca",
    "餐饮": "#d97706", "门票": "#7c3aed", "其他": "#64748b"
  };
  const FX_RATES_MAP = {
    CNY: 1, USD: 7.20, EUR: 7.85, JPY: 0.048, HKD: 0.92, MOP: 0.90,
    THB: 0.21, MYR: 1.62, SGD: 5.38, KRW: 0.0052, GBP: 9.15, CHF: 8.15,
    AUD: 4.72, NZD: 4.35, CAD: 5.25, AED: 1.96, VND: 0.00029, IDR: 0.00046
  };
  const FX_TOKEN_RULES = [
    ["JPY", /(?:JP[¥￥]|\bJPY\b|日元|円)/i],
    ["HKD", /(?:HK\$|\bHKD\b|港币|港元)/i],
    ["MOP", /(?:\bMOP\$?|\bMOP\b|澳门元)/i],
    ["NZD", /(?:NZ\$|\bNZD\b|纽币|新西兰元)/i],
    ["SGD", /(?:S\$|\bSGD\b|新币|新加坡元)/i],
    ["AUD", /(?:A\$|\bAUD\b|澳元)/i],
    ["CAD", /(?:C\$|\bCAD\b|加元)/i],
    ["CHF", /(?:\bCHF\b|瑞郎|瑞士法郎)/i],
    ["AED", /(?:\bAED\b|迪拉姆)/i],
    ["EUR", /(?:€|\bEUR\b|欧元)/i],
    ["GBP", /(?:£|\bGBP\b|英镑)/i],
    ["THB", /(?:฿|\bTHB\b|泰铢)/i],
    ["MYR", /(?:\bMYR\b|(?<![A-Za-z])RM(?![A-Za-z])|马币|林吉特)/i],
    ["KRW", /(?:₩|\bKRW\b|韩元)/i],
    ["VND", /(?:₫|\bVND\b|越南盾)/i],
    ["IDR", /(?:\bIDR\b|(?<![A-Za-z])Rp(?![A-Za-z])|印尼盾)/i],
    ["USD", /(?:US\$|\bUSD\b|\$|美元|美金)/i]
  ];

  const BUILTIN_PLACES = [
    "北京|北京大兴|大兴机场|首都机场,116.4074,39.9042,北京市,北京市;哈尔滨|中央大街|斯大林公园,126.6213,45.7732,哈尔滨市,黑龙江省;圣索菲亚教堂|索菲亚教堂|索菲亚,126.6276,45.7704,哈尔滨市,黑龙江省",
    "东北虎林园|哈尔滨虎园|虎园,126.6542,45.8389,哈尔滨市,黑龙江省;黑龙江省博物馆,126.6358,45.7592,哈尔滨市,黑龙江省;731|侵华日军第七三一部队罪证陈列馆,126.6352,45.6056,哈尔滨市,黑龙江省",
    "横道河子|横道河子虎园|横道河子东站,129.0355,44.8124,牡丹江市,黑龙江省;牡丹江,129.6332,44.5517,牡丹江市,黑龙江省;佳木斯,130.3189,46.7999,佳木斯市,黑龙江省;鹿溪牧场,129.425,47.618,伊春市,黑龙江省",
    "嘉荫|嘉荫县|向阳乡,130.3976,48.8915,伊春市,黑龙江省;黑河|爱辉|瑷珲|璦晖纪念馆|母亲广场,127.5283,50.2451,黑河市,黑龙江省;五大连池|药泉山|火山博物馆|二龙泉|白龙桥|一号池,126.1355,48.7235,黑河市,黑龙江省",
    "富裕|富裕县,124.4745,47.7966,齐齐哈尔市,黑龙江省;齐齐哈尔|督军府|旧火车站|飞鹤牧场,123.9182,47.3543,齐齐哈尔市,黑龙江省;扎龙|扎龙丹顶鹤,124.2461,47.2045,齐齐哈尔市,黑龙江省",
    "大庆|铁人纪念馆|石油科技馆|大庆博物馆|第一口井|乘风广场,125.1038,46.5893,大庆市,黑龙江省;长春|伪满皇宫|长影|这有山|吉林省博物院,125.3235,43.8868,长春市,吉林省",
    "铁岭|银冈学院|铁岭博物馆,123.8423,42.2865,铁岭市,辽宁省;沈阳|沈阳故宫|大帅府|九一八|工业博物馆|辽宁省博物馆,123.4315,41.8057,沈阳市,辽宁省;绥中,120.3435,40.3259,葫芦岛市,辽宁省",
    "乌兰察布|苏木山|望峰火山,113.1326,40.9948,乌兰察布市,内蒙古;二连浩特|国门|恐龙地质|如来神掌,111.983,43.653,锡林郭勒盟,内蒙古;苏尼特右旗|右旗|大红山,112.652,42.7466,锡林郭勒盟,内蒙古;草原天路,114.798,41.028,张家口市,河北省",
    "大同|大同古城,113.3001,40.0768,大同市,山西省;大同市博物馆,113.357,40.086,大同市,山西省;华严寺,113.287,40.088,大同市,山西省;九龙壁,113.311,40.09,大同市,山西省;大同古城墙|古城墙|城墙自行车|上城墙自行车,113.288,40.098,大同市,山西省;1+1面馆|1+1削面,113.2955,40.0792,大同市,山西省;云冈石窟,113.122,40.11,大同市,山西省;晋华宫矿山公园|晋华宫国家矿山公园|探洞体验,113.138,40.106,大同市,山西省;矿工纪念馆|大同煤矿万人坑遗址纪念馆,113.094,40.101,大同市,山西省;玉龙洞,113.04,40.052,大同市,山西省;悬空寺,113.708,39.66,大同市,山西省;恒山|恒山门口|恒山山门,113.733,39.681,大同市,山西省;永安禅寺,113.679,39.704,大同市,山西省;东方削面,113.689,39.701,大同市,山西省;火山群|大同火山群,113.75,40.13,大同市,山西省",
    "繁峙|正觉寺|公主寺,113.263,39.188,忻州市,山西省;佛光寺|南禅寺|五台,113.376,38.868,忻州市,山西省;忻州|忻州古城,112.7342,38.4167,忻州市,山西省;五寨|芦芽山,111.849,38.912,忻州市,山西省",
    "太原|北齐壁画|晋祠,112.5489,37.8706,太原市,山西省;祁县,112.3336,37.3579,晋中市,山西省;平遥|双林寺|镇国寺,112.1755,37.1892,晋中市,山西省;介休|琉璃牌坊|祆神楼|后土庙,111.9167,37.027,晋中市,山西省;灵石|王家大院,111.7785,36.8475,晋中市,山西省",
    "隰县|小西天,110.9389,36.6926,临汾市,山西省;蒲县|蒲县东岳庙|东岳庙,111.0967,36.412,临汾市,山西省;洪洞|广胜寺,111.7766,36.2995,临汾市,山西省;侯马,111.372,35.619,临汾市,山西省",
    "稷山|稷王庙|马村砖雕墓,110.983,35.602,运城市,山西省;万荣|李家大院,110.836,35.417,运城市,山西省;运城,111.0074,35.0261,运城市,山西省;芮城|永乐宫|广仁王庙|寿圣寺|大禹渡|圣天湖,110.6947,34.6936,运城市,山西省;夏县|堆云洞|司马温公祠,111.2197,35.1419,运城市,山西省;永济|关帝圣像|扁鹊庙,110.4475,34.8672,运城市,山西省",
    "西安|大唐不夜城|陕西历史博物馆|兵马俑,108.9398,34.3416,西安市,陕西省;蓝田|水陆庵,109.488,34.129,西安市,陕西省;宝鸡|大唐秦王陵|青铜器博物馆,107.2375,34.3619,宝鸡市,陕西省;延安|宝塔山|枣园|杨家坪|乾坤湾|黄土高坡,109.4898,36.5853,延安市,陕西省",
    "巴中|南龛石窟|川陕革命根据地,106.7475,31.8679,巴中市,四川省;遂宁|资阳,105.5929,30.5328,遂宁市,四川省;安岳|安岳石刻|卧佛寺|圆觉洞|毗卢洞|华严洞,105.336,30.097,资阳市,四川省;自贡|荣县|荣州大佛,104.419,29.454,自贡市,四川省;乐山|乐山大佛,103.7656,29.5521,乐山市,四川省",
    "成都|春熙路|太古里|文殊院|武侯祠|四川博物院|蜀艺剧院,104.0665,30.5723,成都市,四川省;广汉|三星堆,104.218,30.993,德阳市,四川省;都江堰|熊猫谷,103.617,30.998,成都市,四川省;两弹城|江油|金光洞,104.745,31.778,绵阳市,四川省;广元,105.8434,32.4354,广元市,四川省;天水|麦积山|麦积山石窟,106.002,34.352,天水市,甘肃省",
    "中宁,105.685,37.491,中卫市,宁夏;中卫|沙坡头|沙坡头景区,105.1896,37.5004,中卫市,宁夏;兰州|白塔山|白塔山索道|兰州博物馆|黄河快艇,103.8343,36.0611,兰州市,甘肃省;卓尼|冶力关|冶力关景区,103.508,34.588,甘南州,甘肃省;迭部|扎尕那|洛克之路|禅定寺,103.221,34.055,甘南州,甘肃省;郎木寺|花湖|尕海,102.633,34.088,甘南州,甘肃省;夏河|拉卜楞寺|桑科草原,102.521,35.201,甘南州,甘肃省",
    "坎布拉|坎布拉国家森林公园,101.724,36.173,黄南州,青海省;西宁|东关清真寺,101.7782,36.6171,西宁市,青海省;青海湖|倒淌河|茶卡,100.1814,36.8833,海南州,青海省;德令哈|小柴旦,97.3697,37.3695,海西州,青海省;格尔木|昆仑山口|可可西里,94.9038,36.4024,海西州,青海省",
    "水上雅丹|U型公路|俄博梁|东台|冷湖,93.025,37.985,海西州,青海省;阿克塞|当金山,94.341,39.634,酒泉市,甘肃省;敦煌|莫高窟|阳关|阳关景区|鸣沙山,94.6618,40.1421,酒泉市,甘肃省;瓜州|酒泉,98.494,39.732,酒泉市,甘肃省;山丹,101.088,38.784,张掖市,甘肃省;武威|雷台汉墓|鸠摩罗什寺,102.638,37.928,武威市,甘肃省",
    "厦门|鼓浪屿,118.0894,24.4798,厦门市,福建省;漳州|角美|漳州土楼|初溪土楼|古田,117.6471,24.513,漳州市,福建省;泉州|西街|开元寺|清净寺|关岳庙|府文庙|天后宫|清源山|浔埔村|南少林|安溪,118.5894,24.9089,泉州市,福建省;晋江|五店市|梧林古村落|安平桥|石狮|黄金海岸,118.5517,24.7814,泉州市,福建省;莆田|妈祖祖庙|平潭,119.2965,25.431,莆田市,福建省;福州|三坊七巷|上下杭|福建博物院|马尾船政|烟台山街区,119.2965,26.0745,福州市,福建省",
    "香港|会展中心|星光大道|天星小轮|油尖旺区|东涌,114.1694,22.3193,香港,香港;香港迪士尼|迪士尼,114.0413,22.313,香港,香港;澳门|大三巴|葡京人|上葡京|新葡京|永利,113.5439,22.1987,澳门,澳门;马尼拉,120.9842,14.5995,马尼拉,菲律宾",
    "吉隆坡|双子塔|柏威年|国家清真寺|占美清真寺|国家博物馆|双威|粉红清真寺,101.6869,3.139,吉隆坡,马来西亚;马六甲|荷兰红屋|圣保罗山|旧皇宫|鸡场街|三保庙|水上清真寺,102.2489,2.1944,马六甲,马来西亚;新山|乐高乐园|乐高水上,103.6301,1.4274,新山,马来西亚",
    "槟城|乔治市|乔治镇|ESCAPE|浮罗山背,100.3327,5.4141,槟城,马来西亚;哥打巴鲁,102.2386,6.1254,哥打巴鲁,马来西亚;墨浪码头|merang jetty,102.9306,5.5342,登嘉楼,马来西亚;登嘉楼|海龟巷,103.1324,5.3302,登嘉楼,马来西亚;关丹|188塔|劳勿,103.326,3.8077,关丹,马来西亚;新加坡|鱼尾狮|滨海湾|花穹|天空树|金沙|双螺旋桥|牛车水|佛牙寺|飞禽|动物园|河川|环球|名胜世界|西奥索沙滩|樟宜机场,103.8545,1.2868,新加坡,新加坡",
    "曼谷|大皇宫|郑王庙|素万那普|廊曼机场,100.5018,13.7563,曼谷,泰国;清迈|清迈府|清迈古城|塔佩门|双龙寺|宁曼路,98.9853,18.7883,清迈,泰国;普吉岛|普吉|普吉府|芭东|卡伦|查龙寺,98.3923,7.8804,普吉岛,泰国;甲米|奥南海滩|兰塔岛,98.9063,8.0863,甲米,泰国;苏梅岛|苏梅,100.0601,9.512,苏梅岛,泰国",
    "亚庇|沙巴|沙巴州|哥打京那巴鲁|丹绒亚路,116.0735,5.9804,亚庇,马来西亚;仙本那|斗湖,118.6112,4.4818,仙本那,马来西亚;兰卡威|浮罗交怡,99.8432,6.35,兰卡威,马来西亚;巴厘岛|巴厘|巴厘省|乌布|库塔|金巴兰|乌鲁瓦图,115.1889,-8.4095,巴厘岛,印度尼西亚;雅加达,106.8456,-6.2088,雅加达,印度尼西亚",
    "河内|还剑湖,105.8542,21.0285,河内,越南;下龙湾,107.0848,20.9505,广宁,越南;岘港|会安|巴拿山,108.2022,16.0544,岘港,越南;芽庄,109.1967,12.2388,芽庄,越南;胡志明市|胡志明|西贡,106.6297,10.8231,胡志明市,越南;富国岛,103.984,10.2899,富国岛,越南;暹粒|暹粒省|吴哥窟,103.8564,13.3633,暹粒,柬埔寨;金边,104.9282,11.5564,金边,柬埔寨;万象,102.6331,17.9757,万象,老挝;琅勃拉邦,102.1347,19.8856,琅勃拉邦,老挝",
    "东京|浅草寺|东京塔|晴空塔|涩谷|新宿|银座|上野|成田机场|羽田机场,139.6917,35.6895,东京,日本;大阪|道顿堀|心斋桥|大阪城|日本环球影城|关西机场,135.5023,34.6937,大阪,日本;京都|清水寺|伏见稻荷|金阁寺|岚山,135.7681,35.0116,京都,日本;札幌|北海道|小樽|大通公园,141.3545,43.0618,札幌,日本;冲绳|那霸|国际通|美丽海水族馆,127.6809,26.2124,那霸,日本;福冈|博多,130.4017,33.5902,福冈,日本;名古屋,136.9066,35.1815,名古屋,日本;河口湖|富士山,138.7686,35.4982,山梨,日本;首尔|明洞|景福宫|弘大|仁川机场,126.978,37.5665,首尔,韩国;釜山|海云台,129.0756,35.1796,釜山,韩国;济州|济州岛,126.5312,33.4996,济州,韩国",
    "伦敦|大英博物馆|大本钟|伦敦眼|白金汉宫|塔桥|希思罗机场,0.1278,51.5074,伦敦,英国;爱丁堡|爱丁堡城堡,-3.1883,55.9533,爱丁堡,英国;巴黎|埃菲尔铁塔|卢浮宫|凯旋门|巴黎圣母院|凡尔赛宫|戴高乐机场,2.3522,48.8566,巴黎,法国;尼斯|蔚蓝海岸,7.262,43.7102,尼斯,法国;里昂,4.8357,45.764,里昂,法国;柏林|勃兰登堡门,13.405,52.52,柏林,德国;慕尼黑|玛利亚广场|新天鹅堡,11.582,48.1351,慕尼黑,德国;法兰克福,8.6821,50.1109,法兰克福,德国",
    "罗马|罗马斗兽场|古罗马斗兽场|许愿池|梵蒂冈,12.4964,41.9028,罗马,意大利;米兰|米兰大教堂,9.19,45.4642,米兰,意大利;威尼斯|圣马可广场,12.3155,45.4408,威尼斯,意大利;佛罗伦萨|圣母百花大教堂|托斯卡纳,11.2558,43.7696,佛罗伦萨,意大利;那不勒斯|庞贝|阿马尔菲,14.2681,40.8518,那不勒斯,意大利;巴塞罗那|圣家堂|圣家族大教堂|米拉之家,2.1734,41.3851,巴塞罗那,西班牙;马德里|马德里皇宫,-3.7038,40.4168,马德里,西班牙;里斯本|贝伦塔,-9.1393,38.7223,里斯本,葡萄牙;阿姆斯特丹|梵高博物馆,4.9041,52.3676,阿姆斯特丹,荷兰;布鲁塞尔|布鲁塞尔大广场,4.3517,50.8503,布鲁塞尔,比利时",
    "苏黎世,8.5417,47.3769,苏黎世,瑞士;因特拉肯|少女峰,7.8632,46.6863,因特拉肯,瑞士;卢塞恩|琉森|卡佩尔廊桥,8.3093,47.0502,卢塞恩,瑞士;日内瓦,6.1432,46.2044,日内瓦,瑞士;采尔马特|马特洪峰,7.7491,46.0207,采尔马特,瑞士;维也纳|美泉宫,16.3738,48.2082,维也纳,奥地利;布拉格|查理大桥|布拉格城堡,14.4378,50.0755,布拉格,捷克;布达佩斯|渔人堡|国会大厦,19.0402,47.4979,布达佩斯,匈牙利;雅典|雅典卫城,23.7275,37.9838,雅典,希腊;圣托里尼|伊亚|费拉,25.4615,36.3932,圣托里尼,希腊;雷克雅未克|冰岛|蓝湖温泉|黄金圈,-21.9426,64.1466,雷克雅未克,冰岛;奥斯陆,10.7522,59.9139,奥斯陆,挪威;斯德哥尔摩,18.0686,59.3293,斯德哥尔摩,瑞典;赫尔辛基,24.9384,60.1699,赫尔辛基,芬兰;莫斯科|红场|克里姆林宫,37.6173,55.7558,莫斯科,俄罗斯;圣彼得堡|冬宫,30.3351,59.9343,圣彼得堡,俄罗斯;伊斯坦布尔|蓝色清真寺|圣索菲亚大教堂,28.9784,41.0082,伊斯坦布尔,土耳其",
    "迪拜|哈利法塔|帆船酒店|朱美拉,55.2708,25.2048,迪拜,阿联酋;阿布扎比|谢赫扎耶德大清真寺,54.3773,24.4539,阿布扎比,阿联酋;多哈,51.531,25.2854,多哈,卡塔尔;开罗|吉萨金字塔|金字塔|埃及博物馆,31.2357,30.0444,开罗,埃及;卢克索|卡纳克神庙|帝王谷,32.6396,25.6872,卢克索,埃及;卡萨布兰卡|哈桑二世清真寺,-7.5898,33.5731,卡萨布兰卡,摩洛哥;马拉喀什|杰马夫纳广场,-7.9811,31.6295,马拉喀什,摩洛哥;内罗毕|马赛马拉,36.8219,-1.2921,内罗毕,肯尼亚;开普敦|桌山|好望角,18.4241,-33.9249,开普敦,南非",
    "纽约|自由女神像|时代广场|中央公园|大都会博物馆,-74.006,40.7128,纽约,美国;华盛顿|白宫|国会山,-77.0369,38.9072,华盛顿,美国;波士顿|哈佛大学,-71.0589,42.3601,波士顿,美国;芝加哥|千禧公园,-87.6298,41.8781,芝加哥,美国;迈阿密,-80.1918,25.7617,迈阿密,美国;奥兰多|迪士尼世界,-81.3792,28.5383,奥兰多,美国;洛杉矶|好莱坞|好莱坞环球影城|圣莫尼卡,-118.2437,34.0522,洛杉矶,美国;旧金山|金门大桥|渔人码头|九曲花街,-122.4194,37.7749,旧金山,美国;拉斯维加斯|科罗拉多大峡谷,-115.1398,36.1699,拉斯维加斯,美国;西雅图|太空针塔,-122.3321,47.6062,西雅图,美国;檀香山|夏威夷|威基基,-157.8583,21.3069,檀香山,美国;温哥华|斯坦利公园,-123.1207,49.2827,温哥华,加拿大;多伦多|尼亚加拉瀑布,-79.3832,43.6532,多伦多,加拿大;班夫|露易丝湖,-115.5708,51.1784,班夫,加拿大;墨西哥城,-99.1332,19.4326,墨西哥城,墨西哥;坎昆|奇琴伊察,-86.8515,21.1619,坎昆,墨西哥;利马,-77.0428,-12.0464,利马,秘鲁;库斯科|马丘比丘,-71.9675,-13.532,库斯科,秘鲁;里约热内卢|基督山|科帕卡巴纳,-43.1729,-22.9068,里约热内卢,巴西;布宜诺斯艾利斯,-58.3816,-34.6037,布宜诺斯艾利斯,阿根廷",
    "悉尼|悉尼歌剧院|海港大桥|邦迪海滩,151.2093,-33.8688,悉尼,澳大利亚;墨尔本|大洋路|十二门徒,144.9631,-37.8136,墨尔本,澳大利亚;布里斯班,153.0251,-27.4698,布里斯班,澳大利亚;黄金海岸|冲浪者天堂,153.4,-28.0167,黄金海岸,澳大利亚;凯恩斯|大堡礁,145.7781,-16.9186,凯恩斯,澳大利亚;奥克兰|天空塔,174.7633,-36.8485,奥克兰,新西兰;皇后镇|米尔福德峡湾|瓦纳卡,168.6626,-45.0312,皇后镇,新西兰;基督城|蒂卡波湖,172.6362,-43.5321,基督城,新西兰"
  ].join(";").split(";").map(s => {
    const [k, lng, lat, city, province] = s.split(",");
    return { keys: k.split("|"), coords: [k === "伦敦|大英博物馆|大本钟|伦敦眼|白金汉宫|塔桥|希思罗机场" ? -0.1278 : +lng, +lat], city, province };
  });

  // =========================================================================
  // 1. Zero-Dependency ZIP + XLSX XML Reader
  // =========================================================================
  function toU8(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    throw new Error("无效的二进制输入：需要 ArrayBuffer 或 Uint8Array。");
  }

  async function inflateRawBytes(u8) {
    if (typeof process !== "undefined" && process.versions?.node) return new Uint8Array(require("zlib").inflateRawSync(u8));
    if (typeof DecompressionStream !== "undefined") {
      const ds = new DecompressionStream("deflate-raw"), w = ds.writable.getWriter();
      w.write(u8); w.close();
      return new Uint8Array(await new Response(ds.readable).arrayBuffer());
    }
    throw new Error("当前环境不支持 DecompressionStream('deflate-raw')。");
  }

  async function unzipXmlEntries(input) {
    const u8 = toU8(input);
    if (u8.length < 22) throw new Error("文件过小，不是有效的 .xlsx 文件。");
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22, stop = Math.max(0, u8.length - 65558); i >= stop; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("未找到 ZIP 目录签名，请确认为标准 .xlsx 文件。");

    const cdCount = dv.getUint16(eocd + 10, true), dec = new TextDecoder("utf-8"), files = {};
    let pos = dv.getUint32(eocd + 16, true);
    for (let i = 0; i < cdCount && pos + 46 <= u8.length; i++) {
      if (dv.getUint32(pos, true) !== 0x02014b50) break;
      const method = dv.getUint16(pos + 10, true), compSize = dv.getUint32(pos + 20, true);
      const fnLen = dv.getUint16(pos + 28, true), exLen = dv.getUint16(pos + 30, true), cmLen = dv.getUint16(pos + 32, true);
      const lhOff = dv.getUint32(pos + 42, true);
      const name = dec.decode(u8.subarray(pos + 46, pos + 46 + fnLen)).replace(/^\/+/, "");
      pos += 46 + fnLen + exLen + cmLen;

      if (!/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/i.test(name)) continue;
      if (lhOff + 30 > u8.length || dv.getUint32(lhOff, true) !== 0x04034b50) continue;
      const start = lhOff + 30 + dv.getUint16(lhOff + 26, true) + dv.getUint16(lhOff + 28, true);
      const slice = u8.subarray(start, start + compSize);
      const out = method === 0 ? slice : (method === 8 ? await inflateRawBytes(slice) : null);
      if (out) files[name] = dec.decode(out);
    }
    return files;
  }

  function decodeXml(s) {
    return !s ? "" : String(s).replace(/\r\n?/g, "\n")
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  }

  function parseAttrs(str) {
    const out = {}, re = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while (str && (m = re.exec(str))) out[m[1]] = decodeXml(m[2] ?? m[3]);
    return out;
  }

  function parseCellRef(ref) {
    const m = /^([A-Z]+)(\d+)$/i.exec(ref || "");
    if (!m) return null;
    let col = 0;
    for (let i = 0, s = m[1].toUpperCase(); i < s.length; i++) col = col * 26 + (s.charCodeAt(i) - 64);
    return { r: parseInt(m[2], 10) - 1, c: col - 1 };
  }

  function serialToDateStr(serial) {
    const utc = new Date(Math.round((Math.floor(Number(serial)) - 25569) * 86400) * 1000);
    return (utc.getUTCMonth() + 1) + "." + utc.getUTCDate();
  }

  function parseDateStyles(stylesXml) {
    if (!stylesXml) return [];
    const fmtMap = {}, out = [];
    let m, nfRe = /<numFmt\b([^>]*?)\/?>/g;
    while ((m = nfRe.exec(stylesXml))) { const a = parseAttrs(m[1]); if (a.numFmtId) fmtMap[a.numFmtId] = a.formatCode || ""; }
    const xfs = (/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml) || [])[1] || "";
    const xfRe = /<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g;
    while ((m = xfRe.exec(xfs))) {
      const id = parseInt(parseAttrs(m[1]).numFmtId || "0", 10), code = fmtMap[id] || "";
      const builtIn = (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);
      const clean = code.replace(/\[[^\]]*\]|"[^"]*"|\\.|_.|\* /g, "");
      out.push(builtIn || Boolean(code && /[ymd]/i.test(clean) && !/[#0]/.test(clean)));
    }
    return out;
  }

  function extractTextRuns(xmlChunk) {
    const clean = xmlChunk.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").replace(/<phoneticPr\b[^>]*\/?>/g, "");
    const parts = [], tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRe.exec(clean))) parts.push(decodeXml(tm[1]));
    return parts.join("");
  }

  function parseWorksheet(sheetXml, sharedStrings, dateStyles) {
    const sparse = new Map(), merges = [];
    let maxR = -1, maxC = -1, m;
    const mcRe = /<mergeCell\b([^>]*?)\/?>/g;
    while ((m = mcRe.exec(sheetXml))) {
      const ref = parseAttrs(m[1]).ref || "", [sRef, eRef] = ref.split(":");
      const s = parseCellRef(sRef), e = parseCellRef(eRef || sRef);
      if (s && e) { merges.push({ ref, s, e }); maxR = Math.max(maxR, e.r); maxC = Math.max(maxC, e.c); }
    }

    const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
    let nextRow = 0;
    while ((m = rowRe.exec(sheetXml))) {
      const rAttrs = parseAttrs(m[1]), rIdx = rAttrs.r ? parseInt(rAttrs.r, 10) - 1 : nextRow;
      nextRow = rIdx + 1;
      if (!m[2]) continue;
      const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let nextCol = 0, cm;
      while ((cm = cRe.exec(m[2]))) {
        const cAttrs = parseAttrs(cm[1]), pos = cAttrs.r ? parseCellRef(cAttrs.r) : { r: rIdx, c: nextCol };
        nextCol = (pos ? pos.c : nextCol) + 1;
        if (!pos || !cm[2] || cAttrs.t === "e") continue;
        const body = cm[2], t = cAttrs.t || "n", vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        let val = "";
        if (t === "s") val = vm ? (sharedStrings[parseInt(vm[1], 10)] ?? "") : "";
        else if (t === "inlineStr") val = extractTextRuns(body);
        else if (t === "str") val = vm ? decodeXml(vm[1]) : "";
        else if (t === "b") val = vm && vm[1].trim() === "1" ? "TRUE" : "FALSE";
        else if (vm && vm[1].trim() !== "") {
          const num = Number(vm[1]);
          if (Number.isFinite(num)) {
            val = (dateStyles[parseInt(cAttrs.s || "0", 10)] && num >= 20000 && num < 80000) ? serialToDateStr(num) : Number(num.toPrecision(12));
          }
        }
        if (val !== "") { sparse.set(pos.r + "," + pos.c, val); maxR = Math.max(maxR, pos.r); maxC = Math.max(maxC, pos.c); }
      }
    }

    const rowCount = maxR + 1, colCount = maxC + 1;
    const grid = Array.from({ length: rowCount }, () => Array(colCount).fill(""));
    sparse.forEach((v, k) => { const [r, c] = k.split(",").map(Number); grid[r][c] = v; });
    return { grid, merges, rowCount, colCount };
  }

  async function readXlsxWorkbook(arrayBufferOrUint8Array) {
    const files = await unzipXmlEntries(arrayBufferOrUint8Array);
    const ssXml = files["xl/sharedStrings.xml"] || "", sharedStrings = [];
    let m, siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    while ((m = siRe.exec(ssXml))) sharedStrings.push(extractTextRuns(m[1]));
    const dateStyles = parseDateStyles(files["xl/styles.xml"]);

    const relMap = {}, relRe = /<Relationship\b([^>]*?)\/?>/g;
    while ((m = relRe.exec(files["xl/_rels/workbook.xml.rels"] || ""))) {
      const a = parseAttrs(m[1]);
      if (a.Id && a.Target) {
        const clean = a.Target.replace(/^\/+/, "");
        relMap[a.Id] = clean.startsWith("xl/") ? clean : "xl/" + clean.replace(/^\.\//, "");
      }
    }

    const sheetMeta = [], shRe = /<sheet\b([^>]*?)\/?>/g;
    while ((m = shRe.exec(files["xl/workbook.xml"] || ""))) {
      const a = parseAttrs(m[1]);
      sheetMeta.push({ name: a.name || ("Sheet" + (sheetMeta.length + 1)), path: relMap[a["r:id"] || a.id || ""] || "" });
    }
    if (!sheetMeta.length) {
      Object.keys(files).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k)).sort()
        .forEach((p, i) => sheetMeta.push({ name: "Sheet" + (i + 1), path: p }));
    }

    return {
      sheets: sheetMeta.map((sm, idx) => Object.assign(
        { name: sm.name },
        parseWorksheet(files[sm.path] || files["xl/worksheets/sheet" + (idx + 1) + ".xml"] || "", sharedStrings, dateStyles)
      ))
    };
  }

  // =========================================================================
  // 2. Smart Travel Sheet Interpreter
  // =========================================================================
  const cellStr = (grid, r, c) => (r >= 0 && c >= 0 && grid[r] && grid[r][c] != null) ? String(grid[r][c]).trim() : "";

  function evalCostExpr(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
    let s = String(raw ?? "").trim();
    if (!s) return 0;
    if (s.includes("=")) {
      const parts = s.split("=").map(x => x.trim()).filter(Boolean);
      const lead = /^[-+]?\d+(?:\.\d+)?/.exec(parts[parts.length - 1] || "");
      if (lead) return Number(lead[0]) || 0;
    }
    s = s.replace(/[（(][^）)]*[）)]/g, "")
      .replace(/(?:JP[¥￥]|HK\$|NZ\$|US\$|S\$|A\$|C\$|MOP\$?|\b(?:CNY|RMB|USD|EUR|JPY|HKD|MOP|THB|MYR|SGD|KRW|GBP|CHF|AUD|NZD|CAD|AED|VND|IDR|RM|Rp)\b|日元|港币|港元|澳门元|纽币|新币|澳元|加元|瑞郎|迪拉姆|欧元|英镑|泰铢|马币|韩元|越南盾|印尼盾|美元|美金|[¥￥$€£฿₩₫,，元\s])/gi, "")
      .replace(/[×xX]/g, "*");
    if (!/^\d+(?:\.\d+)?(?:[+*/-]\d+(?:\.\d+)?)*$/.test(s)) {
      const plain = /^-?\d+(?:\.\d+)?$/.exec(s);
      return plain ? Number(plain[0]) : 0;
    }
    let sum = 0;
    for (const term of s.replace(/-/g, "+-").split("+").filter(Boolean)) {
      const f = term.split(/([*/])/);
      let acc = Number(f[0]);
      for (let i = 1; i < f.length; i += 2) acc = f[i] === "*" ? acc * Number(f[i + 1]) : (Number(f[i + 1]) ? acc / Number(f[i + 1]) : 0);
      sum += acc;
    }
    return Number.isFinite(sum) ? Number(sum.toFixed(2)) : 0;
  }

  function detectCellFxCurrency(raw) {
    if (typeof raw !== "string") return "CNY";
    const s = raw.replace(/[（(][^）)]*[）)]/g, "").trim();
    if (!s || s.includes("=") || /(?:CNY|RMB|人民币|元)/.test(s)) return "CNY";
    for (let i = 0; i < FX_TOKEN_RULES.length; i++) {
      if (FX_TOKEN_RULES[i][1].test(s)) return FX_TOKEN_RULES[i][0];
    }
    return "CNY";
  }

  function evalCostWithFx(raw, fxRatesOut) {
    const num = evalCostExpr(raw);
    if (num <= 0) return { cny: 0, orig: 0, currency: "CNY" };
    const code = detectCellFxCurrency(raw);
    if (code === "CNY" || !FX_RATES_MAP[code]) return { cny: num, orig: num, currency: "CNY" };
    const rate = (fxRatesOut && fxRatesOut[code]) || FX_RATES_MAP[code];
    if (fxRatesOut) fxRatesOut[code] = rate;
    return { cny: Number((num * rate).toFixed(2)), orig: num, currency: code };
  }

  function haversineKm(a, b) {
    if (!a || !b) return 0;
    const rad = d => (d * Math.PI) / 180;
    const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function detectColumns(sheet) {
    const { grid, merges, rowCount, colCount } = sheet;
    const kwRe = /^(?:日期|序号|目的地|出发|到达|行程|具体行程|景点|门票|吃饭|吃饭推荐|餐饮|车|车辆|当地交通|大交通|交通|高速|加油|油费|租车|住宿|打车|其他|其他花费)$/;
    let headerRow = 0, bestHits = -1;
    for (let r = 0; r < Math.min(8, rowCount); r++) {
      let hits = 0;
      for (let c = 0; c < colCount; c++) if (kwRe.test(cellStr(grid, r, c).replace(/[/（(].*$/, "").trim())) hits++;
      if (hits > bestHits) { bestHits = hits; headerRow = r; }
    }

    const topHeaders = Array.from({ length: colCount }, (_, c) => cellStr(grid, headerRow, c)), hSpan = Array(colCount).fill(null);
    for (const mg of merges) {
      if (mg.s.r === headerRow && mg.e.r === headerRow && mg.e.c > mg.s.c) {
        const val = cellStr(grid, headerRow, mg.s.c);
        for (let c = mg.s.c; c <= mg.e.c && c < colCount; c++) { topHeaders[c] = val; hSpan[c] = { s: mg.s.c, e: mg.e.c }; }
      }
    }

    let hasSub = false;
    if (headerRow + 1 < rowCount) {
      let subHits = 0;
      for (let c = 0; c < colCount; c++) if (/^(?:名称|店名|地点|门票|票价|价格|房价|餐费|金额|预算|费用|花费|高速|燃油|加油|路程)$/.test(cellStr(grid, headerRow + 1, c))) subHits++;
      hasSub = subHits >= 2 && !/\bD\d+\b/i.test(cellStr(grid, headerRow + 1, 0) + " " + cellStr(grid, headerRow + 1, 1));
    }

    const catOf = (s, spanSubs) => /景点|门票/.test(s) ? "ticket" : /吃饭|餐饮|榴莲/.test(s) ? "food" : /大交通/.test(s) ? "big_trans"
      : /^(?:车|车辆|油费|租车)$|车辆|高速|加油|油费|租车|打车|当地交通/.test(s) ? "car"
      : /^交通$/.test(s) ? (/加油|燃油|高速|路程|油费|租车/.test(spanSubs || "") ? "car" : "trans")
      : /住宿/.test(s) ? "hotel" : /补充|机票/.test(s) ? "big_trans_inline" : /其他/.test(s) ? "other" : "";

    const cols = [];
    let lastCat = "";
    for (let c = 0; c < colCount; c++) {
      const top = topHeaders[c].replace(/\s+/g, ""), sub = hasSub ? cellStr(grid, headerRow + 1, c).replace(/\s+/g, "") : "";
      const spanSubs = (hasSub && hSpan[c])
        ? Array.from({ length: hSpan[c].e - hSpan[c].s + 1 }, (_, k) => cellStr(grid, headerRow + 1, hSpan[c].s + k).replace(/\s+/g, "")).join("|")
        : sub;
      let role = "extra_note", cat = "";
      if (/^日期/.test(top)) role = "date";
      else if (/^序号$/.test(top)) role = "seq";
      else if (/^(?:目的地|出发-目的)$/.test(top)) role = "dest";
      else if (/^出发$/.test(top)) role = "dep";
      else if (/^到达$/.test(top)) role = "arr";
      else if (/行程/.test(top)) role = "itinerary";
      else if (hasSub) {
        cat = catOf(top, spanSubs);
        if (cat === "big_trans_inline") role = "big_trans_inline";
        else if (cat) {
          if (/门票|票价|价格|房价|餐费|金额|预算|费用|花费/.test(sub)) role = "cost";
          else if (/名称|店名|地点|高速|燃油|加油|路程/.test(sub)) role = "name";
          else if (sub) role = "ignore";
          else if (hSpan[c] && hSpan[c].e - hSpan[c].s === 1) role = c === hSpan[c].s ? "name" : "cost";
          else role = "name";
        }
      } else if (/^(?:门票|票价|价格|房价|餐费|金额|预算|费用|花费)$/.test(top)) {
        cat = lastCat || (top === "门票" ? "ticket" : "other"); role = "cost";
      } else {
        cat = catOf(top, "");
        if (cat === "trans") role = "trans_note";
        else if (cat) { role = "name"; lastCat = cat; }
      }
      cols.push({ c, role, cat, top, sub });
    }
    return { headerRow, dataStartRow: hasSub ? headerRow + 2 : headerRow + 1, cols };
  }

  const PROV_MUSEUMS = { "哈尔滨": "黑龙江省博物馆", "长春": "吉林省博物院", "沈阳": "辽宁省博物馆", "成都": "四川博物院", "福州": "福建博物院", "西安": "陕西历史博物馆" };
  const CITY_ALIASES = { "右旗": "苏尼特右旗", "大兴": "北京", "家": "北京", "北京家": "北京", "京": "北京", "津": "天津", "沪": "上海", "那霸": "冲绳", "琉森": "卢塞恩", "夏威夷": "檀香山" };
  const CN_DIGITS = { "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };
  const EXTRA_WORLD_CITY_NAMES = [
    "上海", "广州", "深圳", "杭州", "南京", "苏州", "武汉", "长沙", "重庆", "昆明", "大理", "丽江", "桂林", "三亚", "海口", "青岛", "济南", "郑州", "洛阳", "贵阳", "拉萨", "乌鲁木齐",
    "东京", "大阪", "京都", "札幌", "冲绳", "那霸", "福冈", "名古屋", "首尔", "釜山", "济州",
    "伦敦", "爱丁堡", "巴黎", "尼斯", "里昂", "柏林", "慕尼黑", "法兰克福", "罗马", "米兰", "威尼斯", "佛罗伦萨", "那不勒斯",
    "巴塞罗那", "马德里", "里斯本", "阿姆斯特丹", "布鲁塞尔", "苏黎世", "因特拉肯", "卢塞恩", "日内瓦", "采尔马特",
    "维也纳", "布拉格", "布达佩斯", "雅典", "圣托里尼", "雷克雅未克", "奥斯陆", "斯德哥尔摩", "赫尔辛基", "莫斯科", "圣彼得堡", "伊斯坦布尔",
    "迪拜", "阿布扎比", "多哈", "开罗", "卢克索", "卡萨布兰卡", "马拉喀什", "内罗毕", "开普敦",
    "纽约", "华盛顿", "波士顿", "芝加哥", "迈阿密", "奥兰多", "洛杉矶", "旧金山", "拉斯维加斯", "西雅图", "檀香山",
    "温哥华", "多伦多", "班夫", "墨西哥城", "坎昆", "利马", "库斯科", "里约热内卢", "布宜诺斯艾利斯",
    "悉尼", "墨尔本", "布里斯班", "黄金海岸", "凯恩斯", "奥克兰", "皇后镇", "基督城"
  ];
  const CHINA_MAINLAND_PROVS = new Set([
    "北京市", "天津市", "河北省", "山西省", "内蒙古自治区", "辽宁省", "吉林省", "黑龙江省",
    "上海市", "江苏省", "浙江省", "安徽省", "福建省", "江西省", "山东省", "河南省",
    "湖北省", "湖南省", "广东省", "广西壮族自治区", "海南省", "重庆市", "四川省", "贵州省",
    "云南省", "西藏自治区", "陕西省", "甘肃省", "青海省", "宁夏回族自治区", "新疆维吾尔自治区"
  ]);
  const AMBIGUOUS_CITY_TOKENS = new Set(["东方", "兴安", "白沙", "和平", "中央", "高原", "北部", "南部", "东部", "西部", "中部", "首都"]);
  const KNOWN_CITY_NAMES = Array.from(new Set(
    BUILTIN_PLACES.flatMap(bp => {
      const c = bp.city.replace(/[市县区州盟]$/, "");
      const k0 = bp.keys[0];
      return (c.length >= 2 ? [c] : []).concat(/寺|庙|宫|祠|洞|窟|壁|墓|陵|山|湖|池|谷|湾|滩|牧场|公园|虎园|博物馆|纪念馆|教堂|面馆|削面|火山群|天路/.test(k0) ? [] : [k0]);
    }).concat(EXTRA_WORLD_CITY_NAMES).filter(s => s && s.length >= 2)
  ));
  const knownCitySet = new Set(KNOWN_CITY_NAMES);
  let lastSyncedGeoCount = -1;

  function syncDynamicKnownCities() {
    const feats = root && root.BUILTIN_CITIES_GEO && Array.isArray(root.BUILTIN_CITIES_GEO.features)
      ? root.BUILTIN_CITIES_GEO.features
      : [];
    if (feats.length === lastSyncedGeoCount) return KNOWN_CITY_NAMES;
    lastSyncedGeoCount = feats.length;
    const addCity = raw => {
      const s = String(raw || "").trim();
      if (!s || s.length < 2 || s.length > 14 || AMBIGUOUS_CITY_TOKENS.has(s) || knownCitySet.has(s)) return;
      knownCitySet.add(s);
      KNOWN_CITY_NAMES.push(s);
    };
    for (let i = 0; i < feats.length; i++) {
      const pr = feats[i] && feats[i].properties;
      if (!pr) continue;
      const prov = String(pr.province || "").trim();
      if (CHINA_MAINLAND_PROVS.has(prov)) continue;
      if (prov) {
        addCity(prov);
        addCity(prov.replace(/(?:特别行政区|共和国|王国|联邦)$/, ""));
      }
      const nm = String(pr.name || "").trim();
      if (nm) {
        addCity(nm);
        const stripped = nm.replace(/(?:联邦直辖区|首都特区|大都会区|自治州|大区|地区|都|道|府|县|省|州|邦|郡|市)$/, "");
        if (stripped.length >= 2) addCity(stripped);
      }
      if (Array.isArray(pr.aliases)) {
        for (let k = 0; k < pr.aliases.length; k++) {
          const al = String(pr.aliases[k] || "").trim();
          if (/^[\u4e00-\u9fa5]{2,12}$/.test(al)) addCity(al);
        }
      }
    }
    return KNOWN_CITY_NAMES;
  }
  syncDynamicKnownCities();

  const FLIGHT_CODE_GLOBAL_RE = /\b((?:CA|MU|CZ|HU|ZH|MF|3U|SC|FM|9C|HO|GS|JD|UO|AK|SQ|TR|CX|TG|VN|MH|FD|SL|OD|5J|PR|QZ|D7|XJ|VJ|NH|JL|KE|OZ|AF|LH|BA|KL|LX|OS|AY|SK|IB|AZ|TK|SU|EK|QR|EY|SV|MS|ET|UA|AA|DL|AS|HA|AC|AM|LA|QF|JQ|NZ|FJ)\d{2,4})\b/i;
  const TRAIN_KW_GLOBAL_RE = /动卧|高铁|动车|火车|列车|城际|西站动车|新干线|Shinkansen|Nozomi|Hikari|Kodama|KTX|Eurostar|欧洲之星|TGV|ICE|AVE|Frecciarossa|欧铁|冰川快车|黄金列车/i;
  const TRAIN_CODE_GLOBAL_RE = /\b((?:ETS|TGV|ICE|AVE|KTX|Eurostar|Nozomi|Hikari|Kodama|Frecciarossa)\s*\d{1,4}|[GZKT]\d{1,4}|D\d{2,4}|D\d(?=\s*(?:次|动车|动卧|列车)))\b/i;
  const FERRY_KW_GLOBAL_RE = /⛴️|轮渡|渡轮|海峡轮渡|邮轮|游轮|\bferry\b/i;

  function lookupBuiltin(q, contextCities) {
    if (!q) return null;
    let best = null, bestKey = "", bestScore = -1, bestExact = false;
    for (const item of BUILTIN_PLACES) {
      for (const k of item.keys) {
        if (k === q || (q.length >= 2 && k.length >= 2 && (q.includes(k) || k.includes(q)))) {
          const isEx = k === q;
          let score = isEx ? 14 : (q.includes(k) ? 6 : 4);
          if (contextCities.some(cc => item.city.includes(cc) || cc.includes(item.city.replace(/[市县区州盟]$/, "")))) score += 8;
          if (score > bestScore || (score === bestScore && isEx && !bestExact)) {
            bestScore = score; best = item; bestKey = k; bestExact = isEx;
          }
        }
      }
    }
    return best ? { coords: best.coords.slice(), city: best.city, province: best.province, exact: bestExact, matchedKey: bestKey } : null;
  }

  function makeGeoResolver(geoEngine) {
    const unmatched = [];
    let matchedCount = 0;

    function searchOne(rawName, contextCities, corridorCoords, allowCityFallback) {
      let name = String(rawName || "").trim();
      if (!name) return null;
      const preferOverseasNatMuseum = (name === "国博" || name === "国家博物馆") && contextCities.some(c => /吉隆坡|马来西亚/.test(c));
      if (name === "省博") {
        for (const cc of contextCities) { const m = PROV_MUSEUMS[cc.replace(/[市县区]$/, "")]; if (m) { name = m; break; } }
      } else if (name === "辽博") name = "辽宁省博物馆";
      else if (name === "陕历博") name = "陕西历史博物馆";
      else if (preferOverseasNatMuseum) name = "国家博物馆";

      const candidates = [name];
      const noParen = name.replace(/[（(][^）)]*[）)]/g, "").trim();
      if (noParen && !candidates.includes(noParen)) candidates.push(noParen);
      const noStayDur = noParen.replace(/(?:连住\s*)?(?:\d+|[一两二三四五六七])\s*[日晚宿间].*$/g, "").trim();
      if (noStayDur && !candidates.includes(noStayDur)) candidates.push(noStayDur);
      const strippedHotel = noStayDur
        .replace(/(?:国际大酒店|度假酒店|设计师|家庭房|如家派柏|蓝鼎心悦|汉庭|全季|星程|如家|心悦|永盛|悦来|安逸|盛喜|北海洋|银座|天兴|国宾|酒店|民宿|客栈|宾馆|青旅|公寓|GUEST\s*HOUSE|Hotel)/gi, "").trim();
      if (strippedHotel.length >= 2 && !candidates.includes(strippedHotel)) candidates.push(strippedHotel);

      const maxCorridorKm = contextCities.some(cc => /^(?:美国|加拿大|俄罗斯|澳大利亚|巴西|中国|阿根廷)$/.test(cc)) ? 3800 : 950;
      const inCorridor = c => !corridorCoords?.length || corridorCoords.some(ref => haversineKm(c, ref) < maxCorridorKm);

      if (preferOverseasNatMuseum) {
        const b = lookupBuiltin("国家博物馆", ["吉隆坡"]);
        if (b) { matchedCount++; return b; }
      }
      if (geoEngine && typeof geoEngine.searchOffline === "function") {
        for (const q of candidates) {
          if (q === strippedHotel && strippedHotel !== noStayDur) continue;
          try {
            const res = geoEngine.searchOffline(q, 5, { contextCities, city: contextCities[0] || "" });
            for (const hit of (Array.isArray(res) ? res : (res ? [res] : []))) {
              if (hit.typeLabel === "城市中心" || hit.typeLabel === "区县中心") continue;
              if (!hit.exactPoi && !(hit.score >= 165)) continue;
              const c = Array.isArray(hit.coords) ? hit.coords : (Number.isFinite(hit.lng) ? [hit.lng, hit.lat] : null);
              if (c && inCorridor(c)) {
                matchedCount++;
                return { coords: [+c[0], +c[1]], city: hit.city || "", province: hit.province || "", intro: hit.intro || "", hitName: hit.name || "", matchedKey: hit.short_name || hit.name || q };
              }
            }
          } catch (_) { /* ignore */ }
        }
      }
      for (const q of candidates) {
        const b = lookupBuiltin(q, contextCities);
        if (b && b.exact && inCorridor(b.coords)) { matchedCount++; return b; }
      }
      if (geoEngine && typeof geoEngine.searchOffline === "function") {
        for (const q of candidates) {
          try {
            const res = geoEngine.searchOffline(q, 5, { contextCities, city: contextCities[0] || "" });
            for (const hit of (Array.isArray(res) ? res : (res ? [res] : []))) {
              const c = Array.isArray(hit.coords) ? hit.coords : (Number.isFinite(hit.lng) ? [hit.lng, hit.lat] : null);
              if (c && inCorridor(c)) {
                matchedCount++;
                return { coords: [+c[0], +c[1]], city: hit.city || "", province: hit.province || "", intro: hit.intro || "", hitName: hit.name || "", matchedKey: hit.short_name || hit.name || q };
              }
            }
          } catch (_) { /* ignore */ }
        }
      }
      for (const q of candidates) {
        const b = lookupBuiltin(q, contextCities);
        if (b && inCorridor(b.coords)) { matchedCount++; return b; }
      }
      if (allowCityFallback && contextCities.length) {
        const targetCity = contextCities.find(cc => name.includes(cc.replace(/[市县区]$/, ""))) || contextCities[contextCities.length - 1];
        const cityHit = searchOne(targetCity, [targetCity], null, false);
        if (cityHit) return Object.assign({}, cityHit, { approx: true });
      }
      if (unmatched.length < 25 && !unmatched.includes(name)) unmatched.push(name);
      return null;
    }
    return { searchOne, getStats: () => ({ matchedCoordsCount: matchedCount, unmatchedNames: unmatched }) };
  }

  function jitterCoords(base, seed) {
    const a = ((seed * 137.5) % 360) * (Math.PI / 180), r = 0.006 + (seed % 4) * 0.0025;
    return [Number((base[0] + Math.cos(a) * r).toFixed(5)), Number((base[1] + Math.sin(a) * r * 0.8).toFixed(5))];
  }

  function stripLeadingClockTime(str) {
    let s = String(str || "").trim();
    s = s.replace(/^\d{1,2}[)、]\s*/, "").replace(/^\d\.(?!\d)\s*(?=[\u4e00-\u9fa5A-Za-z])/, "");
    s = s.replace(/^(?:凌晨|早上?|上午|中午|下午|傍晚|晚上?|约)?\s*(?:[01]?\d|2[0-4])[.:：][0-5]\d(?:\s*[-—–~至]\s*(?:[01]?\d|2[0-4])[.:：][0-5]\d)?\s*(?:动车到|高铁到|打车到|开车去|出发去|去|到)?\s*/, "");
    s = s.replace(/^(?:凌晨|早上?|上午|中午|下午|傍晚|晚上?)\s*(?:约\s*)?(?:[01]?\d|2[0-4])\s*(?:点半?|点|时)?\s*(?:动车到|高铁到|打车到|开车去|去|到)?\s*(?=(?![号路线窟层楼期区栋井池门街巷湾滩岛山峰湖泉桥塔寺庙宫祠陵墓园场站台口渡])[\u4e00-\u9fa5]{2})/, "");
    s = s.replace(/^(?:[01]?\d|2[0-4])\s*(?:点半?|点|时)\s*(?:动车到|高铁到|打车到|开车去|去|到)?\s*/, "");
    s = s.replace(/^(?:[01]?\d|2[0-4])(?=(?![号路线窟层楼期区栋井池门街巷湾滩岛山峰湖泉桥塔寺庙宫祠陵墓园场站台口渡])[\u4e00-\u9fa5]{2})/, "");
    return s.trim();
  }

  function extractSpotTokenInfo(raw, contextCities) {
    let s = String(raw || "").trim();
    if (!s || /[（(]放弃[）)]|关闭/.test(s)) return { name: "", detailNote: "", rawAlias: "" };
    s = stripLeadingClockTime(s);
    if (/^(?:出石窟|出景区|出园|出城|出站|进古城|进城|进园|进景区|进岛|入内|入园|上山|下山)$/.test(s)) {
      return { name: "", detailNote: "", rawAlias: "" };
    }
    let detailNote = "";
    const parenNotes = [];
    s = s.replace(/[（(]([^）)]*)[）)]/g, (_, inner) => { if (/\d/.test(inner)) parenNotes.push(inner.trim()); return ""; });
    const trailM = /(?<=[^\d\s+])[,，\s]*((?:(?:登临|门票|票价|年票|年卡|套票|联票|现金|摆渡车|电瓶车|观光车|索道|缆车|讲解费?|押金|停车费?)\s*)?\d+(?:\.\d+)?(?:\s*[+*×xX/-]\s*(?:[\u4e00-\u9fa5]{0,5}\s*)?\d+(?:\.\d+)?)*(?:\s*=\s*[^$]*)?(?:rm|RM|元|\$|人|张|圈|停车)?)$/i.exec(s);
    if (trailM && !/^\d+\+\d+$/.test(s.slice(0, trailM.index))) {
      const candPrefix = s.slice(0, trailM.index).trim();
      if (candPrefix.length >= 2 && !/^\d+$/.test(candPrefix)) {
        detailNote = trailM[1].replace(/^[,，\s]+/, "").trim();
        s = candPrefix;
      }
    }
    if (!detailNote && parenNotes.length) detailNote = parenNotes.join("；");

    s = s.replace(/(?:中午\d+结束|接泉水|开上去|看落日|接老大|拍照)$/, "")
      .replace(/(?:拍写真\d*人?|\d+人|门票|年卡|年票|套票|远看|远观|门口|南门仅看佛头|同款照片)$/g, "")
      .replace(/^(?:早饭|早餐|午饭|午餐|晚饭|晚餐)(?=[\d+A-Za-z\u4e00-\u9fa5]{2,})/, "")
      .replace(/^(?:乘坐?|坐|搭)?\s*(?:(?:[A-Z0-9]{2}\d{2,4}\s*)?(?:航班|直飞|飞抵|飞往|转机到?)|(?:新干线|Shinkansen|Nozomi|Hikari|Kodama|KTX|Eurostar|欧洲之星|TGV|ICE|AVE|Frecciarossa|欧铁|冰川快车|黄金列车)(?:\s*\d{1,4})?)\s*(?:前往|直达|去|到|抵达|抵)?\s*/i, "")
      .replace(/^(?:打车到|打车去|打车|步行到|步行去|步行|走路去|地铁到|地铁|开车去|开车上|导航|包车到|包车|坐大巴过关到|过关到|动车到|高铁到|出发去|出发|到达|抵达|前往|去|到)/, "")
      .trim();

    if (/^[\u4e00-\u9fa5]{2,}[寺山塔楼阁宫城墙]下$/.test(s)) s = s.slice(0, -1);
    const rawAlias = s;
    if (/^(?:上?城墙自行车|古城墙自行车|城墙租车)$/.test(s)) {
      s = (contextCities && contextCities.some(c => /大同/.test(c))) ? "大同古城墙" : "古城墙";
      if (!detailNote) detailNote = "城墙自行车";
    }
    if (s === "索菲亚") s = "索菲亚教堂";
    const maxTokLen = /[A-Za-z]/.test(s) ? 32 : 18;
    if (!s || (s.length < 2 && s !== "731") || s.length > maxTokLen) return { name: "", detailNote: "", rawAlias: "" };
    if (/^(?:[东西南北]站|回.+|返回.*|往.+走|投喂肉|炮|各种人|讲解|.*停车.*|看电影.*|^(?!\d+号).*洗浴.*|喝茶.*|拍照.*|牦牛照相|路边.*|玩沙子|大佛VR|GOCITY.*|.*包车|天际滑车.*|新天地划船|洮砚|早饭.*|早餐.*|午饭.*|晚饭.*|.*吃饭|酒店|普通酒店|宾馆|民宿|.*酒店.*|.*早市|在家|买回来|放行李|寄存行李|收拾.*|取车|还车|.*加油.*|补胎|补气|买.*|服务区.*|高速.*|休息.*|写作业|看日落|聚餐|.*飞机|.*机场.*|西站动车|返京|回京|回家|饼子|刀削面|牛肉面|拉面馆|面馆|馄饨|饺子|米线|包子|豆腐脑|烧烤|烤串|火锅|面包|泡面|方便面|桶面)$/.test(s)) {
      return { name: "", detailNote: "", rawAlias: "" };
    }
    return { name: s, detailNote, rawAlias };
  }

  function cleanSpotToken(raw, contextCities) {
    return extractSpotTokenInfo(raw, contextCities).name;
  }

  function parseTicketCellEntries(rawText, cost, contextCities) {
    const raw = String(rawText || "").trim();
    if (!raw) return [];
    const feeClauseRe = /^(?:登临|门票|票价|大门票|小门票|首道票?|摆渡车|电瓶车|观光车|区间车|景交车|索道|缆车|游船|船票|竹筏|讲解费?|导游|耳麦|耳机|押金|保险|停车费?|套票|联票|成人票?|儿童票?|学生票?|老人票?|半价|全价|优惠票?|夜间|日间|现金)?\s*\d+(?:\.\d+)?(?:\s*[+*×xX/-]\s*\d+(?:\.\d+)?)*(?:\s*=\s*[^$]*)?(?:rm|RM|元|\$|人|张|次|圈|往返|单程|停车)?$/i;
    const parts = raw.split(/(?<!\d)[-—\n]+(?!\d)|[，,、]|(?<=[^\d+*×xX/\s-])\+(?=[\u4e00-\u9fa5A-Za-z])/).map(x => x.trim()).filter(Boolean);
    const entries = [];
    for (const part of parts) {
      if (entries.length > 0 && feeClauseRe.test(part)) {
        const prev = entries[entries.length - 1];
        prev.detailNote = prev.detailNote ? (prev.detailNote + "，" + part) : part;
        continue;
      }
      const info = extractSpotTokenInfo(part, contextCities);
      if (!info.name) {
        if (entries.length > 0 && /\d/.test(part)) {
          const prev = entries[entries.length - 1];
          prev.detailNote = prev.detailNote ? (prev.detailNote + "，" + part) : part;
        }
        continue;
      }
      entries.push({ name: info.name, rawAlias: info.rawAlias || info.name, detailNote: info.detailNote, cost: entries.length === 0 ? cost : 0 });
    }
    return entries;
  }

  function extractFoodTokenInfo(raw) {
    const orig = String(raw || "").trim();
    if (!orig || /^\d+(?:\.\d+)?$/.test(orig)) return { name: "", detailNote: "" };
    let s = orig.replace(/[（(][^）)]*[）)]/g, "").replace(/^(?:早饭|早餐|午饭|午餐|晚饭|晚餐|吃)(?=.{2,})/, "").trim();
    let detailNote = "";
    const trailM = /(?<=[^\d\s+])\s*([+\s]*\d+(?:\.\d+)?(?:\s*[+*×xX/-]\s*[\u4e00-\u9fa5A-Za-z]*\s*\d+(?:\.\d+)?)*(?:\s*=\s*\S+)?(?:rm|RM|元)?.*)$/i.exec(s);
    if (trailM) {
      const prefix = s.slice(0, trailM.index).trim();
      if (prefix.length >= 2 && !/^\d+\+?$/.test(prefix)) {
        const tail = trailM[1].trim();
        detailNote = /[\u4e00-\u9fa5]/.test(tail.replace(/(?:rm|RM|元|停车)$/g, "")) ? orig : tail.replace(/^\+\s*/, "");
        s = prefix;
      }
    }
    s = s.replace(/(?:吃饭|总店吃饭)$/, "").trim();
    if (!s || s.length < 2 || s.length > 16) return { name: "", detailNote: "" };
    if (/^(?:路边.*|.*附近.*|早饭.*|早餐.*|.*酒店.*|星程.*|汉庭.*|午饭|晚饭|买.*|自热.*|蜜冰.*|一箱水|冰糕|冰激凌|文创雪糕|.*外卖|泡面.*|桶面.*|方便面.*|服务区.*|高速.*|大列巴.*|香蕉.*|甘蔗.*|冰粉.*|关东煮|蛋挞|豆腐脑|馄饨|饺子|米线|烤串|烧烤|烤鱿鱼|水煮鱼|烧麦|大盘鸡|螃蟹|包子.*|.*早市.*|好想你|飞鹤奶砖.*|.*超市.*|.*便利店.*|.*现金.*|榴莲.*|饼子|刀削面|牛肉面|拉面馆|面馆|熟肉店|饭店)$/.test(s)) {
      return { name: "", detailNote: "" };
    }
    return { name: s, detailNote };
  }

  function cleanFoodToken(raw) {
    return extractFoodTokenInfo(raw).name;
  }

  function foodStemOf(s) {
    const clean = String(s || "").replace(/[（(][^）)]*[）)]/g, "").trim();
    const st = clean.replace(/(?:火锅店?|刀削面|削面|牛肉面|拉面|面馆|烤肉店?|烧烤店?|烤串|牛肉店|饼子夹肉|夹肉|朝鲜饭店|海鲜饭店|总店|分店|古城店|鼓楼店|饭店|餐厅|酒家|小吃)$/g, "").trim();
    return st.length >= 2 ? st : clean;
  }

  function isSameSpotPair(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    const abbrPairs = [["国博", "国家博物馆"], ["辽博", "辽宁省博物馆"], ["陕历博", "陕西历史博物馆"]];
    if (abbrPairs.some(([x, y]) => (a === x && b === y) || (a === y && b === x))) return true;
    if ((a === "省博" && /省博物[馆院]/.test(b)) || (b === "省博" && /省博物[馆院]/.test(a))) return true;
    const isCaveA = /^(?:探洞体验|井下探秘)$/.test(a), isCaveB = /^(?:探洞体验|井下探秘)$/.test(b);
    const isMineA = /晋华宫/.test(a), isMineB = /晋华宫/.test(b);
    if ((isCaveA && isMineB) || (isMineA && isCaveB)) return true;
    if (/城墙/.test(a) && /城墙/.test(b)) return true;
    const ka = a.replace(/(?:国家矿山公园|矿山公园|国家森林公园|国家地质公园|遗址纪念馆|风景名胜区|风景区|景区)$/g, "") || a;
    const kb = b.replace(/(?:国家矿山公园|矿山公园|国家森林公园|国家地质公园|遗址纪念馆|风景名胜区|风景区|景区)$/g, "") || b;
    if (ka === kb && ka.length >= 2) return true;
    if (a.length >= 2 && b.length >= 2 && (a.endsWith(b) || b.endsWith(a) || (ka.length >= 2 && kb.length >= 2 && (a.startsWith(kb) || b.startsWith(ka))))) return true;
    return false;
  }

  function isSameFoodSpot(spotName, foodName) {
    if (!spotName || !foodName) return false;
    if (spotName === foodName) return true;
    const sa = foodStemOf(spotName), sb = foodStemOf(foodName);
    if (sa && sb && sa.length >= 2 && sb.length >= 2 && (sa === sb || sa.includes(sb) || sb.includes(sa))) return true;
    return false;
  }

  function formatIsoDate(year, dateLabel, refStart) {
    const raw = String(dateLabel || "").trim();
    if (!raw) return "";
    if (/^20\d{2}-\d{2}-\d{2}$/.test(raw)) return raw;
    if (!year) return raw;
    const m = /^(1[0-2]|0?[1-9])[./月-]([12]\d|3[01]|0?[1-9])(?![\d])/.exec(raw);
    if (!m) return raw;
    const mo = parseInt(m[1], 10);
    let dy = parseInt(m[2], 10);
    let yr = year;
    if (refStart) {
      if (mo < refStart.mo) yr = year + 1;
      else if (mo === refStart.mo && dy < refStart.dy && dy * 10 <= 31 && dy * 10 >= refStart.dy) dy *= 10;
    }
    return `${yr}-${String(mo).padStart(2, "0")}-${String(dy).padStart(2, "0")}`;
  }

  function parseStayNights(hRaw, mergedDaySpan) {
    const s = String(hRaw || "");
    const m = /(?:连住\s*)?(\d+|[两二三四五六七])\s*[日晚宿]/.exec(s);
    if (m) {
      const n = CN_DIGITS[m[1]] || parseInt(m[1], 10);
      if (n >= 2 && n <= 15) return n;
    }
    if (/连住/.test(s) && mergedDaySpan >= 2) return mergedDaySpan;
    return 1;
  }

  function cleanHotelDisplayName(hRaw, hit) {
    let s = String(hRaw || "").trim();
    s = s.replace(/(?:连住\s*)?(?:\d+|[两二三四五六七])\s*[日晚宿]/g, "")
      .replace(/(?:\d+|[一两二三四])\s*间(?:房)?/g, "")
      .replace(/[-—\s]*(?:家庭房|标间|大床房)?\s*\d+(?:\.\d+)?(?:\s*[+]\s*\d+(?:\.\d+)?\$?)?$/g, "")
      .trim() || String(hRaw || "").trim();
    const hitNoParen = hit?.hitName ? String(hit.hitName).replace(/[（(][^）)]*[）)]/g, "").trim() : "";
    if (hitNoParen && hitNoParen.startsWith(s) && /酒店|宾馆|民宿|客栈|山庄|公馆/.test(hitNoParen) && !/酒店|宾馆|民宿|客栈|山庄|公馆|公寓|青旅|雅居|Hotel|HOUSE/i.test(s)) {
      return hitNoParen;
    }
    return s;
  }

  function extractClockTag(rawClause) {
    const s = String(rawClause || "").trim();
    let m = /^(?:凌晨|早上?|上午|中午|下午|傍晚|晚上?)?\s*([012]?\d)[.:：]([0-5]\d)(?![\d])/.exec(s);
    if (m && +m[1] <= 23) return `${String(+m[1]).padStart(2, "0")}:${m[2]}`;
    m = /^(?:凌晨|早上?|上午|中午|下午|傍晚|晚上?)?\s*([012]?\d)\s*(?:点半|时半)/.exec(s);
    if (m && +m[1] <= 23) return `${String(+m[1]).padStart(2, "0")}:30`;
    m = /^(?:凌晨|早上?|上午|中午|下午|傍晚|晚上?)\s*([012]?\d)\s*(?:点|时)?(?![\d+])/.exec(s);
    if (m && +m[1] <= 23) return `${String(+m[1]).padStart(2, "0")}:00`;
    m = /^([12]\d)(?=[\u4e00-\u9fa5])/.exec(s);
    if (m && +m[1] >= 10 && +m[1] <= 23 && !/^[12]\d(?:号|路|街|巷|窟|层|日|天|人|元)/.test(s)) return `${m[1]}:00`;
    return "";
  }

  function buildDayRouteTitle(dayRouteSpots, destClean, dayCode) {
    if (destClean) return destClean;
    const dedup = [];
    for (const s of dayRouteSpots) {
      const nm = String(s.short_name || s.name || "").trim();
      if (!nm) continue;
      if (!dedup.length || dedup[dedup.length - 1].nm !== nm) dedup.push({ nm, s });
    }
    if (!dedup.length) return dayCode + " 行程";
    if (dedup.length <= 6) return dedup.map(x => x.nm).join(" → ");

    const keepIdx = new Set([0, dedup.length - 1]);
    if (dedup.length >= 3) {
      const pen = dedup[dedup.length - 2].s, last = dedup[dedup.length - 1].s;
      if (haversineKm(pen.coords, last.coords) >= 25 || last.price_badge === "返程") {
        keepIdx.add(dedup.length - 2);
      }
    }
    const midPool = [];
    for (let i = 1; i < dedup.length - 1; i++) {
      if (keepIdx.has(i)) continue;
      if (dedup[i].s.category !== "food") midPool.push(i);
    }
    const slots = Math.max(1, 6 - keepIdx.size);
    if (midPool.length <= slots) {
      midPool.forEach(i => keepIdx.add(i));
    } else {
      for (let k = 0; k < slots; k++) {
        const pick = midPool[Math.round((k * (midPool.length - 1)) / Math.max(1, slots - 1))];
        keepIdx.add(pick);
      }
    }
    return dedup.filter((_, idx) => keepIdx.has(idx)).map(x => x.nm).join(" → ");
  }

  function detectReturnHomeFromText(itinText, resolver) {
    const s = String(itinText || "").trim();
    if (!s) return null;
    const clauses = s.split(/[-—–→➔;；,，、\n]+/).map(x => x.trim()).filter(Boolean);
    if (!clauses.length) return null;
    const lastRaw = clauses[clauses.length - 1];
    const timeTag = extractClockTag(lastRaw);
    const lastClean = stripLeadingClockTime(lastRaw);
    let m = /^([\u4e00-\u9fa5]{2,4})家$/.exec(lastClean);
    if (m) {
      const city = CITY_ALIASES[m[1]] || m[1];
      if (KNOWN_CITY_NAMES.includes(city)) {
        const hit = resolver.searchOne(city, [city], null, false);
        if (hit) return { city, dispName: lastClean, rawClause: lastRaw, timeTag, hit };
      }
    }
    m = /^(?:返回|回)(京|津|沪|[\u4e00-\u9fa5]{2,4})(?:家)?$/.exec(lastClean) || /^返(京|津|沪)$/.exec(lastClean);
    if (m) {
      const city = CITY_ALIASES[m[1]] || m[1];
      if (KNOWN_CITY_NAMES.includes(city)) {
        const hit = resolver.searchOne(city, [city], null, false);
        if (hit) return { city, dispName: `${city}（返程）`, rawClause: lastRaw, timeTag, hit };
      }
    }
    return null;
  }

  function interpretSheet(sheet, options = {}) {
    syncDynamicKnownCities();
    const { grid, merges, rowCount, colCount } = sheet;
    const { headerRow, dataStartRow, cols } = detectColumns(sheet);
    const engine = options.geoEngine || (root && root.GeoRoutingEngine) || null;
    const resolver = makeGeoResolver(engine);

    let title = "";
    for (let r = 0; r < headerRow; r++) {
      const vals = Array.from({ length: colCount }, (_, c) => cellStr(grid, r, c)).filter(Boolean);
      if (vals.length >= 1 && vals.length <= 2) { title = vals[0]; break; }
    }
    if (!title) title = String(options.fileName || sheet.name || "Excel旅行攻略地图").replace(/^.*[\\/]/, "").replace(/\.xlsx$/i, "").trim() || "Excel旅行攻略地图";

    const yearM = /(?:^|[^\d])(20[1-3]\d)(?:[01]?\d[0-3]\d|(?!\d))/.exec(title + " " + String(options.fileName || ""));
    const inferredYear = yearM ? parseInt(yearM[1], 10) : 0;

    const colIdx = role => cols.find(x => x.role === role)?.c ?? -1;
    const dateCol = colIdx("date"), seqCol = colIdx("seq"), destCol = colIdx("dest"), depCol = colIdx("dep"), arrCol = colIdx("arr"), itinCol = colIdx("itinerary");
    const hasDestColumn = destCol >= 0 || depCol >= 0 || arrCol >= 0;
    const inVMerge = (r, c) => c >= 0 && merges.some(m => m.s.c <= c && c <= m.e.c && m.s.r < r && r <= m.e.r);

    const rawDayGroups = [];
    let cur = null, summaryTotal = 0, summaryNote = "";
    for (let r = dataStartRow; r < rowCount; r++) {
      const rowVals = Array.from({ length: colCount }, (_, c) => cellStr(grid, r, c)).filter(Boolean);
      if (!rowVals.length) continue;
      const lead = [0, 1, 2].map(c => cellStr(grid, r, c)).find(Boolean) || "";
      if (/^(?:合计|总计|小计|公共|人均|备注|注[:：]|住[:：]|其中[:：]|其他$)/.test(lead)) {
        if (/^合计|^总计/.test(lead) && !summaryTotal) {
          const eqM = /=(\d+(?:\.\d+)?)(?:[^\d.+*/-]|$)/.exec(lead), colM = /(?:合计|总计)\s*[:：]?\s*(\d+(?:\.\d+)?)(?:\s|$)/.exec(lead);
          summaryTotal = eqM ? +eqM[1] : (colM ? +colM[1] : evalCostExpr(cellStr(grid, r, 1)));
        }
        if (/备注|住[:：]|其中[:：]/.test(lead)) summaryNote = rowVals.join(" ");
        continue;
      }
      if (summaryTotal > 0) continue;

      let rawDate = dateCol >= 0 ? cellStr(grid, r, dateCol) : "", rawSeq = seqCol >= 0 ? cellStr(grid, r, seqCol) : "";
      if (/^\d{5}(?:\.\d+)?$/.test(rawDate) && +rawDate >= 20000 && +rawDate < 80000) rawDate = serialToDateStr(+rawDate);
      const mergedCont = inVMerge(r, dateCol) || (dateCol < 0 && inVMerge(r, seqCol));
      if (!mergedCont && (/^D\d+/i.test(rawSeq) || /^D\d+/i.test(rawDate) || (rawDate !== "" && (!cur || rawDate !== cur.rawDate)) || !cur)) {
        cur = { rawDate, rawSeq, rows: [r] }; rawDayGroups.push(cur);
      } else cur.rows.push(r);
    }

    let nextDayNum = rawDayGroups.length && /^D0\b/i.test(rawDayGroups[0].rawSeq || rawDayGroups[0].rawDate) ? 0 : 1;
    rawDayGroups.forEach((g, idx) => {
      const m = /^D(\d+)/i.exec(g.rawSeq) || /^D(\d+)/i.exec(g.rawDate);
      if (m && (idx === 0 || parseInt(m[1], 10) >= nextDayNum)) nextDayNum = parseInt(m[1], 10);
      g.dayCode = "D" + nextDayNum++;
      g.dateLabel = g.rawDate.replace(/^D\d+\s*[/|-]\s*/i, "").trim();
    });

    const titleCities = KNOWN_CITY_NAMES.filter(cn => title.includes(cn));
    let tripHomeInfo = null;
    if (rawDayGroups.length >= 1 && itinCol >= 0) {
      const lastG = rawDayGroups[rawDayGroups.length - 1];
      const lastItin = lastG.rows.map(r => cellStr(grid, r, itinCol)).filter(Boolean).join("；");
      tripHomeInfo = detectReturnHomeFromText(lastItin, resolver);
    }

    const spots = [], days = [], ticketGuide = [], dailyExpenses = [];
    const catTotals = { "大交通": 0, "当地交通/车辆": 0, "住宿": 0, "餐饮": 0, "门票": 0, "其他": 0 };
    const catFxMeta = {};
    const fxRates = {};
    let hotelsCount = 0, foodCount = 0, scenicCount = 0;
    let activeStay = null;

    rawDayGroups.forEach((g, dIdx) => {
      const r0 = g.rows[0];
      const rawDest = destCol >= 0 ? cellStr(grid, r0, destCol)
        : [depCol >= 0 ? cellStr(grid, r0, depCol) : "", arrCol >= 0 ? cellStr(grid, r0, arrCol) : ""].filter(Boolean).join("-");
      const itinTexts = g.rows.map(r => itinCol >= 0 ? cellStr(grid, r, itinCol) : "").filter(Boolean);
      const extraNotes = [];
      g.rows.forEach(r => cols.filter(c => c.role === "extra_note" || c.role === "trans_note").forEach(c => {
        const v = cellStr(grid, r, c.c); if (v) extraNotes.push(v);
      }));

      const dayReturnHome = detectReturnHomeFromText(itinTexts.join("；"), resolver);
      const destClean = rawDest.replace(/\d{1,2}[.:：]\d{2}(?:\s*[-—–~至]\s*\d{1,2}[.:：]\d{2})?/g, "").replace(/[（(][^）)]*[）)]/g, "").replace(/\/凌晨.*$/, "").trim();
      const rawCities = destClean ? destClean.split(/\s*(?:--|—|–|->|→|➔|-|\/|至|、)\s*/).map(s => CITY_ALIASES[s] || s).filter(Boolean) : [];
      if (!rawCities.length) {
        const scan = itinTexts.join(" ")
          .replace(/(?:澳门)?(?:威尼斯人|巴黎人|伦敦人)/g, " ")
          .replace(/维也纳(?:国际|3好|智好|皇家)?(?:大?酒店|宾馆)/g, " ");
        const foundWithIdx = [];
        for (const cn of KNOWN_CITY_NAMES) {
          const idx = scan.indexOf(cn);
          if (idx >= 0) foundWithIdx.push({ cn, idx });
        }
        foundWithIdx.sort((a, b) => a.idx - b.idx);
        for (const f of foundWithIdx) {
          if (!rawCities.includes(f.cn) && !rawCities.some(rc => rc.includes(f.cn) || f.cn.includes(rc))) rawCities.push(f.cn);
        }
        if (!rawCities.length) rawCities.push(...titleCities);
      }

      const orderedRaw = rawCities.length >= 2 ? [...rawCities.slice(1), rawCities[0]] : rawCities;
      const searchCtxCities = orderedRaw.length ? [...orderedRaw, ...titleCities.filter(c => !orderedRaw.includes(c))] : titleCities;
      const corridorHits = rawCities.map(c => ({ name: c, hit: resolver.searchOne(c, [c], null, false) })).filter(x => x.hit);
      const corridorCoords = corridorHits.map(x => x.hit.coords);
      if (dIdx === 0 && tripHomeInfo && !corridorCoords.some(c => haversineKm(c, tripHomeInfo.hit.coords) < 5)) {
        corridorCoords.unshift(tripHomeInfo.hit.coords);
      }

      const transNotes = [...extraNotes];
      g.rows.forEach(r => cols.filter(c => c.role === "name" && (c.cat === "big_trans" || c.cat === "trans")).forEach(c => {
        const v = cellStr(grid, r, c.c); if (v) transNotes.push(v);
      }));
      const fullTrans = [rawDest, ...itinTexts, ...transNotes].join(" ").replace(/旧火车站/g, "");
      const cleanTrans = fullTrans
        .replace(new RegExp("\\b" + g.dayCode + "\\b(?!次)", "gi"), " ")
        .replace(/\b[GS]\d{1,4}\s*(?:高速|国道|省道|公路|环线)/gi, " ");
      const flightCodeM = FLIGHT_CODE_GLOBAL_RE.exec(cleanTrans);
      const trainCodeM = TRAIN_CODE_GLOBAL_RE.exec(cleanTrans);
      const mode = (/飞机|航班|亚航|机票|转机|直飞|飞抵|樟宜机场|成田机场|羽田机场|关西机场|仁川机场|希思罗机场|戴高乐机场/.test(fullTrans) || Boolean(flightCodeM)) ? "flight"
        : ((TRAIN_KW_GLOBAL_RE.test(fullTrans) || Boolean(trainCodeM)) ? "train"
        : (FERRY_KW_GLOBAL_RE.test(fullTrans) ? "ferry" : "drive"));
      const transportNo = mode === "flight"
        ? (flightCodeM ? flightCodeM[1].toUpperCase() : "")
        : (mode === "train" ? ((trainCodeM || /\b([GDZKT]\d{1,4})\b/i.exec(cleanTrans))?.[1]?.replace(/\s+/g, "").toUpperCase() || "") : "");

      let daySpend = 0, dayCarSpend = 0, dayOrigSum = 0;
      const dayCurSet = new Set();
      const dayCarNotes = [];
      const addCost = (k, amt, fxInfo) => {
        if (amt > 0 && Number.isFinite(amt)) {
          catTotals[k] = Number((catTotals[k] + amt).toFixed(2));
          daySpend = Number((daySpend + amt).toFixed(2));
          const cur = (fxInfo && fxInfo.currency) || "CNY";
          const orig = (fxInfo && fxInfo.orig) != null ? fxInfo.orig : amt;
          dayCurSet.add(cur);
          dayOrigSum = Number((dayOrigSum + orig).toFixed(2));
          if (!catFxMeta[k]) catFxMeta[k] = { curSet: new Set(), origSum: 0 };
          catFxMeta[k].curSet.add(cur);
          catFxMeta[k].origSum = Number((catFxMeta[k].origSum + orig).toFixed(2));
        }
      };

      const spotCells = [], foodCells = [], hotelCells = [];
      for (const r of g.rows) {
        for (let ci = 0; ci < cols.length; ci++) {
          const col = cols[ci], val = grid[r][col.c];
          if (val === "" || val == null) continue;
          if (col.role === "big_trans_inline") {
            const s = String(val); if (s.includes("=") || /机票\d/.test(s)) { const fx = evalCostWithFx(s, fxRates); addCost("大交通", fx.cny, fx); }
          } else if (col.role === "cost") {
            const fx = evalCostWithFx(val, fxRates);
            const amt = fx.cny;
            if (amt > 0) {
              let hint = "";
              for (let k = ci - 1; k >= 0; k--) if (cols[k].cat === col.cat && cols[k].role === "name") { hint = cellStr(grid, r, cols[k].c); break; }
              if ((col.cat === "trans" || col.cat === "other") && (/机票|飞机|航班/.test(hint) || FLIGHT_CODE_GLOBAL_RE.test(hint) || TRAIN_KW_GLOBAL_RE.test(hint) || /\b[GDZKT]\d{2,4}\b/i.test(hint))) addCost("大交通", amt, fx);
              else {
                const catName = col.cat === "big_trans" ? "大交通" : (col.cat === "car" || col.cat === "trans") ? "当地交通/车辆"
                  : col.cat === "hotel" ? "住宿" : col.cat === "food" ? "餐饮" : col.cat === "ticket" ? "门票" : "其他";
                addCost(catName, amt, fx);
                if (catName === "当地交通/车辆") {
                  dayCarSpend = Number((dayCarSpend + amt).toFixed(2));
                  const lbl = hint || (!/^(?:价格|金额|费用|花费)$/.test(col.sub || "") ? col.sub : "") || "加油/车费";
                  dayCarNotes.push(`${lbl} ¥${amt}`);
                }
              }
            }
          } else if (col.role === "name") {
            let cost = 0;
            for (let k = ci + 1; k < cols.length; k++) {
              if (cols[k].cat === col.cat && cols[k].role === "cost") { cost = evalCostWithFx(grid[r][cols[k].c], fxRates).cny; break; }
              if (cols[k].role === "name") break;
            }
            const text = String(val).trim();
            if (col.cat === "ticket") spotCells.push({ text, cost, row: r, col: col.c });
            else if (col.cat === "food" && col.top !== "榴莲") foodCells.push({ text, cost, row: r, col: col.c });
            else if (col.cat === "hotel") hotelCells.push({ text, cost, row: r, col: col.c });
          }
        }
      }

      const itinJoined = itinTexts.join(" → ");
      const findItinOrder = (...aliases) => {
        let best = Infinity;
        for (const al of aliases) {
          if (!al) continue;
          const idx = itinJoined.indexOf(al);
          if (idx >= 0 && idx < best) best = idx;
        }
        return Number.isFinite(best) ? best : -1;
      };

      const daySpots = [];
      let insertCounter = 0;
      const pushSpot = (sp, orderKey) => {
        if (!sp.is_hotel && !sp._isHub) {
          const dup = daySpots.find(x => !x.is_hotel && isSameSpotPair(x.name, sp.name));
          if (dup) return dup;
        } else if (!sp.is_hotel && sp._isHub) {
          const dup = daySpots.find(x => !x.is_hotel && x.name === sp.name);
          if (dup) return dup;
        }
        const item = Object.assign({
          id: "", seq: 0, day: g.dayCode,
          day_label: g.dateLabel ? `${g.dayCode} · ${g.dateLabel}` : g.dayCode, branch: "MAIN",
          _order: orderKey != null ? orderKey : (10000 + (++insertCounter)),
          _pendingTg: null, _ticketSum: 0
        }, sp);
        daySpots.push(item);
        return item;
      };

      const timelineItems = [];
      const useCorridorHubs = Boolean(destClean) || (corridorHits.length >= 2 && (mode === "flight" || mode === "train"));
      if (useCorridorHubs && corridorHits.length >= 2) {
        const dep = corridorHits[0], hubName = (mode === "train" && !dep.name.endsWith("站")) ? (dep.name + "站") : dep.name;
        pushSpot({ _isHub: true, category: "scenic", is_hotel: false, color_tag: "core", name: hubName, short_name: hubName.slice(0, 12), province: dep.hit.province || "", city: dep.hit.city || dep.name, coords: dep.hit.coords, price_badge: "出发", intro: `${g.dayCode} 出发地` }, -1000);
      } else if (dIdx === 0 && !destClean && tripHomeInfo && itinTexts.length > 0 &&
        /^(?:凌晨|早上?|上午|中午|下午|晚上?)?\s*(?:\d{1,2}[.:：]\d{1,2}|\d{1,2}\s*点半?)?\s*出发(?:[,，、\s-—]|$)/.test(itinTexts[0].trim())) {
        const hh = tripHomeInfo.hit;
        const depClock = extractClockTag(itinTexts[0]);
        if (depClock) timelineItems.push(`${depClock} ${tripHomeInfo.city}出发`);
        pushSpot({
          _isHub: true, category: "city", is_hotel: false, color_tag: "core",
          name: `${tripHomeInfo.city} · 出发`, short_name: `${tripHomeInfo.city}出发`,
          province: hh.province || "", city: hh.city || tripHomeInfo.city, coords: hh.coords,
          visit_duration: depClock ? `${depClock} 出发` : "出发点",
          price_badge: "出发",
          intro: `${g.dayCode} ${depClock ? depClock + " " : ""}从${tripHomeInfo.city}自驾出发${dayCarSpend > 0 ? `（当日车辆/加油 ¥${dayCarSpend}）` : ""}。`
        }, -1000);
      }

      const transDocNote = (useCorridorHubs && corridorHits.length >= 2) ? (mode === "flight" ? "直飞航班" : (mode === "train" ? "高铁动车" : "")) : "";

      // 1) Extract chronological stops from itinerary & extra notes
      const scanPool = [...itinTexts, ...extraNotes].join("；").replace(/[\u4e00-\u9fa5]{2,4}[:：]/g, "；");
      for (const rawTok of scanPool.split(/[-—–→➔;；,，、\n]+/)) {
        const trimmedRaw = rawTok.trim();
        if (!trimmedRaw) continue;
        if (dayReturnHome && trimmedRaw === dayReturnHome.rawClause) continue;
        const clockTag = extractClockTag(trimmedRaw);
        const info = extractSpotTokenInfo(trimmedRaw, searchCtxCities);
        const tok = info.name;
        if (!tok || rawCities.includes(tok)) {
          const bareAct = stripLeadingClockTime(trimmedRaw);
          if (clockTag && /出石窟|抵达|到达/.test(bareAct) && !timelineItems.some(t => t.startsWith(clockTag))) timelineItems.push(`${clockTag} ${bareAct}`);
          continue;
        }
        if (dayReturnHome && tok === dayReturnHome.dispName) continue;
        const hit = resolver.searchOne(tok, searchCtxCities, corridorCoords, false);
        if (hit) {
          const useMatchedKey = Boolean(hit.matchedKey && hit.matchedKey.length >= 3 && tok.length > hit.matchedKey.length + 2 && (!hit.hitName || !hit.hitName.includes(tok)) && !/城墙|矿山公园/.test(tok));
          const disp = useMatchedKey ? hit.matchedKey : tok;
          const isTransitHub = /^(?!旧火车站).*(?:机场|航站楼|高铁站|火车站|动车站|客运站|[东西南北]站)$/.test(disp);
          const ord = findItinOrder(trimmedRaw, info.rawAlias, disp, tok);
          if (clockTag) timelineItems.push(`${clockTag} ${disp}`);
          const beforeLen = daySpots.length;
          pushSpot({
            category: "scenic", is_hotel: false, color_tag: isTransitHub ? "core" : "green", name: disp, short_name: disp.slice(0, 12),
            province: hit.province || "", city: hit.city || searchCtxCities[0] || "", coords: hit.coords,
            visit_duration: clockTag ? `${clockTag} 到达` : "",
            price_badge: "打卡", doc_note: info.detailNote || (daySpots.length === 1 ? transDocNote : ""),
            intro: hit.intro || `${g.dayCode} 行程节点`
          }, ord >= 0 ? ord : (15000 + (++insertCounter)));
          if (daySpots.length > beforeLen) scenicCount++;
        }
      }

      // 2) Apply ticket/scenic cells: upgrade matching spot in-place or insert at chronological index
      for (const sc of spotCells) {
        const entries = parseTicketCellEntries(sc.text, sc.cost, searchCtxCities);
        entries.forEach((ent, idx) => {
          const existing = daySpots.find(x => !x.is_hotel && !x._isHub && isSameSpotPair(x.name, ent.name));
          if (existing) {
            if (!existing.color_tag || existing.color_tag === "core") existing.color_tag = "green";
            const noteText = (ent.rawAlias && ent.rawAlias !== existing.name && ent.detailNote && !ent.detailNote.includes(ent.rawAlias))
              ? `${ent.rawAlias}：${ent.detailNote}` : (ent.detailNote || (ent.rawAlias !== existing.name ? ent.rawAlias : ""));
            if (ent.name.length > existing.name.length && (ent.name.endsWith(existing.name) || existing.name === "国博")) {
              const betterHit = resolver.searchOne(ent.name, searchCtxCities, corridorCoords, false);
              existing.name = ent.name;
              existing.short_name = ent.name.slice(0, 12);
              if (betterHit && !betterHit.approx) existing.coords = betterHit.coords;
            }
            if (ent.cost > 0) {
              existing._ticketSum = Number(((existing._ticketSum || 0) + ent.cost).toFixed(2));
              existing.is_paid = true;
              existing.price_badge = "¥" + existing._ticketSum;
              const combinedNote = existing.ticket_adult && noteText && !existing.ticket_adult.includes(noteText)
                ? `${existing.ticket_adult}；${noteText}` : (noteText || existing.ticket_adult || "");
              if (combinedNote) { existing.ticket_adult = combinedNote; existing.doc_note = combinedNote; }
              existing._pendingTg = { day: g.dayCode, name: existing.name, price: "¥" + existing._ticketSum, adult: combinedNote || ("¥" + existing._ticketSum), tips: combinedNote || "" };
            } else {
              if (existing.price_badge === "打卡") existing.price_badge = "免费";
              if (noteText && !existing.doc_note) existing.doc_note = noteText;
            }
            return;
          }
          const hit = resolver.searchOne(ent.name, searchCtxCities, corridorCoords, true);
          if (!hit) return;
          const ord = findItinOrder(ent.rawAlias, ent.name);
          const beforeLen = daySpots.length;
          const sp = pushSpot({
            category: "scenic", is_hotel: false, color_tag: "green", name: ent.name, short_name: ent.name.slice(0, 12),
            province: hit.province || "", city: hit.city || searchCtxCities[0] || "",
            coords: hit.approx ? jitterCoords(hit.coords, spots.length + daySpots.length + idx + 1) : hit.coords,
            is_paid: ent.cost > 0, price_badge: ent.cost > 0 ? ("¥" + ent.cost) : "免费",
            ticket_adult: ent.detailNote || "",
            doc_note: ent.detailNote || (daySpots.length === 1 ? transDocNote : ""),
            intro: hit.intro || `${g.dayCode} 游览景点`
          }, ord >= 0 ? ord : (10000 + (++insertCounter)));
          if (daySpots.length > beforeLen) {
            scenicCount++;
            if (ent.cost > 0) {
              sp._ticketSum = ent.cost;
              sp._pendingTg = { day: g.dayCode, name: ent.name, price: "¥" + ent.cost, adult: ent.detailNote || ("¥" + ent.cost), tips: ent.detailNote || "" };
            }
          }
        });
      }

      // 3) Apply food cells: upgrade matching spot to yellow food pin or insert at chronological index
      let dayFood = 0;
      for (const fc of foodCells) {
        for (const ln of fc.text.split(/[\n、，,]+/)) {
          if (dayFood >= 4) break;
          const fInfo = extractFoodTokenInfo(ln);
          const fname = fInfo.name;
          if (!fname) continue;
          const existing = daySpots.find(x => !x.is_hotel && !x._isHub && isSameFoodSpot(x.name, fname));
          if (existing) {
            if (existing.category !== "food") {
              if (existing.category === "scenic") scenicCount = Math.max(0, scenicCount - 1);
              existing.category = "food";
              existing.color_tag = "yellow";
              foodCount++;
              dayFood++;
            }
            if (fc.cost > 0) {
              existing.is_paid = true;
              existing.price_badge = "¥" + fc.cost;
            } else if (!existing.is_paid) {
              existing.price_badge = "美食";
            }
            if (fInfo.detailNote) existing.doc_note = fInfo.detailNote;
            if (!existing.intro || /行程节点/.test(existing.intro)) existing.intro = "特色餐饮美食打卡";
            continue;
          }
          const arrFallbackCity = (rawCities.length ? rawCities[rawCities.length - 1] : titleCities[titleCities.length - 1]) || "";
          const exact = resolver.searchOne(fname, searchCtxCities, corridorCoords, false);
          const refSpots = daySpots.filter(x => !x._isHub);
          const base = exact ? exact.coords : (refSpots.length ? refSpots[refSpots.length - 1].coords : (corridorCoords[corridorCoords.length - 1] || [116.4074, 39.9042]));
          const ord = findItinOrder(fname, foodStemOf(fname));
          const beforeLen = daySpots.length;
          pushSpot({
            category: "food", is_hotel: false, color_tag: "yellow", name: fname, short_name: fname.slice(0, 12),
            province: exact?.province || "", city: exact?.city || arrFallbackCity,
            coords: exact ? exact.coords : jitterCoords(base, spots.length + daySpots.length + dayFood + 3),
            is_paid: fc.cost > 0, price_badge: fc.cost > 0 ? ("¥" + fc.cost) : "美食",
            doc_note: fInfo.detailNote || "", intro: exact?.intro || "特色餐饮美食打卡"
          }, ord >= 0 ? ord : (20000 + (++insertCounter)));
          if (daySpots.length > beforeLen) { dayFood++; foodCount++; }
        }
      }

      // 4) Hotel cells & multi-night stay continuity
      let dayHasHotel = false;
      for (const hc of hotelCells) {
        const hRaw = hc.text.trim();
        if (!hRaw || /^\d+$/.test(hRaw) || /^(?:卧铺|动卧|车上|家|.*周边)$/.test(hRaw)) continue;
        const arrCity = (rawCities.length ? rawCities[rawCities.length - 1] : titleCities[titleCities.length - 1]) || "";
        const hQuery = /^(?:酒店|普通酒店|宾馆)$/.test(hRaw) && arrCity ? (arrCity + hRaw) : hRaw;
        const hit = resolver.searchOne(hQuery, arrCity ? [arrCity, ...searchCtxCities] : searchCtxCities, corridorCoords, true);
        const base = hit ? hit.coords : (corridorCoords[corridorCoords.length - 1] || [116.4074, 39.9042]);

        const mg = merges.find(m => m.s.c <= hc.col && hc.col <= m.e.c && m.s.r <= hc.row && hc.row <= m.e.r);
        const mergedDaySpan = mg ? rawDayGroups.filter(dg => dg.rows.some(rr => rr >= mg.s.r && rr <= mg.e.r)).length : 1;
        const nights = parseStayNights(hRaw, mergedDaySpan);
        const dispHotel = cleanHotelDisplayName(hQuery, hit);
        const shortHotel = dispHotel.replace(/(?:国际大酒店|度假酒店|大酒店|酒店|宾馆|客栈)$/g, "").trim() || dispHotel;
        const endStayIdx = Math.min(rawDayGroups.length - 1, dIdx + nights - 1);
        const stayTag = nights >= 2 && endStayIdx > dIdx
          ? `🏨 ${g.dayCode}-${rawDayGroups[endStayIdx].dayCode}连住`
          : `🏨 ${g.dayCode}住宿`;

        hotelsCount++; dayHasHotel = true;
        const hSpot = pushSpot({
          category: "stay", is_hotel: true, color_tag: "hotel", stay_tag: stayTag,
          name: dispHotel, short_name: shortHotel.slice(0, 12), province: hit?.province || "", city: hit?.city || arrCity,
          coords: (!hit || hit.approx) ? jitterCoords(base, spots.length + daySpots.length + 7) : hit.coords,
          visit_duration: nights >= 2 ? `连住${nights}晚` : "",
          is_paid: hc.cost > 0, price_badge: hc.cost > 0 ? ("¥" + hc.cost) : "",
          doc_note: nights >= 2 && hRaw !== dispHotel ? hRaw : (daySpots.length === 1 ? transDocNote : ""),
          priority: 1, intro: hit?.intro || (nights >= 2 ? `${g.dayCode}-${rawDayGroups[endStayIdx].dayCode} 连住${nights}晚酒店` : `${g.dayCode} 入住酒店`)
        }, 30000 + (++insertCounter));

        if (nights >= 2) {
          activeStay = { spot: hSpot, startIdx: dIdx, validThroughMorningIdx: dIdx + nights };
        } else {
          activeStay = null;
        }
      }

      // 5) Final return-home stop (e.g. "北京家") or intercity arrival hub
      if (dayReturnHome) {
        const hh = dayReturnHome.hit;
        const arrClock = dayReturnHome.timeTag || "";
        if (arrClock) timelineItems.push(`${arrClock} 返程抵${dayReturnHome.city}`);
        pushSpot({
          _isHub: true, category: "city", is_hotel: false, color_tag: "core",
          name: dayReturnHome.dispName, short_name: dayReturnHome.dispName.slice(0, 12),
          province: hh.province || "", city: hh.city || dayReturnHome.city, coords: hh.coords,
          visit_duration: arrClock ? `${arrClock} 返程到家` : "返程终点",
          price_badge: "返程",
          doc_note: [arrClock ? `${arrClock} 抵达${dayReturnHome.dispName}` : "", dayCarNotes.join("、")].filter(Boolean).join(" · "),
          intro: `${g.dayCode} 返程终点：结束当地游览后沿城际高速返程${arrClock ? `，${arrClock} 抵达${dayReturnHome.dispName}` : `回到${dayReturnHome.city}`}${dayCarSpend > 0 ? `（当日加油/通行 ¥${dayCarSpend}）` : ""}。`
        }, 40000 + (++insertCounter));
      } else if ((useCorridorHubs && corridorHits.length >= 2 && !dayHasHotel) || daySpots.length === 0) {
        if (daySpots.length === 0 && corridorHits.length >= 2) {
          const dep0 = corridorHits[0], depName = (mode === "train" && !dep0.name.endsWith("站")) ? (dep0.name + "站") : dep0.name;
          pushSpot({ _isHub: true, category: "scenic", is_hotel: false, color_tag: "core", name: depName, short_name: depName.slice(0, 12), province: dep0.hit.province || "", city: dep0.hit.city || dep0.name, coords: dep0.hit.coords, price_badge: "出发", intro: `${g.dayCode} 出发地` }, -1000);
        }
        const arr = corridorHits[corridorHits.length - 1];
        if (arr) {
          const hubName = (mode === "train" && !arr.name.endsWith("站")) ? (arr.name + "站") : arr.name;
          pushSpot({ _isHub: true, category: "scenic", is_hotel: false, color_tag: "core", name: hubName, short_name: hubName.slice(0, 12), province: arr.hit.province || "", city: arr.hit.city || arr.name, coords: arr.hit.coords, price_badge: corridorHits.length >= 2 ? "到达" : "途经", doc_note: transDocNote, intro: `${g.dayCode} 目的地` }, 40000 + (++insertCounter));
        }
      }

      // Sort daySpots chronologically and assign final sequential IDs
      daySpots.sort((a, b) => a._order - b._order);
      daySpots.forEach((sp, idx) => {
        sp.id = g.dayCode + "_" + (idx + 1);
        sp.seq = spots.length + 1;
        const tg = sp._pendingTg;
        delete sp._order;
        delete sp._isHub;
        delete sp._pendingTg;
        delete sp._ticketSum;
        spots.push(sp);
        if (tg) ticketGuide.push(Object.assign({ spot_id: sp.id }, tg));
      });

      // Prepend active multi-night hotel ID to subsequent morning's route without duplicating in `spots`
      let dayRouteSpots = daySpots.slice();
      if (!dayHasHotel && activeStay && dIdx > activeStay.startIdx && dIdx <= activeStay.validThroughMorningIdx) {
        if (!daySpots.length || (!daySpots[0].is_hotel && daySpots[0].price_badge !== "出发")) {
          dayRouteSpots = [activeStay.spot, ...daySpots];
        }
      }

      const poly = dayRouteSpots.map(s => s.coords).filter(Boolean);
      let km = 0;
      for (let i = 1; i < poly.length; i++) km += haversineKm(poly[i - 1], poly[i]) * (mode === "drive" ? 1.25 : 1.05);
      km = Math.round(km);
      const routeTitle = buildDayRouteTitle(dayRouteSpots, destClean, g.dayCode);
      const summaryParts = [];
      if (timelineItems.length >= 2) summaryParts.push(`🕒 时间节点：${timelineItems.slice(0, 6).join(" → ")}`);
      if (dayCarNotes.length) summaryParts.push(`⛽ 车辆/停车：${dayCarNotes.join(" · ")}`);

      days.push({
        id: g.dayCode + "_MAIN", day: g.dayCode, date_note: g.dateLabel || "",
        day_title: g.dateLabel ? `${g.dayCode} · ${g.dateLabel}` : g.dayCode,
        name: routeTitle, branch: "MAIN",
        color: mode === "flight" ? "#7c3aed" : (mode === "train" ? "#ea580c" : (mode === "ferry" ? "#0891b2" : DAY_COLORS[dIdx % DAY_COLORS.length])),
        dash: mode === "flight" ? "9,6" : (mode === "train" ? "5,5" : (mode === "ferry" ? "3,5" : null)),
        transport_mode: mode, transport_no: transportNo, transport_detail: "",
        total_km: km > 0 ? `约 ${km} km` : "", normal_time: km > 0 && mode === "drive" ? `约 ${(km / 75).toFixed(1)}h` : "",
        festival_time: km > 0 && mode === "drive" ? `节假日约 ${(km / 60).toFixed(1)}h` : "",
        highway_path: (hasDestColumn && rawCities.length >= 2) ? `${rawCities[0]} ➔ ${rawCities[rawCities.length - 1]}` : "",
        route_order_desc: dayRouteSpots.map(s => s.short_name).join(" → "),
        congestion_summary: summaryParts.join(" ｜ "),
        spot_ids: dayRouteSpots.map(s => s.id), paths: poly.length >= 2 ? [poly] : []
      });
      if (daySpend > 0) {
        const singleDayCur = dayCurSet.size === 1 ? Array.from(dayCurSet)[0] : "CNY";
        dailyExpenses.push({
          day: g.dayCode, date: g.dateLabel, route: routeTitle, amount: daySpend,
          currency: singleDayCur, origAmount: singleDayCur !== "CNY" ? dayOrigSum : daySpend
        });
      }
    });

    let computedTotal = Number(Object.values(catTotals).reduce((a, b) => a + b, 0).toFixed(2));
    if (summaryTotal > 0 && (summaryTotal > computedTotal + 1 || Math.abs(summaryTotal - computedTotal) / summaryTotal < 0.05)) {
      const diff = Number((summaryTotal - computedTotal).toFixed(2));
      const target = /大交通|高铁|机票|租车/.test(summaryNote) && diff > 0 ? "大交通" : "其他";
      if (catTotals[target] + diff >= 0) {
        catTotals[target] = Number((catTotals[target] + diff).toFixed(2));
        if (catFxMeta[target]) catFxMeta[target].curSet.add("CNY");
        computedTotal = Number(summaryTotal.toFixed(2));
      }
    }

    const expCategories = Object.entries(catTotals).filter(([, amt]) => amt > 0).map(([name, amount]) => {
      const fm = catFxMeta[name];
      const singleCur = (fm && fm.curSet.size === 1) ? Array.from(fm.curSet)[0] : "CNY";
      return {
        name, amount,
        currency: singleCur,
        origAmount: singleCur !== "CNY" ? fm.origSum : amount,
        percent: computedTotal > 0 ? Number(((amount / computedTotal) * 100).toFixed(1)) : 0,
        color: EXPENSE_COLORS[name] || "#64748b"
      };
    });

    const segmentsOver20km = [];
    days.forEach(d => {
      if (d.transport_mode !== "drive") return;
      const ds = d.spot_ids.map(id => spots.find(s => s.id === id)).filter(Boolean);
      for (let i = 1; i < ds.length; i++) {
        const km = Math.round(haversineKm(ds[i - 1].coords, ds[i].coords) * 1.25);
        if (km >= 20) segmentsOver20km.push({
          id: `SEG_${segmentsOver20km.length + 1}`, day: d.day, branch: "MAIN",
          from: ds[i - 1].short_name, to: ds[i].short_name, from_coords: ds[i - 1].coords, to_coords: ds[i].coords,
          mid_coords: [Number(((ds[i - 1].coords[0] + ds[i].coords[0]) / 2).toFixed(5)), Number(((ds[i - 1].coords[1] + ds[i].coords[1]) / 2).toFixed(5))],
          distance_km: km, road_name: "城际公路/高速", normal_time: `约 ${(km / 75).toFixed(1)}h`,
          festival_time: `约 ${(km / 60).toFixed(1)}h`, path: [ds[i - 1].coords, ds[i].coords]
        });
      }
    });

    const firstDateRaw = rawDayGroups[0]?.dateLabel || "";
    const lastDateRaw = rawDayGroups[rawDayGroups.length - 1]?.dateLabel || "";
    const startMd = /^(1[0-2]|0?[1-9])[./月-]([12]\d|3[01]|0?[1-9])(?![\d])/.exec(firstDateRaw.trim());
    const startDate = formatIsoDate(inferredYear, firstDateRaw, null);
    const endDate = formatIsoDate(inferredYear, lastDateRaw, startMd ? { mo: parseInt(startMd[1], 10), dy: parseInt(startMd[2], 10) } : null);

    const rawProject = {
      meta: {
        id: "xlsx_" + Date.now().toString(36), title, brandTitle: "🗺️ " + title,
        startDate, endDate,
        defaultFilter: "ALL", sidebarTabs: computedTotal > 0 ? ["daily", "expenses", "segments", "all_spots"] : ["daily", "tickets", "segments", "all_spots"]
      },
      days, spots, ticketGuide, segmentsOver20km, congestionPoints: [], tips: [],
      expenses: {
        enabled: computedTotal > 0, panelTitle: "Excel 账单费用总览", label: "TOTAL · 行程总花费",
        total: computedTotal, currencyUnit: "元", baseCurrency: "CNY", fxRates,
        note: `共 ${days.length} 天 · 住宿 ${hotelsCount} 处 · 景点 ${scenicCount} 处`,
        categories: expCategories, daily: dailyExpenses, footnote: summaryNote || "由 Excel 行程账单原生解析自动汇总。"
      }
    };

    const importer = (root && root.TravelMapImporter) ||
      (typeof module !== "undefined" && module.exports ? (() => { try { return require("./importer.js"); } catch (_) { return null; } })() : null);
    const project = importer?.normalizeProject ? importer.normalizeProject(rawProject) : rawProject;
    if (engine?.rebuildAllRoutesOfflineSync) {
      try { engine.rebuildAllRoutesOfflineSync(project, 20); } catch (_) { /* keep fallback */ }
    }
    if (Array.isArray(project.segmentsOver20km) && project.segmentsOver20km.length) {
      const spByName = new Map();
      (project.spots || []).forEach(s => { spByName.set(`${s.day}:${s.short_name || s.name}`, s); });
      project.segmentsOver20km.forEach(seg => {
        const sFrom = spByName.get(`${seg.day}:${seg.from}`), sTo = spByName.get(`${seg.day}:${seg.to}`);
        if (sTo && sTo.price_badge === "返程" && seg.distance_km >= 60) {
          const tFrom = sFrom?.visit_duration ? sFrom.visit_duration.replace(/\s*(?:到达|游览)$/, "") + " 后" : "";
          const tTo = sTo.visit_duration ? "，" + sTo.visit_duration : "";
          seg.bottleneck_note = `返程主干道：从${seg.from}${tFrom}沿 ${seg.road_name} 返程回${seg.to}（约 ${seg.distance_km}km${tTo}）`;
          sTo.intro = `${seg.day} 返程路段：从${seg.from}${tFrom}出发，经 ${seg.road_name} 行驶约 ${seg.distance_km}km（平日 ${seg.normal_time}）${tTo}。`;
        } else if (sFrom && sFrom.price_badge === "出发" && seg.distance_km >= 60) {
          const tDep = sFrom.visit_duration && /\d/.test(sFrom.visit_duration) ? sFrom.visit_duration + "，" : "";
          seg.bottleneck_note = `去程主干道：${tDep}经 ${seg.road_name} 直达${seg.to}（约 ${seg.distance_km}km）`;
        }
      });
    }

    const stats = resolver.getStats();
    return {
      project,
      report: {
        sheetName: sheet.name, title, daysCount: project.days.length, spotsCount: project.spots.length,
        hotelsCount, foodCount, totalExpense: computedTotal,
        matchedCoordsCount: stats.matchedCoordsCount, unmatchedNames: stats.unmatchedNames
      }
    };
  }

  async function parseXlsxToProject(buffer, options = {}) {
    const wb = await readXlsxWorkbook(buffer);
    if (!wb.sheets.length) throw new Error("Excel 工作簿中未找到任何工作表。");
    const sheetsList = wb.sheets.map((s, index) => ({ index, name: s.name, rowCount: s.rowCount, colCount: s.colCount }));
    let targetIdx = 0;
    if (options.sheetIndex != null && wb.sheets[options.sheetIndex]) targetIdx = options.sheetIndex;
    else {
      let bestScore = -1;
      wb.sheets.forEach((s, idx) => {
        let score = s.rowCount;
        for (let r = 0; r < Math.min(6, s.rowCount); r++) {
          for (let c = 0; c < s.colCount; c++) if (/日期|序号|行程|目的地|景点|住宿|门票|出发/.test(cellStr(s.grid, r, c))) score += 50;
        }
        if (score > bestScore) { bestScore = score; targetIdx = idx; }
      });
    }
    const res = interpretSheet(wb.sheets[targetIdx], options);
    res.report.sheetsList = sheetsList;
    return res;
  }

  const TravelXlsxParser = { readXlsxWorkbook, parseXlsxToProject, interpretSheet };
  if (root) root.TravelXlsxParser = TravelXlsxParser;
  if (typeof module !== "undefined" && module.exports) module.exports = TravelXlsxParser;
})(typeof window !== "undefined" ? window : globalThis);
