/* 전국도착 v1 — 17개 시·도 통합 허브 · 지역 분리 로딩 · OSRM 도로 동선 · 맞춤 일정 · 경비 계산기 · 다국어(ko/en/ja/zh) · SHA-256 관리자 잠금 */
(function () {
  'use strict';

  /* ═══════════ 0. 유틸 ═══════════ */
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmtNum(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function won(n) { return Math.round(n || 0).toLocaleString('ko-KR') + '원'; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hhmm(min) { min = Math.round(min); var h = Math.floor(min / 60) % 24, m = min % 60; return pad2(h) + ':' + pad2(m); }
  function durTxt(min) {
    min = Math.round(min || 0);
    if (min >= 60) return Math.floor(min / 60) + (STATE.lang === 'ko' ? '시간 ' : 'h ') + (min % 60) + (STATE.lang === 'ko' ? '분' : 'm');
    return min + (STATE.lang === 'ko' ? '분' : 'm');
  }
  function haversine(a, b) {
    var R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(s));
  }
  function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }

  /* SHA-256 (crypto.subtle 없을 때의 순수 JS 폴백 포함) */
  function sha256Hex(str) {
    if (window.crypto && window.crypto.subtle && window.isSecureContext) {
      try {
        return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
          return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        });
      } catch (e) {}
    }
    return Promise.resolve(sha256Js(str));
  }
  function sha256Js(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var mx = Math.pow, mp = mx(2, 32), i, j, result = '', words = [], asciiBitLength = ascii.length * 8;
    var hash = sha256Js.h = sha256Js.h || [], k = sha256Js.k = sha256Js.k || [], primeCounter = k.length;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mp(candidate, .5) * mp(2, 32)) | 0;
        k[primeCounter++] = (mp(candidate, 1 / 3) * mp(2, 32)) | 0;
      }
    }
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
      j = ascii.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = ((asciiBitLength / mp(2, 32)) | 0);
    words[words.length] = asciiBitLength;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var temp1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] + (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
  }
  var ADMIN_HASH = '58c5c1842a4d744ce9a455b31addc8d3ed8832855a1507d763a08e7b3615b64d';

  /* ═══════════ 1. 다국어 ═══════════ */
  var LANGS = ['ko', 'en', 'ja', 'zh'];
  var LIDX = { ko: 0, en: 1, ja: 2, zh: 3 };
  var LNAME = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文' };
  var T = {
    sloganShort: ['대한민국 17개 시·도 여행을 한곳에서', 'All 17 regions of Korea in one place', '大韓民国17市・道の旅をひとつに', '韩国17个市·道旅行尽在一处'],
    slogan: ['대한민국 17개 시·도 여행을 한곳에서', 'All 17 regions of Korea in one place', '大韓民国17市・道の旅をひとつに', '韩国17个市·道旅行尽在一处'],
    heroKicker: ['전국 17개 시·도 통합 여행 허브', 'Nationwide travel hub for all 17 regions', '全国17市・道の統合旅行ハブ', '韩国17个市·道综合旅行枢纽'],
    heroT1: ['대한민국 17개 시·도 여행을', 'Travel all 17 regions of Korea', '大韓民国17市・道の旅を', '走遍韩国17个市·道'],
    heroT2: ['한곳에서', 'in one place', 'ひとつに', '尽在一处'],
    heroSub: ['시·도를 고르면 지도 핀·시군구·장소 목록·맞춤 일정·검색이 바로 바뀝니다. 강원 892곳 · 제주 238곳 · 전국 {0}곳.', 'Pick a region and the map pins, districts, place list, itinerary and search switch instantly. Gangwon 892 · Jeju 238 · {0} places nationwide.', '市・道を選ぶと、地図ピン・市郡区・スポット一覧・日程・検索がすぐに切り替わります。江原892・済州238・全国{0}か所。', '选择市·道后，地图标记、市区、地点列表、定制行程与搜索立即切换。江原892处·济州238处·全国{0}处。'],
    statSido: ['개 시·도', 'regions', '市・道', '个市·道'],
    statPlaces: ['곳 장소', 'places', 'か所', '处地点'],
    statLangs: ['개 언어', 'languages', '言語', '种语言'],
    statTrust: ['신뢰도 3단계', 'trust levels', '信頼度3段階', '3级可信度'],
    hubHint: ['권역을 누르면 아래 시·도가 걸러집니다 · 시·도 카드를 누르면 바로 열립니다', 'Tap a group to filter the regions · tap a region card to open it', '圏域を押すと下の市・道が絞り込まれます・カードを押すとすぐ開きます', '点击区域可筛选下方市·道 · 点击市·道卡片立即打开'],
    feat1T: ['지역 분리 로딩', 'Region-split loading', '地域ごとの読み込み', '区域分离加载'],
    feat1D: ['시·도를 누르면 그 지역 데이터만 따로 받아와 지도 핀·시군구·목록·일정·검색이 즉시 전환됩니다. 첫 화면은 1MB 이하로 가볍습니다.', 'Pick a region and only that region\'s data loads, switching the pins, districts, list, itinerary and search at once. The first screen stays under 1MB.', '市・道を選ぶとその地域のデータだけを読み込み、ピン・市郡区・一覧・日程・検索が一斉に切り替わります。最初の画面は1MB以下。', '选择市·道后只加载该地区数据，地图标记、市区、列表、行程与搜索立即切换。首屏保持在1MB以内。'],
    feat2T: ['맞춤 일정 · 경비 계산', 'Custom itinerary · cost', 'おまかせ日程・費用計算', '定制行程 · 费用计算'],
    feat2D: ['기간과 테마를 고르면 하루 동선과 도착 시각을 짜 주고, 유류비·숙박·식비를 엔빵까지 계산합니다.', 'Choose days and theme to get a day-by-day route with arrival times, plus fuel, stay and meal costs split per person.', '日数とテーマを選ぶと1日のルートと到着時刻を組み、ガソリン代・宿泊・食事代を割り勘まで計算します。', '选择天数与主题，生成每日路线与到达时间，并计算油费、住宿、餐费及AA分摊。'],
    feat3T: ['OSRM 실제 도로 동선', 'OSRM real-road routes', 'OSRM実道路ルート', 'OSRM真实道路路线'],
    feat3D: ['핀을 눌러 동선을 담으면 실제 도로 거리·시간과 경로선을 지도 위에 그립니다. 응답이 없으면 직선 추정으로 자동 전환합니다.', 'Add pins to a route and real road distance, time and a route line are drawn on the map. Falls back to a straight-line estimate if offline.', 'ピンを押してルートに追加すると、実道路の距離・時間と経路線を地図に描きます。応答がなければ直線推定に切替。', '点击标记加入路线后，在地图上绘制真实道路距离、时间与路线线条；无响应时自动转为直线估算。'],
    backHub: ['17개 시·도 선택', 'All 17 regions', '17市・道を選ぶ', '选择17个市·道'],
    trustGreen: ['공식·확인', 'Verified', '公式・確認済み', '官方·已确认'],
    trustYellow: ['공개자료', 'Public data', '公開資料', '公开资料'],
    trustWhite: ['참고', 'Reference', '参考', '参考'],
    trustGreenD: ['공식 기관·지자체 안내나 현장 확인 기록이 있는 정보', 'From official institutions, local governments or on-site checks', '公式機関・自治体の案内や現地確認の記録がある情報', '来自官方机构、地方自治体或现场确认记录的信息'],
    trustYellowD: ['지도·공개 자료를 바탕으로 정리한 정보 — 방문 전 한 번 더 확인하세요', 'Compiled from maps and public data — please double-check before visiting', '地図・公開資料をもとに整理した情報 — 訪問前にもう一度ご確認ください', '依据地图与公开资料整理的信息 — 访问前请再次确认'],
    trustWhiteD: ['운영시간·요금 확인이 부족한 참고 정보 — 전화·공식 채널 확인을 권장합니다', 'Reference info with limited hours/fee confirmation — check by phone or official channel', '営業時間・料金の確認が不足した参考情報 — 電話・公式窓口での確認をおすすめします', '营业时间与费用确认不足的参考信息 — 建议电话或官方渠道确认'],
    trustTitle: ['정보 신뢰도 3단계', 'Three trust levels', '情報信頼度の3段階', '信息可信度3级'],
    loading: ['불러오는 중…', 'Loading…', '読み込み中…', '加载中…'],
    loadError: ['지역 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 'Could not load the region data. Please try again.', '地域データを読み込めませんでした。もう一度お試しください。', '未能加载地区数据，请稍后重试。'],
    retry: ['다시 시도', 'Retry', '再試行', '重试'],
    resultUnit: ['곳', 'places', 'か所', '处'],
    listTitle: ['장소 목록', 'Places', 'スポット一覧', '地点列表'],
    mapCaption: ['핀을 누르면 장소가 열려요 · 끌어서 이동 · ＋/－ 확대', 'Tap a pin to open a place · drag to pan · +/− to zoom', 'ピンを押すと場所が開きます・ドラッグで移動・＋/－で拡大', '点击标记打开地点 · 拖动平移 · ＋/－缩放'],
    mapAria: ['지역 지도', 'Region map', '地域地図', '地区地图'],
    routeTitle: ['내 동선', 'My route', 'マイコース', '我的路线'],
    routeEmpty: ['지도의 핀이나 카드의 ＋ 동선을 누르면 순서대로 담깁니다.', 'Tap a map pin or ＋ route on a card to add places in order.', '地図のピンやカードの「＋コース」を押すと順番に追加されます。', '点击地图标记或卡片上的＋路线即可按顺序加入。'],
    routeOptimize: ['⚡ 최단 순서', '⚡ Optimize order', '⚡ 最短順', '⚡ 最短顺序'],
    routeClear: ['비우기', 'Clear', 'クリア', '清空'],
    routeNeed2: ['2곳 이상 담으면 실제 도로 경로를 계산합니다.', 'Add 2 or more places to calculate the road route.', '2か所以上で実道路ルートを計算します。', '加入2处以上即计算真实道路路线。'],
    routeSummary: ['총 {0}km · 약 {1} · {2}곳', '{0} km total · about {1} · {2} places', '合計{0}km・約{1}・{2}か所', '共{0}公里 · 约{1} · {2}处'],
    routeSourceOSRM: ['출처: OSRM 실제 도로망 (실시간 교통 미반영)', 'Source: OSRM road network (real-time traffic not included)', '出典：OSRM実道路網（リアルタイム交通未反映）', '来源：OSRM真实道路网（不含实时路况）'],
    routeSourceEst: ['출처: 직선거리×1.3 추정 (도로 경로 응답 없음)', 'Source: straight-line ×1.3 estimate (no road response)', '出典：直線距離×1.3推定（道路応答なし）', '来源：直线距离×1.3估算（无道路响应）'],
    routeLeg: ['{0} → {1} · {2}km · {3}', '{0} → {1} · {2} km · {3}', '{0} → {1}・{2}km・{3}', '{0} → {1} · {2}公里 · {3}'],
    routeMax: ['동선은 최대 {0}곳까지 담을 수 있어요.', 'A route can hold up to {0} places.', 'コースは最大{0}か所までです。', '路线最多可加入{0}处。'],
    routeAdded: ['동선에 담았어요', 'Added to route', 'コースに追加しました', '已加入路线'],
    routeRemoved: ['동선에서 뺐어요', 'Removed from route', 'コースから外しました', '已从路线移除'],
    routeOptDone: ['최단 순서로 정리했어요', 'Reordered for the shortest path', '最短順に並べ替えました', '已按最短顺序整理'],
    routeCalculating: ['도로 경로 계산 중…', 'Calculating road route…', '道路ルート計算中…', '正在计算道路路线…'],
    itinTitle: ['맞춤 일정', 'Custom itinerary', 'おまかせ日程', '定制行程'],
    itinGo: ['일정 짜기', 'Build itinerary', '日程を作る', '生成行程'],
    day_0: ['☀️ 당일', '☀️ Day trip', '☀️ 日帰り', '☀️ 当日'],
    day_1: ['🌙 1박 2일', '🌙 1 night 2 days', '🌙 1泊2日', '🌙 1晚2天'],
    day_2: ['🗓 2박 3일', '🗓 2 nights 3 days', '🗓 2泊3日', '🗓 2晚3天'],
    th_all: ['전체', 'All', 'すべて', '全部'],
    th_nature: ['🌊 자연·바다', '🌊 Nature · Sea', '🌊 自然・海', '🌊 自然·大海'],
    th_history: ['🏛 역사·문화', '🏛 History · Culture', '🏛 歴史・文化', '🏛 历史·文化'],
    th_market: ['🍽 시장·먹거리', '🍽 Markets · Food', '🍽 市場・グルメ', '🍽 市场·美食'],
    th_family: ['👨‍👩‍👧 가족·아이', '👨‍👩‍👧 Family · Kids', '👨‍👩‍👧 家族・子ども', '👨‍👩‍👧 家庭·孩子'],
    who_any: ['누구나', 'Anyone', '誰でも', '任何人'],
    who_family: ['가족', 'Family', '家族', '家庭'],
    who_couple: ['커플', 'Couple', 'カップル', '情侣'],
    who_solo: ['혼자', 'Solo', 'ひとり', '独自'],
    who_friends: ['친구', 'Friends', '友だち', '朋友'],
    itinDay: ['{0}일차', 'Day {0}', '{0}日目', '第{0}天'],
    itinDayTrip: ['당일', 'Day trip', '日帰り', '当日'],
    itinSummary: ['{0} · {1}곳 · 총 이동 {2}km · 약 {3}', '{0} · {1} places · {2} km total · about {3}', '{0}・{1}か所・移動計{2}km・約{3}', '{0} · {1}处 · 总移动{2}公里 · 约{3}'],
    itinNoData: ['조건에 맞는 장소가 부족해요. 테마를 전체로 바꿔 보세요.', 'Not enough places for these conditions. Try setting the theme to All.', '条件に合う場所が足りません。テーマを「すべて」にしてみてください。', '符合条件的地点不足，请将主题改为全部。'],
    itinAddRoute: ['이 일정을 동선에 담기', 'Add this itinerary to my route', 'この日程をコースに追加', '将此行程加入路线'],
    itinLunch: ['점심', 'Lunch', '昼食', '午餐'],
    itinDepart: ['출발', 'Start', '出発', '出发'],
    itinMove: ['이동 {0}km · {1}', 'Travel {0} km · {1}', '移動{0}km・{1}', '移动{0}公里 · {1}'],
    itinStayMin: ['체류 {0}분', 'Stay {0} min', '滞在{0}分', '停留{0}分钟'],
    itinTime: ['도착 {0}', 'Arrive {0}', '到着{0}', '到达{0}'],
    calcTitle: ['여행 경비 계산기 · 엔빵', 'Trip cost calculator · split', '旅行費用計算・割り勘', '旅行费用计算 · AA分摊'],
    calcPeople: ['인원', 'People', '人数', '人数'],
    calcNights: ['기간(박)', 'Nights', '泊数', '晚数'],
    calcKm: ['왕복 거리(km)', 'Round-trip km', '往復距離(km)', '往返距离(km)'],
    calcEff: ['연비(km/L)', 'Fuel economy (km/L)', '燃費(km/L)', '油耗(km/L)'],
    calcFuel: ['유가(원/L)', 'Fuel price (₩/L)', '燃料価格(ウォン/L)', '油价(韩元/L)'],
    calcStay: ['숙박(1박 원)', 'Lodging (₩/night)', '宿泊(1泊ウォン)', '住宿(1晚韩元)'],
    calcMeal: ['식비(1인 1끼 원)', 'Meal (₩/person/meal)', '食事(1人1食ウォン)', '餐费(每人每餐韩元)'],
    calcMealsPerDay: ['끼니/일', 'Meals/day', '食事回数/日', '每日餐数'],
    calcExtra: ['입장료·기타(1인 원)', 'Fees & extras (₩/person)', '入場料・その他(1人ウォン)', '门票及其他(每人韩元)'],
    calcNote: ['추정치입니다 · 유류비는 왕복 거리 ÷ 연비 × 유가, 식비는 1인 × 끼니 × (박+1)일 기준입니다.', 'Estimates only · fuel = round-trip km ÷ economy × price; food = per person × meals × (nights + 1) days.', '推定値です・ガソリン代は往復距離÷燃費×価格、食事代は1人×回数×(泊+1)日で計算。', '仅为估算 · 油费=往返距离÷油耗×油价；餐费=每人×餐数×（晚数+1）天。'],
    calcTransport: ['교통비', 'Transport', '交通費', '交通费'],
    calcStayL: ['숙박', 'Lodging', '宿泊', '住宿'],
    calcFood: ['식비', 'Food', '食事', '餐饮'],
    calcExtraL: ['입장료·기타', 'Fees & extras', '入場料・その他', '门票及其他'],
    calcTotal: ['총 경비', 'Total', '合計', '总费用'],
    calcPer: ['1인당 {0}원 · {1}명 엔빵', '{0} per person · split between {1}', '1人あたり{0}ウォン・{1}人で割り勘', '每人{0}韩元 · {1}人分摊'],
    partnerBtn: ['입점·제휴 신청', 'List your business', '掲載・提携申込', '入驻·合作申请'],
    partnerTitle: ['입점·제휴 신청', 'Business listing & partnership', '掲載・提携のお申し込み', '入驻·合作申请'],
    partnerDesc: ['업체 입점·광고·제휴를 원하시면 아래 내용을 보내 주세요. 접수 내용은 구글 시트(업체입점접수)로 전달됩니다.', 'Want to list your business, advertise or partner? Send us the details below — your request is forwarded to our Google Sheet.', '掲載・広告・提携をご希望の方は以下からご送信ください。内容はGoogleシート（掲載受付）に送られます。', '希望入驻、广告或合作，请填写以下内容，将转至谷歌表格（入驻受理）。'],
    pSido: ['시·도', 'Region', '市・道', '市·道'],
    pName: ['업체명', 'Business name', '店舗名', '商家名称'],
    pKind: ['업종', 'Category', '業種', '行业'],
    pPerson: ['담당자', 'Contact person', '担当者', '负责人'],
    pPhone: ['연락처', 'Phone', '連絡先', '联系电话'],
    pEmail: ['이메일', 'Email', 'メール', '电子邮箱'],
    pProduct: ['희망 상품', 'Interested in', '希望プラン', '意向产品'],
    pMsg: ['문의 내용', 'Message', 'お問い合わせ内容', '咨询内容'],
    pSubmit: ['신청 보내기', 'Send request', '送信する', '提交申请'],
    pNeedName: ['업체명을 입력해 주세요.', 'Please enter the business name.', '店舗名を入力してください。', '请填写商家名称。'],
    pDoneTitle: ['접수되었습니다', 'Request received', '受け付けました', '已受理'],
    pDoneBody: ['접수번호 {0} · 담당자가 확인 후 연락드립니다. 접수 내역은 이 기기에도 저장했습니다.', 'Reference {0} · We will contact you after review. A copy is saved on this device.', '受付番号{0}・担当者が確認後ご連絡します。控えはこの端末にも保存しました。', '受理编号{0} · 负责人确认后将与您联系。记录已保存在本设备。'],
    pOffline: ['접수번호 {0}로 이 기기에 저장했습니다. (지금은 네트워크로 바로 전송되지 않았습니다)', 'Saved on this device with reference {0}. (Could not send over the network right now.)', '受付番号{0}としてこの端末に保存しました。（現在ネットワーク送信はできませんでした）', '已以受理编号{0}保存至本设备。（当前未能通过网络发送）'],
    pStatusSend: ['전송 중…', 'Sending…', '送信中…', '发送中…'],
    snsYt: ['유튜브', 'YouTube', 'YouTube', 'YouTube'],
    snsIg: ['인스타그램', 'Instagram', 'Instagram', 'Instagram'],
    footNote: ['관광 정보는 변경될 수 있으니 방문 전 운영시간·요금·휴무를 꼭 한 번 더 확인하세요. 지도 좌표·요약은 공개·공식 자료를 정리한 것이며, 도로 경로는 OSRM(실시간 교통 미반영) 기준입니다.', 'Details may change — please double-check hours, fees and closures before visiting. Coordinates and summaries come from public/official sources; road routes are from OSRM (no live traffic).', '観光情報は変更されることがあります。訪問前に営業時間・料金・休館日をもう一度ご確認ください。道路ルートはOSRM（リアルタイム交通未反映）基準です。', '旅游信息可能变动，访问前请再次确认营业时间、费用与休息日。道路路线基于OSRM（不含实时路况）。'],
    adminTitle: ['관리자 잠금', 'Admin lock', '管理者ロック', '管理员锁定'],
    adminLockDesc: ['관리자 메뉴는 비밀번호로 잠겨 있습니다. 비밀번호는 저장되지 않고 SHA-256 해시로만 비교합니다.', 'The admin menu is locked. The password is never stored and is checked only as a SHA-256 hash.', '管理者メニューはパスワードで保護されています。パスワードは保存せずSHA-256ハッシュのみで照合します。', '管理菜单已锁定。密码不会保存，仅以SHA-256哈希比对。'],
    unlock: ['열기', 'Unlock', '開く', '解锁'],
    adminWrong: ['비밀번호가 맞지 않습니다.', 'Wrong password.', 'パスワードが違います。', '密码不正确。'],
    adminWebhook: ['구글 시트 입점 웹훅 URL', 'Google Sheet webhook URL', 'Googleシート連携ウェブフックURL', '谷歌表格入驻Webhook地址'],
    save: ['저장', 'Save', '保存', '保存'],
    test: ['연결 테스트', 'Test', '接続テスト', '测试连接'],
    reset: ['기본값', 'Default', '既定値', '默认值'],
    adminInbox: ['입점 신청 접수함', 'Request inbox', '掲載申込受信箱', '入驻申请收件箱'],
    logout: ['잠그기', 'Lock', 'ロック', '锁定'],
    clearInbox: ['접수함 비우기', 'Clear inbox', '受信箱を空にする', '清空收件箱'],
    adminSaved: ['저장했어요', 'Saved', '保存しました', '已保存'],
    adminTestSent: ['연결 테스트 신호를 보냈어요 (응답은 시트에서 확인)', 'Test signal sent (check the sheet for response)', '接続テスト信号を送りました（応答はシートで確認）', '已发送测试信号（请在表格中确认响应）'],
    adminDefault: ['기본값으로 되돌렸어요', 'Reset to default', '既定値に戻しました', '已恢复默认值'],
    adminNeedUrl: ['웹훅 URL을 입력해 주세요', 'Please enter a webhook URL', 'ウェブフックURLを入力してください', '请填写Webhook地址'],
    adminEmptyInbox: ['아직 접수된 신청이 없습니다', 'No requests yet', 'まだ申込はありません', '暂无申请记录'],
    adminStatsSido: ['시·도', 'Regions', '市・道', '市·道'],
    adminStatsPlaces: ['장소', 'Places', 'スポット', '地点'],
    adminStatsDistricts: ['시군구', 'Districts', '市郡区', '市区'],
    adminStatsSubs: ['접수', 'Requests', '受付', '受理'],
    dClose: ['닫기', 'Close', '閉じる', '关闭'],
    dAddr: ['주소', 'Address', '住所', '地址'],
    dHours: ['영업시간·운영', 'Hours', '営業時間・運営', '营业时间·运营'],
    dFee: ['요금·입장료', 'Fee', '料金・入場料', '费用·门票'],
    dParking: ['주차', 'Parking', '駐車場', '停车'],
    dPrice: ['가격대', 'Price range', '価格帯', '价格区间'],
    dPhone: ['전화', 'Phone', '電話', '电话'],
    dSource: ['출처', 'Source', '出典', '来源'],
    dVerified: ['검증 시점', 'Verified', '確認時期', '核验时间'],
    dKind: ['분류', 'Kind', '分類', '分类'],
    dPeriod: ['기간', 'Period', '期間', '期间'],
    dStay: ['권장 체류', 'Suggested stay', '推奨滞在', '建议停留'],
    dRating: ['평점', 'Rating', '評価', '评分'],
    dReviews: ['리뷰', 'Reviews', '口コミ', '点评'],
    dNone: ['정보 없음', 'Not available', '情報なし', '暂无信息'],
    dNaver: ['네이버 지도', 'Naver Map', 'Naver地図', 'Naver地图'],
    dKakao: ['카카오 길찾기', 'Kakao Directions', 'Kakaoルート検索', 'Kakao路线'],
    dGoogle: ['구글 지도', 'Google Maps', 'Googleマップ', '谷歌地图'],
    dCopy: ['링크 복사', 'Copy link', 'リンクをコピー', '复制链接'],
    dCopied: ['링크를 복사했어요', 'Link copied', 'リンクをコピーしました', '已复制链接'],
    dAddRoute: ['＋ 동선', '＋ Route', '＋コース', '＋路线'],
    dInRoute: ['✓ 동선 담김', '✓ In route', '✓ 追加済み', '✓ 已加入'],
    dSnsYt: ['YouTube에서 보기', 'Watch on YouTube', 'YouTubeで見る', '在YouTube观看'],
    dSnsIg: ['Instagram에서 보기', 'View on Instagram', 'Instagramで見る', '在Instagram查看'],
    dMin: ['분', 'min', '分', '分钟'],
    copyLink: ['링크를 복사했어요', 'Link copied', 'リンクをコピーしました', '已复制链接'],
    close: ['닫기', 'Close', '閉じる', '关闭'],
    goHub: ['허브로', 'Hub', 'ハブへ', '返回首页'],
    all: ['전체', 'All', 'すべて', '全部'],
    searchPh: ['장소·주소·키워드 검색 (예: 해변, 시장, 궁)', 'Search places, addresses or keywords', '場所・住所・キーワード検索（例：海辺、市場、宮）', '搜索地点、地址或关键词（例：海滩、市场、宫）']
  };
  function t(key) {
    var row = T[key];
    var a = Array.prototype.slice.call(arguments, 1);
    var s = row ? row[LIDX[STATE.lang] || 0] : key;
    return String(s).replace(/\{(\d+)\}/g, function (_, i) { return a[+i] != null ? a[+i] : ''; });
  }

  /* 카테고리 메타 */
  var CATS = {
    spot: { ko: '명소', en: 'Attractions', ja: '観光名所', zh: '景点', color: '#008D82', emoji: '🏞️' },
    eat: { ko: '맛집·카페', en: 'Food & Café', ja: 'グルメ・カフェ', zh: '美食·咖啡', color: '#D18A1F', emoji: '🍽️' },
    stay: { ko: '숙소', en: 'Stays', ja: '宿泊', zh: '住宿', color: '#6A4C93', emoji: '🛏️' },
    market: { ko: '전통시장', en: 'Markets', ja: '伝統市場', zh: '传统市场', color: '#D9532B', emoji: '🧺' },
    park: { ko: '공영주차', en: 'Parking', ja: '駐車場', zh: '停车场', color: '#4C7A4F', emoji: '🅿️' },
    act: { ko: '액티비티', en: 'Activities', ja: 'アクティビティ', zh: '体验活动', color: '#B4473F', emoji: '🎿' },
    festival: { ko: '축제', en: 'Festivals', ja: '祭り', zh: '节庆', color: '#D6457A', emoji: '🎉' },
    fuel: { ko: '주유·휴게', en: 'Fuel & Rest', ja: '給油・休憩', zh: '加油·休息', color: '#6C776E', emoji: '⛽' },
    mart: { ko: '마트', en: 'Marts', ja: 'マート', zh: '超市', color: '#2F5D8A', emoji: '🛒' },
    rental: { ko: '렌터카', en: 'Car rental', ja: 'レンタカー', zh: '租车', color: '#2C6B8A', emoji: '🚗' }
  };
  var CAT_ORDER = ['spot', 'eat', 'stay', 'market', 'park', 'act', 'festival', 'fuel', 'mart', 'rental'];
  var TRUST = { green: { color: '#1E9E6A', emoji: '🟢' }, yellow: { color: '#D99A1E', emoji: '🟡' }, white: { color: '#8B968D', emoji: '⚪' } };
  var THEMES = ['all', 'nature', 'history', 'market', 'family'];
  var WHOS = ['any', 'family', 'couple', 'solo', 'friends'];
  var DEFAULT_WEBHOOK = 'https://script.google.com/macros/s/AKfycbydCWcakqLG9-Jxw3obat_ICfCXFfxeeq5MPfUAagh8DF0oOAQXGXHxSaDh8Dpmtfw1Dw/exec';
  var SITE_URL = 'https://sasu52ssong.github.io/jeonguk-dochak/';
  var BRAND = { ko: '전국도착', en: 'Jeonguk Dochak', ja: '全国到着', zh: '全国到达' };
  var TITLE = {
    ko: '전국도착 — 대한민국 17개 시·도 여행 지도·맞춤 일정',
    en: 'Jeonguk Dochak — All 17 regions of Korea trip map & itinerary',
    ja: '全国到着 — 大韓民国17市・道の旅行マップ・日程',
    zh: '全国到达 — 韩国17个市·道旅行地图·定制行程'
  };

  /* ═══════════ 2. 상태 ═══════════ */
  var STATE = {
    lang: LS.get('jd.lang.v1', 'ko'),
    index: null, sidos: [], groups: [],
    group: 'all',
    regionId: null, region: null,
    loading: false,
    filters: { district: 'all', cat: 'all', q: '', sort: 'rec' },
    limit: 24, selectedId: null,
    route: [], routeData: null, routeSeq: 0, routeTimer: null,
    itin: { days: 1, theme: 'all', who: 'any' }, itinIds: [], itinData: null,
    map: { W: 0, H: 0, proj: null, s: 1, x: 0, y: 0, pins: 0 },
    detailId: null, adminOpen: false
  };
  if (LANGS.indexOf(STATE.lang) < 0) STATE.lang = 'ko';
  window.__JD_STATE = {
    ready: false, lang: STATE.lang, regionId: null, count: 0, filtered: 0,
    routeLen: 0, itinLen: 0, mapPins: 0, initialBytes: 0, errors: []
  };
  window.__JD_T = T;

  /* ═══════════ 3. 번역 헬퍼 ═══════════ */
  function nameOf(p) {
    if (STATE.lang === 'ko') return p.name;
    return (p.nameTr && p.nameTr[STATE.lang]) || p.name;
  }
  function summaryOf(p) {
    var l = STATE.lang;
    if (l === 'ko' && p.summary) return p.summary;
    if (p.summaryTr && p.summaryTr[l]) return p.summaryTr[l];
    // 번역 요약이 없으면 데이터 필드로 문장을 만든다(제주 등)
    var cat = CATS[p.cat] ? CATS[p.cat][l] : p.cat;
    var bits = [];
    if (typeof p.rating === 'number') bits.push('★' + p.rating + ' (' + fmtNum(p.reviews) + ' ' + t('dReviews') + ')');
    if (p.hours) bits.push(p.hours);
    if (p.kind) bits.push(p.kind);
    return bits.length ? (cat + ' · ' + bits.join(' · ')) : (p.summary || cat);
  }
  function districtLabel(d) {
    var l = STATE.lang;
    if (l === 'ko') return d.ko;
    return d.en || d.ko;
  }
  function catLabel(c) { var m = CATS[c]; return m ? m[STATE.lang] || m.ko : c; }
  function sidoName(s) {
    var l = STATE.lang;
    if (l === 'ko') return s.short;
    return s[l] || s.en || s.short;
  }
  function sidoFullName(s, r) {
    if (r && r.name) return r.name[STATE.lang] || r.name.ko;
    return STATE.lang === 'en' ? s.en : s.ko;
  }
  function brandOf(s) {
    if (STATE.lang === 'en') return s.brandEn;
    if (STATE.lang === 'ja') return s.brandJa;
    if (STATE.lang === 'zh') return s.brandZh;
    return s.brand;
  }
  function trustLabel(tr) { return t(tr === 'green' ? 'trustGreen' : tr === 'yellow' ? 'trustYellow' : 'trustWhite'); }
  function catOf(p) { return CATS[p.cat] || CATS.spot; }

  /* ═══════════ 4. 토스트 ═══════════ */
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2400);
  }

  /* ═══════════ 5. 테마 ═══════════ */
  function effectiveTheme() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t === 'light' || t === 'dark') return t;
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e) { return 'light'; }
  }
  function paintThemeBtn() {
    var btn = $('#themeBtn'); if (!btn) return;
    var dark = effectiveTheme() === 'dark';
    btn.textContent = dark ? '☀️' : '🌙';
    btn.setAttribute('aria-label', dark ? '라이트 모드로' : '다크 모드로');
    btn.title = dark ? '라이트 모드' : '다크 모드';
  }
  function toggleTheme() {
    var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    LS.set('jd.theme.v1', next);
    paintThemeBtn();
  }

  /* ═══════════ 6. 허브 ═══════════ */
  function loadIndex() {
    if (window.__JD_INDEX) return Promise.resolve(window.__JD_INDEX);
    return fetch('data/regions/index.json', { cache: 'force-cache' })
      .then(function (r) { if (!r.ok) throw new Error('index ' + r.status); return r.json(); });
  }
  function totalPlaces() { return STATE.sidos.reduce(function (a, s) { return a + (s.count || 0); }, 0); }
  function renderGroupTabs() {
    var wrap = $('#groupTabs'); if (!wrap) return;
    var html = '<button class="gtab" role="tab" data-group="all" aria-selected="' + (STATE.group === 'all') + '">' + esc(t('all')) + ' <span class="n">' + STATE.sidos.length + '</span></button>';
    STATE.groups.forEach(function (g) {
      var gname = g[STATE.lang] || g.ko;
      var n = STATE.sidos.filter(function (s) { return s.group === g.id; }).length;
      html += '<button class="gtab" role="tab" data-group="' + g.id + '" aria-selected="' + (STATE.group === g.id) + '">' + esc(gname) + ' <span class="n">' + n + '</span></button>';
    });
    wrap.innerHTML = html;
  }
  function renderSidoGrid() {
    var wrap = $('#sidoGrid'); if (!wrap) return;
    var list = STATE.sidos.filter(function (s) { return STATE.group === 'all' || s.group === STATE.group; });
    wrap.innerHTML = list.map(function (s) {
      var nm = sidoName(s);
      var full = (s.en && STATE.lang === 'en') ? s.en : s.ko;
      var unit = STATE.lang === 'ko' ? '곳' : (STATE.lang === 'en' ? ' places' : (STATE.lang === 'ja' ? 'か所' : '处'));
      return '<button class="scard" type="button" data-sido="' + s.id + '" style="--ac:' + s.color + '" aria-label="' + esc(nm + ' ' + s.brand) + '">' +
        '<span class="scard-top"><span class="scard-emoji" aria-hidden="true">' + s.emoji + '</span><span class="scard-count">' + fmtNum(s.count) + unit + '</span></span>' +
        '<span class="scard-name">' + esc(nm) + '</span>' +
        '<span class="scard-sub">' + esc(brandOf(s)) + '</span>' +
        '<span class="scard-go">' + esc((STATE.lang === 'en' ? 'Open →' : STATE.lang === 'ja' ? '開く →' : STATE.lang === 'zh' ? '打开 →' : '바로 열기 →')) + '</span>' +
        '</button>';
    }).join('');
  }
  function renderHub() {
    renderGroupTabs();
    renderSidoGrid();
    var tot = totalPlaces();
    var stat = $('#statPlaces'); if (stat) stat.textContent = fmtNum(tot);
    var sub = $('#heroSub'); if (sub) sub.textContent = T.heroSub[LIDX[STATE.lang]].replace('{0}', fmtNum(tot));
  }

  /* ═══════════ 7. 시·도 열기 & 라우팅 ═══════════ */
  function setUrl(params) {
    try {
      var u = new URL(location.href);
      if (params.sido) { u.searchParams.set('sido', params.sido); } else { u.searchParams.delete('sido'); }
      if (params.place) { u.searchParams.set('place', params.place); } else { u.searchParams.delete('place'); }
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    } catch (e) {}
  }
  function regionFetch(id) {
    if (window.__JD_REGIONS && window.__JD_REGIONS[id]) return Promise.resolve(window.__JD_REGIONS[id]);
    return fetch('data/regions/' + id + '.json', { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('region ' + r.status);
      return r.json();
    });
  }
  function openSido(id, placeId) {
    var meta = STATE.sidos.filter(function (s) { return s.id === id; })[0];
    if (!meta) return;
    if (STATE.loading) return;
    STATE.loading = true;
    STATE.regionId = id;
    setUrl({ sido: id, place: placeId || null });
    $('#hub').hidden = true;
    $('#region').hidden = false;
    $('#regionError').hidden = true;
    $('#regionBody').hidden = true;
    $('#regionLoading').hidden = false;
    // 헤더 먼저 채워 깜빡임 최소화
    $('#regionKicker').textContent = (STATE.lang === 'en' ? meta.en : meta.ko);
    $('#regionTitle').textContent = brandOf(meta);
    $('#regionTag').textContent = (meta.tag || [''])[LIDX[STATE.lang]] || meta.tag[0] || '';
    $('#regionEmoji').textContent = meta.emoji || '📍';
    $('#regionEmoji').style.setProperty('--ac', meta.color || '#00C4B4');
    $('#regionHead').style.setProperty('--ac', meta.color || '#00C4B4');
    window.scrollTo({ top: 0, behavior: 'auto' });
    regionFetch(id).then(function (region) {
      if (STATE.regionId !== id) { STATE.loading = false; return; }
      STATE.loading = false;
      STATE.region = region;
      STATE._pmap = null;
      STATE.filters = { district: 'all', cat: 'all', q: '', sort: 'rec' };
      STATE.limit = 24; STATE.selectedId = null; STATE.itinIds = []; STATE.itinData = null;
      var valid = {}; region.places.forEach(function (p) { valid[p.id] = 1; });
      STATE.route = (LS.get('jd.route.v1.' + id, []) || []).filter(function (x) { return valid[x]; });
      STATE.routeData = null;
      var qs = new URLSearchParams(location.search).get('q');
      if (!qs) { var qi = $('#searchInput'); if (qi) qi.value = ''; }
      $('#regionLoading').hidden = true;
      $('#regionBody').hidden = false;
      renderRegion();
      document.title = brandOf(meta) + ' · ' + (region.name[STATE.lang] || region.name.ko) + ' — ' + BRAND[STATE.lang];
      updateState({ regionId: id, count: region.count });
      if (placeId) {
        setTimeout(function () { openDetail(placeId); }, 120);
      }
    }).catch(function (err) {
      STATE.loading = false;
      $('#regionLoading').hidden = true;
      $('#regionError').hidden = false;
      updateState({ regionId: id, count: 0, filtered: 0 });
      var em = $('#regionErrorMsg');
      if (em) em.textContent = t('loadError') + (err && err.message ? ' (' + err.message + ')' : '');
    });
  }
  function backToHub() {
    STATE.regionId = null; STATE.region = null;
    setUrl({});
    $('#region').hidden = true; $('#regionBody').hidden = true;
    $('#hub').hidden = false;
    document.title = TITLE[STATE.lang];
    window.scrollTo({ top: 0, behavior: 'auto' });
    updateState({ regionId: null, count: 0, filtered: 0, routeLen: 0, itinLen: 0, mapPins: 0 });
  }

  /* ═══════════ 8. 지역 렌더 ═══════════ */
  function renderRegion() {
    var r = STATE.region, meta = STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {};
    var l = STATE.lang;
    $('#regionEmoji').textContent = meta.emoji || '📍';
    $('#regionKicker').textContent = r.name[l] || r.name.ko;
    $('#regionTitle').textContent = r.brand[l] || r.brand.ko;
    $('#regionTag').textContent = r.tag[l] || r.tag.ko;
    var unit = l === 'ko' ? '곳' : (l === 'en' ? ' places' : (l === 'ja' ? 'か所' : '处'));
    $('#regionCount').textContent = fmtNum(r.count) + unit;
    var dunit;
    if (r.sido === 'jeju') dunit = l === 'ko' ? '개 권역' : (l === 'en' ? ' areas' : (l === 'ja' ? '権域' : '个区域'));
    else dunit = l === 'en' ? ' districts' : (l === 'ja' ? '市・郡' : (l === 'zh' ? '个市·郡' : '개 시·군'));
    $('#regionDistricts').textContent = r.districts.length + dunit;
    $('#regionHead').style.setProperty('--ac', meta.color || '#00C4B4');
    // 시·도 바로가기 칩
    var quick = $('#sidoQuick');
    quick.innerHTML = STATE.sidos.map(function (s) {
      return '<button class="qbtn" type="button" data-sido="' + s.id + '" aria-current="' + (s.id === STATE.regionId) + '">' + esc((s.emoji ? s.emoji + ' ' : '') + sidoName(s)) + '</button>';
    }).join('');
    var curQ = quick.querySelector('[aria-current="true"]');
    if (curQ && curQ.scrollIntoView) { try { curQ.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) {} }
    // 검색 placeholder · aria
    var si = $('#searchInput');
    si.placeholder = T.searchPh[LIDX[l]];
    si.setAttribute('aria-label', T.searchPh[LIDX[l]]);
    $('#mapSvg').setAttribute('aria-label', T.mapAria[LIDX[l]]);
    renderSortOptions();
    renderChips();
    renderItinOptions();
    paintDefaultCalc();
    renderRoute();
    applyFilters();
  }
  function renderSortOptions() {
    var sel = $('#sortSel'); if (!sel) return;
    var opts = [
      ['rec', STATE.lang === 'ko' ? '추천순' : STATE.lang === 'en' ? 'Recommended' : STATE.lang === 'ja' ? 'おすすめ順' : '推荐排序'],
      ['rating', STATE.lang === 'ko' ? '평점순' : STATE.lang === 'en' ? 'Top rated' : STATE.lang === 'ja' ? '評価順' : '评分排序'],
      ['reviews', STATE.lang === 'ko' ? '리뷰순' : STATE.lang === 'en' ? 'Most reviewed' : STATE.lang === 'ja' ? '口コミ順' : '点评最多'],
      ['name', STATE.lang === 'ko' ? '이름순' : STATE.lang === 'en' ? 'Name' : STATE.lang === 'ja' ? '名前順' : '名称排序']
    ];
    sel.innerHTML = opts.map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + '</option>'; }).join('');
    sel.value = STATE.filters.sort;
  }
  function renderChips() {
    var r = STATE.region; if (!r) return;
    var dc = $('#districtChips'), cc = $('#catChips');
    var allLabel = STATE.lang === 'ko' ? '전체' : STATE.lang === 'en' ? 'All' : STATE.lang === 'ja' ? 'すべて' : '全部';
    var html = '<button class="chip" type="button" data-district="all" aria-pressed="' + (STATE.filters.district === 'all') + '">' + allLabel + ' <span class="n">' + r.count + '</span></button>';
    r.districts.forEach(function (d) {
      html += '<button class="chip" type="button" data-district="' + d.id + '" aria-pressed="' + (STATE.filters.district === d.id) + '">' + esc(districtLabel(d)) + ' <span class="n">' + d.count + '</span></button>';
    });
    dc.innerHTML = html;
    // 카테고리: 이 지역에 있는 것만
    var present = CAT_ORDER.filter(function (c) { return r.places.some(function (p) { return p.cat === c; }); });
    var counts = {}; r.places.forEach(function (p) { counts[p.cat] = (counts[p.cat] || 0) + 1; });
    var h2 = '<button class="chip" type="button" data-cat="all" aria-pressed="' + (STATE.filters.cat === 'all') + '">' + allLabel + ' <span class="n">' + r.count + '</span></button>';
    present.forEach(function (c) {
      var m = CATS[c];
      h2 += '<button class="chip" type="button" data-cat="' + c + '" aria-pressed="' + (STATE.filters.cat === c) + '">' + m.emoji + ' ' + esc(m[STATE.lang] || m.ko) + ' <span class="n">' + counts[c] + '</span></button>';
    });
    cc.innerHTML = h2;
  }
  function updateState(patch) {
    if (patch.regionId !== undefined) window.__JD_STATE.regionId = patch.regionId;
    if (patch.count !== undefined) window.__JD_STATE.count = patch.count;
    if (patch.filtered !== undefined) window.__JD_STATE.filtered = patch.filtered;
    if (patch.routeLen !== undefined) window.__JD_STATE.routeLen = patch.routeLen;
    if (patch.itinLen !== undefined) window.__JD_STATE.itinLen = patch.itinLen;
    if (patch.mapPins !== undefined) window.__JD_STATE.mapPins = patch.mapPins;
    window.__JD_STATE.lang = STATE.lang;
  }

  /* ═══════════ 9. 필터·검색·정렬 ═══════════ */
  function normStr(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function matchQ(p, q) {
    if (!q) return true;
    var hay = [p.name, p.addr, p.summary, p.kind, p.district, (p.tags || []).join(' ')];
    if (p.nameTr) hay.push(p.nameTr.en, p.nameTr.ja, p.nameTr.zh);
    if (p.summaryTr) hay.push(p.summaryTr.en, p.summaryTr.ja, p.summaryTr.zh);
    return normStr(hay.join(' ')).indexOf(q) >= 0;
  }
  function score(p) {
    var tr = p.trust === 'green' ? 12 : p.trust === 'yellow' ? 5 : 0;
    return (p.rating || 3.5) * 10 + tr + Math.log10((p.reviews || 0) + 1) * 3;
  }
  function filteredList() {
    var r = STATE.region; if (!r) return [];
    var f = STATE.filters, q = normStr(f.q);
    var arr = r.places.filter(function (p) {
      if (f.district !== 'all' && p.district !== f.district) return false;
      if (f.cat !== 'all' && p.cat !== f.cat) return false;
      return matchQ(p, q);
    });
    if (f.sort === 'rating') arr = arr.slice().sort(function (a, b) { return (b.rating || 0) - (a.rating || 0) || (b.reviews || 0) - (a.reviews || 0); });
    else if (f.sort === 'reviews') arr = arr.slice().sort(function (a, b) { return (b.reviews || 0) - (a.reviews || 0); });
    else if (f.sort === 'name') arr = arr.slice().sort(function (a, b) { return nameOf(a).localeCompare(nameOf(b), STATE.lang === 'ko' ? 'ko' : 'en'); });
    else arr = arr.slice().sort(function (a, b) { return score(b) - score(a); });
    return arr;
  }
  function applyFilters(keepLimit) {
    if (!STATE.region) return;
    if (!keepLimit) STATE.limit = 24;
    var list = filteredList();
    window.__jdList = list;
    var total = STATE.region.places.length;
    $('#resultCount').textContent = fmtNum(list.length);
    var note = '';
    var dist = STATE.region.districts.filter(function (d) { return d.id === STATE.filters.district; })[0];
    var parts = [];
    if (dist) parts.push(districtLabel(dist));
    if (STATE.filters.cat !== 'all') parts.push(catLabel(STATE.filters.cat));
    if (STATE.filters.q) parts.push('“' + STATE.filters.q + '”');
    if (parts.length || list.length !== total) {
      note = (STATE.lang === 'ko' ? ' / 전체 ' + fmtNum(total) + '곳 중' : STATE.lang === 'en' ? ' / showing of ' + fmtNum(total) : STATE.lang === 'ja' ? ' / 全' + fmtNum(total) + 'か所中' : ' / 共' + fmtNum(total) + '处中') + ' ' + (parts.length ? parts.join(' · ') : '');
    }
    $('#resultNote').textContent = note;
    $('#mapTitle').textContent = (STATE.lang === 'ko' ? '지도 · ' + fmtNum(list.length) + '곳' : STATE.lang === 'en' ? 'Map · ' + fmtNum(list.length) + ' places' : STATE.lang === 'ja' ? '地図・' + fmtNum(list.length) + 'か所' : '地图 · ' + fmtNum(list.length) + '处');
    renderMap();
    renderCards(list);
    updateState({ filtered: list.length, count: total, mapPins: STATE.map.pins });
    updateChipsPressed();
  }
  function updateChipsPressed() {
    $$('#districtChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-district') === STATE.filters.district)); });
    $$('#catChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-cat') === STATE.filters.cat)); });
  }

  /* ═══════════ 10. 지도 ═══════════ */
  var HULL_COLORS = ['#008D82', '#E0A63B', '#2F5D8A', '#6A4C93', '#B4473F', '#4C7A4F', '#D9532B', '#2C6B8A', '#D6457A', '#8A6A2F'];
  function convexHull(pts) {
    if (pts.length < 3) return pts.slice();
    pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var cross = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
    var lower = [], i;
    for (i = 0; i < pts.length; i++) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) lower.pop(); lower.push(pts[i]); }
    var upper = [];
    for (i = pts.length - 1; i >= 0; i--) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0) upper.pop(); upper.push(pts[i]); }
    upper.pop(); lower.pop();
    return lower.concat(upper);
  }
  function setupProjection(r, W, H) {
    var b = r.bbox;
    var midLat = (b[0] + b[2]) / 2, k = Math.cos(midLat * Math.PI / 180);
    var pad = W < 480 ? 26 : 36;
    var dLng = Math.max(0.001, (b[3] - b[1]) * k), dLat = Math.max(0.001, b[2] - b[0]);
    var s = Math.min((W - pad * 2) / dLng, (H - pad * 2) / dLat);
    var offX = (W - dLng * s) / 2, offY = (H - dLat * s) / 2;
    return function (lat, lng) { return [offX + (lng - b[1]) * k * s, offY + (b[2] - lat) * s]; };
  }
  function renderMap() {
    var r = STATE.region; if (!r) return;
    var wrap = $('#mapWrap'), svg = $('#mapSvg'); if (!wrap || !svg) return;
    var W = wrap.clientWidth || 360, H = wrap.clientHeight || 360;
    STATE.map.W = W; STATE.map.H = H;
    var proj = STATE.map.proj = setupProjection(r, W, H);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    var list = window.__jdList || [];
    var listIds = {}; list.forEach(function (p) { listIds[p.id] = 1; });
    var b = r.bbox, midLat = (b[0] + b[2]) / 2, k = Math.cos(midLat * Math.PI / 180);

    // grid
    var grid = '';
    var step = (b[2] - b[0]) > 1.6 ? 0.5 : (b[2] - b[0]) > 0.6 ? 0.25 : 0.05;
    for (var la = Math.ceil(b[0] / step) * step; la < b[2]; la += step) {
      var y = proj(la, b[1])[1]; grid += '<line x1="0" x2="' + W + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>';
    }
    for (var ln = Math.ceil(b[1] / step) * step; ln < b[3]; ln += step) {
      var x = proj(b[0], ln)[0]; grid += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="0" y2="' + H + '"/>';
    }
    var hullHtml = '', labelHtml = '';
    r.districts.forEach(function (d, di) {
      var pts = r.places.filter(function (p) { return p.district === d.id; }).map(function (p) { return proj(p.lat, p.lng); });
      if (!pts.length) return;
      var col = HULL_COLORS[di % HULL_COLORS.length];
      var hull = convexHull(pts);
      if (hull.length >= 3) {
        hullHtml += '<polygon class="district-hull" points="' + hull.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') + '" style="fill:' + col + ';stroke:' + col + '"/>';
      }
      var cx = pts.reduce(function (a, q) { return a + q[0]; }, 0) / pts.length;
      var cy = pts.reduce(function (a, q) { return a + q[1]; }, 0) / pts.length;
      if (W >= 300 && (r.districts.length <= 20 || d.count > 8)) {
        labelHtml += '<text class="district-label" x="' + cx.toFixed(1) + '" y="' + (cy - 12).toFixed(1) + '">' + esc(districtLabel(d)) + '</text>';
      }
    });

    // pins
    var small = list.length > 160;
    var rad = small ? 3.6 : 5.2;
    var hit = small ? 7.5 : 12;
    var pins = '';
    var projCache = {};
    list.forEach(function (p) {
      var q = proj(p.lat, p.lng);
      projCache[p.id] = q;
      var col = catOf(p).color;
      var sel = STATE.selectedId === p.id ? ' sel' : '';
      pins += '<g class="pin-g' + sel + '" data-id="' + esc(p.id) + '" transform="translate(' + q[0].toFixed(1) + ' ' + q[1].toFixed(1) + ')" role="button" aria-label="' + esc(nameOf(p)) + '">' +
        '<circle class="hit" r="' + hit + '"></circle><circle class="pin" r="' + rad + '" fill="' + col + '"></circle>' +
        (small ? '' : '<circle r="' + (rad - 2.2) + '" fill="rgba(255,255,255,.75)"></circle>') + '</g>';
    });
    STATE.map.projCache = projCache;
    window.__jdProj = proj;
    STATE.map.pins = list.length;

    // route (polyline + stops)
    var routeHtml = renderRouteSvg(proj, W, H);
    var itinHtml = renderItinSvg(proj, W, H);

    svg.innerHTML =
      '<g id="mapView" transform="translate(' + STATE.map.x.toFixed(1) + ' ' + STATE.map.y.toFixed(1) + ') scale(' + STATE.map.s + ')">' +
      '<g class="map-grid">' + grid + '</g>' +
      '<g id="mapHulls">' + hullHtml + '</g>' +
      '<g id="mapLabels">' + labelHtml + '</g>' +
      '<g id="mapPins">' + pins + '</g>' +
      '<g id="mapRoute">' + routeHtml + '</g>' +
      '<g id="mapItin">' + itinHtml + '</g>' +
      '</g>';
  }
  function mapTransform() {
    var g = $('#mapView'); if (!g) return;
    g.setAttribute('transform', 'translate(' + STATE.map.x.toFixed(1) + ' ' + STATE.map.y.toFixed(1) + ') scale(' + STATE.map.s.toFixed(3) + ')');
  }
  function zoomMap(factor) {
    var m = STATE.map;
    var ns = Math.max(1, Math.min(7, m.s * factor));
    var f = ns / m.s;
    m.x = m.W / 2 - (m.W / 2 - m.x) * f;
    m.y = m.H / 2 - (m.H / 2 - m.y) * f;
    m.s = ns;
    if (ns === 1) { m.x = 0; m.y = 0; }
    mapTransform();
  }
  function resetMapView() { STATE.map.s = 1; STATE.map.x = 0; STATE.map.y = 0; mapTransform(); }
  function renderRouteSvg(proj, W, H) {
    var route = STATE.route; if (!route || route.length < 2) return '';
    var rd = STATE.routeData;
    var html = '';
    if (rd && rd.geom && rd.geom.length) {
      var pts = rd.geom.map(function (c) { return proj(c[1], c[0]); });
      html += '<polyline class="route-line" points="' + pts.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') + '"/>';
    } else {
      var pts2 = route.map(function (id) { return STATE.map.projCache && STATE.map.projCache[id] || proj(SIDO_PLACE(id).lat, SIDO_PLACE(id).lng); });
      html += '<polyline class="route-line est" points="' + pts2.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') + '"/>';
    }
    route.forEach(function (id, i) {
      var p = SIDO_PLACE(id); if (!p) return;
      var q = proj(p.lat, p.lng);
      html += '<g class="route-stop' + (STATE.selectedId === id ? ' sel' : '') + '" data-id="' + esc(id) + '" transform="translate(' + q[0].toFixed(1) + ' ' + q[1].toFixed(1) + ')" style="cursor:pointer">' +
        '<circle r="11"></circle><text>' + (i + 1) + '</text></g>';
    });
    return html;
  }
  function renderItinSvg(proj) {
    if (!STATE.itinIds || !STATE.itinIds.length) return '';
    var html = '';
    STATE.itinIds.forEach(function (id, i) {
      var p = SIDO_PLACE(id); if (!p) return;
      var q = proj(p.lat, p.lng);
      html += '<g class="itin-pin" data-id="' + esc(id) + '" transform="translate(' + (q[0] + 9).toFixed(1) + ' ' + (q[1] - 9).toFixed(1) + ')" style="cursor:pointer">' +
        '<circle r="9.5" fill="#E0A63B" stroke="#fff" stroke-width="2"></circle><text>' + (i + 1) + '</text></g>';
    });
    return html;
  }
  function SIDO_PLACE(id) {
    if (!STATE.region) return null;
    if (!STATE._pmap) {
      STATE._pmap = {};
      STATE.region.places.forEach(function (p) { STATE._pmap[p.id] = p; });
    }
    return STATE._pmap[id];
  }
  function selectPlace(id, opts) {
    STATE.selectedId = id;
    // 카드·핀 선택 표시만 갱신(지도 전체 재렌더는 비용이 커서 클래스 토글)
    $$('#mapPins .pin-g').forEach(function (g) { g.classList.toggle('sel', g.getAttribute('data-id') === id); });
    $$('#mapRoute .route-stop').forEach(function (g) { g.classList.toggle('sel', g.getAttribute('data-id') === id); });
    $$('#placeCards .pcard').forEach(function (c) { c.classList.toggle('sel', c.getAttribute('data-id') === id); });
    var card = $('#placeCards .pcard[data-id="' + CSS.escape(id) + '"]');
    if (card && opts !== 'noScroll') {
      try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    }
  }

  /* ═══════════ 11. 카드 목록 ═══════════ */
  function cardHTML(p) {
    var l = STATE.lang, m = catOf(p), d = districtLabel({ ko: p.district, en: (function () {
      var dd = STATE.region.districts.filter(function (x) { return x.id === p.district; })[0]; return dd ? dd.en || dd.ko : p.district;
    })() });
    var inRoute = STATE.route.indexOf(p.id) >= 0;
    var nm = nameOf(p);
    var sum = summaryOf(p);
    var trust = p.trust || 'yellow';
    var unit = l === 'ko' ? '곳' : '';
    var facts = [];
    if (p.addr) facts.push('📍 ' + p.addr);
    if (p.hours) facts.push('🕒 ' + p.hours);
    else if (p.period) facts.push('📅 ' + p.period);
    else if (p.fee) facts.push('🎟 ' + p.fee);
    else if (p.price) facts.push('💰 ' + p.price);
    var media = p.img
      ? '<img src="' + esc(p.img) + '" alt="' + esc(nm) + '" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">'
      : '<div class="ph" aria-hidden="true">' + m.emoji + '<small>' + esc(m[l] || m.ko) + '</small></div>';
    var rating = typeof p.rating === 'number' ? '★ ' + p.rating + ' · ' + fmtNum(p.reviews) : '';
    var ytQ = encodeURIComponent(nm + (STATE.region ? ' ' + (STATE.region.name[STATE.lang] || '') : '') + ' 여행');
    var igQ = encodeURIComponent(nm.replace(/\s+/g, ''));
    return '<article class="pcard' + (STATE.selectedId === p.id ? ' sel' : '') + '" data-id="' + esc(p.id) + '" style="--cc:' + m.color + '">' +
      '<div class="pcard-media js-detail" role="button" tabindex="0" aria-label="' + esc(nm) + '">' + media +
        '<div class="pcard-badges"><span class="badge cat">' + m.emoji + ' ' + esc(m[l] || m.ko) + '</span>' +
        (p.img ? '' : '<span class="badge">' + esc(d) + '</span>') + '</div>' +
      '</div>' +
      '<div class="pcard-body">' +
        '<h3 class="pcard-name js-detail">' + esc(nm) + '</h3>' +
        '<div class="pcard-meta"><span class="trust-dot ' + trust + '" title="' + esc(trustLabel(trust)) + '"></span><span>' + esc(trustLabel(trust)) + '</span>' +
          (p.img ? '<span class="sep">·</span><span>' + esc(d) + '</span>' : '') +
          (rating ? '<span class="sep">·</span><span>' + esc(rating) + '</span>' : '') + '</div>' +
        '<p class="pcard-sum">' + esc(sum) + '</p>' +
        '<div class="pcard-facts">' + facts.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</div>' +
        '<div class="pcard-actions">' +
          '<button class="btn cta js-detail" type="button">' + (l === 'ko' ? '상세' : l === 'en' ? 'Details' : l === 'ja' ? '詳細' : '详情') + '</button>' +
          '<button class="btn ghost js-route" type="button" data-id="' + esc(p.id) + '">' + (inRoute ? t('dInRoute') : t('dAddRoute')) + '</button>' +
          '<a class="icon-sns" data-sns="youtube" href="https://www.youtube.com/results?search_query=' + ytQ + '" target="_blank" rel="noopener" aria-label="' + esc(t('dSnsYt')) + '" title="' + esc(t('dSnsYt')) + '"><svg class="sns-svg" viewBox="0 0 24 24" aria-hidden="true"><use href="#ico-yt"/></svg></a>' +
          '<a class="icon-sns" data-sns="instagram" href="https://www.instagram.com/explore/tags/' + igQ + '/" target="_blank" rel="noopener" aria-label="' + esc(t('dSnsIg')) + '" title="' + esc(t('dSnsIg')) + '"><svg class="sns-svg" viewBox="0 0 24 24" aria-hidden="true"><use href="#ico-ig"/></svg></a>' +
        '</div>' +
      '</div></article>';
  }
  function renderCards(list) {
    list = list || filteredList();
    var wrap = $('#placeCards'); if (!wrap) return;
    var slice = list.slice(0, STATE.limit);
    if (!slice.length) {
      wrap.innerHTML = '<div class="card" style="padding:22px;grid-column:1/-1;text-align:center">' + esc(STATE.lang === 'ko' ? '조건에 맞는 장소가 없어요. 검색어나 필터를 바꿔 보세요.' : STATE.lang === 'en' ? 'No places match these filters. Try changing search or filters.' : STATE.lang === 'ja' ? '条件に合う場所がありません。検索語やフィルターを変えてみてください。' : '没有符合条件的地点，请更改搜索词或筛选条件。') + '</div>';
    } else {
      wrap.innerHTML = slice.map(cardHTML).join('');
    }
    var more = $('#moreBtn');
    if (list.length > slice.length) {
      more.hidden = false;
      more.textContent = (lText('more', list.length - slice.length));
    } else more.hidden = true;
    var lm = $('#listMeta');
    if (lm) lm.textContent = (STATE.lang === 'ko' ? slice.length + ' / ' + list.length + '곳' : STATE.lang === 'en' ? slice.length + ' of ' + list.length : STATE.lang === 'ja' ? slice.length + ' / ' + list.length + 'か所' : slice.length + ' / ' + list.length + '处');
  }
  function lText(k, n) {
    var l = STATE.lang;
    if (k === 'more') return l === 'ko' ? '＋ 더 보기 (' + n + '곳)' : l === 'en' ? '＋ Show more (' + n + ')' : l === 'ja' ? '＋もっと見る（残り' + n + '）' : '＋ 更多（' + n + '）';
    return '';
  }

  /* ═══════════ 12. 동선 + OSRM ═══════════ */
  function saveRoute() { if (STATE.regionId) LS.set('jd.route.v1.' + STATE.regionId, STATE.route); }
  function routeAdd(id, silent) {
    if (STATE.route.indexOf(id) >= 0) { selectPlace(id); return; }
    if (STATE.route.length >= 8) { toast(t('routeMax', 8)); return; }
    STATE.route.push(id); saveRoute(); renderRoute(); calcRoute();
    if (!silent) toast(t('routeAdded'));
    refreshCardRouteButtons();
    renderMap();
  }
  function routeRemove(id) {
    STATE.route = STATE.route.filter(function (x) { return x !== id; });
    saveRoute(); renderRoute(); calcRoute(); refreshCardRouteButtons(); renderMap(); toast(t('routeRemoved'));
  }
  function refreshCardRouteButtons() {
    $$('#placeCards .js-route').forEach(function (b) {
      var id = b.getAttribute('data-id');
      b.textContent = STATE.route.indexOf(id) >= 0 ? t('dInRoute') : t('dAddRoute');
    });
  }
  function routeDistanceEst() {
    var km = 0;
    for (var i = 0; i < STATE.route.length - 1; i++) {
      var a = SIDO_PLACE(STATE.route[i]), b = SIDO_PLACE(STATE.route[i + 1]);
      if (a && b) km += haversine(a, b) * 1.3;
    }
    return { km: km, min: km / 50 * 60 + Math.max(0, STATE.route.length - 2) * 3 };
  }
  function calcRoute() {
    var seq = ++STATE.routeSeq;
    if (STATE.routeTimer) clearTimeout(STATE.routeTimer);
    if (STATE.route.length < 2) { STATE.routeData = null; renderRoute(); if (STATE.region) renderMap(); return; }
    var est = routeDistanceEst();
    STATE.routeData = { src: 'est', km: est.km, min: est.min, geom: null, legs: null };
    renderRoute();
    if (STATE.region) renderMap();
    if (!/^https?:$/.test(location.protocol) || !window.fetch) return;
    var coords = STATE.route.map(function (id) { var p = SIDO_PLACE(id); return p.lng.toFixed(5) + ',' + p.lat.toFixed(5); }).join(';');
    var ctrl = window.AbortController ? new AbortController() : null;
    var to = setTimeout(function () { if (ctrl) try { ctrl.abort(); } catch (e) {} }, 5000);
    fetch('https://router.project-osrm.org/route/v1/driving/' + coords + '?overview=full&geometries=geojson&steps=false', ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) { if (!r.ok) throw new Error('osrm ' + r.status); return r.json(); })
      .then(function (j) {
        clearTimeout(to);
        if (seq !== STATE.routeSeq) return;
        if (!j || !j.routes || !j.routes[0]) throw new Error('no route');
        var rt = j.routes[0];
        STATE.routeData = {
          src: 'osrm', km: rt.distance / 1000, min: rt.duration / 60,
          geom: rt.geometry && rt.geometry.coordinates, legs: (rt.legs || []).map(function (l) { return { km: l.distance / 1000, min: l.duration / 60 }; })
        };
        renderRoute(); if (STATE.region) renderMap();
      }).catch(function () { clearTimeout(to); /* 추정치 유지 */ });
  }
  function renderRoute() {
    var listEl = $('#routeList'), empty = $('#routeEmpty'), acts = $('#routeActions'), sum = $('#routeSum'), cnt = $('#routeCount');
    if (!listEl) return;
    cnt.textContent = STATE.route.length;
    empty.hidden = STATE.route.length > 0;
    acts.hidden = STATE.route.length < 2;
    listEl.innerHTML = STATE.route.map(function (id, i) {
      var p = SIDO_PLACE(id); if (!p) return '';
      return '<li class="route-item"><span class="route-num">' + (i + 1) + '</span><span class="route-name js-detail" data-id="' + esc(id) + '">' + esc(nameOf(p)) + '</span>' +
        '<button class="x-btn" type="button" data-route-remove="' + esc(id) + '" aria-label="' + esc(t('routeClear')) + '">✕</button></li>';
    }).join('');
    var rd = STATE.routeData;
    if (STATE.route.length >= 2) {
      sum.hidden = false;
      if (!rd) { sum.innerHTML = '<span class="muted">' + esc(t('routeNeed2')) + '</span>'; }
      else {
        var legsHtml = '';
        if (rd.legs && rd.legs.length) {
          legsHtml = '<div class="route-legs">' + rd.legs.map(function (l, i) {
            var a = SIDO_PLACE(STATE.route[i]), b = SIDO_PLACE(STATE.route[i + 1]);
            return '<span>' + esc(t('routeLeg', a ? nameOf(a) : '', b ? nameOf(b) : '', l.km.toFixed(1), durTxt(l.min))) + '</span>';
          }).join('') + '</div>';
        }
        sum.innerHTML = '<div><b>' + esc(t('routeSummary', rd.km.toFixed(1), durTxt(rd.min), STATE.route.length)) + '</b></div>' + legsHtml +
          '<div class="route-src">' + esc(rd.src === 'osrm' ? t('routeSourceOSRM') : t('routeSourceEst')) + '</div>';
      }
    } else { sum.hidden = true; sum.innerHTML = ''; }
    updateState({ routeLen: STATE.route.length });
  }
  function optimizeRoute() {
    if (STATE.route.length < 3) { toast(t('routeOptDone')); return; }
    var pts = STATE.route.map(function (id) { return SIDO_PLACE(id); });
    var n = pts.length, used = [], order = [0]; used[0] = 1;
    for (var k = 1; k < n; k++) {
      var last = pts[order[order.length - 1]], best = -1, bd = Infinity;
      for (var i = 0; i < n; i++) if (!used[i]) { var d = haversine(last, pts[i]); if (d < bd) { bd = d; best = i; } }
      order.push(best); used[best] = 1;
    }
    function total(o) { var s = 0; for (var i = 0; i < o.length - 1; i++) s += haversine(pts[o[i]], pts[o[i + 1]]); return s; }
    var improved = true, guard = 0;
    while (improved && guard++ < 30) {
      improved = false;
      for (var a = 0; a < n - 1; a++) for (var b = a + 1; b < n; b++) {
        var o2 = order.slice(0, a).concat(order.slice(a, b + 1).reverse(), order.slice(b + 1));
        if (total(o2) + 1e-9 < total(order)) { order = o2; improved = true; }
      }
    }
    STATE.route = order.map(function (i) { return pts[i].id; });
    saveRoute(); renderRoute(); calcRoute(); renderMap(); toast(t('routeOptDone'));
  }

  /* ═══════════ 13. 맞춤 일정 ═══════════ */
  function renderItinOptions() {
    var l = STATE.lang;
    function row(el, items, cur, attr) {
      if (!el) return;
      el.innerHTML = items.map(function (k) {
        return '<button class="opt-chip" type="button" ' + attr + '="' + k + '" aria-pressed="' + (cur === k) + '">' + esc(t(k)) + '</button>';
      }).join('');
    }
    row($('#itinDays'), ['day_0', 'day_1', 'day_2'], 'day_' + STATE.itin.days, 'data-days');
    row($('#itinTheme'), THEMES.map(function (x) { return 'th_' + x; }), 'th_' + STATE.itin.theme, 'data-theme');
    row($('#itinWho'), WHOS.map(function (x) { return 'who_' + x; }), 'who_' + STATE.itin.who, 'data-who');
  }
  function itinScore(p, th, who) {
    var s = score(p);
    if (th === 'nature' && ((p.tags || []).indexOf('sea') >= 0 || (p.tags || []).indexOf('nature') >= 0)) s += 30;
    if (th === 'history' && ((p.tags || []).indexOf('history') >= 0)) s += 30;
    if (th === 'market' && (((p.tags || []).indexOf('market') >= 0) || p.cat === 'market' || p.cat === 'eat')) s += 30;
    if (th === 'family' && ((p.tags || []).indexOf('family') >= 0)) s += 30;
    if (who !== 'any' && ((p.tags || []).indexOf(who) >= 0)) s += 14;
    return s;
  }
  function buildItinerary() {
    var r = STATE.region; if (!r) return;
    var it = STATE.itin, l = STATE.lang;
    var days = it.days;
    var dfilter = STATE.filters.district;
    var base = r.places.filter(function (p) { return dfilter === 'all' || p.district === dfilter; });
    var meals = base.filter(function (p) { return p.cat === 'eat' || p.cat === 'market'; });
    var attrs = base.filter(function (p) { return (p.cat === 'spot' || p.cat === 'act' || p.cat === 'festival') && p.trust !== 'white'; });
    if (it.theme !== 'all') {
      var filtered = attrs.filter(function (p) {
        var tg = p.tags || [];
        if (it.theme === 'nature') return tg.indexOf('sea') >= 0 || tg.indexOf('nature') >= 0 || p.cat === 'act';
        if (it.theme === 'history') return tg.indexOf('history') >= 0;
        if (it.theme === 'market') return tg.indexOf('market') >= 0 || p.cat === 'market';
        if (it.theme === 'family') return tg.indexOf('family') >= 0;
        return true;
      });
      if (filtered.length >= (days + 1) * 2) attrs = filtered;
    }
    var need = (days + 1) * 4;
    // 지역(시군구) 라운드로빈으로 다양하게 뽑기
    var buckets = {};
    attrs.forEach(function (p) { (buckets[p.district] = buckets[p.district] || []).push(p); });
    var keys = Object.keys(buckets);
    keys.forEach(function (k) { buckets[k].sort(function (a, b) { return itinScore(b, it.theme, it.who) - itinScore(a, it.theme, it.who); }); });
    var picked = [], guard = 0;
    while (picked.length < need && guard++ < 500) {
      var added = false;
      for (var i = 0; i < keys.length && picked.length < need; i++) {
        var arr = buckets[keys[i]];
        if (arr.length) { picked.push(arr.shift()); added = true; }
      }
      if (!added) break;
    }
    if (picked.length < Math.min(need, (days + 1) * 2)) {
      var out0 = $('#itinOut'); out0.hidden = false; out0.innerHTML = '<p class="muted small">' + esc(t('itinNoData')) + '</p>';
      STATE.itinIds = []; STATE.itinData = null; updateState({ itinLen: 0 }); renderMap(); return;
    }
    var usedMeals = {};
    var dayArr = [], flat = [], totalKm = 0, totalMin = 0, seq = 0;
    var idx = 0;
    for (var d = 0; d <= days; d++) {
      var dayStops = picked.slice(idx, idx + 4); idx += 4;
      if (!dayStops.length) break;
      // 점심: 2번째 장소 뒤, 같은 시군구 또는 가까운 eat/market
      var meal = null, anchor = dayStops[1] || dayStops[0];
      var cands = meals.filter(function (m) { return !usedMeals[m.id]; });
      if (cands.length) {
        cands.sort(function (a, b) { return (a.district === anchor.district ? 0 : 50) + haversine(anchor, a) - ((b.district === anchor.district ? 0 : 50) + haversine(anchor, b)); });
        meal = cands[0]; usedMeals[meal.id] = 1;
      }
      var stops = [];
      dayStops.forEach(function (p, i) { stops.push({ p: p, kind: 'spot' }); if (i === 1 && meal) stops.push({ p: meal, kind: 'meal' }); });
      var tmin = 9 * 60, prev = null, dayKm = 0, dayItems = [];
      stops.forEach(function (st) {
        var p = st.p;
        var moveKm = 0, moveMin = 0;
        if (prev) { moveKm = haversine(prev, p) * 1.3; moveMin = moveKm / 50 * 60 + 4; totalKm += moveKm; dayKm += moveKm; }
        tmin += moveMin;
        var stay = st.kind === 'meal' ? 60 : (p.cat === 'act' ? 90 : 80);
        var arrive = tmin, depart = tmin + stay;
        tmin = depart; prev = p;
        totalMin += stay + moveMin;
        seq += 1;
        flat.push(p.id);
        dayItems.push({ p: p, kind: st.kind, arrive: arrive, depart: depart, stay: stay, moveKm: moveKm, moveMin: moveMin, num: seq });
      });
      dayArr.push({ stops: dayItems, km: dayKm });
    }
    STATE.itinIds = flat; STATE.itinData = { days: dayArr, totalKm: totalKm, totalMin: totalMin };
    var dayNames = [t('itinDayTrip'), t('day_1').replace(/^\S+\s*/, ''), t('day_2').replace(/^\S+\s*/, '')];
    var spanTxt = days === 0 ? t('itinDayTrip') : (days === 1 ? (l === 'ko' ? '1박 2일' : l === 'en' ? '1 night 2 days' : l === 'ja' ? '1泊2日' : '1晚2天') : (l === 'ko' ? '2박 3일' : l === 'en' ? '2 nights 3 days' : l === 'ja' ? '2泊3日' : '2晚3天'));
    var html = '<div class="itin-total">' + esc(t('itinSummary', spanTxt, flat.length, totalKm.toFixed(1), durTxt(totalMin))) + '</div>';
    dayArr.forEach(function (day, di) {
      html += '<div class="itin-day"><div class="itin-day-h"><span>' + esc(t('itinDay', di + 1)) + '</span><span>' + (STATE.lang === 'ko' ? '이동 ' + day.km.toFixed(1) + 'km' : '↔ ' + day.km.toFixed(1) + ' km') + '</span></div>';
      day.stops.forEach(function (s) {
        var nm = nameOf(s.p);
        var meta = (s.kind === 'meal' ? t('itinLunch') + ' · ' : '') + (CATS[s.p.cat] ? (CATS[s.p.cat][l] || CATS[s.p.cat].ko) : '') + ' · ' + districtLabelID(s.p.district);
        html += '<div class="itin-stop' + (s.kind === 'meal' ? ' meal' : '') + '">' +
          '<span class="n">' + s.num + '</span>' +
          '<div><div class="tm">' + esc(t('itinTime', hhmm(s.arrive))) + ' → ' + hhmm(s.depart) + (s.moveKm ? ' · ' + esc(t('itinMove', s.moveKm.toFixed(1), durTxt(s.moveMin))) : '') + '</div>' +
          '<div class="nm js-detail" data-id="' + esc(s.p.id) + '">' + esc(nm) + '</div>' +
          '<div class="mt">' + esc(meta + ' · ' + t('itinStayMin', s.stay)) + '</div></div></div>';
      });
      html += '</div>';
    });
    html += '<div class="row"><button class="btn ghost sm" type="button" id="itinToRoute">' + esc(t('itinAddRoute')) + '</button></div>';
    var out = $('#itinOut'); out.hidden = false; out.innerHTML = html;
    updateState({ itinLen: flat.length });
    renderMap();
  }
  function districtLabelID(did) {
    var d = STATE.region && STATE.region.districts.filter(function (x) { return x.id === did; })[0];
    return d ? districtLabel(d) : did;
  }

  /* ═══════════ 14. 경비 계산기 ═══════════ */
  function paintDefaultCalc() {
    var g = (STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {}).group;
    var km = g === 'jeju' ? 80 : g === 'metro' ? 120 : 280;
    var el = $('#calcKm'); if (el) el.value = km;
    var n = $('#calcNights'); if (n) n.value = STATE.itin.days;
    updateCalc();
  }
  function nv(id, d) { var el = $('#' + id); var v = el ? parseFloat(el.value) : NaN; return isFinite(v) && v >= 0 ? v : d; }
  function updateCalc() {
    var people = Math.max(1, nv('calcPeople', 2)), nights = Math.max(0, nv('calcNights', 1));
    var km = nv('calcKm', 200), eff = Math.max(1, nv('calcEff', 12)), fuelP = nv('calcFuel', 1600);
    var stay = nv('calcStay', 120000), meal = nv('calcMeal', 12000), mpd = Math.max(1, nv('calcMealsPerDay', 3)), extra = nv('calcExtra', 10000);
    var transport = km / eff * fuelP, lodging = nights * stay, food = people * mpd * (nights + 1) * meal, extras = people * extra;
    var total = transport + lodging + food + extras, per = total / people;
    var rows = [
      ['calcTransport', transport, 'c0'], ['calcStayL', lodging, 'c1'], ['calcFood', food, 'c2'], ['calcExtraL', extras, 'c3']
    ];
    var html = '<div class="calc-total"><div><div class="muted small">' + esc(t('calcTotal')) + '</div><b>' + esc(won(total)) + '</b></div><div class="per">' + esc(t('calcPer', Math.round(per).toLocaleString('ko-KR'), people)) + '</div></div><div class="calc-bar">';
    rows.forEach(function (row) {
      var pct = total > 0 ? Math.round(row[1] / total * 100) : 0;
      html += '<div class="calc-row"><span class="lbl">' + esc(t(row[0])) + '</span><span class="calc-track"><span class="calc-fill ' + row[2] + '" style="width:' + pct + '%"></span></span><span class="amt">' + esc(won(row[1])) + ' · ' + pct + '%</span></div>';
    });
    html += '</div>';
    var out = $('#calcOut'); if (out) out.innerHTML = html;
  }

  /* ═══════════ 15. 상세 모달 ═══════════ */
  function dirUrls(p) {
    var meta = STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {};
    var q = p.name + (meta.short ? ' ' + meta.short : '');
    return {
      naver: 'https://map.naver.com/p/search/' + encodeURIComponent(q),
      kakao: 'https://map.kakao.com/link/to/' + encodeURIComponent(p.name) + ',' + p.lat + ',' + p.lng,
      google: 'https://www.google.com/maps/dir/?api=1&destination=' + p.lat + ',' + p.lng + '&travelmode=driving'
    };
  }
  function openDetail(id) {
    var p = SIDO_PLACE(id); if (!p) return;
    var l = STATE.lang, m = catOf(p), trust = p.trust || 'yellow';
    STATE.detailId = id;
    var nm = nameOf(p);
    var urls = dirUrls(p);
    var media = p.img
      ? '<img src="' + esc(p.img) + '" alt="' + esc(nm) + '" onerror="this.style.display=\'none\'">'
      : '<div class="ph" aria-hidden="true">' + m.emoji + '</div>';
    var facts = [];
    function fact(k, v) { if (v) facts.push('<div class="fact"><dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd></div>'); }
    fact(t('dAddr'), p.addr);
    fact(t('dHours'), p.hours);
    fact(t('dFee'), p.fee);
    fact(t('dParking'), p.parking);
    fact(t('dPrice'), p.price);
    fact(t('dPeriod'), p.period);
    fact(t('dKind'), p.kind);
    if (p.stayMin) fact(t('dStay'), p.stayMin + ' ' + t('dMin'));
    fact(t('dPhone'), p.phone);
    if (typeof p.rating === 'number') fact(t('dRating'), '★ ' + p.rating + ' · ' + t('dReviews') + ' ' + fmtNum(p.reviews));
    fact(t('dSource'), p.source);
    fact(t('dVerified'), p.verifiedAt);
    var ytQ = encodeURIComponent(p.name + (STATE.region ? ' ' + STATE.region.name[STATE.lang] : '') + ' 여행');
    var igQ = encodeURIComponent(p.name.replace(/\s+/g, ''));
    var inRoute = STATE.route.indexOf(id) >= 0;
    var html = '<div class="detail-hero" style="--cc:' + m.color + '">' + media +
      '<button class="modal-x" type="button" data-close="detailModal" aria-label="' + esc(t('dClose')) + '">✕</button>' +
      '<div class="pcard-badges"><span class="badge cat">' + m.emoji + ' ' + esc(m[l] || m.ko) + '</span></div></div>' +
      '<div class="detail-body">' +
      '<h2 class="detail-title" id="detailTitle">' + esc(nm) + '</h2>' +
      '<div class="detail-meta"><span class="badge"><span class="trust-dot ' + trust + '"></span> ' + esc(trustLabel(trust)) + '</span>' +
        '<span class="badge">' + esc(districtLabelID(p.district)) + '</span>' +
        (typeof p.rating === 'number' ? '<span class="badge">★ ' + p.rating + ' · ' + fmtNum(p.reviews) + '</span>' : '') +
        (STATE.region ? '<span class="badge">' + esc(STATE.region.brand[l] || STATE.region.brand.ko) + '</span>' : '') + '</div>' +
      '<p class="detail-sum">' + esc(summaryOf(p)) + '</p>' +
      '<dl class="detail-facts">' + facts.join('') + '</dl>' +
      '<p class="detail-trust">' + TRUST[trust].emoji + ' ' + esc(trust === 'green' ? t('trustGreenD') : trust === 'yellow' ? t('trustYellowD') : t('trustWhiteD')) + '</p>' +
      '<div class="detail-actions">' +
        '<button class="btn cta js-route" type="button" data-id="' + esc(p.id) + '">' + (inRoute ? t('dInRoute') : t('dAddRoute')) + '</button>' +
        '<a class="btn ghost" href="' + urls.naver + '" target="_blank" rel="noopener">' + esc(t('dNaver')) + ' ↗</a>' +
        '<a class="btn ghost" href="' + urls.kakao + '" target="_blank" rel="noopener">' + esc(t('dKakao')) + ' ↗</a>' +
        '<a class="btn ghost" href="' + urls.google + '" target="_blank" rel="noopener">' + esc(t('dGoogle')) + ' ↗</a>' +
        '<button class="btn ghost" type="button" id="detailCopy">' + esc(t('dCopy')) + '</button>' +
      '</div>' +
      '<div class="detail-sns">' +
        '<a class="sns-btn" data-sns="youtube" href="https://www.youtube.com/results?search_query=' + ytQ + '" target="_blank" rel="noopener"><svg class="sns-svg" viewBox="0 0 24 24" aria-hidden="true"><use href="#ico-yt"/></svg><span>' + esc(t('dSnsYt')) + '</span></a>' +
        '<a class="sns-btn" data-sns="instagram" href="https://www.instagram.com/explore/tags/' + igQ + '/" target="_blank" rel="noopener"><svg class="sns-svg" viewBox="0 0 24 24" aria-hidden="true"><use href="#ico-ig"/></svg><span>' + esc(t('dSnsIg')) + '</span></a>' +
      '</div>' +
      '</div>';
    $('#detailPanel').innerHTML = html;
    $('#detailModal').hidden = false;
    setUrl({ sido: STATE.regionId, place: id });
    try { var u = new URL(location.href); u.searchParams.set('place', id); history.replaceState(null, '', u.pathname + u.search); } catch (e) {}
    $('#detailCopy').addEventListener('click', function () {
      var url = SITE_URL + '?sido=' + encodeURIComponent(STATE.regionId) + '&place=' + encodeURIComponent(id);
      copyText(url);
    });
    // 포커스 이동
    var x = $('#detailPanel .modal-x'); if (x) x.focus();
  }
  function copyText(txt) {
    function ok() { toast(t('dCopied')); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(ok, function () { fallbackCopy(txt); ok(); });
    } else { fallbackCopy(txt); ok(); }
  }
  function fallbackCopy(txt) {
    try {
      var ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    } catch (e) {}
  }
  function closeModal(id) {
    var m = $('#' + id); if (m) m.hidden = true;
    if (id === 'detailModal') { STATE.detailId = null; setUrl({ sido: STATE.regionId || null }); }
  }

  /* ═══════════ 16. 테마·언어 적용 ═══════════ */
  function applyStaticI18n() {
    $$('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (T[k]) el.textContent = t(k);
    });
  }
  function applyLang(lang) {
    if (LANGS.indexOf(lang) < 0) lang = 'ko';
    STATE.lang = lang;
    LS.set('jd.lang.v1', lang);
    document.documentElement.setAttribute('lang', lang === 'zh' ? 'zh-CN' : lang);
    $('#langCur').textContent = LNAME[lang];
    $$('#langMenu [data-lang]').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-lang') === lang)); });
    // 브랜드명(헤더·푸터)
    var bn = $('#brandName');
    if (bn) bn.innerHTML = lang === 'ko' ? '전국<span class="a">도착</span>' : esc(BRAND[lang]);
    var fb = $('#footBrand'); if (fb) fb.textContent = BRAND[lang];
    // 검색 placeholder · 지도 aria (허브에서도 언어 반영)
    var si0 = $('#searchInput');
    if (si0) { si0.placeholder = T.searchPh[LIDX[lang]]; si0.setAttribute('aria-label', T.searchPh[LIDX[lang]]); }
    var ms0 = $('#mapSvg'); if (ms0) ms0.setAttribute('aria-label', T.mapAria[LIDX[lang]]);
    // 문서 제목
    if (STATE.region) {
      var meta = STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {};
      document.title = (STATE.region.brand[lang] || STATE.region.brand.ko) + ' · ' + (STATE.region.name[lang] || STATE.region.name.ko) + ' — ' + BRAND[lang];
    } else {
      document.title = TITLE[lang];
    }
    applyStaticI18n();
    $('#langBtn').setAttribute('aria-label', lang === 'ko' ? '언어 바꾸기 (한국어/English/日本語/中文)' : 'Change language (한국어/English/日本語/中文)');
    window.__JD_STATE.lang = lang;
    // 동적 부분
    if (STATE.region) {
      renderRegion();
      if (STATE.itinData) buildItinerary(); else { var out = $('#itinOut'); if (out) out.hidden = true; }
      updateCalc();
      if (STATE.detailId && !$('#detailModal').hidden) openDetail(STATE.detailId);
    } else {
      renderHub();
    }
    if (!$('#adminModal').hidden) renderAdmin();
    paintPartnerSelect();
    updateState({});
  }

  /* ═══════════ 17. 관리자 · 입점 ═══════════ */
  function webhookUrl() { return LS.get('jd.webhook.v1', '') || DEFAULT_WEBHOOK; }
  function adminAuthed() { try { return sessionStorage.getItem('jd.admin.ok') === '1'; } catch (e) { return false; } }
  function renderAdmin() {
    var ok = adminAuthed();
    $('#adminLock').hidden = ok;
    $('#adminPanel').hidden = !ok;
    if (!ok) return;
    var totPlaces = totalPlaces(), totDist = STATE.sidos.reduce(function (a, s) { return a + (s.districts || 0); }, 0);
    var subs = LS.get('jd.partner.v1', []) || [];
    $('#adminStats').innerHTML =
      '<div class="astat"><b>' + STATE.sidos.length + '</b><span>' + esc(t('adminStatsSido')) + '</span></div>' +
      '<div class="astat"><b>' + fmtNum(totPlaces) + '</b><span>' + esc(t('adminStatsPlaces')) + '</span></div>' +
      '<div class="astat"><b>' + totDist + '</b><span>' + esc(t('adminStatsDistricts')) + '</span></div>' +
      '<div class="astat"><b>' + subs.length + '</b><span>' + esc(t('adminStatsSubs')) + '</span></div>';
    $('#webhookUrl').value = webhookUrl();
    $('#inboxCount').textContent = subs.length;
    $('#adminInbox').innerHTML = subs.length ? subs.map(function (s) {
      return '<div class="inbox-item"><b>' + esc(s.no) + '</b> · ' + esc(s.at) + ' · ' + esc(s.sido) + ' / ' + esc(s.name) + (s.kind ? ' (' + esc(s.kind) + ')' : '') +
        '<div class="muted">' + esc([s.person, s.phone, s.email].filter(Boolean).join(' · ')) + '</div>' +
        (s.product || s.msg ? '<div>' + esc([s.product, s.msg].filter(Boolean).join(' — ')) + '</div>' : '') + '</div>';
    }).join('') : '<p class="muted small">' + esc(t('adminEmptyInbox')) + '</p>';
  }
  function openAdmin() {
    $('#adminModal').hidden = false;
    renderAdmin();
    if (!adminAuthed()) setTimeout(function () { var el = $('#adminPw'); if (el) el.focus(); }, 50);
  }
  function paintPartnerSelect() {
    var sel = $('#pSido'); if (!sel) return;
    var cur = sel.value;
    sel.innerHTML = STATE.sidos.map(function (s) {
      return '<option value="' + esc(s.ko) + '">' + esc((STATE.lang === 'ko' ? '' : s.en + ' · ') + s.ko) + '</option>';
    }).join('');
    if (cur) sel.value = cur;
  }
  function openPartner() {
    $('#partnerModal').hidden = false;
    $('#partnerDone').hidden = true;
    $('#partnerForm').hidden = false;
    paintPartnerSelect();
    setTimeout(function () { var el = $('#pName'); if (el) el.focus(); }, 50);
  }
  function submitPartner(e) {
    e.preventDefault();
    var name = ($('#pName').value || '').trim();
    if (!name) { $('#partnerStatus').textContent = t('pNeedName'); $('#pName').focus(); return; }
    var now = new Date();
    var stamp = now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate());
    var rnd = String(Math.floor(1000 + Math.random() * 9000));
    var no = 'JK-P-' + stamp + '-' + rnd;
    var rec = {
      no: no, at: now.toISOString().slice(0, 16).replace('T', ' '),
      sido: $('#pSido').value, name: name, kind: ($('#pKind').value || '').trim(),
      person: ($('#pPerson').value || '').trim(), phone: ($('#pPhone').value || '').trim(),
      email: ($('#pEmail').value || '').trim(), product: ($('#pProduct').value || '').trim(),
      msg: ($('#pMsg').value || '').trim(), status: '신규'
    };
    var subs = LS.get('jd.partner.v1', []) || [];
    subs.unshift(rec); if (subs.length > 50) subs.length = 50;
    LS.set('jd.partner.v1', subs);
    var statusEl = $('#partnerStatus'); statusEl.textContent = t('pStatusSend');
    var url = webhookUrl();
    var done = function (sent) {
      statusEl.textContent = '';
      $('#partnerForm').hidden = true;
      var box = $('#partnerDone'); box.hidden = false;
      box.innerHTML = '<b>' + esc(t('pDoneTitle')) + '</b><div>' + esc(sent ? t('pDoneBody', no) : t('pOffline', no)) + '</div>' +
        '<button class="btn ghost sm" type="button" data-close="partnerModal">' + esc(t('close')) + '</button>';
      $('#partnerForm').reset();
      if (STATE.adminOpen) renderAdmin();
    };
    if (!/^https?:$/.test(location.protocol) || !window.fetch) { setTimeout(function () { done(false); }, 250); return; }
    var fd = new FormData();
    fd.append('접수번호', no); fd.append('접수일시', rec.at); fd.append('시·도', rec.sido); fd.append('업체명', rec.name);
    fd.append('업종', rec.kind); fd.append('담당자', rec.person); fd.append('연락처', rec.phone); fd.append('이메일', rec.email);
    fd.append('희망상품', rec.product); fd.append('문의내용', rec.msg); fd.append('처리상태', '신규'); fd.append('사이트', '전국도착');
    var settled = false;
    var timer = setTimeout(function () { if (!settled) { settled = true; done(false); } }, 6000);
    fetch(url, { method: 'POST', mode: 'no-cors', body: fd }).then(function () {
      if (settled) return; settled = true; clearTimeout(timer); done(true);
    }).catch(function () {
      if (settled) return; settled = true; clearTimeout(timer); done(false);
    });
  }

  /* ═══════════ 18. 이벤트 연결 ═══════════ */
  function bind() {
    // 허브
    $('#groupTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-group]'); if (!b) return;
      STATE.group = b.getAttribute('data-group');
      renderHub();
    });
    $('#sidoGrid').addEventListener('click', function (e) {
      var b = e.target.closest('[data-sido]'); if (!b) return;
      openSido(b.getAttribute('data-sido'));
    });
    $('#sidoQuick').addEventListener('click', function (e) {
      var b = e.target.closest('[data-sido]'); if (!b) return;
      var id = b.getAttribute('data-sido'); if (id === STATE.regionId) return;
      openSido(id);
    });
    $('#backHub').addEventListener('click', backToHub);
    $('#brandHome').addEventListener('click', function (e) { e.preventDefault(); if (STATE.regionId) backToHub(); else window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('#regionRetry').addEventListener('click', function () { if (STATE.regionId) openSido(STATE.regionId); });
    // 테마·언어
    $('#themeBtn').addEventListener('click', toggleTheme);
    $('#langBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      var m = $('#langMenu'); m.hidden = !m.hidden;
      $('#langBtn').setAttribute('aria-expanded', String(!m.hidden));
    });
    $('#langMenu').addEventListener('click', function (e) {
      var b = e.target.closest('[data-lang]'); if (!b) return;
      $('#langMenu').hidden = true; $('#langBtn').setAttribute('aria-expanded', 'false');
      applyLang(b.getAttribute('data-lang'));
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.lang-wrap')) { var m = $('#langMenu'); if (m) m.hidden = true; $('#langBtn').setAttribute('aria-expanded', 'false'); }
      // 공통 닫기 버튼·바깥 클릭
      var c = e.target.closest('[data-close]'); if (c) closeModal(c.getAttribute('data-close'));
      if (e.target.classList && e.target.classList.contains('modal-back')) closeModal(e.target.parentElement.id);
    });
    // 검색
    var si = $('#searchInput');
    var onSearch = debounce(function () { STATE.filters.q = si.value || ''; applyFilters(); $('#searchClear').hidden = !si.value; }, 110);
    si.addEventListener('input', onSearch);
    $('#searchClear').addEventListener('click', function () { si.value = ''; STATE.filters.q = ''; $('#searchClear').hidden = true; applyFilters(); si.focus(); });
    $('#sortSel').addEventListener('change', function (e) { STATE.filters.sort = e.target.value; applyFilters(); });
    // 필터 칩
    $('#districtChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-district]'); if (!b) return;
      STATE.filters.district = b.getAttribute('data-district'); applyFilters();
      if (STATE.filters.district !== 'all') {
        var d = STATE.region.districts.filter(function (x) { return x.id === STATE.filters.district; })[0];
        if (d) { var card = $('#mapCard'); if (card && card.scrollIntoView) try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) {} }
      }
    });
    $('#catChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]'); if (!b) return;
      STATE.filters.cat = b.getAttribute('data-cat'); applyFilters();
    });
    $('#moreBtn').addEventListener('click', function () { STATE.limit += 24; renderCards(window.__jdList || filteredList()); });
    // 지도 인터랙션
    var wrap = $('#mapWrap');
    wrap.addEventListener('click', function (e) {
      if (window.__jdDragged) { window.__jdDragged = false; return; }
      var g = e.target.closest('.pin-g,.route-stop,.itin-pin'); if (!g) return;
      var id = g.getAttribute('data-id');
      if (g.classList.contains('pin-g')) { selectPlace(id); openDetail(id); }
      else if (g.classList.contains('route-stop')) { selectPlace(id); }
      else if (g.classList.contains('itin-pin')) { openDetail(id); }
    });
    var drag = null;
    wrap.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.pin-g,.route-stop,.itin-pin,.map-btn')) return;
      drag = { x: e.clientX, y: e.clientY, ox: STATE.map.x, oy: STATE.map.y, moved: false, id: e.pointerId };
      wrap.classList.add('dragging');
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
    });
    wrap.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
      STATE.map.x = drag.ox + dx; STATE.map.y = drag.oy + dy; mapTransform();
    });
    function endDrag() {
      if (!drag) return;
      window.__jdDragged = drag.moved;
      drag = null; wrap.classList.remove('dragging');
      setTimeout(function () { window.__jdDragged = false; }, 60);
    }
    wrap.addEventListener('pointerup', endDrag);
    wrap.addEventListener('pointercancel', endDrag);
    wrap.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && Math.abs(e.deltaY) < 4) return;
      e.preventDefault(); zoomMap(e.deltaY < 0 ? 1.18 : 0.85);
    }, { passive: false });
    $('#mapZoomIn').addEventListener('click', function () { zoomMap(1.35); });
    $('#mapZoomOut').addEventListener('click', function () { zoomMap(0.74); });
    $('#mapReset').addEventListener('click', resetMapView);
    window.addEventListener('resize', debounce(function () { if (STATE.region && $('#regionBody').hidden === false) renderMap(); }, 160));
    // 카드·모달 위임 클릭
    document.addEventListener('click', function (e) {
      var rb = e.target.closest('.js-route');
      if (rb) {
        var id = rb.getAttribute('data-id');
        if (STATE.route.indexOf(id) >= 0) { routeRemove(id); if (STATE.detailId === id) openDetail(id); }
        else { routeAdd(id); if (STATE.detailId === id) openDetail(id); }
        return;
      }
      var rm = e.target.closest('[data-route-remove]');
      if (rm) { routeRemove(rm.getAttribute('data-route-remove')); return; }
      var dd = e.target.closest('.js-detail');
      if (dd) {
        var pid = dd.getAttribute('data-id');
        if (!pid) { var host = dd.closest('.pcard[data-id],[data-id]'); pid = host ? host.getAttribute('data-id') : null; }
        if (pid) { if (STATE.detailId !== pid) openDetail(pid); }
        return;
      }
    });
    // 동선 버튼
    $('#routeOptimize').addEventListener('click', optimizeRoute);
    $('#routeClear').addEventListener('click', function () { STATE.route = []; STATE.routeData = null; saveRoute(); renderRoute(); refreshCardRouteButtons(); renderMap(); });
    // 일정 옵션
    $('#itinCard').addEventListener('click', function (e) {
      var b = e.target.closest('[data-days],[data-theme],[data-who]'); if (!b) return;
      if (b.hasAttribute('data-days')) STATE.itin.days = parseInt(b.getAttribute('data-days').replace('day_', ''), 10) || 0;
      if (b.hasAttribute('data-theme')) STATE.itin.theme = b.getAttribute('data-theme').replace('th_', '');
      if (b.hasAttribute('data-who')) STATE.itin.who = b.getAttribute('data-who').replace('who_', '');
      renderItinOptions();
    });
    $('#itinGo').addEventListener('click', buildItinerary);
    $('#itinOut').addEventListener('click', function (e) {
      if (e.target.closest('#itinToRoute')) {
        var ids = STATE.itinIds.slice(0, 8);
        var added = 0;
        ids.forEach(function (id) { if (STATE.route.indexOf(id) < 0 && STATE.route.length < 8) { STATE.route.push(id); added++; } });
        saveRoute(); renderRoute(); calcRoute(); refreshCardRouteButtons(); renderMap(); toast(t('routeAdded'));
      }
    });
    // 경비 계산기
    ['calcPeople', 'calcNights', 'calcKm', 'calcEff', 'calcFuel', 'calcStay', 'calcMeal', 'calcMealsPerDay', 'calcExtra'].forEach(function (id) {
      var el = $('#' + id); if (el) el.addEventListener('input', updateCalc);
    });
    // 관리자
    $('#adminBtn').addEventListener('click', openAdmin);
    $('#adminForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var pw = $('#adminPw').value || '';
      sha256Hex(pw).then(function (h) {
        if (h === ADMIN_HASH) {
          try { sessionStorage.setItem('jd.admin.ok', '1'); } catch (err) {}
          $('#adminPw').value = ''; $('#adminWrong').hidden = true; renderAdmin();
        } else { $('#adminWrong').hidden = false; $('#adminPw').select(); }
      });
    });
    $('#adminLogout').addEventListener('click', function () { try { sessionStorage.removeItem('jd.admin.ok'); } catch (e) {} renderAdmin(); });
    $('#webhookSave').addEventListener('click', function () {
      var v = ($('#webhookUrl').value || '').trim();
      if (!v) { $('#webhookStatus').textContent = t('adminNeedUrl'); return; }
      LS.set('jd.webhook.v1', v); $('#webhookStatus').textContent = t('adminSaved');
    });
    $('#webhookReset').addEventListener('click', function () { LS.del('jd.webhook.v1'); $('#webhookUrl').value = DEFAULT_WEBHOOK; $('#webhookStatus').textContent = t('adminDefault'); });
    $('#webhookTest').addEventListener('click', function () {
      var v = ($('#webhookUrl').value || DEFAULT_WEBHOOK).trim();
      if (!v) { $('#webhookStatus').textContent = t('adminNeedUrl'); return; }
      if (!/^https?:$/.test(location.protocol) || !window.fetch) { $('#webhookStatus').textContent = t('adminTestSent'); return; }
      var fd = new FormData(); fd.append('test', 'true'); fd.append('site', '전국도착 v1');
      fetch(v, { method: 'POST', mode: 'no-cors', body: fd }).then(function () { $('#webhookStatus').textContent = t('adminTestSent'); })
        .catch(function () { $('#webhookStatus').textContent = t('adminTestSent'); });
    });
    $('#adminClearInbox').addEventListener('click', function () { LS.del('jd.partner.v1'); renderAdmin(); });
    // 입점
    $('#partnerOpen').addEventListener('click', openPartner);
    $('#partnerForm').addEventListener('submit', submitPartner);
    // 키보드
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { ['detailModal', 'partnerModal', 'adminModal'].forEach(function (id) { var m = $('#' + id); if (m && !m.hidden) closeModal(id); }); }
    });
    // 맨 위로
    var toTop = $('#toTop');
    window.addEventListener('scroll', function () { toTop.hidden = window.scrollY < 600; }, { passive: true });
    toTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  /* ═══════════ 19. 부팅 ═══════════ */
  function boot() {
    paintThemeBtn();
    bind();
    // 초기 언어 적용(저장된 언어가 한국어가 아니면 정적 문구·브랜드·제목을 먼저 번역)
    applyLang(STATE.lang);
    var ito = $('#itinOut'); if (ito) ito.hidden = true;
    loadIndex().then(function (data) {
      STATE.index = data; STATE.sidos = data.sidos || []; STATE.groups = data.groups || [];
      renderHub();
      paintPartnerSelect();
      var params = new URLSearchParams(location.search);
      var sid = params.get('sido');
      if (sid && STATE.sidos.some(function (s) { return s.id === sid; })) {
        openSido(sid, params.get('place'));
      }
      window.__JD_STATE.ready = true;
      window.dispatchEvent(new CustomEvent('jd-ready'));
    }).catch(function (err) {
      var grid = $('#sidoGrid');
      if (grid) grid.innerHTML = '<div class="card" style="padding:18px;grid-column:1/-1">' + esc(t('loadError') + ' ' + (err && err.message || '')) + '</div>';
      window.__JD_STATE.errors.push(String(err));
    });
    // 서비스워커 (GitHub Pages https 에서만)
    if ('serviceWorker' in navigator && location.hostname === 'sasu52ssong.github.io') {
      window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
    }
  }

  window.__JD = {
    openSido: openSido, backToHub: backToHub, applyLang: applyLang, applyFilters: applyFilters,
    routeAdd: routeAdd, routeRemove: routeRemove, optimizeRoute: optimizeRoute, buildItinerary: buildItinerary,
    openDetail: openDetail, closeModal: closeModal, openAdmin: openAdmin, openPartner: openPartner,
    calcRoute: calcRoute, toast: toast, state: STATE
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
