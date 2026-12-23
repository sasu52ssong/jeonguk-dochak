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
  function won(n) { return Math.round(n || 0).toLocaleString('ko-KR') + (STATE.lang === 'ko' ? '원' : ' KRW'); }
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
  var LANG_SHORT = { ko: '한', en: 'EN', ja: '日', zh: '中' };
  var TEXT_SIZES = ['big', 'mid', 'small'];   // v4e 글씨 크기 3단계(기본 mid) · 헤더 🔍는 이 순서로 순환
  var T = {
    sloganShort: ['대한민국 17개 시·도 여행을 한곳에서', 'All 17 regions of Korea in one place', '大韓民国17市・道の旅をひとつに', '韩国17个市·道旅行尽在一处'],
    slogan: ['대한민국 17개 시·도 여행을 한곳에서', 'All 17 regions of Korea in one place', '大韓民国17市・道の旅をひとつに', '韩国17个市·道旅行尽在一处'],
    heroKicker: ['전국 17개 시·도 통합 여행 허브', 'Nationwide travel hub for all 17 regions', '全国17市・道の統合旅行ハブ', '韩国17个市·道综合旅行枢纽'],
    heroT1: ['대한민국 17개 시·도 여행을', 'Travel all 17 regions of Korea', '大韓民国17市・道の旅を', '走遍韩国17个市·道'],
    heroT2: ['한곳에서', 'in one place', 'ひとつに', '尽在一处'],
    heroSub: ['시·도를 고르면 지도 핀·시군구·장소 목록·맞춤 일정·검색이 바로 바뀝니다. 강원 892곳 · 제주 241곳 · 전국 {0}곳.', 'Pick a region and the map pins, districts, place list, itinerary and search switch instantly. Gangwon 892 · Jeju 241 · {0} places nationwide.', '市・道を選ぶと、地図ピン・市郡区・スポット一覧・日程・検索がすぐに切り替わります。江原892・済州241・全国{0}か所。', '选择市·道后，地图标记、市区、地点列表、定制行程与搜索立即切换。江原892处·济州241处·全国{0}处。'],
    statSido: ['개 시·도', 'regions', '市・道', '个市·道'],
    statPlaces: ['곳 장소', 'places', 'か所', '处地点'],
    statLangs: ['개 언어', 'languages', '言語', '种语言'],
    statTrust: ['신뢰도 3단계', 'trust levels', '信頼度3段階', '3级可信度'],
    hubHint: ['권역을 누르면 아래 시·도가 걸러집니다 · 시·도 카드를 누르면 바로 열립니다', 'Tap a group to filter the regions · tap a region card to open it', '圏域を押すと下の市・道が絞り込まれます・カードを押すとすぐ開きます', '点击区域可筛选下方市·道 · 点击市·道卡片立即打开'],
    feat1T: ['지역별 빠른 로딩', 'Fast region loading', '地域ごとの高速読み込み', '按地区快速加载'],
    feat1D: ['시·도를 고르면 그 지역 데이터만 불러와 캐릭터 핀 지도·시군구·장소 목록·맞춤 일정·검색이 곧바로 바뀝니다.', 'Pick a region and only that region loads, switching the character-pin map, districts, place list, itinerary and search right away.', '市・道を選ぶとその地域のデータだけを読み込み、キャラクターピン地図・市郡区・スポット一覧・日程・検索がすぐに切り替わります。', '选择市·道后只加载该地区数据，角色标记地图、市区、地点列表、行程与搜索立即切换。'],
    feat2T: ['맞춤 일정 · 경비 계산', 'Custom itinerary · cost', 'おまかせ日程・費用計算', '定制行程 · 费用计算'],
    feat2D: ['기간과 테마를 고르면 하루 동선과 도착 시각을 짜 주고, 유류비·숙박·식비를 엔빵까지 계산합니다.', 'Choose days and theme to get a day-by-day route with arrival times, plus fuel, stay and meal costs split per person.', '日数とテーマを選ぶと1日のルートと到着時刻を組み、ガソリン代・宿泊・食事代を割り勘まで計算します。', '选择天数与主题，生成每日路线与到达时间，并计算油费、住宿、餐费及AA分摊。'],
    feat3T: ['실제 도로 동선 · 길찾기', 'Real-road routes & directions', '実道路ルート・経路案内', '真实道路路线 · 导航'],
    feat3D: ['핀을 순서대로 누르면 실제 도로 거리·시간과 경로선을 지도에 그립니다. 네트워크가 없을 때는 직선 거리로 추정합니다.', 'Tap pins in order and real road distance, time and a route line are drawn on the map. Without a connection it falls back to a straight-line estimate.', 'ピンを順番に押すと実道路の距離・時間と経路線を地図に描きます。通信がない場合は直線距離で推定します。', '依次点击标记，在地图上绘制真实道路的距离、时间与路线线条；无网络时按直线距离估算。'],
    backHub: ['17개 시·도 선택', 'All 17 regions', '17市・道を選ぶ', '选择17个市·道'],
    trustGreen: ['공식·확인', 'Verified', '公式・確認済み', '官方·已确认'],
    trustYellow: ['공개자료', 'Public data', '公開資料', '公开资料'],
    trustWhite: ['참고', 'Reference', '参考', '参考'],
    trustGreenD: ['공식 기관·지자체 안내나 현장 확인 기록이 있는 정보', 'From official institutions, local governments or on-site checks', '公式機関・自治体の案内や現地確認の記録がある情報', '来自官方机构、地方自治体或现场确认记录的信息'],
    trustYellowD: ['지도·공개 자료를 바탕으로 정리한 정보 — 방문 전 한 번 더 확인하세요', 'Compiled from maps and public data — please double-check before visiting', '地図・公開資料をもとに整理した情報 — 訪問前にもう一度ご確認ください', '依据地图与公开资料整理的信息 — 访问前请再次确认'],
    trustWhiteD: ['운영시간·요금 확인이 부족한 참고 정보 — 전화·공식 채널 확인을 권장합니다', 'Reference info with limited hours/fee confirmation — check by phone or official channel', '営業時間・料金の確認が不足した参考情報 — 電話・公式窓口での確認をおすすめします', '营业时间与费用确认不足的参考信息 — 建议电话或官方渠道确认'],
    trustTitle: ['정보 신뢰도 3단계', 'Three trust levels', '情報信頼度の3段階', '信息可信度3级'],
    loading: ['불러오는 중…', 'Loading…', '読み込み中…', '加载中…'],
    loadingRetry: ['불러오는 중… (재시도 {0}/{1})', 'Loading… (retry {0}/{1})', '読み込み中…（再試行 {0}/{1}）', '加载中…（重试 {0}/{1}）'],
    loadingHint: ['지역 데이터를 불러오고 있어요. 느려도 자동으로 다시 시도합니다.', 'Loading region data. It retries automatically if the connection is slow.', '地域データを読み込んでいます。遅くても自動で再試行します。', '正在加载地区数据，连接较慢时会自动重试。'],
    loadError: ['지역 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 'Could not load the region data. Please try again.', '地域データを読み込めませんでした。もう一度お試しください。', '未能加载地区数据，请稍后重试。'],
    loadErrorDetail: ['자동 재시도 {0}회 후에도 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요. 다른 시·도는 정상적으로 볼 수 있어요.', 'Still no connection after {0} automatic retries. Check your connection and try again. Other regions are unaffected.', '自動再試行{0}回後も接続できませんでした。通信環境を確認して再試行してください。他の市・道は正常に閲覧できます。', '自动重试{0}次后仍未能连接。请检查网络后重试。其他市·道仍可正常浏览。'],
    retry: ['↻ 다시 시도', '↻ Retry', '↻ 再試行', '↻ 重试'],
    otherSido: ['← 다른 시·도 보기', '← View other regions', '← 他の市・道を見る', '← 查看其他市·道'],
    gwStandalone: ['강원도착 단독 사이트로 보기', 'Open Gangwon Dochak standalone site', '江原到着 単独サイトを開く', '打开江原到达独立网站'],
    hubEtaDriveNote: ['🚗 자가용 기준 · OSRM 실제 도로 추정(실시간 교통 미반영). 🚌 대중교통: 실시간 환승·배차 간격은 3.0 API 연동 예정 (길찾기 앱에서 실시간 확인). 🚶 도보 4.2km/h 추정.', '🚗 By car · OSRM road estimate (live traffic not included). 🚌 Public transit: live transfers and headways are planned for the 3.0 API (check live times in a maps app). 🚶 Walking at 4.2 km/h.', '🚗 自家用車基準・OSRM実道路推定（リアルタイム交通未反映）。🚌 公共交通：リアルタイムの乗換・運転間隔は3.0 API連携予定（地図アプリで最新情報を確認）。🚶 徒歩4.2km/h推定。', '🚗 自驾基准 · OSRM真实道路估算（不含实时路况）。🚌 公共交通：实时换乘·发车间隔计划于3.0 API接入（请在地图应用中实时确认）。🚶 步行4.2km/h估算。'],
    hubEtaWalkNote: ['🚶 도보 시간은 시속 4.2km/h 기준 추정입니다 · 실제 도로·경사·신호에 따라 달라질 수 있어요.', '🚶 Walking times are estimated at 4.2 km/h · actual roads, slopes and signals may change them.', '🚶 徒歩時間は時速4.2km/h基準の推定です・実際の道路・坂・信号により変わることがあります。', '🚶 步行时间按时速4.2公里估算 · 实际道路·坡度·信号可能有所不同。'],
    hubEtaModesNote: ['🚗 자가용은 직선거리×1.3·OSRM 추정(실시간 교통 미반영) · 🚌 대중교통: 실시간 환승·배차 간격은 3.0 API 연동 예정 (길찾기 앱에서 실시간 확인) · 🚶 도보 4.2km/h 추정', '🚗 By car: straight-line × 1.3 / OSRM estimate (live traffic not included) · 🚌 Public transit: live transfers and headways are planned for the 3.0 API (check live times in a maps app) · 🚶 Walking at 4.2 km/h', '🚗 自家用車：直線距離×1.3・OSRM推定（リアルタイム交通未反映）・🚌 公共交通：リアルタイムの乗換・運転間隔は3.0 API連携予定（地図アプリで最新情報を確認）・🚶 徒歩4.2km/h推定', '🚗 自驾：直线距离×1.3·OSRM估算（不含实时路况）· 🚌 公共交通：实时换乘·发车间隔计划于3.0 API接入（请在地图应用中实时确认）· 🚶 步行4.2km/h估算'],
    itinNoteCar: ['🚗 자가용 기준 · 직선거리×1.3 추정(실시간 교통 미반영) — 🚌 대중교통·🚶 도보는 길찾기 앱에서 실시간 확인을 권장해요.', '🚗 By car · straight-line × 1.3 estimate (live traffic not included) — for 🚌 public transit or 🚶 walking, check live times in a maps app.', '🚗 自家用車基準・直線距離×1.3推定（リアルタイム交通未反映）— 🚌 公共交通・🚶 徒歩は地図アプリで最新情報をご確認ください。', '🚗 自驾基准 · 直线距离×1.3估算（不含实时路况）— 🚌 公共交通·🚶 步行请在地图应用中实时确认。'],
    itinNoteBus: ['🚌 대중교통 기준 추정(배차·환승 미반영) — 실시간 환승·배차 간격은 3.0 API 연동 예정 (길찾기 앱에서 실시간 확인)', '🚌 Public transit estimate (timetables and transfers not included) — live transfers and headways are planned for the 3.0 API (check live times in a maps app)', '🚌 公共交通基準の推定（時刻表・乗換未反映）— リアルタイムの乗換・運転間隔は3.0 API連携予定（地図アプリで最新情報を確認）', '🚌 公共交通估算（不含班次与换乘）— 实时换乘·发车间隔计划于3.0 API接入（请在地图应用中实时确认）'],
    itinNoteWalk: ['🚶 도보 기준 추정 · 시속 4.2km/h — 실제 도로·경사·신호에 따라 달라질 수 있어요.', '🚶 Walking estimate at 4.2 km/h — actual roads, slopes and signals may change it.', '🚶 徒歩基準の推定・時速4.2km/h — 実際の道路・坂・信号により変わることがあります。', '🚶 步行基准估算 · 时速4.2公里 — 实际道路·坡度·信号可能有所不同。'],
    resultUnit: ['곳', 'places', 'か所', '处'],
    listTitle: ['장소 목록', 'Places', 'スポット一覧', '地点列表'],
    mapCaption: ['핀을 누르면 동네 장소 열림 · 스크롤은 그대로 · 확대·이동 버튼으로 지도 조절', 'Tap a pin to open its places · scrolling stays on the page · use zoom and pan buttons to move the map', 'ピンを押すと地域の場所が開きます・スクロールはそのまま・拡大・移動ボタンで地図を操作', '点击标记打开该地区地点 · 滚动不受影响 · 用放大与移动按钮调整地图'],
    mapCaptionPlaces: ['장소 핀을 누르면 상세가 열려요 · 스크롤은 그대로 · 확대·이동 버튼으로 지도 조절', 'Tap a place pin to open details · scrolling stays on the page · use zoom and pan buttons to move the map', '場所ピンを押すと詳細が開きます・スクロールはそのまま・拡大・移動ボタンで地図を操作', '点击地点标记打开详情 · 滚动不受影响 · 用放大与移动按钮调整地图'],
    mapPanBtn: ['이동', 'Pan', '移動', '移动'],
    mapPanAriaOff: ['지도 끌기 잠김 — 눌러서 한 손가락 이동 켜기', 'Map drag locked — tap to pan with one finger', '地図ドラッグ ロック中 — 押すと指1本の移動をオン', '地图拖动已锁定 — 点击开启单指移动'],
    mapPanAriaOn: ['지도 끌기 켜짐 — 눌러서 스크롤 우선으로 되돌리기', 'Map drag on — tap to return to scroll-first', '地図ドラッグ オン — 押すとスクロール優先に戻す', '地图拖动已开启 — 点击恢复滚动优先'],
    mapPanToastOn: ['✋ 지도 이동 켜짐 — 한 손가락으로 지도를 끌어요', '✋ Map drag on — drag the map with one finger', '✋ 地図ドラッグ オン — 指1本で地図を動かせます', '✋ 地图拖动已开启 — 单指拖动地图'],
    mapPanToastOff: ['🔒 지도 이동 잠김 — 화면 스크롤이 그대로 돼요', '🔒 Map drag locked — page scrolling works as usual', '🔒 地図ドラッグ ロック — 画面スクロールはそのまま', '🔒 地图拖动已锁定 — 页面滚动不受影响'],
    mapCaptionRoute: ['핀을 순서대로 누르면 동선이 그려집니다 · 마지막 핀을 다시 누르면 빠져요', 'Tap pins in order to draw the route · tap the last pin again to remove', 'ピンを順番に押すとルートが描かれます・最後のピンをもう一度押すと外れます', '依次点击标记即可绘制路线 · 再点最后一个标记可移除'],
    mapAria: ['지역 지도', 'Region map', '地域地図', '地区地图'],
    routeTitle: ['내 동선', 'My route', 'マイコース', '我的路线'],
    routeEmpty: ['지도의 핀이나 카드의 ＋ 동선을 누르면 순서대로 담깁니다.', 'Tap a map pin or ＋ route on a card to add places in order.', '地図のピンやカードの「＋コース」を押すと順番に追加されます。', '点击地图标记或卡片上的＋路线即可按顺序加入。'],
    routeOptimize: ['⚡ 최단 순서', '⚡ Optimize order', '⚡ 最短順', '⚡ 最短顺序'],
    routeClear: ['비우기', 'Clear', 'クリア', '清空'],
    routeNeed2: ['2곳 이상 담으면 실제 도로 경로를 계산합니다.', 'Add 2 or more places to calculate the road route.', '2か所以上で実道路ルートを計算します。', '加入2处以上即计算真实道路路线。'],
    routeSummary: ['총 {0}km · 약 {1} · {2}곳', '{0} km total · about {1} · {2} places', '合計{0}km・約{1}・{2}か所', '共{0}公里 · 约{1} · {2}处'],
    routeSourceOSRM: ['출처: 자가용 기준 OSRM 실제 도로망 추정 (실시간 교통 미반영) · 🚌 대중교통·🚶 도보는 이동 수단을 바꾸면 별도 추정', 'Source: OSRM road network estimate for cars (live traffic not included) · for 🚌 transit or 🚶 walking, switch the transport mode', '出典：自家用車基準のOSRM実道路網推定（リアルタイム交通未反映）・🚌 公共交通・🚶 徒歩は移動手段を切り替えると別途推定', '来源：自驾基准OSRM真实道路网估算（不含实时路况）· 🚌 公共交通·🚶 步行切换出行方式后另行估算'],
    routeSourceEst: ['출처: 자가용 기준 직선거리×1.3 추정 (도로 경로 응답 없음) · 🚌 대중교통·🚶 도보는 이동 수단을 바꾸면 별도 추정', 'Source: straight-line ×1.3 estimate for cars (no road response) · for 🚌 transit or 🚶 walking, switch the transport mode', '出典：自家用車基準の直線距離×1.3推定（道路応答なし）・🚌 公共交通・🚶 徒歩は移動手段を切り替えると別途推定', '来源：自驾基准直线距离×1.3估算（无道路响应）· 🚌 公共交通·🚶 步行切换出行方式后另行估算'],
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
    dNaver: ['네이버 길찾기', 'Naver Map directions', 'Naver地図 経路検索', 'Naver地图 路线'],
    dKakao: ['카카오 길찾기', 'Kakao Map directions', 'Kakao地図 経路検索', 'Kakao地图 路线'],
    dGoogle: ['Google Maps 길찾기', 'Google Maps directions', 'Googleマップ 経路検索', 'Google地图 路线'],
    dCopy: ['링크 복사', 'Copy link', 'リンクをコピー', '复制链接'],
    dCopied: ['링크를 복사했어요', 'Link copied', 'リンクをコピーしました', '已复制链接'],
    dAddRoute: ['＋ 내 동선 담기', '＋ Add to my route', '＋コースに追加', '＋加入我的路线'],
    dInRoute: ['✓ 내 동선 담김', '✓ In my route', '✓ 追加済み', '✓ 已加入'],
    dSnsYt: ['YouTube에서 보기', 'Watch on YouTube', 'YouTubeで見る', '在YouTube观看'],
    dSnsIg: ['Instagram에서 보기', 'View on Instagram', 'Instagramで見る', '在Instagram查看'],
    dMin: ['분', 'min', '分', '分钟'],
    copyLink: ['링크를 복사했어요', 'Link copied', 'リンクをコピーしました', '已复制链接'],
    close: ['닫기', 'Close', '閉じる', '关闭'],
    goHub: ['허브로', 'Hub', 'ハブへ', '返回首页'],
    all: ['전체', 'All', 'すべて', '全部'],
    searchPh: ['장소·주소·키워드 검색 (예: 해변, 시장, 궁)', 'Search places, addresses or keywords', '場所・住所・キーワード検索（例：海辺、市場、宮）', '搜索地点、地址或关键词（例：海滩、市场、宫）'],
    largeToggle: ['글씨 크기', 'Text size', '文字サイズ', '字体大小'],
    largeToSmall: ['작은 글씨로 보기', 'View in small text', '小さい文字で見る', '以小字查看'],
    largeToLarge: ['큰 글씨로 보기', 'View in large text', '大きい文字で見る', '以大字查看'],
    largeToSmallAria: ['작은 글씨 모드로 변환', 'Switch to small text mode', '小さい文字モードに切り替え', '切换到小字模式'],
    largeToLargeAria: ['큰 글씨 모드로 변환', 'Switch to large text mode', '大きい文字モードに切り替え', '切换到大字模式'],
    menuBigToSmall: ['🔍 작은 글씨로 보기', '🔍 View in small text', '🔍 小さい文字で見る', '🔍 以小字查看'],
    menuBigToLarge: ['🔍 큰 글씨로 보기', '🔍 View in large text', '🔍 大きい文字で見る', '🔍 以大字查看'],
    easybarHint: ['기본 중간 글씨 — 위에서 크기를 바꿀 수 있어요', 'Medium text by default — change size above', '基本は中くらいの文字 — 上でサイズを変えられます', '默认中字 — 可在上方更改字号'],
    easybarHintLarge: ['기본 큰 글씨 — 작게 보려면 버튼을 누르세요', 'Large text by default — tap the button to view smaller', '基本は大きい文字 — 小さく見るにはボタンを押してください', '默认大字 — 点击按钮可切换为小字'],
    easybarHintSmall: ['작은 글씨 — 위에서 크기를 바꿀 수 있어요', 'Small text — change the size above', '小さい文字 — 上でサイズを変えられます', '小字 — 可在上方更改字号'],
    largeToastSmall: ['작은 글씨로 바꿨어요', 'Switched to small text', '小さい文字に変更しました', '已切换为小字'],
    largeToastLarge: ['큰 글씨로 바꿨어요', 'Switched to large text', '大きい文字に変更しました', '已切换为大字'],
    /* v4d: 글씨 크기 3단계(큰·중간·작은) */
    sizeBig: ['큰 글씨', 'Large', '大きい文字', '大字'],
    sizeMid: ['중간 글씨', 'Medium', '中くらいの文字', '中字'],
    sizeSmall: ['작은 글씨', 'Small', '小さい文字', '小字'],
    sizeBigAria: ['큰 글씨로 보기', 'View in large text', '大きい文字で表示', '以大字号查看'],
    sizeMidAria: ['중간 글씨로 보기', 'View in medium text', '中くらいの文字で表示', '以中字号查看'],
    sizeSmallAria: ['작은 글씨로 보기', 'View in small text', '小さい文字で表示', '以小字号查看'],
    menuSizeBig: ['🔍 큰 글씨', '🔍 Large text', '🔍 大きい文字', '🔍 大字'],
    menuSizeMid: ['중간 글씨', 'Medium text', '中くらいの文字', '中字'],
    menuSizeSmall: ['작은 글씨', 'Small text', '小さい文字', '小字'],
    easybarHintBig: ['큰 글씨 — 위에서 크기를 바꿀 수 있어요', 'Large text — change the size above', '大きい文字 — 上でサイズを変えられます', '大字 — 可在上方更改字号'],
    easybarHintMid: ['기본 중간 글씨 — 위에서 크기를 바꿀 수 있어요', 'Medium text by default — change the size above', '基本は中くらいの文字 — 上でサイズを変えられます', '默认中字 — 可在上方更改字号'],
    easybarHintSmall: ['지금은 작은 글씨 — 🔍 를 누르면 큰 글씨로 바뀌어요', 'Now small text — tap 🔍 to switch to large text', '今は小さい文字 — 🔍を押すと大きい文字に変わります', '当前小字 — 点🔍可切换为大字'],
    sizeToastBig: ['큰 글씨로 바꿨어요', 'Switched to large text', '大きい文字に変更しました', '已切换为大字'],
    sizeToastMid: ['중간 글씨로 바꿨어요', 'Switched to medium text', '中くらいの文字に変更しました', '已切换为中字'],
    sizeToastSmall: ['작은 글씨로 바꿨어요', 'Switched to small text', '小さい文字に変更しました', '已切换为小字'],
    headerSizeBig: ['글씨 크기: 큰 글씨 — 누르면 중간 글씨', 'Text size: large — tap for medium', '文字サイズ：大きい文字 — 押すと中くらい', '字号：大字 — 点击换中字'],
    headerSizeMid: ['글씨 크기: 중간 글씨 — 누르면 작은 글씨', 'Text size: medium — tap for small', '文字サイズ：中くらいの文字 — 押すと小さい文字', '字号：中字 — 点击换小字'],
    headerSizeSmall: ['글씨 크기: 작은 글씨 — 누르면 큰 글씨', 'Text size: small — tap for large', '文字サイズ：小さい文字 — 押すと大きい文字', '字号：小字 — 点击换大字'],
    top6Title: ['🔥 인기 여행지 TOP 6', '🔥 Top 6 popular spots', '🔥 人気スポットTOP 6', '🔥 热门景点 TOP 6'],
    top6Sub: ['{0} 기준 — 카드를 누르면 장소 상세가 열립니다.', 'Based on {0} — tap a card to open its details.', '{0}基準 — カードを押すと詳細が開きます。', '以{0}为基准 — 点击卡片打开详情。'],
    quickMap: ['지도에서 코스 그리기', 'Draw a route on the map', '地図でコースを描く', '在地图上规划路线'],
    quickItin: ['맞춤 일정 만들기', 'Build a custom itinerary', 'おまかせ日程を作る', '定制行程'],
    areaBarTitle: ['{0}개 시·군 네이밍', '{0} district nicknames', '{0}市・郡ネーミング', '{0}个市·郡昵称'],
    areaBarHint: ['누르면 그 시·군으로 바로 이동', 'Tap to jump to that district', '押すとその市・郡へ移動', '点击即跳到该市·郡'],
    areaBarAria: ['시·군 네이밍 칩 — 누르면 해당 시·군으로 필터', 'District nickname chips — tap to filter', '市・郡ネーミングチップ — 押すと絞り込み', '市·郡昵称标签 — 点击筛选'],
    hubCardAria: ['도시 거점 상세 카드', 'District transport hub card', '都市拠点の詳細カード', '城市枢纽详情卡片'],
    hubKicker: ['대표 교통 거점', 'Main transport hub', '代表交通拠点', '主要交通枢纽'],
    hubKind_ktx: ['KTX·고속철', 'KTX · high-speed rail', 'KTX・高速鉄道', 'KTX·高速铁路'],
    hubKind_rail: ['기차·전철역', 'Rail · subway station', '鉄道・地下鉄駅', '火车·地铁站'],
    hubKind_bus: ['버스터미널', 'Bus terminal', 'バスターミナル', '客运站'],
    hubKind_air: ['공항', 'Airport', '空港', '机场'],
    hubKind_ferry: ['여객선터미널', 'Ferry terminal', '旅客船ターミナル', '客运码头'],
    hubSelfGeo: ['내 위치', 'My location', '現在地', '我的位置'],
    hubSelfOrigin: ['{0} 출발', 'from {0}', '{0}出発', '从{0}出发'],
    hubEtaDrive: ['🚗 약 {0}', '🚗 about {0}', '🚗 約{0}', '🚗 约{0}'],
    hubEtaWalk: ['🚶 약 {0}', '🚶 about {0}', '🚶 約{0}', '🚶 约{0}'],
    hubEtaEst: ['직선거리 추정', 'straight-line estimate', '直線距離の推定', '直线距离估算'],
    hubEtaOsrm: ['실제 도로 기준', 'road route', '実際の道路ベース', '实际道路'],
    hubEtaNeedGeo: ['📍 내 위치를 허용하면 거점까지 거리·예상 시간을 보여드려요', '📍 Allow location to see the distance and estimated time to this hub', '📍 位置情報を許可すると拠点までの距離・所要時間を表示します', '📍 允许定位后显示到该枢纽的距离与预计时间'],
    hubEtaDenied: ['위치 권한이 거부되어 거리 계산을 할 수 없어요 — 브라우저에서 위치를 허용해 주세요.', 'Location permission was denied — allow location in your browser to calculate the distance.', '位置情報の許可が拒否されました — ブラウザで位置情報を許可してください。', '位置权限被拒绝 — 请在浏览器中允许定位。'],
    hubEtaLoading: ['이동거리 계산 중', 'Calculating travel distance', '移動距離を計算中', '正在计算移动距离'],
    hubLocBtn: ['📍 내 위치로 거리 보기', '📍 Use my location', '📍 現在地で距離を見る', '📍 用我的位置计算'],
    hubAddRoute: ['＋ 거점 동선 담기', '＋ Add hub to route', '＋拠点をコースに追加', '＋把枢纽加入路线'],
    hubInRoute: ['✓ 거점 동선 담김', '✓ Hub in route', '✓ 拠点は追加済み', '✓ 枢纽已加入'],
    hubRouteAdded: ['대표 거점을 동선에 담았어요', 'Added the hub to your route', '代表拠点をコースに追加しました', '已将主要枢纽加入路线'],
    hubTabAll: ['전체', 'All', 'すべて', '全部'],
    hubTabSpot: ['명소', 'Attractions', '観光名所', '景点'],
    hubTabEat: ['맛집·카페', 'Food & Café', 'グルメ・カフェ', '美食·咖啡'],
    hubTabStay: ['숙소', 'Stays', '宿泊', '住宿'],
    hubTabPet: ['반려견', 'Pets', 'ペット', '宠物'],
    hubPinToggle: ['거점 핀 보기/숨기기', 'Show or hide hub pins', '拠点ピンの表示/非表示', '显示或隐藏枢纽标记'],
    hubMapEta: ['📍 {0} → {1} · {2}', '📍 {0} → {1} · {2}', '📍 {0} → {1} · {2}', '📍 {0} → {1} · {2}'],
    hubCountUnit: ['{0}곳', '{0}', '{0}', '{0}'],
    startMapToast: ['지도의 핀이나 카드의 ＋ 내 동선 담기를 누르면 순서대로 코스가 담깁니다.', 'Tap a map pin or “＋ Add to my route” on a card to build a route in order.', '地図のピンやカードの「＋コースに追加」を押すと順番にコースができます。', '点击地图标记或卡片上的“＋加入路线”即可按顺序规划路线。'],
    startItinToast: ['맞춤 일정에서 간편/상세 01~09 조건을 골라 일정을 만들어 보세요.', 'Choose quick or detailed 01–09 options to build your itinerary.', 'おまかせ日程で「かんたん／詳細01〜09」の条件を選んでみましょう。', '在定制行程中选择简单/详细01~09条件来生成行程吧。'],
    tileSpot: ['명소', 'Attractions', '観光名所', '景点'],
    tileEat: ['맛집·카페', 'Food & Café', 'グルメ・カフェ', '美食·咖啡'],
    tileStay: ['숙소·예약', 'Stays & booking', '宿泊・予約', '住宿·预订'],
    tileAct: ['액티비티', 'Activities', 'アクティビティ', '体验活动'],
    tilePet: ['🐶 반려견 여행', '🐶 Pet travel', '🐶 犬連れ旅', '🐶 携宠旅行'],
    tileCalc: ['경비 계산기', 'Cost calculator', '費用計算', '费用计算'],
    tilePartner: ['업체 입점·제휴', 'List your business', '掲載・提携', '商家入驻·合作'],
    petChip: ['🐶 반려견 동반', '🐶 Dog-friendly', '🐶 犬同伴可', '🐶 可带宠物'],
    nearMe: ['📍 내 주변 거리', '📍 Near me', '📍 現在地周辺', '📍 我附近的距离'],
    distAll: ['거리 전체', 'Any distance', '距離すべて', '全部距离'],
    dist5: ['5km 이내', 'Within 5 km', '5km以内', '5公里内'],
    dist10: ['10km 이내', 'Within 10 km', '10km以内', '10公里内'],
    dist20: ['20km 이내', 'Within 20 km', '20km以内', '20公里内'],
    dist50: ['50km 이내', 'Within 50 km', '50km以内', '50公里内'],
    distNote: ['📏 {0} 이내 · 기준: {1}', '📏 Within {0} · from {1}', '📏 {0}以内・基準：{1}', '📏 {0}以内 · 基准：{1}'],
    distRefGeo: ['내 위치', 'my location', '現在地', '我的位置'],
    distRefCenter: ['지역 중심', 'the region center', '地域の中心', '地区中心'],
    geoOk: ['내 위치를 기준으로 거리를 계산했어요', 'Now measuring distances from your location', '現在地を基準に距離を計算しました', '已按您的位置计算距离'],
    geoDenied: ['위치를 확인할 수 없어요. 지역 중심을 기준으로 계산합니다.', 'Location unavailable — using the region center instead.', '位置情報を取得できません。地域の中心で計算します。', '无法获取位置，将以地区中心为基准计算。'],
    itinSimple: ['간편', 'Quick', 'かんたん', '简单'],
    itinDetail: ['상세 01~09', 'Detail 01–09', '詳細 01〜09', '详细 01~09'],
    dOrigin: ['출발 위치', 'Starting point', '出発地点', '出发地点'],
    dOriginCenter: ['지역 중심', 'Region center', '地域の中心', '地区中心'],
    dWeather: ['오늘 날씨', 'Today\'s weather', '今日の天気', '今天天气'],
    dSpan: ['기간', 'Duration', '日数', '天数'],
    dTheme: ['여행 취향', 'Travel tastes', '旅の好み', '旅行偏好'],
    dTransport: ['이동 수단', 'Transport', '移動手段', '交通方式'],
    dPeople: ['여행 인원', 'Travelers', '人数', '出行人数'],
    dBudget: ['예산 수준', 'Budget level', '予算レベル', '预算水平'],
    dStart: ['출발 시각', 'Departure time', '出発時刻', '出发时间'],
    dAges: ['연령대', 'Age groups', '年齢層', '年龄层'],
    multi: ['복수 선택', 'multi-select', '複数選択', '可多选'],
    w_clear: ['☀️ 맑음', '☀️ Clear', '☀️ 晴れ', '☀️ 晴'],
    w_rain: ['🌨️ 눈·비 — 실내 우선', '🌨️ Rain/snow — indoors first', '🌨️ 雨・雪 — 屋内優先', '🌨️ 雨雪 — 室内优先'],
    w_cold: ['🥶 한파 — 실내 우선', '🥶 Cold wave — indoors first', '🥶 寒波 — 屋内優先', '🥶 寒潮 — 室内优先'],
    t_car: ['🚗 자가용', '🚗 By car', '🚗 自家用車', '🚗 自驾'],
    t_bus: ['🚌 대중교통', '🚌 Public transit', '🚌 公共交通', '🚌 公共交通'],
    t_walk: ['🚶 도보', '🚶 Walking', '🚶 徒歩', '🚶 步行'],
    p_1: ['1명', '1', '1人', '1人'],
    p_2: ['2명', '2', '2人', '2人'],
    p_34: ['3~4명', '3–4', '3〜4人', '3~4人'],
    p_5: ['5명+', '5+', '5人+', '5人+'],
    b_save: ['알뜰', 'Budget', '節約', '实惠'],
    b_normal: ['보통', 'Standard', 'ふつう', '普通'],
    b_rich: ['여유', 'Comfort', 'ゆとり', '宽裕'],
    a_infant: ['영유아', 'Infant', '乳幼児', '婴幼儿'],
    a_kid: ['어린이', 'Kids', '子ども', '儿童'],
    a_teen: ['청소년', 'Teens', '中高生', '青少年'],
    a_adult: ['성인', 'Adults', '大人', '成人'],
    a_senior: ['시니어', 'Seniors', 'シニア', '长者'],
    th_dog: ['🐶 반려견 동반', '🐶 With a dog', '🐶 犬同伴', '🐶 携宠出游'],
    th_night: ['🌃 야경', '🌃 Night view', '🌃 夜景', '🌃 夜景'],
    tabHome: ['홈', 'Home', 'ホーム', '首页'],
    tabMap: ['지도', 'Map', '地図', '地图'],
    tabItin: ['맞춤 일정', 'Itinerary', 'おまかせ日程', '定制行程'],
    tabTrip: ['내 여행', 'My trips', 'マイ旅行', '我的旅行'],
    tabMenu: ['메뉴', 'Menu', 'メニュー', '菜单'],
    needRegion: ['시·도를 먼저 골라 주세요.', 'Pick a region first.', '先に市・道を選んでください。', '请先选择市·道。'],
    menuTitle: ['메뉴', 'Menu', 'メニュー', '菜单'],
    menuDisplay: ['화면', 'Display', '画面', '显示'],
    menuTheme: ['🌙 다크/라이트', '🌙 Dark/Light', '🌙 ダーク/ライト', '🌙 深色/浅色'],
    menuBig: ['🔍 작은 글씨로 보기', '🔍 View in small text', '🔍 小さい文字で見る', '🔍 以小字查看'],
    menuLang: ['언어', 'Language', '言語', '语言'],
    menuGo: ['바로가기', 'Shortcuts', 'ショートカット', '快捷入口'],
    menuMore: ['더 보기', 'More', 'その他', '更多'],
    cardEdit: ['✏️ 정보 수정·폐업 제보', '✏️ Fix info / report closed', '✏️ 情報修正・閉店報告', '✏️ 修改信息·报告停业'],
    cardBook: ['예약·문의 확인 ↗', 'Reserve / inquire ↗', '予約・問い合わせ ↗', '预订·咨询 ↗'],
    dirNv: ['네이버', 'Naver', 'Naver', 'Naver'],
    dirKk: ['카카오', 'Kakao', 'Kakao', 'Kakao'],
    dirGg: ['구글', 'Google', 'Google', 'Google'],
    sortDist: ['거리순', 'Nearest', '近い順', '距离最近'],
    myTripTitle: ['내 여행', 'My trips', 'マイ旅行', '我的旅行'],
    myTripEmpty: ['아직 저장된 동선·일정·제보가 없어요. 시·도를 고르고 동선을 담아 보세요.', 'No saved routes, itineraries or reports yet. Pick a region and start a route.', '保存されたコース・日程・報告はまだありません。市・道を選んでコースを作ってみましょう。', '还没有保存的路线、行程或报告。选择市·道并开始规划路线吧。'],
    myTripRoutes: ['저장된 동선', 'Saved routes', '保存されたコース', '已保存的路线'],
    myTripItins: ['최근 일정', 'Recent itinerary', '最近の日程', '最近行程'],
    myTripInqs: ['내가 남긴 제보', 'My reports', '送った報告', '我提交的报告'],
    myTripOpen: ['이어서 보기', 'Open', '開く', '继续查看'],
    myTripRouteN: ['{0}곳', '{0} places', '{0}か所', '{0}处'],
    inquiryTitle: ['정보 수정·폐업 제보', 'Fix info / report closed', '情報修正・閉店報告', '修改信息·报告停业'],
    inquiryDesc: ['잘못된 정보나 폐업한 장소를 알려 주세요. 접수 내용은 이 기기에 저장되고 관리자 확인 후 반영됩니다.', 'Tell us about wrong info or a closed place. Reports are saved on this device and reviewed by an admin.', '誤った情報や閉店した場所をお知らせください。内容はこの端末に保存され、管理者確認後に反映されます。', '请告知错误信息或已停业地点。内容会保存在本设备，经管理员确认后处理。'],
    inquiryPlace: ['장소명', 'Place name', '場所名', '地点名称'],
    inquiryType: ['제보 유형', 'Report type', '報告の種類', '报告类型'],
    inquiryType1: ['정보 수정', 'Info correction', '情報修正', '信息修改'],
    inquiryType2: ['폐업 제보', 'Permanently closed', '閉店報告', '报告停业'],
    inquiryContact: ['연락처(선택)', 'Contact (optional)', '連絡先（任意）', '联系方式(可选)'],
    inquiryMsg: ['내용', 'Details', '内容', '内容'],
    inquirySubmit: ['제보 보내기', 'Send report', '報告を送る', '提交报告'],
    inquiryNeedPlace: ['장소명을 입력해 주세요.', 'Please enter the place name.', '場所名を入力してください。', '请填写地点名称。'],
    inquiryNeedMsg: ['내용을 입력해 주세요.', 'Please enter the details.', '内容を入力してください。', '请填写内容。'],
    inquiryDone: ['제보가 접수되었습니다', 'Report received', '報告を受け付けました', '报告已受理'],
    inquiryDoneBody: ['접수번호 {0} · 확인 후 반영하겠습니다.', 'Reference {0} · We will review and update.', '受付番号{0}・確認後に反映します。', '受理编号{0} · 确认后更新。'],
    verifyTitle: ['7대 검증', '7-point check', '7つの検証', '7项核验'],
    verify1: ['① 공식·공개 출처', '① Official/public source', '① 公式・公開の出典', '① 官方·公开来源'],
    verify2: ['② 실좌표(위도·경도)', '② Real coordinates', '② 実座標（緯度・経度）', '② 实际坐标(经纬度)'],
    verify3: ['③ 영업시간', '③ Hours', '③ 営業時間', '③ 营业时间'],
    verify4: ['④ 주차 정보', '④ Parking', '④ 駐車場情報', '④ 停车信息'],
    verify5: ['⑤ 요금·가격대', '⑤ Fees & price', '⑤ 料金・価格帯', '⑤ 费用·价格'],
    verify6: ['⑥ 실사진', '⑥ Real photo', '⑥ 実写真', '⑥ 实景照片'],
    verify7: ['⑦ 한/영/일/중 번역', '⑦ KO/EN/JA/ZH translation', '⑦ 韓・英・日・中翻訳', '⑦ 韩/英/日/中翻译'],
    parkingNear: ['인근 주차 가능', 'Parking nearby', '近くに駐車場あり', '附近有停车场'],
    sourcePublic: ['공개 관광 자료', 'Official & public tourism data', '公式・公開観光資料', '官方及公开旅游资料'],
    footMeta: ['전국도착 v4i · 17개 시·도 182개 시·군·구 교통 거점·캐릭터 · 겉바속초 네이밍 · 강원 892곳(강원도착) · 제주 241곳(제주도착) · 15개 시·도 6,405곳 확충 · 외국인 친화 대중교통 가이드 · 이동 수단 3종(자가용·대중교통·도보) · 좌표 OpenStreetMap·위키데이터 · 사진 Google Maps·위키미디어 공용 · 2026.12', 'Jeonguk Dochak v4i · transport hubs and characters for all 182 districts across 17 regions · nicknames · Gangwon 892 (Gangwon Dochak) · Jeju 241 (Jeju Dochak) · 6,405 places added across 15 regions · visitor-friendly transit guide · 3 transport modes (car · transit · walk) · Coordinates OpenStreetMap & Wikidata · Photos Google Maps & Wikimedia Commons · Dec 2026', '全国到着 v4i・17市・道182市・郡・区の代表交通拠点・キャラクター・ネーミング・江原892（江原到着）・済州241（済州到着）・15市・道6,405か所を拡充・外国人にやさしい公共交通ガイド・移動手段3種（車・公共交通・徒歩）・座標OpenStreetMap・ウィキデータ・写真Googleマップ・ウィキメディア・コモンズ・2026.12', '全国到达 v4i · 17个市·道182个市·郡·区交通枢纽·角色 · 昵称 · 江原892处(江原到达) · 济州241处(济州到达) · 15个市·道扩充6,405处 · 外籍游客友好公共交通指南 · 3种出行方式(自驾·公共交通·步行) · 坐标OpenStreetMap·维基数据 · 照片Google地图·维基共享资源 · 2026.12'],
    /* ── v4e: 강원도착 v47처럼 맞춘 첫 화면·지도·동선·상태 스트립·글씨 크기 ── */
    stepSearch: ['통합 검색 & 여행 시작', 'Integrated search & trip start', '統合検索＆旅のスタート', '综合搜索 & 开始旅行'],
    hubSearchPh: ['시·도·지역·별칭 검색', 'Search regions · cities · nicknames', '市・道・地域・ニックネーム検索', '搜索市·道·地区·昵称'],
    top6Head: ['지금 떠나기 좋은 {0} TOP 6', 'Top 6 in {0} right now', '今行きたい{0} TOP 6', '现在最值得去的{0} TOP 6'],
    top6Kicker: ['🔥 {0} 인기 여행지 TOP 6', '🔥 Top 6 popular spots in {0}', '🔥 {0} 人気スポットTOP 6', '🔥 {0}热门景点 TOP 6'],
    searchGo: ['검색', 'Search', '検索', '搜索'],
    hubSearchNote: ['{0}개 시·도가 맞아요 — 카드를 누르면 열립니다', '{0} regions match — tap a card to open', '{0}市・道が一致 — カードを押すと開きます', '{0}个市·道匹配 — 点击卡片打开'],
    hubSearchNone: ['검색어와 맞는 시·도가 없어요. 다른 낱말로 찾아보세요.', 'No region matches that search. Try another word.', '一致する市・道がありません。別の言葉でお試しください。', '没有匹配的市·道，请换个词试试'],
    hubSearchClearAria: ['검색 지우기', 'Clear search', '検索をクリア', '清除搜索'],
    startLabel: ['여행 시작하기', 'Start your trip', '旅をはじめる', '开始旅行'],
    hubNamingTitle: ['17개 시·도 별칭', '17 region nicknames', '17市・道のニックネーム', '17个市·道昵称'],
    hubNamingHint: ['누르면 그 시·도가 바로 열립니다', 'Tap to open that region', '押すとその市・道が開きます', '点击即打开该市·道'],
    hubSidoChipsAria: ['17개 시·도 별칭 칩 — 누르면 해당 시·도가 열립니다', 'Region nickname chips — tap to open', '市・道ニックネームチップ — 押すと開きます', '市·道昵称标签 — 点击打开'],
    scrollHint: ['← 옆으로 밀어 더 보기 →', '← Slide for more →', '← 横にスワイプして続き →', '← 左右滑动查看更多 →'],
    secTop6: ['인기 여행지 TOP 6', 'Top 6 popular spots', '人気スポットTOP 6', '热门景点 TOP 6'],
    secMap: ['지도 기반 여행 코스', 'Map-based trip course', '地図ベースの旅コース', '基于地图的旅行路线'],
    secMapSub: ['— 캐릭터 핀을 누르면 동네 장소가 열려요', '— tap a character pin to open its places', '— キャラクターピンを押すと地域の場所が開きます', '— 点击角色标记打开该地区地点'],
    secItin: ['맞춤 일정 · 조건 추천', 'Custom itinerary · conditions', 'おまかせ日程・条件', '定制行程 · 条件推荐'],
    secSearch: ['장소 찾기 · 검색·필터', 'Find places · search & filters', '場所さがし・検索と絞り込み', '查找地点 · 搜索筛选'],
    secList: ['장소 목록', 'Place list', 'スポット一覧', '地点列表'],
    secCalc: ['경비 계산기 · 엔빵', 'Cost calculator · split', '費用計算・割り勘', '费用计算 · AA'],
    secTrust: ['정보 신뢰도 · 7대 검증', 'Trust levels · 7-point check', '信頼度・7つの検証', '可信度 · 7项核验'],
    routeDraw: ['눌러서 동선 그리기', 'Tap to draw a route', '押してルートを描く', '点击绘制路线'],
    routeDrawOn: ['동선 그리는 중 — 핀을 누르세요', 'Drawing route — tap pins', 'ルート作成中 — ピンを押す', '正在绘制路线 — 点击标记'],
    routeDrawHint: ['핀을 순서대로 누르면 동선·시간·거리가 그려집니다 · 마지막 핀을 다시 누르면 빠져요', 'Tap pins in order to draw the route, time and distance · tap the last pin again to remove', 'ピンを順番に押すとルート・時間・距離が描かれます・最後のピンをもう一度押すと外れます', '依次点击标记即可绘制路线、时间与距离 · 再点最后一个标记可移除'],
    routeDrawHintOff: ['「눌러서 동선 그리기」를 누르면 캐릭터 핀·장소 핀을 순서대로 담을 수 있어요', 'Tap “Tap to draw a route” to add character or place pins in order', '「押してルートを描く」を押すとキャラクターピン・場所ピンを順に追加できます', '点击“绘制路线”后可按顺序添加角色标记·地点标记'],
    routeReset: ['동선 초기화', 'Reset route', 'ルート初期化', '重置路线'],
    routeNavAria: ['동선 번호 핀 타임라인', 'Route number pin timeline', 'ルート番号ピンのタイムライン', '路线编号标记时间线'],
    routeSumMap: ['{0} · 약 {1} · {2}곳', '{0} · about {1} · {2} places', '{0}・約{1}・{2}か所', '{0} · 约{1} · {2}处'],
    routeRemoveAria: ['{0} 동선에서 빼기', 'Remove {0} from route', '{0}をルートから外す', '从路线中移除{0}'],
    levelBackAria: ['시·군·구 전체 지도로 돌아가기', 'Back to the all-districts map', '市・郡・区全体の地図に戻る', '返回市区全部地图'],
    mapTitleOverview: ['지도 · {0}개 시·군·구 캐릭터', 'Map · {0} district characters', '地図・{0}市郡区キャラクター', '地图 · {0}个市区角色'],
    mapTitleDistrict: ['지도 · {0} · {1}곳', 'Map · {0} · {1} places', '地図・{0}・{1}か所', '地图 · {0} · {1}处'],
    mapTitlePlaces: ['지도 · {0}곳', 'Map · {0} places', '地図・{0}か所', '地图 · {0}处'],
    districtOpened: ['{0} · {1}곳이 열렸어요', '{0} · {1} places opened', '{0}・{1}か所を開きました', '{0} · 已打开{1}处'],
    districtPinAria: ['{0} — 눌러서 {1}곳 보기', '{0} — tap to view {1} places', '{0} — 押すと{1}か所を見る', '{0} — 点击查看{1}处'],
    districtPinRouteAria: ['{0} — 눌러서 동선에 담기', '{0} — tap to add to route', '{0} — 押してルートに追加', '{0} — 点击加入路线'],
    placePinAria: ['{0} — 눌러서 상세 보기', '{0} — tap to view details', '{0} — 押すと詳細を見る', '{0} — 点击查看详情'],
    placePinRouteAria: ['{0} — 눌러서 동선에 담기', '{0} — tap to add to route', '{0} — 押してルートに追加', '{0} — 点击加入路线'],
    ssOffline: ['❄️ 동절기 (실시간 날씨는 웹에서 표시)', '❄️ Winter (live weather on the web)', '❄️ 冬期（リアルタイム天気はWebで表示）', '❄️ 冬季（实时天气在网页显示）'],
    ssLocHub: ['📍 17개 시·도', '📍 All 17 regions', '📍 17市・道', '📍 17个市·道'],
    ssLocRegion: ['📍 {0} 기준', '📍 Based on {0}', '📍 {0} 基準', '📍 以{0}为准'],
    ssInfoToast: ['날짜·날씨는 현재 기준지(내 위치 또는 시·도 중심)의 Open-Meteo 관측값입니다. 날씨를 불러오지 못하면 동절기로 표시합니다.', 'Date and weather use an Open-Meteo reading for the current reference point (your location or the region center). If weather cannot load, it shows Winter.', '日付・天気は現在の基準地（現在地または市・道の中心）のOpen-Meteo観測値です。取得できない場合は冬期と表示します。', '日期·天气为当前基准地（我的位置或市·道中心）的Open-Meteo观测值。无法获取时显示冬季。'],
    reloadAria: ['새로고침', 'Reload', '更新', '刷新'],
    reloadToast: ['새로고침했어요', 'Refreshed', '更新しました', '已刷新'],
    reloadRegionToast: ['{0} 데이터를 새로 불러왔어요', 'Reloaded {0} data', '{0}のデータを再読み込みしました', '已重新加载{0}数据'],
    menuBtnAria: ['메뉴', 'Menu', 'メニュー', '菜单'],
    wmo0: ['맑음', 'Clear', '晴れ', '晴'],
    wmo1: ['구름 조금', 'Partly cloudy', 'くもり時々晴れ', '多云'],
    wmo2: ['흐림', 'Cloudy', 'くもり', '阴'],
    wmo3: ['안개', 'Fog', '霧', '雾'],
    wmo4: ['이슬비', 'Drizzle', '霧雨', '毛毛雨'],
    wmo5: ['비', 'Rain', '雨', '雨'],
    wmo6: ['눈', 'Snow', '雪', '雪'],
    wmo7: ['소나기', 'Showers', 'にわか雨', '阵雨'],
    wmo8: ['뇌우', 'Thunderstorm', '雷雨', '雷雨'],
    charAria: ['캐릭터', 'Character', 'キャラクター', '角色'],
    /* ── v4h: 외국인 친화 대중교통 가이드 · 거점 대중교통 요약 · 현위치 출발 길찾기 ── */
    transitGuideBtn: ['🚆 대중교통 가이드', '🚆 Transit guide', '🚆 公共交通ガイド', '🚆 公共交通指南'],
    transitGuideText: ['대중교통 가이드', 'Public Transit Guide', '公共交通ガイド', '公共交通指南'],
    transitCardTitle: ['외국인 친화 대중교통 가이드', 'Visitor-friendly transit guide', '外国人にやさしい公共交通ガイド', '外籍游客友好公共交通指南'],
    transitCardDesc: ['공항에서 전국 핵심 도시로 가는 법 · 교통카드·패스 · 공식 예매처 · 한국 대중교통 꿀팁을 한곳에서 확인하세요.', 'Airport-to-city routes, transit cards & passes, official booking sites and Korea transit tips — all in one place.', '空港から全国主要都市への行き方・交通カード・パス・公式予約サイト・韓国公共交通のコツを一か所で。', '从机场前往全国主要城市的方法、交通卡与通票、官方预订网站、韩国公共交通贴士，一站查看。'],
    transitOpenBtn: ['가이드 열기', 'Open guide', 'ガイドを開く', '打开指南'],
    dirTransitLabel: ['🚌 대중교통 길찾기', '🚌 Transit directions', '🚌 公共交通 経路検索', '🚌 公共交通路线'],
    hubGeoNow: ['📍 출발지: 현위치', '📍 Starting from: my location', '📍 出発地：現在地', '📍 出发地：我的位置'],
    hubGeoNeed: ['📍 출발지: 미설정 — 위치를 허용하면 현위치에서 출발해요', '📍 Starting point: not set — allow location to start from here', '📍 出発地：未設定 — 位置を許可すると現在地から出発', '📍 出发地：未设置 — 允许定位后从当前位置出发'],
    hubGeoBtn: ['📍 현위치 다시 잡기', '📍 Re-detect my location', '📍 現在地を再取得', '📍 重新定位'],
    geoApplied: ['현위치를 출발지로 잡았어요 — 길찾기 버튼에 반영했어요', 'Using your location as the starting point — directions updated', '現在地を出発地に設定しました — 経路ボタンに反映', '已设为从当前位置出发 — 路线按钮已更新'],
    hubTransit_ktx: ['🚄 KTX·고속철 — {0} 대표 고속철 거점. 전국 주요 도시로 바로 연결되고, 역에서 지하철·시내버스로 환승돼요.', '🚄 KTX high-speed rail — {0}\'s main high-speed rail hub. Direct links to major cities nationwide, with subway and city bus transfers at the station.', '🚄 KTX・高速鉄道 — {0}の代表高速鉄道拠点。全国主要都市へ直結し、駅で地下鉄・市内バスに乗り換えできます。', '🚄 KTX·高速铁路 — {0}代表高速铁路枢纽。直达全国主要城市，在车站可换乘地铁·市内公交。'],
    hubTransit_rail: ['🚉 기차·전철역 — {0} 대표 철도 거점. 일반 열차와 광역 전철이 정차하고 시내버스·택시로 이어집니다.', '🚉 Rail & metro station — {0}\'s main rail hub. Regional trains and metro stop here, with city bus and taxi connections.', '🚉 鉄道・地下鉄駅 — {0}の代表鉄道拠点。一般列車と広域電鉄が停車し、市内バス・タクシーにつながります。', '🚉 火车·地铁站 — {0}代表铁路枢纽。普通列车与广域地铁停靠，可换乘市内公交·出租车。'],
    hubTransit_bus: ['🚌 버스터미널 — {0} 대표 고속·시외버스 거점. 시내버스·택시 환승이 바로 가능해요.', '🚌 Bus terminal — {0}\'s main express & intercity bus hub. City buses and taxis connect right outside.', '🚌 バスターミナル — {0}の代表高速・市外バス拠点。市内バス・タクシーへの乗り換えがすぐできます。', '🚌 客运站 — {0}代表高速·城际巴士枢纽。可直接换乘市内公交·出租车。'],
    hubTransit_air: ['✈️ 공항 — {0}의 관문 공항. 공항철도(AREX)·공항버스·택시로 시내와 연결돼요.', '✈️ Airport — {0}\'s gateway airport, linked to the city by AREX airport rail, airport buses and taxis.', '✈️ 空港 — {0}の玄関口。空港鉄道（AREX）・空港バス・タクシーで市内とつながります。', '✈️ 机场 — {0}的门户机场。通过机场铁路(AREX)·机场巴士·出租车连接市区。'],
    hubTransit_ferry: ['⛴️ 여객선터미널 — {0}의 섬·연안 노선 거점. 운항 여부는 기상에 따라 달라질 수 있어요.', '⛴️ Ferry terminal — {0}\'s island and coastal ferry hub. Sailing schedules may change with weather.', '⛴️ 旅客船ターミナル — {0}の島・沿岸航路の拠点。運航は天候により変わることがあります。', '⛴️ 客运码头 — {0}的岛屿·沿海航线枢纽。是否通航可能随天气变化。'],
    hubTransitNote: ['⏱ 실시간 운임·시간표는 공식 예매처에서 확인 · 실시간 도착·환승 정보 API는 3.0 예정', '⏱ Live fares & timetables: confirm at official booking sites · Real-time arrival/transfer API planned for 3.0', '⏱ リアルタイム運賃・時刻表は公式予約サイトで確認・リアルタイム到着・乗換APIは3.0予定', '⏱ 实时票价·时刻表请在官方预订网站确认 · 实时到站·换乘 API 计划于 3.0 推出'],
    bookKtx: ['KTX 예매 · KORAIL ↗', 'Book KTX · KORAIL ↗', 'KTX予約・KORAIL ↗', '预订 KTX · KORAIL ↗'],
    bookRail: ['기차 예매 · KORAIL ↗', 'Book trains · KORAIL ↗', '列車予約・KORAIL ↗', '预订列车 · KORAIL ↗'],
    bookBus: ['고속버스 예매 · KOBUS ↗', 'Book express bus · KOBUS ↗', '高速バス予約・KOBUS ↗', '预订高速巴士 · KOBUS ↗'],
    bookAir: ['공항 정보 · 한국공항공사 ↗', 'Airport info · Korea Airports Corp. ↗', '空港情報・韓国空港公社 ↗', '机场信息 · 韩国机场公社 ↗'],
    bookAirIcn: ['인천공항 안내 ↗', 'Incheon Airport info ↗', '仁川空港案内 ↗', '仁川机场指南 ↗'],
    bookFerry: ['여객선 예매 · KSA ↗', 'Book ferry · KSA ↗', '旅客船予約・KSA ↗', '预订客轮 · KSA ↗'],
    /* ── v4i: ① 여행 혜택 및 업체 제휴 · ② 거리 4단계 상태 · ③ 이동 수단 3종 · ④ 다국어 보강 ── */
    benefitsTitle: ['여행 혜택 및 업체 제휴', 'Travel benefits & business partnerships', '旅行特典・提携', '旅行优惠·商家合作'],
    benefitsKicker: ['여행 혜택 및 업체 제휴', 'Travel benefits & partners', '旅行特典・提携', '旅行优惠·商家合作'],
    benefitsSubHub: ['지역 업체 제휴 혜택과 입점 문의를 한곳에서 확인하세요. 아직 준비 중인 기능은 정직하게 표시합니다.', 'Check local partnership benefits and business listing inquiries in one place. Features not ready yet are marked honestly.', '地域の提携特典と掲載のお問い合わせを一か所で。まだ準備中の機能は正直に表示します。', '在这里查看地区商家合作优惠与入驻咨询，尚未准备好的功能如实标注。'],
    benefitsSubRegion: ['이 지역의 업체 입점·제휴 문의와 여행 혜택을 모았습니다. 준비 중인 기능은 개발 예정으로 표시합니다.', 'Business listing and partnership inquiries for this region, plus travel benefits. Features in preparation are marked as planned.', 'この地域の掲載・提携のお問い合わせと旅行特典をまとめました。準備中の機能は開発予定と表示します。', '汇总本地区商家入驻·合作咨询与旅行优惠，筹备中的功能标注为开发计划。'],
    benefitsOpen: ['펼치기', 'Show', '開く', '展开'],
    benefitsClose: ['접기', 'Hide', '閉じる', '收起'],
    benefitPartnerT: ['업체 입점·제휴 신청', 'Business listing & partnership', '掲載・提携のお申し込み', '商家入驻·合作申请'],
    benefitPartnerD: ['식당·숙소·체험 업체의 입점·광고·제휴 문의를 바로 접수합니다.', 'Submit listing, advertising or partnership inquiries for restaurants, stays and activities.', '飲食店・宿泊・体験施設の掲載・広告・提携のお問い合わせをすぐ受け付けます。', '直接受理餐厅·住宿·体验商家的入驻·广告·合作咨询。'],
    benefitTransitT: ['대중교통 가이드 · 교통패스', 'Public transit guide · passes', '公共交通ガイド・交通パス', '公共交通指南·交通通票'],
    benefitTransitD: ['공항에서 전국 도시로 가는 법, 교통카드·패스, 공식 예매처를 확인하세요.', 'Airport-to-city routes, transit cards & passes and official booking sites.', '空港から全国主要都市への行き方、交通カード・パス、公式予約サイトをご確認ください。', '查看从机场前往全国各城市的方法、交通卡与通票、官方预订网站。'],
    benefitStayT: ['숙소·체험 제휴 예약', 'Partner stay & activity booking', '宿泊・体験の提携予約', '住宿·体验合作预订'],
    benefitStayD: ['제휴 숙소·체험 실시간 예약은 개발 예정입니다. 지금은 장소 카드의 예약·문의 확인 링크를 이용하세요.', 'Live booking for partner stays and activities is planned. For now, use the reserve/inquire links on place cards.', '提携宿泊・体験のリアルタイム予約は開発予定です。現在はスポットカードの予約・お問い合わせリンクをご利用ください。', '合作住宿·体验实时预订开发中。目前请使用地点卡片上的预订·咨询链接。'],
    benefitCouponT: ['지역 제휴 혜택·쿠폰', 'Local partner benefits & coupons', '地域提携特典・クーポン', '地区合作优惠·优惠券'],
    benefitCouponD: ['지역 업체 제휴 할인·쿠폰 발급은 준비 중입니다.', 'Partner discounts and coupon issuance are coming soon.', '地域店舗の提携割引・クーポン発行は準備中です。', '地区商家合作折扣与优惠券发放正在筹备中。'],
    benefitCalcT: ['여행 경비 계산기 · 내 동선', 'Trip cost calculator · my route', '旅行費用計算・マイコース', '旅行费用计算·我的路线'],
    benefitCalcD: ['유류비·숙박·식비를 엔빵까지 계산하고, 지도에서 동선을 담으세요.', 'Split fuel, lodging and meals, and build a route on the map.', 'ガソリン代・宿泊・食事代の割り勘計算と、地図でのコース作成。', '计算油费·住宿·餐费并AA分摊，在地图上规划路线。'],
    benefitStayListT: ['숙소·예약 장소 보기', 'Browse stays & booking places', '宿泊・予約スポットを見る', '查看住宿·预订地点'],
    benefitStayListD: ['이 지역의 숙소와 예약·문의 링크가 있는 장소를 모아 봅니다.', 'Show stays in this region with reserve/inquire links.', 'この地域の宿泊と予約・お問い合わせリンクがあるスポットを集めて表示します。', '汇总本地区带预订·咨询链接的住宿与地点。'],
    benefitBadgeLive: ['운영 중', 'Live', '運営中', '运营中'],
    benefitBadgeSoon: ['개발 예정', 'Planned', '開発予定', '开发计划'],
    benefitBadgePrep: ['준비 중', 'Coming soon', '準備中', '筹备中'],
    benefitsNote: ['※ 정식 제휴 예약·쿠폰 발급은 준비 중입니다. 현재 운영 중인 기능은 업체 입점·제휴 문의 접수, 공식 예매처·길찾기 안내, 경비 계산기입니다.', 'Note: formal partner booking and coupons are in preparation. Live now: business listing/partnership inquiries, official booking & directions links, and the cost calculator.', '※ 正式な提携予約・クーポン発行は準備中です。現在運営中の機能は、掲載・提携のお問い合わせ受付、公式予約サイト・経路案内、費用計算です。', '※ 正式合作预订与优惠券发放正在筹备中。目前运营中的功能：商家入驻·合作咨询受理、官方预订网站与路线指引、费用计算器。'],
    benefitsToastSoon: ['준비 중인 기능이에요 — 개발 예정입니다.', 'This feature is coming soon — planned for a later release.', '準備中の機能です — 開発予定です。', '该功能正在筹备中 — 计划后续开发。'],
    tmodeTitle: ['이동 수단', 'Transport mode', '移動手段', '交通方式'],
    tmodeNow: ['{0} 기준', '{0} basis', '{0} 基準', '以{0}为准'],
    tmodeCar: ['🚗 자가용', '🚗 By car', '🚗 自家用車', '🚗 自驾'],
    tmodeBus: ['🚌 대중교통', '🚌 Public transit', '🚌 公共交通', '🚌 公共交通'],
    tmodeWalk: ['🚶 도보', '🚶 Walking', '🚶 徒歩', '🚶 步行'],
    tmodeTarget_car: ['🚗 자가용 — 직선거리×도로계수 1.3 추정 (실시간 교통 미반영) · 길찾기는 자가용 경로로 연결', '🚗 By car — straight-line × 1.3 road factor estimate (no live traffic) · directions open driving routes', '🚗 自家用車 — 直線距離×道路係数1.3の推定（リアルタイム交通未反映）・経路は車ルート', '🚗 自驾 — 直线距离×道路系数1.3估算（不含实时路况）· 路线按驾车模式打开'],
    tmodeTarget_bus: ['🚌 대중교통 — 배차·환승 미반영 추정 · 길찾기는 대중교통 경로로 연결', '🚌 Public transit — estimate without timetables or transfers · directions open transit routes', '🚌 公共交通 — 時刻表・乗換未反映の推定・経路は公共交通ルート', '🚌 公共交通 — 未计入班次与换乘的估算 · 路线按公共交通模式打开'],
    tmodeTarget_walk: ['🚶 도보 — 시속 4.2km/h 기준 추정 · 길찾기는 도보 경로로 연결', '🚶 Walking — estimated at 4.2 km/h · directions open walking routes', '🚶 徒歩 — 時速4.2km/h基準の推定・経路は徒歩ルート', '🚶 步行 — 按时速4.2公里估算 · 路线按步行模式打开'],
    tmodeLiveNote: ['🚌 대중교통: 실시간 환승·배차 간격은 3.0 API 연동 예정 (길찾기 앱에서 실시간 확인)', '🚌 Public transit: live transfers and headways are planned for the 3.0 API (check live times in a maps app)', '🚌 公共交通：リアルタイムの乗換・運転間隔は3.0 API連携予定（地図アプリで最新情報を確認）', '🚌 公共交通：实时换乘·发车间隔计划于3.0 API接入（请在地图应用中实时确认）'],
    tmodeWalkNote: ['🚶 도보 시간은 시속 4.2km/h 기준 추정입니다 · 실제 도로·경사·신호에 따라 달라질 수 있어요.', '🚶 Walking times are estimated at 4.2 km/h · actual roads, slopes and signals may change them.', '🚶 徒歩時間は時速4.2km/h基準の推定です・実際の道路・坂・信号により変わることがあります。', '🚶 步行时间按时速4.2公里估算 · 实际道路·坡度·信号可能有所不同。'],
    tmodeCarNote: ['🚗 자가용 시간은 직선거리×도로계수 기준 추정입니다 · 실시간 교통 미반영', '🚗 Driving times are straight-line × road-factor estimates · live traffic not included', '🚗 車の時間は直線距離×道路係数基準の推定です・リアルタイム交通未反映', '🚗 自驾时间按直线距离×道路系数估算 · 不含实时路况'],
    tmodeGeoBtn: ['📍 현위치 다시 잡기', '📍 Re-detect my location', '📍 現在地を再取得', '📍 重新定位'],
    dirModeLabel_car: ['🚗 자가용 길찾기', '🚗 Driving directions', '🚗 自家用車 経路検索', '🚗 自驾路线'],
    dirModeLabel_bus: ['🚌 대중교통 길찾기', '🚌 Transit directions', '🚌 公共交通 経路検索', '🚌 公共交通路线'],
    dirModeLabel_walk: ['🚶 도보 길찾기', '🚶 Walking directions', '🚶 徒歩 経路検索', '🚶 步行路线'],
    dirAriaTpl: ['{0} {1} 길찾기', '{1} directions · {0}', '{0} {1} 経路検索', '{0} {1} 路线'],
    routeSourceBus: ['출처: 대중교통 기준 직선거리×1.4 추정 (실시간 배차·환승 미반영) · 실시간 환승·배차 간격은 3.0 API 연동 예정 (길찾기 앱에서 실시간 확인)', 'Source: straight-line × 1.4 estimate for public transit (timetables and transfers not included) · live transfers and headways are planned for the 3.0 API (check live times in a maps app)', '出典：公共交通基準の直線距離×1.4推定（時刻表・乗換未反映）・リアルタイムの乗換・運転間隔は3.0 API連携予定（地図アプリで最新情報を確認）', '来源：公共交通基准直线距离×1.4估算（不含班次与换乘）· 实时换乘·发车间隔计划于3.0 API接入（请在地图应用中实时确认）'],
    routeSourceWalk: ['출처: 도보 기준 직선거리×1.15 · 시속 4.2km/h 추정 (실제 도로·경사·신호 미반영)', 'Source: straight-line × 1.15 walking estimate at 4.2 km/h (actual roads, slopes and signals not included)', '出典：徒歩基準の直線距離×1.15・時速4.2km/h推定（実際の道路・坂・信号未反映）', '来源：步行基准直线距离×1.15 · 时速4.2公里估算（不含实际道路·坡度·信号）'],
    etaUnset: ['내 위치 설정 후 거리 확인', 'Set your location to see distance', '現在地を設定すると距離を確認できます', '设置我的位置后查看距离'],
    etaPending: ['이동거리 계산 중', 'Calculating travel distance', '移動距離を計算中', '正在计算移动距离'],
    etaFail: ['거리 정보를 확인할 수 없습니다.', 'Distance information is unavailable.', '距離情報を確認できません。', '无法确认距离信息。'],
    etaGeoName: ['현재 위치', 'your location', '現在地', '当前位置'],
    etaDoneFrom: ['📍 {0}에서 약 {1}km', '📍 About {1} km from {0}', '📍 {0}から約{1}km', '📍 距{0}约{1}公里'],
    etaSubTpl: ['{0} · {1} · {2}', '{0} · {1} · {2}', '{0} · {1} · {2}', '{0} · {1} · {2}'],
    etaCarMin: ['🚗 약 {0} · 추정', '🚗 about {0} · est.', '🚗 約{0}・推定', '🚗 约{0} · 估算'],
    etaBusMin: ['🚌 약 {0} · 추정', '🚌 about {0} · est.', '🚌 約{0}・推定', '🚌 约{0} · 估算'],
    etaWalkMin: ['🚶 약 {0} · 추정', '🚶 about {0} · est.', '🚶 約{0}・推定', '🚶 约{0} · 估算'],
    etaTitleTpl: ['{0} → {1} · 직선거리×도로계수 추정 (실시간 교통 미반영)', '{0} → {1} · straight-line × road-factor estimate (live traffic not included)', '{0} → {1}・直線距離×道路係数の推定（リアルタイム交通未反映）', '{0} → {1} · 直线距离×道路系数估算（不含实时路况）'],
    /* v4i: 접근성(aria/title/placeholder) 보강 키 */
    themeToDark: ['다크 모드로', 'Switch to dark mode', 'ダークモードに', '切换到深色模式'],
    themeToDarkT: ['다크 모드', 'Dark mode', 'ダークモード', '深色模式'],
    themeToLight: ['라이트 모드로', 'Switch to light mode', 'ライトモードに', '切换到浅色模式'],
    themeToLightT: ['라이트 모드', 'Light mode', 'ライトモード', '浅色模式'],
    langBtnAriaKo: ['언어 바꾸기 (한국어/English/日本語/中文)', 'Change language', '言語を変更', '切换语言'],
    hubSearchAria: ['시·도 검색', 'Search regions', '市・道を検索', '搜索市·道'],
    searchClearAria: ['검색 지우기', 'Clear search', '検索をクリア', '清除搜索'],
    groupTabsAria: ['권역', 'Region groups', '圏域', '区域'],
    sidoQuickAria: ['시·도 바로가기', 'Quick region links', '市・道ショートカット', '市·道快捷入口'],
    catTilesAria: ['카테고리 바로가기', 'Category shortcuts', 'カテゴリーショートカット', '分类快捷入口'],
    sortAria: ['정렬', 'Sort', '並び替え', '排序'],
    districtChipsAria: ['지역(시군구)', 'Districts', '地域（市郡区）', '地区(市区)'],
    distChipsAria: ['거리 필터', 'Distance filter', '距離フィルター', '距离筛选'],
    catChipsAria: ['카테고리', 'Category', 'カテゴリー', '分类'],
    petChipsAria: ['반려견 필터', 'Pet filter', 'ペットフィルター', '宠物筛选'],
    mapZoomInAria: ['확대', 'Zoom in', '拡大', '放大'],
    mapZoomOutAria: ['축소', 'Zoom out', '縮小', '缩小'],
    mapResetAria: ['지도 초기화', 'Reset map', '地図をリセット', '重置地图'],
    itinModeAria: ['일정 모드', 'Itinerary mode', '日程モード', '行程模式'],
    dhcTabsAria: ['소속 카테고리 필터', 'Category filter for this district', '所属カテゴリー絞り込み', '所属分类筛选'],
    tabbarAria: ['하단 메뉴', 'Bottom menu', '下部メニュー', '底部菜单'],
    toTopAria: ['맨 위로', 'Back to top', 'トップへ', '回到顶部'],
    adminPwAria: ['관리자 비밀번호', 'Admin password', '管理者パスワード', '管理员密码'],
    adminWebhookAria: ['웹훅 URL', 'Webhook URL', 'ウェブフックURL', 'Webhook地址'],
    dStartAria: ['출발 시각 직접 선택', 'Pick departure time', '出発時刻を直接選択', '直接选择出发时间'],
    pKindPh: ['숙소·맛집·카페·체험', 'Stay · restaurant · café · activity', '宿泊・飲食・カフェ・体験', '住宿·餐饮·咖啡·体验'],
    pProductPh: ['입점·추천 노출·배너·축제 홍보', 'Listing · featured placement · banner · festival promo', '掲載・おすすめ表示・バナー・祭りPR', '入驻·推荐展示·横幅·节庆宣传'],
    sidoCardAria: ['{0} · {1}', '{0} · {1}', '{0} · {1}', '{0} · {1}'],
    modalCloseAria: ['닫기', 'Close', '閉じる', '关闭']
  };
  function t(key) {
    var row = T[key];
    var a = Array.prototype.slice.call(arguments, 1);
    var s = row ? row[LIDX[STATE.lang] || 0] : key;
    return String(s).replace(/\{(\d+)\}/g, function (_, i) { return a[+i] != null ? a[+i] : ''; });
  }

  /* ═══════════ v4h: 외국인 친화 대중교통 가이드 · 거점 대중교통 요약 · 현위치 출발 길찾기 ═══════════ */

  /* 거점 유형별 대중교통 요약 키 · 공식 예매처 링크 (모두 공개 공식 사이트) */
  var HUB_TRANSIT = {
    ktx: { sum: 'hubTransit_ktx', book: 'bookKtx', url: 'https://www.letskorail.com/' },
    rail: { sum: 'hubTransit_rail', book: 'bookRail', url: 'https://www.letskorail.com/' },
    bus: { sum: 'hubTransit_bus', book: 'bookBus', url: 'https://www.kobus.co.kr/' },
    air: { sum: 'hubTransit_air', book: 'bookAir', url: 'https://www.airport.co.kr/' },
    ferry: { sum: 'hubTransit_ferry', book: 'bookFerry', url: 'https://island.theksa.co.kr/' }
  };
  function hubBookInfo(hub, kind) {
    var tr = HUB_TRANSIT[kind] || HUB_TRANSIT.bus;
    var nm = String((hub && hub.name) || '');
    if (kind === 'air' && (nm.indexOf('인천') >= 0 || /incheon/i.test(nm))) return { key: 'bookAirIcn', url: 'https://www.airport.kr/ap/en/index.do' };
    return { key: tr.book, url: tr.url };
  }

  /* 대중교통 가이드 콘텐츠 — KO / EN / JA / ZH 완역 (EN·JA·ZH 에는 한글 0) */
  var TRANSIT_GUIDE = {
    ko: {
      sub: '외국인 여행자를 위한 한국 대중교통 한눈에 보기 — 공항에서 전국 도시로, 교통카드·패스, 공식 예매처, 이용 팁.',
      badgeOk: '✅ 공식 예매·길찾기 연동 운영 중',
      badgeSoon: '⏳ 실시간 버스·지하철 도착시간·환승 API는 3.0 예정',
      note: '실시간 운임·시간표는 공식 예매처에서 확인하세요. 아래 링크는 각 기관의 공식 사이트입니다.',
      s1: '✈️ 공항 → 전국 핵심 도시',
      air: [
        { t: '인천공항(ICN) → 서울', d: '공항철도 AREX(직통·일반) · 공항버스', lk: 'AREX', u: 'https://www.arex.or.kr/' },
        { t: '인천·김포공항 → 부산·경주·대구', d: 'KTX — 서울역·수서역 등에서 연결', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '인천·김포공항 → 강릉', d: 'KTX-이음 — 서울역·청량리에서 출발', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '인천·김포공항 → 전주', d: '공항버스 · KTX', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '김포공항(GMP) → 제주', d: '국내선 항공 (김포 → 제주)', lk: '한국공항공사', u: 'https://www.airport.co.kr/' }
      ],
      airNote: '정확한 운임·소요시간·시간표는 공식 예매처·운항사에서 확인하세요.',
      s2: '💳 교통카드 · 외국인 패스',
      cards: [
        { t: 'T-money', d: '전국 지하철·버스 공용 교통카드. 편의점·역에서 구매·충전.', lk: 'T-money', u: 'https://www.tmoney.co.kr/' },
        { t: 'WOWPASS', d: '외국인 여행자용 선불 결제카드 + T-money 교통 기능. 역·호텔·편의점 발급기.', lk: 'WOWPASS', u: 'https://www.wowpass.io/en/' },
        { t: '기후동행카드 (서울)', d: '서울 지하철·버스 무제한 단기권(1·2·3·5·7일). 외국인도 구매 가능.', lk: '서울시 안내', u: 'https://world.seoul.go.kr/policy/transportation/climate-card/' },
        { t: 'KORAIL Pass', d: '외국인 전용 한국 철도 패스. KORAIL 영문 사이트에서 구매·예약.', lk: 'KORAIL Pass', u: 'https://www.korail.com/global/eng/ticket/korailPass' }
      ],
      s3: '🎫 공식 예매 · 택시 호출',
      links: [
        { lk: 'KORAIL (Let\'s Korail · 영문 지원)', u: 'https://www.letskorail.com/' },
        { lk: 'SRT', u: 'https://etk.srail.co.kr/main.do' },
        { lk: '고속버스 KOBUS', u: 'https://www.kobus.co.kr/' },
        { lk: '시외버스 · 티머니', u: 'https://www.tmoney.co.kr/' },
        { lk: '카카오 T 택시', u: 'https://www.kakaomobility.com/' },
        { lk: 'Uber 한국', u: 'https://www.uber.com/kr/en/' },
        { lk: '여객선 예매 · KSA', u: 'https://island.theksa.co.kr/' }
      ],
      s4: '💡 한국 대중교통 이용 팁',
      tips: [
        { t: '승·하차 태그', d: '버스·지하철 모두 탈 때와 내릴 때 카드를 태그해야 환승 할인을 받을 수 있어요.' },
        { t: '현금 없는 버스', d: '버스는 보통 거스름돈을 주지 않아요. T-money 등 교통카드를 준비하세요.' },
        { t: '길찾기 앱', d: '한국 대중교통 경로는 네이버·카카오 지도가 더 정확해요. Google Maps는 영문 UI라 외국인에게 편해요 — 세 가지 길찾기 버튼을 모두 제공합니다.' },
        { t: '승강장 확인', d: '지하철은 행선지 방향을, 버스는 노선번호와 정류장명을 확인하고 타세요.' }
      ],
      foot: '거점 카드와 장소 상세의 네이버·카카오·Google 버튼은 선택한 이동 수단(🚗 자가용·🚌 대중교통·🚶 도보) 길찾기로 연결돼요. 위치를 허용하면 현위치에서 출발합니다.'
    },
    en: {
      sub: 'Korea public transit at a glance for international travelers — airports to cities nationwide, transit cards & passes, official booking, and tips.',
      badgeOk: '✅ Official booking & directions links active',
      badgeSoon: '⏳ Real-time bus/subway arrivals & transfers: API planned for 3.0',
      note: 'Live fares and timetables are confirmed at the official booking sites. Links below go to each operator\'s official site.',
      s1: '✈️ Airport → key cities nationwide',
      air: [
        { t: 'Incheon Airport (ICN) → Seoul', d: 'Airport Railroad AREX (Express · All-stop) · Airport bus', lk: 'AREX', u: 'https://www.arex.or.kr/' },
        { t: 'Incheon / Gimpo Airport → Busan · Gyeongju · Daegu', d: 'KTX high-speed rail via Seoul Station · Suseo Station', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: 'Incheon / Gimpo Airport → Gangneung', d: 'KTX-Eum from Seoul Station · Cheongnyangni', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: 'Incheon / Gimpo Airport → Jeonju', d: 'Airport bus · KTX', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: 'Gimpo Airport (GMP) → Jeju', d: 'Domestic flight (GMP → CJU)', lk: 'Korea Airports Corp.', u: 'https://www.airport.co.kr/' }
      ],
      airNote: 'Exact fares, travel times and timetables are confirmed at official booking sites and carriers.',
      s2: '💳 Transit cards · visitor passes',
      cards: [
        { t: 'T-money', d: 'Nationwide subway & bus card. Buy and top up at convenience stores and stations.', lk: 'T-money', u: 'https://www.tmoney.co.kr/' },
        { t: 'WOWPASS', d: 'Prepaid payment card for visitors with integrated T-money transit. Issue at machines in stations, hotels and convenience stores.', lk: 'WOWPASS', u: 'https://www.wowpass.io/en/' },
        { t: 'Climate Card (Seoul)', d: 'Unlimited Seoul subway & bus short-term pass (1·2·3·5·7 days). Available to foreign visitors too.', lk: 'Seoul info', u: 'https://world.seoul.go.kr/policy/transportation/climate-card/' },
        { t: 'KORAIL Pass', d: 'Rail pass for international visitors. Buy and reserve on KORAIL\'s English site.', lk: 'KORAIL Pass', u: 'https://www.korail.com/global/eng/ticket/korailPass' }
      ],
      s3: '🎫 Official booking · taxi hailing',
      links: [
        { lk: 'KORAIL (Let\'s Korail · English)', u: 'https://www.letskorail.com/' },
        { lk: 'SRT', u: 'https://etk.srail.co.kr/main.do' },
        { lk: 'Express buses · KOBUS', u: 'https://www.kobus.co.kr/' },
        { lk: 'Intercity buses · Tmoney', u: 'https://www.tmoney.co.kr/' },
        { lk: 'Kakao T taxi', u: 'https://www.kakaomobility.com/' },
        { lk: 'Uber Korea', u: 'https://www.uber.com/kr/en/' },
        { lk: 'Ferry tickets · KSA', u: 'https://island.theksa.co.kr/' }
      ],
      s4: '💡 Korea transit tips',
      tips: [
        { t: 'Tap in & out', d: 'Tag your card when boarding AND getting off buses and subways to get transfer discounts.' },
        { t: 'Cashless buses', d: 'Buses usually give no change. Prepare a T-money transit card.' },
        { t: 'Route apps', d: 'Naver Map and Kakao Map are stronger for Korean transit routes; Google Maps has an English UI and is familiar to visitors — all three direction buttons are provided.' },
        { t: 'Check platform & stop', d: 'Check the subway direction and the bus route number and stop name before boarding.' }
      ],
      foot: 'Naver, Kakao and Google buttons on hub cards and place details open directions for the selected mode (🚗 car · 🚌 transit · 🚶 walk). Allow location to start from your current position.'
    },
    ja: {
      sub: '外国人旅行者のための韓国公共交通早わかり — 空港から全国主要都市へ、交通カード・パス、公式予約サイト、利用のコツ。',
      badgeOk: '✅ 公式予約・経路検索リンク 稼働中',
      badgeSoon: '⏳ バス・地下鉄のリアルタイム到着・乗換APIは3.0で予定',
      note: 'リアルタイムの運賃・時刻表は公式予約サイトでご確認ください。下記リンクは各事業者の公式サイトです。',
      s1: '✈️ 空港 → 全国主要都市',
      air: [
        { t: '仁川空港(ICN) → ソウル', d: '空港鉄道 AREX（直通・各駅停車）・ 空港バス', lk: 'AREX', u: 'https://www.arex.or.kr/' },
        { t: '仁川・金浦空港 → 釜山・慶州・大邱', d: 'KTX（ソウル駅・水西駅などから）', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '仁川・金浦空港 → 江陵', d: 'KTX-イウム（ソウル駅・清凉里）', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '仁川・金浦空港 → 全州', d: '空港バス ・ KTX', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '金浦空港(GMP) → 済州', d: '国内線（GMP→CJU）', lk: '韓国空港公社', u: 'https://www.airport.co.kr/' }
      ],
      airNote: '正確な運賃・所要時間・時刻表は公式予約サイト・運航会社でご確認ください。',
      s2: '💳 交通カード・外国人パス',
      cards: [
        { t: 'T-money', d: '全国の地下鉄・バス共通交通カード。コンビニや駅で購入・チャージ。', lk: 'T-money', u: 'https://www.tmoney.co.kr/' },
        { t: 'WOWPASS', d: '外国人旅行者向けプリペイド決済カード + T-money交通機能。駅・ホテル・コンビニの発券機で発行。', lk: 'WOWPASS', u: 'https://www.wowpass.io/en/' },
        { t: '気候同行カード（ソウル）', d: 'ソウルの地下鉄・バス乗り放題の短期券（1・2・3・5・7日）。外国人も購入可能。', lk: 'ソウル市案内', u: 'https://world.seoul.go.kr/policy/transportation/climate-card/' },
        { t: 'KORAIL Pass', d: '外国人専用の韓国鉄道パス。KORAIL英語サイトで購入・予約。', lk: 'KORAIL Pass', u: 'https://www.korail.com/global/eng/ticket/korailPass' }
      ],
      s3: '🎫 公式予約・タクシー配車',
      links: [
        { lk: 'KORAIL（Let\'s Korail・英語対応）', u: 'https://www.letskorail.com/' },
        { lk: 'SRT', u: 'https://etk.srail.co.kr/main.do' },
        { lk: '高速バス・KOBUS', u: 'https://www.kobus.co.kr/' },
        { lk: '市外バス・Tmoney', u: 'https://www.tmoney.co.kr/' },
        { lk: 'Kakao T タクシー', u: 'https://www.kakaomobility.com/' },
        { lk: 'Uber 韓国', u: 'https://www.uber.com/kr/en/' },
        { lk: '旅客船予約・KSA', u: 'https://island.theksa.co.kr/' }
      ],
      s4: '💡 韓国公共交通のコツ',
      tips: [
        { t: '乗車・降車タッチ', d: 'バス・地下鉄とも乗るときも降りるときもカードをタッチすると乗換割引が受けられます。' },
        { t: '現金なしバス', d: 'バスは通常おつりを出しません。T-moneyなどの交通カードを用意しましょう。' },
        { t: '経路アプリ', d: '韓国の公共交通ルートはNaver・Kakao地図がより正確です。Google Mapsは英語UIで外国人に便利 — 3つの経路ボタンを用意しています。' },
        { t: 'ホーム・停留所確認', d: '地下鉄は行き先の方向、バスは路線番号と停留所名を確認してから乗車しましょう。' }
      ],
      foot: '拠点カードとスポット詳細のNaver・Kakao・Googleボタンは、選択した移動手段（🚗 自家用車・🚌 公共交通・🚶 徒歩）の経路検索につながります。位置情報を許可すると現在地から出発します。'
    },
    zh: {
      sub: '为外国游客准备的韩国公共交通速览 — 从机场到全国主要城市、交通卡与通票、官方预订网站、乘车贴士。',
      badgeOk: '✅ 官方预订·路线链接运行中',
      badgeSoon: '⏳ 实时公交·地铁到站及换乘 API 计划于 3.0 推出',
      note: '实时票价与时刻表请在官方预订网站确认。以下链接均为各运营方的官方网站。',
      s1: '✈️ 机场 → 全国主要城市',
      air: [
        { t: '仁川机场(ICN) → 首尔', d: '机场铁路 AREX（直达·普通）· 机场巴士', lk: 'AREX', u: 'https://www.arex.or.kr/' },
        { t: '仁川·金浦机场 → 釜山·庆州·大邱', d: 'KTX（从首尔站·水西站等出发）', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '仁川·金浦机场 → 江陵', d: 'KTX-Eum（首尔站·清凉里）', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '仁川·金浦机场 → 全州', d: '机场巴士 · KTX', lk: 'KORAIL', u: 'https://www.letskorail.com/' },
        { t: '金浦机场(GMP) → 济州', d: '国内航班（GMP→CJU）', lk: '韩国机场公社', u: 'https://www.airport.co.kr/' }
      ],
      airNote: '准确票价、所需时间与时刻表请在官方预订网站或航空公司确认。',
      s2: '💳 交通卡 · 外国人通票',
      cards: [
        { t: 'T-money', d: '全国地铁·公交通用交通卡。在便利店或车站购买、充值。', lk: 'T-money', u: 'https://www.tmoney.co.kr/' },
        { t: 'WOWPASS', d: '面向外国游客的预付支付卡 + T-money 交通功能。可在车站、酒店、便利店的发卡机办理。', lk: 'WOWPASS', u: 'https://www.wowpass.io/en/' },
        { t: '气候同行卡（首尔）', d: '首尔地铁·公交无限次短期票（1·2·3·5·7日）。外国游客也可购买。', lk: '首尔市指南', u: 'https://world.seoul.go.kr/policy/transportation/climate-card/' },
        { t: 'KORAIL Pass', d: '外国人专用韩国铁路通票。在 KORAIL 英文网站购买、预约。', lk: 'KORAIL Pass', u: 'https://www.korail.com/global/eng/ticket/korailPass' }
      ],
      s3: '🎫 官方预订 · 打车',
      links: [
        { lk: 'KORAIL（Let\'s Korail·支持英文）', u: 'https://www.letskorail.com/' },
        { lk: 'SRT', u: 'https://etk.srail.co.kr/main.do' },
        { lk: '高速巴士·KOBUS', u: 'https://www.kobus.co.kr/' },
        { lk: '城际巴士·Tmoney', u: 'https://www.tmoney.co.kr/' },
        { lk: 'Kakao T 出租车', u: 'https://www.kakaomobility.com/' },
        { lk: 'Uber 韩国', u: 'https://www.uber.com/kr/en/' },
        { lk: '客轮预订·KSA', u: 'https://island.theksa.co.kr/' }
      ],
      s4: '💡 韩国公共交通贴士',
      tips: [
        { t: '上下车刷卡', d: '公交、地铁上下车都要刷卡，才能享受换乘优惠。' },
        { t: '无现金公交', d: '公交通常不找零。请准备 T-money 等交通卡。' },
        { t: '路线应用', d: '韩国公交地铁路线用 Naver·Kakao 地图更准确；Google Maps 为英文界面，外国游客更熟悉 — 我们三种路线按钮都已提供。' },
        { t: '确认站台', d: '地铁请确认方向（终点方向），公交请确认线路号与站名后再上车。' }
      ],
      foot: '枢纽卡片与地点详情中的 Naver·Kakao·Google 按钮会按所选出行方式（🚗 自驾·🚌 公共交通·🚶 步行）打开路线。允许定位后将从当前位置出发。'
    }
  };

  function renderTransitGuide() {
    var body = $('#transitBody'); if (!body) return;
    var g = TRANSIT_GUIDE[STATE.lang] || TRANSIT_GUIDE.ko;
    var html = '<p class="tg-sub">' + esc(g.sub) + '</p>' +
      '<div class="tg-badges"><span class="tg-badge ok">' + esc(g.badgeOk) + '</span><span class="tg-badge soon">' + esc(g.badgeSoon) + '</span></div>' +
      '<p class="tg-note">' + esc(g.note) + '</p>' +
      '<section class="tg-sec"><h3>' + esc(g.s1) + '</h3><ul class="tg-list">' +
      g.air.map(function (r) {
        return '<li><div class="tg-row-tx"><b>' + esc(r.t) + '</b><span>' + esc(r.d) + '</span></div>' +
          '<a class="tg-a" href="' + esc(r.u) + '" target="_blank" rel="noopener">' + esc(r.lk) + ' ↗</a></li>';
      }).join('') + '</ul><p class="tg-small">' + esc(g.airNote) + '</p></section>' +
      '<section class="tg-sec"><h3>' + esc(g.s2) + '</h3><div class="tg-cards">' +
      g.cards.map(function (c) {
        return '<div class="tg-card"><div class="tg-card-h"><b>' + esc(c.t) + '</b><a class="tg-a" href="' + esc(c.u) + '" target="_blank" rel="noopener">' + esc(c.lk) + ' ↗</a></div><p>' + esc(c.d) + '</p></div>';
      }).join('') + '</div></section>' +
      '<section class="tg-sec"><h3>' + esc(g.s3) + '</h3><div class="tg-links">' +
      g.links.map(function (l) {
        return '<a class="tg-link" href="' + esc(l.u) + '" target="_blank" rel="noopener">' + esc(l.lk) + ' ↗</a>';
      }).join('') + '</div></section>' +
      '<section class="tg-sec"><h3>' + esc(g.s4) + '</h3><ul class="tg-tips">' +
      g.tips.map(function (p) {
        return '<li><b>' + esc(p.t) + '</b><span>' + esc(p.d) + '</span></li>';
      }).join('') + '</ul></section>' +
      '<p class="tg-foot">' + esc(g.foot) + '</p>';
    body.innerHTML = html;
    body.setAttribute('data-lang', STATE.lang);
  }
  function openTransitGuide() {
    renderTransitGuide();
    showModal('transitModal');
  }

  /* GPS 현위치 출발 — 이동 수단 3종(🚗 자가용 · 🚌 대중교통 · 🚶 도보) 길찾기 딥링크 (v4i) */
  function geoPoint() {
    var g = STATE.geo;
    if (g && isFinite(g.lat) && isFinite(g.lng)) return { lat: g.lat, lng: g.lng, name: t('hubSelfGeo') };
    return null;
  }
  var TMODES = ['car', 'bus', 'walk'];
  function tmodeCap(m) { return m === 'bus' ? 'Bus' : (m === 'walk' ? 'Walk' : 'Car'); }
  function tmodeNow() { return TMODES.indexOf(STATE.transport) < 0 ? 'car' : STATE.transport; }
  function tmodeLabel(m) { return t('tmode' + tmodeCap(m || tmodeNow())); }
  function tmodeUrlMode(m) { return m === 'bus' ? 'transit' : (m === 'walk' ? 'walk' : 'car'); }
  function dirLinks(dest, mode) {
    var d = dest || {}, m = mode || tmodeNow();
    var dlat = Number(d.lat).toFixed(6), dlng = Number(d.lng).toFixed(6);
    var dname = encodeURIComponent(d.name || '');
    var g = geoPoint(), naver, kakao, google;
    var um = tmodeUrlMode(m);
    var kby = m === 'bus' ? 'publictransit' : (m === 'walk' ? 'walk' : 'car');
    var gt = m === 'bus' ? 'transit' : (m === 'walk' ? 'walking' : 'driving');
    if (g) {
      var glat = Number(g.lat).toFixed(6), glng = Number(g.lng).toFixed(6);
      var gname = encodeURIComponent(g.name || '');
      naver = 'https://map.naver.com/p/directions/' + glng + ',' + glat + ',' + gname + ',,' + '/' + dlng + ',' + dlat + ',' + dname + ',,' + '/-/' + um;
      kakao = 'https://m.map.kakao.com/scheme/route?sp=' + glat + ',' + glng + '&ep=' + dlat + ',' + dlng + '&by=' + kby;
      google = 'https://www.google.com/maps/dir/?api=1&origin=' + glat + ',' + glng + '&destination=' + dlat + ',' + dlng + '&travelmode=' + gt;
    } else {
      naver = 'https://map.naver.com/p/directions/-/' + dlng + ',' + dlat + ',' + dname + ',,' + '/-/' + um;
      kakao = 'https://m.map.kakao.com/scheme/route?ep=' + dlat + ',' + dlng + '&by=' + kby;
      google = 'https://www.google.com/maps/dir/?api=1&destination=' + dlat + ',' + dlng + '&travelmode=' + gt;
    }
    return { naver: naver, kakao: kakao, google: google, fromGeo: !!g, mode: um };
  }
  function transitUrls(dest) { return dirLinks(dest, 'bus'); }   /* v4h 호환 — 대중교통 고정 */
  function tmodePlain(m) { return tmodeLabel(m).replace(/^[^A-Za-z\u00C0-\u024F\uAC00-\uD7A3\u3040-\u30FF\u4E00-\u9FFF]+/, ''); }
  function dirAria(svc, m) { return t('dirAriaTpl', t(svc), tmodePlain(m)); }
  function dirUrls(p) {
    /* v4i: 장소 카드·상세 길찾기는 현재 이동 수단(🚗/🚌/🚶) 따라가고, GPS 현위치가 있으면 출발지로 사용 */
    return dirLinks({ lat: p.lat, lng: p.lng, name: nameOf(p) }, tmodeNow());
  }
  function paintDhcGeoState() {
    var el = $('#dhcGeoState'); if (!el) return;
    var g = geoPoint();
    el.textContent = g ? t('hubGeoNow') : t('hubGeoNeed');
    el.setAttribute('data-geo', g ? '1' : '0');
    var btn = $('#dhcGeoBtn'); if (btn) btn.textContent = t('hubGeoBtn');
  }
  function paintDetailDirLinks(id) {
    var p = SIDO_PLACE(id); if (!p) return;
    var m = tmodeNow();
    var urls = dirLinks({ lat: p.lat, lng: p.lng, name: nameOf(p) }, m);
    var map = { detailDirNv: 'dirNv', detailDirKk: 'dirKk', detailDirGg: 'dirGg' };
    var nv = $('#detailDirNv'), kk = $('#detailDirKk'), gg = $('#detailDirGg');
    if (nv) { nv.href = urls.naver; nv.setAttribute('data-mode', urls.mode); nv.setAttribute('aria-label', dirAria(map.detailDirNv, m)); nv.title = dirAria(map.detailDirNv, m); }
    if (kk) { kk.href = urls.kakao; kk.setAttribute('data-mode', urls.mode); kk.setAttribute('aria-label', dirAria(map.detailDirKk, m)); kk.title = dirAria(map.detailDirKk, m); }
    if (gg) { gg.href = urls.google; gg.setAttribute('data-mode', urls.mode); gg.setAttribute('aria-label', dirAria(map.detailDirGg, m)); gg.title = dirAria(map.detailDirGg, m); }
    $$('#detailModeSeg [data-tmode]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tmode') === m)); });
    var dl = $('#detailModeLabel'); if (dl) dl.textContent = t('dirModeLabel_' + m);
    var dn = $('#detailModeNote'); if (dn) dn.textContent = t(m === 'bus' ? 'tmodeLiveNote' : (m === 'walk' ? 'tmodeWalkNote' : 'tmodeCarNote'));
  }
  function paintHubDirLinks() {
    var d = STATE.dhc && STATE.dhc.district ? districtOf(STATE.dhc.district) : null; if (!d || !d.hub) return;
    var hub = d.hub, m = tmodeNow();
    var tu = dirLinks({ lat: hub.lat, lng: hub.lng, name: hubNameOf(d, hub) }, m);
    var nv = $('#dhcDirNv'), kk = $('#dhcDirKk'), gg = $('#dhcDirGg');
    if (nv) { nv.href = tu.naver; nv.textContent = t('dirNv'); nv.setAttribute('aria-label', dirAria('dirNv', m)); nv.title = dirAria('dirNv', m); nv.setAttribute('data-mode', tu.mode); }
    if (kk) { kk.href = tu.kakao; kk.textContent = t('dirKk'); kk.setAttribute('aria-label', dirAria('dirKk', m)); kk.title = dirAria('dirKk', m); kk.setAttribute('data-mode', tu.mode); }
    if (gg) { gg.href = tu.google; gg.textContent = t('dirGg'); gg.setAttribute('aria-label', dirAria('dirGg', m)); gg.title = dirAria('dirGg', m); gg.setAttribute('data-mode', tu.mode); }
    var dl = $('#dhcDirLabel'); if (dl) dl.textContent = t('dirModeLabel_' + m);
    $$('#dhcModeSeg [data-tmode]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tmode') === m)); });
    var mn = $('#dhcModeNote'); if (mn) mn.textContent = t(m === 'bus' ? 'tmodeLiveNote' : (m === 'walk' ? 'tmodeWalkNote' : 'tmodeCarNote'));
  }
  function refreshDirLinks() {
    if (!STATE.region) return;
    var m = tmodeNow();
    $$('#placeCards .pcard').forEach(function (card) {
      var p = SIDO_PLACE(card.getAttribute('data-id')); if (!p) return;
      var u = dirLinks({ lat: p.lat, lng: p.lng, name: nameOf(p) }, m);
      var dm = card.querySelector('.pcard-dirmode'); if (dm) dm.textContent = tmodeLabel(m);
      var set = function (sel, href, svc) {
        var a = card.querySelector(sel); if (!a) return;
        a.href = href; a.setAttribute('data-mode', u.mode);
        a.setAttribute('aria-label', dirAria(svc, m)); a.title = dirAria(svc, m);
      };
      set('.dir-link.nv', u.naver, 'dirNv'); set('.dir-link.kk', u.kakao, 'dirKk'); set('.dir-link.gg', u.google, 'dirGg');
    });
    if (STATE.dhc.open) paintHubDirLinks();
    if (STATE.detailId && !$('#detailModal').hidden) paintDetailDirLinks(STATE.detailId);
  }

  /* ══════════ v4i: 거리 4단계 상태 (위치 미설정 / 계산 중 / 완료 / 실패) ══════════ */
  function distSource() {
    var g = STATE.geo;
    if (g && isFinite(g.lat) && isFinite(g.lng)) return { state: 'done', lat: g.lat, lng: g.lng, name: t('etaGeoName'), key: 'geo', my: true, geo: true };
    if (STATE.geoStatus === 'pending') return { state: 'pending', key: 'pending' };
    if (STATE.itinDetail && STATE.itinDetail.origin && STATE.itinDetail.origin !== 'all') {
      var od = districtOf(STATE.itinDetail.origin);
      if (od && od.center) return { state: 'done', lat: od.center[0], lng: od.center[1], name: districtLabel(od), key: 'o:' + od.id };
    }
    if (STATE.geoStatus === 'fail') return { state: 'fail', key: 'fail' };
    return { state: 'unset', key: 'unset' };
  }
  function legEstimates(d) {
    /* d: 직선거리 km → 수단별 (도로거리 추정, 분). 도보 4.2km/h 기준 */
    var carKm = d * 1.3, carMin = carKm / 55 * 60 + (d >= 2 ? 4 : 0);
    var busKm = d * 1.4, busMin = busKm / 28 * 60 + 10;
    var walkKm = d * 1.15, walkMin = walkKm / 4.2 * 60;
    return { d: d, carKm: carKm, carMin: carMin, busKm: busKm, busMin: busMin, walkKm: walkKm, walkMin: walkMin };
  }
  function fmtKm(km) { return (km >= 100 ? Math.round(km) : Math.round(km * 100) / 100) + 'km'; }
  function etaDoneText(srcName, km, carMin, busMin, walkMin) {
    var main = t('etaDoneFrom', srcName, fmtKm(km).replace('km', ''));
    var sub = [t('etaCarMin', durTxt(carMin)), t('etaBusMin', durTxt(busMin)), t('etaWalkMin', durTxt(walkMin))].join(' · ');
    return { main: main, sub: sub, text: main + ' · ' + sub };
  }
  function placeEtaState(p) {
    var src = distSource();
    if (src.state !== 'done') return { state: src.state, text: t(src.state === 'pending' ? 'etaPending' : (src.state === 'fail' ? 'etaFail' : 'etaUnset')), main: '', sub: '' };
    if (!p || p.lat == null || p.lng == null || p.lat === '' || p.lng === '' || !isFinite(Number(p.lat)) || !isFinite(Number(p.lng))) return { state: 'fail', text: t('etaFail'), main: '', sub: '' };
    try {
      var e = legEstimates(haversine({ lat: src.lat, lng: src.lng }, { lat: Number(p.lat), lng: Number(p.lng) }));
      var out = etaDoneText(src.name, e.carKm, e.carMin, e.busMin, e.walkMin);
      return { state: 'done', text: out.text, main: out.main, sub: out.sub };
    } catch (err) { return { state: 'fail', text: t('etaFail'), main: '', sub: '' }; }
  }
  function paintCardEtas() {
    var wrap = $('#placeCards'); if (!wrap) return;
    var m = tmodeNow();
    $$('#placeCards .pcard').forEach(function (card) {
      var box = card.querySelector('.pcard-eta'); if (!box) return;
      var p = SIDO_PLACE(card.getAttribute('data-id'));
      var st = placeEtaState(p);
      box.setAttribute('data-eta-state', st.state);
      box.setAttribute('data-eta-mode', m);
      if (st.state === 'done') {
        box.innerHTML = '<span class="pe-main">' + esc(st.main) + '</span><span class="pe-sub">' + esc(st.sub) + '</span>';
        box.title = t('etaTitleTpl', distSource().name, nameOf(p));
      } else {
        box.textContent = st.text;
        box.removeAttribute('title');
      }
    });
  }
  function refreshDistanceUI() {
    window.__JD_STATE.geoStatus = STATE.geoStatus;
    try { paintCardEtas(); } catch (e1) {}
    try { paintDistNote(); } catch (e2) {}
    try { if (STATE.dhc.open) paintHubEta(false); } catch (e3) {}
    try { paintMapHubEta(); } catch (e4) {}
    try { paintTmodeUI(); } catch (e5) {}
  }
  function requestGeo(opts) {
    opts = opts || {};
    if (!navigator.geolocation) { STATE.geoStatus = STATE.geo ? 'ok' : 'fail'; refreshDistanceUI(); if (!opts.silent) toast(t('hubEtaDenied')); return; }
    STATE.geoStatus = 'pending';
    refreshDistanceUI();
    var tx = $('#dhcEtaTx');
    if (tx && STATE.dhc.open) tx.textContent = t('etaPending');
    navigator.geolocation.getCurrentPosition(function (pos) {
      STATE.geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      STATE.geoStatus = 'ok';
      if (STATE.dhc.open) renderHubCard(STATE.dhc.district);
      if (STATE.detailId && !$('#detailModal').hidden) paintDetailDirLinks(STATE.detailId);
      if (STATE.region) { paintCardEtas(); }
      renderDistChips(); renderPetChip();
      if (STATE.dhc.open) paintHubEta(true);
      if (!$('#transitModal').hidden) renderTransitGuide();
      refreshDistanceUI();
      if (!opts.silent) toast(t('geoApplied'));
    }, function () {
      STATE.geoStatus = STATE.geo ? 'ok' : 'fail';
      refreshDistanceUI();
      if (STATE.dhc.open) paintHubEta(false);
      if (!opts.silent) toast(t('hubEtaDenied'));
    }, { timeout: 6000, maximumAge: 300000 });
  }
  function requestTransitGeo() { requestGeo({}); }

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
    rental: { ko: '렌터카', en: 'Car rental', ja: 'レンタカー', zh: '租车', color: '#2C6B8A', emoji: '🚗' },
    hub: { ko: '대표 거점', en: 'Transport hub', ja: '代表拠点', zh: '交通枢纽', color: '#12362B', emoji: '🚉' }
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
    loading: false, loadingRetry: 0, regionSeq: 0,
    regionCache: {}, regionInflight: {}, prefetchStarted: {},
    filters: { district: 'all', cat: 'all', q: '', sort: 'rec', distKm: 0, pet: false },
    geo: null,
    // v4i: 거리 4단계 상태(idle|pending|ok|fail) · 이동 수단 3종(car|bus|walk, 기본 자가용)
    geoStatus: 'idle',
    transport: (function () { var v = LS.get('jd.tmode.v1', 'car'); return (v === 'car' || v === 'bus' || v === 'walk') ? v : 'car'; })(),
    limit: 24, selectedId: null,
    route: [], routeData: null, routeSeq: 0, routeTimer: null,
    itin: { days: 1, theme: 'all', who: 'any' }, itinMode: 'simple',
    itinDetail: { origin: 'all', weather: 'clear', span: '1', themes: ['any'], transport: 'car', people: '2', budget: 'normal', startTime: '09:00', ages: ['kid'] },
    itinIds: [], itinData: null,
    map: { W: 0, H: 0, proj: null, s: 1, x: 0, y: 0, pins: 0, fitKey: null, hubPins: 0, panUnlocked: false },
    routeDraw: false, hub: { q: '' },
    detailId: null, adminOpen: false,
    // v4e: 글씨 크기 3단계 — 기본 'mid'(1.07배) · 'big'(1.15배) · 'small'(1.0배). 강원도착 v47과 같은 기본값·배율.
    // 새 키 jd.textSize.v1, 기존 jd.large.v1(true→big, false/0→small) 호환, 없음→mid
    textSize: (function () {
      var v = LS.get('jd.textSize.v1', null);
      if (v === 'big' || v === 'mid' || v === 'small') return v;
      var old = LS.get('jd.large.v1', null);
      if (old === null) return 'mid';
      return (old === false || old === 0 || old === '0' || old === 'false') ? 'small' : 'big';
    })(), large: true, activeTab: 'home',
    hubPins: true, dhc: { open: false, district: null, eta: null, seq: 0, tabs: null }
  };
  STATE.large = STATE.textSize !== 'small';
  if (LANGS.indexOf(STATE.lang) < 0) STATE.lang = 'ko';
  window.__JD_STATE = {
    ready: false, lang: STATE.lang, regionId: null, count: 0, filtered: 0,
    routeLen: 0, itinLen: 0, mapPins: 0, initialBytes: 0, errors: [],
    largeText: STATE.large, textSize: STATE.textSize, textScale: 1, itinMode: STATE.itinMode, pet: false, distKm: 0, tab: 'home', modal: null,
    transport: STATE.transport, geoStatus: STATE.geoStatus,
    retries: 0, loadError: null, regionCacheIds: [], prefetched: [],
    routeDraw: false, mapMode: 'overview', mapPinLayout: [], mapLabelsShown: 0, mapPinOverlaps: 0, charCount: 0,
    mapScale: 1, mapPanUnlocked: false, mapFreePan: false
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
    var kk = kindOf(p); if (kk) bits.push(kk);
    var hh = hoursText(p); if (hh) bits.push(hh);
    return bits.length ? (cat + ' · ' + bits.join(' · ')) : cat;
  }
  function districtOf(did) {
    if (!STATE.region) return null;
    return STATE.region.districts.filter(function (x) { return x.id === did; })[0] || null;
  }
  function districtLabel(d) {
    if (!d) return '';
    var l = STATE.lang;
    // v3: 시·군 이름을 두 번 반복하지 않고 별칭 단독으로 표시 (겉바속초 · 강릉해 · 해운대박 등)
    var brand = l === 'ko' ? (d.brand || '') : ((d.brandTr && (d.brandTr[l] || d.brandTr.en)) || '');
    if (brand) return brand;
    return l === 'ko' ? d.ko : (d.en || d.ko);
  }
  function districtShort(d) {
    if (!d) return '';
    return STATE.lang === 'ko' ? d.ko : (d.en || d.ko);
  }

  /* ═══════════ v4: 도시 대표 교통 거점(hub) 헬퍼 ═══════════ */
  var HUB_ICON = { ktx: '🚄', rail: '🚉', bus: '🚌', air: '✈️', ferry: '⛴️' };
  function hubKindLabel(kind) { return t('hubKind_' + (kind || 'bus')); }
  function hubNameOf(d, hub) {
    var h = hub || (d && d.hub); if (!h) return '';
    if (STATE.lang === 'ko') return h.name;
    return (h.nameTr && (h.nameTr[STATE.lang] || h.nameTr.en)) || h.name;
  }
  function noteOfDistrict(d) {
    if (!d) return '';
    if (STATE.lang === 'ko') return d.note || '';
    return (d.noteTr && (d.noteTr[STATE.lang] || d.noteTr.en)) || '';
  }
  function hubRouteId(d) { return 'hub:' + (STATE.regionId || '') + ':' + (d ? d.id : ''); }
  function hubOfId(id) {
    var s = String(id || '');
    if (s.indexOf('hub:') !== 0) return null;
    var rest = s.slice(4), ix = rest.indexOf(':');
    var d = districtOf(rest.slice(ix + 1));
    return d && d.hub ? { d: d, hub: d.hub } : null;
  }
  function kindOf(p) {
    if (STATE.lang === 'ko') return p.kind || '';
    return (p.kindTr && (p.kindTr[STATE.lang] || p.kindTr.en)) || '';
  }
  function hoursIntl(code, lang) {
    if (!code || !code.length) return '';
    var all24 = code.every(function (x) { return x === '24'; });
    if (all24) return { ko: '24시간 영업', en: 'Open 24 hours', ja: '24時間営業', zh: '24小时营业' }[lang] || '';
    if (code.every(function (x) { return x === null; })) return '';
    var dn = lang === 'ko' ? DAYS_KO_JS : (lang === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : (lang === 'ja' ? ['月', '火', '水', '木', '金', '土', '日'] : ['周一', '周二', '周三', '周四', '周五', '周六', '周日']));
    var every = { ko: '매일 ', en: 'Daily ', ja: '毎日 ', zh: '每天 ' }[lang] || '';
    var closed = { ko: '휴무', en: 'Closed', ja: '定休日', zh: '休息' }[lang] || '';
    function ts(v) {
      var o = v[0], c = v[1] % 1440;
      return ('0' + Math.floor(o / 60)).slice(-2) + ':' + ('0' + (o % 60)).slice(-2) + '–' + ('0' + Math.floor(c / 60)).slice(-2) + ':' + ('0' + (c % 60)).slice(-2);
    }
    var groups = [], i = 0;
    while (i < 7) { var j = i; while (j + 1 < 7 && JSON.stringify(code[j + 1]) === JSON.stringify(code[i])) j++; groups.push([i, j, code[i]]); i = j + 1; }
    if (groups.length === 1 && groups[0][2] !== null) return every + ts(groups[0][2]);
    var parts = [];
    groups.forEach(function (g) {
      var d = g[0] === g[1] ? dn[g[0]] : dn[g[0]] + (lang === 'zh' ? '–' : '–') + dn[g[1]];
      parts.push(d + ' ' + (g[2] === null ? closed : (g[2] === '24' ? (lang === 'ko' ? '24시간' : '24h') : ts(g[2]))));
    });
    return parts.join(' · ');
  }
  var DAYS_KO_JS = ['월', '화', '수', '목', '금', '토', '일'];
  function hoursText(p) {
    if (STATE.lang === 'ko') return p.hours || (p.hoursCode && p.hoursCode.length && !(typeof p.hoursCode[0] === 'string') ? hoursIntl(p.hoursCode, 'ko') : '') || '';
    if (p.hoursCode && p.hoursCode.length && typeof p.hoursCode[0] !== 'string') return hoursIntl(p.hoursCode, STATE.lang);
    return '';
  }
  function addrText(p) {
    if (!p.addr) return '';
    if (STATE.lang === 'ko') return p.addr;
    return (p.addrTr && (p.addrTr[STATE.lang] || p.addrTr.en)) || '';
  }
  function parkingText(p) {
    if (!p.parking) return '';
    if (STATE.lang === 'ko') return p.parking;
    return t('parkingNear');
  }
  function sourceText(p) {
    var src = p.source || '';
    if (STATE.lang === 'ko') return src;
    if (/Google|Kakao/.test(src)) return 'Google Maps · Kakao Map';
    if (/OpenStreetMap/.test(src)) return 'OpenStreetMap';
    if (/위키/.test(src)) return 'Wikipedia · Wikidata';
    if (/[\uAC00-\uD7A3]/.test(src)) return t('sourcePublic');
    return src;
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
    btn.setAttribute('aria-label', dark ? t('themeToLight') : t('themeToDark'));
    btn.title = dark ? t('themeToLightT') : t('themeToDarkT');
  }
  function toggleTheme() {
    var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    LS.set('jd.theme.v1', next);
    paintThemeBtn();
  }

  /* ═══════════ 6. 허브 ═══════════ */
  var REGION_TIMEOUT_MS = 12000;
  var REGION_MAX_RETRIES = 3;
  var REGION_RETRY_DELAYS = [400, 1000, 2000];
  var POPULAR_PREFETCH = ['gangwon', 'seoul', 'busan', 'jeju'];
  function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function syncCacheState() {
    try {
      window.__JD_STATE.regionCacheIds = Object.keys(STATE.regionCache);
      window.__JD_STATE.prefetched = Object.keys(STATE.prefetchStarted);
    } catch (e) {}
  }
  function cacheMatchUrl(url) {
    if (!('caches' in window)) return Promise.resolve(null);
    var abs = url;
    try { abs = new URL(url, location.href).href; } catch (e) {}
    return caches.match(url).then(function (hit) { return hit || caches.match(abs); }).catch(function () { return null; });
  }
  function cacheMatchRegion(id) {
    return cacheMatchUrl('data/regions/' + id + '.json').then(function (hit) {
      if (!hit) return null;
      return hit.json().catch(function () { return null; });
    }).then(function (j) {
      return (j && j.places && j.districts && j.sido) ? j : null;
    }).catch(function () { return null; });
  }
  function regionFetchOnce(id, timeoutMs) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timedOut = false;
    var timer = setTimeout(function () { timedOut = true; try { if (ctrl) ctrl.abort(); } catch (e) {} }, timeoutMs || REGION_TIMEOUT_MS);
    var opts = { cache: 'no-store' };
    if (ctrl) opts.signal = ctrl.signal;
    return fetch('data/regions/' + id + '.json', opts).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) { var he = new Error('HTTP ' + r.status); he.status = r.status; throw he; }
      return r.json().catch(function () { var pe = new Error('JSON parse error'); pe.parseErr = true; throw pe; });
    }).catch(function (err) {
      clearTimeout(timer);
      if (timedOut) { var te = new Error('timeout'); te.timeout = true; throw te; }
      throw err;
    });
  }
  /* fetchRegionJson(id, opts) — 메모리 캐시 우선 → 타임아웃(12초) → 최대 3회 자동 재시도(400/1000/2000ms)
     → 모두 실패하면 Cache API(caches.match) 폴백 확인 */
  function fetchRegionJson(id, opts) {
    opts = opts || {};
    var force = !!opts.force;
    var maxRetries = (opts.maxRetries != null) ? opts.maxRetries : REGION_MAX_RETRIES;
    var onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : null;
    var inline = window.__JD_REGIONS && window.__JD_REGIONS[id];
    if (inline) { STATE.regionCache[id] = inline; syncCacheState(); return Promise.resolve(inline); }
    if (!force && STATE.regionCache[id]) return Promise.resolve(STATE.regionCache[id]);
    if (!force && STATE.regionInflight[id]) return STATE.regionInflight[id];
    var attempt = 0;
    function run() {
      attempt += 1;
      if (attempt > 1 && onStatus) onStatus(attempt - 1, maxRetries);
      if (attempt > 1) window.__JD_STATE.retries = attempt - 1;
      return regionFetchOnce(id, opts.timeoutMs).then(function (region) {
        if (!region || !region.places || !region.districts) throw new Error('invalid region data');
        STATE.regionCache[id] = region;
        syncCacheState();
        return region;
      }).catch(function (err) {
        // Service Worker / Cache API 폴백 — 정상본이 캐시에 있으면 그걸로 살린다
        return cacheMatchRegion(id).then(function (cached) {
          if (cached) { STATE.regionCache[id] = cached; syncCacheState(); return cached; }
          if (attempt <= maxRetries) {
            if (onStatus) onStatus(attempt, maxRetries);
            window.__JD_STATE.retries = attempt;
            var delay = REGION_RETRY_DELAYS[Math.min(attempt - 1, REGION_RETRY_DELAYS.length - 1)];
            return sleep(delay).then(run);
          }
          throw err;
        });
      });
    }
    if (onStatus) onStatus(0, maxRetries);
    var p = run();
    if (!force) {
      STATE.regionInflight[id] = p;
      var clear = function () { if (STATE.regionInflight[id] === p) delete STATE.regionInflight[id]; };
      p.then(clear, clear);
    }
    return p;
  }
  /* 배경 프리페치 — 실패해도 에러를 노출하지 않는다 */
  function prefetchRegion(id) {
    if (!id) return Promise.resolve(null);
    if (STATE.regionCache[id]) return Promise.resolve(STATE.regionCache[id]);
    if (STATE.prefetchStarted[id]) return STATE.prefetchStarted[id];
    STATE.prefetchStarted[id] = true;
    syncCacheState();
    var p = fetchRegionJson(id, { maxRetries: 1, timeoutMs: 8000 })
      .catch(function () { return null; });
    STATE.prefetchStarted[id] = p;
    syncCacheState();
    return p;
  }
  function scheduleIdlePrefetch() {
    if (STATE._idlePrefetchScheduled) return;
    STATE._idlePrefetchScheduled = true;
    var start = function () {
      var i = 0;
      var next = function () {
        if (i >= POPULAR_PREFETCH.length) return;
        var sid = POPULAR_PREFETCH[i++];
        if (!STATE.regionId && !STATE.loading) prefetchRegion(sid);
        setTimeout(next, 800);
      };
      next();
    };
    if (window.requestIdleCallback) window.requestIdleCallback(function () { setTimeout(start, 1500); }, { timeout: 5000 });
    else setTimeout(start, 2200);
  }
  function loadIndex() {
    if (window.__JD_INDEX) return Promise.resolve(window.__JD_INDEX);
    if (STATE._indexPromise) return STATE._indexPromise;
    var attempts = 0;
    function attempt() {
      attempts += 1;
      var ctrl = window.AbortController ? new AbortController() : null;
      var to = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, REGION_TIMEOUT_MS);
      return fetch('data/regions/index.json', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
        .then(function (r) { clearTimeout(to); if (!r.ok) throw new Error('index ' + r.status); return r.json(); })
        .catch(function (err) {
          clearTimeout(to);
          return cacheMatchUrl('data/regions/index.json').then(function (hit) {
            if (!hit) throw err;
            return hit.json();
          }).catch(function () {
            if (attempts <= 2) return sleep(REGION_RETRY_DELAYS[attempts - 1] || 1000).then(attempt);
            throw err;
          });
        });
    }
    STATE._indexPromise = attempt().then(function (d) { STATE._indexPromise = null; return d; }, function (e) { STATE._indexPromise = null; throw e; });
    return STATE._indexPromise;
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
    var q = normStr(STATE.hub && STATE.hub.q);
    if (q) {
      list = list.filter(function (s) {
        var hay = [s.ko, s.short, s.en, s.ja, s.zh, s.brand, s.brandEn, s.brandJa, s.brandZh, s.emoji].join(' ');
        return normStr(hay).indexOf(q) >= 0;
      });
    }
    var noteEl = $('#hubSearchNote');
    if (noteEl) {
      if (q) { noteEl.hidden = false; noteEl.textContent = list.length ? t('hubSearchNote', list.length) : t('hubSearchNone'); }
      else { noteEl.hidden = true; noteEl.textContent = ''; }
    }
    wrap.innerHTML = list.map(function (s) {
      var nm = sidoName(s);
      var full = (s.en && STATE.lang === 'en') ? s.en : s.ko;
      var unit = STATE.lang === 'ko' ? '곳' : (STATE.lang === 'en' ? ' places' : (STATE.lang === 'ja' ? 'か所' : '处'));
      return '<button class="scard" type="button" data-sido="' + s.id + '" style="--ac:' + s.color + '" aria-label="' + esc(t('sidoCardAria', brandOf(s), nm)) + '">' +
        '<span class="scard-top"><span class="scard-emoji" aria-hidden="true">' + s.emoji + '</span><span class="scard-count">' + fmtNum(s.count) + unit + '</span></span>' +
        '<span class="scard-name">' + esc(nm) + '</span>' +
        '<span class="scard-sub">' + esc(brandOf(s)) + '</span>' +
        '<span class="scard-go">' + esc((STATE.lang === 'en' ? 'Open →' : STATE.lang === 'ja' ? '開く →' : STATE.lang === 'zh' ? '打开 →' : '바로 열기 →')) + '</span>' +
        '</button>';
    }).join('');
  }
  function renderHubNaming() {
    var chips = $('#hubSidoChips'); if (!chips) return;
    chips.setAttribute('aria-label', t('hubSidoChipsAria'));
    chips.innerHTML = STATE.sidos.map(function (s) {
      return '<button type="button" class="area-chip hub-sido-chip" data-sido="' + s.id + '" style="--ac:' + (s.color || '#00C4B4') + '">' +
        '<span class="area-chip-em" aria-hidden="true">' + (s.emoji || '📍') + '</span>' +
        '<span class="area-chip-t">' + esc(brandOf(s)) + '</span>' +
        '<span class="area-chip-n">' + fmtNum(s.count) + '</span></button>';
    }).join('');
    var nt = $('#hubNamingTitle span[data-i18n]'); if (nt) nt.textContent = t('hubNamingTitle');
    updateHubFade();
    setTimeout(updateHubFade, 60);
  }
  function renderHub() {
    renderGroupTabs();
    renderSidoGrid();
    renderHubNaming();
    try { renderBenefits('hub'); } catch (e) {}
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
  function paintRegionLoading() {
    var tx = $('#regionLoadingText');
    if (tx) tx.textContent = STATE.loadingRetry > 0 ? t('loadingRetry', STATE.loadingRetry, REGION_MAX_RETRIES) : t('loading');
    var hint = $('#regionLoadingHint');
    if (hint) hint.textContent = t('loadingHint');
  }
  function paintStandaloneLink() {
    var row = $('#gwStandaloneRow');
    if (row) row.hidden = (STATE.regionId !== 'gangwon');
  }
  function openSido(id, placeId, opts) {
    opts = opts || {};
    var meta = STATE.sidos.filter(function (s) { return s.id === id; })[0];
    if (!meta) return;
    var seq = ++STATE.regionSeq;
    STATE.loading = true;
    STATE.loadingRetry = 0;
    STATE.regionId = id;
    STATE.region = null;
    STATE.routeDraw = false;
    STATE.map.fitKey = null;
    STATE.map.panUnlocked = false;
    window.__JD_STATE.retries = 0;
    window.__JD_STATE.loadError = null;
    setUrl({ sido: id, place: placeId || null });
    $('#hub').hidden = true;
    $('#region').hidden = false;
    $('#regionError').hidden = true;
    var ed0 = $('#regionErrorDetail'); if (ed0) ed0.textContent = '';
    $('#regionBody').hidden = true;
    $('#regionLoading').hidden = false;
    // 헤더 먼저 채워 깜빡임 최소화
    $('#regionKicker').textContent = (STATE.lang === 'en' ? meta.en : meta.ko);
    $('#regionTitle').textContent = brandOf(meta);
    $('#regionTag').textContent = (meta.tag || [''])[LIDX[STATE.lang]] || meta.tag[0] || '';
    $('#regionEmoji').textContent = meta.emoji || '📍';
    $('#regionEmoji').style.setProperty('--ac', meta.color || '#00C4B4');
    $('#regionHead').style.setProperty('--ac', meta.color || '#00C4B4');
    // 로딩·오류 중에는 ’0곳’이 아니라 개수 알약을 숨긴다
    var rc0 = $('#regionCount'), rd0 = $('#regionDistricts');
    if (rc0) rc0.hidden = true;
    if (rd0) rd0.hidden = true;
    paintStandaloneLink();
    paintRegionLoading();
    window.scrollTo({ top: 0, behavior: 'auto' });
    fetchRegionJson(id, {
      force: !!opts.force,
      onStatus: function (retry, max) {
        if (seq !== STATE.regionSeq || STATE.regionId !== id) return;
        STATE.loadingRetry = retry;
        paintRegionLoading();
      }
    }).then(function (region) {
      if (seq !== STATE.regionSeq || STATE.regionId !== id) return;
      STATE.loading = false;
      STATE.loadingRetry = 0;
      STATE.region = region;
      STATE._pmap = null;
      STATE.heroId = null; // 지역을 열 때마다 히어로 실사진을 새로 랜덤 선택
      STATE.filters = { district: 'all', cat: 'all', q: '', sort: 'rec', distKm: 0, pet: false };
      STATE.limit = 24; STATE.selectedId = null; STATE.itinIds = []; STATE.itinData = null;
      STATE.dhc = { open: false, district: null, eta: null, seq: 0, tabs: null };
      var dhubCard = $('#districtHubCard'); if (dhubCard) dhubCard.hidden = true;
      var valid = {}; region.places.forEach(function (p) { valid[p.id] = 1; });
      region.districts.forEach(function (d) { if (d.hub) valid['hub:' + id + ':' + d.id] = 1; });
      STATE.route = (LS.get('jd.route.v1.' + id, []) || []).filter(function (x) { return valid[x]; });
      STATE.routeData = null;
      var qs = new URLSearchParams(location.search).get('q');
      if (!qs) { var qi = $('#searchInput'); if (qi) qi.value = ''; }
      STATE.map.fitKey = null; STATE.map.s = 1; STATE.map.x = 0; STATE.map.y = 0; STATE.map.panUnlocked = false;
      $('#regionLoading').hidden = true;
      $('#regionBody').hidden = false;
      renderRegion();
      paintStatus();
      document.title = brandOf(meta) + ' · ' + (region.name[STATE.lang] || region.name.ko) + ' — ' + BRAND[STATE.lang];
      updateState({ regionId: id, count: region.count });
      if (placeId) {
        setTimeout(function () { openDetail(placeId); }, 120);
      }
    }).catch(function (err) {
      if (seq !== STATE.regionSeq || STATE.regionId !== id) return;
      // 특정 시·도 실패는 이 지역 화면에만 격리 — 다른 시·도·허브 데이터는 그대로 둔다
      STATE.loading = false;
      STATE.loadingRetry = 0;
      STATE.region = null;
      $('#regionLoading').hidden = true;
      $('#regionBody').hidden = true;
      $('#regionError').hidden = false;
      updateState({ regionId: id, count: 0, filtered: 0 });
      var em = $('#regionErrorMsg');
      if (em) em.textContent = t('loadError');
      var ed = $('#regionErrorDetail');
      if (ed) ed.textContent = t('loadErrorDetail', REGION_MAX_RETRIES);
      window.__JD_STATE.loadError = { id: id, message: String(err && err.message || err) };
    });
  }
  function backToHub() {
    STATE.regionSeq++;
    STATE.loading = false; STATE.loadingRetry = 0;
    STATE.regionId = null; STATE.region = null; STATE.heroId = null;
    STATE.routeDraw = false; STATE.map.fitKey = null; STATE.map.s = 1; STATE.map.x = 0; STATE.map.y = 0; STATE.map.panUnlocked = false;
    STATE.hub.q = ''; var _hs = $('#hubSearchInput'); if (_hs) _hs.value = ''; var _hc = $('#hubSearchClear'); if (_hc) _hc.hidden = true;
    STATE.dhc = { open: false, district: null, eta: null, seq: 0, tabs: null };
    var dhubCard2 = $('#districtHubCard'); if (dhubCard2) dhubCard2.hidden = true;
    paintMapHubEta();
    paintStandaloneLink();
    setUrl({});
    $('#region').hidden = true; $('#regionBody').hidden = true;
    $('#regionLoading').hidden = true; $('#regionError').hidden = true;
    $('#hub').hidden = false;
    document.title = TITLE[STATE.lang];
    window.scrollTo({ top: 0, behavior: 'auto' });
    try { renderHub(); } catch (eHub) {}
    paintStatus();
    paintRouteDrawUI();
    updateState({ regionId: null, count: 0, filtered: 0, routeLen: 0, itinLen: 0, mapPins: 0 });
    scheduleIdlePrefetch();
  }

  /* ═══════════ 8. 지역 렌더 ═══════════ */
  function renderRegion() {
    var r = STATE.region, meta = STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {};
    var l = STATE.lang;
    paintStandaloneLink();
    $('#regionEmoji').textContent = meta.emoji || '📍';
    $('#regionKicker').textContent = r.name[l] || r.name.ko;
    $('#regionTitle').textContent = r.brand[l] || r.brand.ko;
    $('#regionTag').textContent = r.tag[l] || r.tag.ko;
    var unit = l === 'ko' ? '곳' : (l === 'en' ? ' places' : (l === 'ja' ? 'か所' : '处'));
    var rcEl = $('#regionCount'), rdEl = $('#regionDistricts');
    if (rcEl) { rcEl.hidden = false; rcEl.textContent = fmtNum(r.count) + unit; }
    var dunit;
    if (r.sido === 'jeju') dunit = l === 'ko' ? '개 권역' : (l === 'en' ? ' areas' : (l === 'ja' ? '権域' : '个区域'));
    else dunit = l === 'en' ? ' districts' : (l === 'ja' ? '市・郡' : (l === 'zh' ? '个市·郡' : '개 시·군'));
    if (rdEl) { rdEl.hidden = false; rdEl.textContent = r.districts.length + dunit; }
    $('#regionHead').style.setProperty('--ac', meta.color || '#00C4B4');
    // 대표 히어로 사진 — 해당 시·도의 실사진 보유 장소 중 랜덤 (직전 사진 회피 · 새로고침/열기마다 변경)
    var heroP = STATE.heroId ? (r.places.filter(function (p) { return p.id === STATE.heroId; })[0] || null) : null;
    if (!heroP) { heroP = pickHero(r); STATE.heroId = heroP ? heroP.id : null; }
    var hi = $('#regionHeroImg'), hd = $('#regionHead'), hc = $('#regionHeroCap');
    var heroAlias = '';
    if (heroP) {
      var heroD = districtOf(heroP.district);
      heroAlias = heroD ? districtLabel(heroD) : (r.brand[l] || r.brand.ko);
    }
    if (hi && hd) {
      if (heroP) {
        hi.onerror = function () { // 깨진 사진이면 다음 후보로 자동 교체
          var altP = pickHero(r, heroP.id);
          if (altP && altP.id !== heroP.id) {
            STATE.heroId = altP.id; heroP = altP;
            var hd2 = districtOf(altP.district);
            heroAlias = hd2 ? districtLabel(hd2) : (r.brand[l] || r.brand.ko);
            hi.src = altP.img; hi.alt = nameOf(altP) + ' · ' + heroAlias;
            if (hc) hc.textContent = '📸 ' + nameOf(altP) + ' · ' + heroAlias;
          } else { hi.hidden = true; hi.removeAttribute('src'); hd.classList.remove('has-hero'); if (hc) hc.hidden = true; }
        };
        hi.src = heroP.img; hi.alt = nameOf(heroP) + ' · ' + heroAlias; hi.hidden = false; hd.classList.add('has-hero');
        if (hc) { hc.textContent = '📸 ' + nameOf(heroP) + ' · ' + heroAlias; hc.hidden = false; }
      }
      else { hi.hidden = true; hi.removeAttribute('src'); hd.classList.remove('has-hero'); if (hc) { hc.hidden = true; hc.textContent = ''; } }
    }
    renderAreaBar(r);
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
    renderDistChips();
    renderPetChip();
    renderTop6();
    renderCatTiles();
    renderItinOptions();
    renderItinMode();
    paintItinDetail();
    populateItinOrigin();
    paintDefaultCalc();
    renderRoute();
    applyFilters();
    try { renderBenefits('region'); } catch (eB) {}
    try { paintTmodeUI(); } catch (eT) {}
    try { paintCardEtas(); } catch (eE) {}
    if (STATE.dhc && STATE.dhc.open) renderHubCard(STATE.dhc.district);
  }
  // 히어로 사진 랜덤 뽑기 — 사진 보유 장소 중 직전 사진(optional: skipId) 회피
  function pickHero(r, skipId) {
    if (!r || !r.places) return null;
    var cands = r.places.filter(function (p) { return p.img && p.cat !== 'park' && p.cat !== 'fuel' && p.cat !== 'mart'; });
    if (!cands.length) cands = r.places.filter(function (p) { return p.img; });
    if (!cands.length) return null;
    var last = LS.get('jd.heroLast.v1.' + r.sido, null);
    var pool = cands.filter(function (p) { return p.id !== last && p.id !== skipId; });
    if (!pool.length) pool = cands.filter(function (p) { return p.id !== skipId; });
    if (!pool.length) pool = cands;
    var pick = pool[Math.floor(Math.random() * pool.length)];
    LS.set('jd.heroLast.v1.' + r.sido, pick.id);
    return pick;
  }
  // v4c: 네이밍 칩 바 오른쪽 페이드(더 볼 칩이 있을 때만) — 스크롤 가능성 표현
  function updateAreaFade() {
    var chips = $('#areaChips'), hint = $('#areaScrollHint'); if (!chips) return;
    var canR = chips.scrollWidth - chips.clientWidth - chips.scrollLeft > 2;
    var canL = chips.scrollLeft > 2;
    chips.classList.toggle('fade-r', canR);
    chips.classList.toggle('fade-l', canL);
    if (hint) { hint.hidden = !(canR || canL); hint.textContent = t('scrollHint'); }
  }
  function updateHubFade() {
    var chips = $('#hubSidoChips'), hint = $('#hubNamingScroll'); if (!chips) return;
    var canR = chips.scrollWidth - chips.clientWidth - chips.scrollLeft > 2;
    var canL = chips.scrollLeft > 2;
    chips.classList.toggle('fade-r', canR);
    chips.classList.toggle('fade-l', canL);
    if (hint) { hint.hidden = !(canR || canL); hint.textContent = t('scrollHint'); }
  }
  // 지역 첫 화면 시·군·구 네이밍 칩 바
  function renderAreaBar(r) { 
    var wrap = $('#areaNaming'), chips = $('#areaChips');
    if (!wrap || !chips) return;
    if (!r || !r.districts || !r.districts.length) { wrap.hidden = true; chips.innerHTML = ''; return; }
    wrap.hidden = false;
    var tt = $('#areaNamingTitleTx'); if (tt) tt.textContent = t('areaBarTitle', r.districts.length);
    var th = $('#areaNamingHint'); if (th) th.textContent = t('areaBarHint');
    chips.setAttribute('aria-label', t('areaBarAria'));
    chips.innerHTML = r.districts.map(function (d) {
      var ch = d.char ? '<img class="area-chip-av" src="' + esc(d.char) + '" alt="" width="28" height="28" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">' : '';
      return '<button type="button" class="area-chip' + (d.char ? ' has-av' : '') + '" data-area-district="' + esc(d.id) + '" aria-pressed="' + (STATE.filters.district === d.id) + '">' +
        ch + '<span class="area-chip-t">' + esc(districtLabel(d)) + '</span><span class="area-chip-n">' + d.count + '</span></button>';
    }).join('');
    if (!chips.__fadeBound) {
      chips.__fadeBound = true;
      chips.addEventListener('scroll', updateAreaFade, { passive: true });
      window.addEventListener('resize', debounce(updateAreaFade, 120));
    }
    updateAreaFade();
    setTimeout(updateAreaFade, 60);
  }

  /* ═══════════ v4: 도시 거점 상세 카드 (#districtHubCard) ═══════════ */
  function paintDhcTabs() {
    var box = $('#dhcTabs'); if (!box || !STATE.dhc.open || !STATE.dhc.tabs) return;
    box.setAttribute('aria-label', t('dhcTabsAria'));
    var tb = STATE.dhc.tabs, f = STATE.filters;
    var pet = !!f.pet, cat = f.cat;
    var order = ['all', 'spot', 'eat', 'stay', 'pet'];
    box.innerHTML = order.map(function (k) {
      var pressed = k === 'all' ? (!pet && cat === 'all') : (k === 'pet' ? pet : (!pet && cat === k));
      var ico = k === 'all' ? '🏷️' : (k === 'pet' ? '🐶' : CATS[k].emoji);
      var lbl = t(k === 'all' ? 'hubTabAll' : k === 'pet' ? 'hubTabPet' : k === 'spot' ? 'hubTabSpot' : k === 'eat' ? 'hubTabEat' : 'hubTabStay');
      return '<button type="button" class="dhc-tab" data-dhc-cat="' + k + '" aria-pressed="' + pressed + '">' +
        '<span aria-hidden="true">' + ico + '</span> ' + esc(lbl) + ' <span class="n">' + (tb[k] || 0) + '</span></button>';
    }).join('');
  }
  function closeHubCard() {
    STATE.dhc.open = false; STATE.dhc.district = null; STATE.dhc.eta = null; STATE.dhc.tabs = null;
    var card = $('#districtHubCard'); if (card) card.hidden = true;
    paintMapHubEta();
    updateState({});
  }
  function selectHubDistrict(did, noScroll) {
    if (!STATE.region) return;
    var d = districtOf(did); if (!d) return;
    STATE.filters.district = did; STATE.limit = 24;
    renderChips(); applyFilters(); renderAreaBar(STATE.region);
    renderHubCard(did);
    if (!noScroll) scrollToEl('#districtHubCard');
  }
  function hubSource() {
    if (STATE.geo) return { lat: STATE.geo.lat, lng: STATE.geo.lng, name: t('etaGeoName'), key: 'geo', geo: true };
    if (STATE.itinDetail && STATE.itinDetail.origin && STATE.itinDetail.origin !== 'all') {
      var od = districtOf(STATE.itinDetail.origin);
      if (od && od.center) return { lat: od.center[0], lng: od.center[1], name: districtLabel(od), key: 'o:' + od.id };
    }
    return null;
  }
  function etaNoteText() {
    var m = tmodeNow();
    if (m === 'bus') return t('tmodeLiveNote');
    if (m === 'walk') return t('tmodeWalkNote');
    return t('hubEtaModesNote');
  }
  function paintMapHubEta() {
    var el = $('#mapHubEta'); if (!el) return;
    var noteEl = $('#mapHubEtaNote');
    var d = STATE.dhc.district ? districtOf(STATE.dhc.district) : null;
    if (!d || !d.hub || !STATE.dhc.open) { el.hidden = true; el.textContent = ''; if (noteEl) { noteEl.hidden = true; noteEl.textContent = ''; } return; }
    el.hidden = false;
    var txEl = $('#dhcEtaTx');
    var txt = txEl ? (txEl.innerText || txEl.textContent || '') : t('etaUnset');
    el.textContent = '📍 ' + hubNameOf(d, d.hub) + ' · ' + txt;
    el.setAttribute('data-eta-state', txEl ? (txEl.getAttribute('data-eta-state') || '') : '');
    if (noteEl) { noteEl.textContent = etaNoteText(); noteEl.hidden = false; }
  }
  function paintHubEta(fetchToo) {
    var d = STATE.dhc.district ? districtOf(STATE.dhc.district) : null;
    if (!d || !d.hub) return;
    var tx = $('#dhcEtaTx'), locBtn = $('#dhcLocBtn');
    var noteEl = $('#dhcEtaNote');
    if (!tx) return;
    var src = hubSource();
    if (!src) {
      STATE.dhc.eta = null;
      var st0 = distSource().state;   /* unset / pending / fail */
      tx.textContent = t(st0 === 'pending' ? 'etaPending' : (st0 === 'fail' ? 'etaFail' : 'etaUnset'));
      tx.setAttribute('data-eta-state', st0);
      if (noteEl) noteEl.textContent = st0 === 'fail' ? t('hubEtaDenied') : t('hubEtaNeedGeo');
      if (locBtn) locBtn.hidden = false;
      paintMapHubEta();
      return;
    }
    if (locBtn) locBtn.hidden = true;
    var hub = d.hub;
    if (hub.lat == null || hub.lng == null || hub.lat === '' || hub.lng === '' || !isFinite(Number(hub.lat)) || !isFinite(Number(hub.lng))) {
      STATE.dhc.eta = null;
      tx.textContent = t('etaFail');
      tx.setAttribute('data-eta-state', 'fail');
      if (noteEl) noteEl.textContent = t('hubEtaModesNote');
      paintMapHubEta();
      return;
    }
    if (!(STATE.dhc.eta && STATE.dhc.eta.key === src.key && STATE.dhc.eta.district === d.id && STATE.dhc.eta.src === 'osrm')) {
      var dist = haversine(src, hub);
      STATE.dhc.eta = { district: d.id, key: src.key, src: 'est', km: dist * 1.3, osrmKm: null, osrmMin: null };
      if (fetchToo && src.geo) fetchHubOsrm(src, hub, d);
    }
    var snap = STATE.dhc.eta;
    var e = legEstimates(haversine(src, hub));
    var carMin = snap.osrmMin != null ? snap.osrmMin : e.carMin;
    var km = snap.osrmKm != null ? snap.osrmKm : e.carKm;
    var out = etaDoneText(src.name, km, carMin, e.busMin, e.walkMin);
    tx.innerHTML = '<span class="pe-main">' + esc(out.main) + '</span> · <span class="pe-sub">' + esc(out.sub) + '</span>';
    tx.setAttribute('data-eta-state', 'done');
    if (noteEl) noteEl.textContent = etaNoteText();
    paintMapHubEta();
  }
  function fetchHubOsrm(src, hub, d) {
    if (!/^https?:$/.test(location.protocol) || !window.fetch) return;
    var seq = ++STATE.dhc.seq;
    var u = 'https://router.project-osrm.org/route/v1/driving/' + src.lng.toFixed(5) + ',' + src.lat.toFixed(5) + ';' + hub.lng.toFixed(5) + ',' + hub.lat.toFixed(5) + '?overview=false';
    var ctrl = window.AbortController ? new AbortController() : null;
    var to = setTimeout(function () { if (ctrl) try { ctrl.abort(); } catch (e) {} }, 5000);
    fetch(u, ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) { if (!r.ok) throw new Error('osrm ' + r.status); return r.json(); })
      .then(function (j) {
        clearTimeout(to);
        if (seq !== STATE.dhc.seq || STATE.dhc.district !== d.id) return;
        if (!j || !j.routes || !j.routes[0]) throw new Error('no route');
        var rt = j.routes[0];
        STATE.dhc.eta = { district: d.id, key: src.key, src: 'osrm', km: rt.distance / 1000, osrmKm: rt.distance / 1000, osrmMin: rt.duration / 60 };
        paintHubEta(false);
      }).catch(function () { clearTimeout(to); /* 추정치 유지 */ });
  }
  function renderHubCard(did) {
    var card = $('#districtHubCard'); if (!card) return;
    var r = STATE.region;
    if (!r || !did) { STATE.dhc.open = false; STATE.dhc.district = null; card.hidden = true; paintMapHubEta(); return; }
    var d = districtOf(did);
    if (!d || !d.hub) { STATE.dhc.open = false; STATE.dhc.district = null; card.hidden = true; paintMapHubEta(); return; }
    STATE.dhc.open = true; STATE.dhc.district = did;
    card.hidden = false;
    card.setAttribute('data-district', did);
    card.setAttribute('aria-label', t('hubCardAria'));
    var avEl = $('#dhcAvatar'), chImg = $('#dhcChar');
    if (avEl && chImg) {
      if (d.char) {
        chImg.src = d.char; chImg.hidden = false; chImg.alt = '';
        avEl.classList.add('has-char');
      } else {
        chImg.hidden = true; chImg.removeAttribute('src'); chImg.alt = '';
        avEl.classList.remove('has-char');
      }
    }
    $('#dhcEmoji').textContent = d.emoji || '🏷️';
    $('#dhcName').textContent = districtLabel(d);
    $('#dhcOfficial').textContent = STATE.lang === 'ko' ? (d.full || d.ko) : (d.en || '');
    $('#dhcNote').textContent = noteOfDistrict(d);
    var hub = d.hub, kind = hub.kind || 'bus';
    $('#dhcHubKicker').textContent = t('hubKicker');
    $('#dhcHubKind').textContent = hubKindLabel(kind);
    $('#dhcHubIco').textContent = HUB_ICON[kind] || '🚉';
    $('#dhcHubName').textContent = hubNameOf(d, hub);
    var meta = STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {};
    // v4i: 길찾기 3종이 현재 이동 수단(🚗/🚌/🚶)을 따라가고, GPS 현위치가 있으면 실제 좌표 출발
    paintHubDirLinks();
    // v4h: 거점 유형별 외국인 친화 대중교통 요약 · 공식 예매처 · 현위치 출발 상태
    card.setAttribute('data-hub-kind', kind);
    var tr = HUB_TRANSIT[kind] || HUB_TRANSIT.bus;
    var sshort = STATE.lang === 'ko' ? (meta.short || meta.ko || '') : (meta[STATE.lang] || meta.en || '');
    var sumEl = $('#dhcTransitSum'); if (sumEl) sumEl.textContent = t(tr.sum, sshort);
    var book = hubBookInfo(hub, kind);
    var bkEl = $('#dhcBookLink');
    if (bkEl) { bkEl.href = book.url; bkEl.textContent = t(book.key); bkEl.setAttribute('aria-label', t(book.key).replace(' ↗', '')); }
    var tnEl = $('#dhcTransitNote'); if (tnEl) tnEl.textContent = t('hubTransitNote');
    paintDhcGeoState();
    var lbEl = $('#dhcLocBtn'); if (lbEl) lbEl.textContent = t('hubLocBtn');
    var clEl = $('#dhcClose'); if (clEl) clEl.setAttribute('aria-label', t('close'));
    // 소속 카테고리 필터 탭 + 건수
    var ps = r.places.filter(function (p) { return p.district === did; });
    var tabs = { all: ps.length, spot: 0, eat: 0, stay: 0, pet: 0 };
    ps.forEach(function (p) { if (tabs[p.cat] != null) tabs[p.cat] += 1; if (p.pet) tabs.pet += 1; });
    STATE.dhc.tabs = tabs;
    paintDhcTabs();
    // 거점 동선 담기 상태
    var rb = $('#dhcAddRoute'), hid = hubRouteId(d);
    if (rb) rb.textContent = STATE.route.indexOf(hid) >= 0 ? t('hubInRoute') : t('hubAddRoute');
    paintHubEta(true);
    updateState({});
  }

  function renderTop6() {
    var r = STATE.region, grid = $('#top6Grid'); if (!r || !grid) return;
    var list = r.places.filter(function (p) { return p.img && !p.pet; });
    if (list.length < 6) list = r.places.filter(function (p) { return p.img; });
    if (list.length < 6) list = r.places.slice();
    list.sort(function (a, b) { return score(b) - score(a); });
    var top = list.slice(0, 6);
    var sub = $('#top6Sub');
    var cd = r.districts.slice().sort(function (a, b) { return (b.count || 0) - (a.count || 0); })[0];
    if (sub) sub.textContent = t('top6Sub', cd ? districtLabel(cd) : (r.name[STATE.lang] || r.name.ko));
    var meta0 = STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {};
    var sName = sidoName(meta0) || (r.name[STATE.lang] || r.name.ko);
    var h2 = $('#top6Title'); if (h2) h2.textContent = t('top6Head', sName);
    var kk = $('#top6Kicker'); if (kk) kk.textContent = '② ' + t('top6Kicker', sName);
    grid.innerHTML = top.map(function (p, i) {
      var d = districtOf(p.district), m = catOf(p);
      var media = p.img ? '<img src="' + esc(p.img) + '" alt="' + esc(nameOf(p)) + '" loading="lazy" decoding="async" onerror="this.style.display=\'none\'"><span class="shade"></span>'
        : '<span class="ph" aria-hidden="true">' + m.emoji + '</span><span class="shade"></span>';
      var meta = m.emoji + ' ' + (kindOf(p) || (m[STATE.lang] || m.ko)) + (d ? ' · ' + districtLabel(d) : '');
      return '<button type="button" class="top6-card js-detail" data-id="' + esc(p.id) + '" aria-label="' + esc(nameOf(p)) + '">' + media +
        '<span class="rk">' + (i + 1) + '</span>' +
        '<span class="tx"><span class="nm">' + esc(nameOf(p)) + '</span><span class="mt">' + esc(meta) + '</span></span></button>';
    }).join('');
  }
  function renderCatTiles() {
    var r = STATE.region, wrap = $('#catTiles'); if (!r || !wrap) return;
    function n(cat) { return r.places.filter(function (p) { return p.cat === cat; }).length; }
    var pets = r.places.filter(function (p) { return p.pet; }).length;
    var tiles = [
      ['spot', '🏞️', t('tileSpot'), n('spot'), 'cat:spot'],
      ['eat', '🍽️', t('tileEat'), n('eat'), 'cat:eat'],
      ['stay', '🛏️', t('tileStay'), n('stay'), 'cat:stay'],
      ['act', '🎢', t('tileAct'), n('act'), 'cat:act'],
      ['pet', '🐶', t('tilePet'), pets, 'pet'],
      ['calc', '🧮', t('tileCalc'), '', 'calc'],
      ['partner', '🏢', t('tilePartner'), '', 'partner']
    ];
    wrap.innerHTML = tiles.map(function (x) {
      var pressed = x[0] === 'pet' ? !!STATE.filters.pet : ((x[0] !== 'calc' && x[0] !== 'partner') && STATE.filters.cat === x[0]);
      // v4c: 반려견 타일은 이미 🐶 아이콘(.ci)을 따로 그리므로 라벨 앞의 중복 이모지를 뺀다
      var tileLabel = x[0] === 'pet' ? x[2].replace(/^🐶\s*/, '') : x[2];
      return '<button type="button" class="ctile' + (x[0] === 'pet' ? ' pet' : '') + '" data-tile="' + x[4] + '" aria-pressed="' + pressed + '">' +
        '<span class="ci" aria-hidden="true">' + x[1] + '</span><span class="ct">' + esc(tileLabel) + '</span>' + (x[3] !== '' ? '<span class="cn">' + x[3] + '</span>' : '') + '</button>';
    }).join('');
  }
  function renderDistChips() {
    var wrap = $('#distChips'); if (!wrap) return;
    var opts = [[0, t('distAll')], [5, t('dist5')], [10, t('dist10')], [20, t('dist20')], [50, t('dist50')]];
    wrap.innerHTML = opts.map(function (o) {
      return '<button type="button" class="chip" data-distkm="' + o[0] + '" aria-pressed="' + (Number(STATE.filters.distKm) === o[0]) + '">' + esc(o[1]) + '</button>';
    }).join('');
    paintDistNote();
  }
  function paintDistNote() {
    var el = $('#distNote'); if (!el) return;
    if (!STATE.filters.distKm) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false;
    el.textContent = t('distNote', STATE.filters.distKm + 'km', STATE.geo ? t('distRefGeo') : t('distRefCenter'));
  }
  function renderPetChip() {
    var pc = $('#petChip'); if (pc) pc.setAttribute('aria-pressed', String(!!STATE.filters.pet));
    var nb = $('#nearMeBtn'); if (nb) nb.setAttribute('aria-pressed', String(!!STATE.geo));
  }
  function renderItinMode() {
    $$('#itinMode [data-itinmode]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-itinmode') === STATE.itinMode)); });
    var sd = $('#d');
    var simple = $('#itinSimple'), detail = $('#itinDetail');
    if (simple) simple.hidden = STATE.itinMode !== 'simple';
    if (detail) detail.hidden = STATE.itinMode !== 'detail';
  }
  function populateItinOrigin() {
    var sel = $('#dOrigin'); if (!sel || !STATE.region) return;
    var cur = STATE.itinDetail.origin || 'all';
    var html = '<option value="all">' + esc(t('dOriginCenter')) + '</option>';
    STATE.region.districts.forEach(function (d) { html += '<option value="' + esc(d.id) + '">' + esc(districtLabel(d)) + '</option>'; });
    sel.innerHTML = html;
    sel.value = STATE.region.districts.some(function (d) { return d.id === cur; }) ? cur : 'all';
  }
  function paintItinDetail() {
    var d = STATE.itinDetail;
    $$('#itinDetail [data-dw]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-dw') === d.weather)); });
    $$('#itinDetail [data-dspan]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-dspan') === String(d.span))); });
    $$('#itinDetail [data-dtheme]').forEach(function (b) { b.setAttribute('aria-pressed', String((d.themes || []).indexOf(b.getAttribute('data-dtheme')) >= 0)); });
    $$('#itinDetail [data-dt]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-dt') === tmodeNow())); });
    $$('#itinDetail [data-dp]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-dp') === String(d.people))); });
    $$('#itinDetail [data-db]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-db') === d.budget)); });
    $$('#itinDetail [data-dage]').forEach(function (b) { b.setAttribute('aria-pressed', String((d.ages || []).indexOf(b.getAttribute('data-dage')) >= 0)); });
    $$('#itinDetail [data-dstart]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-dstart') === d.startTime)); });
    var ts = $('#dStart'); if (ts && ts.value !== d.startTime) ts.value = d.startTime;
  }
  function renderSortOptions() {
    var sel = $('#sortSel'); if (!sel) return;
    var opts = [
      ['rec', STATE.lang === 'ko' ? '추천순' : STATE.lang === 'en' ? 'Recommended' : STATE.lang === 'ja' ? 'おすすめ順' : '推荐排序'],
      ['rating', STATE.lang === 'ko' ? '평점순' : STATE.lang === 'en' ? 'Top rated' : STATE.lang === 'ja' ? '評価順' : '评分排序'],
      ['reviews', STATE.lang === 'ko' ? '리뷰순' : STATE.lang === 'en' ? 'Most reviewed' : STATE.lang === 'ja' ? '口コミ順' : '点评最多'],
      ['name', STATE.lang === 'ko' ? '이름순' : STATE.lang === 'en' ? 'Name' : STATE.lang === 'ja' ? '名前順' : '名称排序'],
      ['dist', t('sortDist')]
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
    window.__JD_STATE.regionCacheIds = Object.keys(STATE.regionCache);
    window.__JD_STATE.prefetched = Object.keys(STATE.prefetchStarted);
    window.__JD_STATE.retries = window.__JD_STATE.retries || 0;
    window.__JD_STATE.hubDistrict = (STATE.dhc && STATE.dhc.open) ? STATE.dhc.district : null;
    window.__JD_STATE.hubPins = STATE.hubPins !== false;
    window.__JD_STATE.hubPinsShown = (STATE.map && STATE.map.hubPins) || 0;
    window.__JD_STATE.lang = STATE.lang;
    window.__JD_STATE.pet = !!STATE.filters.pet;
    window.__JD_STATE.distKm = Number(STATE.filters.distKm) || 0;
    window.__JD_STATE.itinMode = STATE.itinMode;
    window.__JD_STATE.largeText = !!STATE.large;
    window.__JD_STATE.textSize = STATE.textSize;
    window.__JD_STATE.tab = STATE.activeTab;
    window.__JD_STATE.routeDraw = !!STATE.routeDraw;
    window.__JD_STATE.mapMode = STATE.region ? mapMode() : 'hub';
    window.__JD_STATE.hubDistrict = (STATE.dhc && STATE.dhc.open) ? STATE.dhc.district : null;
    window.__JD_STATE.charCount = STATE.region ? STATE.region.districts.filter(function (d) { return !!d.char; }).length : 0;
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
    return (p.rating || 3.5) * 10 + tr + Math.log10((p.reviews || 0) + 1) * 1.8 + (p.cat === 'spot' ? 4 : 0);
  }
  function filteredList() {
    var r = STATE.region; if (!r) return [];
    var f = STATE.filters, q = normStr(f.q);
    var ref = STATE.geo || (r.center ? { lat: r.center[0], lng: r.center[1] } : null);
    var arr = r.places.filter(function (p) {
      if (f.district !== 'all' && p.district !== f.district) return false;
      if (f.cat !== 'all' && p.cat !== f.cat) return false;
      if (f.pet && !p.pet) return false;
      if (f.distKm > 0 && ref && haversine(ref, p) > f.distKm) return false;
      return matchQ(p, q);
    });
    if (f.sort === 'dist' && ref) arr = arr.slice().sort(function (a, b) { return haversine(ref, a) - haversine(ref, b); });
    else if (f.sort === 'rating') arr = arr.slice().sort(function (a, b) { return (b.rating || 0) - (a.rating || 0) || (b.reviews || 0) - (a.reviews || 0); });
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
    var mmode = mapMode();
    if (mmode === 'overview') $('#mapTitle').textContent = t('mapTitleOverview', STATE.region.districts.length);
    else if (mmode === 'district') $('#mapTitle').textContent = t('mapTitleDistrict', districtLabel(dist), fmtNum(list.length));
    else $('#mapTitle').textContent = t('mapTitlePlaces', fmtNum(list.length));
    var backBtn = $('#mapLevelBack'); if (backBtn) backBtn.hidden = (STATE.filters.district === 'all');
    renderMap();
    renderCards(list);
    updateState({ filtered: list.length, count: total, mapPins: STATE.map.pins });
    updateChipsPressed();
    if (STATE.dhc && STATE.dhc.open) paintDhcTabs();
  }
  function updateChipsPressed() {
    $$('#districtChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-district') === STATE.filters.district)); });
    $$('#areaChips .area-chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-area-district') === STATE.filters.district)); });
    $$('#catChips .chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-cat') === STATE.filters.cat)); });
  }

  /* ═══════════ 10. 지도 (v4e — 강원도착 v47식 캐릭터 핀·겹침 0·구→장소 계층·번호 핀 동선) ═══════════ */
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
  // 닫힌 곡선을 부드럽게 잇는 SVG path (Catmull-Rom → cubic Bezier) — 강원도착 실루엣 느낌
  function smoothClosedPath(pts) {
    if (!pts || !pts.length) return '';
    var n = pts.length;
    if (n < 3) return '';
    var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      var c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ' C' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
    }
    return d + 'Z';
  }
  function landPathFrom(pts, expand) {
    var hull = convexHull(pts); if (hull.length < 3) return '';
    var cx = 0, cy = 0, i;
    for (i = 0; i < hull.length; i++) { cx += hull[i][0]; cy += hull[i][1]; }
    cx /= hull.length; cy /= hull.length;
    var out = hull.map(function (q) { return [cx + (q[0] - cx) * expand, cy + (q[1] - cy) * expand]; });
    return smoothClosedPath(out);
  }
  // 지도 모드: overview=구 캐릭터 핀 / district=선택한 구의 장소 핀 / places=검색·필터 결과 장소 핀
  function mapMode() {
    var f = STATE.filters, r = STATE.region;
    if (!r) return 'overview';
    if (f.district && f.district !== 'all') return 'district';
    if (normStr(f.q) || f.cat !== 'all' || f.pet || Number(f.distKm) > 0) return 'places';
    return 'overview';
  }
  var _measureCtx = null;
  function mapFontPx(base) { return Math.round(base * curScale * 10) / 10; }
  function textWidthPx(txt, fontPx) {
    try {
      if (!_measureCtx) { var c = document.createElement('canvas'); _measureCtx = c.getContext('2d'); }
      _measureCtx.font = '400 ' + fontPx + 'px Jua, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
      var w = _measureCtx.measureText(String(txt)).width;
      if (w > 0) return w;
    } catch (e) {}
    return String(txt).length * fontPx * 0.92;
  }
  function hitsRect(a, b) {
    return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  }
  // 구 캐릭터 핀 박스(아바타+이름표) 겹침 0 — 약한 스프링(원래 자리) + 강한 반발(겹침 해소)
  function layoutBoxes(items, W, H) {
    var pad = 4, i, j, it, iter;
    var minX = pad, maxX = W - pad, minY = pad, maxY = H - pad;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      it.ox = Math.max(minX + it.w / 2, Math.min(maxX - it.w / 2, it.x));
      it.oy = Math.max(minY + it.h / 2, Math.min(maxY - it.h / 2, it.y));
      it.x = it.ox; it.y = it.oy;
    }
    function separate(springW) {
      for (var k = 0; k < 260; k++) {
        var moved = false;
        for (i = 0; i < items.length; i++) for (j = i + 1; j < items.length; j++) {
          var a = items[i], b = items[j];
          var dx = b.x - a.x, dy = b.y - a.y;
          var ox = (a.w + b.w) / 2 + 2 - Math.abs(dx);
          var oy = (a.h + b.h) / 2 + 2 - Math.abs(dy);
          if (ox > 0 && oy > 0) {
            moved = true;
            if (ox < oy) { var sx = (dx >= 0 ? 1 : -1) * ox / 2; a.x -= sx; b.x += sx; }
            else { var sy = (dy >= 0 ? 1 : -1) * oy / 2; a.y -= sy; b.y += sy; }
          }
        }
        for (i = 0; i < items.length; i++) {
          it = items[i];
          it.x += (it.ox - it.x) * springW;
          it.y += (it.oy - it.y) * springW;
          it.x = Math.max(minX + it.w / 2, Math.min(maxX - it.w / 2, it.x));
          it.y = Math.max(minY + it.h / 2, Math.min(maxY - it.h / 2, it.y));
        }
        if (!moved && k > 30) break;
      }
    }
    separate(0.012);
    separate(0);   // 마지막에는 스프링 없이 겹침을 완전히 정리
    return items;
  }
  function applyFit(pts, W, H) {
    var m = STATE.map;
    if (!pts || !pts.length) { m.s = 1; m.x = 0; m.y = 0; return; }
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach(function (q) { if (q[0] < minX) minX = q[0]; if (q[0] > maxX) maxX = q[0]; if (q[1] < minY) minY = q[1]; if (q[1] > maxY) maxY = q[1]; });
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var w = Math.max(10, maxX - minX), h = Math.max(10, maxY - minY);
    var padX = Math.min(72, W * 0.19), padY = Math.min(72, H * 0.19);
    var f = Math.min((W - padX * 2) / w, (H - padY * 2) / h);
    f = Math.max(1.05, Math.min(5.5, f));
    m.s = Math.round(f * 100) / 100;
    var x = W / 2 - m.s * cx, y = H / 2 - m.s * cy;
    m.x = Math.min(0, Math.max(W - m.s * W, x));
    m.y = Math.min(0, Math.max(H - m.s * H, y));
  }
  function renderMap() {
    var r = STATE.region; if (!r) return;
    var wrap = $('#mapWrap'), svg = $('#mapSvg'); if (!wrap || !svg) return;
    var W = wrap.clientWidth || 360, H = wrap.clientHeight || 360;
    STATE.map.W = W; STATE.map.H = H;
    var proj = STATE.map.proj = setupProjection(r, W, H);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    var mode = mapMode();
    var list = window.__jdList || [];
    var b = r.bbox, midLat = (b[0] + b[2]) / 2, k = Math.cos(midLat * Math.PI / 180);

    // ── 자동 맞춤: 구(district)·필터 결과(places)에 맞춰 확대. overview 는 전체 보기 ──
    var fitKey = mode === 'district' ? ('d|' + STATE.filters.district + '|' + W + 'x' + H)
      : (mode === 'places' ? ('p|' + normStr(STATE.filters.q) + '|' + STATE.filters.cat + '|' + (STATE.filters.pet ? 1 : 0) + '|' + (Number(STATE.filters.distKm) || 0) + '|' + list.length + '|' + W + 'x' + H)
        : 'ov|' + W + 'x' + H);
    if (STATE.map.fitKey !== fitKey) {
      STATE.map.fitKey = fitKey;
      if (mode === 'overview') { STATE.map.s = 1; STATE.map.x = 0; STATE.map.y = 0; }
      else {
        var fp = [];
        if (mode === 'district') {
          r.places.forEach(function (p) { if (p.district === STATE.filters.district) fp.push(proj(p.lat, p.lng)); });
          var d0 = districtOf(STATE.filters.district);
          if (d0 && d0.center) fp.push(proj(d0.center[0], d0.center[1]));
          else if (d0 && d0.hub) fp.push(proj(d0.hub.lat, d0.hub.lng));
        } else {
          list.slice(0, 40).forEach(function (p) { fp.push(proj(p.lat, p.lng)); });
        }
        applyFit(fp, W, H);
      }
    }

    // grid
    var grid = '';
    var step = (b[2] - b[0]) > 1.6 ? 0.5 : (b[2] - b[0]) > 0.6 ? 0.25 : 0.05;
    for (var la = Math.ceil(b[0] / step) * step; la < b[2]; la += step) {
      var gy = proj(la, b[1])[1]; grid += '<line x1="0" x2="' + W + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '"/>';
    }
    for (var ln = Math.ceil(b[1] / step) * step; ln < b[3]; ln += step) {
      var gx = proj(b[0], ln)[0]; grid += '<line x1="' + gx.toFixed(1) + '" x2="' + gx.toFixed(1) + '" y1="0" y2="' + H + '"/>';
    }

    // 시·도 실루엣(전체 점 볼록 껍질을 부드럽게) + 구 실루엣
    var landD = landPathFrom(r.places.map(function (p) { return proj(p.lat, p.lng); }), 1.09);
    var hulls = '';
    r.districts.forEach(function (d, di) {
      var pts = r.places.filter(function (p) { return p.district === d.id; }).map(function (p) { return proj(p.lat, p.lng); });
      if (!pts.length) return;
      var col = HULL_COLORS[di % HULL_COLORS.length];
      var hull = convexHull(pts);
      if (hull.length >= 3) {
        var hcx = 0, hcy = 0; hull.forEach(function (q) { hcx += q[0]; hcy += q[1]; }); hcx /= hull.length; hcy /= hull.length;
        var dh = smoothClosedPath(hull.map(function (q) { return [hcx + (q[0] - hcx) * 1.04, hcy + (q[1] - hcy) * 1.04]; }));
        var hsel = (mode === 'district' && STATE.filters.district === d.id) ? ' sel' : '';
        hulls += '<path class="district-hull' + hsel + '" data-district="' + esc(d.id) + '" d="' + dh + '" style="fill:' + col + ';stroke:' + col + '"/>';
      }
    });

    // ── pins & labels (화면 좌표계: 확대·이동해도 핀·이름표 크기는 일정) ──
    var pinLayer = '', hubsHtml = '', labelLayer = '', hubN = 0, layoutInfo = [], overlapN = 0;
    if (STATE.hubPins !== false) {
      var fp1 = mapFontPx(10), avR = 11, items = [];
      r.districts.forEach(function (d) {
        var anc = null;
        if (d.center && typeof d.center[0] === 'number') anc = proj(d.center[0], d.center[1]);
        else if (d.hub) anc = proj(d.hub.lat, d.hub.lng);
        if (!anc) return;
        var txt = districtLabel(d);
        var tw = textWidthPx(txt, fp1) + 12;
        var ph = Math.max(18, Math.round(fp1 + 7));
        var w = avR * 2 + 3 + tw, h = Math.max(avR * 2, ph);
        var side = anc[0] > W * 0.66 ? 'l' : 'r';
        var bcx = side === 'r' ? anc[0] + (w / 2 - avR) : anc[0] - (w / 2 - avR);
        items.push({ id: d.id, d: d, side: side, w: w, h: h, pillW: tw, pillH: ph, text: txt, ax: anc[0], ay: anc[1], x: bcx, y: anc[1] });
      });
      layoutBoxes(items, W, H);
      hubN = items.length;
      for (var oi = 0; oi < items.length; oi++) for (var oj = oi + 1; oj < items.length; oj++) {
        var A = items[oi], B = items[oj];
        if (Math.abs(A.x - B.x) < (A.w + B.w) / 2 - 0.5 && Math.abs(A.y - B.y) < (A.h + B.h) / 2 - 0.5) overlapN++;
      }
      var showD = (mode === 'overview');
      items.forEach(function (it) {
        var avcx = it.side === 'r' ? it.x - it.w / 2 + avR : it.x + it.w / 2 - avR;
        var avcy = it.y;
        var sel = (STATE.dhc && STATE.dhc.open && STATE.dhc.district === it.id) ? ' sel' : '';
        var aria = STATE.routeDraw ? t('districtPinRouteAria', it.text) : t('districtPinAria', it.text, it.d.count);
        var avatar = it.d.char
          ? '<circle class="dpin-bg" r="' + avR + '"></circle><image class="dpin-img" href="' + esc(it.d.char) + '" x="' + (-avR + 1.5) + '" y="' + (-avR + 1.5) + '" width="' + (avR * 2 - 3) + '" height="' + (avR * 2 - 3) + '" clip-path="url(#dpinClip)" preserveAspectRatio="xMidYMid slice"></image><circle class="dpin-ring" r="' + avR + '"></circle>'
          : '<circle class="dpin-bg" r="' + avR + '"></circle><text class="dpin-emo" text-anchor="middle" y="3.6">' + esc(it.d.emoji || '🏷️') + '</text><circle class="dpin-ring" r="' + avR + '"></circle>';
        hubsHtml += '<g class="pin-g hub-pin dpin' + sel + '" data-hub-district="' + esc(it.id) + '" data-id="' + esc(it.id) + '" data-bx="' + avcx.toFixed(1) + '" data-by="' + avcy.toFixed(1) + '" role="button" tabindex="0" aria-label="' + esc(aria) + '">' +
          '<circle class="hit" r="18"></circle>' + avatar + '</g>';
        if (showD) {
          var lx = it.side === 'r' ? avcx + avR + 3 : avcx - avR - 3 - it.pillW;
          labelLayer += '<g class="district-label-g" data-hub-district="' + esc(it.id) + '" data-bx="' + avcx.toFixed(1) + '" data-by="' + avcy.toFixed(1) + '" data-ox="' + (lx - avcx).toFixed(1) + '" data-oy="' + (-it.pillH / 2).toFixed(1) + '">' +
            '<rect class="pin-label-bg" x="0" y="0" width="' + it.pillW.toFixed(1) + '" height="' + it.pillH + '" rx="' + (it.pillH / 2) + '"></rect>' +
            '<text class="district-label pin-label" x="' + (it.pillW / 2).toFixed(1) + '" y="' + (it.pillH / 2).toFixed(1) + '" text-anchor="middle" dominant-baseline="central" style="font-size:' + fp1 + 'px">' + esc(it.text) + '</text></g>';
        }
        layoutInfo.push({ id: it.id, x: Math.round(avcx * 10) / 10, y: Math.round(avcy * 10) / 10, w: Math.round(it.w * 10) / 10, h: it.h, txt: it.text });
      });
    }

    // 장소 핀 (구 선택 또는 검색·필터 결과) — 라벨은 8방향 후보 중 겹치지 않는 자리, 없으면 숨김
    if (mode !== 'overview') {
      var plist = list.slice(0, 40);
      var fpx = mapFontPx(10.5), rr = 5;
      var px0 = STATE.map.x, py0 = STATE.map.y, sc0 = STATE.map.s;
      var itemsP = plist.map(function (p) {
        var q = proj(p.lat, p.lng);
        return { p: p, bx: q[0], by: q[1], sx: px0 + sc0 * q[0], sy: py0 + sc0 * q[1] };
      });
      var placed = [];
      var dotRects = itemsP.map(function (it) { return { x: it.sx - rr - 1.5, y: it.sy - rr - 1.5, w: (rr + 1.5) * 2, h: (rr + 1.5) * 2 }; });
      var prio = itemsP.slice().sort(function (a, b2) {
        function pr(it) { return (STATE.selectedId === it.p.id ? 0 : (STATE.route.indexOf(it.p.id) >= 0 ? 1 : 2)); }
        return pr(a) - pr(b2);
      });
      prio.forEach(function (it) {
        var nm = nameOf(it.p); if (nm.length > 12) nm = nm.slice(0, 11) + '…';
        var lw = textWidthPx(nm, fpx) + 12, lh = Math.max(18, Math.round(fpx + 7));
        var cands = [
          [it.sx + rr + 4, it.sy - lh / 2],
          [it.sx - rr - 4 - lw, it.sy - lh / 2],
          [it.sx - lw / 2, it.sy - rr - 4 - lh],
          [it.sx - lw / 2, it.sy + rr + 4],
          [it.sx + rr + 2, it.sy - rr - 4 - lh + 4],
          [it.sx + rr + 2, it.sy + rr + 4 - 4],
          [it.sx - rr - 2 - lw, it.sy - rr - 4 - lh + 4],
          [it.sx - rr - 2 - lw, it.sy + rr + 4 - 4]
        ];
        var chosen = null;
        for (var ci = 0; ci < cands.length; ci++) {
          var rect = { x: cands[ci][0], y: cands[ci][1], w: lw, h: lh };
          if (rect.x < 3 || rect.y < 3 || rect.x + rect.w > W - 3 || rect.y + rect.h > H - 3) continue;
          var bad = false, kk;
          for (kk = 0; kk < dotRects.length && !bad; kk++) { if (hitsRect(rect, dotRects[kk])) bad = true; }
          for (kk = 0; kk < placed.length && !bad; kk++) { if (hitsRect(rect, placed[kk])) bad = true; }
          if (!bad) { chosen = rect; break; }
        }
        it.lw = lw; it.lh = lh; it.labelText = nm; it.labelRect = chosen;
        if (chosen) placed.push(chosen);
      });
      itemsP.forEach(function (it) {
        var p = it.p, m = catOf(p);
        var sel = STATE.selectedId === p.id ? ' sel' : '';
        var inR = STATE.route.indexOf(p.id) >= 0;
        var aria = STATE.routeDraw ? t('placePinRouteAria', nameOf(p)) : t('placePinAria', nameOf(p));
        pinLayer += '<g class="pin-g ppin' + sel + (inR ? ' in-route' : '') + '" data-id="' + esc(p.id) + '" data-bx="' + it.bx.toFixed(1) + '" data-by="' + it.by.toFixed(1) + '" role="button" tabindex="0" aria-label="' + esc(aria) + '">' +
          '<circle class="hit" r="12"></circle><circle class="pin" r="' + rr + '" fill="' + m.color + '"></circle><circle class="pin-core" r="1.7"></circle></g>';
      });
      itemsP.forEach(function (it) {
        if (!it.labelRect) return;
        var ox = it.labelRect.x - it.sx, oy = it.labelRect.y - it.sy;
        var sel = STATE.selectedId === it.p.id ? ' sel' : '';
        labelLayer += '<g class="place-label-g' + sel + '" data-id="' + esc(it.p.id) + '" data-bx="' + it.bx.toFixed(1) + '" data-by="' + it.by.toFixed(1) + '" data-ox="' + ox.toFixed(1) + '" data-oy="' + oy.toFixed(1) + '">' +
          '<rect class="pin-label-bg" x="0" y="0" width="' + it.lw.toFixed(1) + '" height="' + it.lh + '" rx="' + (it.lh / 2) + '"></rect>' +
          '<text class="place-label pin-label" x="' + (it.lw / 2).toFixed(1) + '" y="' + (it.lh / 2).toFixed(1) + '" text-anchor="middle" dominant-baseline="central" style="font-size:' + fpx + 'px">' + esc(it.labelText) + '</text></g>';
      });
    }

    var routeHtml = renderRouteSvg(proj, W, H);
    var routeTop = renderRouteStopsSvg(proj);
    var itinHtml = renderItinSvg(proj);

    svg.innerHTML =
      '<defs><clipPath id="dpinClip"><circle r="11"></circle></clipPath></defs>' +
      '<g id="mapView" transform="translate(' + STATE.map.x.toFixed(1) + ' ' + STATE.map.y.toFixed(1) + ') scale(' + STATE.map.s.toFixed(3) + ')">' +
        '<g class="map-grid">' + grid + '</g>' +
        '<g id="mapLand">' + (landD ? '<path class="map-land" d="' + landD + '"/>' : '') + '</g>' +
        '<g id="mapHulls">' + hulls + '</g>' +
        '<g id="mapRoute">' + routeHtml + '</g>' +
      '</g>' +
      '<g id="mapPins">' + pinLayer + '</g>' +
      '<g id="mapHubs"' + ((mode === 'overview' && STATE.hubPins !== false) ? '' : ' style="display:none"') + '>' + hubsHtml + '</g>' +
      '<g id="mapLabels">' + labelLayer + '</g>' +
      '<g id="mapTop" transform="translate(' + STATE.map.x.toFixed(1) + ' ' + STATE.map.y.toFixed(1) + ') scale(' + STATE.map.s.toFixed(3) + ')">' +
        '<g id="mapItin">' + itinHtml + '</g>' +
        '<g id="mapRouteTop">' + routeTop + '</g>' +
      '</g>';

    STATE.map.pins = list.length;
    STATE.map.hubPins = hubN;
    STATE.map.mode = mode;
    updatePinLayer();
    var cap = $('#mapCaption');
    if (cap) cap.textContent = t(STATE.routeDraw ? 'mapCaptionRoute' : (mode === 'overview' ? 'mapCaption' : 'mapCaptionPlaces'));
    var back = $('#mapLevelBack');
    if (back) { back.hidden = (STATE.filters.district === 'all'); back.setAttribute('aria-label', t('levelBackAria')); back.title = t('levelBackAria'); }
    var hb = $('#mapHubToggle'); if (hb) hb.setAttribute('aria-pressed', String(STATE.hubPins !== false));
    window.__JD_STATE.mapMode = mode;
    window.__JD_STATE.mapPinLayout = layoutInfo;
    window.__JD_STATE.mapPinOverlaps = overlapN;
    window.__JD_STATE.mapLabelsShown = $$('#mapLabels .pin-label').length;
    window.__JD_STATE.hubPinsShown = (mode === 'overview' && STATE.hubPins !== false) ? hubN : 0;
    window.__JD_MAP = { mode: mode, layout: layoutInfo, overlaps: overlapN, labelCount: window.__JD_STATE.mapLabelsShown };
    paintMapPanUI();
  }
  function updatePinLayer() {
    var m = STATE.map, x = m.x, y = m.y, s = m.s;
    var els = $$('#mapPins [data-bx], #mapHubs [data-bx], #mapLabels [data-bx]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var bx = parseFloat(el.getAttribute('data-bx')), by = parseFloat(el.getAttribute('data-by'));
      var ox = parseFloat(el.getAttribute('data-ox') || '0'), oy = parseFloat(el.getAttribute('data-oy') || '0');
      el.setAttribute('transform', 'translate(' + (x + s * bx + ox).toFixed(1) + ' ' + (y + s * by + oy).toFixed(1) + ')');
    }
  }
  function mapTransform() {
    var g = $('#mapView'); if (!g) return;
    var tr = 'translate(' + STATE.map.x.toFixed(1) + ' ' + STATE.map.y.toFixed(1) + ') scale(' + STATE.map.s.toFixed(3) + ')';
    g.setAttribute('transform', tr);
    var g2 = $('#mapTop'); if (g2) g2.setAttribute('transform', tr);
    updatePinLayer();
  }
  // v4g: 모바일 스크롤 우선 지도 — 기본(1배율·잠금)은 touch-action: pan-y 로 페이지 스크롤이 그대로 동작하고,
  //      ✋ 이동 토글 또는 확대(scale>1.01) 시에만 touch-action: none 으로 한 손가락 이동을 허용한다.
  function mapFreePan() {
    return STATE.map.panUnlocked === true || STATE.map.s > 1.01;
  }
  function paintMapPanUI() {
    var wrapEl = $('#mapWrap');
    var free = mapFreePan();
    if (wrapEl) {
      wrapEl.classList.toggle('can-pan', free);
      wrapEl.classList.toggle('pan-locked', !free);
    }
    var unlock = STATE.map.panUnlocked === true;
    var btn = $('#mapPanToggle');
    if (btn) {
      btn.setAttribute('aria-pressed', String(unlock));
      var lab = t(unlock ? 'mapPanAriaOn' : 'mapPanAriaOff');
      btn.setAttribute('aria-label', lab); btn.title = lab;
      var ic = $('#mapPanIcon'); if (ic) ic.textContent = unlock ? '✋' : '🔒';
      var tx = $('#mapPanTx'); if (tx) tx.textContent = t('mapPanBtn');
    }
    if (window.__JD_STATE) {
      window.__JD_STATE.mapScale = STATE.map.s;
      window.__JD_STATE.mapPanUnlocked = unlock;
      window.__JD_STATE.mapFreePan = free;
    }
  }
  function zoomMap(factor) {
    var m = STATE.map;
    var ns = Math.max(1, Math.min(8, m.s * factor));
    var f = ns / m.s;
    m.x = m.W / 2 - (m.W / 2 - m.x) * f;
    m.y = m.H / 2 - (m.H / 2 - m.y) * f;
    m.s = ns;
    if (ns === 1) { m.x = 0; m.y = 0; }
    m.fitKey = m.fitKey; // 확대 상태 유지(리사이즈 전까지 자동 맞춤 반복 안 함)
    mapTransform();
    paintMapPanUI();
  }
  function resetMapView() {
    STATE.map.panUnlocked = false;
    var r = STATE.region, mode = mapMode();
    if (r && mode !== 'overview') {
      var proj = STATE.map.proj, W = STATE.map.W, H = STATE.map.H, fp = [];
      if (mode === 'district') {
        r.places.forEach(function (p) { if (p.district === STATE.filters.district) fp.push(proj(p.lat, p.lng)); });
      } else {
        (window.__jdList || []).slice(0, 40).forEach(function (p) { fp.push(proj(p.lat, p.lng)); });
      }
      applyFit(fp, W, H);
    } else { STATE.map.s = 1; STATE.map.x = 0; STATE.map.y = 0; }
    mapTransform();
    paintMapPanUI();
  }
  function renderRouteSvg(proj, W, H) {
    var route = STATE.route; if (!route || !route.length) return '';
    var rd = STATE.routeData;
    var html = '';
    if (route.length >= 2) {
      if (rd && rd.geom && rd.geom.length) {
        var pts = rd.geom.map(function (c) { return proj(c[1], c[0]); });
        html += '<polyline class="route-line" points="' + pts.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') + '"/>';
      } else {
        var pts2 = route.map(function (id) { var sp = SIDO_PLACE(id); return sp ? proj(sp.lat, sp.lng) : null; }).filter(Boolean);
        if (pts2.length >= 2) html += '<polyline class="route-line est" points="' + pts2.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' ') + '"/>';
      }
    }
    return html;
  }
  // 번호 핀(①→②→③) — 핀·이름표 위에 그려 가려지지 않게 별도 최상위 레이어에
  function renderRouteStopsSvg(proj) {
    var route = STATE.route; if (!route || !route.length) return '';
    var html = '', kk = 1 / Math.max(1, STATE.map.s);
    route.forEach(function (id, i) {
      var p = SIDO_PLACE(id); if (!p) return;
      var q = proj(p.lat, p.lng);
      html += '<g class="route-stop' + (STATE.selectedId === id ? ' sel' : '') + '" data-id="' + esc(id) + '" transform="translate(' + q[0].toFixed(1) + ' ' + q[1].toFixed(1) + ')" style="cursor:pointer">' +
        '<circle r="' + (11 * kk).toFixed(2) + '" style="stroke-width:' + (2 * kk).toFixed(2) + '"></circle><text style="font-size:' + (12 * kk).toFixed(2) + 'px">' + (i + 1) + '</text></g>';
    });
    return html;
  }
  function renderItinSvg(proj) {
    if (!STATE.itinIds || !STATE.itinIds.length) return '';
    var html = '', kk = 1 / Math.max(1, STATE.map.s);
    STATE.itinIds.forEach(function (id, i) {
      var p = SIDO_PLACE(id); if (!p) return;
      var q = proj(p.lat, p.lng);
      html += '<g class="itin-pin" data-id="' + esc(id) + '" transform="translate(' + (q[0] + 9 * kk).toFixed(1) + ' ' + (q[1] - 9 * kk).toFixed(1) + ')" style="cursor:pointer">' +
        '<circle r="' + (9.5 * kk).toFixed(2) + '" style="stroke-width:' + (2 * kk).toFixed(2) + '"></circle><text style="font-size:' + (11.5 * kk).toFixed(2) + 'px">' + (i + 1) + '</text></g>';
    });
    return html;
  }
  function SIDO_PLACE(id) {
    if (!STATE.region) return null;
    var h = hubOfId(id);
    if (h) {
      var dd = h.d, hb = h.hub;
      return { id: id, name: hb.name, nameTr: hb.nameTr, cat: 'hub', district: dd.id, lat: hb.lat, lng: hb.lng,
               summary: noteOfDistrict(dd), kind: hubKindLabel(hb.kind), trust: 'green',
               source: '대한민국 교통 거점 (2026.12)', verifiedAt: '2026.12', _hub: true };
    }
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
    $$('#mapLabels .place-label-g').forEach(function (g) { g.classList.toggle('sel', g.getAttribute('data-id') === id); });
    $$('#mapRoute .route-stop').forEach(function (g) { g.classList.toggle('sel', g.getAttribute('data-id') === id); });
    $$('#placeCards .pcard').forEach(function (c) { c.classList.toggle('sel', c.getAttribute('data-id') === id); });
    var card = $('#placeCards .pcard[data-id="' + CSS.escape(id) + '"]');
    if (card && opts !== 'noScroll') {
      try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    }
  }

  /* ═══════════ 11. 카드 목록 ═══════════ */
  function cardHTML(p) {
    var l = STATE.lang, m = catOf(p);
    var dd = districtOf(p.district);
    var dlabel = districtLabel(dd) || p.district;
    var inRoute = STATE.route.indexOf(p.id) >= 0;
    var nm = nameOf(p);
    var sum = summaryOf(p);
    var trust = p.trust || 'yellow';
    var facts = [];
    var at = addrText(p);
    if (at) facts.push('📍 ' + at);
    var ht = hoursText(p);
    if (ht) facts.push('🕒 ' + ht);
    else if (p.period && l === 'ko') facts.push('📅 ' + p.period);
    if (l === 'ko') {
      if (p.price) facts.push('💰 ' + p.price);
      else if (p.fee) facts.push('🎟 ' + p.fee);
    }
    var kk = kindOf(p);
    if (kk) facts.push('🏷️ ' + kk);
    var media = p.img
      ? '<img src="' + esc(p.img) + '" alt="' + esc(nm) + '" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">'
      : '<div class="ph" aria-hidden="true">' + m.emoji + '<small>' + esc(m[l] || m.ko) + '</small></div>';
    var rating = typeof p.rating === 'number' ? '★ ' + p.rating + ' · ' + fmtNum(p.reviews) : '';
    var ytQ = encodeURIComponent(p.name + (STATE.region ? ' ' + (STATE.region.name.ko || '') : '') + ' 여행');
    var igQ = encodeURIComponent(p.name.replace(/\s+/g, ''));
    var urls = dirUrls(p);
    var tmv = tmodeNow(), tmlabel = tmodeLabel(tmv), umode = tmodeUrlMode(tmv);
    var bookUrl = p.website || p.mapsUrl || p.link || urls.naver;
    var parkHtml = p.parking ? '<div class="pcard-parking">🅿️ ' + esc(parkingText(p)) + '</div>' : '';
    return '<article class="pcard' + (STATE.selectedId === p.id ? ' sel' : '') + '" data-id="' + esc(p.id) + '" style="--cc:' + m.color + '">' +
      '<div class="pcard-media js-detail" role="button" tabindex="0" aria-label="' + esc(nm) + '">' + media +
        '<div class="pcard-badges"><span class="badge cat">' + m.emoji + ' ' + esc(m[l] || m.ko) + '</span>' +
        (p.pet ? '<span class="badge pet-badge">🐶</span>' : '') + '</div>' +
      '</div>' +
      '<div class="pcard-body">' +
        '<h3 class="pcard-name js-detail">' + esc(nm) + '</h3>' +
        '<div class="pcard-meta"><span class="trust-dot ' + trust + '" title="' + esc(trustLabel(trust)) + '"></span><span class="trust-emoji" aria-hidden="true">' + TRUST[trust].emoji + '</span><span>' + esc(trustLabel(trust)) + '</span>' +
          '<span class="sep">·</span><span>' + esc(dlabel) + '</span>' +
          (rating ? '<span class="sep">·</span><span>' + esc(rating) + '</span>' : '') + '</div>' +
        '<p class="pcard-sum">' + esc(sum) + '</p>' +
        '<div class="pcard-facts">' + facts.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</div>' +
        '<div class="pcard-eta" data-leg="1" data-eta-state="unset" data-eta-mode="car" aria-live="polite"></div>' +
        parkHtml +
        '<div class="pcard-actions">' +
          '<button class="btn cta js-detail" type="button">' + (l === 'ko' ? '상세' : l === 'en' ? 'Details' : l === 'ja' ? '詳細' : '详情') + '</button>' +
          '<button class="btn ghost js-route" type="button" data-id="' + esc(p.id) + '">' + (inRoute ? t('dInRoute') : t('dAddRoute')) + '</button>' +
          '<a class="btn ghost sm book-btn" href="' + esc(bookUrl) + '" target="_blank" rel="noopener">' + esc(t('cardBook')) + '</a>' +
          '<button class="btn ghost sm edit-btn js-inquiry" type="button" data-id="' + esc(p.id) + '">' + esc(t('cardEdit')) + '</button>' +
        '</div>' +
        '<div class="pcard-dirs">' +
          '<span class="pcard-dirmode">' + esc(tmlabel) + '</span>' +
          '<a class="dir-link nv" data-mode="' + esc(umode) + '" href="' + esc(urls.naver) + '" target="_blank" rel="noopener" aria-label="' + esc(dirAria('dirNv', tmv)) + '" title="' + esc(dirAria('dirNv', tmv)) + '">' + esc(t('dirNv')) + '</a>' +
          '<a class="dir-link kk" data-mode="' + esc(umode) + '" href="' + esc(urls.kakao) + '" target="_blank" rel="noopener" aria-label="' + esc(dirAria('dirKk', tmv)) + '" title="' + esc(dirAria('dirKk', tmv)) + '">' + esc(t('dirKk')) + '</a>' +
          '<a class="dir-link gg" data-mode="' + esc(umode) + '" href="' + esc(urls.google) + '" target="_blank" rel="noopener" aria-label="' + esc(dirAria('dirGg', tmv)) + '" title="' + esc(dirAria('dirGg', tmv)) + '">' + esc(t('dirGg')) + '</a>' +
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
    try { paintCardEtas(); } catch (e) {}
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
    var hb = $('#dhcAddRoute');
    if (hb && STATE.dhc && STATE.dhc.open) {
      var d = districtOf(STATE.dhc.district);
      if (d) hb.textContent = STATE.route.indexOf(hubRouteId(d)) >= 0 ? t('hubInRoute') : t('hubAddRoute');
    }
  }
  function routeDistanceEst(mode) {
    mode = mode || tmodeNow();
    var km = 0, min = 0, legs = [];
    for (var i = 0; i < STATE.route.length - 1; i++) {
      var a = SIDO_PLACE(STATE.route[i]), b = SIDO_PLACE(STATE.route[i + 1]);
      if (!a || !b) continue;
      var e = legEstimates(haversine(a, b));
      var l = mode === 'walk' ? { km: e.walkKm, min: e.walkMin } : (mode === 'bus' ? { km: e.busKm, min: e.busMin } : { km: e.carKm, min: e.carMin });
      km += l.km; min += l.min; legs.push(l);
    }
    return { km: km, min: min, legs: legs };
  }
  function calcRoute() {
    var seq = ++STATE.routeSeq;
    if (STATE.routeTimer) clearTimeout(STATE.routeTimer);
    if (STATE.route.length < 2) { STATE.routeData = null; renderRoute(); if (STATE.region) renderMap(); return; }
    var mode = tmodeNow();
    var est = routeDistanceEst(mode);
    STATE.routeData = { src: 'est', mode: mode, km: est.km, min: est.min, geom: null, legs: est.legs };
    renderRoute();
    if (STATE.region) renderMap();
    if (mode !== 'car') return;   /* OSRM은 자가용 도로 경로만 — 대중교통·도보는 직선거리 추정 */
    if (!/^https?:$/.test(location.protocol) || !window.fetch) return;
    var coords = STATE.route.map(function (id) { var p = SIDO_PLACE(id); return p.lng.toFixed(5) + ',' + p.lat.toFixed(5); }).join(';');
    var ctrl = window.AbortController ? new AbortController() : null;
    var to = setTimeout(function () { if (ctrl) try { ctrl.abort(); } catch (e) {} }, 5000);
    fetch('https://router.project-osrm.org/route/v1/driving/' + coords + '?overview=full&geometries=geojson&steps=false', ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) { if (!r.ok) throw new Error('osrm ' + r.status); return r.json(); })
      .then(function (j) {
        clearTimeout(to);
        if (seq !== STATE.routeSeq || tmodeNow() !== 'car') return;
        if (!j || !j.routes || !j.routes[0]) throw new Error('no route');
        var rt = j.routes[0];
        STATE.routeData = {
          src: 'osrm', mode: 'car', km: rt.distance / 1000, min: rt.duration / 60,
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
        '<button class="x-btn" type="button" data-route-remove="' + esc(id) + '" aria-label="' + esc(t('routeRemoveAria', nameOf(p))) + '">✕</button></li>';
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
        var rmode = rd.mode || 'car';
        var rsrc = rd.src === 'osrm' ? t('routeSourceOSRM') : (rmode === 'bus' ? t('routeSourceBus') : (rmode === 'walk' ? t('routeSourceWalk') : t('routeSourceEst')));
        sum.innerHTML = '<div><b>' + esc(tmodeLabel(rmode) + ' · ' + t('routeSummary', rd.km.toFixed(1), durTxt(rd.min), STATE.route.length)) + '</b></div>' + legsHtml +
          '<div class="route-src">' + esc(rsrc) + '</div>';
      }
    } else { sum.hidden = true; sum.innerHTML = ''; }
    paintMapRouteUI();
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
  function itinScore(p, themes, who, det) {
    var s = score(p);
    var tg = p.tags || [];
    (themes || []).forEach(function (th) {
      if (th === 'nature' && (tg.indexOf('sea') >= 0 || tg.indexOf('nature') >= 0 || p.cat === 'act')) s += 30;
      if (th === 'history' && tg.indexOf('history') >= 0) s += 30;
      if (th === 'market' && (tg.indexOf('market') >= 0 || p.cat === 'market' || p.cat === 'eat')) s += 30;
      if (th === 'family' && tg.indexOf('family') >= 0) s += 30;
      if (th === 'dog' && p.pet) s += 60;
      if (th === 'night' && (tg.indexOf('night') >= 0 || (tg.indexOf('couple') >= 0 && p.cat === 'spot'))) s += 24;
    });
    if (who !== 'any' && tg.indexOf(who) >= 0) s += 14;
    if (det) {
      var rain = det.weather === 'rain' || det.weather === 'cold';
      if (rain && p.inout === 'indoor') s += 42;
      if (rain && p.inout === 'both') s += 18;
      if (rain && p.inout === 'outdoor') s -= 22;
      var ages = det.ages || [];
      if (ages.indexOf('kid') >= 0 || ages.indexOf('infant') >= 0 || ages.indexOf('senior') >= 0) {
        if (tg.indexOf('family') >= 0 || p.inout === 'indoor') s += 22;
        if (p.cat === 'act' && tg.indexOf('family') < 0) s -= 12;
      }
      if (ages.indexOf('teen') >= 0 && tg.indexOf('friends') >= 0) s += 12;
      if (det.origin && det.origin !== 'all' && STATE.region) {
        var od = STATE.region.districts.filter(function (x) { return x.id === det.origin; })[0];
        if (od && od.center) s += Math.max(0, 26 - haversine({ lat: p.lat, lng: p.lng }, { lat: od.center[0], lng: od.center[1] }) * 0.8);
      }
    }
    return s;
  }
  function buildItinerary() {
    var r = STATE.region; if (!r) return;
    var it0 = STATE.itin, l = STATE.lang, det = null;
    var days = it0.days, who = it0.who, themeList = [];
    if (STATE.itinMode === 'detail') {
      det = STATE.itinDetail;
      days = parseInt(det.span, 10) || 0;
      who = 'any';
      themeList = (det.themes || []).filter(function (x) { return x !== 'any'; });
      if (det.ages && (det.ages.indexOf('kid') >= 0 || det.ages.indexOf('infant') >= 0) && themeList.indexOf('family') < 0) themeList.push('family');
    } else if (it0.theme !== 'all') {
      themeList = [it0.theme];
    }
    var dfilter = STATE.filters.district;
    var base = r.places.filter(function (p) { return dfilter === 'all' || p.district === dfilter; });
    var meals = base.filter(function (p) { return p.cat === 'eat' || p.cat === 'market'; });
    var attrs = base.filter(function (p) { return (p.cat === 'spot' || p.cat === 'act' || p.cat === 'festival') && p.trust !== 'white'; });
    if (themeList.length) {
      var filtered = attrs.filter(function (p) {
        var tg = p.tags || [];
        return themeList.some(function (th) {
          if (th === 'nature') return tg.indexOf('sea') >= 0 || tg.indexOf('nature') >= 0 || p.cat === 'act';
          if (th === 'history') return tg.indexOf('history') >= 0;
          if (th === 'market') return tg.indexOf('market') >= 0 || p.cat === 'market';
          if (th === 'family') return tg.indexOf('family') >= 0;
          if (th === 'dog') return !!p.pet;
          if (th === 'night') return tg.indexOf('night') >= 0;
          return true;
        });
      });
      if (filtered.length >= (days + 1) * 2) attrs = filtered;
    }
    // 비·한파 → 실내 우선 정렬이 점수에 반영되도록, 일정 후보가 충분하면 실외 위주는 뒤로
    var need = (days + 1) * 4;
    var buckets = {};
    attrs.forEach(function (p) { (buckets[p.district] = buckets[p.district] || []).push(p); });
    var keys = Object.keys(buckets);
    keys.forEach(function (k) { buckets[k].sort(function (a, b) { return itinScore(b, themeList, who, det) - itinScore(a, themeList, who, det); }); });
    keys.sort(function (a, b) { return itinScore(buckets[b][0], themeList, who, det) - itinScore(buckets[a][0], themeList, who, det); });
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
    // 이동 수단(v4i: STATE.transport 3종 공용) · 출발 시각
    var startMin = 9 * 60, speed = 55, moveExtra = 4, distMul = 1.3;
    var trMode = tmodeNow();
    if (trMode === 'bus') { speed = 28; moveExtra = 10; distMul = 1.4; }
    else if (trMode === 'walk') { speed = 4.2; moveExtra = 1; distMul = 1.15; }
    if (det) {
      var mstart = /^(\d{1,2}):(\d{2})$/.exec(det.startTime || '');
      if (mstart) startMin = parseInt(mstart[1], 10) * 60 + parseInt(mstart[2], 10);
    }
    var usedMeals = {};
    var dayArr = [], flat = [], totalKm = 0, totalMin = 0, seq = 0;
    var idx = 0;
    for (var d = 0; d <= days; d++) {
      var dayStops = picked.slice(idx, idx + 4); idx += 4;
      if (!dayStops.length) break;
      var meal = null, anchor = dayStops[1] || dayStops[0];
      var cands = meals.filter(function (m) { return !usedMeals[m.id]; });
      if (cands.length) {
        cands.sort(function (a, b) { return (a.district === anchor.district ? 0 : 50) + haversine(anchor, a) - ((b.district === anchor.district ? 0 : 50) + haversine(anchor, b)); });
        meal = cands[0]; usedMeals[meal.id] = 1;
      }
      var stops = [];
      dayStops.forEach(function (p, i) { stops.push({ p: p, kind: 'spot' }); if (i === 1 && meal) stops.push({ p: meal, kind: 'meal' }); });
      var tmin = (d === 0 ? startMin : 9 * 60), prev = null, dayKm = 0, dayItems = [];
      stops.forEach(function (st) {
        var p = st.p;
        var moveKm = 0, moveMin = 0;
        if (prev) { moveKm = haversine(prev, p) * distMul; moveMin = moveKm / speed * 60 + moveExtra; totalKm += moveKm; dayKm += moveKm; }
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
    STATE.itinIds = flat; STATE.itinData = { days: dayArr, totalKm: totalKm, totalMin: totalMin, mode: STATE.itinMode, days_n: days };
    try { if (STATE.regionId) LS.set('jd.itin.v1.' + STATE.regionId, { ids: flat.slice(), at: new Date().toISOString().slice(0, 16).replace('T', ' '), mode: STATE.itinMode, days: days }); } catch (e) {}
    var spanTxt = days === 0 ? t('itinDayTrip') : (days === 1 ? (l === 'ko' ? '1박 2일' : l === 'en' ? '1 night 2 days' : l === 'ja' ? '1泊2日' : '1晚2天') : (l === 'ko' ? '2박 3일' : l === 'en' ? '2 nights 3 days' : l === 'ja' ? '2泊3日' : '2晚3天'));
    var html = '<div class="itin-total">' + esc(t('itinSummary', spanTxt, flat.length, totalKm.toFixed(1), durTxt(totalMin))) + '</div>';
    var trMode = tmodeNow();
    html += '<div class="itin-note" id="itinNote">' + esc(t(trMode === 'bus' ? 'itinNoteBus' : trMode === 'walk' ? 'itinNoteWalk' : 'itinNoteCar')) + '</div>';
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
    fact(t('dAddr'), addrText(p));
    fact(t('dHours'), hoursText(p) || (l === 'ko' ? p.hours : ''));
    if (l === 'ko') { fact(t('dFee'), p.fee); fact(t('dPrice'), p.price); fact(t('dPeriod'), p.period); }
    fact(t('dParking'), parkingText(p));
    fact(t('dKind'), kindOf(p));
    if (p.stayMin) fact(t('dStay'), p.stayMin + ' ' + t('dMin'));
    fact(t('dPhone'), p.phone);
    if (typeof p.rating === 'number') fact(t('dRating'), '★ ' + p.rating + ' · ' + t('dReviews') + ' ' + fmtNum(p.reviews));
    fact(t('dSource'), sourceText(p));
    fact(t('dVerified'), p.verifiedAt);
    var ytQ = encodeURIComponent(p.name + (STATE.region ? ' ' + STATE.region.name.ko : '') + ' 여행');
    var igQ = encodeURIComponent(p.name.replace(/\s+/g, ''));
    var inRoute = STATE.route.indexOf(id) >= 0;
    var bookUrl = p.website || p.mapsUrl || p.link || urls.naver;
    var tmv = tmodeNow();
    var dModeSeg = '<div class="tmode-seg detail-tmode" id="detailModeSeg" role="group" aria-label="' + esc(t('tmodeTitle')) + '">' +
      TMODES.map(function (m0) { return '<button type="button" data-tmode="' + m0 + '" aria-pressed="' + (m0 === tmv) + '">' + esc(t('tmode' + tmodeCap(m0))) + '</button>'; }).join('') + '</div>';
    var html = '<div class="detail-hero" style="--cc:' + m.color + '">' + media +
      '<button class="modal-x" type="button" data-close="detailModal" aria-label="' + esc(t('dClose')) + '">✕</button>' +
      '<div class="pcard-badges"><span class="badge cat">' + m.emoji + ' ' + esc(m[l] || m.ko) + '</span>' + (p.pet ? '<span class="badge">🐶</span>' : '') + '</div></div>' +
      '<div class="detail-body">' +
      '<h2 class="detail-title" id="detailTitle">' + esc(nm) + '</h2>' +
      '<div class="detail-meta"><span class="badge"><span class="trust-dot ' + trust + '"></span> ' + TRUST[trust].emoji + ' ' + esc(trustLabel(trust)) + '</span>' +
        '<span class="badge">' + esc(districtLabelID(p.district)) + '</span>' +
        (typeof p.rating === 'number' ? '<span class="badge">★ ' + p.rating + ' · ' + fmtNum(p.reviews) + '</span>' : '') +
        (STATE.region ? '<span class="badge">' + esc(STATE.region.brand[l] || STATE.region.brand.ko) + '</span>' : '') + '</div>' +
      '<p class="detail-sum">' + esc(summaryOf(p)) + '</p>' +
      '<dl class="detail-facts">' + facts.join('') + '</dl>' +
      '<p class="detail-trust">' + TRUST[trust].emoji + ' ' + esc(trust === 'green' ? t('trustGreenD') : trust === 'yellow' ? t('trustYellowD') : t('trustWhiteD')) + '</p>' +
      '<div class="detail-dirbox">' +
        '<div class="detail-dirhead"><span class="dir-mode-label" id="detailModeLabel">' + esc(t('dirModeLabel_' + tmv)) + '</span>' + dModeSeg + '</div>' +
        '<p class="detail-mode-note" id="detailModeNote">' + esc(t(tmv === 'bus' ? 'tmodeLiveNote' : (tmv === 'walk' ? 'tmodeWalkNote' : 'tmodeCarNote'))) + '</p>' +
      '</div>' +
      '<div class="detail-actions">' +
        '<button class="btn cta js-route" type="button" data-id="' + esc(p.id) + '">' + (inRoute ? t('dInRoute') : t('dAddRoute')) + '</button>' +
        '<a class="btn ghost" id="detailDirNv" data-mode="' + esc(urls.mode) + '" href="' + urls.naver + '" target="_blank" rel="noopener" aria-label="' + esc(dirAria('dirNv', tmv)) + '">' + esc(t('dirNv')) + ' ↗</a>' +
        '<a class="btn ghost" id="detailDirKk" data-mode="' + esc(urls.mode) + '" href="' + urls.kakao + '" target="_blank" rel="noopener" aria-label="' + esc(dirAria('dirKk', tmv)) + '">' + esc(t('dirKk')) + ' ↗</a>' +
        '<a class="btn ghost" id="detailDirGg" data-mode="' + esc(urls.mode) + '" href="' + urls.google + '" target="_blank" rel="noopener" aria-label="' + esc(dirAria('dirGg', tmv)) + '">' + esc(t('dirGg')) + ' ↗</a>' +
        '<a class="btn ghost book-btn" href="' + esc(bookUrl) + '" target="_blank" rel="noopener">' + esc(t('cardBook')) + '</a>' +
        '<button class="btn ghost edit-btn js-inquiry" type="button" data-id="' + esc(p.id) + '">' + esc(t('cardEdit')) + '</button>' +
        '<button class="btn ghost" type="button" id="detailCopy">' + esc(t('dCopy')) + '</button>' +
        '<button class="btn ghost" type="button" id="detailGeoBtn">' + esc(t('hubGeoBtn')) + '</button>' +
      '</div>' +
      '<div class="detail-sns">' +
        '<a class="sns-btn" data-sns="youtube" href="https://www.youtube.com/results?search_query=' + ytQ + '" target="_blank" rel="noopener"><svg class="sns-svg" viewBox="0 0 24 24" aria-hidden="true"><use href="#ico-yt"/></svg><span>' + esc(t('dSnsYt')) + '</span></a>' +
        '<a class="sns-btn" data-sns="instagram" href="https://www.instagram.com/explore/tags/' + igQ + '/" target="_blank" rel="noopener"><svg class="sns-svg" viewBox="0 0 24 24" aria-hidden="true"><use href="#ico-ig"/></svg><span>' + esc(t('dSnsIg')) + '</span></a>' +
      '</div>' +
      '</div>';
    $('#detailPanel').innerHTML = html;
    showModal('detailModal');
    setUrl({ sido: STATE.regionId, place: id });
    try { var u = new URL(location.href); u.searchParams.set('place', id); history.replaceState(null, '', u.pathname + u.search); } catch (e) {}
    $('#detailCopy').addEventListener('click', function () {
      var url = SITE_URL + '?sido=' + encodeURIComponent(STATE.regionId) + '&place=' + encodeURIComponent(id);
      copyText(url);
    });
    var dgb = $('#detailGeoBtn'); if (dgb) dgb.addEventListener('click', function () { requestTransitGeo(); });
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
  var modalPushed = false, activeModal = null;
  function showModal(id) {
    var m = $('#' + id); if (!m) return;
    m.hidden = false; activeModal = id;
    try { window.__JD_STATE.modal = id; } catch (e) {}
    if (!modalPushed) { try { history.pushState({ jdModal: id }, '', location.href); modalPushed = true; } catch (e) {} }
  }
  function hideModal(id) {
    var m = $('#' + id); if (m) m.hidden = true;
    if (id === 'detailModal') { STATE.detailId = null; setUrl({ sido: STATE.regionId || null }); }
    if (activeModal === id) activeModal = null;
    try { window.__JD_STATE.modal = activeModal; } catch (e) {}
  }
  function closeModal(id) {
    var m = $('#' + id); if (!m || m.hidden) return;
    if (modalPushed) { modalPushed = false; try { history.back(); return; } catch (e) {} }
    hideModal(id);
  }

  /* ═══════════ 16. 테마·언어 적용 ═══════════ */
  function applyStaticI18n() {
    $$('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (T[k]) el.textContent = t(k);
    });
    // v4e: placeholder·aria-label·title 도 data-i18n-ph / data-i18n-aria / data-i18n-title 로 번역
    $$('[data-i18n-ph]').forEach(function (el) { var k = el.getAttribute('data-i18n-ph'); if (T[k]) el.setAttribute('placeholder', t(k)); });
    $$('[data-i18n-aria]').forEach(function (el) { var k = el.getAttribute('data-i18n-aria'); if (T[k]) el.setAttribute('aria-label', t(k)); });
    $$('[data-i18n-title]').forEach(function (el) { var k = el.getAttribute('data-i18n-title'); if (T[k]) el.title = t(k); });
  }
  function applyLang(lang) {
    if (LANGS.indexOf(lang) < 0) lang = 'ko';
    STATE.lang = lang;
    LS.set('jd.lang.v1', lang);
    document.documentElement.setAttribute('lang', lang === 'zh' ? 'zh-CN' : lang);
    $('#langCur').textContent = LANG_SHORT[lang] || LNAME[lang];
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
    paintLargeLabels();
    paintStatus();
    paintRouteDrawUI();
    paintMapPanUI();
    paintThemeBtn();
    paintTmodeUI();
    renderAllBenefits();
    // 언어를 바꾸면 이전 언어로 떠 있던 토스트를 즉시 숨긴다 (EN/日/中 화면에 한글 토스트 잔존 방지)
    var tEl = $('#toast'); if (tEl) { tEl.hidden = true; clearTimeout(toastTimer); }
    $('#langBtn').setAttribute('aria-label', lang === 'ko' ? t('langBtnAriaKo') : 'Change language');
    var bh = $('#brandHome'); if (bh) bh.setAttribute('aria-label', BRAND[lang]);
    var hsi = $('#hubSearchInput'); if (hsi) hsi.setAttribute('aria-label', t('hubSearchPh'));
    window.__JD_STATE.lang = lang;
    // 로딩 중·오류 상태 문구도 언어에 맞춰 즉시 갱신
    if (STATE.loading) paintRegionLoading();
    paintStandaloneLink();
    if (!$('#regionError').hidden) {
      var ed2 = $('#regionErrorDetail'); if (ed2) ed2.textContent = t('loadErrorDetail', REGION_MAX_RETRIES);
    }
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
    if (!$('#transitModal').hidden) renderTransitGuide();
    paintPartnerSelect();
    paintStatus();
    // 언어를 바꾸면 글꼴 기준이 달라지므로 현재 글씨 배율을 다시 계산
    if (curScale !== 1) setTimeout(function () { rescanSizeScale(); if (STATE.region && !$('#regionBody').hidden) { try { renderMap(); } catch (e) {} } }, 30);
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
    showModal('adminModal');
    renderAdmin();
    if (!adminAuthed()) setTimeout(function () { var el = $('#adminPw'); if (el) el.focus(); }, 50);
  }
  function paintPartnerSelect() {
    var sel = $('#pSido'); if (!sel) return;
    var cur = sel.value;
    sel.innerHTML = STATE.sidos.map(function (s) {
      return '<option value="' + esc(s.ko) + '">' + esc(STATE.lang === 'ko' ? s.ko : s.en) + '</option>';
    }).join('');
    if (cur) sel.value = cur;
  }
  function openPartner() {
    showModal('partnerModal');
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
    // v4b: 시·도 카드 hover / 터치 / 포커스 시 조용히 프리페치(실패해도 에러 없음)
    ['pointerover', 'touchstart', 'focusin'].forEach(function (ev) {
      $('#sidoGrid').addEventListener(ev, function (e) {
        var b = e.target.closest ? e.target.closest('[data-sido]') : null; if (!b) return;
        prefetchRegion(b.getAttribute('data-sido'));
      }, ev === 'touchstart' ? { passive: true } : false);
    });
    $('#sidoQuick').addEventListener('click', function (e) {
      var b = e.target.closest('[data-sido]'); if (!b) return;
      var id = b.getAttribute('data-sido'); if (id === STATE.regionId) return;
      openSido(id);
    });
    $('#backHub').addEventListener('click', backToHub);
    $('#brandHome').addEventListener('click', function (e) { e.preventDefault(); if (STATE.regionId) backToHub(); else window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('#regionRetry').addEventListener('click', function () { if (STATE.regionId) openSido(STATE.regionId, null, { force: true }); });
    var regOther = $('#regionOther'); if (regOther) regOther.addEventListener('click', backToHub);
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
    // 첫 화면 시·군 네이밍 칩 바 — 누르면 해당 시·군으로 즉시 필터 + 결과 위치로 스크롤
    var areaChipsEl = $('#areaChips');
    if (areaChipsEl) areaChipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-area-district]'); if (!b) return;
      var did = b.getAttribute('data-area-district');
      STATE.filters.district = (STATE.filters.district === did) ? 'all' : did;
      STATE.limit = 24;
      renderChips();
      applyFilters();
      renderAreaBar(STATE.region);
      if (STATE.filters.district === 'all') closeHubCard(); else renderHubCard(STATE.filters.district);
      scrollToEl('#districtChips');
    });
    // 필터 칩
    $('#districtChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-district]'); if (!b) return;
      STATE.filters.district = b.getAttribute('data-district'); applyFilters();
      if (STATE.filters.district === 'all') { closeHubCard(); }
      else { renderHubCard(STATE.filters.district);
        var d = STATE.region.districts.filter(function (x) { return x.id === STATE.filters.district; })[0];
        if (d) { var card = $('#mapCard'); if (card && card.scrollIntoView) try { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) {} }
      }
    });
    // v4: 도시 거점 상세 카드 버튼들
    var dhcTabsEl = $('#dhcTabs');
    if (dhcTabsEl) dhcTabsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-dhc-cat]'); if (!b) return;
      var c = b.getAttribute('data-dhc-cat');
      if (c === 'all') { STATE.filters.cat = 'all'; STATE.filters.pet = false; }
      else if (c === 'pet') { STATE.filters.pet = true; STATE.filters.cat = 'all'; }
      else { STATE.filters.cat = c; STATE.filters.pet = false; }
      STATE.limit = 24;
      renderChips(); applyFilters(); renderCatTiles(); renderPetChip(); paintDhcTabs();
    });
    var dhcCloseEl = $('#dhcClose');
    if (dhcCloseEl) dhcCloseEl.addEventListener('click', closeHubCard);
    var dhcLocEl = $('#dhcLocBtn');
    if (dhcLocEl) dhcLocEl.addEventListener('click', requestTransitGeo);
    // v4h: 가이드 열기·현위치 다시 잡기 버튼
    var hubTransitBtn = $('#hubTransitBtn'); if (hubTransitBtn) hubTransitBtn.addEventListener('click', openTransitGuide);
    var regionTransitBtn = $('#regionTransitBtn'); if (regionTransitBtn) regionTransitBtn.addEventListener('click', openTransitGuide);
    var dhcGuideBtn = $('#dhcTransitGuideBtn'); if (dhcGuideBtn) dhcGuideBtn.addEventListener('click', openTransitGuide);
    var dhcGeoBtn = $('#dhcGeoBtn'); if (dhcGeoBtn) dhcGeoBtn.addEventListener('click', requestTransitGeo);
    var dhcRouteEl = $('#dhcAddRoute');
    if (dhcRouteEl) dhcRouteEl.addEventListener('click', function () {
      var did = STATE.dhc.district, d = districtOf(did); if (!d) return;
      var hid = hubRouteId(d);
      if (STATE.route.indexOf(hid) >= 0) routeRemove(hid);
      else routeAdd(hid);
      dhcRouteEl.textContent = STATE.route.indexOf(hid) >= 0 ? t('hubInRoute') : t('hubAddRoute');
    });
    var mapHubTog = $('#mapHubToggle');
    if (mapHubTog) mapHubTog.addEventListener('click', function () {
      STATE.hubPins = STATE.hubPins === false;
      mapHubTog.setAttribute('aria-pressed', String(STATE.hubPins));
      if (STATE.region) renderMap();
      updateState({});
    });
    // v4e: 동선 그리기 토글·초기화, 구 지도에서 전체 지도로
    var rdBtn = $('#routeDrawBtn');
    if (rdBtn) rdBtn.addEventListener('click', function () { toggleRouteDraw(); });
    var rdReset = $('#routeDrawReset');
    if (rdReset) rdReset.addEventListener('click', function () {
      STATE.route = []; STATE.routeData = null; saveRoute(); renderRoute(); refreshCardRouteButtons();
      if (STATE.region) renderMap();
      toast(t('routeReset'));
    });
    var lvlBack = $('#mapLevelBack');
    if (lvlBack) lvlBack.addEventListener('click', function () {
      if (!STATE.region) return;
      STATE.filters.district = 'all'; STATE.limit = 24;
      closeHubCard(); renderChips(); applyFilters(); renderAreaBar(STATE.region);
      updateState({});
    });
    // v4e: 상단 바 — 새로고침 · 메뉴 · 상태 스트립
    var rBtn = $('#reloadBtn');
    if (rBtn) rBtn.addEventListener('click', reloadCurrent);
    var mBtn = $('#menuBtn');
    if (mBtn) mBtn.addEventListener('click', openMenu);
    var siBtn = $('#ssInfo');
    if (siBtn) siBtn.addEventListener('click', function () { toast(t('ssInfoToast')); });
    // v4e: 허브 검색 · 17개 시·도 별칭 칩 · 여행 시작하기
    var hsIn = $('#hubSearchInput');
    if (hsIn) {
      var onHubSearch = debounce(function () {
        STATE.hub.q = hsIn.value || '';
        var cl = $('#hubSearchClear'); if (cl) cl.hidden = !hsIn.value;
        renderSidoGrid();
      }, 110);
      hsIn.addEventListener('input', onHubSearch);
      hsIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); hubSearchGo(); } });
    }
    var hsClr = $('#hubSearchClear');
    if (hsClr) hsClr.addEventListener('click', function () {
      var inp = $('#hubSearchInput'); if (inp) { inp.value = ''; inp.focus(); }
      STATE.hub.q = ''; hsClr.hidden = true; renderSidoGrid();
    });
    var hsGo = $('#hubSearchGo');
    if (hsGo) hsGo.addEventListener('click', hubSearchGo);
    var hsChips = $('#hubSidoChips');
    if (hsChips) {
      hsChips.addEventListener('click', function (e) {
        var b = e.target.closest('[data-sido]'); if (!b) return;
        openSido(b.getAttribute('data-sido'));
      });
      hsChips.addEventListener('scroll', updateHubFade, { passive: true });
      window.addEventListener('resize', debounce(updateHubFade, 120));
    }
    var hsm = $('#hubStartMap'); if (hsm) hsm.addEventListener('click', function () { scrollToEl('#sidoGrid'); toast(t('needRegion')); });
    var hsi = $('#hubStartItin'); if (hsi) hsi.addEventListener('click', function () { scrollToEl('#sidoGrid'); toast(t('needRegion')); });
    $('#catChips').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]'); if (!b) return;
      STATE.filters.cat = b.getAttribute('data-cat');
      if (STATE.filters.cat !== 'all') STATE.filters.pet = false;
      applyFilters(); renderCatTiles(); renderPetChip();
    });
    $('#moreBtn').addEventListener('click', function () { STATE.limit += 24; renderCards(window.__jdList || filteredList()); });
    // 지도 인터랙션 (v4e — 구 캐릭터 핀 → 구 장소 / 동선 그리기 모드 / 장소 핀 → 상세)
    var wrap = $('#mapWrap');
    wrap.addEventListener('click', function (e) {
      if (window.__jdDragged) { window.__jdDragged = false; return; }
      var tEl = e.target;
      var hgp = tEl.closest ? tEl.closest('.hub-pin,.district-label-g') : null;
      if (hgp) {
        var did = hgp.getAttribute('data-hub-district');
        if (STATE.routeDraw) { toggleHubRoute(did); return; }
        openDistrictFromMap(did);
        return;
      }
      var g = tEl.closest ? tEl.closest('.ppin,.place-label-g,.route-stop,.itin-pin') : null; if (!g) return;
      var id = g.getAttribute('data-id');
      if (g.classList.contains('ppin') || g.classList.contains('place-label-g')) {
        if (STATE.routeDraw) { togglePlaceRoute(id); return; }
        selectPlace(id); openDetail(id);
      } else if (g.classList.contains('route-stop')) { selectPlace(id); }
      else if (g.classList.contains('itin-pin')) { openDetail(id); }
    });
    // ── v4g: 모바일 스크롤 우선 지도 인터랙션 ──────────────────────────────
    // 기본(1배율·잠금)은 한 손가락 세로 드래그가 페이지 스크롤 그대로 통과한다.
    // ✋ 이동 토글 ON 또는 확대(scale>1.01)면 한 손가락 끌기로 지도를 움직이고, 두 손가락 핀치/이동은 항상 된다.
    // PC 마우스 드래그는 기존처럼 언제나 동작하고, 휠은 Ctrl/Cmd 또는 이동 잠금 해제일 때만 확대한다.
    var drag = null;
    var touchPts = {};
    var pinch = null;
    function touchIds() { var a = []; for (var k in touchPts) if (touchPts.hasOwnProperty(k)) a.push(k); return a; }
    function touchList() { return touchIds().map(function (k) { return touchPts[k]; }); }
    function beginPinch() {
      var a = touchList(); if (a.length < 2) return;
      var r = wrap.getBoundingClientRect();
      var dx = a[1].x - a[0].x, dy = a[1].y - a[0].y;
      pinch = { dist: Math.max(1, Math.sqrt(dx * dx + dy * dy)), mx: (a[0].x + a[1].x) / 2 - r.left, my: (a[0].y + a[1].y) / 2 - r.top, s: STATE.map.s, x: STATE.map.x, y: STATE.map.y };
      drag = null; wrap.classList.remove('dragging');
    }
    function movePinch() {
      if (!pinch) return;
      var a = touchList(); if (a.length < 2) return;
      var r = wrap.getBoundingClientRect();
      var dx = a[1].x - a[0].x, dy = a[1].y - a[0].y;
      var dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      var mx = (a[0].x + a[1].x) / 2 - r.left, my = (a[0].y + a[1].y) / 2 - r.top;
      var m = STATE.map;
      var ns = Math.max(1, Math.min(8, pinch.s * dist / pinch.dist));
      var f = ns / pinch.s;
      m.s = ns;
      m.x = mx - (pinch.mx - pinch.x) * f;
      m.y = my - (pinch.my - pinch.y) * f;
      if (ns <= 1.001) { m.s = 1; m.x = 0; m.y = 0; }
      mapTransform(); paintMapPanUI();
    }
    wrap.addEventListener('pointerdown', function (e) {
      var isTouch = e.pointerType === 'touch';
      if (isTouch) {
        touchPts[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (touchIds().length >= 2) { beginPinch(); return; }
        if (!mapFreePan()) return; // 잠금(스크롤 우선): 한 손가락으로 지도를 끌지 않는다
      }
      if (e.target.closest('.pin-g,.route-stop,.itin-pin,.map-btn,.hub-pin,.district-label-g,.place-label-g')) return;
      drag = { x: e.clientX, y: e.clientY, ox: STATE.map.x, oy: STATE.map.y, moved: false, id: e.pointerId };
      wrap.classList.add('dragging');
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
    });
    wrap.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' && touchPts[e.pointerId]) {
        touchPts[e.pointerId].x = e.clientX; touchPts[e.pointerId].y = e.clientY;
        if (pinch) { movePinch(); return; }
      }
      if (!drag || e.pointerId !== drag.id) return;
      if (e.pointerType === 'touch' && !mapFreePan()) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
      STATE.map.x = drag.ox + dx; STATE.map.y = drag.oy + dy; mapTransform();
    });
    function endDrag(e) {
      if (e && e.pointerType === 'touch' && touchPts[e.pointerId]) {
        delete touchPts[e.pointerId];
        if (pinch) {
          var ids = touchIds();
          if (ids.length >= 2) { beginPinch(); return; }
          pinch = null;
          if (ids.length === 1 && mapFreePan()) {
            var rem = touchPts[ids[0]];
            drag = { x: rem.x, y: rem.y, ox: STATE.map.x, oy: STATE.map.y, moved: false, id: Number(ids[0]) };
            wrap.classList.add('dragging');
            try { wrap.setPointerCapture(Number(ids[0])); } catch (err) {}
          }
          return;
        }
      }
      if (!drag) return;
      if (e && e.pointerId !== undefined && e.pointerId !== drag.id) return;
      window.__jdDragged = drag.moved;
      drag = null; wrap.classList.remove('dragging');
      setTimeout(function () { window.__jdDragged = false; }, 60);
    }
    wrap.addEventListener('pointerup', endDrag);
    wrap.addEventListener('pointercancel', endDrag);
    // 두 손가락 핀치 중에는 브라우저 스크롤이 끼어들지 않게 (잠금 상태에서도 핀치는 허용)
    wrap.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches.length >= 2 && e.cancelable) e.preventDefault();
    }, { passive: false });
    wrap.addEventListener('wheel', function (e) {
      var zoomKey = e.ctrlKey || e.metaKey;
      if (!zoomKey && !STATE.map.panUnlocked) return; // 기본: 휠은 페이지 스크롤 그대로
      if (Math.abs(e.deltaY) < 4) return;
      e.preventDefault(); zoomMap(e.deltaY < 0 ? 1.18 : 0.85);
    }, { passive: false });
    $('#mapZoomIn').addEventListener('click', function () { zoomMap(1.35); });
    $('#mapZoomOut').addEventListener('click', function () { zoomMap(0.74); });
    $('#mapReset').addEventListener('click', resetMapView);
    var panBtn = $('#mapPanToggle');
    if (panBtn) panBtn.addEventListener('click', function () {
      STATE.map.panUnlocked = !STATE.map.panUnlocked;
      paintMapPanUI();
      toast(t(STATE.map.panUnlocked ? 'mapPanToastOn' : 'mapPanToastOff'));
    });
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
      var rn = e.target.closest('.js-route-nav');
      if (rn) {
        var rid = rn.getAttribute('data-id');
        if (rid && rid.indexOf('hub:') === 0) {
          var hh = hubOfId(rid);
          if (hh) { selectHubDistrict(hh.d.id, true); scrollToEl('#districtHubCard'); }
        } else if (rid) { selectPlace(rid); openDetail(rid); }
        return;
      }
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
    paintMapPanUI();
    bindV2();
    bindV4i();
  }

  /* ═══════════ 18b. v2 기능 (글씨 크기 3단계·탭·반려견·거리·제보·내 여행·메뉴) ═══════════ */
  function sizeKey(prefix, size) { return prefix + (size === 'big' ? 'Big' : size === 'mid' ? 'Mid' : 'Small'); }

  /* ── v4e: 강원도착 v47과 같은 3단계 글씨 크기(px 스케일) ─────────────────────
     기본 = 중간 글씨(1.07배) · 큰 글씨(1.15배) · 작은 글씨(1.0배, 원래 크기).
     강원도착 v47과 같은 방식으로, 글자가 있는 요소의 계산된 font-size 에 배율을 곱해
     인라인 style(font-size !important)로 적용한다. 큰·중간 글씨에서는 body.jd-lg-touch 로
     터치 영역을 넓히고, MutationObserver 로 새로 그려진 요소도 자동으로 배율을 맞춘다. */
  var V47_SCALES = { big: 1.15, mid: 1.07, small: 1.0 };
  var curScale = 1.07;
  var scaledEls = [];
  var scaledSeen = (typeof WeakSet === 'function') ? new WeakSet() : null;
  var scaledSeenFallback = [];
  var sizeMO = null;
  var sizeResizeT = null;
  function seenHas(el) { return scaledSeen ? scaledSeen.has(el) : scaledSeenFallback.indexOf(el) >= 0; }
  function seenAdd(el) { if (scaledSeen) scaledSeen.add(el); else if (scaledSeenFallback.indexOf(el) < 0) scaledSeenFallback.push(el); }
  function isScalable(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE' || tag === 'SVG' ||
        tag === 'PATH' || tag === 'BR' || tag === 'HR' || tag === 'IMG' || tag === 'SOURCE' || tag === 'LINK' ||
        tag === 'META' || tag === 'VIDEO' || tag === 'AUDIO' || tag === 'CANVAS' || tag === 'OPTION') return false;
    if (el.closest && el.closest('svg')) return false;
    if (el.classList && el.classList.contains('jd-noscale')) return false;
    if (tag === 'BODY') return true;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return true;
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 3 && /\S/.test(n.nodeValue || '')) return true;
    }
    return false;
  }
  function scanSizeScale(root) {
    if (curScale === 1 || !root) return;
    var all = [];
    if (root.nodeType === 1) all.push(root);
    if (root.querySelectorAll) {
      var q = root.querySelectorAll('*');
      for (var i = 0; i < q.length; i++) all.push(q[i]);
    }
    var todo = [];
    for (var j = 0; j < all.length; j++) {
      var el = all[j];
      if (!isScalable(el) || seenHas(el)) continue;
      var fs = 0;
      try { fs = parseFloat(window.getComputedStyle(el).fontSize) || 0; } catch (e) { fs = 0; }
      if (!(fs > 0)) continue;
      if (el.parentElement && seenHas(el.parentElement)) {
        var pfs = 0;
        try { pfs = parseFloat(window.getComputedStyle(el.parentElement).fontSize) || 0; } catch (e2) {}
        if (pfs > 0 && Math.abs(fs - pfs) < 0.06) fs = fs / curScale;
      }
      todo.push({ el: el, fs: fs, orig: el.style.getPropertyValue('font-size'), prio: el.style.getPropertyPriority('font-size') });
    }
    for (var k = 0; k < todo.length; k++) {
      var t = todo[k];
      seenAdd(t.el);
      try { t.el.style.setProperty('font-size', (Math.round(t.fs * curScale * 10) / 10) + 'px', 'important'); } catch (e3) {}
      scaledEls.push({ el: t.el, orig: t.orig, prio: t.prio });
    }
  }
  function restoreSizeScale() {
    for (var i = 0; i < scaledEls.length; i++) {
      var it = scaledEls[i];
      try {
        if (it.orig) it.el.style.setProperty('font-size', it.orig, it.prio || '');
        else it.el.style.removeProperty('font-size');
      } catch (e) {}
    }
    scaledEls = [];
    scaledSeen = (typeof WeakSet === 'function') ? new WeakSet() : null;
    scaledSeenFallback = [];
  }
  function rescanSizeScale() {
    if (curScale === 1 || !document.body) return;
    document.body.classList.add('jd-noanim');
    restoreSizeScale();
    void document.body.offsetWidth;
    document.body.classList.add('jd-lg-touch');
    scanSizeScale(document.body);
    void document.body.offsetWidth;
    document.body.classList.remove('jd-noanim');
  }
  function paintLargeLabels() {
    var size = STATE.textSize || 'mid';
    var big = size !== 'small';
    // easybar 세그먼트: 현재 단계만 aria-pressed=true(청록 강조), 라벨·aria-label은 언어 반영
    $$('.size-btn[data-size-pick]').forEach(function (b) {
      var s = b.getAttribute('data-size-pick');
      b.setAttribute('aria-pressed', String(s === size));
      b.setAttribute('aria-label', t(sizeKey('size', s) + 'Aria'));
      b.textContent = t(sizeKey('size', s));
    });
    // menu 사이즈 버튼 aria-label도 언어 반영
    $$('#menuModal [data-menu^="size:"]').forEach(function (b) {
      var s2 = b.getAttribute('data-menu').slice(5);
      b.setAttribute('aria-label', t(sizeKey('size', s2) + 'Aria'));
    });
    // 헤더 🔍 버튼: 누르면 다음 단계로 순환 (큰 → 중간 → 작은 → 큰)
    var lb = $('#largeBtn');
    if (lb) {
      var hTx = t(sizeKey('headerSize', size));
      lb.setAttribute('aria-pressed', String(big));
      lb.setAttribute('aria-label', hTx);
      lb.setAttribute('title', hTx);
      lb.setAttribute('data-size-cur', size);
    }
    // ☰ 메뉴: 3단계 중 현재 항목 강조
    $$('#menuModal [data-menu^="size:"]').forEach(function (b) {
      var s = b.getAttribute('data-menu').slice(5);
      b.setAttribute('aria-pressed', String(s === size));
      b.setAttribute('aria-label', t(sizeKey('size', s) + 'Aria'));
      b.textContent = t(sizeKey('menuSize', s));
    });
    // easybar 안내문·그룹 라벨
    var eh = $('#easybarHint'); if (eh) eh.textContent = t(sizeKey('easybarHint', size));
    var seg = $('#textSizeSeg'); if (seg) seg.setAttribute('aria-label', t('largeToggle'));
    var eb = $('.easybar'); if (eb) eb.setAttribute('aria-label', t('largeToggle'));
  }
  function applyTextSize(size, silent) {
    if (TEXT_SIZES.indexOf(size) < 0) size = 'mid';
    STATE.textSize = size;
    STATE.large = size !== 'small';
    curScale = V47_SCALES[size];
    var h = document.documentElement;
    h.setAttribute('data-text-size', size);
    h.classList.toggle('large-text', size === 'big');
    h.classList.toggle('text-mid', size === 'mid');
    h.classList.toggle('text-small', size === 'small');
    var b = document.body;
    if (b) {
      b.classList.add('jd-noanim');
      b.classList.toggle('jd-lg-touch', size !== 'small');
      restoreSizeScale();
      if (size !== 'small') {
        void b.offsetWidth;
        scanSizeScale(b);
        if (window.MutationObserver && !sizeMO) {
          sizeMO = new MutationObserver(function (muts) {
            if (curScale === 1) return;
            for (var i = 0; i < muts.length; i++) {
              var added = muts[i].addedNodes;
              for (var j = 0; j < added.length; j++) {
                var n = added[j];
                if (n.nodeType === 1) scanSizeScale(n);
                else if (n.nodeType === 3 && n.parentElement) scanSizeScale(n.parentElement);
              }
            }
          });
          sizeMO.observe(b, { childList: true, subtree: true });
        }
      } else if (sizeMO) {
        try { sizeMO.disconnect(); } catch (e) {}
        sizeMO = null;
      }
      void b.offsetWidth;
      b.classList.remove('jd-noanim');
    }
    LS.set('jd.textSize.v1', size);
    // v4d 호환: 기존 불리언 키도 동기화(큰·중간=true, 작음=false)
    LS.set('jd.large.v1', STATE.large);
    paintLargeLabels();
    window.__JD_STATE.largeText = STATE.large;
    window.__JD_STATE.textSize = size;
    window.__JD_STATE.textScale = curScale;
    // 지도 SVG 라벨은 스캔 대상 밖이므로 배율이 바뀌면 지도를 다시 그린다
    if (STATE.region && !$('#regionBody').hidden) { try { renderMap(); } catch (e) {} }
    if (!silent) toast(t(sizeKey('sizeToast', size)));
  }
  // v4c 호환: applyLarge(true)=큰, applyLarge(false)=작은, applyLarge('mid')=중간
  function applyLarge(on, silent) { applyTextSize(on === 'mid' ? 'mid' : (on ? 'big' : 'small'), silent); }
  // 헤더 🔍·토글: 큰 → 중간 → 작은 → 큰 순환
  function toggleLarge() {
    var i = TEXT_SIZES.indexOf(STATE.textSize);
    applyTextSize(TEXT_SIZES[(i + 1) % TEXT_SIZES.length]);
  }
  window.addEventListener('resize', function () {
    if (curScale === 1) return;
    clearTimeout(sizeResizeT);
    sizeResizeT = setTimeout(function () { rescanSizeScale(); if (STATE.region && !$('#regionBody').hidden) { try { renderMap(); } catch (e) {} } }, 260);
  });
  function paintTabs(tab) {
    if (tab) STATE.activeTab = tab;
    $$('#tabbar [data-tab]').forEach(function (b) { b.setAttribute('aria-current', String(b.getAttribute('data-tab') === STATE.activeTab)); });
    window.__JD_STATE.tab = STATE.activeTab;
  }
  function scrollToEl(sel) {
    var el = $(sel); if (!el) return;
    try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
  }
  function openInquiry(placeId) {
    var p = placeId ? SIDO_PLACE(placeId) : null;
    $('#inquiryDone').hidden = true;
    $('#inquiryForm').hidden = false;
    $('#inquiryStatus').textContent = '';
    $('#inqPlace').value = p ? nameOf(p) : '';
    $('#inquiryModal').setAttribute('data-place', placeId || '');
    showModal('inquiryModal');
    setTimeout(function () { var el = p ? $('#inqMsg') : $('#inqPlace'); if (el) el.focus(); }, 50);
  }
  function submitInquiry(e) {
    e.preventDefault();
    var place = ($('#inqPlace').value || '').trim(), msg = ($('#inqMsg').value || '').trim();
    if (!place) { $('#inquiryStatus').textContent = t('inquiryNeedPlace'); $('#inqPlace').focus(); return; }
    if (!msg) { $('#inquiryStatus').textContent = t('inquiryNeedMsg'); $('#inqMsg').focus(); return; }
    var now = new Date();
    var no = 'JK-I-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + String(Math.floor(1000 + Math.random() * 9000));
    var rec = { no: no, at: now.toISOString().slice(0, 16).replace('T', ' '), place: place, type: $('#inqType').value, msg: msg,
      contact: ($('#inqContact').value || '').trim(), sido: STATE.regionId || '' };
    var list = LS.get('jd.inquiry.v1', []) || []; list.unshift(rec); if (list.length > 50) list.length = 50; LS.set('jd.inquiry.v1', list);
    $('#inquiryForm').hidden = true;
    var box = $('#inquiryDone'); box.hidden = false;
    box.innerHTML = '<b>' + esc(t('inquiryDone')) + '</b><div>' + esc(t('inquiryDoneBody', no)) + '</div><button class="btn ghost sm" type="button" data-close="inquiryModal">' + esc(t('close')) + '</button>';
    toast(t('inquiryDone'));
  }
  function openMyTrip() {
    var body = $('#myTripBody'); if (!body) return;
    var html = '';
    var routes = [];
    STATE.sidos.forEach(function (s) { var rt = LS.get('jd.route.v1.' + s.id, []); if (rt && rt.length) routes.push({ s: s, n: rt.length }); });
    html += '<div class="mytrip-sec"><h3>🗺️ ' + esc(t('myTripRoutes')) + '</h3>';
    if (routes.length) routes.forEach(function (x) { html += '<div class="mytrip-row"><span>' + esc(brandOf(x.s)) + ' · ' + esc(t('myTripRouteN', x.n)) + '</span><button class="btn ghost sm" type="button" data-trip-open="' + esc(x.s.id) + '">' + esc(t('myTripOpen')) + '</button></div>'; });
    else html += '<p class="muted small">' + esc(t('myTripEmpty')) + '</p>';
    html += '</div>';
    var itins = [];
    STATE.sidos.forEach(function (s) { var it = LS.get('jd.itin.v1.' + s.id, null); if (it && it.ids && it.ids.length) itins.push({ s: s, it: it }); });
    if (itins.length) {
      html += '<div class="mytrip-sec"><h3>✨ ' + esc(t('myTripItins')) + '</h3>';
      itins.forEach(function (x) { html += '<div class="mytrip-row"><span>' + esc(brandOf(x.s)) + ' · ' + esc(t('myTripRouteN', x.it.ids.length)) + ' · ' + esc(x.it.at || '') + '</span><button class="btn ghost sm" type="button" data-trip-open="' + esc(x.s.id) + '">' + esc(t('myTripOpen')) + '</button></div>'; });
      html += '</div>';
    }
    var inq = LS.get('jd.inquiry.v1', []) || [];
    html += '<div class="mytrip-sec"><h3>✏️ ' + esc(t('myTripInqs')) + ' (' + inq.length + ')</h3>';
    if (inq.length) inq.slice(0, 10).forEach(function (q) { html += '<div class="mytrip-row"><span>' + esc(q.no) + ' · ' + esc(q.place) + ' · ' + esc(q.type) + '</span><span class="muted small">' + esc(q.at || '') + '</span></div>'; });
    else html += '<p class="muted small">' + esc(t('myTripEmpty')) + '</p>';
    html += '</div>';
    body.innerHTML = html;
    showModal('myTripModal');
  }
  function openMenu() { showModal('menuModal'); }
  function replaceModal(fromId, toId) {
    var m = $('#' + fromId); if (m) m.hidden = true;
    if (activeModal === fromId) activeModal = null;
    showModal(toId);
  }
  function bindV2() {
    var lb = $('#largeBtn'); if (lb) lb.addEventListener('click', toggleLarge);
    $$('.size-btn[data-size-pick]').forEach(function (b) {
      b.addEventListener('click', function () { applyTextSize(b.getAttribute('data-size-pick')); });
    });
    var ct = $('#catTiles');
    if (ct) ct.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tile]'); if (!b) return;
      var act = b.getAttribute('data-tile');
      if (act.indexOf('cat:') === 0) {
        var c = act.slice(4);
        STATE.filters.cat = (STATE.filters.cat === c && !STATE.filters.pet) ? 'all' : c;
        STATE.filters.pet = false;
        applyFilters(); renderCatTiles(); renderPetChip(); scrollToEl('#listTitle');
      } else if (act === 'pet') {
        STATE.filters.pet = !STATE.filters.pet; STATE.filters.cat = 'all';
        applyFilters(); renderCatTiles(); renderPetChip(); scrollToEl('#listTitle');
      } else if (act === 'calc') { scrollToEl('#calcCard'); }
      else if (act === 'partner') { openPartner(); }
    });
    var dc = $('#distChips');
    if (dc) dc.addEventListener('click', function (e) {
      var b = e.target.closest('[data-distkm]'); if (!b) return;
      STATE.filters.distKm = parseInt(b.getAttribute('data-distkm'), 10) || 0;
      applyFilters(); renderDistChips(); renderCatTiles();
    });
    var pc = $('#petChip');
    if (pc) pc.addEventListener('click', function () {
      STATE.filters.pet = !STATE.filters.pet;
      applyFilters(); renderPetChip(); renderCatTiles();
    });
    var nm = $('#nearMeBtn');
    if (nm) nm.addEventListener('click', function () {
      if (!navigator.geolocation) { toast(t('geoDenied')); return; }
      STATE.geoStatus = 'pending'; refreshDistanceUI();
      navigator.geolocation.getCurrentPosition(function (pos) {
        STATE.geo = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        STATE.geoStatus = 'ok';
        if (!STATE.filters.distKm) STATE.filters.distKm = 20;
        applyFilters(); renderDistChips(); renderPetChip(); renderCatTiles(); toast(t('geoOk'));
        if (STATE.dhc && STATE.dhc.open) renderHubCard(STATE.dhc.district);
        if (STATE.detailId && !$('#detailModal').hidden) paintDetailDirLinks(STATE.detailId);
        refreshDistanceUI();
      }, function () { STATE.geoStatus = STATE.geo ? 'ok' : 'fail'; refreshDistanceUI(); toast(t('geoDenied')); }, { timeout: 6000, maximumAge: 300000 });
    });
    var sm = $('#startMap'); if (sm) sm.addEventListener('click', function () { paintTabs('map'); scrollToEl('#mapCard'); toast(t('startMapToast')); });
    var si = $('#startItin'); if (si) si.addEventListener('click', function () { paintTabs('itin'); scrollToEl('#itinCard'); toast(t('startItinToast')); });
    var im = $('#itinMode');
    if (im) im.addEventListener('click', function (e) {
      var b = e.target.closest('[data-itinmode]'); if (!b) return;
      STATE.itinMode = b.getAttribute('data-itinmode');
      renderItinMode(); paintItinDetail(); populateItinOrigin(); updateState({});
    });
    var idt = $('#itinDetail');
    if (idt) idt.addEventListener('click', function (e) {
      var b = e.target.closest('[data-dw],[data-dspan],[data-dtheme],[data-dt],[data-dp],[data-db],[data-dage],[data-dstart]'); if (!b) return;
      var d = STATE.itinDetail;
      if (b.hasAttribute('data-dw')) d.weather = b.getAttribute('data-dw');
      else if (b.hasAttribute('data-dspan')) d.span = b.getAttribute('data-dspan');
      if (b.hasAttribute('data-dt')) { setTransport(b.getAttribute('data-dt')); return; }
      else if (b.hasAttribute('data-dp')) d.people = b.getAttribute('data-dp');
      else if (b.hasAttribute('data-db')) d.budget = b.getAttribute('data-db');
      else if (b.hasAttribute('data-dstart')) d.startTime = b.getAttribute('data-dstart');
      else if (b.hasAttribute('data-dtheme')) {
        var th = b.getAttribute('data-dtheme'); var arr = (d.themes || ['any']).slice();
        if (th === 'any') arr = ['any'];
        else { arr = arr.filter(function (x) { return x !== 'any'; }); var ix = arr.indexOf(th); if (ix >= 0) arr.splice(ix, 1); else arr.push(th); if (!arr.length) arr = ['any']; }
        d.themes = arr;
      } else if (b.hasAttribute('data-dage')) {
        var ag = b.getAttribute('data-dage'); var aa = (d.ages || []).slice(); var i2 = aa.indexOf(ag); if (i2 >= 0) aa.splice(i2, 1); else aa.push(ag); d.ages = aa;
      }
      paintItinDetail();
    });
    var ds = $('#dStart'); if (ds) ds.addEventListener('change', function () { STATE.itinDetail.startTime = ds.value || '09:00'; paintItinDetail(); });
    var dorg = $('#dOrigin'); if (dorg) dorg.addEventListener('change', function () { STATE.itinDetail.origin = dorg.value || 'all'; refreshDistanceUI(); });
    var tb = $('#tabbar');
    if (tb) tb.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tab]'); if (!b) return;
      var tab = b.getAttribute('data-tab');
      if (tab === 'home') { paintTabs('home'); if (STATE.regionId) backToHub(); else window.scrollTo({ top: 0, behavior: 'smooth' }); }
      else if (tab === 'map') { if (STATE.regionId && STATE.region) { paintTabs('map'); scrollToEl('#mapCard'); } else { paintTabs('home'); toast(t('needRegion')); } }
      else if (tab === 'itin') { if (STATE.regionId && STATE.region) { paintTabs('itin'); scrollToEl('#itinCard'); } else { paintTabs('home'); toast(t('needRegion')); } }
      else if (tab === 'trip') { paintTabs('trip'); openMyTrip(); }
      else if (tab === 'menu') { paintTabs('menu'); openMenu(); }
    });
    var mm = $('#menuModal');
    if (mm) mm.addEventListener('click', function (e) {
      var b = e.target.closest('[data-menu],[data-lang]'); if (!b) return;
      if (b.hasAttribute('data-lang')) { applyLang(b.getAttribute('data-lang')); closeModal('menuModal'); return; }
      var act = b.getAttribute('data-menu');
      if (act === 'theme') { toggleTheme(); return; }
      if (act === 'large') { toggleLarge(); return; }
      if (act.indexOf('size:') === 0) { applyTextSize(act.slice(5)); return; }
      if (act === 'partner') { replaceModal('menuModal', 'partnerModal'); openPartner(); return; }
      if (act === 'inquiry') { replaceModal('menuModal', 'inquiryModal'); openInquiry(); return; }
      if (act === 'admin') { replaceModal('menuModal', 'adminModal'); openAdmin(); return; }
      if (act === 'transit') { renderTransitGuide(); replaceModal('menuModal', 'transitModal'); return; }
      closeModal('menuModal');
      if (act === 'hub') backToHub();
      else if (act === 'calc') { if (STATE.region) scrollToEl('#calcCard'); }
      else if (act === 'pet') { if (!STATE.region) { toast(t('needRegion')); return; } STATE.filters.pet = true; STATE.filters.cat = 'all'; applyFilters(); renderCatTiles(); renderPetChip(); scrollToEl('#listTitle'); }
      else if (act.indexOf('cat:') === 0) { if (!STATE.region) { toast(t('needRegion')); return; } STATE.filters.cat = act.slice(4); STATE.filters.pet = false; applyFilters(); renderCatTiles(); renderPetChip(); scrollToEl('#listTitle'); }
    });
    var mtb = $('#myTripBody');
    if (mtb) mtb.addEventListener('click', function (e) {
      var b = e.target.closest('[data-trip-open]'); if (!b) return;
      var sid = b.getAttribute('data-trip-open');
      hideModal('myTripModal');
      if (modalPushed) { modalPushed = false; try { history.back(); } catch (err) {} }
      setTimeout(function () { openSido(sid); }, 90);
    });
    document.addEventListener('click', function (e) {
      var b = e.target.closest('.js-inquiry'); if (!b) return;
      e.preventDefault();
      openInquiry(b.getAttribute('data-id') || null);
    });
    var iq = $('#inquiryForm'); if (iq) iq.addEventListener('submit', submitInquiry);
    window.addEventListener('popstate', function () {
      modalPushed = false;
      if (activeModal) { hideModal(activeModal); activeModal = null; return; }
      ['detailModal', 'partnerModal', 'adminModal', 'inquiryModal', 'myTripModal', 'menuModal', 'transitModal'].forEach(function (id) {
        var m = $('#' + id); if (m && !m.hidden) hideModal(id);
      });
    });
  }

  /* ═══════════ 18c. v4e: 지도 동선 그리기 · 번호 핀 타임라인 · 상태 스트립 ═══════════ */
  function paintRouteDrawUI() {
    var btn = $('#routeDrawBtn'), on = !!STATE.routeDraw;
    if (btn) {
      btn.setAttribute('aria-pressed', String(on));
      var tx = $('#routeDrawBtnTx'); if (tx) tx.textContent = t(on ? 'routeDrawOn' : 'routeDraw');
    }
    var hint = $('#routeDrawHint'); if (hint) hint.textContent = t(on ? 'routeDrawHint' : 'routeDrawHintOff');
    var ctl = $('#mapCtl'); if (ctl) ctl.classList.toggle('route-on', on);
    if (STATE.region) {
      var mode = mapMode();
      var cap = $('#mapCaption');
      if (cap) cap.textContent = t(on ? 'mapCaptionRoute' : (mode === 'overview' ? 'mapCaption' : 'mapCaptionPlaces'));
    }
    window.__JD_STATE.routeDraw = on;
  }
  function paintMapRouteUI() {
    var nav = $('#mapRouteNav'), sumEl = $('#mapRouteSum'), reset = $('#routeDrawReset');
    if (nav) {
      if (!STATE.route.length) { nav.hidden = true; nav.innerHTML = ''; }
      else {
        nav.hidden = false;
        nav.setAttribute('aria-label', t('routeNavAria'));
        nav.innerHTML = STATE.route.map(function (id, i) {
          var p = SIDO_PLACE(id); if (!p) return '';
          return '<li class="mrn-item"><button type="button" class="mrn-go js-route-nav" data-id="' + esc(id) + '"><span class="mrn-n">' + (i + 1) + '</span><span class="mrn-nm">' + esc(nameOf(p)) + '</span></button>' +
            '<button type="button" class="x-btn mrn-x" data-route-remove="' + esc(id) + '" aria-label="' + esc(t('routeRemoveAria', nameOf(p))) + '">✕</button></li>';
        }).join('');
      }
    }
    if (sumEl) {
      var rd = STATE.routeData;
      if (STATE.route.length < 2) { sumEl.hidden = true; sumEl.textContent = ''; }
      else if (!rd) { sumEl.hidden = false; sumEl.textContent = t('routeNeed2'); }
      else {
        sumEl.hidden = false;
        sumEl.textContent = tmodeLabel(rd.mode || 'car') + ' · ' + t('routeSumMap', rd.km.toFixed(1) + 'km', durTxt(rd.min), STATE.route.length);
      }
    }
    if (reset) reset.hidden = !STATE.route.length;
    paintRouteDrawUI();
  }
  function toggleRouteDraw(force) {
    STATE.routeDraw = (force === undefined) ? !STATE.routeDraw : !!force;
    if (STATE.region) { try { renderMap(); } catch (e) {} }
    paintRouteDrawUI();
    toast(t(STATE.routeDraw ? 'routeDrawHint' : 'routeDrawHintOff'));
    updateState({});
  }
  function toggleHubRoute(did) {
    var d = districtOf(did); if (!d) return;
    var hid = hubRouteId(d);
    if (STATE.route.indexOf(hid) >= 0) routeRemove(hid); else routeAdd(hid);
  }
  function togglePlaceRoute(id) {
    if (STATE.route.indexOf(id) >= 0) routeRemove(id); else routeAdd(id);
  }
  function openDistrictFromMap(did) {
    var d = districtOf(did); if (!d) return;
    selectHubDistrict(did, true);   // 필터 + 거점 카드 + 지도가 그 구의 장소 보기로 전환
    toast(t('districtOpened', districtLabel(d), d.count));
    updateState({});
  }
  function hubSearchGo() {
    var inp = $('#hubSearchInput'); var q = inp ? (inp.value || '').trim() : '';
    STATE.hub.q = q; renderSidoGrid();
    var vis = $$('#sidoGrid .scard');
    if (vis.length === 1) { openSido(vis[0].getAttribute('data-sido')); return; }
    scrollToEl('#sidoGrid');
    var note = $('#hubSearchNote'); if (note) note.textContent = q ? (vis.length ? t('hubSearchNote', vis.length) : t('hubSearchNone')) : '';
  }
  /* 날짜 · 실시간 날씨(Open-Meteo, 온라인일 때만) · 기준지 스트립 — 강원도착 v47과 같은 스타일 */
  var WMO_ICON = [
    [[0], '☀️', 'wmo0'], [[1, 2], '⛅', 'wmo1'], [[3], '☁️', 'wmo2'], [[45, 48], '🌫️', 'wmo3'],
    [[51, 53, 55, 56, 57], '🌦️', 'wmo4'], [[61, 63, 65, 66, 67], '🌧️', 'wmo5'], [[71, 73, 75, 77], '❄️', 'wmo6'],
    [[80, 81, 82], '🌦️', 'wmo7'], [[85, 86], '❄️', 'wmo6'], [[95, 96, 99], '⛈️', 'wmo8']
  ];
  function wmoInfo(code) {
    for (var i = 0; i < WMO_ICON.length; i++) if (WMO_ICON[i][0].indexOf(code) >= 0) return { ic: WMO_ICON[i][1], key: WMO_ICON[i][2] };
    return { ic: '☁️', key: 'wmo2' };
  }
  var WD_KO = ['일', '월', '화', '수', '목', '금', '토'];
  var WD_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var WD_JA = ['日', '月', '火', '水', '木', '金', '土'];
  var WD_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function paintStatusDate() {
    var el = $('#ssDate'); if (!el) return;
    var d = new Date(), l = STATE.lang;
    var base = '📅 ' + d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
    if (l === 'ko') el.textContent = base + '(' + WD_KO[d.getDay()] + ')';
    else if (l === 'en') el.textContent = base + ' (' + WD_EN[d.getDay()] + ')';
    else if (l === 'ja') el.textContent = base + '(' + WD_JA[d.getDay()] + ')';
    else el.textContent = base + ' ' + WD_ZH[d.getDay()];
  }
  function statusPoint() {
    if (STATE.geo) return { lat: STATE.geo.lat, lng: STATE.geo.lng, key: 'geo' };
    if (STATE.region && STATE.region.center) {
      return { lat: STATE.region.center[0], lng: STATE.region.center[1], key: 'r:' + STATE.regionId, name: STATE.region.name[STATE.lang] || STATE.region.name.ko };
    }
    var seoul = STATE.sidos.filter(function (s) { return s.id === 'seoul'; })[0] || {};
    return { lat: 37.5665, lng: 126.978, key: 'hub', name: STATE.lang === 'ko' ? '서울' : (seoul.en || 'Seoul') };
  }
  function paintStatusLoc() {
    var el = $('#ssLoc'); if (!el) return;
    var pt = statusPoint();
    if (STATE.region) el.textContent = t('ssLocRegion', pt.name || '');
    else el.textContent = t('ssLocHub');
    var si = $('#ssInfo'); if (si) si.setAttribute('aria-label', t('ssInfoToast'));
  }
  function paintStatusWeather(force) {
    var wx = $('#ssWx'); if (!wx) return;
    var pt = statusPoint();
    function offline() { wx.textContent = t('ssOffline'); wx.setAttribute('data-kind', 'fallback'); }
    var ck = 'jd.wx.v1.' + pt.key;
    try {
      var cached = JSON.parse(sessionStorage.getItem(ck) || 'null');
      if (cached && !force && Date.now() - cached.at < 600000) {
        var w0 = wmoInfo(cached.code);
        wx.textContent = w0.ic + ' ' + t(w0.key) + ' ' + Math.round(cached.t) + '°C';
        wx.setAttribute('data-kind', 'live');
        return;
      }
    } catch (e) {}
    if (!/^https?:$/.test(location.protocol) || !window.fetch) { offline(); return; }
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + pt.lat.toFixed(4) +
      '&longitude=' + pt.lng.toFixed(4) + '&current=temperature_2m,weather_code&timezone=Asia%2FSeoul';
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; offline(); } }, 4500);
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      if (done) return;
      done = true; clearTimeout(timer);
      var c = j && j.current;
      if (!c || typeof c.temperature_2m !== 'number') { offline(); return; }
      var w = wmoInfo(c.weather_code);
      wx.textContent = w.ic + ' ' + t(w.key) + ' ' + Math.round(c.temperature_2m) + '°C';
      wx.setAttribute('data-kind', 'live');
      try { sessionStorage.setItem(ck, JSON.stringify({ at: Date.now(), t: c.temperature_2m, code: c.weather_code })); } catch (e) {}
    }).catch(function () { if (!done) { done = true; clearTimeout(timer); offline(); } });
  }
  function paintStatus() {
    paintStatusDate();
    paintStatusLoc();
    paintStatusWeather(false);
  }
  function reloadCurrent() {
    if (STATE.regionId) {
      var meta = STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {};
      openSido(STATE.regionId, null, { force: true });
      paintStatusWeather(true);
      toast(t('reloadRegionToast', brandOf(meta) || ''));
    } else {
      STATE.hub.q = ''; var _hi = $('#hubSearchInput'); if (_hi) _hi.value = '';
      renderHub(); paintStatusWeather(true); toast(t('reloadToast'));
    }
  }

  /* ═══════════ 18d. v4i: 이동 수단 3종 · 여행 혜택 및 업체 제휴 · 접근성 보강 ═══════════ */
  function paintTmodeUI() {
    var m = tmodeNow();
    $$('.tmode-seg [data-tmode]').forEach(function (b) {
      var v = b.getAttribute('data-tmode');
      b.setAttribute('aria-pressed', String(v === m));
      var lb = t('tmode' + tmodeCap(v));
      if (b.textContent !== lb) b.textContent = lb;
    });
    $$('#itinDetail [data-dt]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-dt') === m));
    });
    var now = $('#tmodeNow'); if (now) now.textContent = t('tmodeNow', tmodeLabel(m));
    var tg = $('#tmodeTarget'); if (tg) tg.textContent = t('tmodeTarget_' + m);
    var n1 = $('#tmodeNote'); if (n1) n1.textContent = t('tmodeLiveNote');
    var n2 = $('#tmodeNote2'); if (n2) { n2.textContent = m === 'walk' ? t('tmodeWalkNote') : (m === 'car' ? t('tmodeCarNote') : ''); n2.hidden = m === 'bus'; }
    var gb = $('#tmodeGeoBtn'); if (gb) gb.textContent = t('tmodeGeoBtn');
    document.documentElement.setAttribute('data-tmode', m);
    window.__JD_STATE.transport = m;
  }
  function setTransport(m) {
    if (TMODES.indexOf(m) < 0) m = 'car';
    STATE.transport = m; STATE.itinDetail.transport = m;
    try { LS.set('jd.tmode.v1', m); } catch (e) {}
    paintTmodeUI();
    refreshDirLinks();
    if (STATE.itinData) { try { buildItinerary(); } catch (e2) {} }
    if (STATE.route.length >= 2) { try { calcRoute(); } catch (e3) {} }
    if (STATE.dhc.open) paintHubEta(false);
    try { paintCardEtas(); } catch (e4) {}
    if (STATE.detailId && !$('#detailModal').hidden) paintDetailDirLinks(STATE.detailId);
    updateState({});
  }
  var BENEFITS = {
    hub: [
      { k: 'partner', ic: '🏢', t: 'benefitPartnerT', d: 'benefitPartnerD', badge: 'live' },
      { k: 'transit', ic: '🚆', t: 'benefitTransitT', d: 'benefitTransitD', badge: 'live' },
      { k: 'booking', ic: '🛏️', t: 'benefitStayT', d: 'benefitStayD', badge: 'soon' },
      { k: 'coupon', ic: '🎟️', t: 'benefitCouponT', d: 'benefitCouponD', badge: 'prep' }
    ],
    region: [
      { k: 'partner', ic: '🏢', t: 'benefitPartnerT', d: 'benefitPartnerD', badge: 'live' },
      { k: 'transit', ic: '🚆', t: 'benefitTransitT', d: 'benefitTransitD', badge: 'live' },
      { k: 'staylist', ic: '🛏️', t: 'benefitStayListT', d: 'benefitStayListD', badge: 'live' },
      { k: 'calc', ic: '🧮', t: 'benefitCalcT', d: 'benefitCalcD', badge: 'live' },
      { k: 'booking', ic: '🛏️', t: 'benefitStayT', d: 'benefitStayD', badge: 'soon' },
      { k: 'coupon', ic: '🎟️', t: 'benefitCouponT', d: 'benefitCouponD', badge: 'prep' }
    ]
  };
  function renderBenefits(which) {
    var hostId = which === 'region' ? 'regionBenefits' : 'hubBenefits';
    var host = document.getElementById(hostId); if (!host) return;
    var bodyId = hostId + 'Body', togId = hostId + 'Toggle';
    var open = host.getAttribute('data-open') === '1';
    var items = BENEFITS[which] || BENEFITS.hub;
    var badge = { live: t('benefitBadgeLive'), soon: t('benefitBadgeSoon'), prep: t('benefitBadgePrep') };
    host.setAttribute('aria-label', t('benefitsTitle'));
    host.innerHTML = '<div class="benefits-head">' +
      '<p class="sec-kicker">' + (which === 'region' ? '⑧ ' : '') + '<span>' + esc(t('benefitsKicker')) + '</span></p>' +
      '<div class="benefits-trow"><h2 class="benefits-t" id="' + hostId + 'Title"><span aria-hidden="true">🎁</span> <span>' + esc(t('benefitsTitle')) + '</span></h2>' +
      '<button type="button" class="btn ghost sm benefits-toggle" id="' + togId + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="' + bodyId + '">' + esc(t(open ? 'benefitsClose' : 'benefitsOpen')) + '</button></div>' +
      '<p class="benefits-sub">' + esc(t(which === 'region' ? 'benefitsSubRegion' : 'benefitsSubHub')) + '</p></div>' +
      '<div class="benefits-body" id="' + bodyId + '"' + (open ? '' : ' hidden') + '>' +
      '<div class="benefit-grid">' + items.map(function (it) {
        return '<button type="button" class="benefit-card" data-benefit="' + it.k + '" data-which="' + which + '">' +
          '<span class="benefit-ic" aria-hidden="true">' + it.ic + '</span>' +
          '<span class="benefit-tx"><b>' + esc(t(it.t)) + '</b><small>' + esc(t(it.d)) + '</small></span>' +
          '<span class="benefit-badge ' + it.badge + '">' + esc(badge[it.badge]) + '</span></button>';
      }).join('') + '</div>' +
      '<p class="benefits-note">' + esc(t('benefitsNote')) + '</p></div>';
  }
  function renderAllBenefits() { try { renderBenefits('hub'); } catch (e1) {} try { if (STATE.region) renderBenefits('region'); } catch (e2) {} }
  function toggleBenefits(hostId) {
    var host = document.getElementById(hostId); if (!host) return;
    host.setAttribute('data-open', host.getAttribute('data-open') === '1' ? '0' : '1');
    renderBenefits(hostId === 'regionBenefits' ? 'region' : 'hub');
  }
  function onBenefit(k) {
    if (k === 'partner') { openPartner(); return; }
    if (k === 'transit') { openTransitGuide(); return; }
    if (k === 'calc') { if (STATE.region) scrollToEl('#calcCard'); else toast(t('needRegion')); return; }
    if (k === 'staylist') {
      if (!STATE.region) { toast(t('needRegion')); return; }
      STATE.filters.cat = 'stay'; STATE.filters.pet = false; STATE.limit = 24;
      applyFilters(); renderCatTiles(); renderPetChip(); scrollToEl('#listTitle'); return;
    }
    toast(t('benefitsToastSoon'));
  }
  function bindV4i() {
    var tgb = $('#tmodeGeoBtn'); if (tgb) tgb.addEventListener('click', function () { requestGeo({}); });
    document.addEventListener('click', function (e) {
      var t = e.target; if (!t || !t.closest) return;
      var tg = t.closest('.benefits-toggle');
      if (tg) { var host = tg.closest('.benefits'); if (host) toggleBenefits(host.id); return; }
      var bc = t.closest('.benefit-card');
      if (bc) { onBenefit(bc.getAttribute('data-benefit')); return; }
      var tm = t.closest('[data-tmode]');
      if (tm) { setTransport(tm.getAttribute('data-tmode')); return; }
    });
  }

  /* ═══════════ 19. 부팅 ═══════════ */
  function boot() {
    paintThemeBtn();
    bind();
    paintStatus();
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(function () { if (STATE.region && !$('#regionBody').hidden) { try { renderMap(); } catch (e) {} } });
    }
    // 초기 언어 적용(저장된 언어가 한국어가 아니면 정적 문구·브랜드·제목을 먼저 번역)
    applyLang(STATE.lang);
    applyTextSize(STATE.textSize, true);
    paintTabs('home');
    var ito = $('#itinOut'); if (ito) ito.hidden = true;
    function loadHub() {
      loadIndex().then(function (data) {
        STATE.index = data; STATE.sidos = data.sidos || []; STATE.groups = data.groups || [];
        renderHub();
        paintPartnerSelect();
        var params = new URLSearchParams(location.search);
        var sid = params.get('sido');
        if (sid && STATE.sidos.some(function (s) { return s.id === sid; })) {
          openSido(sid, params.get('place'));
        } else {
          scheduleIdlePrefetch();
        }
        window.__JD_STATE.ready = true;
        window.dispatchEvent(new CustomEvent('jd-ready'));
      }).catch(function (err) {
        var grid = $('#sidoGrid');
        if (grid) {
          grid.innerHTML = '<div class="card" style="padding:18px;grid-column:1/-1;text-align:center"><p>' + esc(t('loadError')) + '</p>' +
            '<button class="btn cta sm" type="button" id="hubIndexRetry">' + esc(t('retry')) + '</button></div>';
          var rb = $('#hubIndexRetry');
          if (rb) rb.addEventListener('click', function () { grid.innerHTML = ''; loadHub(); });
        }
        window.__JD_STATE.errors.push(String(err));
      });
    }
    loadHub();
    // 서비스워커 (GitHub Pages https 에서만)
    if ('serviceWorker' in navigator && location.hostname === 'sasu52ssong.github.io') {
      window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
    }
  }

  window.__JD = {
    openSido: openSido, backToHub: backToHub, applyLang: applyLang, applyFilters: applyFilters,
    routeAdd: routeAdd, routeRemove: routeRemove, optimizeRoute: optimizeRoute, buildItinerary: buildItinerary,
    openDetail: openDetail, closeModal: closeModal, openAdmin: openAdmin, openPartner: openPartner,
    calcRoute: calcRoute, toast: toast, state: STATE,
    openInquiry: openInquiry, openMyTrip: openMyTrip, openMenu: openMenu, toggleLarge: toggleLarge, applyTextSize: applyTextSize, setTextSize: applyTextSize, paintTabs: paintTabs,
    renderHubCard: renderHubCard, closeHubCard: closeHubCard, selectHubDistrict: selectHubDistrict, paintHubEta: paintHubEta, renderMap: renderMap,
    fetchRegionJson: fetchRegionJson, prefetchRegion: prefetchRegion, paintLargeLabels: paintLargeLabels, updateAreaFade: updateAreaFade,
    toggleRouteDraw: toggleRouteDraw, mapMode: mapMode, paintStatus: paintStatus, repaintStatusWeather: function () { paintStatusWeather(true); },
    applyRouteDraw: function (on) { STATE.routeDraw = !!on; if (STATE.region) renderMap(); paintRouteDrawUI(); updateState({}); },
    toggleHubRoute: toggleHubRoute, togglePlaceRoute: togglePlaceRoute, openDistrictFromMap: openDistrictFromMap, reloadCurrent: reloadCurrent,
    openTransitGuide: openTransitGuide, requestTransitGeo: requestTransitGeo, transitUrls: transitUrls, renderTransitGuide: renderTransitGuide
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
