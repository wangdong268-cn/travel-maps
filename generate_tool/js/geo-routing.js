/**
 * GeoRoutingEngine — Offline/Hybrid Geocoding, Coordinate Transform,
 * Trunk-Highway A* Routing & Vector Map Slicer for TravelProject
 */
(function (root) {
  "use strict";

  const PI = Math.PI;
  const EARTH_R_KM = 6371.0088;
  const X_PI = (PI * 3000.0) / 180.0;
  const WGS_A = 6378245.0;
  const WGS_EE = 0.00669342162296594323;
  const CHINA_DEFAULT_BOUNDS = [104.0, 30.0, 118.0, 40.0];

  const PASTEL_PALETTE = [
    { fill: "#dbeafe", stroke: "#3b82f6" },
    { fill: "#dcfce7", stroke: "#22c55e" },
    { fill: "#fef3c7", stroke: "#f59e0b" },
    { fill: "#f3e8ff", stroke: "#a855f7" },
    { fill: "#ffe4e6", stroke: "#f43f5e" },
    { fill: "#e0f2fe", stroke: "#0ea5e9" },
    { fill: "#ffedd5", stroke: "#f97316" },
    { fill: "#e0e7ff", stroke: "#6366f1" },
    { fill: "#fef9c3", stroke: "#eab308" },
    { fill: "#fce7f3", stroke: "#ec4899" },
    { fill: "#d1fae5", stroke: "#10b981" },
    { fill: "#ede9fe", stroke: "#8b5cf6" }
  ];

  const ABBR_SYNONYMS = {
    "省博": ["省博物馆", "博物院", "博物馆"],
    "虎园": ["东北虎林园", "虎林园", "虎园"],
    "索菲亚": ["圣索菲亚教堂", "索菲亚教堂"],
    "大教堂": ["圣索菲亚教堂", "天主堂", "教堂"],
    "督军府": ["督军府", "晋商博物院"],
    "冰雪大世界": ["哈尔滨冰雪大世界", "冰雪大世界"],
    "普吉": ["普吉岛", "普吉府", "普吉镇"],
    "普吉岛": ["普吉", "普吉府"],
    "巴厘": ["巴厘岛", "巴厘省"],
    "巴厘岛": ["巴厘", "巴厘省"],
    "苏梅": ["苏梅岛"],
    "皮皮": ["皮皮岛"],
    "兰卡威": ["浮罗交怡", "兰卡威"],
    "亚庇": ["哥打京那巴鲁", "亚庇", "沙巴"],
    "沙巴": ["亚庇", "哥打京那巴鲁", "沙巴州"],
    "清迈": ["清迈府", "清迈古城"],
    "暹粒": ["暹粒省", "吴哥窟"],
    "西贡": ["胡志明市", "胡志明"],
    "矿工纪念馆": ["大同煤矿万人坑遗址纪念馆", "万人坑遗址纪念馆", "矿工纪念馆"],
    "万人坑": ["大同煤矿万人坑遗址纪念馆"],
    "玉龙洞": ["玉龙洞（七峰山）", "七峰山玉龙洞", "玉龙洞"],
    "城墙自行车": ["大同古城墙", "古城墙", "古城墙自行车租赁点", "城墙租车"],
    "上城墙自行车": ["大同古城墙", "古城墙", "古城墙自行车租赁点", "城墙租车"],
    "大同古城墙": ["古城墙自行车租赁点", "城墙租车", "古城墙灯展"],
    "古城墙": ["古城墙自行车租赁点", "城墙租车", "古城墙灯展"],
    "探洞体验": ["晋华宫国家矿山公园", "井下探秘"],
    "晋华宫矿山公园": ["晋华宫国家矿山公园", "晋华宫"],
    "1+1削面": ["1+1面馆"],
    "恒山门口": ["北岳恒山", "恒山山门", "恒山"],
    "富士山": ["河口湖", "富士山"],
    "USJ": ["日本环球影城"],
    "环球影城": ["日本环球影城", "新加坡环球影城", "好莱坞环球影城", "北京环球度假区"],
    "铁塔": ["埃菲尔铁塔", "东京塔"],
    "大峡谷": ["科罗拉多大峡谷", "恩施大峡谷"],
    "少女峰": ["因特拉肯", "少女峰"],
    "一号公路": ["加州1号公路", "冰岛1号环岛公路"],
    "1号公路": ["加州1号公路", "冰岛1号环岛公路"],
    "卢浮": ["卢浮宫"],
    "大英": ["大英博物馆"],
    "斗兽场": ["罗马斗兽场", "古罗马斗兽场"],
    "圣家堂": ["圣家族大教堂", "圣家堂"],
    "自由女神": ["自由女神像"],
    "金门大桥": ["旧金山金门大桥", "金门大桥"],
    "歌剧院": ["悉尼歌剧院", "巴黎歌剧院"]
  };

  function validCoord(c) {
    if (!Array.isArray(c) || c.length < 2) return null;
    const lng = Number(c[0]);
    const lat = Number(c[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return null;
    return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
  }

  // =========================================================================
  // 1. Coordinate Transforms & Input Parser
  // =========================================================================
  /**
   * Accurate Mainland China + Hainan boundary check for GCJ-02 / BD-09 offset.
   * Excludes Southeast Asia (Thailand, Vietnam, Laos, Cambodia, Myanmar, Malaysia,
   * Singapore, Indonesia/Southern Hemisphere, Philippines), Hong Kong, Macau, Taiwan,
   * Korea, Japan, and South Asia so WGS84 / Google Maps coords are never distorted.
   */
  function isInMainlandChinaForGcj(lng, lat) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
    // Outer envelope of Mainland China + Hainan Island (Jinmu Cape 18.157°N .. Mohe 53.56°N)
    if (lng < 73.5 || lng > 135.09 || lat < 18.15 || lat > 53.56) return false;

    // Exclude Taiwan Island & Penghu (uses WGS84)
    if (lng >= 119.95 && lng <= 122.25 && lat >= 21.80 && lat <= 25.40) return false;
    if (lng >= 119.30 && lng < 119.95 && lat >= 23.10 && lat <= 23.85) return false;

    // Exclude Hong Kong & Macau (keep Shenzhen lat >= 22.542 & Zhuhai lat >= 22.218)
    if (lng >= 113.52 && lng <= 113.61 && lat >= 22.08 && lat < 22.218) return false;
    if (lng >= 113.83 && lng <= 114.50 && lat >= 22.08 && lat < 22.52) return false;
    if (lng >= 114.03 && lng <= 114.50 && lat >= 22.52 && lat < 22.542) return false;

    // Southern border: separate Hainan / Leizhou / Guangxi / Yunnan from Vietnam, Laos, Myanmar, Thailand & Luzon
    if (lat < 20.22) {
      // Only Hainan Island is within [18.15, 20.22)
      return lng >= 108.55 && lng <= 111.15;
    }
    if (lat < 21.14) {
      // Only Leizhou Peninsula, Weizhou Island & northern Hainan (excludes Hanoi, Haiphong, Ha Long, Chiang Rai, Luang Prabang)
      return lng >= 108.85 && lng <= 111.15;
    }
    if (lat < 22.50) {
      // Xishuangbanna [99.9..101.95] & Guangxi/Guangdong coast [106.7..118.5]; excludes N. Vietnam (Lao Cai/Sapa/Dien Bien), N. Laos & Myanmar
      if (lng >= 99.90 && lng <= 101.95) return true;
      if (lng >= 106.70 && lng <= 118.50) return true;
      return false;
    }
    // Exclude Myanmar / N. Vietnam Dong Van / South Asia along SW border
    if (lng < 97.50 && lat < 27.20) return false;
    if (lng >= 97.50 && lng < 98.80 && lat < 23.85) return false;
    if (lng >= 98.80 && lng < 99.90 && lat < 22.15) return false;
    if (lng >= 104.80 && lng <= 105.65 && lat < 23.32) return false;
    if (lng < 88.20 && lat < 27.85) return false;
    if (lng < 79.00 && lat < 31.00) return false;

    // Exclude Korean Peninsula & Japan / Okinawa (east of Shandong/Liaodong south of Dandong)
    if (lng > 123.30 && lat < 39.80) return false;
    if (lng > 124.45 && lat < 40.40) return false;

    return true;
  }

  function isOutOfChina(lng, lat) {
    return !isInMainlandChinaForGcj(lng, lat);
  }

  function transformLat(x, y) {
    let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
    return ret;
  }

  function transformLng(x, y) {
    let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
    ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
    ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
    return ret;
  }

  function wgs84ToGcj02(lng, lat) {
    lng = Number(lng);
    lat = Number(lat);
    if (isOutOfChina(lng, lat)) return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
    let dLat = transformLat(lng - 105.0, lat - 35.0);
    let dLng = transformLng(lng - 105.0, lat - 35.0);
    const radLat = (lat / 180.0) * PI;
    let magic = Math.sin(radLat);
    magic = 1 - WGS_EE * magic * magic;
    const sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180.0) / (((WGS_A * (1 - WGS_EE)) / (magic * sqrtMagic)) * PI);
    dLng = (dLng * 180.0) / ((WGS_A / sqrtMagic) * Math.cos(radLat) * PI);
    return [Number((lng + dLng).toFixed(6)), Number((lat + dLat).toFixed(6))];
  }

  function gcj02ToWgs84(lng, lat) {
    lng = Number(lng);
    lat = Number(lat);
    if (isOutOfChina(lng, lat)) return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
    let wLng = lng, wLat = lat;
    for (let i = 0; i < 2; i++) {
      const g = wgs84ToGcj02(wLng, wLat);
      wLng += lng - g[0];
      wLat += lat - g[1];
    }
    return [Number(wLng.toFixed(6)), Number(wLat.toFixed(6))];
  }

  function bd09ToWgs84(lng, lat) {
    lng = Number(lng);
    lat = Number(lat);
    if (isOutOfChina(lng, lat)) return [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
    const x = lng - 0.0065;
    const y = lat - 0.006;
    const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
    const theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
    return gcj02ToWgs84(z * Math.cos(theta), z * Math.sin(theta));
  }

  function hasLandPolygonAt(lng, lat) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) return false;
    const feats = root.BUILTIN_CITIES_GEO && root.BUILTIN_CITIES_GEO.features;
    let hasGlobalPolys = false;
    if (Array.isArray(feats)) {
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        const props = ensureFeatureMeta(f);
        const bb = props && props.bbox;
        if (!bb) continue;
        if (bb[0] < 60 || bb[2] > 145 || bb[1] < -12) hasGlobalPolys = true;
        if (lng < bb[0] || lng > bb[2] || lat < bb[1] || lat > bb[3]) continue;
        if (pointInGeometry(lng, lat, f.geometry)) return true;
      }
    }
    const places = root.BUILTIN_MAP_EXTRA && root.BUILTIN_MAP_EXTRA.placesDB;
    if (Array.isArray(places)) {
      for (let i = 0; i < places.length; i++) {
        const pc = places[i] && places[i].coords;
        if (pc && Math.abs(pc[0] - lng) < 0.8 && Math.abs(pc[1] - lat) < 0.8) return true;
      }
    }
    if (!hasGlobalPolys) {
      // Coarse continental land envelopes when world-map-pack is not loaded
      if (lng >= -25 && lng <= 45 && lat >= 35 && lat <= 71.5) return true; // Europe & Iceland
      if (lng >= -18 && lng <= 45.5 && lat >= -35 && lat <= 37) return true; // Africa (Somalia <= 51.4 above 8N)
      if (lng > 45.5 && lng <= 51.4 && lat >= 4.5 && lat <= 12) return true; // Horn of Africa
      if (lng >= 26 && lng <= 73 && lat >= 12.5 && lat <= 72) return true; // Middle East, Caucasus & W. Russia
      if (lng >= -168 && lng <= -52 && lat >= 14 && lat <= 72) return true; // North America
      if (lng >= -82 && lng <= -34 && lat >= -56 && lat <= 13) return true; // South America
      if (lng >= 113 && lng <= 154 && lat >= -44 && lat <= -10) return true; // Australia
      if (lng >= 166 && lng <= 179 && lat >= -47.5 && lat <= -34) return true; // New Zealand
    }
    return false;
  }

  function parseCoordInput(str, coordSys = "WGS84") {
    if (Array.isArray(str) && str.length >= 2) {
      str = str[0] + "," + str[1];
    }
    if (typeof str !== "string") return null;
    const cleaned = str.trim().replace(/^[\[({\s]+|[\])}\s]+$/g, "");
    const m = cleaned.match(/([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSEWnsew])?\s*[,，/\s;；|]+\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSEWnsew])?/);
    if (!m) return null;
    let a = parseFloat(m[1]) * (/^[SWsw]$/.test(m[2] || "") ? -1 : 1);
    let b = parseFloat(m[3]) * (/^[SWsw]$/.test(m[4] || "") ? -1 : 1);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

    let lng = a, lat = b, swapped = false;
    const h1 = (m[2] || "").toUpperCase();
    const h2 = (m[4] || "").toUpperCase();
    const sys = String(coordSys || "WGS84").toUpperCase();
    if ((h1 === "N" || h1 === "S") && (h2 === "E" || h2 === "W")) {
      lng = b; lat = a; swapped = true;
    } else if ((h1 === "E" || h1 === "W") && (h2 === "N" || h2 === "S")) {
      lng = a; lat = b; swapped = false;
    } else if (Math.abs(a) <= 90 && Math.abs(b) > 90 && Math.abs(b) <= 180) {
      lng = b; lat = a; swapped = true;
    } else if (a >= -12.0 && a <= 54.5 && b >= 73.0 && b <= 142.0) {
      lng = b; lat = a; swapped = true;
    } else if (!h1 && !h2 && Math.abs(a) <= 90 && Math.abs(b) <= 90) {
      const isWestChinaLngLat = a >= 73.0 && a <= 90.0 && b >= 18.0 && b <= 54.5;
      if (!isWestChinaLngLat) {
        if (b < -60 && a > -60) {
          lng = b; lat = a; swapped = true;
        } else if (!hasLandPolygonAt(a, b) && hasLandPolygonAt(b, a)) {
          lng = b; lat = a; swapped = true;
        } else if (sys !== "WGS84" && a >= -60 && a <= 72 && !(hasLandPolygonAt(a, b) && !hasLandPolygonAt(b, a))) {
          lng = b; lat = a; swapped = true;
        }
      }
    }
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90 || (lng === 0 && lat === 0)) return null;

    let coords = [Number(lng.toFixed(6)), Number(lat.toFixed(6))];
    if (sys.includes("GCJ") || sys.includes("AMAP") || sys.includes("GAODE")) {
      coords = gcj02ToWgs84(lng, lat);
    } else if (sys.includes("BD") || sys.includes("BAIDU")) {
      coords = bd09ToWgs84(lng, lat);
    }
    return { coords, swapped };
  }

  // =========================================================================
  // 2. Geometry, Distance, Simplification & Bounds
  // =========================================================================
  function haversineKm(c1, c2) {
    if (!c1 || !c2) return 0;
    const toRad = PI / 180;
    const dLat = (c2[1] - c1[1]) * toRad;
    const dLng = (c2[0] - c1[0]) * toRad;
    const lat1 = c1[1] * toRad;
    const lat2 = c2[1] * toRad;
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_R_KM * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function polylineLengthKm(pts) {
    if (!Array.isArray(pts) || pts.length < 2) return 0;
    let sum = 0;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i - 1] && pts[i]) sum += haversineKm(pts[i - 1], pts[i]);
    }
    return sum;
  }

  function sqSegDist(p, a, b) {
    let x = a[0], y = a[1], dx = b[0] - x, dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; }
      else if (t > 0) { x += dx * t; y += dy * t; }
    }
    dx = p[0] - x; dy = p[1] - y;
    return dx * dx + dy * dy;
  }

  function simplifyPolyline(pts, tol = 0.0018) {
    if (!Array.isArray(pts) || pts.length <= 2) return Array.isArray(pts) ? pts.slice() : [];
    const sqTol = tol * tol;
    const keep = new Uint8Array(pts.length);
    keep[0] = 1;
    keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length > 0) {
      const [first, last] = stack.pop();
      let maxSq = 0, idx = -1;
      for (let i = first + 1; i < last; i++) {
        const sq = sqSegDist(pts[i], pts[first], pts[last]);
        if (sq > maxSq) { maxSq = sq; idx = i; }
      }
      if (maxSq > sqTol && idx !== -1) {
        keep[idx] = 1;
        stack.push([first, idx], [idx, last]);
      }
    }
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      if (keep[i]) out.push([Number(pts[i][0].toFixed(5)), Number(pts[i][1].toFixed(5))]);
    }
    return out;
  }

  function computeBounds(pts, padRatio = 0.1) {
    const valid = Array.isArray(pts) ? pts.map(validCoord).filter(Boolean) : [];
    if (valid.length === 0) return CHINA_DEFAULT_BOUNDS.slice();
    let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
    for (let i = 0; i < valid.length; i++) {
      const [lng, lat] = valid[i];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    const spanLng = maxLng - minLng;
    const spanLat = maxLat - minLat;
    if (spanLng < 0.005 && spanLat < 0.005) {
      const buf = 0.18;
      return [
        Number((minLng - buf).toFixed(4)),
        Number((minLat - buf).toFixed(4)),
        Number((maxLng + buf).toFixed(4)),
        Number((maxLat + buf).toFixed(4))
      ];
    }
    const padLng = Math.max(0.03, spanLng * padRatio);
    const padLat = Math.max(0.025, spanLat * padRatio);
    return [
      Number(Math.max(-180, minLng - padLng).toFixed(4)),
      Number(Math.max(-85, minLat - padLat).toFixed(4)),
      Number(Math.min(180, maxLng + padLng).toFixed(4)),
      Number(Math.min(85, maxLat + padLat).toFixed(4))
    ];
  }

  // =========================================================================
  // 3. Offline & Hybrid Geocoding Search + Reverse Geocoding
  // =========================================================================
  function stripAdminSuffix(s) {
    if (!s) return "";
    const t = String(s).trim();
    const stripped = t.replace(/(?:壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|自治州|自治县|直辖市|联邦直辖区|首都特区|大都会区|地区|府|省|州|邦|市|县|区|旗|盟)$/, "");
    return stripped.length >= 2 ? stripped : t;
  }

  function cleanSearchTerms(rawQuery) {
    const qRaw = String(rawQuery || "")
      .replace(/(?:🏨|📍|🚗|✈️|🚄|⛴️|🍜|🎫)/g, "")
      .replace(/^(?:晚上住|夜宿|入住|下榻|连住|宿|住|前往|游览|抵达)\s*[:：]?\s*/, "")
      .trim();
    const qClean = qRaw
      .replace(/[（(][^）)]*[）)]/g, " ")
      .replace(/(?:(?:门票|票价|人均|房价|住宿|费用)\s*[¥￥]?\s*\d+(?:\.\d+)?(?:\s*[*×xX+]\s*\d+(?:\.\d+)?)*|[¥￥]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:[*×xX]\s*\d+\s*(?:元|人|张|间|晚|日|宿)?|(?:元|人|张|间|晚|日|宿)))(?!\s*[+A-Za-z\u4e00-\u9fa5])/g, " ")
      .replace(/(?:免费|免票|免预约|需预约|门票|套票|联票|必去|打卡|路过|出发|到达)/g, " ")
      .replace(/([\u4e00-\u9fa5])\s+([\u4e00-\u9fa5])/g, "$1$2")
      .replace(/\s+/g, " ")
      .trim() || qRaw;
    const qStem = qClean
      .replace(/(?:国家森林公园|风景名胜区|旅游度假区|生态旅游区|文化旅游区|森林公园|风景区|旅游区|景区|遗址公园|湿地公园)$/, "")
      .trim() || qClean;
    const qNoHotel = qClean
      .replace(/(?:国际大酒店|温泉度假酒店|度假酒店|主题酒店|精品民宿|大酒店|大饭店|度假村|服务公寓|酒店|宾馆|民宿|客栈|美宿|青旅|山庄|公馆|驿站)/g, "")
      .replace(/^(?:汉庭|全季|亚朵|如家|星程|桔子|维也纳|锦江之星|希尔顿|万豪|凯悦|洲际|喜来登|皇冠假日|智选假日|温德姆|香格里拉)/, "")
      .trim();
    return { qRaw, qClean, qStem, qNoHotel };
  }

  function ensureFeatureMeta(feat) {
    if (!feat) return null;
    const props = feat.properties || (feat.properties = {});
    if (Array.isArray(props.bbox) && props.bbox.length === 4 && Array.isArray(props.center)) return props;
    if (!feat.geometry) {
      const c = validCoord(props.center);
      if (!c) return null;
      if (!props.bbox) props.bbox = [c[0], c[1], c[0], c[1]];
      props.center = c;
      return props;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let eastSumX = 0, eastN = 0, westSumX = 0, westN = 0, sumY = 0, totalN = 0;
    const geom = feat.geometry;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : (geom.type === "MultiPolygon" ? geom.coordinates : []);
    for (let p = 0; p < polys.length; p++) {
      const ring = polys[p] && polys[p][0];
      if (!ring) continue;
      for (let i = 0; i < ring.length; i++) {
        const x = ring[i][0], y = ring[i][1];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x >= 0) { eastSumX += x; eastN++; } else { westSumX += x; westN++; }
        sumY += y; totalN++;
      }
    }
    if (Number.isFinite(minX)) {
      if (!props.bbox) props.bbox = [Number(minX.toFixed(4)), Number(minY.toFixed(4)), Number(maxX.toFixed(4)), Number(maxY.toFixed(4))];
      if (!props.center) {
        const cx = (maxX - minX > 300 && (eastN > 0 || westN > 0))
          ? (eastN >= westN ? eastSumX / eastN : westSumX / westN)
          : (minX + maxX) / 2;
        const cy = totalN > 0 ? sumY / totalN : (minY + maxY) / 2;
        props.center = [Number(cx.toFixed(4)), Number(cy.toFixed(4))];
      }
    }
    return props;
  }

  function getContextStems(options) {
    const raw = [];
    if (options && Array.isArray(options.contextCities)) raw.push(...options.contextCities);
    else if (options && typeof options.contextCities === "string") raw.push(...options.contextCities.split(/[,，\s/]+/));
    if (options && options.city) raw.push(...String(options.city).split(/[,，\s/]+/));
    return Array.from(new Set(raw.map(stripAdminSuffix).filter(s => s.length >= 2)));
  }

  function calcContextBoost(ctxStems, province, city, district, name) {
    if (!ctxStems.length) return 0;
    const pStem = stripAdminSuffix(province).toLowerCase();
    const cStem = stripAdminSuffix(city).toLowerCase();
    const dStem = stripAdminSuffix(district).toLowerCase();
    const nLower = String(name || "").toLowerCase();
    for (let i = 0; i < ctxStems.length; i++) {
      const ctx = ctxStems[i].toLowerCase();
      if ((cStem && (cStem.includes(ctx) || ctx.includes(cStem))) ||
          (dStem && (dStem.includes(ctx) || ctx.includes(dStem))) ||
          (nLower && nLower.includes(ctx))) {
        return 90;
      }
      if (pStem && (pStem.includes(ctx) || ctx.includes(pStem))) {
        return 35;
      }
    }
    return -22;
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function searchOffline(query, limit = 15, options = { contextCities: [] }) {
    if (limit && typeof limit === "object") {
      options = limit;
      limit = Number(options.limit) || 15;
    }
    limit = Math.max(1, Number(limit) || 15);
    const { qRaw, qClean, qStem, qNoHotel } = cleanSearchTerms(query);
    if (!qClean) return [];

    const qRawLower = qRaw.toLowerCase();
    const qCleanLower = qClean.toLowerCase();
    const qStemLower = qStem.toLowerCase();
    const ctxStems = getContextStems(options || {});
    const expandedTerms = [qClean];
    if (qStem && qStem.length >= 2 && !expandedTerms.includes(qStem)) expandedTerms.push(qStem);
    if (qNoHotel && qNoHotel.length >= 2 && !expandedTerms.includes(qNoHotel)) expandedTerms.push(qNoHotel);
    const noSpace = qClean.replace(/\s+/g, "");
    if (noSpace && noSpace !== qClean && !expandedTerms.includes(noSpace)) expandedTerms.push(noSpace);
    for (let c = 0; c < ctxStems.length; c++) {
      const cs = ctxStems[c];
      if (cs.length >= 2 && qCleanLower.startsWith(cs.toLowerCase())) {
        const sub = qClean.slice(cs.length).replace(/^市/, "").trim();
        if (sub.length >= 2 && !expandedTerms.includes(sub)) expandedTerms.push(sub);
      }
    }
    Object.keys(ABBR_SYNONYMS).forEach(k => {
      const kl = k.toLowerCase();
      const isShortAsciiKey = /^[a-z0-9]{2,4}$/i.test(k);
      const hit = isShortAsciiKey
        ? new RegExp("(^|[^a-z0-9])" + escapeRegExp(kl) + "([^a-z0-9]|$)", "i").test(qCleanLower)
        : qCleanLower.includes(kl);
      if (hit) {
        ABBR_SYNONYMS[k].forEach(syn => { if (!expandedTerms.includes(syn)) expandedTerms.push(syn); });
      }
    });

    const results = [];
    const places = (root.BUILTIN_MAP_EXTRA && Array.isArray(root.BUILTIN_MAP_EXTRA.placesDB))
      ? root.BUILTIN_MAP_EXTRA.placesDB
      : [];

    for (let i = 0; i < places.length; i++) {
      const p = places[i];
      const coords = validCoord(p.coords || [p.lng, p.lat]);
      if (!coords) continue;
      const name = String(p.name || "");
      const shortName = String(p.short_name || p.shortName || name);
      const aliases = Array.isArray(p.aliases) ? p.aliases : (Array.isArray(p.keys) ? p.keys : []);
      const allNames = [name, shortName, ...aliases].filter(Boolean);

      let base = 0;
      for (let t = 0; t < expandedTerms.length; t++) {
        const term = expandedTerms[t];
        const termLower = term.toLowerCase();
        const isShortAscii = /^[a-z0-9]{2,3}$/i.test(term);
        const wordRe = isShortAscii ? new RegExp("(^|[^a-z0-9])" + escapeRegExp(termLower) + "([^a-z0-9]|$)", "i") : null;
        const penalty = t === 0 ? 0 : (term === qNoHotel ? 12 : 6);
        for (let n = 0; n < allNames.length; n++) {
          const cand = String(allNames[n]);
          const candLower = cand.toLowerCase();
          const candNoParen = cand.replace(/[（(][^）)]*[）)]/g, "").trim();
          const candNoParenLower = candNoParen.toLowerCase();
          const candStem = stripAdminSuffix(candNoParen || cand);
          const candStemLower = candStem.toLowerCase();
          if (cand === qRaw || cand === term || candLower === qRawLower || candLower === termLower ||
              candNoParenLower === termLower || candStemLower === termLower) {
            base = Math.max(base, 148 - penalty);
          } else if (candLower.startsWith(termLower)) {
            base = Math.max(base, 96 - penalty);
          } else if (wordRe ? wordRe.test(candLower) : candLower.includes(termLower)) {
            base = Math.max(base, 82 - penalty);
          } else if (candStemLower.length >= 2 && !/^[a-z0-9]{1,2}$/i.test(candStemLower) && termLower.includes(candStemLower)) {
            base = Math.max(base, 68 - penalty);
          }
        }
      }
      if (base <= 0) continue;

      const province = String(p.province || "");
      const city = String(p.city || "");
      const district = String(p.district || p.county || "");
      const score = base + calcContextBoost(ctxStems, province, city, district, name);
      results.push({
        name,
        short_name: shortName,
        typeLabel: String(p.typeLabel || p.type || (p.category === "stay" ? "住宿" : "景点/地标")),
        category: String(p.category || "scenic"),
        province,
        city,
        district,
        coords,
        intro: String(p.intro || p.desc || ""),
        price_badge: String(p.price_badge || ""),
        booking_badge: String(p.booking_badge || ""),
        visit_duration: String(p.visit_duration || ""),
        source: "内置离线库",
        exactPoi: base >= 130,
        score
      });
    }

    // Search administrative cities & counties (also handles hotel prefix fallback like "牡丹江星程" / "嘉荫永盛" / "富裕心悦")
    const adminSources = [
      { feats: root.BUILTIN_CITIES_GEO && root.BUILTIN_CITIES_GEO.features, isCounty: false },
      { feats: root.BUILTIN_COUNTIES_GEO && root.BUILTIN_COUNTIES_GEO.features, isCounty: true }
    ];
    for (let s = 0; s < adminSources.length; s++) {
      const { feats, isCounty } = adminSources[s];
      if (!Array.isArray(feats)) continue;
      for (let i = 0; i < feats.length; i++) {
        const props = ensureFeatureMeta(feats[i]);
        if (!props || !props.name || !props.center) continue;
        const adminName = String(props.name);
        const adminLower = adminName.toLowerCase();
        const adminStem = stripAdminSuffix(adminName);
        const adminStemLower = adminStem.toLowerCase();
        const rawAliases = Array.isArray(props.aliases)
          ? props.aliases
          : (typeof props.aliases === "string" ? props.aliases.split(/[,;|~]+/) : []);
        const featAliases = rawAliases.map(a => String(a).trim().toLowerCase()).filter(Boolean);
        const provStr = String(props.province || "");
        const provLower = provStr.toLowerCase();
        const provStemLower = stripAdminSuffix(provStr).toLowerCase();
        if (adminStem.length < 2 && !featAliases.length) continue;

        let base = 0;
        for (let t = 0; t < expandedTerms.length; t++) {
          const term = expandedTerms[t];
          const termLower = term.toLowerCase();
          const penalty = t === 0 ? 0 : (term === qNoHotel ? 12 : 6);
          const isShortAscii = /^[a-z0-9]{2,3}$/i.test(term);
          const wordRe = isShortAscii ? new RegExp("(^|[^a-z0-9])" + escapeRegExp(termLower) + "([^a-z0-9]|$)", "i") : null;

          if (adminLower === termLower || adminStemLower === termLower || (t === 0 && adminStemLower === qStemLower) ||
              featAliases.some(a => a === termLower || stripAdminSuffix(a) === termLower)) {
            base = Math.max(base, (isCounty ? 108 : 114) - penalty);
          } else if (!isCounty && provLower && (provLower === termLower || (provStemLower.length >= 2 && provStemLower === termLower))) {
            base = Math.max(base, 94 - penalty);
          } else if (term.length >= 2 && (
            (wordRe ? wordRe.test(adminLower) : adminLower.includes(termLower)) ||
            featAliases.some(a => wordRe ? wordRe.test(a) : (a.length >= 2 && (a.includes(termLower) || (!/^[a-z0-9]{1,3}$/i.test(a) && termLower.includes(a)))))
          )) {
            base = Math.max(base, 84 - penalty);
          } else if (t === 0 && adminStemLower.length >= 2 && !/^[a-z0-9]{1,2}$/i.test(adminStemLower) && qCleanLower.startsWith(adminStemLower)) {
            base = Math.max(base, 62 + Math.min(12, adminStem.length * 3));
          } else if (t === 0 && adminStemLower.length >= 2 && !/^[a-z0-9]{1,2}$/i.test(adminStemLower) && qCleanLower.includes(adminStemLower)) {
            base = Math.max(base, 52 + Math.min(10, adminStem.length * 2));
          }
        }
        if (base <= 0) continue;

        const province = String(props.province || "");
        const city = isCounty ? String(props.city || "") : adminName;
        const district = isCounty ? adminName : "";
        const ctxBoost = calcContextBoost(ctxStems, province, city, district, adminName);
        if (base < 84 && ctxStems.length > 0 && ctxBoost < 0 && qNoHotel === qClean) continue;
        const score = base + ctxBoost;
        results.push({
          name: adminName,
          short_name: adminStem,
          typeLabel: isCounty ? "区县中心" : "城市中心",
          category: "scenic",
          province,
          city,
          district,
          coords: validCoord(props.center),
          intro: [province, isCounty ? city : "", adminName].filter(Boolean).join(" · "),
          price_badge: "免费",
          booking_badge: "",
          visit_duration: "",
          source: "内置离线库",
          score
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    const deduped = [];
    const seen = new Set();
    for (let i = 0; i < results.length && deduped.length < limit; i++) {
      const r = results[i];
      if (!r.coords) continue;
      const key = r.name + "|" + r.coords[0].toFixed(2) + "," + r.coords[1].toFixed(2);
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(r);
    }
    return deduped;
  }

  async function fetchWithTimeout(url, timeoutMs, fetchOpts) {
    if (typeof fetch !== "function") return null;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const resp = await fetch(url, Object.assign({}, fetchOpts || {}, ctrl ? { signal: ctrl.signal } : {}));
      if (!resp || !resp.ok) return null;
      return await resp.json();
    } catch (_) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function searchOnline(query, options = { amapKey: "", limit: 8, city: "" }) {
    const q = String(query || "").trim();
    if (!q || typeof fetch !== "function") return [];
    const opts = options || {};
    const limit = Math.max(1, Number(opts.limit) || 8);
    const city = String(opts.city || (Array.isArray(opts.contextCities) ? opts.contextCities[0] || "" : "")).trim();

    if (opts.amapKey) {
      const url = "https://restapi.amap.com/v3/place/text?key=" + encodeURIComponent(opts.amapKey) +
        "&keywords=" + encodeURIComponent(q) +
        (city ? "&city=" + encodeURIComponent(city) : "") +
        "&offset=" + limit + "&page=1&extensions=base&output=json";
      const data = await fetchWithTimeout(url, 4500);
      if (data && Array.isArray(data.pois) && data.pois.length > 0) {
        return data.pois.map((poi, idx) => {
          const parts = String(poi.location || "").split(",");
          const gLng = parseFloat(parts[0]), gLat = parseFloat(parts[1]);
          const coords = Number.isFinite(gLng) && Number.isFinite(gLat) ? gcj02ToWgs84(gLng, gLat) : null;
          if (!coords) return null;
          const isStay = /酒店|宾馆|民宿|住宿/.test(String(poi.type || "") + poi.name);
          return {
            name: String(poi.name || q),
            short_name: String(poi.name || q).split(/[（(]/)[0].slice(0, 14),
            typeLabel: String(poi.type || "在线POI").split(";")[0],
            category: isStay ? "stay" : "scenic",
            province: String(poi.pname || ""),
            city: String(poi.cityname || ""),
            district: String(poi.adname || ""),
            coords,
            intro: String(poi.address || ""),
            price_badge: "",
            booking_badge: "",
            visit_duration: "",
            source: "高德在线",
            score: 140 - idx * 3
          };
        }).filter(Boolean);
      }
    }

    const qFull = city && !q.includes(city) ? (city + " " + q) : q;
    const osmUrl = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=zh-CN&limit=" +
      limit + "&q=" + encodeURIComponent(qFull);
    const osmData = await fetchWithTimeout(osmUrl, 4500);
    if (!Array.isArray(osmData)) return [];
    return osmData.map((item, idx) => {
      const coords = validCoord([parseFloat(item.lon), parseFloat(item.lat)]);
      if (!coords) return null;
      const addr = item.address || {};
      const name = String(item.name || (item.display_name || q).split(",")[0]).trim();
      return {
        name,
        short_name: name.slice(0, 14),
        typeLabel: String(item.type || "在线地标"),
        category: /hotel|hostel|guest_house|motel/i.test(String(item.type || "")) ? "stay" : "scenic",
        province: String(addr.state || addr.province || ""),
        city: String(addr.city || addr.municipality || addr.prefecture || ""),
        district: String(addr.county || addr.district || addr.suburb || ""),
        coords,
        intro: String(item.display_name || ""),
        price_badge: "",
        booking_badge: "",
        visit_duration: "",
        source: "OSM在线",
        score: 125 - idx * 3
      };
    }).filter(Boolean);
  }

  async function searchHybrid(query, options = {}) {
    const limit = Number(options.limit) || 15;
    const offlineHits = searchOffline(query, limit, options);
    const onlineHits = await searchOnline(query, options);
    const merged = [...offlineHits, ...onlineHits].sort((a, b) => (b.score || 0) - (a.score || 0));
    const out = [];
    for (let i = 0; i < merged.length && out.length < limit; i++) {
      const cand = merged[i];
      const dup = out.some(e => e.name === cand.name && haversineKm(e.coords, cand.coords) < 3);
      if (!dup) out.push(cand);
    }
    return out;
  }

  function pointInRing(lng, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      const intersect = ((yi > lat) !== (yj > lat)) && (lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointInGeometry(lng, lat, geom) {
    if (!geom) return false;
    const polys = geom.type === "Polygon" ? [geom.coordinates] : (geom.type === "MultiPolygon" ? geom.coordinates : []);
    for (let p = 0; p < polys.length; p++) {
      const rings = polys[p];
      if (!rings || !rings[0] || !pointInRing(lng, lat, rings[0])) continue;
      let inHole = false;
      for (let h = 1; h < rings.length; h++) {
        if (pointInRing(lng, lat, rings[h])) { inHole = true; break; }
      }
      if (!inHole) return true;
    }
    return false;
  }

  function reverseGeocodeOffline(lng, lat) {
    lng = Number(lng); lat = Number(lat);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      return { province: "", city: "", district: "", label: "" };
    }
    const counties = (root.BUILTIN_COUNTIES_GEO && root.BUILTIN_COUNTIES_GEO.features) || [];
    const cities = (root.BUILTIN_CITIES_GEO && root.BUILTIN_CITIES_GEO.features) || [];

    let province = "", city = "", district = "";
    let nearestProps = null, nearestDist = Infinity, nearestIsCounty = false;

    for (let i = 0; i < counties.length; i++) {
      const props = ensureFeatureMeta(counties[i]);
      if (!props) continue;
      const bb = props.bbox;
      if (bb && lng >= bb[0] && lng <= bb[2] && lat >= bb[1] && lat <= bb[3]) {
        if (pointInGeometry(lng, lat, counties[i].geometry)) {
          province = String(props.province || "");
          city = String(props.city || "");
          district = String(props.name || "");
          break;
        }
      }
      if (props.center) {
        const d = haversineKm([lng, lat], props.center);
        if (d < nearestDist) { nearestDist = d; nearestProps = props; nearestIsCounty = true; }
      }
    }

    if (!city) {
      for (let i = 0; i < cities.length; i++) {
        const props = ensureFeatureMeta(cities[i]);
        if (!props) continue;
        const bb = props.bbox;
        if (bb && lng >= bb[0] && lng <= bb[2] && lat >= bb[1] && lat <= bb[3]) {
          if (pointInGeometry(lng, lat, cities[i].geometry)) {
            province = province || String(props.province || "");
            city = String(props.name || "");
            break;
          }
        }
        if (props.center) {
          const d = haversineKm([lng, lat], props.center);
          if (d < nearestDist) { nearestDist = d; nearestProps = props; nearestIsCounty = false; }
        }
      }
    }

    if (!province && !city && !district && nearestProps && nearestDist <= 95) {
      province = String(nearestProps.province || "");
      city = nearestIsCounty ? String(nearestProps.city || "") : String(nearestProps.name || "");
      district = nearestIsCounty ? String(nearestProps.name || "") : "";
    }

    if (!province && !city) {
      const places = (root.BUILTIN_MAP_EXTRA && Array.isArray(root.BUILTIN_MAP_EXTRA.placesDB))
        ? root.BUILTIN_MAP_EXTRA.placesDB
        : [];
      let bestP = null, bestD = 45;
      for (let i = 0; i < places.length; i++) {
        const pc = validCoord(places[i].coords || [places[i].lng, places[i].lat]);
        if (!pc) continue;
        if (Math.abs(pc[0] - lng) > 0.5 || Math.abs(pc[1] - lat) > 0.5) continue;
        const d = haversineKm([lng, lat], pc);
        if (d < bestD) { bestD = d; bestP = places[i]; }
      }
      if (bestP) {
        province = String(bestP.province || "");
        city = String(bestP.city || "");
        district = String(bestP.district || bestP.county || "");
      }
    }

    const parts = [];
    if (province) parts.push(province);
    if (city && city !== province) parts.push(city);
    if (district && district !== city) parts.push(district);
    const label = parts.length ? parts.join(" ") : (isOutOfChina(lng, lat) ? "境外/海外" : "未知区域");
    return { province, city, district, label };
  }

  // =========================================================================
  // 4. Trunk-Highway A* Graph & Leg Route Planner
  // =========================================================================
  let cachedGraph = null;
  let cachedRoadRef = null;

  function getHighwayGraph() {
    const roads = (root.BUILTIN_MAP_EXTRA && Array.isArray(root.BUILTIN_MAP_EXTRA.roadNetwork))
      ? root.BUILTIN_MAP_EXTRA.roadNetwork
      : null;
    if (!roads || roads.length === 0) return null;
    if (cachedGraph && cachedRoadRef === roads) return cachedGraph;

    const nodes = [];
    const adj = [];
    const grid = new Map();
    const CELL = 0.035; // ~3.5km snap grid to weld highway interchanges

    function getOrCreateNode(pt) {
      const gx = Math.round(pt[0] / CELL);
      const gy = Math.round(pt[1] / CELL);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = grid.get((gx + dx) + "," + (gy + dy));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const nid = bucket[i];
            if (Math.abs(nodes[nid][0] - pt[0]) <= CELL && Math.abs(nodes[nid][1] - pt[1]) <= CELL) {
              return nid;
            }
          }
        }
      }
      const id = nodes.length;
      nodes.push([pt[0], pt[1]]);
      adj.push([]);
      const key = gx + "," + gy;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(id);
      return id;
    }

    for (let r = 0; r < roads.length; r++) {
      const rn = roads[r];
      const path = Array.isArray(rn.path) ? rn.path : (Array.isArray(rn.coords) ? rn.coords : []);
      if (path.length < 2) continue;
      const isHwy = rn.type !== "prov";
      const penalty = isHwy ? 1.0 : 1.32;
      const code = String(rn.code || "").trim();
      const name = String(rn.name || "").trim();
      const label = (code && name && !name.includes(code)) ? (code + name) : (name || code || "高速/主干道");

      let prevIdx = 0;
      let u = getOrCreateNode(path[0]);
      for (let i = 1; i < path.length; i++) {
        const isEnd = i === path.length - 1;
        const stepDeg = Math.abs(path[i][0] - path[prevIdx][0]) + Math.abs(path[i][1] - path[prevIdx][1]);
        if (!isEnd && stepDeg < 0.025) continue;
        const v = getOrCreateNode(path[i]);
        if (u !== v) {
          const sub = path.slice(prevIdx, i + 1);
          const km = Math.max(0.2, polylineLengthKm(sub));
          adj[u].push({ to: v, km, cost: km * penalty, label, pts: sub });
          adj[v].push({ to: u, km, cost: km * penalty, label, pts: sub.slice().reverse() });
        }
        u = v;
        prevIdx = i;
      }
    }

    // Weld close highway interchanges (<= 8.5 km) whose ramps are slightly offset
    const LINK_CELL = 0.085;
    const linkGrid = new Map();
    for (let i = 0; i < nodes.length; i++) {
      const k = Math.round(nodes[i][0] / LINK_CELL) + "," + Math.round(nodes[i][1] / LINK_CELL);
      if (!linkGrid.has(k)) linkGrid.set(k, []);
      linkGrid.get(k).push(i);
    }
    for (let u = 0; u < nodes.length; u++) {
      const gx = Math.round(nodes[u][0] / LINK_CELL), gy = Math.round(nodes[u][1] / LINK_CELL);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const b = linkGrid.get((gx + dx) + "," + (gy + dy));
          if (!b) continue;
          for (let k = 0; k < b.length; k++) {
            const v = b[k];
            if (v <= u) continue;
            const dKm = haversineKm(nodes[u], nodes[v]);
            if (dKm <= 8.5 && !adj[u].some(e => e.to === v)) {
              const pts = [nodes[u], nodes[v]];
              adj[u].push({ to: v, km: dKm, cost: dKm * 1.18, label: "", pts });
              adj[v].push({ to: u, km: dKm, cost: dKm * 1.18, label: "", pts: [nodes[v], nodes[u]] });
            }
          }
        }
      }
    }

    cachedRoadRef = roads;
    cachedGraph = { nodes, adj };
    return cachedGraph;
  }

  function findCandidateGraphNodes(graph, coord, maxDeg, maxCount) {
    const hits = [];
    const midLat = Math.max(-62, Math.min(62, coord[1]));
    const maxLat = maxDeg, maxLng = maxDeg / Math.max(0.42, Math.cos((midLat * PI) / 180));
    for (let i = 0; i < graph.nodes.length; i++) {
      const n = graph.nodes[i];
      if (Math.abs(n[1] - coord[1]) > maxLat || Math.abs(n[0] - coord[0]) > maxLng) continue;
      hits.push({ id: i, km: haversineKm(coord, n) });
    }
    if (!hits.length) return [];
    hits.sort((a, b) => a.km - b.km);
    const minKm = hits[0].km;
    const out = [hits[0]];
    for (let i = 1; i < hits.length && out.length < maxCount; i++) {
      if (hits[i].km > minKm + 32) break;
      if (out.every(o => haversineKm(graph.nodes[o.id], graph.nodes[hits[i].id]) >= 7)) {
        out.push(hits[i]);
      }
    }
    return out;
  }

  function buildCurvedPath(c1, c2, numPts, bendFactor, roadLike) {
    const rawPts = [];
    let dx = c2[0] - c1[0];
    const crossesDateline = !roadLike && Math.abs(dx) > 180;
    if (crossesDateline) dx = dx > 0 ? dx - 360 : dx + 360;
    const dy = c2[1] - c1[1];
    const len = Math.hypot(dx, dy) || 1e-6;
    const nx = -dy / len, ny = dx / len;
    const sign = ((Math.round((c1[0] + c2[1]) * 1000) % 2) === 0 ? 1 : -1);
    for (let i = 0; i < numPts; i++) {
      const t = i / (numPts - 1);
      let offset = 0;
      if (roadLike) {
        offset = len * bendFactor * (Math.sin(PI * t) * 0.65 + Math.sin(2 * PI * t) * 0.35 * sign);
      } else {
        offset = 4 * t * (1 - t) * len * bendFactor;
      }
      const xUnwrapped = c1[0] + dx * t + nx * offset;
      const yVal = Math.max(-85, Math.min(85, c1[1] + dy * t + ny * offset));
      rawPts.push([xUnwrapped, yVal]);
    }
    rawPts[0] = [c1[0], c1[1]];
    rawPts[rawPts.length - 1] = [c1[0] + dx, c2[1]];

    if (!crossesDateline) {
      return rawPts.map(p => [Number(p[0].toFixed(5)), Number(p[1].toFixed(5))]);
    }

    const wrapLng = x => {
      let w = ((x + 180) % 360 + 360) % 360 - 180;
      if (w === -180 && x > 0) w = 180;
      return w;
    };
    const pts = [[Number(c1[0].toFixed(5)), Number(c1[1].toFixed(5))]];
    for (let i = 1; i < rawPts.length; i++) {
      const prev = rawPts[i - 1], cur = rawPts[i];
      if ((prev[0] <= 180 && cur[0] > 180) || (prev[0] >= -180 && cur[0] < -180)) {
        const bnd = cur[0] > 180 ? 180 : -180;
        const frac = (bnd - prev[0]) / ((cur[0] - prev[0]) || 1e-9);
        const yCross = Number((prev[1] + frac * (cur[1] - prev[1])).toFixed(5));
        pts.push([bnd, yCross]);
        pts.push([-bnd, yCross]);
      }
      pts.push([Number(wrapLng(cur[0]).toFixed(5)), Number(cur[1].toFixed(5))]);
    }
    pts[pts.length - 1] = [Number(c2[0].toFixed(5)), Number(c2[1].toFixed(5))];
    return pts;
  }

  function planLegOfflineSync(fromCoord, toCoord, transport = "drive", transportNo = "") {
    const c1 = validCoord(fromCoord), c2 = validCoord(toCoord);
    if (!c1 || !c2) return { path: [], distance_km: 0, normal_hours: 0, festival_hours: 0, road_name: "", source: "empty" };
    const dKm = haversineKm(c1, c2);
    if (dKm < 0.05) {
      return { path: [c1, c2], distance_km: 0, normal_hours: 0, festival_hours: 0, road_name: "同城步行", source: "direct" };
    }

    const tr = String(transport || "drive").toLowerCase();
    const tNo = String(transportNo || "").trim();
    if (tr === "ferry" || tr === "boat" || tr === "ship") {
      const path = buildCurvedPath(c1, c2, 20, 0.08, false);
      const distance_km = Number((dKm * 1.08).toFixed(1));
      const normal_hours = Number((dKm / 36 + 0.25).toFixed(2));
      const road_name = tNo ? `⛴️ ${tNo} 航道` : "⛴️ 海岛轮渡/水路";
      return {
        path,
        distance_km,
        normal_hours,
        festival_hours: normal_hours,
        road_name,
        source: "arc"
      };
    }
    if (tr === "flight" || tr === "air" || tr === "train" || tr === "rail") {
      const isFlight = tr === "flight" || tr === "air";
      const path = buildCurvedPath(c1, c2, 24, isFlight ? 0.15 : 0.07, false);
      const distance_km = Number((dKm * (isFlight ? 1.05 : 1.16)).toFixed(1));
      const normal_hours = Number((isFlight ? dKm / 720 + 0.6 : dKm / 235 + 0.25).toFixed(2));
      const road_name = isFlight
        ? (tNo ? `✈️ ${tNo} 航线` : "空中航线")
        : (tNo ? `🚄 ${tNo} 铁路干线` : "高铁/铁路干线");
      return {
        path,
        distance_km,
        normal_hours,
        festival_hours: normal_hours,
        road_name,
        source: "arc"
      };
    }

    // Try trunk-highway A* graph anywhere BUILTIN_MAP_EXTRA.roadNetwork has nodes nearby
    if (dKm >= 16) {
      const graph = getHighwayGraph();
      if (graph) {
        const snapDeg = dKm >= 60 ? 0.45 : 0.35;
        const sCands = findCandidateGraphNodes(graph, c1, snapDeg, 8);
        const eCands = findCandidateGraphNodes(graph, c2, snapDeg, 8);
        if (sCands.length && eCands.length && !(sCands.length === 1 && eCands.length === 1 && sCands[0].id === eCands[0].id)) {
          const N = graph.nodes.length;
          const gScore = new Float64Array(N).fill(Infinity);
          const prevNode = new Int32Array(N).fill(-1);
          const prevEdge = new Int32Array(N).fill(-1);
          const startNodeOf = new Int32Array(N).fill(-1);
          const closed = new Uint8Array(N);
          const endMap = new Map();
          eCands.forEach(ec => endMap.set(ec.id, ec.km));

          // Binary min-heap for fast multi-entry A*
          const heapNodes = [];
          const heapF = [];
          const pushHeap = (nid, fVal) => {
            let idx = heapNodes.length;
            heapNodes.push(nid);
            heapF.push(fVal);
            while (idx > 0) {
              const p = (idx - 1) >> 1;
              if (heapF[p] <= heapF[idx]) break;
              [heapNodes[p], heapNodes[idx]] = [heapNodes[idx], heapNodes[p]];
              [heapF[p], heapF[idx]] = [heapF[idx], heapF[p]];
              idx = p;
            }
          };

          sCands.forEach(sc => {
            gScore[sc.id] = sc.km * 1.22;
            startNodeOf[sc.id] = sc.id;
            pushHeap(sc.id, gScore[sc.id] + haversineKm(graph.nodes[sc.id], c2) * 0.9);
          });

          const maxCost = Math.max(dKm * 2.1, dKm + 45);
          let bestGoal = -1, bestTotalCost = Infinity;

          while (heapNodes.length > 0) {
            const u = heapNodes[0], uF = heapF[0];
            const lastN = heapNodes.pop(), lastF = heapF.pop();
            if (heapNodes.length > 0) {
              heapNodes[0] = lastN; heapF[0] = lastF;
              let i = 0;
              while (true) {
                const l = 2 * i + 1, r = l + 1;
                let sm = i;
                if (l < heapF.length && heapF[l] < heapF[sm]) sm = l;
                if (r < heapF.length && heapF[r] < heapF[sm]) sm = r;
                if (sm === i) break;
                [heapNodes[i], heapNodes[sm]] = [heapNodes[sm], heapNodes[i]];
                [heapF[i], heapF[sm]] = [heapF[sm], heapF[i]];
                i = sm;
              }
            }
            if (closed[u]) continue;
            if (uF >= bestTotalCost) break;
            closed[u] = 1;
            if (endMap.has(u) && u !== startNodeOf[u]) {
              const tot = gScore[u] + endMap.get(u) * 1.22;
              if (tot < bestTotalCost) { bestTotalCost = tot; bestGoal = u; }
            }
            if (gScore[u] > maxCost) continue;

            const edges = graph.adj[u];
            for (let k = 0; k < edges.length; k++) {
              const ed = edges[k];
              if (closed[ed.to]) continue;
              const candG = gScore[u] + ed.cost;
              if (candG < gScore[ed.to]) {
                gScore[ed.to] = candG;
                prevNode[ed.to] = u;
                prevEdge[ed.to] = k;
                startNodeOf[ed.to] = startNodeOf[u];
                pushHeap(ed.to, candG + haversineKm(graph.nodes[ed.to], c2) * 0.9);
              }
            }
          }

          if (bestGoal >= 0) {
            const sId = startNodeOf[bestGoal];
            const sKm = haversineKm(c1, graph.nodes[sId]);
            const eKm = endMap.get(bestGoal) || haversineKm(graph.nodes[bestGoal], c2);
            const edgeSeq = [];
            let cur = bestGoal;
            while (cur !== sId && prevNode[cur] !== -1) {
              const p = prevNode[cur];
              edgeSeq.push(graph.adj[p][prevEdge[cur]]);
              cur = p;
            }
            edgeSeq.reverse();
            const graphKm = edgeSeq.reduce((acc, e) => acc + e.km, 0);
            const totalEstKm = sKm * 1.2 + graphKm + eKm * 1.2;
            if (totalEstKm <= Math.max(dKm * 1.85, dKm + 38)) {
              const pts = [];
              if (sKm > 0.4) pts.push(...buildCurvedPath(c1, graph.nodes[sId], 5, 0.04, true));
              else pts.push(c1);
              const roadNames = [];
              for (let i = 0; i < edgeSeq.length; i++) {
                const ed = edgeSeq[i];
                if (ed.label && !roadNames.includes(ed.label)) roadNames.push(ed.label);
                for (let j = (i === 0 ? 0 : 1); j < ed.pts.length; j++) pts.push(ed.pts[j]);
              }
              if (eKm > 0.4) {
                const tail = buildCurvedPath(graph.nodes[bestGoal], c2, 5, 0.04, true);
                for (let j = 1; j < tail.length; j++) pts.push(tail[j]);
              } else {
                pts.push(c2);
              }
              const cleanPath = simplifyPolyline(pts, 0.0018);
              const distance_km = Number(Math.max(dKm * 1.05, polylineLengthKm(cleanPath)).toFixed(1));
              const normal_hours = Number((distance_km / 82).toFixed(2));
              return {
                path: cleanPath,
                distance_km,
                normal_hours,
                festival_hours: Number((normal_hours * 1.28).toFixed(2)),
                road_name: roadNames.slice(0, 4).join(" → ") || "高速/国省干道",
                source: "offline-graph"
              };
            }
          }
        }
      }
    }

    // Smooth road-like fallback curve
    const numPts = dKm > 80 ? 18 : 12;
    const path = buildCurvedPath(c1, c2, numPts, 0.055, true);
    const distance_km = Number((dKm * 1.25).toFixed(1));
    const speed = dKm < 25 ? 42 : (dKm < 80 ? 62 : 78);
    const normal_hours = Number((distance_km / speed).toFixed(2));
    return {
      path,
      distance_km,
      normal_hours,
      festival_hours: Number((normal_hours * 1.26).toFixed(2)),
      road_name: dKm >= 28 ? "高速/国省干道" : "城市道路/县道",
      source: "offline-curve"
    };
  }

  async function planLegRoute(fromCoord, toCoord, mode = "auto", transport = "drive", transportNo = "") {
    const c1 = validCoord(fromCoord), c2 = validCoord(toCoord);
    if (!c1 || !c2) return planLegOfflineSync(fromCoord, toCoord, transport, transportNo);
    const tr = String(transport || "drive").toLowerCase();
    if (tr !== "drive" || mode === "offline" || typeof fetch !== "function" || haversineKm(c1, c2) < 0.08) {
      return planLegOfflineSync(c1, c2, transport, transportNo);
    }

    const osrmUrl = "https://router.project-osrm.org/route/v1/driving/" +
      c1[0] + "," + c1[1] + ";" + c2[0] + "," + c2[1] + "?overview=full&geometries=geojson&steps=true";
    const data = await fetchWithTimeout(osrmUrl, 4500);
    if (data && data.code === "Ok" && Array.isArray(data.routes) && data.routes[0]) {
      const r = data.routes[0];
      const rawCoords = (r.geometry && Array.isArray(r.geometry.coordinates)) ? r.geometry.coordinates : [];
      if (rawCoords.length >= 2) {
        const path = rawCoords.length > 140 ? simplifyPolyline(rawCoords, 0.0016) : rawCoords.map(validCoord).filter(Boolean);
        const distance_km = Number((r.distance / 1000).toFixed(1));
        const normal_hours = Number((r.duration / 3600).toFixed(2));
        const names = [];
        const steps = (r.legs && r.legs[0] && Array.isArray(r.legs[0].steps)) ? r.legs[0].steps : [];
        steps.sort((a, b) => (b.distance || 0) - (a.distance || 0)).forEach(st => {
          const ref = String(st.ref || "").split(";")[0].trim();
          const nm = String(st.name || "").trim();
          const label = (ref && nm && !nm.includes(ref)) ? (ref + nm) : (ref || nm);
          if (label && label.length >= 2 && !names.includes(label)) names.push(label);
        });
        return {
          path,
          distance_km,
          normal_hours,
          festival_hours: Number((normal_hours * 1.28).toFixed(2)),
          road_name: names.slice(0, 3).join(" → ") || "高速/主干道",
          source: "osrm"
        };
      }
    }
    return planLegOfflineSync(c1, c2, transport, transportNo);
  }

  // =========================================================================
  // 5. Rebuild All Daily Routes & >20km Segments (Sync & Async)
  // =========================================================================
  function formatHoursLabel(h) {
    if (!Number.isFinite(h) || h <= 0) return "";
    if (h < 1) return Math.max(5, Math.round(h * 60)) + "分钟";
    return "约 " + h.toFixed(1) + "h";
  }

  function normalizeModeCode(raw) {
    const m = String(raw || "").trim().toLowerCase();
    if (m === "flight" || m === "air") return "flight";
    if (m === "train" || m === "rail") return "train";
    if (m === "ferry" || m === "boat" || m === "ship") return "ferry";
    if (m === "drive") return "drive";
    return "";
  }

  function defaultModeStyle(mode, day) {
    if (mode === "flight") return { color: "#7c3aed", dash: "9,6" };
    if (mode === "train") return { color: "#ea580c", dash: "5,5" };
    if (mode === "ferry") return { color: "#0891b2", dash: "3,5" };
    const dMode = normalizeModeCode(day && day.transport_mode) || "drive";
    return { color: (dMode === "drive" && day && day.color) ? String(day.color) : "#0284c7", dash: null };
  }

  function inferLegTransport(day, sFrom, sTo, dKm) {
    const dMode = normalizeModeCode(day && day.transport_mode);
    if (dMode === "flight" || dMode === "train" || dMode === "ferry") {
      return dMode;
    }
    const noteTxt = String((sTo && sTo.doc_note) || "");
    const legTxt = [sFrom && sFrom.name, sTo && sTo.name, noteTxt].filter(Boolean).join(" ");
    if (/⛴️|轮渡|渡轮|船班|海峡轮渡|乘船前往|坐船前往|坐船去|乘船去|\bferry\b/i.test(noteTxt) ||
        (/⛴️|轮渡|渡轮|海峡轮渡|\bferry\b/i.test(legTxt))) {
      return "ferry";
    }
    if (/✈️|直飞|飞抵|航班/.test(noteTxt) ||
        (dKm > 450 && /机场|Airport|空港/i.test(sFrom && sFrom.name || "") && /机场|Airport|空港/i.test(sTo && sTo.name || "")) ||
        dKm > 2600) {
      return "flight";
    }
    if (/🚄|高铁|动车|动卧|城际铁路|新干线|Shinkansen|Nozomi|Hikari|Kodama|KTX|Eurostar|欧洲之星|TGV|ICE|AVE|Frecciarossa|欧铁|冰川快车|黄金列车/i.test(noteTxt)) {
      return "train";
    }
    const txt = [dKm > 180 ? (day && day.name) : "", dKm > 180 ? (day && day.transport_no) : "", legTxt].filter(Boolean).join(" ");
    if (/飞机|航班|飞抵|直飞|Airport|空港/i.test(txt)) {
      return "flight";
    }
    if (/高铁|动车|动卧|城际铁路|新干线|Shinkansen|Nozomi|Hikari|Kodama|KTX|Eurostar|欧洲之星|TGV|ICE|AVE|Frecciarossa|欧铁|冰川快车|黄金列车/i.test(txt) && (/站|Station|Gare|Hbf|Stazione/i.test(sFrom && sFrom.name || "") || /站|Station|Gare|Hbf|Stazione/i.test(sTo && sTo.name || "") || /新干线|Shinkansen|Eurostar|欧洲之星|TGV|ICE|AVE|KTX|冰川快车|黄金列车/i.test(txt))) {
      return "train";
    }
    return "drive";
  }

  function resolveLegOverride(day, s1, s2, legIdx, dKm) {
    const list = (day && Array.isArray(day.leg_modes)) ? day.leg_modes : [];
    const id1 = s1 && s1.id != null ? String(s1.id) : "";
    const id2 = s2 && s2.id != null ? String(s2.id) : "";
    let ov = null;
    if (id1 && id2) {
      ov = list.find(m => m && String(m.from_id) === id1 && String(m.to_id) === id2) || null;
    }
    if (!ov && legIdx != null && list[legIdx]) {
      const cand = list[legIdx];
      if (!cand.from_id || !cand.to_id || (String(cand.from_id) === id1 && String(cand.to_id) === id2)) {
        ov = cand;
      }
    }
    const dist = dKm != null ? dKm : (s1 && s2 ? haversineKm(s1.coords, s2.coords) : 0);
    const explicitMode = ov && ov.mode && String(ov.mode).toLowerCase() !== "inherit" ? normalizeModeCode(ov.mode) : "";
    if (explicitMode) {
      const dMode = normalizeModeCode(day && day.transport_mode) || "drive";
      const tNo = ov.transport_no != null
        ? String(ov.transport_no).trim()
        : (explicitMode === dMode ? String((day && day.transport_no) || "").trim() : "");
      return { mode: explicitMode, transport_no: tNo, isExplicit: true };
    }
    const inferred = inferLegTransport(day, s1, s2, dist);
    const dMode = normalizeModeCode(day && day.transport_mode) || "drive";
    let tNo = (ov && ov.transport_no != null && String(ov.transport_no).trim())
      ? String(ov.transport_no).trim()
      : (inferred === dMode ? String((day && day.transport_no) || "").trim() : "");
    if (!tNo && inferred !== "drive" && s2 && s2.doc_note) {
      const codeM = /\b((?:CA|MU|CZ|HU|ZH|MF|3U|SC|FM|9C|HO|GS|JD|UO|AK|SQ|TR|CX|FD|SL|VN|TG|MH|NH|JL|KE|OZ|AF|LH|BA|KL|LX|EK|QR|UA|AA|DL|AC|QF|NZ)\d{2,4}|(?:ETS|TGV|ICE|AVE|KTX)\s*\d{1,4}|[GDZKT]\d{1,4})\b/i.exec(s2.doc_note);
      if (codeM) tNo = codeM[1].replace(/\s+/g, "").toUpperCase();
    }
    return { mode: inferred, transport_no: tNo, isExplicit: false };
  }

  function resolveDaySpots(project, day, spotMap, prevLastSpot) {
    const spots = Array.isArray(project.spots) ? project.spots : [];
    let list = Array.isArray(day.spot_ids) && day.spot_ids.length > 0
      ? day.spot_ids.map(id => spotMap.get(String(id))).filter(Boolean)
      : spots.filter(s => s.day === day.day && (day.branch === "MAIN" || s.branch === "MAIN" || s.branch === day.branch));
    list = list.filter(s => s.is_place !== false && validCoord(s.coords));
    if (list.length === 1 && prevLastSpot && validCoord(prevLastSpot.coords) && haversineKm(prevLastSpot.coords, list[0].coords) > 0.5) {
      list = [prevLastSpot, list[0]];
    }
    return list;
  }

  function applyDayLegsResult(day, daySpots, legs, thresholdKm, overwriteStats, segmentsOut) {
    const mergedPts = [];
    let totalKm = 0, totalNormH = 0, totalFestH = 0;
    const hwySet = [];
    const validLegs = [];
    for (let i = 0; i < legs.length; i++) {
      const item = legs[i];
      if (!item || !item.leg || !Array.isArray(item.leg.path) || item.leg.path.length < 2) continue;
      validLegs.push(item);
    }

    const dayMode = normalizeModeCode(day && day.transport_mode) || "drive";
    const distinctModes = new Set(validLegs.map(x => normalizeModeCode(x.mode) || "drive"));
    const isUniformWithDay = distinctModes.size <= 1 && (validLegs.length === 0 || (normalizeModeCode(validLegs[0].mode) || "drive") === dayMode);
    const legRenders = [];
    let hasDriveLeg = false;

    for (let i = 0; i < validLegs.length; i++) {
      const { leg, fromSpot, toSpot } = validLegs[i];
      const lMode = normalizeModeCode(validLegs[i].mode) || "drive";
      const lNo = String(validLegs[i].transport_no || "").trim();
      if (lMode === "drive") hasDriveLeg = true;

      let lColor, lDash;
      if (isUniformWithDay) {
        const fb = defaultModeStyle(lMode, day);
        lColor = String((day && day.color) || fb.color);
        lDash = (day && day.dash !== undefined) ? day.dash : fb.dash;
      } else {
        const st = defaultModeStyle(lMode, day);
        lColor = st.color;
        lDash = st.dash;
      }

      legRenders.push({
        from_id: String((fromSpot && fromSpot.id) || ""),
        to_id: String((toSpot && toSpot.id) || ""),
        mode: lMode,
        color: lColor,
        dash: lDash || null,
        transport_no: lNo,
        distance_km: Number(leg.distance_km || 0),
        road_name: String(leg.road_name || ""),
        path: leg.path
      });

      for (let j = (mergedPts.length === 0 ? 0 : 1); j < leg.path.length; j++) {
        mergedPts.push(leg.path[j]);
      }
      totalKm += leg.distance_km || 0;
      totalNormH += leg.normal_hours || 0;
      totalFestH += leg.festival_hours || 0;

      if (leg.road_name && !/城市道路|同城步行/.test(leg.road_name)) {
        leg.road_name.split(/\s*→\s*/).forEach(rn => {
          if (rn && !hwySet.includes(rn)) hwySet.push(rn);
        });
      }

      if ((leg.distance_km || 0) >= thresholdKm) {
        const mid = leg.path[Math.floor(leg.path.length / 2)] || toSpot.coords;
        segmentsOut.push({
          id: "SEG_" + (segmentsOut.length + 1),
          day: String(day.day || "D1"),
          branch: String(day.branch || "MAIN"),
          from: String(fromSpot.short_name || fromSpot.name || "起点"),
          to: String(toSpot.short_name || toSpot.name || "终点"),
          from_coords: validCoord(fromSpot.coords),
          to_coords: validCoord(toSpot.coords),
          mid_coords: validCoord(mid),
          distance_km: Math.round(leg.distance_km),
          road_name: String(leg.road_name || "高速/主干道"),
          normal_time: formatHoursLabel(leg.normal_hours),
          festival_time: formatHoursLabel(leg.festival_hours),
          congestion_risk: lMode === "drive" && leg.distance_km > 180 ? "中" : "低",
          bottleneck_note: "",
          path: leg.path
        });
      }
    }

    day.leg_renders = legRenders;
    day.paths = mergedPts.length >= 2 ? [mergedPts] : [];
    const bboxSource = mergedPts.length >= 2 ? mergedPts : daySpots.map(s => s.coords);
    day.bbox = bboxSource.length > 0 ? computeBounds(bboxSource, 0.12) : null;

    if (overwriteStats || !day.total_km) day.total_km = totalKm > 0 ? Math.round(totalKm) + " km" : "";
    if (overwriteStats || !day.normal_time) day.normal_time = formatHoursLabel(totalNormH);
    if (overwriteStats || !day.festival_time) {
      if (!hasDriveLeg && (dayMode === "flight" || dayMode === "train" || dayMode === "ferry" || validLegs.length > 0)) {
        if (!day.festival_time) day.festival_time = "";
      } else {
        day.festival_time = totalFestH > 0 ? "节假日预计 " + formatHoursLabel(totalFestH) : "";
      }
    }
    if (overwriteStats || !day.highway_path) {
      day.highway_path = hwySet.length > 0
        ? hwySet.slice(0, 5).join(" → ")
        : daySpots.map(s => s.short_name || s.name).join(" → ");
    }
  }

  function rebuildSingleDayOfflineSync(project, dayOrId, thresholdKm = 20) {
    if (!project || typeof project !== "object") return null;
    const days = Array.isArray(project.days) ? project.days : [];
    const dIdx = typeof dayOrId === "object" && dayOrId
      ? days.indexOf(dayOrId)
      : days.findIndex(x => String(x.id) === String(dayOrId));
    const day = dIdx >= 0 ? days[dIdx] : (typeof dayOrId === "object" ? dayOrId : null);
    if (!day) return null;

    const spotMap = new Map((project.spots || []).map(s => [String(s.id), s]));
    let prevLastSpot = null;
    for (let i = 0; i < dIdx; i++) {
      const ds = resolveDaySpots(project, days[i], spotMap, prevLastSpot);
      if (ds.length > 0) prevLastSpot = ds[ds.length - 1];
    }

    const daySpots = resolveDaySpots(project, day, spotMap, prevLastSpot);
    const prevRenders = Array.isArray(day.leg_renders) ? day.leg_renders : [];
    const legs = [];
    for (let i = 0; i < daySpots.length - 1; i++) {
      const s1 = daySpots[i], s2 = daySpots[i + 1];
      const dKm = haversineKm(s1.coords, s2.coords);
      const { mode, transport_no } = resolveLegOverride(day, s1, s2, i, dKm);
      const cached = mode === "drive"
        ? prevRenders.find(lr => lr && lr.mode === "drive" && String(lr.from_id) === String(s1.id) && String(lr.to_id) === String(s2.id) && Array.isArray(lr.path) && lr.path.length > 2 && haversineKm(lr.path[0], s1.coords) < 0.3 && haversineKm(lr.path[lr.path.length - 1], s2.coords) < 0.3)
        : null;
      const leg = cached
        ? {
            path: cached.path,
            distance_km: cached.distance_km || Number(polylineLengthKm(cached.path).toFixed(1)),
            normal_hours: Number(((cached.distance_km || dKm * 1.2) / 78).toFixed(2)),
            festival_hours: Number((((cached.distance_km || dKm * 1.2) / 78) * 1.26).toFixed(2)),
            road_name: cached.road_name || "高速/国省干道",
            source: "cached"
          }
        : planLegOfflineSync(s1.coords, s2.coords, mode, transport_no);
      legs.push({ fromSpot: s1, toSpot: s2, mode, transport_no, leg });
    }

    const daySegs = [];
    applyDayLegsResult(day, daySpots, legs, thresholdKm, true, daySegs);

    const existingSegs = Array.isArray(project.segmentsOver20km) ? project.segmentsOver20km : [];
    const mergedSegs = [];
    let inserted = false;
    const matchDaySeg = sg => String(sg.day) === String(day.day) && String(sg.branch || "MAIN") === String(day.branch || "MAIN");
    for (let i = 0; i < existingSegs.length; i++) {
      if (matchDaySeg(existingSegs[i])) {
        if (!inserted) {
          daySegs.forEach(ns => mergedSegs.push(ns));
          inserted = true;
        }
      } else {
        mergedSegs.push(existingSegs[i]);
      }
    }
    if (!inserted && daySegs.length > 0) daySegs.forEach(ns => mergedSegs.push(ns));
    mergedSegs.forEach((sg, idx) => { if (/^SEG_\d+$/.test(String(sg.id || ""))) sg.id = "SEG_" + (idx + 1); });
    project.segmentsOver20km = mergedSegs;
    return day;
  }

  function rebuildAllRoutesOfflineSync(project, thresholdKm = 20) {
    if (!project || typeof project !== "object") return project;
    const days = Array.isArray(project.days) ? project.days : [];
    const spotMap = new Map((project.spots || []).map(s => [String(s.id), s]));
    const segmentsOut = [];
    let prevLastSpot = null;

    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      const daySpots = resolveDaySpots(project, day, spotMap, prevLastSpot);
      const legs = [];
      for (let i = 0; i < daySpots.length - 1; i++) {
        const s1 = daySpots[i], s2 = daySpots[i + 1];
        const { mode, transport_no } = resolveLegOverride(day, s1, s2, i, haversineKm(s1.coords, s2.coords));
        legs.push({ fromSpot: s1, toSpot: s2, mode, transport_no, leg: planLegOfflineSync(s1.coords, s2.coords, mode, transport_no) });
      }
      applyDayLegsResult(day, daySpots, legs, thresholdKm, true, segmentsOut);
      if (daySpots.length > 0) prevLastSpot = daySpots[daySpots.length - 1];
    }
    project.segmentsOver20km = segmentsOut;
    return project;
  }

  async function rebuildAllRoutesAndSegments(project, options = { mode: "offline", thresholdKm: 20, overwriteStats: true }) {
    if (!project || typeof project !== "object") return project;
    const opts = options || {};
    const mode = opts.mode || "offline";
    const thresholdKm = opts.thresholdKm != null ? Number(opts.thresholdKm) : 20;
    const overwriteStats = opts.overwriteStats !== false;
    const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;

    const days = Array.isArray(project.days) ? project.days : [];
    const spotMap = new Map((project.spots || []).map(s => [String(s.id), s]));
    const dayTasks = [];
    let totalLegs = 0, prevLastSpot = null;

    for (let d = 0; d < days.length; d++) {
      const daySpots = resolveDaySpots(project, days[d], spotMap, prevLastSpot);
      totalLegs += Math.max(0, daySpots.length - 1);
      dayTasks.push({ day: days[d], daySpots });
      if (daySpots.length > 0) prevLastSpot = daySpots[daySpots.length - 1];
    }

    const segmentsOut = [];
    let completed = 0;
    for (let d = 0; d < dayTasks.length; d++) {
      const { day, daySpots } = dayTasks[d];
      const legs = [];
      for (let i = 0; i < daySpots.length - 1; i++) {
        const s1 = daySpots[i], s2 = daySpots[i + 1];
        const resolved = resolveLegOverride(day, s1, s2, i, haversineKm(s1.coords, s2.coords));
        const leg = await planLegRoute(s1.coords, s2.coords, mode, resolved.mode, resolved.transport_no);
        legs.push({ fromSpot: s1, toSpot: s2, mode: resolved.mode, transport_no: resolved.transport_no, leg });
        completed++;
        if (onProgress) onProgress({ completed, total: totalLegs, day: day.day });
      }
      applyDayLegsResult(day, daySpots, legs, thresholdKm, overwriteStats, segmentsOut);
    }
    project.segmentsOver20km = segmentsOut;
    return project;
  }

  // =========================================================================
  // 6. Vector Map Geo Slicer for Standalone HTML Export
  // =========================================================================
  function bboxIntersects(a, b) {
    if (!a || !b) return false;
    return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
  }

  function coordsBbox(coords) {
    if (!Array.isArray(coords) || coords.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      if (!c) continue;
      if (c[0] < minX) minX = c[0];
      if (c[0] > maxX) maxX = c[0];
      if (c[1] < minY) minY = c[1];
      if (c[1] > maxY) maxY = c[1];
    }
    return Number.isFinite(minX) ? [minX, minY, maxX, maxY] : null;
  }

  function normCityKey(s) {
    return String(s || "").trim().replace(/(?:壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|自治州|地区|盟|府|省|州|邦|市)$/, "");
  }

  function detectCorridorCities(days, citiesFeatures) {
    const feats = Array.isArray(citiesFeatures)
      ? citiesFeatures
      : ((root.BUILTIN_CITIES_GEO && Array.isArray(root.BUILTIN_CITIES_GEO.features)) ? root.BUILTIN_CITIES_GEO.features : []);
    if (!feats.length || !Array.isArray(days) || !days.length) return [];

    const landPolys = [];
    let totalKm = 0;
    const addLandPoly = poly => {
      if (!Array.isArray(poly) || poly.length < 2) return;
      let polyKm = 0;
      for (let i = 1; i < poly.length; i++) {
        const a = poly[i - 1], b = poly[i];
        if (!a || !b || !Number.isFinite(+a[0]) || !Number.isFinite(+a[1]) || !Number.isFinite(+b[0]) || !Number.isFinite(+b[1])) continue;
        const midLat = Math.max(-62, Math.min(62, (+a[1] + +b[1]) * 0.5));
        const cosLat = Math.max(0.42, Math.cos((midLat * PI) / 180));
        polyKm += Math.hypot((+b[0] - +a[0]) * cosLat, +b[1] - +a[1]) * 111.32;
      }
      if (polyKm > 0.5) {
        landPolys.push(poly);
        totalKm += polyKm;
      }
    };
    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      if (!day) continue;
      if (Array.isArray(day.leg_renders) && day.leg_renders.length > 0) {
        for (let l = 0; l < day.leg_renders.length; l++) {
          const lr = day.leg_renders[l];
          if (!lr || (lr.mode && lr.mode !== "drive") || (Array.isArray(lr.dash) ? lr.dash.length > 0 : Boolean(lr.dash))) continue;
          addLandPoly(lr.path);
        }
        continue;
      }
      if (day.transport_mode === "flight" || day.transport_mode === "train" || day.transport_mode === "ferry") continue;
      if (Array.isArray(day.dash) ? day.dash.length > 0 : Boolean(day.dash)) continue;
      const paths = Array.isArray(day.paths) ? day.paths : [];
      for (let p = 0; p < paths.length; p++) addLandPoly(paths[p]);
    }
    if (totalKm <= 0) return [];

    const stepKm = Math.max(12, totalKm / 48);
    const samples = [];
    for (let p = 0; p < landPolys.length && samples.length < 56; p++) {
      const poly = landPolys[p];
      let nextTarget = 0, acc = 0;
      for (let i = 1; i < poly.length && samples.length < 56; i++) {
        const a = poly[i - 1], b = poly[i];
        if (!a || !b || !Number.isFinite(+a[0]) || !Number.isFinite(+a[1]) || !Number.isFinite(+b[0]) || !Number.isFinite(+b[1])) continue;
        const midLat = Math.max(-62, Math.min(62, (+a[1] + +b[1]) * 0.5));
        const cosLat = Math.max(0.42, Math.cos((midLat * PI) / 180));
        const segKm = Math.hypot((+b[0] - +a[0]) * cosLat, +b[1] - +a[1]) * 111.32;
        while (segKm > 1e-6 && acc + segKm >= nextTarget && samples.length < 56) {
          const t = Math.max(0, Math.min(1, (nextTarget - acc) / segKm));
          samples.push([+a[0] + (+b[0] - +a[0]) * t, +a[1] + (+b[1] - +a[1]) * t]);
          nextTarget += stepKm;
        }
        acc += segKm;
      }
      const last = poly[poly.length - 1];
      if (last && Number.isFinite(+last[0]) && Number.isFinite(+last[1]) && samples.length < 58) {
        samples.push([+last[0], +last[1]]);
      }
    }

    const order = [], counts = new Map();
    for (let s = 0; s < samples.length; s++) {
      const [lng, lat] = samples[s];
      for (let f = 0; f < feats.length; f++) {
        const feat = feats[f];
        const props = ensureFeatureMeta(feat);
        if (!props || !props.name || !props.bbox || !feat.geometry) continue;
        const bb = props.bbox;
        if (lng < bb[0] || lng > bb[2] || lat < bb[1] || lat > bb[3]) continue;
        if (pointInGeometry(lng, lat, feat.geometry)) {
          const nm = String(props.name);
          if (!counts.has(nm)) { counts.set(nm, 0); order.push(nm); }
          counts.set(nm, counts.get(nm) + 1);
          break;
        }
      }
    }
    const minHits = totalKm >= 65 ? 2 : 1;
    return order.filter(nm => (counts.get(nm) || 0) >= minHits);
  }

  const CHINA_ADMIN_PROVS = new Set([
    "北京市", "天津市", "河北省", "山西省", "内蒙古自治区", "辽宁省", "吉林省", "黑龙江省",
    "上海市", "江苏省", "浙江省", "安徽省", "福建省", "江西省", "山东省", "河南省",
    "湖北省", "湖南省", "广东省", "广西壮族自治区", "海南省", "重庆市", "四川省", "贵州省",
    "云南省", "西藏自治区", "陕西省", "甘肃省", "青海省", "宁夏回族自治区", "新疆维吾尔自治区",
    "台湾省", "香港特别行政区", "澳门特别行政区"
  ]);

  function isChinaAdminFeature(props) {
    if (!props) return false;
    const ad = Number(props.adcode) || 0;
    if (ad > 0 && ad < 900000) return true;
    return CHINA_ADMIN_PROVS.has(String(props.province || ""));
  }

  function buildSpotAndLandClusters(spots, days, mergeDeg = 15) {
    const rawPts = [];
    spots.forEach(s => { const c = validCoord(s && s.coords); if (c) rawPts.push(c); });
    const samplePoly = poly => {
      if (!Array.isArray(poly) || poly.length < 2) return;
      for (let i = 0; i < poly.length; i += Math.max(1, Math.floor(poly.length / 16))) {
        const c = validCoord(poly[i]);
        if (c) rawPts.push(c);
      }
      const last = validCoord(poly[poly.length - 1]);
      if (last) rawPts.push(last);
    };
    days.forEach(d => {
      if (!d) return;
      if (Array.isArray(d.leg_renders) && d.leg_renders.length > 0) {
        d.leg_renders.forEach(lr => {
          if (!lr || (lr.mode && lr.mode !== "drive") || (Array.isArray(lr.dash) ? lr.dash.length > 0 : Boolean(lr.dash))) return;
          samplePoly(lr.path);
        });
        return;
      }
      if (d.transport_mode === "flight" || d.transport_mode === "train" || d.transport_mode === "ferry") return;
      if (Array.isArray(d.dash) ? d.dash.length > 0 : Boolean(d.dash)) return;
      (d.paths || []).forEach(samplePoly);
    });

    const clusters = [];
    for (let i = 0; i < rawPts.length; i++) {
      const [x, y] = rawPts[i];
      let target = null;
      for (let k = 0; k < clusters.length; k++) {
        const cl = clusters[k];
        if (x >= cl[0] - mergeDeg && x <= cl[2] + mergeDeg && y >= cl[1] - mergeDeg && y <= cl[3] + mergeDeg) {
          target = cl;
          break;
        }
      }
      if (target) {
        if (x < target[0]) target[0] = x;
        if (y < target[1]) target[1] = y;
        if (x > target[2]) target[2] = x;
        if (y > target[3]) target[3] = y;
      } else {
        clusters.push([x, y, x, y]);
      }
    }

    let merged = true;
    while (merged && clusters.length > 1) {
      merged = false;
      for (let i = 0; i < clusters.length && !merged; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          const a = clusters[i], b = clusters[j];
          if (!(b[2] < a[0] - mergeDeg || b[0] > a[2] + mergeDeg || b[3] < a[1] - mergeDeg || b[1] > a[3] + mergeDeg)) {
            a[0] = Math.min(a[0], b[0]);
            a[1] = Math.min(a[1], b[1]);
            a[2] = Math.max(a[2], b[2]);
            a[3] = Math.max(a[3], b[3]);
            clusters.splice(j, 1);
            merged = true;
            break;
          }
        }
      }
    }
    return clusters;
  }

  function computeIntercontinentalCoreBounds(spots, days, allBounds, defaultCore) {
    if (!Array.isArray(spots) || spots.length < 2) return defaultCore;
    const firstSpot = spots[0];
    const origin = validCoord(firstSpot && firstSpot.coords);
    if (!origin) return defaultCore;
    const firstDayCode = String(firstSpot.day || (days[0] && days[0].day) || "D1");
    if (firstDayCode !== "D0" && firstDayCode !== "D1") return defaultCore;

    const lastDayCode = days.length > 1 ? String(days[days.length - 1].day || "") : "";
    const destCoords = [];
    let hasLongHaulDep = false;

    for (let i = 1; i < spots.length; i++) {
      const s = spots[i];
      const c = validCoord(s && s.coords);
      if (!c) continue;
      const dKm = haversineKm(origin, c);
      if (dKm > 2000 && (s.day === "D0" || s.day === "D1" || s.day === "D2" || i <= 3)) {
        hasLongHaulDep = true;
      }
      const isOriginOrReturnHub = dKm <= 300 && (s.day === "D0" || s.day === firstDayCode || (lastDayCode && s.day === lastDayCode));
      if (!isOriginOrReturnHub) {
        destCoords.push(c);
      }
    }
    if (!hasLongHaulDep || destCoords.length === 0) return defaultCore;
    if (!destCoords.every(c => haversineKm(origin, c) > 2000)) return defaultCore;

    const destBounds = computeBounds(destCoords, 0.12);
    const allSpan = (allBounds[2] - allBounds[0]) + (allBounds[3] - allBounds[1]);
    const destSpan = (destBounds[2] - destBounds[0]) + (destBounds[3] - destBounds[1]);
    if (allSpan > 15 && destSpan < allSpan * 0.25) {
      return destBounds;
    }
    return defaultCore;
  }

  function sliceGeoDataForProject(project) {
    const proj = project || {};
    const spots = (Array.isArray(proj.spots) ? proj.spots : []).filter(s => validCoord(s.coords));
    const days = Array.isArray(proj.days) ? proj.days : [];
    const prevSlice = (proj.geoSlice && typeof proj.geoSlice === "object") ? proj.geoSlice : {};

    const allCoords = [];
    const coreCoords = [];
    const hotelCoords = [];
    const corridorSamplePts = [];
    const citySpotsMap = new Map();

    spots.forEach(s => {
      const c = validCoord(s.coords);
      allCoords.push(c);
      corridorSamplePts.push(c);
      if (s.is_hotel || s.category === "stay") hotelCoords.push(c);
      if ((s.day !== "D0" || days.length <= 2) && (s.color_tag === "core" || s.priority >= 3 || !s.is_hotel)) {
        coreCoords.push(c);
      }

      let cityName = String(s.city || "").trim();
      if (!cityName) {
        const rev = reverseGeocodeOffline(c[0], c[1]);
        cityName = rev.city || "";
        if (!s.province && rev.province) s.province = rev.province;
        if (!s.city && rev.city) s.city = rev.city;
        if (!s.district && rev.district) s.district = rev.district;
      }
      if (cityName) {
        if (!citySpotsMap.has(cityName)) citySpotsMap.set(cityName, []);
        citySpotsMap.get(cityName).push(c);
      }
    });

    days.forEach(d => {
      (d.paths || []).forEach(poly => {
        if (!Array.isArray(poly)) return;
        poly.forEach((pt, idx) => {
          const c = validCoord(pt);
          if (!c) return;
          allCoords.push(c);
          if (idx === 0 || idx === poly.length - 1 || idx % 3 === 0) corridorSamplePts.push(c);
        });
      });
    });

    const allBounds = computeBounds(allCoords, 0.12);
    let coreBounds = coreCoords.length > 0 ? computeBounds(coreCoords, 0.12) : allBounds.slice();
    coreBounds = computeIntercontinentalCoreBounds(spots, days, allBounds, coreBounds);
    const hotelBounds = hotelCoords.length > 0 ? computeBounds(hotelCoords, 0.14) : coreBounds.slice();
    const sliceBox = [allBounds[0] - 0.85, allBounds[1] - 0.75, allBounds[2] + 0.85, allBounds[3] + 0.75];
    const isWideGlobal = (allBounds[2] - allBounds[0]) > 32 || (allBounds[3] - allBounds[1]) > 28;

    const savedRb = (proj.meta && proj.meta.regionBounds) || {};
    const regionBounds = Object.assign({}, savedRb, {
      ALL: allBounds,
      CORE: (Array.isArray(savedRb.CORE) && savedRb.CORE.length === 4) ? savedRb.CORE.map(Number) : coreBounds,
      HOTELS: hotelBounds
    });

    const spotMap = new Map(spots.map(s => [String(s.id), s]));
    days.forEach(d => {
      const pts = [];
      (d.paths || []).forEach(poly => { if (Array.isArray(poly)) poly.forEach(p => pts.push(p)); });
      if (pts.length === 0 && Array.isArray(d.spot_ids)) {
        d.spot_ids.forEach(id => { const s = spotMap.get(String(id)); if (s) pts.push(s.coords); });
      }
      if (pts.length > 0 && d.day) {
        regionBounds[d.day] = computeBounds(pts, 0.14);
      }
    });
    citySpotsMap.forEach((pts, cName) => {
      regionBounds[cName] = computeBounds(pts, 0.16);
    });

    // Detect land-route corridor cities & visited pastel map BEFORE slicing features
    const builtinCityFeats = (root.BUILTIN_CITIES_GEO && Array.isArray(root.BUILTIN_CITIES_GEO.features) && root.BUILTIN_CITIES_GEO.features.length)
      ? root.BUILTIN_CITIES_GEO.features
      : ((prevSlice.citiesGeo && Array.isArray(prevSlice.citiesGeo.features)) ? prevSlice.citiesGeo.features : []);
    const corridorCities = detectCorridorCities(days, builtinCityFeats);

    const cityPastel = Object.assign({}, prevSlice.cityPastel || {}, (proj.meta && proj.meta.cityPastel) || {});
    const normColorMap = {};
    Object.keys(cityPastel).forEach(k => {
      const nk = normCityKey(k);
      if (nk && !normColorMap[nk]) normColorMap[nk] = cityPastel[k];
    });

    const visitedCities = [];
    const pushVisited = cName => {
      const c = String(cName || "").trim();
      if (!c) return;
      const nk = normCityKey(c);
      if (!visitedCities.some(v => v === c || (nk && normCityKey(v) === nk))) visitedCities.push(c);
    };
    citySpotsMap.forEach((_, cName) => pushVisited(cName));
    corridorCities.forEach(cName => pushVisited(cName));

    let pIdx = Object.keys(cityPastel).length;
    visitedCities.forEach(cName => {
      if (!cityPastel[cName]) {
        const nk = normCityKey(cName);
        const col = (nk && normColorMap[nk]) ? normColorMap[nk] : PASTEL_PALETTE[pIdx++ % PASTEL_PALETTE.length];
        cityPastel[cName] = col;
        if (nk && !normColorMap[nk]) normColorMap[nk] = col;
      }
    });

    const rawClusters = isWideGlobal ? buildSpotAndLandClusters(spots, days, 15) : [];
    const clusterBoxes35 = rawClusters.map(c => [c[0] - 3.5, c[1] - 3.5, c[2] + 3.5, c[3] + 3.5]);
    const clusterBoxes40 = rawClusters.map(c => [c[0] - 4.0, c[1] - 4.0, c[2] + 4.0, c[3] + 4.0]);

    const provFeatCounts = new Map();
    if (isWideGlobal) {
      builtinCityFeats.forEach(f => {
        const pr = f && f.properties && f.properties.province;
        if (pr) provFeatCounts.set(pr, (provFeatCounts.get(pr) || 0) + 1);
      });
    }

    function nearFlightCorridor(bb, padDeg) {
      if (!bb || !corridorSamplePts.length) return false;
      for (let i = 0; i < corridorSamplePts.length; i++) {
        const p = corridorSamplePts[i];
        if (p[0] >= bb[0] - padDeg && p[0] <= bb[2] + padDeg && p[1] >= bb[1] - padDeg && p[1] <= bb[3] + padDeg) {
          return true;
        }
      }
      return false;
    }

    function filterCityFeatures(builtinFc, fallbackFc) {
      const out = [];
      const seen = new Set();
      const lists = [
        (builtinFc && Array.isArray(builtinFc.features)) ? builtinFc.features : [],
        (fallbackFc && Array.isArray(fallbackFc.features)) ? fallbackFc.features : []
      ];
      lists.forEach(list => {
        list.forEach(feat => {
          const props = ensureFeatureMeta(feat);
          if (!props || !props.bbox) return;
          if (!isWideGlobal) {
            if (!bboxIntersects(props.bbox, sliceBox)) return;
          } else {
            const nm = String(props.name || "");
            const nk = normCityKey(nm);
            const inPastel = Boolean(cityPastel[nm] || (nk && normColorMap[nk]));
            const inCluster = clusterBoxes40.some(cb => bboxIntersects(props.bbox, cb)) ||
              clusterBoxes35.some(cb => bboxIntersects(props.bbox, cb));
            let inMacroCorridor = false;
            if (!inPastel && !inCluster && bboxIntersects(props.bbox, sliceBox) && !isChinaAdminFeature(props)) {
              const pCount = provFeatCounts.get(props.province) || 1;
              const isMacroCountry = (nm && nm === props.province) || pCount <= 3;
              if (isMacroCountry && nearFlightCorridor(props.bbox, 14)) {
                inMacroCorridor = true;
              }
            }
            if (!inPastel && !inCluster && !inMacroCorridor) return;
          }
          const key = String(props.adcode || (props.province || "") + "|" + (props.city || "") + "|" + props.name);
          if (seen.has(key)) return;
          seen.add(key);
          out.push(feat);
        });
      });
      return { type: "FeatureCollection", features: out };
    }

    const citiesGeo = filterCityFeatures(root.BUILTIN_CITIES_GEO, prevSlice.citiesGeo);
    citiesGeo.features.forEach(feat => {
      const nm = feat && feat.properties && feat.properties.name;
      const nk = nm ? normCityKey(nm) : "";
      if (nm && !cityPastel[nm] && nk && normColorMap[nk]) {
        cityPastel[nm] = normColorMap[nk];
      }
    });

    const pastelNormSet = new Set(Object.keys(cityPastel).map(normCityKey).filter(Boolean));
    function filterCountyFeatures(builtinFc, fallbackFc) {
      const out = [];
      const seen = new Set();
      const lists = [
        (builtinFc && Array.isArray(builtinFc.features)) ? builtinFc.features : [],
        (fallbackFc && Array.isArray(fallbackFc.features)) ? fallbackFc.features : []
      ];
      lists.forEach(list => {
        list.forEach(feat => {
          const props = ensureFeatureMeta(feat);
          if (!props || !props.bbox) return;
          if (!isWideGlobal) {
            if (!bboxIntersects(props.bbox, sliceBox)) return;
          } else {
            if (!clusterBoxes40.some(cb => bboxIntersects(props.bbox, cb))) return;
          }
          if (pastelNormSet.size > 0) {
            const nc = normCityKey(props.city), np = normCityKey(props.province), nn = normCityKey(props.name);
            const ok = Boolean(
              (nc && pastelNormSet.has(nc)) ||
              (nn && pastelNormSet.has(nn)) ||
              ((!nc || /^(?:北京|天津|上海|重庆|海南|香港|澳门|新加坡|台湾)$/.test(np)) && np && pastelNormSet.has(np))
            );
            if (!ok) return;
          }
          const key = String(props.adcode || (props.province || "") + "|" + (props.city || "") + "|" + props.name);
          if (seen.has(key)) return;
          seen.add(key);
          out.push(feat);
        });
      });
      return { type: "FeatureCollection", features: out };
    }

    const countiesGeo = filterCountyFeatures(root.BUILTIN_COUNTIES_GEO, prevSlice.countiesGeo);

    const extra = root.BUILTIN_MAP_EXTRA || {};
    function filterPolylineLayer(arrA, arrB, coordKey) {
      const out = [];
      const seen = new Set();
      [arrA || [], arrB || []].forEach(arr => {
        if (!Array.isArray(arr)) return;
        arr.forEach(item => {
          const pts = item[coordKey] || item.path || item.coords || item.ring;
          const bb = item.bbox || coordsBbox(pts);
          if (!bb) return;
          if (!isWideGlobal) {
            if (!bboxIntersects(bb, sliceBox)) return;
          } else {
            if (!clusterBoxes40.some(cb => bboxIntersects(bb, cb))) return;
          }
          const sig = (item.name || item.code || "") + "|" + bb.map(n => n.toFixed(2)).join(",");
          if (seen.has(sig)) return;
          seen.add(sig);
          out.push(item.bbox ? item : Object.assign({}, item, { bbox: bb.map(n => Number(n.toFixed(4))) }));
        });
      });
      return out;
    }

    return {
      citiesGeo,
      countiesGeo,
      cityPastel,
      waterLines: filterPolylineLayer(extra.waterLines, prevSlice.waterLines, "coords"),
      waterPolygons: filterPolylineLayer(extra.waterPolygons, prevSlice.waterPolygons, "ring"),
      roadNetwork: filterPolylineLayer(extra.roadNetwork, prevSlice.roadNetwork, "path"),
      railways: filterPolylineLayer(extra.railways, prevSlice.railways, "coords"),
      scenicParks: filterPolylineLayer(extra.scenicParks, prevSlice.scenicParks, "ring"),
      regionBounds
    };
  }

  const GeoRoutingEngine = {
    isInMainlandChinaForGcj,
    isOutOfChina,
    gcj02ToWgs84,
    wgs84ToGcj02,
    bd09ToWgs84,
    parseCoordInput,
    stripAdminSuffix,
    searchOffline,
    searchOnline,
    searchHybrid,
    reverseGeocodeOffline,
    haversineKm,
    polylineLengthKm,
    simplifyPolyline,
    computeBounds,
    planLegOfflineSync,
    planLegRoute,
    inferLegTransport,
    resolveLegOverride,
    rebuildSingleDayOfflineSync,
    rebuildDayRouteOfflineSync: rebuildSingleDayOfflineSync,
    rebuildAllRoutesOfflineSync,
    rebuildAllRoutesAndSegments,
    detectCorridorCities,
    sliceGeoDataForProject
  };

  if (root) root.GeoRoutingEngine = GeoRoutingEngine;
  if (typeof module !== "undefined" && module.exports) module.exports = GeoRoutingEngine;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
