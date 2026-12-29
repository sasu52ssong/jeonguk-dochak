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
    heroSub: ['17개 시·도 {0}곳 · 검색부터 맞춤 일정까지', '17 regions · {0} places — from search to a tailored itinerary', '17市・道 {0}か所 · 検索からおまかせ日程まで', '17个市·道 {0}处 · 从搜索到定制行程'],
    statSido: ['개 시·도', 'regions', '市・道', '个市·道'],
    statPlaces: ['곳 전체', 'places in total', 'か所（全体）', '处·总计'],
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
    footNote: ['관광 정보는 변경될 수 있으니 방문 전 운영시간·요금·휴무를 꼭 한 번 더 확인하세요. 지도 좌표·요약은 공개·공식 자료를 정리한 것이며, 도로 경로는 OSRM(실시간 교통 미반영) 기준입니다. 방문 통계는 Google Analytics 익명 통계로만 수집됩니다. 회원 이메일·닉네임과 게시글·댓글·분실물·정보 오류 제보·저장 일정은 Supabase(서울 리전)에 보관되며, 비밀번호는 저장하지 않습니다.', 'Details may change — please double-check hours, fees and closures before visiting. Coordinates and summaries come from public/official sources; road routes are from OSRM (no live traffic). Visits are counted only with anonymous Google Analytics statistics. Member email and nickname, plus posts, comments, lost & found items, info error reports and saved plans, are stored in Supabase (Seoul region); passwords are never stored.', '観光情報は変更されることがあります。訪問前に営業時間・料金・休館日をもう一度ご確認ください。道路ルートはOSRM（リアルタイム交通未反映）基準です。訪問統計はGoogle Analyticsの匿名統計のみで収集されます。 会員のメール・ニックネーム、投稿・コメント・落とし物・情報誤り報告・保存した日程はSupabase（ソウル地域）に保管され、パスワードは保存しません。', '旅游信息可能变动，访问前请再次确认营业时间、费用与休息日。道路路线基于OSRM（不含实时路况）。访问统计仅以 Google Analytics 匿名统计方式收集。 会员邮箱与昵称、帖子、评论、失物招领、信息错误报告及保存的行程存放在 Supabase（首尔区域）；密码不会被保存。'],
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
    easybarHintSmall: ['작은 글씨로 보는 중', 'Viewing in small text', '小さい文字で表示中', '正在以小字号查看'],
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
    easybarHintBig: ['큰 글씨로 보는 중', 'Viewing in large text', '大きい文字で表示中', '正在以大字号查看'],
    easybarHintMid: ['기본 중간 글씨', 'Medium text (default)', '基本の中くらいの文字', '默认中字'],
    easybarHintSmall: ['작은 글씨로 보는 중', 'Viewing in small text', '小さい文字で表示中', '正在以小字号查看'],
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
    footMeta: ["전국도착 v4u · 17개 시·도 182개 시·군·구 교통 거점·캐릭터 · 겉바속초 네이밍 · 강원 1,005곳(강원도착) · 제주 280곳(제주도착) · 15개 시·도 6,824곳 확충 · 반려견 동반 854곳 · 외국인 친화 대중교통 가이드 · 이동 수단 3종(자가용·대중교통·도보) · 초성·자동완성 검색 · 일정 .ics 캘린더 · 데이터 출처 표기 · 좌표 OpenStreetMap·위키데이터 · 사진 Google Maps·위키미디어 공용 · 위키미디어 사진 저작자·라이선스 표기 · 2026.12 · 회원 로그인·커뮤니티·분실물·정보 오류 제보·일정 저장(Supabase) · 하단 5탭 · 반려견·외국인 특화 2축 · B2G/B2B 협력 안내", "Jeonguk Dochak v4u · transport hubs and characters for all 182 districts across 17 regions · nicknames · Gangwon 1,005 (Gangwon Dochak) · Jeju 280 (Jeju Dochak) · 6,824 places added across 15 regions · 854 pet-friendly places · visitor-friendly transit guide · 3 transport modes (car · transit · walk) · consonant autocomplete search · .ics calendar export · data sources shown · Coordinates OpenStreetMap & Wikidata · Photos Google Maps & Wikimedia Commons · Wikimedia photo author & license credits · Dec 2026 · member sign-in · community · lost & found · info error reports · saved plans (Supabase) · 5 bottom tabs · pet & visitor 2-axis · B2G/B2B partnerships", "全国到着 v4u・17市・道182市・郡・区の代表交通拠点・キャラクター・ネーミング・江原1,005（江原到着）・済州280（済州到着）・15市・道6,824か所を拡充・ペット同伴854か所・外国人にやさしい公共交通ガイド・移動手段3種（車・公共交通・徒歩）・初声・自動補完検索・日程.icsカレンダー・出典表示・座標OpenStreetMap・ウィキデータ・写真Googleマップ・ウィキメディア・コモンズ・ウィキメディア写真の著作者・ライセンス表示・2026.12 · 会員ログイン・コミュニティ・落とし物・情報誤り報告・日程保存（Supabase） · 下部5タブ・ペット・外国人特化2軸・B2G/B2B連携案内", "全国到达 v4u · 17个市·道182个市·郡·区交通枢纽·角色 · 昵称 · 江原1,005处(江原到达) · 济州280处(济州到达) · 15个市·道扩充6,824处 · 可携宠物854处 · 外籍游客友好公共交通指南 · 3种出行方式(自驾·公共交通·步行) · 初声·自动补全搜索 · 行程.ics日历 · 数据来源标注 · 坐标OpenStreetMap·维基数据 · 照片Google地图·维基共享资源 · 维基共享资源照片作者·许可协议标注 · 2026.12 · 会员登录·社区·失物招领·信息错误报告·行程保存(Supabase) · 底部5标签 · 宠物·外国人特色2轴 · B2G/B2B合作指南"],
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
    modalCloseAria: ['닫기', 'Close', '閉じる', '关闭'],
    /* ── v4j: 통합 검색(초성·자동완성·최근 검색어·오타 보정) · .ics 캘린더 · 카카오톡 공유 · 데이터 출처 · 사실/편집자 추천 ── */
    v4jSug: ['검색 제안', 'Suggestions', '検索候補', '搜索建议'],
    v4jChoRes: ['초성 검색 결과', 'Consonant search results', '初声検索の結果', '初声搜索结果'],
    v4jRecent: ['최근 검색어', 'Recent searches', '最近の検索', '最近搜索'],
    v4jRecentClearAll: ['전체 삭제', 'Clear all', 'すべて削除', '全部删除'],
    v4jRecentCloseAria: ['최근 검색어 닫기', 'Close recent searches', '最近の検索を閉じる', '关闭最近搜索'],
    v4jRecentEmpty: ['최근 검색어가 없어요 — 찾는 곳을 입력해 보세요.', 'No recent searches — type where you want to go.', '最近の検索はありません — 行き先を入力してみてください。', '暂无最近搜索 — 请输入想去的地方。'],
    v4jChoHint: ['초성으로 찾기 — 예: ㅅㅊ → 속초', 'Search by initial consonants — type only the first consonants of a place name, e.g. Sokcho', '初声で検索 — 地名の初声だけを入力（例：束草）', '按初声搜索 — 只输入地名的初声（例：束草）'],
    v4jFixTpl: ['이렇게 찾았어요: {0}', 'Did you mean: {0}?', 'もしかして：{0}', '你是不是要找：{0}'],
    v4jRecentRemoved: ['최근 검색어에서 지웠어요', 'Removed from recent searches', '最近の検索から削除しました', '已从最近搜索中删除'],
    v4jRecentCleared: ['최근 검색어를 모두 지웠어요', 'Cleared recent searches', '最近の検索をすべて削除しました', '已清空最近搜索'],
    v4jRecentDelAria: ['최근 검색어 삭제', 'Remove recent search', '最近の検索を削除', '删除最近搜索'],
    v4jUnit: ['곳', ' places', 'か所', '处'],
    v4jCatCount: ['카테고리 · {0}곳', 'Category · {0} places', 'カテゴリー・{0}か所', '分类 · {0}处'],
    v4jIcsBtn: ['📅 캘린더에 추가 (.ics)', '📅 Add to calendar (.ics)', '📅 カレンダーに追加 (.ics)', '📅 添加到日历 (.ics)'],
    v4jShareBtn: ['💬 카카오톡 공유', '💬 Share via KakaoTalk', '💬 カカオトークで共有', '💬 通过 KakaoTalk 分享'],
    v4jIcsTitle: ['전국도착 여행 일정', 'Jeonguk Dochak trip itinerary', '全国到着 旅行日程', '全国到达 旅行行程'],
    v4jIcsSaved: ['일정을 .ics 파일로 저장했어요 — 캘린더 앱에서 열어 추가하세요.', 'Saved your itinerary as an .ics file — open it in your calendar app to add it.', '日程を.icsファイルで保存しました — カレンダーアプリで開いて追加してください。', '已将行程保存为 .ics 文件 — 请在日历应用中打开并添加。'],
    v4jIcsEmpty: ['공유할 일정이 없어요 — 먼저 일정을 만들어 주세요.', 'There is no itinerary to share — build one first.', '共有できる日程がありません — 先に日程を作ってください。', '没有可分享的行程 — 请先生成行程。'],
    v4jIcsFail: ['저장하지 못했어요 — 잠시 후 다시 시도해 주세요.', 'Could not save — please try again in a moment.', '保存できませんでした — しばらくしてから再試行してください。', '保存失败 — 请稍后重试。'],
    v4jShareCopied: ['일정을 복사했어요 — 카카오톡을 열어 붙여넣기 하세요.', 'Itinerary copied — open KakaoTalk and paste it.', '日程をコピーしました — カカオトークを開いて貼り付けてください。', '已复制行程 — 请打开 KakaoTalk 粘贴。'],
    v4jShareCopyFail: ['복사가 막혀 있어요 — 길게 눌러 복사해 주세요.', 'Copy was blocked — press and hold to copy.', 'コピーができません — 長押しでコピーしてください。', '复制被阻止 — 请长按复制。'],
    v4jIcsCal: ['전국도착 여행 일정 {0}', 'Jeonguk Dochak trip itinerary {0}', '全国到着 旅行日程 {0}', '全国到达 旅行行程 {0}'],
    v4jStopLabel: ['일정 장소', 'Itinerary stop', '日程スポット', '行程地点'],
    v4jReturn: ['출발지로 복귀', 'Back to start', '出発地に戻る', '返回出发地'],
    v4jChecked: ['최종 확인', 'Last checked', '最終確認', '最后确认'],
    v4jFacts: ['사실 정보', 'Facts', '事実情報', '事实信息'],
    v4jFactsSub: ['요금·주차·영업시간·주소', 'Fees · parking · hours · address', '料金・駐車場・営業時間・住所', '费用·停车·营业时间·地址'],
    v4jEdPick: ['편집자 추천', 'Editor pick', '編集部おすすめ', '编辑推荐'],
    v4jWiki: ['위키백과·위키데이터', 'Wikipedia · Wikidata', 'ウィキペディア・ウィキデータ', '维基百科·维基数据'],
    v4jSrcPublic: ['공개 관광 자료', 'Public tourism data', '公開観光資料', '公开旅游资料'],
    v4jSearchDialog: ['검색 제안과 최근 검색어', 'Search suggestions and recent searches', '検索候補と最近の検索', '搜索建议与最近搜索'],
    /* ── v4k: 제보·입점 폼 스팸 방지(쿨다운 안내) ── */
    v4kCooldown: ['잠시 후 다시 보내 주세요 — {0}초 후에 보낼 수 있어요.', 'Please wait a moment — you can send again in {0}s.', 'しばらくしてからもう一度送信してください — {0}秒後に送信できます。', '请稍候 — {0}秒后可再次提交。'],
    /* ── v4l: 사진 출처·라이선스 표기(위키미디어 공용 · CC/KOGL/PD/CC0) ── */
    v4lPhoto: ['사진', 'Photo', '写真', '照片'],
    v4lPhotoCredit: ['사진 출처', 'Photo credit', '写真クレジット', '照片来源'],
    v4lAuthor: ['저작자', 'Author', '作者', '作者'],
    v4lLicense: ['라이선스', 'License', 'ライセンス', '许可协议'],
    v4lOriginal: ['원본', 'Source', '元画像', '原图'],
    v4lModified: ['크롭·리사이즈 변경본', 'Cropped & resized', '切り抜き・リサイズ版', '裁剪·缩放版本'],
    v4lCommons: ['위키미디어 공용', 'Wikimedia Commons', 'ウィキメディア・コモンズ', '维基共享资源'],
    /* ── v4n: 회원 로그인 · 방문자 커뮤니티 · 분실물 · 정보 오류 제보 · 일정 저장 (Supabase jk_*) ── */
    v4nLogin: ['로그인', 'Sign in', 'ログイン', '登录'],
    v4nSignup: ['회원가입', 'Sign up', '会員登録', '注册'],
    v4nLogout: ['로그아웃', 'Sign out', 'ログアウト', '退出登录'],
    v4nAuthTitle: ['👤 로그인 · 회원가입', '👤 Sign in · Sign up', '👤 ログイン・会員登録', '👤 登录 · 注册'],
    v4nNickTitle: ['닉네임 변경', 'Change nickname', 'ニックネーム変更', '修改昵称'],
    v4nRecTitle: ['🔑 새 비밀번호 설정', '🔑 Set a new password', '🔑 新しいパスワード設定', '🔑 设置新密码'],
    v4nEmail: ['이메일', 'Email', 'メール', '邮箱'],
    v4nPw: ['비밀번호', 'Password', 'パスワード', '密码'],
    v4nPw8: ['비밀번호 (8자 이상)', 'Password (8+ characters)', 'パスワード（8文字以上）', '密码（8位以上）'],
    v4nPwPh: ['8자 이상', '8+ characters', '8文字以上', '8位以上'],
    v4nPw2: ['비밀번호 확인', 'Confirm password', 'パスワード確認', '确认密码'],
    v4nNick: ['닉네임 (1~20자)', 'Nickname (1–20 chars)', 'ニックネーム（1〜20文字）', '昵称（1~20个字符）'],
    v4nNickPh: ['게시판에 표시될 이름', 'Name shown on posts', '掲示板に表示される名前', '显示在帖子上的名字'],
    v4nNewNick: ['새 닉네임 (1~20자)', 'New nickname (1–20 chars)', '新しいニックネーム（1〜20文字）', '新昵称（1~20个字符）'],
    v4nKeep: ['로그인 상태 유지', 'Stay signed in', 'ログイン状態を保持', '保持登录状态'],
    v4nKeepHint: ['체크 해제 시 브라우저를 닫으면 자동 로그아웃돼요 (비밀번호는 저장하지 않아요)', 'Uncheck to sign out when you close the browser (your password is never saved)', 'チェックを外すとブラウザを閉じたときに自動ログアウトします（パスワードは保存しません）', '取消勾选后关闭浏览器将自动退出（不会保存密码）'],
    v4nForgot: ['비밀번호를 잊으셨어요?', 'Forgot your password?', 'パスワードをお忘れですか？', '忘记密码？'],
    v4nAuthNote: ['이메일 로그인 운영 중 · 소셜 로그인(Google·카카오) 추가 예정', 'Email sign-in is live · social sign-in (Google · Kakao) planned', 'メールログイン運用中・ソーシャルログイン（Google・Kakao）追加予定', '邮箱登录已上线 · 社交登录(Google·Kakao)计划添加'],
    v4nSignHint: ['가입 확인 이메일이 발송됩니다 — 메일의 링크를 누르면 가입이 완료돼요.', 'A confirmation email will be sent — tap the link in the email to finish signing up.', '確認メールが送信されます — メール内のリンクを押すと登録が完了します。', '将发送确认邮件 — 点击邮件中的链接即可完成注册。'],
    v4nRecHint: ['새 비밀번호를 정해 주세요 — 8자 이상이면 돼요.', 'Choose a new password — 8 characters or more.', '新しいパスワードを設定してください — 8文字以上で大丈夫です。', '请设置新密码 — 8位以上即可。'],
    v4nPwChange: ['비밀번호 변경', 'Change password', 'パスワード変更', '修改密码'],
    v4nPwChanging: ['변경하는 중…', 'Changing…', '変更中…', '正在修改…'],
    v4nAuthModesAria: ['로그인 또는 회원가입', 'Sign in or sign up', 'ログインまたは会員登録', '登录或注册'],
    v4nMsgEmailNeed: ['이메일을 입력해 주세요.', 'Please enter your email.', 'メールアドレスを入力してください。', '请输入邮箱。'],
    v4nMsgEmailBad: ['이메일 형식이 올바르지 않아요.', 'That email address looks invalid.', 'メールアドレスの形式が正しくありません。', '邮箱格式不正确。'],
    v4nMsgPwNeed: ['비밀번호를 입력해 주세요.', 'Please enter your password.', 'パスワードを入力してください。', '请输入密码。'],
    v4nMsgNickLen: ['닉네임은 1~20자로 정해 주세요.', 'Nickname must be 1–20 characters.', 'ニックネームは1〜20文字で設定してください。', '昵称请设为1~20个字符。'],
    v4nMsgPwLen: ['비밀번호는 8자 이상으로 정해 주세요.', 'Password must be at least 8 characters.', 'パスワードは8文字以上にしてください。', '密码请设为8位以上。'],
    v4nMsgPwDiff: ['비밀번호가 서로 달라요.', 'Passwords do not match.', 'パスワードが一致しません。', '两次输入的密码不一致。'],
    v4nMsgBadCred: ['이메일 또는 비밀번호가 올바르지 않아요.', 'Email or password is incorrect.', 'メールアドレスまたはパスワードが正しくありません。', '邮箱或密码不正确。'],
    v4nMsgNotConfirmed: ['이메일 확인이 아직 안 됐어요 — 받은 메일함의 확인 링크를 눌러 주세요.', 'Email not confirmed yet — tap the link in your inbox.', 'メール確認がまだです — 受信トレイの確認リンクを押してください。', '邮箱尚未确认 — 请点击收件箱中的确认链接。'],
    v4nMsgExists: ['이미 가입된 이메일이에요 — 로그인하거나 비밀번호 재설정을 해 보세요.', 'This email is already registered — sign in or reset your password.', 'すでに登録済みのメールです — ログインするかパスワード再設定をお試しください。', '该邮箱已注册 — 请登录或重置密码。'],
    v4nMsgRate: ['요청이 너무 잦아요 — 잠시 후 다시 시도해 주세요.', 'Too many requests — please try again shortly.', 'リクエストが多すぎます — しばらくしてから再試行してください。', '请求过于频繁 — 请稍后再试。'],
    v4nMsgSignMail: ['✉️ 가입 확인 이메일을 보냈어요 — 메일의 확인 링크를 누르면 가입이 완료되고 로그인돼요.', '✉️ Confirmation email sent — tap the link to finish and sign in.', '✉️ 確認メールを送信しました — リンクを押すと登録が完了しログインします。', '✉️ 已发送确认邮件 — 点击链接即可完成注册并登录。'],
    v4nMsgResetMail: ['✉️ 비밀번호 재설정 메일을 보냈어요 — 메일의 링크를 눌러 새 비밀번호를 정해 주세요.', '✉️ Password reset email sent — open the link to set a new password.', '✉️ パスワード再設定メールを送信しました — リンクから新しいパスワードを設定してください。', '✉️ 已发送密码重置邮件 — 请点击链接设置新密码。'],
    v4nMsgLoginOk: ['로그인했어요 — {0}님 환영합니다!', 'Signed in — welcome, {0}!', 'ログインしました — {0}さん、ようこそ！', '已登录 — 欢迎 {0}！'],
    v4nMsgLogoutOk: ['로그아웃했어요.', 'Signed out.', 'ログアウトしました。', '已退出登录。'],
    v4nMsgNickOk: ['닉네임을 바꿨어요: {0}', 'Nickname changed: {0}', 'ニックネームを変更しました：{0}', '昵称已修改：{0}'],
    v4nMsgPwOk: ['비밀번호를 바꿨어요 — 새 비밀번호로 로그인돼요.', 'Password changed — you are signed in with the new password.', 'パスワードを変更しました — 新しいパスワードでログイン中です。', '密码已修改 — 已使用新密码登录。'],
    v4nErrSave: ['저장하지 못했어요 — 잠시 후 다시 시도해 주세요.', 'Couldn\'t save — please try again shortly.', '保存できませんでした — しばらくしてから再試行してください。', '保存失败 — 请稍后再试。'],
    v4nErrLoad: ['불러오지 못했어요 — 잠시 후 다시 시도해 주세요.', 'Couldn\'t load — please try again shortly.', '読み込めませんでした — しばらくしてから再試行してください。', '加载失败 — 请稍后再试。'],
    v4nOffline: ['지금은 서버에 연결할 수 없어요 — 오프라인(미니앱)에서는 보기만 가능하고, 로그인·커뮤니티·제보·저장은 웹에서 이용할 수 있어요.', 'Can\'t reach the server — offline (mini-app) is view-only; sign-in, community, reports and saved plans work on the web.', '現在サーバーに接続できません — オフライン（ミニアプリ）では閲覧のみ、ログイン・コミュニティ・報告・保存はウェブで利用できます。', '现在无法连接服务器 — 离线(迷你应用)仅可浏览，登录、社区、报告与保存请在本网页版使用。'],
    v4nAuthLogged: ['👤 {0}님 로그인됨', '👤 Signed in as {0}', '👤 {0}さんでログイン中', '👤 已登录：{0}'],
    v4nAdminBadge: ['🛡 관리자', '🛡 Admin', '🛡 管理者', '🛡 管理员'],
    v4nAuthPrompt: ['로그인하면 글쓰기·댓글·분실물 신고·제보·일정 저장을 할 수 있어요.', 'Sign in to write posts and comments, report lost items or info errors, and save plans.', 'ログインすると投稿・コメント・落とし物報告・情報報告・日程保存ができます。', '登录后即可发帖、评论、报告失物或信息错误，并保存行程。'],
    v4nLoginSignup: ['로그인 / 회원가입', 'Sign in / Sign up', 'ログイン / 会員登録', '登录 / 注册'],
    v4nNeedLogin: ['로그인이 필요해요 — 로그인 후 다시 눌러 주세요.', 'Please sign in first and try again.', 'ログインが必要です — ログインしてもう一度押してください。', '需要登录 — 请登录后再试。'],
    v4nLoginFirst: ['로그인 후 이용할 수 있어요.', 'Sign in to continue.', 'ログインすると利用できます。', '登录后即可使用。'],
    v4nLoginAdmin: ['관리자 로그인', 'Admin sign in', '管理者ログイン', '管理员登录'],
    v4nSecTitle: ['💬 방문자 커뮤니티 · 🧳 분실물 신고·습득', '💬 Visitor community · 🧳 Lost & found', '💬 訪問者コミュニティ・🧳 落とし物届・拾得', '💬 访客社区 · 🧳 失物招领'],
    v4nSecSub: ['17개 시·도 여행 후기·질문·동행과 분실물 신고·습득을 나누는 게시판입니다.', 'Share trip reviews, questions, meet-ups and lost & found across all 17 regions.', '17市・道の旅行レビュー・質問・同行、落とし物の届け出・拾得を共有する掲示板です。', '分享17个市·道的旅行心得、提问、结伴与失物招领的公告板。'],
    v4nLive: ['실제 운영', 'Live', '実運用中', '实际运营'],
    v4nLiveNote: ['이메일 회원 로그인 · 커뮤니티 · 분실물 게시판 (소셜 로그인 추가 예정)', 'Email member sign-in · community · lost & found board (social sign-in planned)', 'メール会員ログイン・コミュニティ・落とし物掲示板（ソーシャルログイン追加予定）', '邮箱会员登录 · 社区 · 失物招领板（计划添加社交登录）'],
    v4nTabsAria: ['커뮤니티 게시판 탭', 'Community board tabs', 'コミュニティ掲示板タブ', '社区公告板标签'],
    v4nTabComm: ['방문자 커뮤니티', 'Visitor community', '訪問者コミュニティ', '访客社区'],
    v4nTabLost: ['분실물 신고·습득', 'Lost & found', '落とし物届・拾得', '失物招领'],
    v4nSido: ['시·도', 'Region', '市・道', '市·道'],
    v4nCat: ['카테고리', 'Category', 'カテゴリ', '分类'],
    v4nKind: ['구분', 'Type', '区分', '类型'],
    v4nStatusL: ['상태', 'Status', '状態', '状态'],
    v4nAll: ['전체', 'All', 'すべて', '全部'],
    v4nSidoAria: ['시·도 거르기', 'Filter by region', '市・道で絞り込む', '按市·道筛选'],
    v4nCatAria: ['카테고리 거르기', 'Filter by category', 'カテゴリで絞り込む', '按分类筛选'],
    v4nSearchPh: ['제목·내용·닉네임 검색', 'Search title, text or nickname', 'タイトル・本文・ニックネーム検索', '搜索标题·内容·昵称'],
    v4nWrite: ['✏️ 글쓰기', '✏️ Write', '✏️ 書き込む', '✏️ 发帖'],
    v4nLostWrite: ['✏️ 분실·습득 글쓰기', '✏️ Post lost & found', '✏️ 落とし物・拾得を書く', '✏️ 发布失物招领'],
    v4nCatReview: ['후기', 'Review', 'レビュー', '心得'],
    v4nCatQ: ['질문', 'Question', '質問', '提问'],
    v4nCatMeet: ['동행', 'Meet-up', '同行', '结伴'],
    v4nCatTip: ['꿀팁', 'Tips', 'コツ', '攻略'],
    v4nCatFree: ['자유', 'General', '自由', '闲聊'],
    v4nLost: ['분실 신고', 'Lost', '落とし物届', '寻物'],
    v4nFound: ['습득 신고', 'Found', '拾得届', '招领'],
    v4nOpen: ['찾는 중·보관 중', 'Open', '探し中・保管中', '寻找中·保管中'],
    v4nResolved: ['해결 완료', 'Resolved', '解決済み', '已解决'],
    v4nLostSearchNote: ['🔒 전화번호·주민번호 등 민감한 개인정보는 글에 직접 적지 마세요. 연락은 오픈채팅·이메일 힌트처럼 공개해도 되는 방법만 적어 주세요.', '🔒 Do not post sensitive personal details such as phone or ID numbers. Share only public contact hints like an open chat or email hint.', '🔒 電話番号・住民番号などの個人情報は直接書かないでください。連絡はオープンチャット・メールのヒントなど公開してよい方法だけ書いてください。', '🔒 请勿在帖子中直接填写电话号码、身份证号等敏感个人信息，仅填写公开聊天或邮箱提示等可公开的联系方式。'],
    v4nHidden: ['숨김', 'Hidden', '非表示', '已隐藏'],
    v4nEmptyComm: ['아직 글이 없어요 — 첫 글을 남겨 보세요.', 'No posts yet — write the first one.', 'まだ投稿がありません — 最初の投稿を書いてみましょう。', '还没有帖子 — 来写第一篇吧。'],
    v4nEmptyCommFilter: ['조건에 맞는 글이 없어요 — 필터를 바꿔 보세요.', 'No posts match these filters — try changing them.', '条件に合う投稿がありません — フィルターを変えてみてください。', '没有符合条件的帖子 — 请更改筛选条件。'],
    v4nEmptyLost: ['아직 분실물 글이 없어요 — 분실·습득 신고를 남겨 보세요.', 'No lost & found posts yet — post one.', 'まだ落とし物の投稿がありません — 届け出・拾得を書き込んでみましょう。', '还没有失物招领帖 — 来发布一条吧。'],
    v4nEmptyLostFilter: ['조건에 맞는 분실물 글이 없어요 — 필터를 바꿔 보세요.', 'No lost & found posts match these filters — try changing them.', '条件に合う落とし物の投稿がありません — フィルターを変えてみてください。', '没有符合条件的失物招领帖 — 请更改筛选条件。'],
    v4nWriteComm: ['커뮤니티 글쓰기', 'Write a community post', 'コミュニティに投稿', '发布社区帖子'],
    v4nWriteLost: ['분실·습득 글쓰기', 'Write a lost & found post', '落とし物・拾得を投稿', '发布失物招领帖'],
    v4nEditComm: ['커뮤니티 글 수정', 'Edit community post', 'コミュニティ投稿を編集', '编辑社区帖子'],
    v4nEditLost: ['분실·습득 글 수정', 'Edit lost & found post', '落とし物・拾得を編集', '编辑失物招领帖'],
    v4nWriteNick: ['작성자로 표시될 닉네임: {0}', 'Shown as author: {0}', '投稿者として表示されるニックネーム：{0}', '显示为作者的昵称：{0}'],
    v4nTitle: ['제목', 'Title', 'タイトル', '标题'],
    v4nTitlePh: ['제목을 입력해 주세요 (1~120자)', 'Enter a title (1–120 chars)', 'タイトルを入力してください（1〜120文字）', '请输入标题（1~120个字符）'],
    v4nBody: ['내용', 'Details', '内容', '内容'],
    v4nBodyPh: ['내용을 입력해 주세요 (1~5000자)', 'Write the details (1–5000 chars)', '内容を入力してください（1〜5000文字）', '请输入内容（1~5000个字符）'],
    v4nPlace: ['장소', 'Place', '場所', '地点'],
    v4nPlacePh: ['예: 해운대해수욕장 벤치', 'e.g. Haeundae Beach bench', '例：海雲台海水浴場のベンチ', '例：海云台海水浴场长椅'],
    v4nItem: ['물건 이름', 'Item', '品物の名前', '物品名称'],
    v4nItemPh: ['예: 검은색 지갑', 'e.g. black wallet', '例：黒い財布', '例：黑色钱包'],
    v4nDate: ['날짜 (선택)', 'Date (optional)', '日付（任意）', '日期（选填）'],
    v4nDesc: ['상세 설명', 'Description', '詳細説明', '详细说明'],
    v4nDescPh: ['잃어버린·주운 상황을 적어 주세요', 'Describe how it was lost or found', '失くした・拾った状況を書いてください', '请描述遗失或拾获的经过'],
    v4nContact: ['연락 힌트 (선택 · 오픈채팅·이메일 등)', 'Contact hint (optional · open chat, email)', '連絡ヒント（任意・オープンチャット・メールなど）', '联系提示（选填 · 公开聊天·邮箱等）'],
    v4nContactPh: ['예: 오픈채팅 \'v4n 분실물\' 검색', 'e.g. search open chat \'v4n lost\'', '例：オープンチャット「v4n 落とし物」を検索', '例：搜索公开聊天“v4n 失物”'],
    v4nSaveBtn: ['등록', 'Post', '投稿', '发布'],
    v4nSaveEdit: ['수정 저장', 'Save changes', '変更を保存', '保存修改'],
    v4nSaving: ['저장 중…', 'Saving…', '保存中…', '保存中…'],
    v4nErrTitle: ['제목을 입력해 주세요 (1~120자)', 'Enter a title (1–120 chars)', 'タイトルを入力してください（1〜120文字）', '请输入标题（1~120个字符）'],
    v4nErrBody: ['내용을 입력해 주세요 (1~5000자)', 'Write the details (1–5000 chars)', '内容を入力してください（1〜5000文字）', '请输入内容（1~5000个字符）'],
    v4nErrPlace: ['장소를 입력해 주세요 (1~120자)', 'Enter the place (1–120 chars)', '場所を入力してください（1〜120文字）', '请输入地点（1~120个字符）'],
    v4nErrItem: ['물건 이름을 입력해 주세요', 'Enter the item name', '品物の名前を入力してください', '请输入物品名称'],
    v4nErrDesc: ['상세 설명을 입력해 주세요', 'Enter a description', '詳細説明を入力してください', '请输入详细说明'],
    v4nPosted: ['글을 저장했어요', 'Post saved', '投稿を保存しました', '帖子已保存'],
    v4nEdited: ['글을 수정했어요', 'Post updated', '投稿を更新しました', '帖子已修改'],
    v4nDetailComm: ['커뮤니티 글 상세', 'Community post', 'コミュニティ投稿の詳細', '社区帖子详情'],
    v4nDetailLost: ['분실·습득 글 상세', 'Lost & found post', '落とし物・拾得の詳細', '失物招领帖详情'],
    v4nNotFound: ['⚠️ 글을 찾지 못했어요', '⚠️ Post not found', '⚠️ 投稿が見つかりません', '⚠️ 未找到帖子'],
    v4nEditedTag: ['수정됨', 'Edited', '編集済み', '已编辑'],
    v4nEdit: ['수정', 'Edit', '編集', '修改'],
    v4nDelete: ['삭제', 'Delete', '削除', '删除'],
    v4nDeleteConfirm: ['삭제 확인', 'Confirm delete', '削除を確定', '确认删除'],
    v4nCancel: ['취소', 'Cancel', 'キャンセル', '取消'],
    v4nConfirmDel: ['정말 삭제할까요? 되돌릴 수 없어요.', 'Delete this? This cannot be undone.', '本当に削除しますか？元に戻せません。', '确定删除吗？删除后无法恢复。'],
    v4nHide: ['숨김', 'Hide', '非表示', '隐藏'],
    v4nRestore: ['복원', 'Restore', '復元', '恢复'],
    v4nResolve: ['해결 완료로 표시', 'Mark as resolved', '解決済みにする', '标记为已解决'],
    v4nReopen: ['찾는 중·보관 중으로 되돌리기', 'Reopen', '探し中・保管中に戻す', '恢复为寻找中·保管中'],
    v4nDeleted: ['글을 삭제했어요', 'Post deleted', '投稿を削除しました', '帖子已删除'],
    v4nStatusHidden: ['글을 숨김 처리했어요', 'Post hidden', '投稿を非表示にしました', '帖子已隐藏'],
    v4nStatusRestored: ['글을 복원했어요', 'Post restored', '投稿を復元しました', '帖子已恢复'],
    v4nStatusResolved: ['해결 완료로 표시했어요', 'Marked as resolved', '解決済みにしました', '已标记为已解决'],
    v4nStatusReopened: ['찾는 중·보관 중으로 되돌렸어요', 'Reopened', '探し中・保管中に戻しました', '已恢复为寻找中·保管中'],
    v4nComments: ['댓글', 'Comments', 'コメント', '评论'],
    v4nCommentAdd: ['댓글 달기', 'Post comment', 'コメントを投稿', '发表评论'],
    v4nCommentPh: ['댓글을 입력해 주세요', 'Write a comment', 'コメントを入力してください', '请输入评论'],
    v4nCommentAria: ['댓글 입력', 'Comment input', 'コメント入力', '评论输入'],
    v4nCommentLogin: ['댓글은 로그인한 방문자만 달 수 있어요.', 'Only signed-in visitors can comment.', 'コメントはログインした訪問者のみ投稿できます。', '仅登录的访客可以发表评论。'],
    v4nCommentsNone: ['아직 댓글이 없어요 — 첫 댓글을 남겨 보세요.', 'No comments yet — add the first one.', 'まだコメントがありません — 最初のコメントを書いてみましょう。', '还没有评论 — 来写第一条吧。'],
    v4nCommentNeed: ['댓글을 입력해 주세요', 'Please write a comment', 'コメントを入力してください', '请输入评论'],
    v4nCommentOk: ['댓글을 등록했어요', 'Comment posted', 'コメントを投稿しました', '评论已发表'],
    v4nCommentDel: ['댓글을 삭제했어요', 'Comment deleted', 'コメントを削除しました', '评论已删除'],
    v4nLostDateL: ['날짜', 'Date', '日付', '日期'],
    v4nLostContactL: ['연락 힌트', 'Contact hint', '連絡ヒント', '联系提示'],
    v4nReportBtn: ['🚩 정보 오류 제보', '🚩 Report info error', '🚩 情報の誤りを報告', '🚩 报告信息错误'],
    v4nReportTitle: ['🚩 정보 오류 제보', '🚩 Report info error', '🚩 情報の誤りを報告', '🚩 报告信息错误'],
    v4nReportAsk: ['어떤 정보가 잘못됐나요?', 'What info is wrong?', 'どの情報が間違っていますか？', '哪项信息有误？'],
    v4nCatHours: ['영업시간', 'Hours', '営業時間', '营业时间'],
    v4nCatFee: ['요금', 'Fee', '料金', '费用'],
    v4nCatParking: ['주차', 'Parking', '駐車', '停车'],
    v4nCatTransit: ['대중교통', 'Transit', '公共交通', '公共交通'],
    v4nCatPet: ['반려견', 'Pets', 'ペット', '宠物'],
    v4nCatAddress: ['주소', 'Address', '住所', '地址'],
    v4nCatClosed: ['휴무·폐업', 'Closed', '休業・廃業', '停业·闭店'],
    v4nCatOther: ['기타', 'Other', 'その他', '其他'],
    v4nReportCur: ['현재 표시된 내용', 'Currently shown', '現在の表示内容', '当前显示内容'],
    v4nReportSuggest: ['수정 제안 내용 (필수 · 2~500자)', 'Suggested correction (required · 2–500 chars)', '修正案の内容（必須・2〜500文字）', '修改建议内容（必填·2~500字）'],
    v4nReportSuggestPh: ['예: 평일 09:00~18:00, 월요일 휴무', 'e.g. Weekdays 09:00–18:00, closed Mondays', '例：平日 09:00〜18:00、月曜休み', '例：平日 09:00~18:00，周一休息'],
    v4nReportSource: ['근거 링크 (선택 · 공식 홈페이지 등)', 'Source link (optional · official site)', '根拠リンク（任意・公式サイトなど）', '来源链接（选填·官方网站等）'],
    v4nSubmit: ['제보 제출', 'Submit report', '報告を送信', '提交报告'],
    v4nSubmitting: ['제보 접수 중…', 'Submitting…', '送信中…', '提交中…'],
    v4nReportGate: ['로그인 후 제보할 수 있어요.', 'Sign in to report.', 'ログインすると報告できます。', '登录后即可报告。'],
    v4nReportOk: ['제보를 접수했어요 — 관리자 확인 후 반영됩니다.', 'Report submitted — applied after admin review.', '報告を受け付けました — 管理者の確認後に反映されます。', '报告已提交 — 管理员确认后生效。'],
    v4nReportErrLen: ['제보 내용을 2자 이상 500자 이하로 적어 주세요.', 'Enter between 2 and 500 characters.', '2文字以上500文字以内で入力してください。', '请输入2~500字的内容。'],
    v4nReportErrUrl: ['근거 링크는 http:// 또는 https://로 시작해야 해요.', 'The source link must start with http:// or https://.', '根拠リンクは http:// または https:// で始まる必要があります。', '来源链接须以 http:// 或 https:// 开头。'],
    v4nReportErr: ['제보를 접수하지 못했어요 — 잠시 후 다시 시도해 주세요.', 'Couldn\'t submit the report — please try again shortly.', '報告を送信できませんでした — しばらくしてから再度お試しください。', '报告提交失败 — 请稍后重试。'],
    v4nDupReport: ['이미 같은 항목으로 대기 중인 제보가 있어요 — 검토 결과를 기다려 주세요.', 'You already have a pending report for this item — please wait for review.', '同じ項目で審査待ちの報告がすでにあります — 審査結果をお待ちください。', '您已提交过同一项目的待审核报告 — 请等待审核结果。'],
    v4nApplied: ['✅ 제보 반영', '✅ Report applied', '✅ 報告反映済み', '✅ 已采纳报告'],
    v4nAppliedCont: ['제보 반영 내용', 'Reported correction', '報告された修正内容', '报告修正内容'],
    v4nMyReports: ['📋 내 정보 제보', '📋 My info reports', '📋 私の情報報告', '📋 我的信息报告'],
    v4nMyReportsNone: ['아직 제보한 내역이 없어요.', 'You haven\'t reported any info errors yet.', 'まだ報告した内容はありません。', '还没有报告记录。'],
    v4nPending: ['대기 중', 'Pending', '待機中', '待处理'],
    v4nApproved: ['반영 완료', 'Applied', '反映済み', '已采纳'],
    v4nRejected: ['반려', 'Rejected', '却下', '已驳回'],
    v4nRejectedDone: ['반려했습니다.', 'Rejected.', '却下しました。', '已驳回。'],
    v4nAdminNote: ['관리자 메모', 'Admin note', '管理者メモ', '管理员备注'],
    v4nAdminNotePh: ['관리자 메모 (선택)', 'Admin note (optional)', '管理者メモ（任意）', '管理员备注（选填）'],
    v4nAdminGate: ['관리자 계정으로 로그인해야 제보를 확인·승인할 수 있어요.', 'Sign in with an admin account to view and approve reports.', '管理者アカウントでログインすると報告を確認・承認できます。', '请使用管理员账号登录后查看和批准报告。'],
    v4nAdminNotAdmin: ['현재 로그인한 계정은 관리자가 아니에요.', 'The signed-in account is not an admin.', '現在のアカウントは管理者ではありません。', '当前登录的账号不是管理员。'],
    v4nApprove: ['승인 반영', 'Approve & apply', '承認して反映', '批准并采纳'],
    v4nApproveOk: ['승인했습니다 — 관광지 카드에 바로 반영돼요.', 'Approved — applied to the place card right away.', '承認しました — 観光地カードにすぐ反映されます。', '已批准 — 将立即反映到景点卡片。'],
    v4nApproveHint: ['승인하면 관광지 카드에 바로 반영돼요.', 'Approving applies it to the place card right away.', '承認すると観光地カードにすぐ反映されます。', '批准后会立即反映到景点卡片。'],
    v4nNoReports: ['아직 접수된 제보가 없어요.', 'No reports received yet.', 'まだ受け付けた報告はありません。', '还没有收到的报告。'],
    v4nNoReportsFilter: ['조건에 맞는 제보가 없어요.', 'No reports match this filter.', '条件に合う報告はありません。', '没有符合条件的报告。'],
    v4nReviewed: ['검토일', 'Reviewed', '確認日', '审核日'],
    v4nSource: ['근거', 'Source', '根拠', '来源'],
    v4nCurrent: ['현재', 'Current', '現在', '当前'],
    v4nOperating: ['운영 중', 'Operating', '営業中', '营业中'],
    v4nNone: ['(해당 없음)', '(None)', '（該当なし）', '（无）'],
    v4nReportCatAria: ['제보 항목', 'Report category', '報告項目', '报告项目'],
    v4nAdminReports: ['정보 오류 제보 관리', 'Info error reports', '情報誤り報告の管理', '信息错误报告管理'],
    v4nAdminNoteSub: ['관리자 잠금 + Supabase 관리자(role=admin) 이중 확인', 'Admin lock + Supabase admin role (doubly verified)', '管理者ロック＋Supabase管理者(role=admin)の二重確認', '管理员锁定 + Supabase 管理员(role=admin) 双重验证'],
    v4nDelReport: ['🗑 제보 삭제', '🗑 Delete report', '🗑 報告を削除', '🗑 删除报告'],
    v4nDelOnlyAdmin: ['관리자만 제보를 삭제할 수 있어요.', 'Only admins can delete reports.', '管理者のみ報告を削除できます。', '只有管理员可以删除报告。'],
    v4nDelFailAdmin: ['삭제하지 못했어요 — 관리자 권한을 확인해 주세요.', 'Could not delete it — check your admin permission.', '削除できませんでした — 管理者権限を確認してください。', '删除失败 — 请确认管理员权限。'],
    v4nReportDeleted: ['제보를 삭제했어요.', 'Report deleted.', '報告を削除しました。', '报告已删除。'],
    v4nProcessErr: ['제보를 처리하지 못했어요 — 잠시 후 다시 시도해 주세요.', 'Couldn\'t process the report — please try again shortly.', '報告を処理できませんでした — しばらくしてから再度お試しください。', '处理报告失败 — 请稍后重试。'],
    v4nSaveAcct: ['💾 내 계정에 저장', '💾 Save to my account', '💾 マイアカウントに保存', '💾 保存到我的账户'],
    v4nSavedTitle: ['📂 내 저장 일정', '📂 My saved plans', '📂 保存した日程', '📂 我保存的行程'],
    v4nMyRoute: ['내 동선', 'My route', 'マイコース', '我的路线'],
    v4nSpanDay: ['당일치기', 'Day trip', '日帰り', '当天往返'],
    v4nSpan1n: ['1박 2일', '1 night 2 days', '1泊2日', '2天1晚'],
    v4nSpan2n: ['2박 3일', '2 nights 3 days', '2泊3日', '3天2晚'],
    v4nPlanMeta: ['{0}곳 · {1}', '{0} places · {1}', '{0}か所・{1}', '{0}处 · {1}'],
    v4nLoginToSave: ['로그인 후 내 계정에 저장할 수 있어요', 'Log in to save this plan to your account', 'ログインするとアカウントに保存できます', '登录后即可保存到我的账户'],
    v4nNothingSave: ['저장할 일정이 없어요 — 먼저 일정을 만들어 주세요', 'Nothing to save — build an itinerary first', '保存する日程がありません — 先に日程を作成してください', '没有可保存的行程 — 请先生成行程'],
    v4nSavedOk: ['내 계정에 저장했어요 — 📂 내 저장 일정에서 볼 수 있어요', 'Saved to your account — view it in 📂 My saved plans', 'アカウントに保存しました — 📂 保存した日程で確認できます', '已保存到您的账户 — 可在 📂 我保存的行程中查看'],
    v4nSavedEmpty: ['📂 아직 저장한 일정이 없어요 — 맞춤 일정 결과에서 [💾 내 계정에 저장]을 눌러 보세요.', '📂 No saved plans yet — press [💾 Save to my account] on a plan result.', '📂 保存した日程はまだありません — おすすめ日程の結果で [💾 マイアカウントに保存] を押してください。', '📂 还没有保存的行程 — 请在定制行程结果中点击 [💾 保存到我的账户]。'],
    v4nSavedLogin: ['로그인하고 내 저장 일정을 불러와 보세요', 'Sign in to see your saved plans', 'ログインして保存した日程を読み込みましょう', '登录后查看您保存的行程'],
    v4nSavedCount: ['저장된 일정 {0}개', '{0} saved plans', '保存した日程 {0}件', '已保存行程 {0}个'],
    v4nLoad: ['불러오기', 'Load', '読み込む', '加载'],
    v4nRename: ['이름 수정', 'Rename', '名前を変更', '重命名'],
    v4nRenameOk: ['이름을 바꿨어요', 'Renamed', '名前を変更しました', '已重命名'],
    v4nDeleteOk: ['삭제했어요', 'Deleted', '削除しました', '已删除'],
    v4nTitleNeed: ['제목이 비어 있어요 — 1~120자로 적어 주세요', 'Title is empty — enter 1–120 characters', 'タイトルが空です — 1〜120文字で入力してください', '标题为空 — 请输入1~120字符'],
    v4nPlanLoaded: ['저장한 일정을 불러왔어요', 'Loaded the saved plan', '保存した日程を読み込みました', '已加载保存的行程'],
    v4nPlanDeleted: ['삭제한 일정은 되돌릴 수 없어요.', 'Deleted plans cannot be restored.', '削除した日程は元に戻せません。', '删除的行程无法恢复。'],
    v4nSavedNote: ['이 일정을 내 계정에 저장하면 다른 기기에서도 📂 내 저장 일정에서 불러올 수 있어요.', 'Save this plan to your account and load it on other devices from 📂 My saved plans.', 'この日程をアカウントに保存すると、他の端末でも 📂 保存した日程から読み込めます。', '将此行程保存到账户后，可在其他设备的 📂 我保存的行程中加载。'],
    v4nSavedLoadErr: ['저장한 일정을 불러오지 못했어요 — 잠시 후 다시 시도해 주세요.', 'Couldn\'t load your saved plans — please try again shortly.', '保存した日程を読み込めませんでした — しばらくしてから再試行してください。', '无法加载已保存的行程 — 请稍后再试。'],
    v4nSavedSaveErr: ['지금은 저장할 수 없어요 — 잠시 후 다시 시도해 주세요', 'Can\'t save right now — please try again shortly', '今は保存できません — しばらくしてから再試行してください', '现在无法保存 — 请稍后再试'],
    v4nCooldown: ['너무 자주 등록하고 있어요 — {0}초 후에 다시 시도해 주세요.', 'You\'re posting too fast — try again in {0} seconds.', '投稿が続いています — {0}秒後にもう一度お試しください。', '提交太频繁了 — 请在 {0} 秒后重试。'],
    v4nCooldownGeneric: ['너무 자주 등록하고 있어요 — 잠시 후 다시 시도해 주세요.', 'You\'re posting too fast — please try again shortly.', '投稿が続いています — しばらくしてから再度お試しください。', '提交太频繁了 — 请稍后再试。'],
    v4nSending: ['전송 중이에요 — 잠시만 기다려 주세요.', 'Sending — please wait a moment.', '送信中です — 少しお待ちください。', '正在发送 — 请稍候。'],
    v4nNoPerm: ['권한이 없어요 — 본인 또는 관리자만 할 수 있어요.', 'Permission denied — only the author or an admin can do this.', '権限がありません — 本人または管理者のみ可能です。', '没有权限 — 仅本人或管理员可以操作。'],
    v4nAccount: ['👤 내 계정', '👤 My account', '👤 マイアカウント', '👤 我的账户'],
    v4nRegionEntryT: ['이 시·도 여행 이야기 · 내 계정', 'Travel talk for this region · my account', 'この市・道の旅の話題・マイアカウント', '本地旅行话题 · 我的账户'],
    v4nGoComm: ['💬 이 시·도 커뮤니티', '💬 Community for this region', '💬 この市・道のコミュニティ', '💬 本市·道社区'],
    v4nGoLost: ['🧳 분실물 신고·습득', '🧳 Lost & found', '🧳 落とし物届・拾得', '🧳 失物招领'],
    v4nMyTripAccount: ['계정', 'Account', 'アカウント', '账户'],
    v4nCloseAria: ['닫기', 'Close', '閉じる', '关闭'],
    v4nTabItinShort: ['맞춤 일정', 'Itinerary', 'おまかせ日程', '定制行程'],
    v4nPwShow: ['비밀번호 보이기', 'Show password', 'パスワードを表示', '显示密码'],
    v4nPwHide: ['비밀번호 숨기기', 'Hide password', 'パスワードを隠す', '隐藏密码'],
    /* ── v4o: 운영자 공식 글 배지 · 글 좋아요 ── */
    v4nOfficial: ['공식', 'Official', '公式', '官方'],
    v4nOfficialAria: ['운영자 공식 글', 'Official guide by the operator', '運営者の公式投稿', '运营者官方帖子'],
    v4nLike: ['좋아요', 'Like', 'いいね', '点赞'],
    v4nLikeAria: ['좋아요 {0}개', 'Like · {0}', 'いいね {0}件', '点赞 {0}'],
    v4nLikeLogin: ['좋아요는 로그인 후 누를 수 있어요.', 'Sign in to like a post.', 'いいねはログイン後に押せます。', '登录后才能点赞。'],
    v4nLikeOk: ['좋아요를 눌렀어요.', 'Liked.', 'いいねしました。', '已点赞。'],
    v4nLikeOff: ['좋아요를 취소했어요.', 'Like removed.', 'いいねを取り消しました。', '已取消点赞。'],
    v4nLikeCd: ['너무 빨라요 — 잠시 후 다시 눌러 주세요.', 'Too fast — try again in a moment.', '速すぎます — 少し待ってから押してください。', '太快了 — 请稍后再点。'],
    /* ── v4p: 첫 화면 가독성·하단 5탭·특화 2축·B2G/B2B ── */
    v4pChipsAria: ['예시 검색어', 'Example searches', '検索例', '示例搜索'],
    v4pChipSeoul: ['서울 궁궐', 'Seoul palaces', 'ソウル 宮殿', '首尔 宫阙'],
    v4pChipBusan: ['부산 해변', 'Busan beaches', '釜山 ビーチ', '釜山 海滩'],
    v4pChipJeju: ['제주 오름', 'Jeju oreum', '済州 オルム', '济州 火山丘'],
    v4pChipGangneung: ['강릉 카페', 'Gangneung cafés', '江陵 カフェ', '江陵 咖啡'],
    v4pMakeT: ['나만의 여행 만들기', 'Create your own trip', '自分だけの旅づくり', '打造专属旅行'],
    v4pMakePlan: ['여행 일정 만들기', 'Plan a trip itinerary', '旅行日程を作る', '制定旅行行程'],
    v4pMakePlanSub: ['AI로 맞춤 여행 일정', 'Tailored itinerary with AI', 'AIで自分に合った日程', '用AI定制专属行程'],
    v4pMakeMap: ['지도 코스 만들기', 'Build a map course', '地図コースを作る', '制作地图路线'],
    v4pMakeMapSub: ['지도에서 동선 구성', 'Arrange your route on the map', '地図でルートを組み立てる', '在地图上规划路线'],
    v4pMakePlanAria: ['여행 일정 만들기 — AI로 맞춤 여행 일정', 'Plan a trip itinerary — tailored itinerary with AI', '旅行日程を作る — AIで自分に合った日程', '制定旅行行程 — 用AI定制专属行程'],
    v4pMakeMapAria: ['지도 코스 만들기 — 지도에서 여행 동선 구성', 'Build a map course — arrange your route on the map', '地図コースを作る — 地図で旅行ルートを組み立てる', '制作地图路线 — 在地图上规划旅行路线'],
    v4pNicheT: ['✨ 전국도착만의 특화 여행', '✨ Signature trips on Jeonguk Dochak', '✨ 全国到着だけの特化旅行', '✨ 全国到达独有的特色旅行'],
    v4pPetT: ['반려견 동반 여행', 'Pet-friendly travel', 'ペット同伴の旅', '携宠同行旅行'],
    v4pPetSub: ['숙소·식당·카페·명소 동반 기준 한눈에', 'Stays, food, cafés & sights — pet rules at a glance', '宿泊・飲食・カフェ・名所の同伴基準をひと目で', '住宿·美食·咖啡·景点携宠要求一目了然'],
    v4pPetBusy: ['반려견 동반 정보 불러오는 중…', 'Loading pet-friendly places…', 'ペット同伴情報を読み込み中…', '正在加载宠物同行信息…'],
    v4pPetNone: ['반려견 동반 정보 보기', 'See pet-friendly places', 'ペット同伴情報を見る', '查看宠物同行信息'],
    v4pPetCount: ['반려견 동반 가능 {0}곳 · {1}개 시·도', 'Pet-friendly places: {0} · {1} regions', 'ペット同伴可 {0}か所 · {1}市・道', '可携宠物 {0}处 · {1}个市·道'],
    v4pPetCardAria: ['반려견 동반 여행 — 반려견 동반 가능 장소 보기', 'Pet-friendly travel — view pet-friendly places', 'ペット同伴の旅 — ペット同伴可の場所を見る', '携宠同行旅行 — 查看可携宠物的地点'],
    v4pLangT: ['외국인 4개 국어 안내', 'Visitor guide in 4 languages', '外国人のための4言語案内', '外籍游客4种语言指南'],
    v4pLangSub: ['한·EN·日·中 · 대중교통·입구 좌표', 'KO·EN·JA·ZH · transit & entrance coordinates', '韓・EN・日・中 · 公共交通・入口座標', '韩·EN·日·中 · 公共交通·入口坐标'],
    v4pLangCardAria: ['외국인 4개 국어 안내 — 언어 선택 또는 외국인 교통 안내 보기', 'Visitor guide in 4 languages — choose a language or open the transit guide', '外国人のための4言語案内 — 言語を選ぶか交通ガイドを見る', '外籍游客4种语言指南 — 选择语言或查看交通指南'],
    v4pPopT: ['지금 인기 있는 여행지', 'Popular destinations now', '今人気の旅行先', '当下热门的旅行地'],
    v4pPopMore: ['전체보기 →', 'View all →', 'すべて見る →', '查看全部 →'],
    v4pPopMoreAria: ['전체보기 — 17개 시·도 여행지', 'View all — 17 regions', 'すべて見る — 17市・道の旅行先', '查看全部 — 17个市·道旅行地'],
    v4pCitySeoul: ['서울', 'Seoul', 'ソウル', '首尔'],
    v4pCityBusan: ['부산', 'Busan', '釜山', '釜山'],
    v4pCityJeju: ['제주', 'Jeju', '済州', '济州'],
    v4pCityGangneung: ['강릉', 'Gangneung', '江陵', '江陵'],
    v4pPopSeoulSub: ['경복궁 · 궁궐 산책', 'Gyeongbokgung · palace walk', '景福宮・宮殿さんぽ', '景福宫·宫阙漫步'],
    v4pPopBusanSub: ['광안리 · 바다 산책', 'Gwangalli · beach walk', '広安里・海さんぽ', '广安里·海边漫步'],
    v4pPopJejuSub: ['성산일출봉 · 오름', 'Seongsan Ilchulbong · oreum', '城山日出峰・オルム', '城山日出峰·火山丘'],
    v4pPopGangneungSub: ['경포대 · 강릉 바다', 'Gyeongpodae · Gangneung sea', '鏡浦台・江陵の海', '镜浦台·江陵大海'],
    v4pPopSeoulAria: ['서울 — 인기 여행지 보기', 'Seoul — view popular destination', 'ソウル — 人気の旅行先を見る', '首尔 — 查看热门旅行地'],
    v4pPopBusanAria: ['부산 — 인기 여행지 보기', 'Busan — view popular destination', '釜山 — 人気の旅行先を見る', '釜山 — 查看热门旅行地'],
    v4pPopJejuAria: ['제주 — 인기 여행지 보기', 'Jeju — view popular destination', '済州 — 人気の旅行先を見る', '济州 — 查看热门旅行地'],
    v4pPopGangneungAria: ['강릉 — 인기 여행지 보기', 'Gangneung — view popular destination', '江陵 — 人気の旅行先を見る', '江陵 — 查看热门旅行地'],
    v4pCrPhoto: ['사진', 'Photo', '写真', '照片'],
    v4pQuickAria: ['내 정보 빠른 메뉴', 'My shortcuts', 'マイ情報ショートカット', '我的信息快捷菜单'],
    v4pQSaved: ['저장한 일정', 'Saved plans', '保存した日程', '已保存行程'],
    v4pQRecent: ['최근 본 여행지', 'Recently viewed', '最近見た旅行先', '最近浏览的旅行地'],
    v4pQComm: ['커뮤니티', 'Community', 'コミュニティ', '社区'],
    v4pQReport: ['정보 오류 제보', 'Report info errors', '情報の誤りを報告', '信息纠错举报'],
    v4pQPet: ['반려견 여행', 'Pet travel', 'ペット旅行', '携宠旅行'],
    v4pQLang: ['언어 설정', 'Language settings', '言語設定', '语言设置'],
    v4pQSize: ['글씨 크기', 'Text size', '文字サイズ', '字体大小'],
    v4pQBiz: ['지자체·업체 협력 안내', 'Local gov & business partnerships', '自治体・事業者連携案内', '地方政府·商家合作指南'],
    v4pRecentEmpty: ['최근 본 여행지가 없어요 — 명소 카드를 눌러 보세요.', 'No recently viewed places yet — tap a spot card.', '最近見た旅行先はありません — 名所カードをタップしてみてください。', '还没有最近浏览的旅行地 — 点一下景点卡片试试吧。'],
    v4pRecentClear: ['최근 본 여행지 지우기', 'Clear recently viewed', '最近見た旅行先を消去', '清除最近浏览记录'],
    v4pRecentCleared: ['최근 본 여행지를 모두 지웠어요', 'Cleared recently viewed places', '最近見た旅行先をすべて消しました', '已清除最近浏览记录'],
    v4pRecentView: ['보기 →', 'View →', '見る →', '查看 →'],
    v4pSizeT: ['글씨 크기', 'Text size', '文字サイズ', '字体大小'],
    v4pTabPlaces: ['여행지', 'Destinations', '旅行先', '旅行地'],
    v4pTabMyPlan: ['내 일정', 'My trips', 'マイ日程', '我的行程'],
    v4pTabAll: ['전체', 'All', 'すべて', '全部'],
    v4pTabHomeAria: ['홈 — 맨 위로 이동', 'Home — back to top', 'ホーム — ページ上部へ', '首页 — 返回顶部'],
    v4pTabPlacesAria: ['여행지 — 17개 시·도 여행지 보기', 'Destinations — browse 17 regions', '旅行先 — 17市・道の旅行先を見る', '旅行地 — 查看17个市·道旅行地'],
    v4pTabMyPlanAria: ['내 일정 — 저장한 일정과 맞춤 일정', 'My trips — saved plans and itinerary', 'マイ日程 — 保存した日程とおまかせ日程', '我的行程 — 已保存行程与定制行程'],
    v4pTabMapAria: ['지도 — 지도 코스·탐색', 'Map — map courses & explore', '地図 — 地図コース・探索', '地图 — 地图路线·探索'],
    v4pTabAllAria: ['전체 — 전체 메뉴 열기', 'All — open full menu', 'すべて — 全体メニューを開く', '全部 — 打开全部菜单'],
    v4pBizKicker: ['🤝 지자체 · 지역 업체 협력', '🤝 Local government & business partnerships', '🤝 自治体・地域事業者との連携', '🤝 地方政府·地区商家合作'],
    v4pBizT: ['🤝 지자체 · 지역 업체 협력 안내', '🤝 Partnerships for local governments & businesses', '🤝 自治体・地域事業者との連携案内', '🤝 地方政府·地区商家合作指南'],
    v4pBizSub: ['전국도착과 함께 지역 관광을 넓히는 두 가지 방법 — 지자체·관광재단 실증 협력과 지역 숙소·카페 입점 패키지입니다.', 'Two ways to grow local tourism with Jeonguk Dochak — a pilot partnership for local governments and tourism foundations, and a listing package for local stays and cafés.', '全国到着とともに地域観光を広げる2つの方法 — 自治体・観光財団の実証連携と、地域の宿泊・カフェ向け掲載パッケージです。', '与全国到达一起扩大地区旅游的两种方式 — 地方政府·观光财团实证合作，以及地区住宿·咖啡入驻套餐。'],
    v4pB2gBadge: ['B2G · 지자체·관광재단', 'B2G · Local gov & tourism', 'B2G · 自治体・観光財団', 'B2G · 地方政府·观光财团'],
    v4pB2gT: ['🏛️ 지자체 · 관광재단 실증 협력', '🏛️ Pilot partnership with local governments', '🏛️ 自治体・観光財団との実証連携', '🏛️ 与地方政府·观光财团实证合作'],
    v4pB2g1: ['17개 시·도·8,109곳 데이터 구조 맞춤 구축', 'Custom data structure for 17 regions · 8,109 places', '17市・道・8,109か所のデータ構造をカスタム構築', '17个市·道·8,109处数据结构定制构建'],
    v4pB2g2: ['4개 국어(한·EN·日·中) 관광객 로컬 안내', 'Local visitor guide in 4 languages (KO·EN·JA·ZH)', '4言語（韓・EN・日・中）の観光客向けローカル案内', '4种语言（韩·EN·日·中）游客本地指南'],
    v4pB2g3: ['GA4 익명 방문 통계 및 제보·커뮤니티 운영 지원', 'Anonymous GA4 visitor stats and report/community operation support', 'GA4匿名訪問統計と通報・コミュニティ運営を支援', 'GA4匿名访问统计及举报·社区运营支持'],
    v4pB2gStep: ['① 도입 문의 → ② 지역 데이터·기능 맞춤 → ③ 시범 운영', '① Inquiry → ② Custom data & features → ③ Pilot operation', '①導入相談 → ②地域データ・機能カスタム → ③試験運用', '①咨询引入 → ②地区数据·功能定制 → ③试运行'],
    v4pB2gBtn: ['도입 문의하기', 'Ask about a pilot', '導入を問い合わせる', '咨询引入'],
    v4pB2bBadge: ['B2B · 지역 업체', 'B2B · Local businesses', 'B2B · 地域事業者', 'B2B · 地区商家'],
    v4pB2bT: ['🏪 지역 숙소 · 카페 입점 패키지', '🏪 Listing package for local stays & cafés', '🏪 地域の宿泊・カフェ掲載パッケージ', '🏪 地区住宿·咖啡入驻套餐'],
    v4pB2bTier1n: ['기본 노출 (무료)', 'Basic listing (free)', '基本掲載（無料）', '基础展示（免费）'],
    v4pB2bTier1d: ['시·도 기본 목록·위치 안내', 'Standard region list and location info', '市・道の基本リスト・位置案内', '市·道基础列表·位置指引'],
    v4pB2bTier2n: ['파트너 추천 (시범 협력 · 상담)', 'Partner recommendation (pilot · on request)', 'パートナー推薦（実証連携・相談）', '合作伙伴推荐（试点合作·咨询）'],
    v4pB2bTier2d: ['특화 섹션 우선 노출·4개 국어 매장 소개·공식 사진 교체 지원', 'Priority in special sections, store intro in 4 languages, help with official photos', '特化セクション優先表示・4言語の店舗紹介・公式写真差し替え支援', '特色板块优先展示·4种语言店铺介绍·协助更换官方照片'],
    v4pB2bBtn: ['입점 신청하기', 'Apply to list', '掲載を申し込む', '申请入驻'],
    v4pBizNote: ['현재 시범 운영 단계로, 유료 결제·사업자 계약 조건은 문의 후 개별 안내합니다.', 'Currently in a pilot phase — paid plans and business contract terms are explained individually after inquiry.', '現在は試験運用段階で、有料決済・事業者契約条件はお問い合わせ後に個別に案内します。', '目前处于试运行阶段，付费结算·商家合作条件将在咨询后单独说明。'],
    /* ── v4q: 반려견 동반 조건·출처 ── */
    v4qPetFriendly: ['반려견 동반', 'Pet-friendly', 'ペット同伴可', '可携宠物'],
    v4qPetAll: ['전 구역', 'Entire area', '全域', '全区'],
    v4qPetPart: ['일부 구역', 'Partial area', '一部区域', '部分区域'],
    v4qPetCheck: ['방문 전 확인', 'Confirm before visiting', '訪問前に要確認', '访问前请确认'],
    dPet: ['반려견 조건', 'Pet rules', 'ペット同伴条件', '携宠条件'],
    v4qPR_size_all: ['전 견종', 'All breeds', '全犬種', '全犬种'],
    v4qPR_size_small: ['소형견만', 'Small dogs only', '小型犬のみ', '仅限小型犬'],
    v4qPR_size_sm: ['소형·중형견', 'Small & medium dogs', '小型・中型犬', '中小型犬'],
    v4qPR_size_large: ['대형견 가능', 'Large dogs OK', '大型犬可', '大型犬可'],
    v4qPR_breed_ban: ['맹견·대형견 제외', 'No large or aggressive breeds', '猛犬・大型犬不可', '烈性犬·大型犬除外'],
    v4qPR_leash: ['목줄', 'Leash', 'リード', '牵引绳'],
    v4qPR_muzzle: ['맹견 입마개', 'Muzzle for large breeds', '猛犬の口輪', '烈性犬口罩'],
    v4qPR_bag: ['배변봉투', 'Waste bags', '排泄物袋', '拾便袋'],
    v4qPR_carrier: ['이동장·케이지', 'Carrier or crate', 'キャリー・ケージ', '航空箱·笼子'],
    v4qPR_stroller: ['유모차', 'Pet stroller', 'ペットカート', '宠物推车'],
    v4qPR_belt: ['매너벨트', 'Belly band', 'マナーベルト', '礼貌带'],
    v4qPR_vaccine: ['예방접종 확인', 'Vaccination required', 'ワクチン確認', '需接种疫苗'],
    v4qPR_neuter: ['중성화 확인', 'Neutering required', '避妊・去勢確認', '需绝育'],
    v4qPR_temper: ['입질·공격성 있는 경우 제한', 'Aggressive dogs restricted', '噛みつき・攻撃性がある場合制限', '有咬人·攻击性时受限'],
    v4qPR_maxpets: ['두수 제한', 'Max pets per room', '頭数制限', '限带只数'],
    v4qPR_cat_no: ['고양이 불가', 'No cats', '猫不可', '不可带猫'],
    v4qPR_indoor: ['실내 가능', 'Indoor OK', '屋内OK', '室内可'],
    v4qPR_outdoor: ['야외', 'Outdoor', '屋外', '室外'],
    v4qPR_inout: ['실내·실외', 'Indoor & outdoor', '屋内・屋外', '室内·室外'],
    v4qPR_indoor_no: ['실내 불가', 'Indoor not allowed', '屋内不可', '室内不可'],
    v4qPR_outdoor_only: ['야외만', 'Outdoor only', '屋外のみ', '仅限室外'],
    v4qPR_nofee: ['추가요금 없음', 'No extra fee', '追加料金なし', '无额外费用'],
    v4qPR_fee: ['추가요금 있음', 'Extra fee applies', '追加料金あり', '有额外费用'],
    v4qPR_beach_no_swim: ['해수욕장 입수 불가', 'No swimming at beach', '海水浴場で入水不可', '海滩不可下水'],
    v4qPR_cert: ['등록·인식표', 'ID tag required', '登録・名札', '需登记牌'],
    v4qPR_old: ['오래된 자료 · 방문 전 확인', 'Older data · confirm before visiting', '古い資料・訪問前に要確認', '较早资料·访问前请确认'],
    /* v4s: 3박 4일 · 한달살이·워케이션 허브 · GA4 */
    day_3: ['🗓 3박 4일', '🗓 3 nights 4 days', '🗓 3泊4日', '🗓 3晚4天'],
    v4nSpan3n: ['3박 4일', '3 nights 4 days', '3泊4日', '4天3夜'],
    v4sEntryT: ['한달살이 · 워케이션', 'Month-long stay · Workation', '1か月滞在・ワーケーション', '长住·工作度假'],
    v4sEntryS: ['숙소 1,154곳 · 작업 카페 971곳 · 생활 인프라 382곳 · 장기숙박·렌터카 연결', '1,154 stays · 971 work cafés · 382 everyday amenities · long-stay & rental-car links', '宿泊1,154か所・作業カフェ971か所・生活インフラ382か所・長期宿泊・レンタカー接続', '住宿1,154处·工作咖啡971处·生活设施382处·长住与租车链接'],
    v4sEntryAria: ['한달살이 · 워케이션 — 장기 체류 숙소·렌터카·생활 인프라 보기', 'Month-long stay · Workation — view long-stay lodging, rental cars and everyday amenities', '1か月滞在・ワーケーション — 長期滞在の宿泊・レンタカー・生活インフラを見る', '长住·工作度假 — 查看长住住宿、租车与生活设施'],
    v4sQMonth: ['한달살이 · 워케이션', 'Month-long stay', '1か月滞在・ワーケーション', '长住·工作度假'],
    v4sKicker: ['한달살이 · 워케이션', 'Month-long stay · Workation', '1か月滞在・ワーケーション', '长住 · 工作度假'],
    v4sMsTitle: ['🏡 한달살이 · 워케이션 — 장기 체류 숙소 · 작업 카페 · 생활 인프라', '🏡 Month-long stay · Workation — long-stay lodging, work-friendly cafés, everyday amenities', '🏡 1か月滞在・ワーケーション — 長期滞在の宿泊・作業カフェ・生活インフラ', '🏡 长住·工作度假 — 长住住宿·工作咖啡·生活设施'],
    v4sMsIntro: ['17개 시·도에서 2주~한 달 머물며 일할 곳을 찾는 분들을 위한 안내입니다. 전국도착에 등록된 숙소·카페·마트·주차·주유를 실집계로 보여 드리고, 예약은 외부 플랫폼으로 연결합니다. 요금·재고·운영은 외부 플랫폼에서 확인하세요.', 'For anyone staying two weeks to a month and working in all 17 regions of Korea. We show real counts of registered stays, cafés, marts, parking and fuel stops from Jeonguk Dochak data, and link reservations to outside platforms. Check prices, availability and opening hours on those platforms.', '韓国の17市・道で2週間〜1か月滞在しながら働く場所を探す方のための案内です。全国ドチャクに登録された宿泊・カフェ・スーパー・駐車場・ガソリンスタンドを実集計で表示し、予約は外部プラットフォームへ連結します。料金・在庫・営業状況は外部プラットフォームでご確認ください。', '为在韩国17个市·道停留两周至一个月并寻找工作地点的人准备的指南。展示全国到达登记的住宿、咖啡、超市、停车场与加油站的真实统计，预约链接到外部平台。价格、库存与营业情况请在外平台确认。'],
    v4sTotal: ['17개 시·도 · 숙소 1,154곳 · 작업 카페 971곳 · 생활 인프라 382곳', '17 regions · 1,154 stays · 971 work cafés · 382 everyday amenities', '17市・道・宿泊1,154か所・作業カフェ971か所・生活インフラ382か所', '17个市·道 · 住宿1,154处 · 工作咖啡971处 · 生活设施382处'],
    v4sChipsAria: ['한달살이 시·도 고르기 — 17개 시·도', 'Choose a region for your long stay — 17 regions', '1か月滞在の市・道を選ぶ — 17市・道', '选择长住的市·道 — 17个市·道'],
    v4sPetToggle: ['🐾 반려견 동반 가능', '🐾 Pet-friendly allowed', '🐾 ペット同伴可', '🐾 可携宠物'],
    v4sPickSido: ['시·도를 누르면 그 시·도의 숙소·작업 카페·생활 인프라를 실집계로 보여 드립니다.', 'Tap a region to see its stays, work-friendly cafés and everyday amenities from real data.', '市・道を押すと、その市・道の宿泊・作業カフェ・生活インフラを実集計で表示します。', '点击市·道即可查看该地区住宿、工作咖啡与生活设施的真实统计。'],
    v4sLoading: ['불러오는 중…', 'Loading…', '読み込み中…', '加载中…'],
    v4sLoadErr: ['시·도 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.', 'Could not load the region data. Please try again.', '市・道のデータを読み込めませんでした。しばらくしてから再試行してください。', '未能加载该地区数据，请稍后重试。'],
    v4sRetry: ['↻ 다시 시도', '↻ Retry', '↻ 再試行', '↻ 重试'],
    v4sMsTip: ['ℹ️ 와이파이·콘센트·좌석 같은 업무 환경은 매장마다 달라 방문 전에 확인하세요. 숙소 요금은 유형 기준 추정치이며 실제 요금·공실은 예약처에서 확인합니다.', 'ℹ️ Work amenities such as Wi-Fi, power outlets and seating vary by venue — check before you visit. Stay prices are estimates by lodging type; confirm actual rates and availability with the booking provider.', 'ℹ️ Wi-Fi・コンセント・席などの作業環境は店舗ごとに異なりますので、訪問前にご確認ください。宿泊料金は宿泊タイプ別の目安で、実際の料金・空室は予約先でご確認ください。', 'ℹ️ Wi-Fi、插座、座位等办公环境因店而异，到访前请确认。住宿价格为按类型估算的参考价，实际价格与空房请向预订处确认。'],
    v4sStayH: ['🏨 숙소 · 장기숙박 예약 연결', '🏨 Stays · long-stay booking links', '🏨 宿泊・長期滞在の予約リンク', '🏨 住宿·长住预订链接'],
    v4sStaySub: ['선택한 시·도를 기준으로 연결합니다. 플랫폼에 따라 검색어·지역 페이지 주소에 시·도 이름이 들어가고, 그 외에는 전국 페이지로 연결합니다.', 'Linked by the selected region. Where the platform supports it, the region name goes into the search query or region page address; otherwise the link opens the nationwide page.', '選択した市・道を基準に接続します。プラットフォームによって検索語や地域ページのアドレスに市・道名が入り、それ以外は全国ページに接続します。', '按所选市·道链接。视平台而定，市·道名称会进入搜索词或地区页面地址；否则链接到全国页面。'],
    v4sCarH: ['🚗 렌터카 예약 · 가격 비교', '🚗 Rental cars · booking and comparison', '🚗 レンタカー予約・価格比較', '🚗 租车预约·价格比较'],
    v4sCarSub: ['단기 여행부터 한 달 장기 렌트까지 — 선택한 시·도 기준으로 연결합니다.', 'From short trips to month-long rentals — linked by the selected region.', '短期旅行から1か月の長期レンタルまで — 選択した市・道を基準に接続します。', '从短期旅行到一个月长租 — 按所选市·道链接。'],
    v4sLinksNote: ['외부 플랫폼으로 이동해 요금·재고를 확인합니다. 전국도착은 예약·결제에 관여하지 않습니다.', 'You will move to an outside platform to check prices and availability. Jeonguk Dochak does not take part in booking or payment.', '外部プラットフォームに移動して料金・在庫を確認します。全国ドチャクは予約・決済に関与しません。', '将跳转到外部平台查看价格与库存。全国到达不参与预约与支付。'],
    v4sOffH: ['🏛️ 한국관광공사 · 지자체 워케이션 공식 안내', '🏛️ Official KTO · local government workation information', '🏛️ 韓国観光公社・自治体のワーケーション公式案内', '🏛️ 韩国观光公社·地方政府工作度假官方指南'],
    v4sOffSub: ['한국관광공사와 지자체가 운영하는 공식 페이지입니다. 지원 사업·공고는 해마다 달라집니다.', 'Official pages run by the Korea Tourism Organization and local governments. Support programs and notices change every year.', '韓国観光公社と自治体が運営する公式ページです。支援事業・公告は年ごとに変わります。', '由韩国观光公社与地方政府运营的官方页面。扶持项目与公告每年不同。'],
    v4sOffNote: ['공고 시기·지원 조건은 지자체 공식 페이지에서 확인하세요.', 'Check notice dates and eligibility conditions on the official local government pages.', '公告時期・支援条件は自治体の公式ページでご確認ください。', '公告时间·支持条件请在地方自治团体官方页面确认。'],
    v4sLinkMrmention: ['미스터멘션', 'Mr. Mention', 'ミスターメンション', 'Mr. Mention'],
    v4sLinkMrmentionD: ['한달살이 전문 · 20일 이상 장기 숙박', 'Long-stay specialist · 20+ day stays', '1か月滞在専門・20日以上の長期宿泊', '长住专门·20天以上长期住宿'],
    v4sLinkLiveanywhere: ['리브애니웨어', 'LiveAnywhere', 'リブエニウェア', 'LiveAnywhere'],
    v4sLinkLiveanywhereD: ['1주~한 달 단기임대 · 한달살기', '1 week to 1 month short-term rentals · month-long stays', '1週間〜1か月の短期賃貸・1か月滞在', '一周至一个月短租·长住'],
    v4sLinkNaverStay: ['네이버 숙소 검색', 'Naver stay search', 'Naver 宿泊検索', 'Naver 住宿搜索'],
    v4sLinkNaverStayD: ['선택한 시·도 한달살이 숙소 검색', 'Search long-stay lodging in the selected region', '選択した市・道の1か月滞在宿泊を検索', '搜索所选市·道的长住住宿'],
    v4sLinkAirbnb: ['에어비앤비', 'Airbnb', 'Airbnb', 'Airbnb'],
    v4sLinkAirbnbD: ['선택한 시·도 장기 숙박 검색', 'Search long stays in the selected region', '選択した市・道の長期宿泊を検索', '搜索所选市·道的长住'],
    v4sLinkSocar: ['쏘카', 'SOCAR', 'SOCAR', 'SOCAR'],
    v4sLinkSocarD: ['단기·장기 카셰어링', 'Short- and long-term car sharing', '短期・長期カーシェアリング', '短期·长期共享汽车'],
    v4sLinkCarmore: ['카모아', 'Carmore', 'カモア', 'Carmore'],
    v4sLinkCarmoreD: ['렌터카 가격 비교 · 월렌트', 'Rental car price comparison · monthly rent', 'レンタカー価格比較・月レンタル', '租车价格比较·月租'],
    v4sLinkLotte: ['롯데렌터카', 'Lotte Rent-a-Car', 'ロッテレンタカー', '乐天租车'],
    v4sLinkLotteD: ['전국 렌터카 예약', 'Nationwide rental car booking', '全国レンタカー予約', '全国租车预约'],
    v4sLinkSkrent: ['SK렌터카', 'SK Rent-a-Car', 'SKレンタカー', 'SK租车'],
    v4sLinkSkrentD: ['단기 렌터카 예약', 'Short-term rental car booking', '短期レンタカー予約', '短期租车预约'],
    v4sLinkNaverRent: ['네이버 렌트카 검색', 'Naver rental car search', 'Naver レンタカー検索', 'Naver 租车搜索'],
    v4sLinkNaverRentD: ['선택한 시·도 렌터카 검색', 'Search rental cars in the selected region', '選択した市・道のレンタカーを検索', '搜索所选市·道的租车'],
    v4sLinkVisitkorea: ['대한민국 구석구석', 'Visit Korea', '大韓民国ぐるり旅', '韩国旅游指南'],
    v4sLinkVisitkoreaD: ['한국관광공사 공식 관광 포털', 'Official Korea Tourism Organization travel portal', '韓国観光公社の公式観光ポータル', '韩国观光公社官方旅游门户'],
    v4sLinkKnto: ['한국관광공사', 'Korea Tourism Organization', '韓国観光公社', '韩国观光公社'],
    v4sLinkKntoD: ['워케이션 사업 안내', 'Workation program information', 'ワーケーション事業案内', '工作度假事业介绍'],
    v4sLinkWkGuide: ['2026 전국 워케이션 안내', '2026 nationwide workation guide', '2026年全国ワーケーション案内', '2026全国工作度假指南'],
    v4sLinkWkGuideD: ['대한민국 구석구석 — 전국 워케이션 신청 안내', 'Visit Korea — how to apply for nationwide workation programs', '大韓民国ぐるり旅 — 全国ワーケーション申込案内', '韩国旅游指南 — 全国工作度假申请指南'],
    v4sLinkGwWk: ['강원 워케이션', 'Gangwon Workation', '江原ワーケーション', '江原工作度假'],
    v4sLinkGwWkD: ['강원특별자치도·강원관광재단 공식 프로그램', 'Official program of Gangwon State and the Gangwon Tourism Organization', '江原特別自治道・江原観光財団の公式プログラム', '江原特别自治道·江原观光财团官方项目'],
    v4sLinkBusanWk: ['부산 워케이션', 'Busan Workation', '釜山ワーケーション', '釜山工作度假'],
    v4sLinkBusanWkD: ['부산광역시 워케이션 신청·안내', 'Busan workation application and information', '釜山広域市ワーケーションの申込・案内', '釜山广域市工作度假申请·指南'],
    v4sLinkHyuil: ['더휴일 · 워케이션', 'The Hyuil · Workation', 'ザ・ヒュイル・ワーケーション', 'The Hyuil · 工作度假'],
    v4sLinkHyuilD: ['한국관광공사 워케이션 프로그램 검색·신청', 'Search and apply for Korea Tourism Organization workation programs', '韓国観光公社ワーケーションプログラムの検索・申込', '韩国观光公社工作度假项目搜索·申请'],
    v4sTStay: ['🏨 숙소', '🏨 Stays', '🏨 宿泊', '🏨 住宿'],
    v4sTCafe: ['💻 작업하기 좋은 카페', '💻 Work-friendly cafés', '💻 作業しやすいカフェ', '💻 适合工作的咖啡厅'],
    v4sTInfra: ['🛒 생활 인프라', '🛒 Everyday amenities', '🛒 生活インフラ', '🛒 生活设施'],
    v4sTMart: ['🛒 마트·시장', '🛒 Marts · markets', '🛒 スーパー・市場', '🛒 超市·市场'],
    v4sTPark: ['🅿️ 주차', '🅿️ Parking', '🅿️ 駐車場', '🅿️ 停车场'],
    v4sTFuel: ['⛽ 주유·휴게소', '⛽ Fuel · rest stops', '⛽ ガソリンスタンド・休憩所', '⛽ 加油站·服务区'],
    v4sPn: ['({0}곳)', '({0})', '({0}か所)', '({0}处)'],
    v4sCity: ['🏡 {0} 한달살이', '🏡 {0} long stay', '🏡 {0}の1か月滞在', '🏡 {0}长住'],
    v4sSum: ['숙소 {0}곳 · 작업 카페 {1}곳 · 생활 인프라 {2}곳', '{0} stays · {1} work cafés · {2} everyday amenities', '宿泊{0}か所・作業カフェ{1}か所・生活インフラ{2}か所', '住宿{0}处·工作咖啡{1}处·生活设施{2}处'],
    v4sPetOn: ['🐾 반려견 동반 가능만 표시 중 — 숙소 {0}곳 · 카페 {1}곳', '🐾 Pet-friendly only — {0} stays · {1} cafés', '🐾 ペット同伴可のみ表示中 — 宿泊{0}か所・カフェ{1}か所', '🐾 仅显示可携宠物 — 住宿{0}处·咖啡{1}处'],
    v4sLegend: ['🐾 = 반려견 동반 가능', '🐾 = pet-friendly', '🐾 = ペット同伴可', '🐾 = 可携宠物'],
    v4sNone: ['등록 없음', 'None listed', '登録なし', '暂无登记'],
    v4sNoStay: ['이 시·도에 등록된 숙소가 아직 없어요. 아래 외부 예약처에서 확인해 보세요.', 'No stays registered in this region yet. Check the booking sites below.', 'この市・道に登録された宿泊はまだありません。下の予約サイトでご確認ください。', '该市·道尚无登记的住宿。请在下方预订网站查看。'],
    v4sNoCafe: ['이 시·도에 등록된 카페가 아직 없어요.', 'No cafés registered in this region yet.', 'この市・道に登録されたカフェはまだありません。', '该市·道尚无登记的咖啡厅。'],
    v4sPetNoStay: ['이 시·도에는 반려견 동반 가능 숙소 등록이 없어요. 외부 예약처에서 동반 여부를 확인해 보세요.', 'No pet-friendly stays registered in this region yet. Check pet policy on the booking sites below.', 'この市・道にはペット同伴可の宿泊の登録がありません。下の予約サイトで同伴の可否をご確認ください。', '该市·道暂无登记的宠物友好住宿。请在下方预订网站确认是否允许携带宠物。'],
    v4sPetNoCafe: ['이 시·도에는 반려견 동반 가능 카페 등록이 없어요.', 'No pet-friendly cafés registered in this region yet.', 'この市・道にはペット同伴可のカフェの登録がありません。', '该市·道暂无登记的宠物友好咖啡厅。'],
    v4qPR_check: ['방문 전 확인', 'Confirm before visiting', '訪問前に要確認', '访问前请确认'],
    v4tKindAria: ['반려견 동반 장소 종류 — 전체·명소·식당·카페·숙소', 'Pet-friendly place type — all, sights, restaurants, cafés, stays', 'ペット同伴スポットの種類 — すべて・名所・飲食店・カフェ・宿泊', '可携宠物地点类型 — 全部、景点、餐厅、咖啡厅、住宿'],
    v4tCondAria: ['반려견 입장 조건 — 전체·실내 가능·야외·테라스·케이지·유모차·소형견·사전 확인', 'Pet entry conditions — all, indoor OK, outdoor or terrace, crate or stroller, small dogs, check first', 'ペット入場条件 — すべて・屋内OK・屋外・テラス・ケージ・カート・小型犬・事前確認', '宠物入场条件 — 全部、室内可、室外·露台、航空箱·推车、小型犬、事先确认'],
    v4tKAll: ['전체', 'All', 'すべて', '全部'],
    v4tKSpot: ['명소', 'Sights', '名所', '景点'],
    v4tKEat: ['🍽️ 식당', '🍽️ Restaurants', '🍽️ 飲食店', '🍽️ 餐厅'],
    v4tKCafe: ['☕ 카페', '☕ Cafés', '☕ カフェ', '☕ 咖啡厅'],
    v4tKStay: ['숙소', 'Stays', '宿泊', '住宿'],
    v4tCAll: ['전체', 'All', 'すべて', '全部'],
    v4tCIndoor: ['실내 가능', 'Indoor OK', '屋内OK', '室内可'],
    v4tCOutdoor: ['야외·테라스', 'Outdoor · terrace', '屋外・テラス', '室外·露台'],
    v4tCCarrier: ['케이지·유모차', 'Crate · stroller', 'ケージ・カート', '航空箱·推车'],
    v4tCSmall: ['소형견', 'Small dogs', '小型犬', '小型犬'],
    v4tCCheck: ['사전 확인', 'Check first', '事前確認', '事先确认'],
    v4tBLarge: ['중·대형견 가능', 'Large dogs OK', '中・大型犬可', '中大型犬可'],
    v4tNote: ['ℹ️ 입장 조건은 공개·공공데이터 원문 기준이에요. 현장 상황은 다를 수 있으니 방문 전에 확인하세요.', 'ℹ️ Entry conditions are based on public and open data. Rules can differ on site — please check before visiting.', 'ℹ️ 入場条件は公開・公共データの原文に基づきます。現地で異なる場合があるため、訪問前にご確認ください。', 'ℹ️ 入场条件依据公开·公共数据原文整理，现场情况可能不同，请访问前确认。'],
    v4tHubBreak: ['🍽️ 반려견 동반 식당 77곳 · ☕ 카페 101곳 · 🛏 숙소 136곳 · 🏞 명소 540곳', '🍽️ 77 pet-friendly restaurants · ☕ 101 cafés · 🛏 136 stays · 🏞 540 sights', '🍽️ ペット同伴可の飲食店77か所・☕ カフェ101か所・🛏 宿泊136か所・🏞 名所540か所', '🍽️ 可携宠物餐厅77处 · ☕ 咖啡厅101处 · 🛏 住宿136处 · 🏞 景点540处'],
    v4uThemesT: ['테마별 여행', 'Travel by theme', 'テーマ別旅行', '主题旅行'],
    v4uSwipe: ['밀어서 더 보기 →', 'Swipe for more →', '横にスワイプして続きを見る →', '滑动查看更多 →'],
    v4uChipsAria: ['테마별 여행 바로가기 — 가족여행·커플여행·반려견 동반·겨울여행·당일치기', 'Theme travel shortcuts — family, couples, pet-friendly, winter, one-day trips', 'テーマ別旅行ショートカット — 家族・カップル・ペット同伴・冬・日帰り', '主题旅行快捷入口 — 家庭·情侣·携宠同行·冬季·一日游'],
    v4uChipFamily: ['가족여행', 'Family trip', '家族旅行', '家庭旅行'],
    v4uChipCouple: ['커플여행', 'Couples trip', 'カップル旅行', '情侣旅行'],
    v4uChipDog: ['반려견 동반', 'Pet-friendly', 'ペット同伴', '携宠同行'],
    v4uChipWinter: ['겨울여행', 'Winter trip', '冬の旅', '冬季旅行'],
    v4uChipDay: ['당일치기', 'One-day trip', '日帰り', '一日游'],
    v4uChipFamilyAria: ['가족여행 — 시·도를 고르면 가족 테마 일정을 바로 짜 드려요', 'Family trip — pick a region and a family-themed itinerary is built right away', '家族旅行 — 市・道を選ぶと家族テーマの日程をすぐに作成します', '家庭旅行 — 选择市·道后立即生成家庭主题行程'],
    v4uChipCoupleAria: ['커플여행 — 시·도를 고르면 커플 테마 일정을 바로 짜 드려요', 'Couples trip — pick a region and a couples-themed itinerary is built right away', 'カップル旅行 — 市・道を選ぶとカップルテーマの日程をすぐに作成します', '情侣旅行 — 选择市·道后立即生成情侣主题行程'],
    v4uChipDogAria: ['반려견 동반 — 시·도를 고르면 반려견 동반 장소만 골라 보여 드려요', 'Pet-friendly — pick a region and only pet-friendly places are shown', 'ペット同伴 — 市・道を選ぶとペット同伴の場所だけを表示します', '携宠同行 — 选择市·道后只显示可携宠物的地点'],
    v4uChipWinterAria: ['겨울여행 — 시·도를 고르면 눈·비에 실내 위주로 겨울 일정을 짜 드려요', 'Winter trip — pick a region and an indoor-first itinerary for snow and rain is built', '冬の旅 — 市・道を選ぶと雪・雨の日に屋内中心の冬の日程を作成します', '冬季旅行 — 选择市·道后生成雨雪天室内优先的冬季行程'],
    v4uChipDayAria: ['당일치기 — 시·도를 고르면 당일 코스를 바로 짜 드려요', 'One-day trip — pick a region and a same-day course is built right away', '日帰り — 市・道を選ぶと日帰りコースをすぐに作成します', '一日游 — 选择市·道后立即生成当日路线'],
    v4uPickFamily: ['👨‍👩‍👧‍👦 가족여행 — 아래에서 시·도를 누르면 가족 테마 일정을 바로 짜 드려요', '👨‍👩‍👧‍👦 Family trip — tap a region below and a family-themed itinerary is built right away', '👨‍👩‍👧‍👦 家族旅行 — 下から市・道を押すと家族テーマの日程をすぐに作成します', '👨‍👩‍👧‍👦 家庭旅行 — 点击下方市·道，立即生成家庭主题行程'],
    v4uPickCouple: ['💑 커플여행 — 아래에서 시·도를 누르면 커플 테마 일정을 바로 짜 드려요', '💑 Couples trip — tap a region below and a couples-themed itinerary is built right away', '💑 カップル旅行 — 下から市・道を押すとカップルテーマの日程をすぐに作成します', '💑 情侣旅行 — 点击下方市·道，立即生成情侣主题行程'],
    v4uPickDog: ['🐶 반려견 동반 — 아래에서 시·도를 누르면 반려견 동반 장소만 골라 보여 드려요', '🐶 Pet-friendly — tap a region below and only pet-friendly places are shown', '🐶 ペット同伴 — 下から市・道を押すとペット同伴の場所だけを表示します', '🐶 携宠同行 — 点击下方市·道，只显示可携宠物的地点'],
    v4uPickWinter: ['❄️ 겨울여행 — 아래에서 시·도를 누르면 눈·비에 실내 위주로 겨울 일정을 짜 드려요', '❄️ Winter trip — tap a region below and an indoor-first itinerary for snow and rain is built', '❄️ 冬の旅 — 下から市・道を押すと雪・雨の日に屋内中心の冬の日程を作成します', '❄️ 冬季旅行 — 点击下方市·道，生成雨雪天室内优先的冬季行程'],
    v4uPickDay: ['☀️ 당일치기 — 아래에서 시·도를 누르면 당일 코스를 바로 짜 드려요', '☀️ One-day trip — tap a region below and a same-day course is built right away', '☀️ 日帰り — 下から市・道を押すと日帰りコースをすぐに作成します', '☀️ 一日游 — 点击下方市·道，立即生成当日路线'],
    v4uDoneFamily: ['👨‍👩‍👧‍👦 가족여행 일정을 짰어요 · {0}곳', '👨‍👩‍👧‍👦 Family itinerary ready · {0} places', '👨‍👩‍👧‍👦 家族旅行の日程を作りました・{0}か所', '👨‍👩‍👧‍👦 已生成家庭旅行行程 · {0}处'],
    v4uDoneCouple: ['💑 커플여행 일정을 짰어요 · {0}곳', '💑 Couples itinerary ready · {0} places', '💑 カップル旅行の日程を作りました・{0}か所', '💑 已生成情侣旅行行程 · {0}处'],
    v4uDoneDog: ['🐶 반려견 동반 {0}곳만 보여 드려요', '🐶 Showing only the {0} pet-friendly places', '🐶 ペット同伴の{0}か所だけを表示します', '🐶 仅显示可携宠物的{0}处'],
    v4uDoneWinter: ['❄️ 겨울 일정(눈·비 — 실내 우선)을 짰어요 · {0}곳', '❄️ Winter itinerary (snow/rain — indoor first) ready · {0} places', '❄️ 冬の日程（雪・雨 — 屋内優先）を作りました・{0}か所', '❄️ 已生成冬季行程（雨雪—室内优先）· {0}处'],
    v4uDoneDay: ['☀️ 당일치기 코스를 짰어요 · {0}곳', '☀️ One-day course ready · {0} places', '☀️ 日帰りコースを作りました・{0}か所', '☀️ 已生成一日游路线 · {0}处'],
    v4uTravelT: ['여행 · 탐색', 'Travel & Explore', '旅行・探索', '旅行·探索'],
    v4uTravelS: ['관광객용 — 여행 준비부터 장소 탐색, 내 일정까지', 'For travelers — trip prep, place search and my plans', '旅行者向け — 旅行準備からスポット探し、マイ日程まで', '面向游客 — 行程准备·地点搜索·我的行程'],
    v4uOpsT: ['운영 · 제휴 · 안내', 'Operations · Partnerships · Info', '運営・提携・案内', '运营·合作·指南'],
    v4uOpsS: ['운영자·지역 업체·기관을 위한 제휴·안내와 앱 설정', 'Partnerships, guides and app settings for operators, local businesses and agencies', '運営者・地域事業者・機関向けの提携・案内とアプリ設定', '面向运营者·当地商家·机构的合作·指南与应用设置'],
    v4uOpsBiz: ['제휴 · 입점', 'Partnerships · Listings', '提携・掲載', '合作·入驻'],
    v4uOpsSet: ['앱 설정 · 운영', 'App settings · Admin', 'アプリ設定・運営', '应用设置·运营'],
    v4uQuickAria: ['여행 빠른 메뉴', 'Travel shortcuts', '旅行ショートカット', '旅行快捷菜单'],
    v4uOpsQuickAria: ['운영 · 설정 빠른 메뉴', 'Operations & settings shortcuts', '運営・設定ショートカット', '运营·设置快捷菜单'],
    v4uNumLine: ['전체 8,109곳 · 명소 3,140곳 · 맛집·카페 3,099곳 · 숙소 1,154곳 · 액티비티·시장·주차 등 716곳', '8,109 places in total · 3,140 attractions · 3,099 restaurants & cafés · 1,154 stays · 716 activities, markets, parking & more', '全8,109か所 · 名所3,140か所 · グルメ・カフェ3,099か所 · 宿泊1,154か所 · アクティビティ・市場・駐車場など716か所', '共8,109处 · 景点3,140处 · 美食·咖啡3,099处 · 住宿1,154处 · 体验·市场·停车等716处'],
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
    ko: '전국도착 — 대한민국 17개 시·도 여행 지도·맛집·숙소·맞춤 일정',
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
    credits: null, _creditsPromise: null,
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
    hubPins: true, dhc: { open: false, district: null, eta: null, seq: 0, tabs: null },
    pendingDistrict: null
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
      STATE.filters = { district: 'all', cat: 'all', q: '', sort: 'rec', distKm: 0, pet: false, petKind: 'all', petCond: 'all' };
      STATE.limit = 24; STATE.selectedId = null; STATE.itinIds = []; STATE.itinData = null;
      var ito0 = $('#itinOut'); if (ito0) { ito0.hidden = true; ito0.innerHTML = ''; }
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
      var pendD = STATE.pendingDistrict; STATE.pendingDistrict = null;
      if (pendD && pendD.sido === id) { try { selectHubDistrict(pendD.did, false); } catch (ePend) {} }
      if (placeId) {
        setTimeout(function () { openDetail(placeId); }, 120);
      } else { try { if (window.__JD_V4U) window.__JD_V4U.onRegion(id); } catch (e4u) {} }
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
    window.__JD_STATE.petKind = STATE.filters.petKind || 'all';
    window.__JD_STATE.petCond = STATE.filters.petCond || 'all';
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
      if (f.pet && window.__JD_V4T && !window.__JD_V4T.match(p, f)) return false;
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
    if (STATE.filters.pet && window.__JD_V4T) {
      parts.push(t('petChip'));
      if (STATE.filters.petKind && STATE.filters.petKind !== 'all') parts.push(window.__JD_V4T.kindLabel(STATE.filters.petKind));
      if (STATE.filters.petCond && STATE.filters.petCond !== 'all') parts.push(window.__JD_V4T.condLabel(STATE.filters.petCond));
    }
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
    try { if (window.__JD_V4T) window.__JD_V4T.sync(); } catch (e4t) {}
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
      : (mode === 'places' ? ('p|' + normStr(STATE.filters.q) + '|' + STATE.filters.cat + '|' + (STATE.filters.pet ? 1 : 0) + '|' + (STATE.filters.petKind || 'all') + '|' + (STATE.filters.petCond || 'all') + '|' + (Number(STATE.filters.distKm) || 0) + '|' + list.length + '|' + W + 'x' + H)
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
        '<p class="pcard-sum">' + v4jRecBadgeHTML() + esc(sum) + '</p>' +
        (facts.length ? v4jFactLabelHTML() : '') +
        '<div class="pcard-facts">' + facts.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</div>' +
        petCardHTML(p) +
        (v4jSrcLine(p) ? '<p class="pcard-src v4j-src">' + esc(v4jSrcLine(p)) + '</p>' : '') +
        v4lCreditHTML(p, 'card') +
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
    try { v4nDecorateCards(); } catch (e5n) {}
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
          '<div class="route-src">' + esc(rsrc) + '</div>' +
          '<div class="v4j-share-row row">' + v4jShareBtns('route') + v4nSaveBtnHTML('route') + '</div>';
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
    row($('#itinDays'), ['day_0', 'day_1', 'day_2', 'day_3'], 'day_' + STATE.itin.days, 'data-days');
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
    var cnEl = $('#calcNights'); if (cnEl) { cnEl.value = days; try { updateCalc(); } catch (eC) {} }
    try { if (STATE.regionId) LS.set('jd.itin.v1.' + STATE.regionId, { ids: flat.slice(), at: new Date().toISOString().slice(0, 16).replace('T', ' '), mode: STATE.itinMode, days: days }); } catch (e) {}
    var spanTxt = days === 0 ? t('itinDayTrip') : t('day_' + Math.min(3, days)).replace(/^\S+\s+/, '');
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
    html += '<div class="row"><button class="btn ghost sm" type="button" id="itinToRoute">' + esc(t('itinAddRoute')) + '</button>' + v4jShareBtns('itin') + v4nSaveBtnHTML('itin') + '</div>';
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
    if (p.pet) fact(t('dPet'), petCondText(p));
    if (p.stayMin) fact(t('dStay'), p.stayMin + ' ' + t('dMin'));
    fact(t('dPhone'), p.phone);
    if (typeof p.rating === 'number') fact(t('dRating'), '★ ' + p.rating + ' · ' + t('dReviews') + ' ' + fmtNum(p.reviews));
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
      '<p class="detail-sum">' + v4jRecBadgeHTML() + esc(summaryOf(p)) + '</p>' +
      (facts.length ? v4jFactLabelHTML() : '') +
      '<dl class="detail-facts">' + facts.join('') + '</dl>' +
      (p.pet && petSrcLine(p) ? '<p class="detail-pet-src v4j-src">🐾 ' + esc(petSrcLine(p)) + '</p>' : '') +
      (v4jSrcLine(p) ? '<p class="detail-src-line v4j-src">' + esc(v4jSrcLine(p)) + '</p>' : '') +
      v4lCreditHTML(p, 'detail') +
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
    try { v4nDetailExtra(p); } catch (e5n) {}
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
    try { v4jOnLang(); } catch (e4j) {}
    try { v4nOnLang(); } catch (e5n) {}
    try { if (window.__JD_V4T) window.__JD_V4T.sync(); } catch (e4t) {}
    try { if (window.__JD_V4U) window.__JD_V4U.sync(); } catch (e4u) {}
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
    try { v4nRenderAdmin(); } catch (e5n) {}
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
  /* ═══════════ 17c. v4k: 제보·입점 폼 스팸 방지 — 허니팟 · 중복 제출 잠금 · 연속 제출 쿨다운(0원, 클라이언트 범위) ═══════════ */
  var V4K_COOLDOWN_MS = 30000;
  var V4K_BUSY = {};
  function v4kHoneypotFilled(form) {
    if (!form) return false;
    var hp = form.querySelector('.hp-field input');
    return !!(hp && String(hp.value || '').trim());
  }
  function v4kCooldownLeft(key) {
    var t0 = Number(LS.get(key, 0)) || 0;
    var left = t0 + V4K_COOLDOWN_MS - Date.now();
    return left > 0 ? Math.ceil(left / 1000) : 0;
  }
  function v4kMarkSubmit(key) { LS.set(key, Date.now()); }
  function v4kSetBusy(form, key, on) {
    V4K_BUSY[key] = !!on;
    var b = form ? form.querySelector('button[type="submit"]') : null;
    if (b) b.disabled = !!on;
    if (form) form.setAttribute('aria-busy', on ? 'true' : 'false');
  }
  function v4kBlockCooldown(key, statusEl) {
    var left = v4kCooldownLeft(key);
    if (left > 0) {
      var msg = t('v4kCooldown', left);
      if (statusEl) statusEl.textContent = msg;
      toast(msg);
      return true;
    }
    return false;
  }
  function openPartner() {
    showModal('partnerModal');
    $('#partnerDone').hidden = true;
    $('#partnerForm').hidden = false;
    v4kSetBusy($('#partnerForm'), 'partner', false);
    paintPartnerSelect();
    setTimeout(function () { var el = $('#pName'); if (el) el.focus(); }, 50);
  }
  function submitPartner(e) {
    e.preventDefault();
    var form = $('#partnerForm');
    if (v4kHoneypotFilled(form)) return;                 // 봇이 숨은 칸을 채우면 조용히 차단(저장·전송 없음)
    if (V4K_BUSY.partner) return;                        // 전송 중 중복 클릭 무시
    if (v4kBlockCooldown('jd.v4k.cd.partner', $('#partnerStatus'))) return;
    var name = ($('#pName').value || '').trim();
    if (!name) { $('#partnerStatus').textContent = t('pNeedName'); $('#pName').focus(); return; }
    v4kSetBusy(form, 'partner', true);
    v4kMarkSubmit('jd.v4k.cd.partner');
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
      v4kSetBusy(form, 'partner', false);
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
    // v4k: 지우기 버튼 — 커스텀 ✕ 1개만 · 클릭 시 검색어 초기화 + 자동완성 닫힘 + 포커스 유지(최근 검색어 재팝업 없음)
    var scClr = $('#searchClear');
    if (scClr) {
      scClr.addEventListener('mousedown', function (e) { e.preventDefault(); });
      scClr.addEventListener('click', function () {
        si.value = ''; STATE.filters.q = ''; scClr.hidden = true;
        v4jKeepFocus(si); try { v4jCloseDd(); } catch (e4k) {}
        applyFilters();
      });
    }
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
    if (hsClr) {
      hsClr.addEventListener('mousedown', function (e) { e.preventDefault(); });
      hsClr.addEventListener('click', function () {
        var inp = $('#hubSearchInput');
        STATE.hub.q = ''; hsClr.hidden = true;
        if (inp) { inp.value = ''; v4jKeepFocus(inp); }
        try { v4jCloseDd(); } catch (e4k) {}
        renderSidoGrid();
      });
    }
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
    v4kSetBusy($('#inquiryForm'), 'inquiry', false);
    $('#inquiryStatus').textContent = '';
    $('#inqPlace').value = p ? nameOf(p) : '';
    $('#inquiryModal').setAttribute('data-place', placeId || '');
    showModal('inquiryModal');
    setTimeout(function () { var el = p ? $('#inqMsg') : $('#inqPlace'); if (el) el.focus(); }, 50);
  }
  function submitInquiry(e) {
    e.preventDefault();
    var form = $('#inquiryForm');
    if (v4kHoneypotFilled(form)) return;                 // 봇이 숨은 칸을 채우면 조용히 차단(저장 없음)
    if (V4K_BUSY.inquiry) return;                        // 중복 제출 잠금
    if (v4kBlockCooldown('jd.v4k.cd.inquiry', $('#inquiryStatus'))) return;
    var place = ($('#inqPlace').value || '').trim(), msg = ($('#inqMsg').value || '').trim();
    if (!place) { $('#inquiryStatus').textContent = t('inquiryNeedPlace'); $('#inqPlace').focus(); return; }
    if (!msg) { $('#inquiryStatus').textContent = t('inquiryNeedMsg'); $('#inqMsg').focus(); return; }
    v4kSetBusy(form, 'inquiry', true);
    v4kMarkSubmit('jd.v4k.cd.inquiry');
    var now = new Date();
    var no = 'JK-I-' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + String(Math.floor(1000 + Math.random() * 9000));
    var rec = { no: no, at: now.toISOString().slice(0, 16).replace('T', ' '), place: place, type: $('#inqType').value, msg: msg,
      contact: ($('#inqContact').value || '').trim(), sido: STATE.regionId || '' };
    var list = LS.get('jd.inquiry.v1', []) || []; list.unshift(rec); if (list.length > 50) list.length = 50; LS.set('jd.inquiry.v1', list);
    $('#inquiryForm').hidden = true;
    var box = $('#inquiryDone'); box.hidden = false;
    box.innerHTML = '<b>' + esc(t('inquiryDone')) + '</b><div>' + esc(t('inquiryDoneBody', no)) + '</div><button class="btn ghost sm" type="button" data-close="inquiryModal">' + esc(t('close')) + '</button>';
    toast(t('inquiryDone'));
    setTimeout(function () { v4kSetBusy(form, 'inquiry', false); }, 600);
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
      if (act === 'community') { closeModal('menuModal'); v4nGoSection('comm', ''); return; }
      if (act === 'lostfound') { closeModal('menuModal'); v4nGoSection('lost', ''); return; }
      if (act === 'saved') { replaceModal('menuModal', 'v4nSavedModal'); v4nOpenSaved(); return; }
      if (act === 'myreports') { replaceModal('menuModal', 'v4nMyReportsModal'); v4nOpenMy(); return; }
      if (act === 'account') { replaceModal('menuModal', 'v4nAuthModal'); v4nOpenAuth(V4N.user ? 'profile' : 'login'); return; }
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
      ['detailModal', 'partnerModal', 'adminModal', 'inquiryModal', 'myTripModal', 'menuModal', 'transitModal', 'v4nAuthModal', 'v4nWriteModal', 'v4nDetailModal', 'v4nReportModal', 'v4nMyReportsModal', 'v4nSavedModal'].forEach(function (id) {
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

  /* ═══════════ 18e. v4j — 통합 검색(초성·자동완성·최근 검색어·오타 보정) · 일정 .ics/카톡 공유 · 데이터 출처 · 사실/편집자 추천 ═══════════ */
  var V4J_RECENT_KEY = 'jd.v4j.recent';
  var V4J_CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  var V4J_JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  var V4J_JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
  var V4J = { dd: null, open: null, ctx: null, items: [], active: -1, idx: null, idxKey: '', clickUsed: false, openedAt: 0, openY: 0 };
  /* 182개 시·군·구 인덱스 — [시·도id, 시군구id, ko, full, brand, en, ja, zh, brandEn, brandJa, brandZh] (data/regions/*.json에서 생성) */
  var V4J_DIST = [
  ["seoul", "jung-gu", "중", "중구", "중구난방", "Jung-gu", "中区てんやわんや", "中区热闹翻天", "Jung-gu Mayhem", "中区てんやわんや", "中区热闹翻天", 58],
  ["seoul", "jongno-gu", "종로", "종로구", "종로워", "Jongno-gu", "鐘路をぶらり", "钟路溜达", "Jongno Stroll", "鐘路をぶらり", "钟路溜达", 71],
  ["seoul", "seongbuk-gu", "성북", "성북구", "성북둥둥", "Seongbuk-gu", "城北どんどこ", "城北咚咚锵", "Seongbuk Drumbeat", "城北どんどこ", "城北咚咚锵", 43],
  ["seoul", "seongdong-gu", "성동", "성동구", "성동그라미", "Seongdong-gu", "城東まる", "城东圆圈圈", "Seongdong Circle", "城東まる", "城东圆圈圈", 44],
  ["seoul", "gangbuk-gu", "강북", "강북구", "강북한산", "Gangbuk-gu", "江北北漢山", "江北北汉山", "Gangbuk Bukhansan", "江北北漢山", "江北北汉山", 42],
  ["seoul", "dongjak-gu", "동작", "동작구", "동작그만", "Dongjak-gu", "銅雀やめ", "铜雀打住", "Dongjak, Stop!", "銅雀やめ", "铜雀打住", 41],
  ["seoul", "seocho-gu", "서초", "서초구", "서초딩", "Seocho-gu", "瑞草っ子", "瑞草小学生", "Seocho Kid", "瑞草っ子", "瑞草小学生", 40],
  ["seoul", "seodaemun-gu", "서대문", "서대문구", "서대문만세", "Seodaemun-gu", "西大門万歳", "西大门万岁", "Seodaemun Hurrah", "西大門万歳", "西大门万岁", 42],
  ["seoul", "mapo-gu", "마포", "마포구", "마포텐", "Mapo-gu", "麻浦テンション", "麻浦嗨起来", "Mapo Tension", "麻浦テンション", "麻浦嗨起来", 41],
  ["seoul", "gangnam-gu", "강남", "강남구", "강남스타일", "Gangnam-gu", "江南スタイル", "江南Style", "Gangnam Style", "江南スタイル", "江南Style", 46],
  ["seoul", "songpa-gu", "송파", "송파구", "송파라다이스", "Songpa-gu", "松坡パラダイス", "松坡天堂", "Songpa Paradise", "松坡パラダイス", "松坡天堂", 45],
  ["seoul", "dongdaemun-gu", "동대문", "동대문구", "동대문어", "Dongdaemun-gu", "東大門タコ", "东大门章鱼", "Dongdaemun Octopus", "東大門タコ", "东大门章鱼", 40],
  ["seoul", "yangcheon-gu", "양천", "양천구", "양천만사", "Yangcheon-gu", "陽川万事", "阳川万事", "Yangcheon Everyway", "陽川万事", "阳川万事", 41],
  ["seoul", "gangdong-gu", "강동", "강동구", "강동네", "Gangdong-gu", "江東の町", "江东邻里", "Gangdong Town", "江東の町", "江东邻里", 43],
  ["incheon", "yeongjong-gu", "영종", "영종구", "영종착", "Yeongjong-gu", "永宗終着", "永宗终点", "Yeongjong Terminal", "永宗終着", "永宗终点", 45],
  ["incheon", "jung-gu", "중", "중구", "중구짜장", "Jung-gu", "中区チャジャン", "中区炸酱面", "Jung-gu Jjajang", "中区チャジャン", "中区炸酱面", 11],
  ["incheon", "yeonsu-gu", "연수", "연수구", "연수영", "Yeonsu-gu", "延寿水泳", "延寿游泳", "Yeonsu Swim", "延寿水泳", "延寿游泳", 48],
  ["incheon", "ganghwa-gun", "강화", "강화군", "강화이팅", "Ganghwa-gun", "江華ファイト", "江华加油", "Ganghwa Fighting", "江華ファイト", "江华加油", 67],
  ["incheon", "ongjin-gun", "옹진", "옹진군", "옹진심", "Ongjin-gun", "甕津マジ", "瓮津真心", "Ongjin Sincerely", "甕津マジ", "瓮津真心", 56],
  ["incheon", "jemulpo-gu", "제물포", "제물포구", "제물포차", "Jemulpo-gu", "済物浦ポチャ", "济物浦大排档", "Jemulpo Pocha", "済物浦ポチャ", "济物浦大排档", 35],
  ["incheon", "michuhol-gu", "미추홀", "미추홀구", "미추홀릭", "Michuhol-gu", "弥鄒忽ホリック", "弥邹忽迷", "Michuhol-ic", "弥鄒忽ホリック", "弥邹忽迷", 36],
  ["incheon", "namdong-gu", "남동", "남동구", "남동생", "Namdong-gu", "南洞の弟", "南洞弟弟", "Namdong Bro", "南洞の弟", "南洞弟弟", 45],
  ["incheon", "bupyeong-gu", "부평", "부평구", "부평생", "Bupyeong-gu", "富平一生", "富平一生", "Bupyeong Forever", "富平一生", "富平一生", 38],
  ["incheon", "gyeyang-gu", "계양", "계양구", "계양궁", "Gyeyang-gu", "桂陽弓", "桂阳射箭", "Gyeyang Archery", "桂陽弓", "桂阳射箭", 35],
  ["incheon", "dong-gu", "동", "동구", "동구배", "Dong-gu", "東区の船", "东区小船", "Dong-gu Boat", "東区の船", "东区小船", 9],
  ["gyeonggi", "suwon-si", "수원", "수원시", "수원해", "Suwon-si", "水原が欲しい", "水原想要", "Suwon Wanted", "水原が欲しい", "水原想要", 42],
  ["gyeonggi", "gimpo-si", "김포", "김포시", "김포근", "Gimpo-si", "金浦ぽかぽか", "金浦暖融融", "Gimpo Cozy", "金浦ぽかぽか", "金浦暖融融", 36],
  ["gyeonggi", "gwacheon-si", "과천", "과천시", "과천재", "Gwacheon-si", "果川天才", "果川天才", "Gwacheon Genius", "果川天才", "果川天才", 30],
  ["gyeonggi", "yongin-si", "용인", "용인시", "용인정", "Yongin-si", "龍仁認定", "龙仁认可", "Yongin Approved", "龍仁認定", "龙仁认可", 37],
  ["gyeonggi", "guri-si", "구리", "구리시", "구리면", "Guri-si", "九里麺", "九里面条", "Guri-myeon Noodles", "九里麺", "九里面条", 34],
  ["gyeonggi", "seongnam-si", "성남", "성남시", "성남대로", "Seongnam-si", "城南大路", "城南大路", "Seongnam Boulevard", "城南大路", "城南大路", 37],
  ["gyeonggi", "goyang-si", "고양", "고양시", "고양냥", "Goyang-si", "高陽にゃん", "高阳喵", "Goyang Meow", "高陽にゃん", "高阳喵", 36],
  ["gyeonggi", "namyangju-si", "남양주", "남양주시", "남양주머니", "Namyangju-si", "南楊州ポケット", "南杨州口袋", "Namyangju Pocket", "南楊州ポケット", "南杨州口袋", 38],
  ["gyeonggi", "hanam-si", "하남", "하남시", "하남달라", "Hanam-si", "河南違う", "河南不同", "Hanam Different", "河南違う", "河南不同", 39],
  ["gyeonggi", "paju-si", "파주", "파주시", "파주말에", "Paju-si", "坡州週末に", "坡州周末见", "Paju Weekend", "坡州週末に", "坡州周末见", 35],
  ["gyeonggi", "icheon-si", "이천", "이천시", "이천원", "Icheon-si", "利川2000ウォン", "利川两千韩元", "Icheon 2000 Won", "利川2000ウォン", "利川两千韩元", 35],
  ["gyeonggi", "uijeongbu-si", "의정부", "의정부시", "의정부럽네", "Uijeongbu-si", "議政府うらやましい", "议政府好羡慕", "Uijeongbu Envy", "議政府うらやましい", "议政府好羡慕", 35],
  ["gyeonggi", "bucheon-si", "부천", "부천시", "부천사", "Bucheon-si", "富川天使", "富川天使", "Bucheon Angel", "富川天使", "富川天使", 45],
  ["gyeonggi", "pyeongtaek-si", "평택", "평택시", "평택시", "Pyeongtaek-si", "平沢タクシー", "平泽出租车", "Pyeongtaek Taxi", "平沢タクシー", "平泽出租车", 37],
  ["gyeonggi", "dongducheon-si", "동두천", "동두천시", "동두천지", "Dongducheon-si", "東豆川天地", "东豆川天地", "Dongducheon World", "東豆川天地", "东豆川天地", 35],
  ["gyeonggi", "ansan-si", "안산", "안산시", "안산성", "Ansan-si", "安山城", "安山城", "Ansan Fortress", "安山城", "安山城", 57],
  ["gyeonggi", "osan-si", "오산", "오산시", "오산길", "Osan-si", "烏山の道", "乌山山路", "Osan Trail", "烏山の道", "乌山山路", 37],
  ["gyeonggi", "siheung-si", "시흥", "시흥시", "시흥미", "Siheung-si", "始興興味", "始兴兴味", "Siheung Fun", "始興興味", "始兴兴味", 36],
  ["gyeonggi", "uiwang-si", "의왕", "의왕시", "의왕님", "Uiwang-si", "義王様", "义王殿下", "King Uiwang", "義王様", "义王殿下", 36],
  ["gyeonggi", "yangju-si", "양주", "양주시", "양주스", "Yangju-si", "楊州ジュース", "杨州果汁", "Yangju Juice", "楊州ジュース", "杨州果汁", 34],
  ["gyeonggi", "gapyeong-gun", "가평", "가평군", "가평화", "Gapyeong-gun", "加平平和", "加平和平", "Gapyeong Peace", "加平平和", "加平和平", 39],
  ["gyeonggi", "yangpyeong-gun", "양평", "양평군", "양평온", "Yangpyeong-gun", "楊平穏やか", "杨平温和", "Yangpyeong Calm", "楊平穏やか", "杨平温和", 34],
  ["gangwon", "sokcho", "속초", "속초시", "겉바속초", "Sokcho", "外カリ中ふわ束草", "外酥里嫩束草", "Geotba Sokcho", "外カリ中ふわ束草", "外酥里嫩束草", 61],
  ["gangwon", "inje", "인제", "인제군", "인제가자", "Inje", "麟蹄へ行こう", "麟蹄走起", "Inje, Let's Go", "麟蹄へ行こう", "麟蹄走起", 53],
  ["gangwon", "goseong", "고성", "고성군", "고성방가", "Goseong", "高城で歌おう", "高城欢歌", "Goseong Singalong", "高城で歌おう", "高城欢歌", 43],
  ["gangwon", "yangyang", "양양", "양양군", "의기양양", "Yangyang", "襄陽意気揚々", "襄阳意气扬扬", "Yangyang High Spirits", "襄陽意気揚々", "襄阳意气扬扬", 50],
  ["gangwon", "gangneung", "강릉", "강릉시", "강릉해", "Gangneung", "江陵の海", "江陵之海", "Gangneung Sea", "江陵の海", "江陵之海", 66],
  ["gangwon", "donghae", "동해", "동해시", "동해번쩍", "Donghae", "東海きらり", "东海闪耀", "Donghae Sparkle", "東海きらり", "东海闪耀", 49],
  ["gangwon", "jeongseon", "정선", "정선군", "정선넘네", "Jeongseon", "旌善を越えて", "旌善超越", "Jeongseon Beyond", "旌善を越えて", "旌善超越", 47],
  ["gangwon", "samcheok", "삼척", "삼척시", "삼척동자", "Samcheok", "三陟の探検者", "三陟小探员", "Samcheok Explorer", "三陟の探検者", "三陟小探员", 45],
  ["gangwon", "wonju", "원주", "원주시", "원주율", "Wonju", "原州レート", "原州律动", "Wonju Rate", "原州レート", "原州律动", 54],
  ["gangwon", "hongcheon", "홍천", "홍천군", "홍천만별", "Hongcheon", "洪川万の星", "洪川万星", "Hongcheon Starry", "洪川万の星", "洪川万星", 57],
  ["gangwon", "hoengseong", "횡성", "횡성군", "횡성수설", "Hoengseong", "横城うわさ話", "横城趣谈", "Hoengseong Tales", "横城うわさ話", "横城趣谈", 44],
  ["gangwon", "yeongwol", "영월", "영월군", "세월영월", "Yeongwol", "寧越の歳月", "宁越岁月", "Yeongwol Time", "寧越の歳月", "宁越岁月", 40],
  ["gangwon", "cheorwon", "철원", "철원군", "철두철원", "Cheorwon", "鉄原鉄の意志", "铁原铁汉", "Cheorwon Iron Will", "鉄原鉄の意志", "铁原铁汉", 39],
  ["gangwon", "hwacheon", "화천", "화천군", "화천만개", "Hwacheon", "華川満開", "华川满开", "Hwacheon in Bloom", "華川満開", "华川满开", 39],
  ["gangwon", "yanggu", "양구", "양구군", "양구만족", "Yanggu", "楊口満点", "杨口满意", "Yanggu Full Score", "楊口満点", "杨口满意", 37],
  ["gangwon", "pyeongchang", "평창", "평창군", "앞날평창", "Pyeongchang", "平昌明るい未来", "平昌前程", "Pyeongchang Bright", "平昌明るい未来", "平昌前程", 64],
  ["gangwon", "chuncheon", "춘천", "춘천시", "춘천천히", "Chuncheon", "春川ゆっくり", "春川慢慢", "Chuncheon Slow", "春川ゆっくり", "春川慢慢", 63],
  ["gangwon", "taebaek", "태백", "태백시", "태백점", "Taebaek", "太白頂点", "太白顶点", "Taebaek Summit", "太白頂点", "太白顶点", 41],
  ["daejeon", "seo-gu", "서", "서구", "서구미", "Seo-gu", "西区うま味", "西区风味", "Seo-gu Flavor", "西区うま味", "西区风味", 65],
  ["daejeon", "yuseong-gu", "유성", "유성구", "유성있게", "Yuseong-gu", "儒城らしく", "儒城有型", "Yuseong Style", "儒城らしく", "儒城有型", 72],
  ["daejeon", "dong-gu", "동", "동구", "동구대청", "Dong-gu", "東区大清", "东区大清", "Dong-gu Daecheong", "東区大清", "东区大清", 60],
  ["daejeon", "jung-gu", "중", "중구", "중구빵빵", "Jung-gu", "中区パンパン", "中区面包香", "Jung-gu Bakery", "中区パンパン", "中区面包香", 56],
  ["daejeon", "daedeok-gu", "대덕", "대덕구", "대덕박사", "Daedeok-gu", "大徳博士", "大德博士", "Daedeok Doctor", "大徳博士", "大德博士", 44],
  ["sejong", "sejong-si", "세종", "세종시", "세종일", "Sejong-si", "世宗一日中", "世宗一整天", "Sejong All Day", "世宗一日中", "世宗一整天", 220],
  ["chungbuk", "cheongju-si", "청주", "청주시", "청주세요", "Cheongju-si", "清州ください", "请给清州", "Cheongju Please", "清州ください", "请给清州", 71],
  ["chungbuk", "chungju-si", "충주", "충주시", "충주말에", "Chungju-si", "忠州週末に", "忠州周末见", "Chungju Weekend", "忠州週末に", "忠州周末见", 41],
  ["chungbuk", "jecheon-si", "제천", "제천시", "제천오세요", "Jecheon-si", "堤川おいでやす", "堤川请来吧", "Welcome to Jecheon", "堤川おいでやす", "堤川请来吧", 36],
  ["chungbuk", "danyang-gun", "단양", "단양군", "단양도담", "Danyang-gun", "丹陽島潭", "丹阳岛潭", "Danyang Dodam", "丹陽島潭", "丹阳岛潭", 38],
  ["chungbuk", "boeun-gun", "보은", "보은군", "보은혜", "Boeun-gun", "報恩の恵み", "报恩恩惠", "Boeun Grace", "報恩の恵み", "报恩恩惠", 28],
  ["chungbuk", "okcheon-gun", "옥천", "옥천군", "옥천향수", "Okcheon-gun", "沃川の香水", "沃川香水", "Okcheon Perfume", "沃川の香水", "沃川香水", 31],
  ["chungbuk", "yeongdong-gun", "영동", "영동군", "영동네", "Yeongdong-gun", "永同の町", "永同邻里", "Yeongdong Town", "永同の町", "永同邻里", 32],
  ["chungbuk", "jeungpyeong-gun", "증평", "증평군", "증평화", "Jeungpyeong-gun", "曽坪平和", "曾坪和平", "Jeungpyeong Peace", "曽坪平和", "曾坪和平", 29],
  ["chungbuk", "jincheon-gun", "진천", "진천군", "진천당", "Jincheon-gun", "鎮川天国", "镇川天堂", "Jincheon Heaven", "鎮川天国", "镇川天堂", 24],
  ["chungbuk", "goesan-gun", "괴산", "괴산군", "괴산소풍", "Goesan-gun", "槐山ピクニック", "槐山郊游", "Goesan Picnic", "槐山ピクニック", "槐山郊游", 33],
  ["chungnam", "cheonan-si", "천안", "천안시", "천안녕", "Cheonan-si", "天安こんにちは", "天安你好", "Cheonan Hello", "天安こんにちは", "天安你好", 46],
  ["chungnam", "gongju-si", "공주", "공주시", "공주님", "Gongju-si", "公州姫", "公州公主", "Gongju Princess", "公州姫", "公州公主", 35],
  ["chungnam", "taean-gun", "태안", "태안군", "태안해", "Taean-gun", "泰安の海", "泰安之海", "Taean Sea", "泰安の海", "泰安之海", 67],
  ["chungnam", "asan-si", "아산", "아산시", "아산책", "Asan-si", "牙山さんぽ", "牙山散步", "Asan Stroll", "牙山さんぽ", "牙山散步", 34],
  ["chungnam", "seosan-si", "서산", "서산시", "서산대사", "Seosan-si", "瑞山大師", "瑞山大师", "Seosan Master", "瑞山大師", "瑞山大师", 38],
  ["chungnam", "buyeo-gun", "부여", "부여군", "부여기", "Buyeo-gun", "扶余ここ", "扶余这里", "Buyeo Here", "扶余ここ", "扶余这里", 24],
  ["chungnam", "nonsan-si", "논산", "논산시", "논산들", "Nonsan-si", "論山の野", "论山田野", "Nonsan Fields", "論山の野", "论山田野", 26],
  ["chungnam", "gyeryong-si", "계룡", "계룡시", "계룡이", "Gyeryong-si", "鶏龍ちゃん", "鸡龙小可爱", "Gyeryong-i", "鶏龍ちゃん", "鸡龙小可爱", 30],
  ["chungnam", "geumsan-gun", "금산", "금산군", "금산삼", "Geumsan-gun", "錦山人参", "锦山人参", "Geumsan Ginseng", "錦山人参", "锦山人参", 19],
  ["chungnam", "boryeong-si", "보령", "보령시", "보령해", "Boryeong-si", "保寧の海", "保宁之海", "Boryeong Sea", "保寧の海", "保宁之海", 34],
  ["chungnam", "dangjin-si", "당진", "당진시", "당진짜", "Dangjin-si", "唐津ほんと", "唐津真的", "Dangjin Really", "唐津ほんと", "唐津真的", 32],
  ["chungnam", "hongseong-gun", "홍성", "홍성군", "홍성공", "Hongseong-gun", "洪城成功", "洪城成功", "Hongseong Success", "洪城成功", "洪城成功", 32],
  ["gwangju", "buk-gu", "북", "북구", "북구등산", "Buk-gu", "北区ハイキング", "北区登山", "Buk-gu Hike", "北区ハイキング", "北区登山", 67],
  ["gwangju", "dong-gu", "동", "동구", "동구만세", "Dong-gu", "東区万歳", "东区万岁", "Dong-gu Hurray", "東区万歳", "东区万岁", 55],
  ["gwangju", "seo-gu", "서", "서구", "서구고", "Seo-gu", "西区ゴー", "西区冲", "Seo-gu Go", "西区ゴー", "西区冲", 55],
  ["gwangju", "gwangsan-gu", "광산", "광산구", "광산빛", "Gwangsan-gu", "光山の光", "光山之光", "Gwangsan Light", "光山の光", "光山之光", 67],
  ["gwangju", "nam-gu", "남", "남구", "남구경", "Nam-gu", "南区見物", "南区逛逛", "Nam-gu Peek", "南区見物", "南区逛逛", 53],
  ["jeonbuk", "jeonju-si", "전주", "전주시", "전주인공", "Jeonju-si", "全州主人公", "全州主人公", "Jeonju Star", "全州主人公", "全州主人公", 58],
  ["jeonbuk", "buan-gun", "부안", "부안군", "부안해", "Buan-gun", "扶安の海", "扶安之海", "Buan Sea", "扶安の海", "扶安之海", 37],
  ["jeonbuk", "namwon-si", "남원", "남원시", "남원해", "Namwon-si", "南原が欲しい", "南原想要", "Namwon Wanted", "南原が欲しい", "南原想要", 40],
  ["jeonbuk", "gunsan-si", "군산", "군산시", "군산빵", "Gunsan-si", "群山パン", "群山面包", "Gunsan Bread", "群山パン", "群山面包", 41],
  ["jeonbuk", "muju-gun", "무주", "무주군", "무주공산", "Muju-gun", "茂朱公山", "茂朱公山", "Muju Mountain", "茂朱公山", "茂朱公山", 32],
  ["jeonbuk", "iksan-si", "익산", "익산시", "익산왕", "Iksan-si", "益山王", "益山王", "Iksan King", "益山王", "益山王", 31],
  ["jeonbuk", "jeongeup-si", "정읍", "정읍시", "정읍내", "Jeongeup-si", "井邑の町", "井邑邻里", "Jeongeup Town", "井邑の町", "井邑邻里", 22],
  ["jeonbuk", "gochang-gun", "고창", "고창군", "고창공", "Gochang-gun", "高敞の空", "高敞天空", "Gochang Sky", "高敞の空", "高敞天空", 34],
  ["jeonbuk", "gimje-si", "김제", "김제시", "김제일", "Gimje-si", "金堤第一", "金堤第一", "Gimje Best", "金堤第一", "金堤第一", 27],
  ["jeonbuk", "wanju-gun", "완주", "완주군", "완주해", "Wanju-gun", "完州完走", "完州完走", "Wanju Finish", "完州完走", "完州完走", 30],
  ["jeonbuk", "jinan-gun", "진안", "진안군", "진안마이", "Jinan-gun", "鎮安たくさん", "镇安多多", "Jinan Plenty", "鎮安たくさん", "镇安多多", 18],
  ["jeonbuk", "imsil-gun", "임실", "임실군", "임실력", "Imsil-gun", "任実の実力", "任实实力", "Imsil Power", "任実の実力", "任实实力", 29],
  ["jeonbuk", "sunchang-gun", "순창", "순창군", "순창장", "Sunchang-gun", "淳昌コチュジャン", "淳昌辣椒酱", "Sunchang Paste", "淳昌コチュジャン", "淳昌辣椒酱", 22],
  ["jeonnam", "yeosu-si", "여수", "여수시", "여수롭다", "Yeosu-si", "麗水らしい", "丽水真好", "Yeosu Lovely", "麗水らしい", "丽水真好", 51],
  ["jeonnam", "suncheon-si", "순천", "순천시", "순천만", "Suncheon-si", "順天湾", "顺天湾", "Suncheon Bay", "順天湾", "顺天湾", 41],
  ["jeonnam", "damyang-gun", "담양", "담양군", "담양반", "Damyang-gun", "潭陽両班", "潭阳两班", "Damyang Noble", "潭陽両班", "潭阳两班", 32],
  ["jeonnam", "mokpo-si", "목포", "목포시", "목포인트", "Mokpo-si", "木浦ポイント", "木浦亮点", "Mokpo Point", "木浦ポイント", "木浦亮点", 31],
  ["jeonnam", "goheung-gun", "고흥", "고흥군", "고흥분", "Goheung-gun", "高興ワクワク", "高兴兴奋", "Goheung Excited", "高興ワクワク", "高兴兴奋", 29],
  ["jeonnam", "gurye-gun", "구례", "구례군", "구례뻐", "Gurye-gun", "求礼きれい", "求礼漂亮", "Gurye Pretty", "求礼きれい", "求礼漂亮", 29],
  ["jeonnam", "haenam-gun", "해남", "해남군", "해남쪽", "Haenam-gun", "海南の方", "海南那边", "Haenam South", "海南の方", "海南那边", 29],
  ["jeonnam", "wando-gun", "완도", "완도군", "완도시락", "Wando-gun", "莞島お弁当", "莞岛便当", "Wando Lunchbox", "莞島お弁当", "莞岛便当", 27],
  ["jeonnam", "naju-si", "나주", "나주시", "나주배", "Naju-si", "羅州梨", "罗州梨", "Naju Pear", "羅州梨", "罗州梨", 30],
  ["jeonnam", "gwangyang-si", "광양", "광양시", "광양쪽", "Gwangyang-si", "光陽の方", "光阳那边", "Gwangyang Side", "光陽の方", "光阳那边", 29],
  ["jeonnam", "gokseong-gun", "곡성", "곡성군", "곡성큼", "Gokseong-gun", "谷城大きく", "谷城大步", "Gokseong Stride", "谷城大きく", "谷城大步", 30],
  ["jeonnam", "boseong-gun", "보성", "보성군", "보성차차", "Boseong-gun", "宝城お茶", "宝城茶茶", "Boseong Tea", "宝城お茶", "宝城茶茶", 31],
  ["jeonnam", "yeongam-gun", "영암", "영암군", "영암고", "Yeongam-gun", "霊岩ゴー", "灵岩冲", "Yeongam Go", "霊岩ゴー", "灵岩冲", 28],
  ["jeonnam", "muan-gun", "무안", "무안군", "무안돼", "Muan-gun", "務安ダメ", "务安不行", "Muan No Way", "務安ダメ", "务安不行", 27],
  ["jeonnam", "jindo-gun", "진도", "진도군", "진돌이", "Jindo-gun", "珍島わんこ", "珍岛狗狗", "Jindol-ie", "珍島わんこ", "珍岛狗狗", 32],
  ["busan", "haeundae-gu", "해운대", "해운대구", "해운대박", "Haeundae-gu", "海雲台大当たり", "海云台大爆", "Haeundae Hit", "海雲台大当たり", "海云台大爆", 54],
  ["busan", "jung-gu", "중", "중구", "중구시장", "Jung-gu", "中区市場", "中区市场", "Jung-gu Market", "中区市場", "中区市场", 44],
  ["busan", "suyeong-gu", "수영", "수영구", "수영하러", "Suyeong-gu", "水営泳ぎに行こう", "去水营游泳", "Let's Swim Suyeong", "水営泳ぎに行こう", "去水营游泳", 40],
  ["busan", "seo-gu", "서", "서구", "서구름", "Seo-gu", "西区の雲", "西区云朵", "Seo-gu Cloud", "西区の雲", "西区云朵", 28],
  ["busan", "yeongdo-gu", "영도", "영도구", "영도높이", "Yeongdo-gu", "影島高く", "影岛高高", "Yeongdo High", "影島高く", "影岛高高", 31],
  ["busan", "geumjeong-gu", "금정", "금정구", "금정산책", "Geumjeong-gu", "金井さんぽ", "金井漫步", "Geumjeong Stroll", "金井さんぽ", "金井漫步", 35],
  ["busan", "busanjin-gu", "부산진", "부산진구", "부산진심", "Busanjin-gu", "釜山鎮マジ", "釜山镇真心", "Busanjin Sincerely", "釜山鎮マジ", "釜山镇真心", 55],
  ["busan", "nam-gu", "남", "남구", "남구나", "Nam-gu", "南区だね", "是南区呀", "It's Nam-gu!", "南区だね", "是南区呀", 38],
  ["busan", "dong-gu", "동", "동구", "동구경", "Dong-gu", "東区見物", "东区逛逛", "Dong-gu Peek", "東区見物", "东区逛逛", 37],
  ["busan", "dongnae-gu", "동래", "동래구", "동래요", "Dongnae-gu", "東莱おいで", "东莱来呀", "Come to Dongnae", "東莱おいで", "东莱来呀", 66],
  ["busan", "buk-gu", "북", "북구", "북구쪽", "Buk-gu", "北区の方へ", "北区那边", "Northward Buk-gu", "北区の方へ", "北区那边", 37],
  ["busan", "saha-gu", "사하", "사하구", "사하니까", "Saha-gu", "沙下だから", "因为沙下", "Since It's Saha", "沙下だから", "因为沙下", 26],
  ["daegu", "dong-gu", "동", "동구", "동구촌", "Dong-gu", "東区村", "东区村", "Dong-gu Village", "東区村", "东区村", 61],
  ["daegu", "nam-gu", "남", "남구", "남구알지", "Nam-gu", "南区わかる", "南区懂吧", "Nam-gu Know?", "南区わかる", "南区懂吧", 35],
  ["daegu", "jung-gu", "중", "중구", "중구녕", "Jung-gu", "中区の穴", "中区洞洞", "Jung-gu Hole", "中区の穴", "中区洞洞", 63],
  ["daegu", "seo-gu", "서", "서구", "서구야시장", "Seo-gu", "西区夜市", "西区夜市", "Seo-gu Night Market", "西区夜市", "西区夜市", 26],
  ["daegu", "dalseo-gu", "달서", "달서구", "달서봐", "Dalseo-gu", "達西見て", "达西看看", "Look Dalseo", "達西見て", "达西看看", 48],
  ["daegu", "dalseong-gun", "달성", "달성군", "달성완료", "Dalseong-gun", "達城達成", "达城达成", "Dalseong Complete", "達城達成", "达城达成", 59],
  ["daegu", "suseong-gu", "수성", "수성구", "수성못", "Suseong-gu", "寿城できない", "寿城不行", "Suseong Can't", "寿城できない", "寿城不行", 61],
  ["ulsan", "nam-gu", "남", "남구", "남구출", "Nam-gu", "南区救出", "南区救援", "Nam-gu Rescue", "南区救出", "南区救援", 63],
  ["ulsan", "buk-gu", "북", "북구", "북구석", "Buk-gu", "北区の隅", "北区角落", "Buk-gu Corner", "北区の隅", "北区角落", 56],
  ["ulsan", "dong-gu", "동", "동구", "동구대왕", "Dong-gu", "東区大王", "东区大王", "Dong-gu Great King", "東区大王", "东区大王", 61],
  ["ulsan", "ulju-gun", "울주", "울주군", "울주력", "Ulju-gun", "蔚州主力", "蔚州主力", "Ulju Power", "蔚州主力", "蔚州主力", 67],
  ["ulsan", "jung-gu", "중", "중구", "중구름", "Jung-gu", "中区の雲", "中区云朵", "Jung-gu Cloud", "中区の雲", "中区云朵", 58],
  ["gyeongbuk", "gyeongju-si", "경주", "경주시", "경주마", "Gyeongju-si", "慶州走ろう", "庆州快马", "Gyeongju Giddy-up", "慶州走ろう", "庆州快马", 74],
  ["gyeongbuk", "pohang-si", "포항", "포항시", "포항해", "Pohang-si", "浦項航海", "浦项航行", "Pohang Sail", "浦項航海", "浦项航行", 64],
  ["gyeongbuk", "andong-si", "안동", "안동시", "안동안", "Andong-si", "安東しばらく", "安东一会儿", "Andong Awhile", "安東しばらく", "安东一会儿", 68],
  ["gyeongbuk", "ulleung-gun", "울릉", "울릉군", "울릉울렁", "Ulleung-gun", "鬱陵ゆらり", "郁陵晃悠悠", "Ulleung Wobble", "鬱陵ゆらり", "郁陵晃悠悠", 22],
  ["gyeongbuk", "mungyeong-si", "문경", "문경시", "문경치", "Mungyeong-si", "聞慶の景色", "闻庆风景", "Mungyeong View", "聞慶の景色", "闻庆风景", 36],
  ["gyeongbuk", "goryeong-gun", "고령", "고령군", "고령화", "Goryeong-gun", "高霊開花", "高灵花开", "Goryeong Bloom", "高霊開花", "高灵花开", 22],
  ["gyeongbuk", "yecheon-gun", "예천", "예천군", "예천국", "Yecheon-gun", "醴泉天国", "醴泉天国", "Yecheon Heaven", "醴泉天国", "醴泉天国", 37],
  ["gyeongbuk", "bonghwa-gun", "봉화", "봉화군", "봉화창", "Bonghwa-gun", "奉化うらら", "奉化晴朗", "Bonghwa Sunny", "奉化うらら", "奉化晴朗", 24],
  ["gyeongbuk", "gyeongsan-si", "경산", "경산시", "경산책", "Gyeongsan-si", "慶山さんぽ", "庆山漫步", "Gyeongsan Stroll", "慶山さんぽ", "庆山漫步", 36],
  ["gyeongbuk", "cheongsong-gun", "청송", "청송군", "청송송이", "Cheongsong-gun", "青松松茸", "青松松茸", "Cheongsong Songi", "青松松茸", "青松松茸", 19],
  ["gyeongbuk", "yeongdeok-gun", "영덕", "영덕군", "영덕분", "Yeongdeok-gun", "盈徳のおかげ", "盈德多亏", "Yeongdeok Thanks", "盈徳のおかげ", "盈德多亏", 22],
  ["gyeongbuk", "cheongdo-gun", "청도", "청도군", "청도착", "Cheongdo-gun", "清道到着", "清道到达", "Cheongdo Arrived", "清道到着", "清道到达", 43],
  ["gyeongnam", "geoje-si", "거제", "거제시", "거제대로", "Geoje-si", "巨済きっちり", "巨济正正好", "Geoje Properly", "巨済きっちり", "巨济正正好", 48],
  ["gyeongnam", "tongyeong-si", "통영", "통영시", "통영웅", "Tongyeong-si", "統営の英雄", "统营英雄", "Tongyeong Hero", "統営の英雄", "统营英雄", 39],
  ["gyeongnam", "gimhae-si", "김해", "김해시", "김해요", "Gimhae-si", "金海だよ", "金海呀", "Gimhae Hey", "金海だよ", "金海呀", 44],
  ["gyeongnam", "changwon-si", "창원", "창원시", "창원더풀", "Changwon-si", "昌原ワンダフル", "昌原真棒", "Changwon Wonderful", "昌原ワンダフル", "昌原真棒", 43],
  ["gyeongnam", "jinju-si", "진주", "진주시", "진주전자", "Jinju-si", "晋州電気", "晋州电子", "Jinju Kettle", "晋州電気", "晋州电子", 37],
  ["gyeongnam", "namhae-gun", "남해", "남해군", "남해안", "Namhae-gun", "南海の海", "南海之海", "Namhae Coast", "南海の海", "南海之海", 30],
  ["gyeongnam", "hadong-gun", "하동", "하동군", "하동행", "Hadong-gun", "河東行き", "河东前往", "Hadong Bound", "河東行き", "河东前往", 35],
  ["gyeongnam", "hamyang-gun", "함양", "함양군", "함양껏", "Hamyang-gun", "咸陽たっぷり", "咸阳尽情", "Hamyang Fully", "咸陽たっぷり", "咸阳尽情", 43],
  ["gyeongnam", "changnyeong-gun", "창녕", "창녕군", "창녕안녕", "Changnyeong-gun", "昌寧こんにちは", "昌宁你好", "Changnyeong Hello", "昌寧こんにちは", "昌宁你好", 33],
  ["gyeongnam", "sancheong-gun", "산청", "산청군", "산청춘", "Sancheong-gun", "山清青春", "山清青春", "Sancheong Youth", "山清青春", "山清青春", 23],
  ["gyeongnam", "miryang-si", "밀양", "밀양시", "밀양념", "Miryang-si", "密陽味付け", "密阳调味", "Miryang Seasoned", "密陽味付け", "密阳调味", 37],
  ["jeju", "jeju", "제주시·용담", "제주시·용담", "제주목", "Jeju City · Yongdam", "済州牧", "济州牧", "Jeju Mok", "済州牧", "济州牧", 32],
  ["jeju", "aewol", "애월·한림", "애월·한림", "애월래요", "Aewol · Hallim", "涯月おいで", "涯月来呀", "Aewol Come On", "涯月おいで", "涯月来呀", 27],
  ["jeju", "daejeong", "한경·대정", "한경·대정", "한경치", "Hankyeong · Daejeong", "翰京の景色", "翰京风景", "Hankyeong View", "翰京の景色", "翰京风景", 26],
  ["jeju", "jungmun", "중문·안덕", "중문·안덕", "중문어", "Jungmun · Andeok", "中文タコ", "中文章鱼", "Jungmun Octopus", "中文タコ", "中文章鱼", 26],
  ["jeju", "seogwipo", "서귀포시", "서귀포시", "서귀포근", "Seogwipo City", "西帰浦ぽかぽか", "西归浦暖融融", "Seogwipo Cozy", "西帰浦ぽかぽか", "西归浦暖融融", 26],
  ["jeju", "pyoseon", "남원·표선", "남원·표선", "표선물", "Namwon · Pyoseon", "表善プレゼント", "表善礼物", "Pyoseon Gift", "表善プレゼント", "表善礼物", 25],
  ["jeju", "seongsan", "성산·우도", "성산·우도", "성산해", "Seongsan · Udo", "城山の海", "城山之海", "Seongsan Sea", "城山の海", "城山之海", 26],
  ["jeju", "gujwa", "구좌·조천", "구좌·조천", "구좌표", "Gujwa · Jocheon", "旧左の座標", "旧左坐标", "Gujwa Coordinates", "旧左の座標", "旧左坐标", 28],
  ["jeju", "hallasan", "한라산·중산간", "한라산·중산간", "한라봉봉", "Hallasan · Jungsangan", "漢拏峰ポン", "汉拏峰橘", "Hallabong Bong", "漢拏峰ポン", "汉拏峰橘", 25]
];
  var V4J_SYN = { spot: ['명소', '관광지', '볼거리'], eat: ['맛집', '카페'], stay: ['숙소', '숙박', '호텔'], market: ['시장', '전통시장'], park: ['주차', '주차장', '공영주차'], act: ['액티비티', '체험'], festival: ['축제'], fuel: ['주유', '휴게소'], mart: ['마트'], rental: ['렌터카'] };

  function v4jNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ''); }
  function v4jChoOf(str) {
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xAC00 && c <= 0xD7A3) out += V4J_CHO[Math.floor((c - 0xAC00) / 588)];
      else out += str.charAt(i);
    }
    return out;
  }
  function v4jIsJamo(s) { return /^[ㄱ-ㅎ]+$/.test(s); }
  function v4jJamo(str) {
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code >= 0xAC00 && code <= 0xD7A3) {
        var n = code - 0xAC00;
        out += V4J_CHO[Math.floor(n / 588)] + V4J_JUNG[Math.floor((n % 588) / 28)] + (n % 28 ? V4J_JONG[n % 28] : '');
      } else out += str.charAt(i);
    }
    return out;
  }
  function v4jLev1(a, b) {
    if (a === b) return true;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    if (la === lb) {
      var d = 0;
      for (var i = 0; i < la; i++) if (a.charAt(i) !== b.charAt(i)) { d++; if (d > 1) return false; }
      return d === 1;
    }
    var s = la < lb ? a : b, l = la < lb ? b : a, i2 = 0, j2 = 0, sk = 0;
    while (i2 < s.length && j2 < l.length) {
      if (s.charAt(i2) === l.charAt(j2)) { i2++; j2++; } else { sk++; if (sk > 1) return false; j2++; }
    }
    return true;
  }
  function v4jBuildIdx() {
    var l = STATE.lang;
    var key = (STATE.regionId || 'hub') + '|' + l + '|' + (STATE.region ? STATE.region.places.length : 0) + '|' + (STATE.sidos || []).length;
    if (V4J.idx && V4J.idxKey === key) return V4J.idx;
    var ix = { sido: [], dist: [], place: [], cat: [] };
    function mkKeys(arr) {
      var k = arr.filter(function (x) { return !!x; }).map(v4jNorm);
      return { nsk: k, csk: k.map(v4jChoOf), jak: k.map(v4jJamo) };
    }
    (STATE.sidos || []).forEach(function (s) {
      var kk = mkKeys([s.ko, s.short, s.en, s.ja, s.zh, s.brand, s.brandEn, s.brandJa, s.brandZh]);
      ix.sido.push({ kind: 'sido', id: s.id, label: sidoName(s), sub: brandOf(s) + ' · ' + fmtNum(s.count) + t('v4jUnit'), q: sidoName(s), nsk: kk.nsk, csk: kk.csk, jak: kk.jak });
    });
    V4J_DIST.forEach(function (d) {
      var sm = (STATE.sidos || []).filter(function (x) { return x.id === d[0]; })[0];
      var sname = sm ? sidoName(sm) : d[0];
      var label, sub, keys;
      if (l === 'ko') { label = d[3] || d[2]; sub = (d[4] || d[2]) + ' · ' + sname; keys = [d[2], d[3], d[4]]; }
      else if (l === 'en') { label = d[5] || d[2]; sub = (d[8] ? d[8] + ' · ' : '') + sname; keys = [d[5], d[8], d[2], d[3]]; }
      else if (l === 'ja') { label = d[6] || d[2]; sub = sname; keys = [d[6], d[9], d[2], d[5]]; }
      else { label = d[7] || d[2]; sub = sname; keys = [d[7], d[10], d[2], d[5]]; }
      var kk = mkKeys(keys);
      ix.dist.push({ kind: 'district', sido: d[0], did: d[1], label: label, sub: sub, q: label, nsk: kk.nsk, csk: kk.csk, jak: kk.jak, rc: d[11] || 0 });
    });
    if (STATE.region) {
      var counts = {};
      STATE.region.places.forEach(function (p) {
        counts[p.cat] = (counts[p.cat] || 0) + 1;
        var keys = [p.name];
        if (p.nameTr) keys.push(p.nameTr.en, p.nameTr.ja, p.nameTr.zh);
        if (p.addr) keys.push(p.addr);
        var kk = mkKeys(keys);
        var dd = districtOf(p.district);
        ix.place.push({ kind: 'place', pid: p.id, label: nameOf(p), sub: (dd ? districtLabel(dd) : '') + ' · ' + catLabel(p.cat), q: p.name, nsk: kk.nsk, csk: kk.csk, jak: kk.jak, rc: p.reviews || 0 });
      });
      CAT_ORDER.forEach(function (c) {
        if (!counts[c] || !CATS[c]) return;
        var lbl = CATS[c].emoji + ' ' + catLabel(c);
        var keys = [catLabel(c), CATS[c].ko, CATS[c].en, CATS[c].ja, CATS[c].zh].concat(V4J_SYN[c] || []);
        var kk = mkKeys(keys);
        ix.cat.push({ kind: 'cat', cat: c, label: lbl, sub: t('v4jCatCount', counts[c]), q: catLabel(c), nsk: kk.nsk, csk: kk.csk, jak: kk.jak, rc: 0 });
      });
    }
    V4J.idx = ix; V4J.idxKey = key;
    return ix;
  }
  function v4jSuggest(q, ctx) {
    var ix = v4jBuildIdx();
    var raw = String(q || '').trim();
    if (!raw) return [];
    var qn = v4jNorm(raw);
    if (!qn) return [];
    var cho = v4jIsJamo(qn);
    var out = [], seen = {};
    function add(e, score, fix) {
      var k = e.kind + '|' + e.label + '|' + (e.did || e.pid || e.cat || e.id || '');
      if (seen[k]) return; seen[k] = 1;
      out.push({ kind: e.kind, label: e.label, sub: e.sub, q: e.q, id: e.id || null, sido: e.sido || null, did: e.did || null, pid: e.pid || null, cat: e.cat || null, rc: e.rc || 0, score: score, fix: !!fix });
    }
    function bestOf(ks, exact, pre, mid) {
      var b = 0;
      for (var i = 0; i < ks.length; i++) {
        var v = ks[i];
        var s = v === qn ? exact : (v.indexOf(qn) === 0 ? pre : ((qn.length >= 2 && v.indexOf(qn) > 0) ? mid : 0));
        if (s > b) b = s;
      }
      return b;
    }
    var sidoArr = ix.sido.filter(function (s) { return ctx !== 'region' || s.id !== STATE.regionId; });
    var distArr = ix.dist.filter(function (d) { return ctx !== 'region' || d.sido === STATE.regionId; });
    var s2;
    if (cho) {
      sidoArr.forEach(function (e) { s2 = bestOf(e.csk, 100, 96, 0); if (s2) add(e, s2); });
      distArr.forEach(function (e) { s2 = bestOf(e.csk, 98, 94, 0); if (s2) add(e, s2); });
      if (ctx === 'region') {
        ix.place.forEach(function (e) { var b = Math.min(6, Math.floor((e.rc || 0) / 3000)); s2 = bestOf(e.csk, 86 + b, 82 + b, 60 + b); if (s2) add(e, s2); });
        ix.cat.forEach(function (e) { s2 = bestOf(e.csk, 76, 76, 0); if (s2) add(e, s2); });
      }
    } else {
      sidoArr.forEach(function (e) { s2 = bestOf(e.nsk, 100, 92, 70); if (s2) add(e, s2); });
      distArr.forEach(function (e) { s2 = bestOf(e.nsk, 96, 88, 64); if (s2) add(e, s2); });
      if (ctx === 'region') {
        ix.place.forEach(function (e) { var b = Math.min(6, Math.floor((e.rc || 0) / 3000)); s2 = bestOf(e.nsk, 84 + b, 80 + b, 62 + b); if (s2) add(e, s2); });
        ix.cat.forEach(function (e) { s2 = bestOf(e.nsk, 82, 74, 58); if (s2) add(e, s2); });
      }
      /* 흔한 오타·띄어쓰기 보정 — 결과가 적을 때만, 자모 1자 차이(과하지 않게 제안만) */
      if (qn.length >= 2 && out.length < 3) {
        var jq = v4jJamo(qn), fixes = 0;
        distArr.forEach(function (e) {
          if (fixes >= 2) return;
          for (var i = 0; i < e.nsk.length; i++) {
            if (Math.abs(e.nsk[i].length - qn.length) > 1) continue;
            if (v4jLev1(jq, e.jak[i])) { add(e, 52, true); fixes++; break; }
          }
        });
        if (!fixes) {
          ix.place.forEach(function (e) {
            if (fixes >= 2) return;
            for (var i = 0; i < e.nsk.length; i++) {
              if (e.nsk[i].length < 2 || e.nsk[i].length !== qn.length) continue;
              if (v4jLev1(jq, e.jak[i])) { add(e, 40, true); fixes++; break; }
            }
          });
        }
      }
    }
    out.sort(function (a, b) { return b.score - a.score || (b.rc || 0) - (a.rc || 0) || a.label.length - b.label.length; });
    return out.slice(0, 8);
  }

  /* ── 최근 검색어 ── */
  function v4jGetRecent() {
    var a = LS.get(V4J_RECENT_KEY, []);
    return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && x.trim(); }).slice(0, 8) : [];
  }
  function v4jSetRecent(a) { LS.set(V4J_RECENT_KEY, (a || []).slice(0, 8)); }
  function v4jAddRecent(q) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (!q || q.length > 60) return;
    var a = v4jGetRecent().filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    a.unshift(q); v4jSetRecent(a);
  }
  function v4jDelRecent(q) { v4jSetRecent(v4jGetRecent().filter(function (x) { return x !== q; })); }
  function v4jClearRecent() { v4jSetRecent([]); }

  function v4jActiveInput() { return V4J.ctx === 'hub' ? $('#hubSearchInput') : (V4J.ctx === 'region' ? $('#searchInput') : null); }
  function v4jDdEl() {
    if (V4J.dd) return V4J.dd;
    var d = document.createElement('div');
    d.id = 'v4jDd'; d.className = 'v4j-dd'; d.hidden = true; d.setAttribute('role', 'listbox');
    document.body.appendChild(d);
    V4J.dd = d;
    return d;
  }
  function v4jPlaceDd() {
    var d = V4J.dd, inp = v4jActiveInput();
    if (!d || d.hidden || !inp) return;
    var box = inp.closest ? (inp.closest('.search-box') || inp) : inp;
    var r = box.getBoundingClientRect();
    if (r.bottom < 60 || r.top > window.innerHeight - 24) { d.style.display = 'none'; return; }
    d.style.display = '';
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var w = Math.min(Math.round(r.width), vw - 16);
    var left = Math.max(8, Math.min(Math.round(r.left), vw - w - 8));
    d.style.width = w + 'px';
    d.style.left = left + 'px';
    d.style.top = Math.round(r.bottom + 6) + 'px';
    d.style.maxHeight = Math.round(Math.max(180, Math.min(420, window.innerHeight - r.bottom - 16))) + 'px';
  }
  function v4jKeepFocus(inp) {
    // v4k: 지우기 버튼으로 비운 직후에는 입력에 포커스를 남기되 최근 검색어 패널을 다시 열지 않는다
    if (inp) V4J.noFocusOpenUntil = Date.now() + 600;
    try { if (inp) inp.focus(); } catch (e) {}
  }
  function v4jCloseDd() {
    if (V4J.dd) { V4J.dd.hidden = true; V4J.dd.style.display = ''; }
    V4J.open = null; V4J.active = -1; V4J.items = [];
  }
  /* v4r: recent toggle — 헤더 ✕·빈 검색창 재터치로 닫을 때는 입력 blur(모바일 키보드 내림)까지 */
  function v4jCloseRecents(blur) {
    var inp = v4jActiveInput();
    v4jCloseDd();
    if (blur && inp) { try { inp.blur(); } catch (e) {} }
  }
  /* v4r: 페이지를 세로로 스크롤하면 열려 있던 드롭다운을 즉시 닫는다(열린 직후 브라우저 자동 스크롤은 무시) */
  function v4jOnScroll() {
    if (V4J.open && Date.now() - (V4J.openedAt || 0) > 220 && Math.abs((window.pageYOffset || 0) - (V4J.openY || 0)) > 10) { v4jCloseDd(); return; }
    v4jPlaceDd();
  }
  function v4jOpenRecents() {
    var inp = v4jActiveInput(); if (!inp) return;
    var arr = v4jGetRecent();
    var h = '<div class="v4j-dd-h"><b>' + esc(t('v4jRecent')) + '</b>' + (arr.length ? '<button type="button" class="v4j-dd-clr" data-v4j-recall="1">' + esc(t('v4jRecentClearAll')) + '</button>' : '') + '<button type="button" class="v4j-dd-x" data-v4j-recclose="1" aria-label="' + esc(t('v4jRecentCloseAria')) + '">✕</button></div>';
    if (!arr.length) h += '<p class="v4j-dd-empty">' + esc(t('v4jRecentEmpty')) + '<br><small>' + esc(t('v4jChoHint')) + '</small></p>';
    else arr.forEach(function (q) {
      h += '<div class="v4j-dd-rec"><button type="button" class="v4j-dd-it" role="option" data-v4j-recent="' + esc(q) + '"><span class="v4j-dd-bd" aria-hidden="true">🕘</span><span class="v4j-dd-tx"><b>' + esc(q) + '</b></span></button>' +
        '<button type="button" class="v4j-dd-del" data-v4j-recdel="' + esc(q) + '" aria-label="' + esc(t('v4jRecentDelAria') + ': ' + q) + '">✕</button></div>';
    });
    var d = v4jDdEl();
    d.innerHTML = h; d.setAttribute('aria-label', t('v4jRecent')); d.hidden = false; d.style.display = '';
    V4J.open = 'recent'; V4J.active = -1; V4J.items = [];
    V4J.openedAt = Date.now(); V4J.openY = window.pageYOffset || 0;
    v4jPlaceDd();
  }
  function v4jOpenSug(q) {
    var ctx = V4J.ctx;
    var items = v4jSuggest(q, ctx);
    V4J.items = items;
    if (V4J.active >= items.length) V4J.active = items.length - 1;
    var d = v4jDdEl();
    if (!items.length) { d.hidden = true; V4J.open = null; return; }
    var isCho = v4jIsJamo(v4jNorm(q));
    var h = '<div class="v4j-dd-h"><b>' + esc(t('v4jSug')) + '</b>' + (isCho ? '<small>' + esc(t('v4jChoRes')) + '</small>' : '') + '</div>';
    items.forEach(function (s, i) {
      var badge = s.kind === 'sido' ? '🏙️' : s.kind === 'district' ? '🗺️' : s.kind === 'place' ? '📍' : '🏷️';
      var sub = s.fix ? t('v4jFixTpl', s.label) : (s.sub || '');
      h += '<button type="button" role="option" class="v4j-dd-it' + (i === V4J.active ? ' on' : '') + '" data-v4j-sug="' + i + '" aria-selected="' + (i === V4J.active ? 'true' : 'false') + '">' +
        '<span class="v4j-dd-bd" aria-hidden="true">' + badge + '</span>' +
        '<span class="v4j-dd-tx"><b>' + esc(s.label) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' +
        '<span class="v4j-dd-go" aria-hidden="true">→</span></button>';
    });
    d.innerHTML = h; d.setAttribute('aria-label', t('v4jSug')); d.hidden = false; d.style.display = '';
    V4J.open = 'sug';
    V4J.openedAt = Date.now(); V4J.openY = window.pageYOffset || 0;
    v4jPlaceDd();
    var on = d.querySelector('.v4j-dd-it.on');
    if (on && on.scrollIntoView) { try { on.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }
  function v4jPickSug(s) {
    if (!s) return;
    var ctx = V4J.ctx;
    var hubInp = $('#hubSearchInput'), regInp = $('#searchInput');
    v4jAddRecent(s.kind === 'place' ? (s.q || s.label) : (s.kind === 'cat' ? s.q : s.label));
    if (s.kind === 'sido') {
      if (ctx === 'region' && s.id && s.id !== STATE.regionId) { v4jCloseDd(); openSido(s.id); return; }
      if (hubInp) hubInp.value = s.label;
      STATE.hub.q = s.label;
      v4jCloseDd();
      renderSidoGrid();
      hubSearchGo();
      return;
    }
    if (ctx === 'hub') {
      if (s.kind === 'district') {
        STATE.pendingDistrict = { sido: s.sido, did: s.did };
        if (hubInp) hubInp.value = s.label;
        STATE.hub.q = '';
        var clr = $('#hubSearchClear'); if (clr) clr.hidden = true;
        v4jCloseDd();
        openSido(s.sido);
        return;
      }
      return;
    }
    if (s.kind === 'district') {
      if (regInp) regInp.value = '';
      STATE.filters.q = ''; STATE.limit = 24;
      var clr2 = $('#searchClear'); if (clr2) clr2.hidden = true;
      v4jCloseDd();
      selectHubDistrict(s.did, false);
      return;
    }
    if (s.kind === 'cat') {
      if (regInp) regInp.value = '';
      STATE.filters.q = ''; STATE.limit = 24;
      var clr3 = $('#searchClear'); if (clr3) clr3.hidden = true;
      STATE.filters.cat = s.cat; STATE.filters.pet = false;
      v4jCloseDd();
      applyFilters(); renderCatTiles(); renderPetChip();
      return;
    }
    if (regInp) regInp.value = s.q || s.label;
    STATE.filters.q = s.q || s.label; STATE.limit = 24;
    var clr4 = $('#searchClear'); if (clr4) clr4.hidden = false;
    v4jCloseDd();
    applyFilters();
  }
  function v4jApplyRecent(q) {
    var ctx = V4J.ctx, inp = v4jActiveInput();
    if (!inp) return;
    inp.value = q;
    var items = v4jSuggest(q, ctx);
    if (items.length && (items[0].score >= 90 || v4jIsJamo(v4jNorm(q)))) { v4jPickSug(items[0]); return; }
    v4jCloseDd();
    v4jAddRecent(q);
    if (ctx === 'hub') { STATE.hub.q = inp.value; renderSidoGrid(); hubSearchGo(); return; }
    STATE.filters.q = inp.value; STATE.limit = 24;
    var clr = $('#searchClear'); if (clr) clr.hidden = false;
    applyFilters();
  }
  function v4jBindSearch() {
    function bind(inp, ctx) {
      if (!inp) return;
      inp.addEventListener('focus', function () {
        V4J.ctx = ctx; V4J.active = -1; V4J.clickUsed = false;
        if (V4J.noFocusOpenUntil && Date.now() < V4J.noFocusOpenUntil) return;
        if (!inp.value.trim()) setTimeout(function () { if (document.activeElement === inp) v4jOpenRecents(); }, 20);
        else setTimeout(function () { if (document.activeElement === inp) v4jOpenSug(inp.value); }, 20);
      });
      inp.addEventListener('click', function () {
        if (inp.value.trim()) { V4J.clickUsed = true; return; }
        V4J.ctx = ctx;
        if (V4J.open === 'recent') {
          // v4r: 이 탭의 focus가 연 직후의 첫 click은 그대로 두고, 열려 있는 빈 검색창을 다시 누를 때만 닫는다
          if (V4J.clickUsed) { v4jCloseRecents(true); return; }
          V4J.clickUsed = true; return;
        }
        V4J.clickUsed = true;
        setTimeout(function () { if (document.activeElement === inp && !inp.value.trim() && V4J.open !== 'recent') v4jOpenRecents(); }, 10);
      });
      inp.addEventListener('input', function () {
        V4J.ctx = ctx; V4J.active = -1;
        var q = inp.value.trim();
        if (!q) { V4J.items = []; setTimeout(function () { if (document.activeElement === inp && !inp.value.trim()) v4jOpenRecents(); }, 90); return; }
        setTimeout(function () { if (document.activeElement === inp && inp.value.trim() === q) v4jOpenSug(q); }, 90);
      });
    }
    bind($('#hubSearchInput'), 'hub');
    bind($('#searchInput'), 'region');
    window.addEventListener('scroll', v4jOnScroll, { passive: true });
    window.addEventListener('resize', v4jPlaceDd);
    document.addEventListener('focusin', function (ev) {
      if (!V4J.open) return;
      var inp2 = v4jActiveInput();
      if (ev.target !== inp2 && !(V4J.dd && V4J.dd.contains(ev.target))) v4jCloseDd();
    });
    document.addEventListener('keydown', function (ev) {
      var inp = ev.target;
      if (!inp || (inp.id !== 'hubSearchInput' && inp.id !== 'searchInput')) return;
      var q = inp.value.trim();
      if (ev.key === 'ArrowDown') {
        if (V4J.open === 'sug' && V4J.items.length) {
          ev.preventDefault(); ev.stopPropagation();
          V4J.active = V4J.active < 0 ? 0 : Math.min(V4J.items.length - 1, V4J.active + 1);
          v4jOpenSug(q);
        }
      } else if (ev.key === 'ArrowUp') {
        if (V4J.open === 'sug' && V4J.items.length && V4J.active >= 0) {
          ev.preventDefault(); ev.stopPropagation();
          V4J.active = V4J.active - 1;
          v4jOpenSug(q);
        }
      } else if (ev.key === 'Enter') {
        if (V4J.open === 'sug' && V4J.items.length) {
          var pickIdx = V4J.active >= 0 ? V4J.active : 0;
          if (V4J.items[pickIdx]) { ev.preventDefault(); ev.stopPropagation(); v4jPickSug(V4J.items[pickIdx]); return; }
        }
        if (q) v4jAddRecent(q);
        v4jCloseDd();
      } else if (ev.key === 'Escape') {
        ev.preventDefault(); ev.stopPropagation(); v4jCloseDd();
      }
    }, true);
    document.addEventListener('click', function (ev) {
      var tg = ev.target; if (!tg || !tg.closest) return;
      var si = tg.closest('[data-v4j-sug]');
      if (si) {
        ev.preventDefault(); ev.stopPropagation();
        var i = +si.getAttribute('data-v4j-sug');
        if (V4J.items[i]) v4jPickSug(V4J.items[i]);
        return;
      }
      var rc = tg.closest('[data-v4j-recent]');
      if (rc) { ev.preventDefault(); ev.stopPropagation(); v4jApplyRecent(rc.getAttribute('data-v4j-recent') || ''); return; }
      var rd = tg.closest('[data-v4j-recdel]');
      if (rd) { ev.preventDefault(); ev.stopPropagation(); v4jDelRecent(rd.getAttribute('data-v4j-recdel') || ''); v4jOpenRecents(); toast(t('v4jRecentRemoved')); return; }
      var ra = tg.closest('[data-v4j-recall]');
      if (ra) { ev.preventDefault(); ev.stopPropagation(); v4jClearRecent(); v4jOpenRecents(); toast(t('v4jRecentCleared')); return; }
      var rx = tg.closest('[data-v4j-recclose]');
      if (rx) { ev.preventDefault(); ev.stopPropagation(); v4jCloseRecents(true); return; }
      if (tg.closest('#hubSearchGo')) { var hi = $('#hubSearchInput'); if (hi) v4jAddRecent(hi.value); v4jCloseDd(); }
      if (tg.closest('#searchClear')) v4jCloseDd();
      if (V4J.open && !tg.closest('#v4jDd') && !tg.closest('#hubSearchBox') && !tg.closest('.search-row')) v4jCloseDd();
    }, true);
  }
  function v4jOnLang() { V4J.idx = null; V4J.idxKey = ''; v4jCloseDd(); }

  /* ── 데이터 출처 표기 · 사실 정보 / 편집자 추천 구분 ── */
  function v4jSrcBase(p) {
    var s = String((p && p.source) || '').trim();
    if (!s) return '';
    var m = /\(?\s*\d{4}\.\d{1,2}(?:\.\d{1,2})?\s*\)?\s*$/.exec(s);
    var base = m ? s.slice(0, m.index) : s;
    base = base.replace(/[\s·]+$/, '').trim();
    if (!base) return '';
    if (STATE.lang === 'ko') return base;
    var out = [];
    base.split(/\s*·\s*/).forEach(function (tok) {
      tok = tok.replace(/\s*\(.*?\)\s*/g, '').trim();
      if (!tok) return;
      var v;
      if (/google/i.test(tok)) v = 'Google Maps';
      else if (/kakao/i.test(tok)) v = 'Kakao Map';
      else if (/naver/i.test(tok)) v = 'Naver Place';
      else if (/openstreetmap/i.test(tok)) v = 'OpenStreetMap';
      else if (/위키/.test(tok)) v = t('v4jWiki');
      else if (/[\uAC00-\uD7A3]/.test(tok)) v = t('v4jSrcPublic');
      else v = tok;
      if (out.indexOf(v) < 0) out.push(v);
    });
    return out.join(' · ');
  }
  /* ═══════════ v4q: 반려견 동반 조건·출처 표기 (공개·공공데이터 확인일 2026.12.28) ═══════════ */
  function petRuleLabel(code) {
    var l = STATE.lang, c = String(code || '');
    var m = /^w(\d+)$/.exec(c);
    if (m) { var n = m[1]; return l === 'ko' ? n + 'kg 이하' : (l === 'en' ? 'Under ' + n + ' kg' : n + 'kg以下'); }
    var row = T['v4qPR_' + c];
    return row ? row[LIDX[l] || 0] : '';
  }
  function petCondText(p) {
    if (!p || !p.pet) return '';
    var l = STATE.lang;
    if (p.pnoteTr && p.pnoteTr[l]) return p.pnoteTr[l];
    if (l === 'ko' && p.pnote) return p.pnote;
    var parts = [], check = t('v4qPetCheck');
    if (p.petg === 'all') parts.push(t('v4qPetAll'));
    else if (p.petg === 'part') parts.push(t('v4qPetPart'));
    else parts.push(t('v4qPetFriendly'));
    var rules = p.petr || [];
    for (var i = 0; i < rules.length; i++) {
      var s = petRuleLabel(rules[i]);
      if (s && parts.indexOf(s) < 0) parts.push(s);
    }
    if (p.petg !== 'all' && parts.indexOf(check) < 0) parts.push(check);
    if (l === 'ko' && p.pn && parts.indexOf(p.pn) < 0) parts.push(p.pn);
    return parts.join(' · ');
  }
  function petSrcText(p) {
    if (!p || !p.pet) return '';
    var s = String(p.psrc || p.source || '').trim();
    if (!s) return '';
    if (STATE.lang === 'ko') return s;
    if (/식약처|식품의약품안전처/.test(s)) return 'MFDS (Ministry of Food and Drug Safety)';
    if (/문화정보원/.test(s)) return 'Korea Culture Information Service Agency';
    if (/관광공사/.test(s) && /야영장/.test(s)) return 'Korea Tourism Organization campground registry';
    if (/관광공사/.test(s)) return 'Korea Tourism Organization';
    if (/도시공원/.test(s)) return 'Standard City Park Data';
    if (/도로공사/.test(s)) return 'Korea Expressway Corporation';
    if (/지자체/.test(s)) return 'Local government open data';
    if (/강원관광재단|땡땡/.test(s)) return 'Gangwon Tourism Organization';
    if (/강원특별자치도/.test(s)) return 'Gangwon State';
    return t('v4jSrcPublic');
  }
  function petDateText(p) { return (p && (p.petd || p.verifiedAt)) || ''; }
  function petSrcLine(p) {
    if (!p || !p.pet) return '';
    var src = petSrcText(p), dt = petDateText(p), bits = [];
    if (src) bits.push(t('dSource') + ' ' + src);
    if (dt) bits.push(t('v4jChecked') + ' ' + dt);
    return bits.join(' · ');
  }
  function petCardHTML(p) {
    if (!p || !p.pet) return '';
    var sl = petSrcLine(p);
    var v4tb = window.__JD_V4T ? window.__JD_V4T.badgesHTML(p) : '';
    return '<p class="pcard-pet">' + v4tb + '<span class="v4q-pet-cond">🐶 ' + esc(petCondText(p)) + '</span>' +
      (sl ? '<span class="v4q-pet-src"> · ' + esc(sl) + '</span>' : '') + '</p>';
  }
  function v4jSrcLine(p) {
    if (!p) return '';
    var base = v4jSrcBase(p);
    var bits = [];
    if (base) bits.push(base);
    if (p.verifiedAt) bits.push(t('v4jChecked') + ' ' + p.verifiedAt);
    if (!bits.length) return '';
    return '📎 ' + t('dSource') + ': ' + bits.join(' · ');
  }
  function v4jFactLabelHTML() {
    return '<p class="v4j-flabel"><span class="v4j-tag-fact">' + esc(t('v4jFacts')) + '</span><span class="v4j-flabel-s">' + esc(t('v4jFactsSub')) + '</span></p>';
  }
  function v4jRecBadgeHTML() {
    return '<span class="v4j-rec"><span aria-hidden="true">✨</span> ' + esc(t('v4jEdPick')) + '</span>';
  }

  /* ═══════════ v4l: 사진 출처·라이선스 표기 — 위키미디어 공용 파일별 저작자·라이선스·원본 링크 ═══════════ */
  function loadCredits() {
    if (window.__JD_CREDITS && window.__JD_CREDITS.items) { STATE.credits = window.__JD_CREDITS.items; return Promise.resolve(STATE.credits); }
    if (STATE.credits) return Promise.resolve(STATE.credits);
    if (STATE._creditsPromise) return STATE._creditsPromise;
    STATE._creditsPromise = fetch('data/photo_credits.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('credits ' + r.status); return r.json(); })
      .then(function (j) { STATE.credits = (j && j.items) || {}; return STATE.credits; })
      .catch(function () { STATE.credits = STATE.credits || {}; return STATE.credits; });
    return STATE._creditsPromise;
  }
  function photoCredit(p) {
    if (!p || !STATE.credits) return null;
    var k = p.cr || p.img;   // 미니앱은 img 가 data URI라 원래 경로를 cr 에 보존
    return k ? (STATE.credits[k] || null) : null;
  }
  function v4lCreditLinks(c, full) {
    var a = esc(c.a || 'Wikimedia Commons');
    var licPlain = esc(c.l || '');
    var licHtml = c.u
      ? '<a class="v4l-cl" href="' + esc(c.u) + '" target="_blank" rel="noopener noreferrer">' + licPlain + '</a>'
      : '<span class="v4l-cl-t">' + licPlain + '</span>';
    var srcLink = c.p ? '<a class="v4l-cl" href="' + esc(c.p) + '" target="_blank" rel="noopener noreferrer">' + esc(t('v4lOriginal')) + ' ↗</a>' : '';
    if (full) {
      return '<span class="v4l-ci"><span class="v4l-ck">' + esc(t('v4lAuthor')) + '</span> ' +
        (c.p ? '<a class="v4l-cl" href="' + esc(c.p) + '" target="_blank" rel="noopener noreferrer">' + a + '</a>' : a) + '</span>' +
        '<span class="v4l-ci"><span class="v4l-ck">' + esc(t('v4lLicense')) + '</span> ' + licHtml + '</span>' +
        (srcLink ? '<span class="v4l-ci">' + srcLink + '</span>' : '') +
        '<span class="v4l-ci v4l-cm">' + esc(t('v4lModified')) + '</span>';
    }
    return (c.p ? '<a class="v4l-cl" href="' + esc(c.p) + '" target="_blank" rel="noopener noreferrer">' + a + '</a>' : a) +
      ' · ' + licHtml + (srcLink ? ' · ' + srcLink : '');
  }
  function v4lCreditHTML(p, mode) {
    var c = photoCredit(p); if (!c) return '';
    if (mode === 'detail') {
      return '<div class="detail-credit v4l-credit" data-credit="1" data-nofop="' + (c.n ? '1' : '0') + '">' +
        '<div class="v4l-credit-h"><span aria-hidden="true">📷</span> ' + esc(t('v4lPhotoCredit')) + ' · ' + esc(t('v4lCommons')) + '</div>' +
        '<div class="v4l-credit-b">' + v4lCreditLinks(c, true) + '</div></div>';
    }
    return '<p class="pcard-credit v4l-credit" data-credit="1" data-nofop="' + (c.n ? '1' : '0') + '">' +
      '<span class="v4l-ck"><span aria-hidden="true">📷</span> ' + esc(t('v4lPhoto')) + '</span> ' + v4lCreditLinks(c, false) + '</p>';
  }

  /* ── 일정 .ics (RFC 5545) + 카카오톡 공유 (navigator.share → 복사 폴백) ── */
  function v4jPad2(n) { return (n < 10 ? '0' : '') + n; }
  function v4jToday() { var d = new Date(); return d.getFullYear() + '-' + v4jPad2(d.getMonth() + 1) + '-' + v4jPad2(d.getDate()); }
  function v4jBaseDate() { return (window.__V4J_DATE__ && /^\d{4}-\d{2}-\d{2}$/.test(window.__V4J_DATE__)) ? window.__V4J_DATE__ : v4jToday(); }
  function v4jAddDays(ymd, n) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    if (!m) return v4jToday().replace(/-/g, '');
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + (n || 0)));
    return '' + d.getUTCFullYear() + v4jPad2(d.getUTCMonth() + 1) + v4jPad2(d.getUTCDate());
  }
  function v4jIcsEsc(s) {
    return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
  }
  function v4jUtf8Len(ch) {
    try { if (window.TextEncoder) return new TextEncoder().encode(ch).length; } catch (e) {}
    var c = ch.codePointAt ? ch.codePointAt(0) : ch.charCodeAt(0);
    return c < 0x80 ? 1 : (c < 0x800 ? 2 : (c < 0x10000 ? 3 : 4));
  }
  function v4jFold(line) {
    if (line.length <= 60 && /^[\x00-\x7f]*$/.test(line)) return line;
    var out = [], cur = '', bytes = 0, arr = Array.from ? Array.from(line) : line.split('');
    for (var i = 0; i < arr.length; i++) {
      var ch = arr[i];
      if (/[\r\n]/.test(ch)) continue;
      var b = v4jUtf8Len(ch);
      if (bytes + b > 75) { out.push(cur); cur = ' ' + ch; bytes = 1 + b; }
      else { cur += ch; bytes += b; }
    }
    if (cur) out.push(cur);
    return out.join('\r\n');
  }
  function v4jStamp() {
    var d = new Date();
    return '' + d.getUTCFullYear() + v4jPad2(d.getUTCMonth() + 1) + v4jPad2(d.getUTCDate()) + 'T' + v4jPad2(d.getUTCHours()) + v4jPad2(d.getUTCMinutes()) + v4jPad2(d.getUTCSeconds()) + 'Z';
  }
  function v4jItinStops() {
    var d = STATE.itinData; if (!d || !d.days || !d.days.length) return [];
    var out = [];
    d.days.forEach(function (day, di) {
      (day.stops || []).forEach(function (s) {
        if (!s || !s.p) return;
        out.push({ day: di, name: nameOf(s.p), p: s.p, start: Math.round(s.arrive), end: Math.round(s.depart), kind: catLabel(s.p.cat) + (s.kind === 'meal' ? ' · ' + t('itinLunch') : '') + ' · ' + t('v4jStopLabel'), addr: s.p.addr || '', lat: s.p.lat, lng: s.p.lng, id: s.p.id });
      });
    });
    return out;
  }
  function v4jRouteStops() {
    if (!STATE.route || STATE.route.length < 2) return [];
    var rd = STATE.routeData, legs = (rd && rd.legs) || [];
    var t0 = 9 * 60, out = [];
    for (var i = 0; i < STATE.route.length; i++) {
      var p = SIDO_PLACE(STATE.route[i]); if (!p) continue;
      var stay = 60, arrive = t0;
      out.push({ day: 0, name: nameOf(p), p: p, start: arrive, end: arrive + stay, kind: (p._hub ? (p.kind || '') : catLabel(p.cat || 'spot')) + ' · ' + t('v4jStopLabel'), addr: p.addr || '', lat: p.lat, lng: p.lng, id: p.id });
      var lg = legs[i];
      if (!lg && i < STATE.route.length - 1) {
        var q = SIDO_PLACE(STATE.route[i + 1]);
        if (q && p.lat != null && q.lat != null) { var e = legEstimates(haversine(p, q)); lg = rd && rd.mode === 'walk' ? { km: e.walkKm, min: e.walkMin } : (rd && rd.mode === 'bus' ? { km: e.busKm, min: e.busMin } : { km: e.carKm, min: e.carMin }); }
      }
      t0 = arrive + stay + (lg && lg.min ? lg.min : 30);
    }
    return out;
  }
  function v4jStops(kind) { return kind === 'route' ? v4jRouteStops() : v4jItinStops(); }
  function v4jBuildIcs(kind) {
    var stops = v4jStops(kind); if (!stops.length) return '';
    var base = v4jBaseDate();
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//JeongukDochak//v4u//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + v4jIcsEsc(t('v4jIcsCal', base)), 'X-WR-TIMEZONE:Asia/Seoul',
      'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE'];
    var stamp = v4jStamp(), n = 0;
    stops.forEach(function (s, i) {
      var st = Math.round(s.start), en = Math.round(s.end);
      if (!(en > st)) en = st + 60;
      var sh = Math.floor(st / 1440), sm = st - sh * 1440;
      var eh = Math.floor(en / 1440), em = en - eh * 1440;
      var sd = v4jAddDays(base, (s.day || 0) + sh) + 'T' + v4jPad2(Math.floor(sm / 60)) + v4jPad2(sm % 60) + '00';
      var ed = v4jAddDays(base, (s.day || 0) + eh) + 'T' + v4jPad2(Math.floor(em / 60)) + v4jPad2(em % 60) + '00';
      var p = s.p || {};
      var addr = s.addr || '';
      var loc = s.name + (addr ? ', ' + addr : '');
      var hasGeo = s.lat != null && s.lng != null && isFinite(Number(s.lat)) && isFinite(Number(s.lng));
      var desc = [];
      if (s.kind) desc.push(s.kind);
      desc.push(t('v4jIcsTitle'));
      if (hasGeo) desc.push('https://www.google.com/maps/search/?api=1&query=' + Number(s.lat) + ',' + Number(s.lng));
      lines.push('BEGIN:VEVENT');
      lines.push('UID:jd4j-' + base.replace(/-/g, '') + '-' + (n++) + '-' + i + '@jeonguk-dochak');
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;TZID=Asia/Seoul:' + sd);
      lines.push('DTEND;TZID=Asia/Seoul:' + ed);
      lines.push('SUMMARY:' + v4jIcsEsc(s.name));
      if (loc) lines.push('LOCATION:' + v4jIcsEsc(loc));
      if (hasGeo) lines.push('GEO:' + Number(s.lat).toFixed(5) + ';' + Number(s.lng).toFixed(5));
      lines.push('DESCRIPTION:' + v4jIcsEsc(desc.join('\n')));
      if (s.id && !p._hub) lines.push('URL:' + SITE_URL + '?sido=' + encodeURIComponent(STATE.regionId || '') + '&place=' + encodeURIComponent(s.id));
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(v4jFold).join('\r\n') + '\r\n';
  }
  function v4jDownloadIcs(kind) {
    var ics = v4jBuildIcs(kind);
    if (!ics) { toast(t('v4jIcsEmpty')); return false; }
    window.__v4jLastIcs = ics;
    try {
      var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'jeonguk-dochak-' + (STATE.regionId || 'trip') + '-' + v4jBaseDate().replace(/-/g, '') + '.ics';
      a.style.display = 'none'; a.setAttribute('data-v4j-dl', '1');
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { a.parentNode && a.parentNode.removeChild(a); URL.revokeObjectURL(url); } catch (e) {} }, 1800);
    } catch (e2) { toast(t('v4jIcsFail')); return false; }
    toast(t('v4jIcsSaved'));
    return true;
  }
  function v4jShareText(kind) {
    var stops = v4jStops(kind); if (!stops.length) return '';
    var base = v4jBaseDate();
    var head = '🧭 ' + t('v4jIcsTitle') + ' · ' + base;
    if (kind === 'route' && STATE.routeData) {
      var rd = STATE.routeData;
      head += ' · ' + tmodePlain(rd.mode || tmodeNow()) + ' ' + rd.km.toFixed(1) + 'km · ' + durTxt(rd.min);
    }
    var lines = [head];
    var hasDays = stops.some(function (x) { return (x.day || 0) > 0; });
    stops.forEach(function (s) {
      var dayP = hasDays ? ('DAY ' + ((s.day || 0) + 1) + ' ') : '';
      lines.push(dayP + hhmm(Math.round(s.start)) + ' ' + s.name);
    });
    lines.push(SITE_URL + (STATE.regionId ? '?sido=' + encodeURIComponent(STATE.regionId) : ''));
    return lines.join('\n');
  }
  function v4jFallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      return ok;
    } catch (e2) { return false; }
  }
  function v4jShareByCopy(text) {
    function done(ok) { toast(ok ? t('v4jShareCopied') : t('v4jShareCopyFail')); }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(v4jFallbackCopy(text)); });
        return;
      }
    } catch (e) {}
    done(v4jFallbackCopy(text));
  }
  function v4jShare(kind) {
    var text = v4jShareText(kind);
    if (!text) { toast(t('v4jIcsEmpty')); return ''; }
    window.__v4jLastShare = text;
    if (navigator.share) {
      try {
        var pr = navigator.share({ title: t('v4jIcsTitle'), text: text });
        if (pr && pr.catch) pr.catch(function (err) {
          if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) return;
          v4jShareByCopy(text);
        });
        return text;
      } catch (e) {}
    }
    v4jShareByCopy(text);
    return text;
  }
  function v4jShareBtns(kind) {
    return '<button class="btn ghost sm js-v4j-ics" type="button" data-kind="' + kind + '">' + esc(t('v4jIcsBtn')) + '</button>' +
      '<button class="btn ghost sm js-v4j-share" type="button" data-kind="' + kind + '">' + esc(t('v4jShareBtn')) + '</button>';
  }
  function v4jBindShare() {
    document.addEventListener('click', function (ev) {
      var tg = ev.target; if (!tg || !tg.closest) return;
      var a = tg.closest('.js-v4j-ics');
      if (a) { ev.preventDefault(); v4jDownloadIcs(a.getAttribute('data-kind') || 'itin'); return; }
      var b = tg.closest('.js-v4j-share');
      if (b) { ev.preventDefault(); v4jShare(b.getAttribute('data-kind') || 'itin'); return; }
    });
  }
  function v4jBind() {
    try { v4jBindSearch(); } catch (e1) {}
    try { v4jBindShare(); } catch (e2) {}
  }

  /* ═══════════ v4n: 회원 로그인 · 방문자 커뮤니티 · 분실물 · 정보 오류 제보 · 일정 저장 (Supabase jk_*) ═══════════
     - 강원도착 v49 계열(Supabase 회원/커뮤니티/분실물/제보/저장) 기능을 전국도착 구조에 맞춰 이식.
     - 데이터는 같은 Supabase 프로젝트의 jk_* 테이블/뷰(강원도착과 격리), 계정은 auth.users·profiles 공유.
     - Supabase JS SDK 대신 경량 REST(fetch) 클라이언트 — 미니앱 용량 절약 + 오프라인에서는 안내와 함께 안전 폴백. */
  var V4N_SB = 'https://qbgoifxacvricbonvoig.supabase.co';
  var V4N_KEY = 'sb_publishable_jafD5sY4rOoqDQFog45hzA_xPyI5biZ';
  var V4N_CATS = ['후기', '질문', '동행', '꿀팁', '자유'];
  var V4N_CATKEY = { '후기': 'v4nCatReview', '질문': 'v4nCatQ', '동행': 'v4nCatMeet', '꿀팁': 'v4nCatTip', '자유': 'v4nCatFree' };
  var V4N_RCATS = [['hours', 'v4nCatHours'], ['fee', 'v4nCatFee'], ['parking', 'v4nCatParking'], ['transit', 'v4nCatTransit'], ['pet', 'v4nCatPet'], ['address', 'v4nCatAddress'], ['closed', 'v4nCatClosed'], ['other', 'v4nCatOther']];
  var V4N_RCATKEY = {};
  V4N_RCATS.forEach(function (x) { V4N_RCATKEY[x[0]] = x[1]; });
  var V4N_SIDOS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
  var V4N_CD = { comment: 10000, post: 30000, report: 30000 };
  var V4N_CDKEY = { comment: 'jd.v4n.cd.comment', post: 'jd.v4n.cd.post', report: 'jd.v4n.cd.report' };
  var V4N_MODALS = ['v4nAuthModal', 'v4nWriteModal', 'v4nDetailModal', 'v4nReportModal', 'v4nMyReportsModal', 'v4nSavedModal'];
  var V4N = {
    sess: null, user: null, profile: null, keep: LS.get('jd.v4n.keep.v1', true) !== false, authMode: 'login',
    tab: 'comm', offline: false, busy: {}, delConfirm: '', pendingSave: null, ov: {}, recReturn: null,
    detail: null, comments: [], cState: '', write: null,
    report: { pid: '', cat: 'hours', after: '' },
    likes: {}, likeBusy: {}, likeCd: {},
    comm: { sido: '전체', cat: '전체', q: '', on: false, loading: false, err: '', list: [] },
    lost: { kind: '전체', status: '전체', sido: '전체', on: false, loading: false, err: '', list: [] },
    my: { on: false, loading: false, err: '', list: [] },
    adm: { on: false, loading: false, err: '', list: [], filter: 'pending', loaded: 0, del: '' },
    saved: { on: false, loading: false, err: '', list: [], editing: '', deleting: '' }
  };

  function v4nEl(id) { return document.getElementById(id); }
  function v4nSidoLabel(s) {
    if (s === '전체') return t('v4nAll');
    if (STATE.lang === 'ko') return s;
    var a = STATE.sidos.filter(function (x) { return x.short === s; })[0];
    return a ? (a[STATE.lang] || a.short) : s;
  }
  function v4nCatLabel(c) { return t(V4N_CATKEY[c] || 'v4nCatFree'); }
  function v4nRcatLabel(c) { return t(V4N_RCATKEY[c] || 'v4nCatOther'); }
  function v4nFmtDate(s) {
    if (!s) return '';
    var d = new Date(s);
    if (isNaN(d.getTime())) return String(s).slice(0, 10).replace(/-/g, '.');
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate());
  }
  function v4nCut(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; }
  function v4nNick() {
    if (V4N.profile && V4N.profile.nickname) return V4N.profile.nickname;
    var u = V4N.user; if (!u) return '';
    var m = u.user_metadata || {};
    return m.nickname || String(u.email || '').split('@')[0];
  }
  function v4nUid() { return V4N.user ? V4N.user.id : ''; }
  function v4nIsAdmin() { return !!(V4N.profile && V4N.profile.role === 'admin'); }
  function v4nIsMine(aid) { return !!(V4N.user && aid === V4N.user.id); }
  function v4nValidEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim()); }

  /* ── 세션 저장소 (로그인 상태 유지: localStorage / 해제: sessionStorage) ── */
  function v4nStoreSet(s) {
    try {
      if (V4N.keep) { LS.set('jd.v4n.sess.v1', s); sessionStorage.removeItem('jd.v4n.sess.v1'); }
      else { sessionStorage.setItem('jd.v4n.sess.v1', JSON.stringify(s)); LS.del('jd.v4n.sess.v1'); }
    } catch (e) {}
  }
  function v4nStoreClear() { try { LS.del('jd.v4n.sess.v1'); sessionStorage.removeItem('jd.v4n.sess.v1'); } catch (e) {} }
  function v4nReadSess() {
    var s = null;
    try { s = LS.get('jd.v4n.sess.v1', null); } catch (e) {}
    if (!s || !s.access_token) { try { var raw = sessionStorage.getItem('jd.v4n.sess.v1'); s = raw ? JSON.parse(raw) : null; } catch (e2) { s = null; } }
    if (s && s.access_token) { V4N.sess = s; V4N.user = s.user || null; return s; }
    return null;
  }
  function v4nSaveSess(d) {
    if (!d || !d.access_token) return null;
    var prev = V4N.sess || {};
    var s = {
      access_token: d.access_token, refresh_token: d.refresh_token || prev.refresh_token || '',
      expires_at: Math.floor(Date.now() / 1000) + (Number(d.expires_in) || 3600),
      user: d.user || prev.user || null
    };
    V4N.sess = s; V4N.user = s.user; v4nStoreSet(s);
    return s;
  }

  function v4nRefreshProfile() {
    if (!V4N.user) { V4N.profile = null; return Promise.resolve(); }
    return v4nRest('GET', 'profiles?select=id,nickname,role&id=eq.' + encodeURIComponent(V4N.user.id)).then(function (r) {
      var row = r && r.data && r.data[0];
      if (row) V4N.profile = row;
      else { var m = V4N.user.user_metadata || {}; V4N.profile = { id: V4N.user.id, nickname: m.nickname || String(V4N.user.email || '').split('@')[0], role: 'user' }; }
    }).catch(function () {
      if (!V4N.profile) { var m2 = V4N.user.user_metadata || {}; V4N.profile = { id: V4N.user.id, nickname: m2.nickname || String(V4N.user.email || '').split('@')[0], role: 'user' }; }
    });
  }

  /* ── Supabase 경량 REST/fetch 클라이언트 ── */
  function v4nFetch(path, opt) {
    opt = opt || {};
    if (!window.fetch) return Promise.reject({ offline: true });
    var h = { 'apikey': V4N_KEY, 'Accept': 'application/json' };
    if (opt.token) h['Authorization'] = 'Bearer ' + opt.token;
    var body;
    if (opt.body !== undefined && opt.body !== null) { h['Content-Type'] = 'application/json'; body = JSON.stringify(opt.body); }
    if (opt.prefer) h['Prefer'] = opt.prefer;
    return fetch(V4N_SB + path, { method: opt.method || 'GET', headers: h, body: body, cache: 'no-store' }).then(function (r) {
      return r.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
        return { status: r.status, ok: r.ok, data: data };
      });
    }).catch(function () { throw { offline: true }; });
  }
  function v4nRefreshToken() {
    var s = V4N.sess;
    if (!s) return Promise.resolve(null);
    if (s.expires_at && Date.now() / 1000 < s.expires_at - 40) return Promise.resolve(s.access_token);
    if (!s.refresh_token) return Promise.resolve(s.access_token);
    return v4nFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } }).then(function (r) {
      if (r.ok && r.data && r.data.access_token) { v4nSaveSess(r.data); return r.data.access_token; }
      v4nLocalSignOut();
      return null;
    }).catch(function () { return s.access_token; });
  }
  function v4nRest(method, path, body, prefer) {
    return v4nRefreshToken().then(function (tok) {
      return v4nFetch('/rest/v1/' + path, { method: method, body: body, token: tok || null, prefer: prefer });
    });
  }
  function v4nAuth(path, method, body) { return v4nFetch(path, { method: method || 'POST', body: body }); }

  function v4nErrKey(res) {
    var d = res && res.data, msg = '';
    if (d) msg = typeof d === 'string' ? d : String(d.message || d.msg || d.error_description || d.error || '');
    if (/rate_limited/i.test(msg)) return 'v4nCooldownGeneric';
    if ((res && res.status === 409) || /duplicate key|23505/i.test(msg)) return 'v4nDupReport';
    if (/row-level security|permission denied|login required|admin only/i.test(msg) || (res && (res.status === 401 || res.status === 403))) return 'v4nNoPerm';
    return 'v4nErrSave';
  }
  function v4nErrToast(e) { toast(t(e && e.offline ? 'v4nOffline' : v4nErrKey(e))); }
  function v4nAuthErrMsg(err) {
    var m = String((err && (err.message || err.msg || err.error_description)) || err || '');
    var c = String((err && (err.error_code || err.code)) || '');
    var all = m + ' ' + c;
    if (/invalid login credentials|invalid_credentials/i.test(all)) return t('v4nMsgBadCred');
    if (/email not confirmed/i.test(all)) return t('v4nMsgNotConfirmed');
    if (/already registered|user_already_exists|already been registered/i.test(all)) return t('v4nMsgExists');
    if (/password should be|weak_password/i.test(all)) return t('v4nMsgPwLen');
    if (/rate limit|too many|over_email|over_request/i.test(all)) return t('v4nMsgRate');
    if (/unable to validate email|invalid email/i.test(all)) return t('v4nMsgEmailBad');
    return t('v4nErrSave');
  }

  /* ── 쿨다운 · 허니팟 · 전송 중 잠금 (v4n: 댓글 10초 · 글/분실물/제보 30초) ── */
  function v4nCdLeft(kind) {
    var key = V4N_CDKEY[kind]; if (!key) return 0;
    var t0 = Number(LS.get(key, 0)) || 0;
    var left = t0 + V4N_CD[kind] - Date.now();
    return left > 0 ? Math.ceil(left / 1000) : 0;
  }
  function v4nCdMark(kind) { if (V4N_CDKEY[kind]) LS.set(V4N_CDKEY[kind], Date.now()); }
  function v4nCdBlock(kind, msgEl) {
    var left = v4nCdLeft(kind);
    if (left > 0) { var m = t('v4nCooldown', left); if (msgEl) { msgEl.textContent = m; msgEl.classList.add('is-err'); } toast(m); return true; }
    return false;
  }
  function v4nHoneypot(form) { if (!form) return false; var hp = form.querySelector('.v4n-hp input'); return !!(hp && String(hp.value || '').trim()); }
  function v4nLock(key, on) {
    V4N.busy[key] = !!on;
    var b = v4nEl('v4nWriteSave') || v4nEl('v4nRepSend') || v4nEl('v4nCSend');
    if (b && on) b.disabled = true;
    if (b && !on) b.disabled = false;
  }

  /* ── 로그인 바 ── */
  function v4nRenderAuthBar() {
    var tx = v4nEl('v4nAuthTx'), btns = v4nEl('v4nAuthBtns');
    if (!tx || !btns) return;
    if (V4N.user) {
      tx.innerHTML = '<span>' + esc(t('v4nAuthLogged', v4nNick())) + '</span>' + (v4nIsAdmin() ? ' <span class="v4n-badge">' + esc(t('v4nAdminBadge')) + '</span>' : '');
      btns.innerHTML = '<button type="button" class="btn ghost sm" data-v4n-act="nick">' + esc(t('v4nNickTitle')) + '</button>' +
        '<button type="button" class="btn ghost sm" data-v4n-act="logout">' + esc(t('v4nLogout')) + '</button>';
    } else {
      tx.textContent = t('v4nAuthPrompt');
      btns.innerHTML = '<button type="button" class="btn cta sm" data-v4n-act="login">' + esc(t('v4nLoginSignup')) + '</button>';
    }
    var ub = v4nEl('v4nUserBtn');
    if (ub) {
      ub.textContent = V4N.user ? '👤' : '👤';
      ub.setAttribute('aria-pressed', V4N.user ? 'true' : 'false');
      var lb = V4N.user ? t('v4nAuthLogged', v4nNick()) : t('v4nLogin');
      ub.setAttribute('aria-label', lb); ub.title = lb;
    }
  }

  /* ── 커뮤니티·분실물 목록 ── */
  function v4nChip(group, val, on, label) {
    return '<button type="button" class="v4n-chip" aria-pressed="' + (on ? 'true' : 'false') + '" data-v4n-chip="' + esc(group) + ':' + esc(val) + '">' + esc(label) + '</button>';
  }
  function v4nRenderChips() {
    var e = v4nEl('v4nCommSido');
    if (e) e.innerHTML = ['전체'].concat(V4N_SIDOS).map(function (s) { return v4nChip('cs', s, V4N.comm.sido === s, v4nSidoLabel(s)); }).join('');
    e = v4nEl('v4nCommCat');
    if (e) e.innerHTML = ['전체'].concat(V4N_CATS).map(function (c) { return v4nChip('cc', c, V4N.comm.cat === c, c === '전체' ? t('v4nAll') : v4nCatLabel(c)); }).join('');
    e = v4nEl('v4nLostKind');
    if (e) e.innerHTML = v4nChip('lk', '전체', V4N.lost.kind === '전체', t('v4nAll')) + v4nChip('lk', 'lost', V4N.lost.kind === 'lost', t('v4nLost')) + v4nChip('lk', 'found', V4N.lost.kind === 'found', t('v4nFound'));
    e = v4nEl('v4nLostStatus');
    if (e) e.innerHTML = v4nChip('ls', '전체', V4N.lost.status === '전체', t('v4nAll')) + v4nChip('ls', 'open', V4N.lost.status === 'open', t('v4nOpen')) + v4nChip('ls', 'resolved', V4N.lost.status === 'resolved', t('v4nResolved'));
    e = v4nEl('v4nLostSido');
    if (e) e.innerHTML = ['전체'].concat(V4N_SIDOS).map(function (s) { return v4nChip('lys', s, V4N.lost.sido === s, v4nSidoLabel(s)); }).join('');
  }
  function v4nFillSelects() {
    var opts = '<option value="전체">' + esc(t('v4nAll')) + '</option>' + V4N_SIDOS.map(function (s) { return '<option value="' + esc(s) + '">' + esc(v4nSidoLabel(s)) + '</option>'; }).join('');
    ['v4nWSido', 'v4nWLostSido'].forEach(function (id) {
      var el = v4nEl(id); if (!el) return;
      var v = el.value || '전체'; el.innerHTML = opts; el.value = v;
    });
    var ct = v4nEl('v4nWCat');
    if (ct) { var v3 = ct.value || '자유'; ct.innerHTML = V4N_CATS.map(function (c) { return '<option value="' + esc(c) + '">' + esc(v4nCatLabel(c)) + '</option>'; }).join(''); ct.value = v3; }
  }
  function v4nLoadingHTML() { return '<p class="v4n-status" data-v4n-state="loading">' + esc(t('loading')) + '</p>'; }
  function v4nErrHTML(kind, retryAct) {
    return '<div class="v4n-err" data-v4n-state="error"><span>' + esc(t(kind)) + '</span><button type="button" class="btn ghost sm" data-v4n-act="' + esc(retryAct) + '">' + esc(t('retry')) + '</button></div>';
  }
  function v4nStateErr(e) { return e && e.offline ? 'v4nOffline' : 'v4nErrLoad'; }

  /* ── v4o: 운영자 공식 글 배지 · 글 좋아요 (jk_post_reactions kind=like · jk_posts.like_count) ── */
  function v4nOfficialTagHTML() {
    return '<span class="v4n-tag v4n-tag-off" data-v4n-official="1" title="' + esc(t('v4nOfficialAria')) + '">✅ ' + esc(t('v4nOfficial')) + '</span>';
  }
  function v4nLikeBtnHTML(pid, cnt, big) {
    var on = !!V4N.likes[pid], busy = !!V4N.likeBusy[pid];
    var n = Math.max(0, Number(cnt) || 0);
    return '<button type="button" class="v4n-like' + (big ? ' v4n-like-lg' : '') + (on ? ' is-on' : '') + '" data-v4n-like="' + esc(pid) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(t('v4nLikeAria', n)) + '"' + (busy ? ' disabled aria-busy="true"' : '') + '>' +
      '<span class="v4n-like-ic" aria-hidden="true">👍</span>' + (big ? ' <span class="v4n-like-t">' + esc(t('v4nLike')) + '</span>' : '') + ' <b class="v4n-like-n">' + n + '</b></button>';
  }
  function v4nRerenderLikeUI() {
    if (V4N.comm.on) v4nRenderComm();
    if (V4N.detail && V4N.detail.type === 'comm') {
      var b = v4nEl('v4nDetailBody');
      if (b && !(v4nEl('v4nDetailModal') || {}).hidden) v4nRenderDetail();
    }
  }
  function v4nLoadLikes() {
    if (!V4N.user) { V4N.likes = {}; return Promise.resolve(); }
    var uid = v4nUid();
    return v4nRest('GET', 'jk_post_reactions?select=post_id,kind&user_id=eq.' + encodeURIComponent(uid) + '&kind=eq.like&limit=1000').then(function (r) {
      if (!r.ok || !Array.isArray(r.data)) return;
      var m = {};
      r.data.forEach(function (x) { if (x && x.post_id) m[x.post_id] = 1; });
      V4N.likes = m;
      v4nRerenderLikeUI();
    }).catch(function () {});
  }
  function v4nToggleLike(pid) {
    if (!pid) return;
    if (!V4N.user) { toast(t('v4nLikeLogin')); v4nOpenAuth('login'); return; }
    if (V4N.likeBusy[pid]) { toast(t('v4nSending')); return; }
    if (V4N.likeCd[pid] && Date.now() - V4N.likeCd[pid] < 500) { toast(t('v4nLikeCd')); return; }
    var p = v4nFindPost('comm', pid);
    if (!p) return;
    var on = !!V4N.likes[pid], uid = v4nUid();
    V4N.likeBusy[pid] = true; v4nRerenderLikeUI();
    var q = on
      ? v4nRest('DELETE', 'jk_post_reactions?post_id=eq.' + encodeURIComponent(pid) + '&user_id=eq.' + encodeURIComponent(uid) + '&kind=eq.like', null, 'return=representation')
      : v4nRest('POST', 'jk_post_reactions?select=post_id', { post_id: pid, user_id: uid, kind: 'like' }, 'return=representation');
    q.then(function (r) {
      var dup = !on && r.status === 409;
      if (!r.ok && !dup) { V4N.likeBusy[pid] = false; v4nRerenderLikeUI(); toast(t(v4nErrKey(r))); return null; }
      if (dup) V4N.likes[pid] = 1; else if (on) delete V4N.likes[pid]; else V4N.likes[pid] = 1;
      V4N.likeCd[pid] = Date.now();
      var delta = on ? -1 : (dup ? 0 : 1);
      return v4nRest('GET', 'jk_posts?select=id,like_count&id=eq.' + encodeURIComponent(pid)).then(function (r2) {
        var row = r2 && r2.data && r2.data[0];
        if (row && typeof row.like_count === 'number') p.like_count = row.like_count;
        else p.like_count = Math.max(0, (Number(p.like_count) || 0) + delta);
      }).catch(function () { p.like_count = Math.max(0, (Number(p.like_count) || 0) + delta); }).then(function () {
        V4N.likeBusy[pid] = false; v4nRerenderLikeUI();
        toast(t(on ? 'v4nLikeOff' : 'v4nLikeOk'));
      });
    }).catch(function (e) {
      V4N.likeBusy[pid] = false; v4nRerenderLikeUI(); v4nErrToast(e);
    });
  }
  function v4nLoadComm() {
    V4N.comm.on = true; V4N.comm.loading = true; V4N.comm.err = ''; v4nRenderComm();
    return v4nRest('GET', 'jk_posts?select=id,author_id,author_nick,sido,category,title,body,hidden,official,like_count,created_at,updated_at&order=official.desc,created_at.desc&limit=200').then(function (r) {
      V4N.comm.loading = false;
      if (!r.ok || r.error) V4N.comm.err = v4nErrKey(r); else V4N.comm.list = (Array.isArray(r.data) ? r.data : []);
      v4nRenderComm();
      if (V4N.user) v4nLoadLikes();
    }).catch(function (e) { V4N.comm.loading = false; V4N.comm.err = v4nStateErr(e); v4nRenderComm(); });
  }
  function v4nLoadLost() {
    V4N.lost.on = true; V4N.lost.loading = true; V4N.lost.err = ''; v4nRenderLost();
    return v4nRest('GET', 'jk_lost_items?select=id,author_id,author_nick,kind,status,sido,place,item_name,event_date,description,contact_hint,hidden,created_at,updated_at&order=created_at.desc&limit=200').then(function (r) {
      V4N.lost.loading = false;
      if (!r.ok) V4N.lost.err = v4nErrKey(r); else V4N.lost.list = (Array.isArray(r.data) ? r.data : []);
      v4nRenderLost();
    }).catch(function (e) { V4N.lost.loading = false; V4N.lost.err = v4nStateErr(e); v4nRenderLost(); });
  }
  function v4nCommFiltered() {
    var f = V4N.comm, q = String(f.q || '').trim().toLowerCase();
    return (f.list || []).filter(function (p) {
      if (f.sido !== '전체' && p.sido !== f.sido) return false;
      if (f.cat !== '전체' && p.category !== f.cat) return false;
      if (q && (String(p.title) + ' ' + String(p.body) + ' ' + String(p.author_nick)).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function v4nRenderComm() {
    var st = v4nEl('v4nCommStatus'), list = v4nEl('v4nCommList'); if (!list) return;
    if (st) st.textContent = V4N.comm.loading && V4N.comm.list.length ? t('loading') : '';
    if (V4N.comm.err) { list.setAttribute('data-v4n-state', 'error'); list.innerHTML = v4nErrHTML(V4N.comm.err, 'retrycomm'); return; }
    if (V4N.comm.loading && !V4N.comm.list.length) { list.setAttribute('data-v4n-state', 'loading'); list.innerHTML = v4nLoadingHTML(); return; }
    var arr = v4nCommFiltered();
    if (!arr.length) {
      list.setAttribute('data-v4n-state', 'empty');
      list.innerHTML = '<p class="v4n-empty">' + esc(t(V4N.comm.list.length ? 'v4nEmptyCommFilter' : 'v4nEmptyComm')) + '</p>';
      return;
    }
    list.setAttribute('data-v4n-state', 'ok');
    list.innerHTML = arr.map(function (p) {
      return '<div class="v4n-card" role="button" tabindex="0" data-v4n-open="comm:' + esc(p.id) + '" aria-label="' + esc(p.title) + '">' +
        '<span class="v4n-card-hd">' + (p.official ? v4nOfficialTagHTML() : '') + '<span class="v4n-tag v4n-tag-cat">' + esc(v4nCatLabel(p.category)) + '</span>' +
        '<span class="v4n-tag">' + esc(v4nSidoLabel(p.sido)) + '</span>' +
        (p.hidden ? '<span class="v4n-tag v4n-tag-hid">' + esc(t('v4nHidden')) + '</span>' : '') + '</span>' +
        '<span class="v4n-card-t">' + esc(p.title) + '</span>' +
        '<span class="v4n-card-b">' + esc(v4nCut(p.body, 90)) + '</span>' +
        '<span class="v4n-card-ft"><span class="v4n-card-m">' + esc(p.author_nick) + ' · ' + esc(v4nFmtDate(p.created_at)) + '</span>' + v4nLikeBtnHTML(p.id, p.like_count, false) + '</span></div>';
    }).join('');
  }
  function v4nLostFiltered() {
    var f = V4N.lost;
    return (f.list || []).filter(function (p) {
      if (f.kind !== '전체' && p.kind !== f.kind) return false;
      if (f.status !== '전체' && p.status !== f.status) return false;
      if (f.sido !== '전체' && p.sido !== f.sido) return false;
      return true;
    });
  }
  function v4nKindLabel(k) { return t(k === 'found' ? 'v4nFound' : 'v4nLost'); }
  function v4nLostState(p) { return p.status === 'resolved' ? t('v4nResolved') : (p.kind === 'lost' ? t('v4nOpen') : t('v4nOpen')); }
  function v4nRenderLost() {
    var st = v4nEl('v4nLostStatusTx'), list = v4nEl('v4nLostList'); if (!list) return;
    if (st) st.textContent = V4N.lost.loading && V4N.lost.list.length ? t('loading') : '';
    if (V4N.lost.err) { list.setAttribute('data-v4n-state', 'error'); list.innerHTML = v4nErrHTML(V4N.lost.err, 'retrylost'); return; }
    if (V4N.lost.loading && !V4N.lost.list.length) { list.setAttribute('data-v4n-state', 'loading'); list.innerHTML = v4nLoadingHTML(); return; }
    var arr = v4nLostFiltered();
    if (!arr.length) { list.setAttribute('data-v4n-state', 'empty'); list.innerHTML = '<p class="v4n-empty">' + esc(t(V4N.lost.list.length ? 'v4nEmptyLostFilter' : 'v4nEmptyLost')) + '</p>'; return; }
    list.setAttribute('data-v4n-state', 'ok');
    list.innerHTML = arr.map(function (p) {
      return '<button type="button" class="v4n-card" data-v4n-open="lost:' + esc(p.id) + '">' +
        '<span class="v4n-card-hd"><span class="v4n-tag ' + (p.kind === 'lost' ? 'v4n-tag-lost' : 'v4n-tag-found') + '">' + esc(v4nKindLabel(p.kind)) + '</span>' +
        '<span class="v4n-tag ' + (p.status === 'resolved' ? 'v4n-tag-done' : 'v4n-tag-open') + '">' + esc(v4nLostState(p)) + '</span>' +
        '<span class="v4n-tag">' + esc(v4nSidoLabel(p.sido)) + '</span>' +
        (p.hidden ? '<span class="v4n-tag v4n-tag-hid">' + esc(t('v4nHidden')) + '</span>' : '') + '</span>' +
        '<span class="v4n-card-t">' + esc(p.item_name) + '</span>' +
        '<span class="v4n-card-b">' + esc([p.place, p.event_date ? String(p.event_date).replace(/-/g, '.') : ''].filter(Boolean).join(' · ') || v4nCut(p.description, 80)) + '</span>' +
        '<span class="v4n-card-m">' + esc(p.author_nick) + ' · ' + esc(v4nFmtDate(p.created_at)) + '</span></button>';
    }).join('');
  }
  function v4nSwitchTab(tab) {
    V4N.tab = tab === 'lost' ? 'lost' : 'comm';
    var onC = V4N.tab === 'comm';
    [['v4nTabComm', onC], ['v4nTabLost', !onC]].forEach(function (x) {
      var b = v4nEl(x[0]); if (!b) return;
      b.classList.toggle('is-active', x[1]); b.setAttribute('aria-selected', x[1] ? 'true' : 'false'); b.tabIndex = x[1] ? 0 : -1;
    });
    var pc = v4nEl('v4nPaneComm'), pl = v4nEl('v4nPaneLost');
    if (pc) pc.hidden = !onC;
    if (pl) pl.hidden = onC;
    if (onC && !V4N.comm.on) v4nLoadComm();
    if (!onC && !V4N.lost.on) v4nLoadLost();
  }
  function v4nScrollSec() {
    var sec = v4nEl('v4nCommSec'); if (!sec) return;
    try { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { try { sec.scrollIntoView(); } catch (e2) {} }
  }
  function v4nGoSection(tab, sido) {
    if (STATE.regionId) backToHub();
    v4nSwitchTab(tab || 'comm');
    if (sido) {
      if (tab === 'lost') V4N.lost.sido = sido; else V4N.comm.sido = sido;
      v4nRenderChips(); v4nRenderComm(); v4nRenderLost();
    }
    closeAllV4nModalsExcept(null);
    v4nScrollSec(); setTimeout(v4nScrollSec, 180);
  }
  function closeAllV4nModalsExcept(keep) {
    V4N_MODALS.forEach(function (id) { if (id !== keep) { var m = v4nEl(id); if (m && !m.hidden) hideModal(id); } });
  }

  /* ── 로그인·회원가입·비밀번호 재설정 모달 ── */
  function v4nAuthMsg(text, isErr) {
    var e = v4nEl('v4nAuthMsg'); if (!e) return;
    e.textContent = text || ''; e.classList.toggle('is-err', !!isErr);
  }
  function v4nSetAuthMode(mode) {
    V4N.authMode = mode;
    var lf = v4nEl('v4nLoginForm'), sf = v4nEl('v4nSignupForm'), pf = v4nEl('v4nProfileForm'), rf = v4nEl('v4nRecForm'), mw = v4nEl('v4nAuthModes');
    if (lf) lf.hidden = mode !== 'login';
    if (sf) sf.hidden = mode !== 'signup';
    if (pf) pf.hidden = mode !== 'profile';
    if (rf) rf.hidden = mode !== 'recovery';
    if (mw) mw.hidden = mode === 'profile' || mode === 'recovery';
    var ml = v4nEl('v4nModeLogin'), ms = v4nEl('v4nModeSignup');
    if (ml) { ml.classList.toggle('is-active', mode === 'login'); ml.setAttribute('aria-selected', mode === 'login' ? 'true' : 'false'); }
    if (ms) { ms.classList.toggle('is-active', mode === 'signup'); ms.setAttribute('aria-selected', mode === 'signup' ? 'true' : 'false'); }
    var ti = v4nEl('v4nAuthTitle');
    if (ti) ti.textContent = mode === 'signup' ? t('v4nAuthTitle') : (mode === 'profile' ? t('v4nNickTitle') : (mode === 'recovery' ? t('v4nRecTitle') : t('v4nAuthTitle')));
    v4nAuthMsg('');
    if (mode === 'profile') { var pn = v4nEl('v4nProfNick'); if (pn) pn.value = v4nNick(); }
  }
  function v4nOpenAuth(mode, after) {
    if (after) V4N.report.after = after;
    showModal('v4nAuthModal');
    v4nSetAuthMode(mode || 'login');
    var f = mode === 'signup' ? v4nEl('v4nSignEmail') : (mode === 'profile' ? v4nEl('v4nProfNick') : (mode === 'recovery' ? v4nEl('v4nRecPw') : v4nEl('v4nLoginEmail')));
    if (f) { try { f.focus({ preventScroll: true }); } catch (e) {} }
  }
  function v4nSetBtn(id, on, txtBusy, txtIdle) { var b = v4nEl(id); if (!b) return; b.disabled = !!on; b.textContent = on ? txtBusy : txtIdle; }
  function v4nAfterAuth() {
    return v4nRefreshProfile().then(function () {
      V4N.likes = {}; V4N.likeBusy = {};
      if (V4N.user) v4nLoadLikes();
      v4nRenderAuthBar(); v4nRerenderLists();
      if (v4nEl('v4nAdminBody')) v4nRenderAdmin(true);
      if (V4N.report.after === 'report' && V4N.report.pid && V4N.user) { V4N.report.after = ''; v4nOpenReport(V4N.report.pid); }
      else if (V4N.report.after === 'my' && V4N.user) { V4N.report.after = ''; v4nOpenMy(); }
      if (V4N.pendingSave && V4N.user) { var k = V4N.pendingSave; V4N.pendingSave = null; v4nSaveFrom(k); }
      if (V4N.saved.on && !(v4nEl('v4nSavedModal') || {}).hidden) v4nLoadSaved();
      if (V4N.my.on && !(v4nEl('v4nMyReportsModal') || {}).hidden) v4nLoadMy();
    });
  }
  function v4nDoLogin() {
    if (V4N.busy.auth) return;
    var email = String((v4nEl('v4nLoginEmail') || {}).value || '').trim();
    var pw = String((v4nEl('v4nLoginPw') || {}).value || '');
    if (!email) return v4nAuthMsg(t('v4nMsgEmailNeed'), true);
    if (!v4nValidEmail(email)) return v4nAuthMsg(t('v4nMsgEmailBad'), true);
    if (!pw) return v4nAuthMsg(t('v4nMsgPwNeed'), true);
    V4N.busy.auth = true; v4nSetBtn('v4nLoginSubmit', true, t('loading'), t('v4nLogin'));
    v4nAuth('/auth/v1/token?grant_type=password', 'POST', { email: email, password: pw }).then(function (r) {
      V4N.busy.auth = false; v4nSetBtn('v4nLoginSubmit', false, t('loading'), t('v4nLogin'));
      if (!r.ok || r.error) return v4nAuthMsg(v4nAuthErrMsg(r.data), true);
      v4nSaveSess(r.data);
      var u = r.data && r.data.user; var nm = (u && u.user_metadata && u.user_metadata.nickname) || email.split('@')[0];
      hideModal('v4nAuthModal');
      toast(t('v4nMsgLoginOk', nm));
      v4nAfterAuth();
    }).catch(function (e) {
      V4N.busy.auth = false; v4nSetBtn('v4nLoginSubmit', false, t('loading'), t('v4nLogin'));
      v4nAuthMsg(e && e.offline ? t('v4nOffline') : t('v4nMsgRate'), true);
    });
  }
  function v4nDoSignup() {
    if (V4N.busy.auth) return;
    var email = String((v4nEl('v4nSignEmail') || {}).value || '').trim();
    var nick = String((v4nEl('v4nSignNick') || {}).value || '').trim();
    var pw = String((v4nEl('v4nSignPw') || {}).value || ''), pw2 = String((v4nEl('v4nSignPw2') || {}).value || '');
    if (!email) return v4nAuthMsg(t('v4nMsgEmailNeed'), true);
    if (!v4nValidEmail(email)) return v4nAuthMsg(t('v4nMsgEmailBad'), true);
    if (nick.length < 1 || nick.length > 20) return v4nAuthMsg(t('v4nMsgNickLen'), true);
    if (pw.length < 8) return v4nAuthMsg(t('v4nMsgPwLen'), true);
    if (pw !== pw2) return v4nAuthMsg(t('v4nMsgPwDiff'), true);
    V4N.busy.auth = true; v4nSetBtn('v4nSignupSubmit', true, t('loading'), t('v4nSignup'));
    var redirect = location.origin + location.pathname;
    v4nAuth('/auth/v1/signup', 'POST', { email: email, password: pw, data: { nickname: nick }, gotrue_meta_security: {}, redirect_to: redirect }).then(function (r) {
      V4N.busy.auth = false; v4nSetBtn('v4nSignupSubmit', false, t('loading'), t('v4nSignup'));
      if (!r.ok || r.error) return v4nAuthMsg(v4nAuthErrMsg(r.data), true);
      var d = r.data || {};
      var u = (d.user || (Array.isArray(d) ? d[0] : null));
      if (u && u.identities && u.identities.length === 0) return v4nAuthMsg(t('v4nMsgExists'), true);
      if (d.access_token) {
        v4nSaveSess(d); hideModal('v4nAuthModal'); toast(t('v4nMsgLoginOk', nick)); v4nAfterAuth(); return;
      }
      v4nAuthMsg(t('v4nMsgSignMail'));
    }).catch(function (e) {
      V4N.busy.auth = false; v4nSetBtn('v4nSignupSubmit', false, t('loading'), t('v4nSignup'));
      v4nAuthMsg(e && e.offline ? t('v4nOffline') : t('v4nMsgRate'), true);
    });
  }
  function v4nDoForgot() {
    var email = String((v4nEl('v4nLoginEmail') || {}).value || '').trim();
    if (!email) return v4nAuthMsg(t('v4nMsgEmailNeed'), true);
    if (!v4nValidEmail(email)) return v4nAuthMsg(t('v4nMsgEmailBad'), true);
    var redirect = location.origin + location.pathname;
    v4nAuth('/auth/v1/recover', 'POST', { email: email, gotrue_meta_security: {}, redirect_to: redirect }).then(function (r) {
      if (!r.ok || r.error) return v4nAuthMsg(v4nAuthErrMsg(r.data), true);
      v4nAuthMsg(t('v4nMsgResetMail'));
    }).catch(function (e) { v4nAuthMsg(e && e.offline ? t('v4nOffline') : t('v4nMsgRate'), true); });
  }
  function v4nDoNick() {
    if (!V4N.user) return;
    var n = String((v4nEl('v4nProfNick') || {}).value || '').trim();
    if (n.length < 1 || n.length > 20) return v4nAuthMsg(t('v4nMsgNickLen'), true);
    v4nRest('PATCH', 'profiles?id=eq.' + encodeURIComponent(v4nUid()) + '&select=id,nickname,role', { nickname: n }, 'return=representation').then(function (r) {
      if (!r.ok) return v4nAuthMsg(t(v4nErrKey(r)), true);
      if (V4N.profile && r.data && r.data[0]) V4N.profile.nickname = r.data[0].nickname;
      hideModal('v4nAuthModal'); v4nRenderAuthBar(); v4nRerenderLists(); toast(t('v4nMsgNickOk', n));
    }).catch(function (e) { v4nAuthMsg(e && e.offline ? t('v4nOffline') : t('v4nErrSave'), true); });
  }
  function v4nLocalSignOut() {
    V4N.sess = null; V4N.user = null; V4N.profile = null; V4N.detail = null; V4N.comments = [];
    V4N.likes = {}; V4N.likeBusy = {}; V4N.likeCd = {};
    V4N.my = { on: false, loading: false, err: '', list: [] };
    V4N.adm = { on: false, loading: false, err: '', list: [], filter: 'pending', loaded: 0, del: '' };
    V4N.saved = { on: false, loading: false, err: '', list: [], editing: '', deleting: '' };
    v4nStoreClear();
  }
  function v4nDoLogout() {
    var tok = V4N.sess && V4N.sess.access_token;
    var finish = function () {
      v4nLocalSignOut(); closeAllV4nModalsExcept(null);
      v4nRenderAuthBar(); v4nRerenderLists(); v4nRenderAdmin(true); toast(t('v4nMsgLogoutOk'));
    };
    if (tok) v4nAuth('/auth/v1/logout', 'POST', {}).then(finish).catch(finish);
    else finish();
  }
  function v4nDoRecovery() {
    if (V4N.busy.rec) return;
    var pw = String((v4nEl('v4nRecPw') || {}).value || ''), pw2 = String((v4nEl('v4nRecPw2') || {}).value || '');
    var msg = v4nEl('v4nAuthMsg');
    if (pw.length < 8) { if (msg) { msg.textContent = t('v4nMsgPwLen'); msg.classList.add('is-err'); } return; }
    if (pw !== pw2) { if (msg) { msg.textContent = t('v4nMsgPwDiff'); msg.classList.add('is-err'); } return; }
    V4N.busy.rec = true; v4nSetBtn('v4nRecSubmit', true, t('v4nPwChanging'), t('v4nPwChange'));
    v4nRefreshToken().then(function (tok) {
      if (!tok) throw { offline: false };
      return v4nFetch('/auth/v1/user', { method: 'PUT', body: { password: pw }, token: tok });
    }).then(function (r) {
      V4N.busy.rec = false; v4nSetBtn('v4nRecSubmit', false, t('v4nPwChanging'), t('v4nPwChange'));
      if (!r || !r.ok) { if (msg) { msg.textContent = r ? v4nAuthErrMsg(r.data) : t('v4nErrSave'); msg.classList.add('is-err'); } return; }
      hideModal('v4nAuthModal'); toast(t('v4nMsgPwOk')); v4nAfterAuth();
    }).catch(function (e) {
      V4N.busy.rec = false; v4nSetBtn('v4nRecSubmit', false, t('v4nPwChanging'), t('v4nPwChange'));
      if (msg) { msg.textContent = e && e.offline ? t('v4nOffline') : t('v4nErrSave'); msg.classList.add('is-err'); }
    });
  }
  function v4nRecoveryFromUrl() {
    var h = String(location.hash || '');
    if (!/type=recovery/.test(h) || !/access_token=/.test(h)) return false;
    var p = {};
    h.replace(/^#/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) p[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    if (!p.access_token) return false;
    V4N.keep = false;
    var s = v4nSaveSess({ access_token: p.access_token, refresh_token: p.refresh_token || '', expires_in: Number(p.expires_in) || 3600, user: null });
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    v4nFetch('/auth/v1/user', { method: 'GET', token: (V4N.sess || {}).access_token }).then(function (r) {
      if (r.ok && r.data && r.data.id) { if (V4N.sess) { V4N.sess.user = r.data; V4N.user = r.data; v4nStoreSet(V4N.sess); } v4nRefreshProfile().then(v4nRenderAuthBar); }
    }).catch(function () {});
    v4nOpenAuth('recovery');
    return true;
  }

  /* ── 글쓰기·수정 모달 ── */
  function v4nWriteMsg(txt, isErr) { var e = v4nEl('v4nWriteMsg'); if (!e) return; e.textContent = txt || ''; e.classList.toggle('is-err', !!isErr); }
  function v4nSetWriteKind(k) {
    var hid = v4nEl('v4nWKindVal'); if (hid) hid.value = k;
    $$('#v4nWKind [data-v4n-kind]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v4n-kind') === k ? 'true' : 'false'); });
  }
  function v4nOpenWrite(type, edit) {
    if (!V4N.user) { toast(t('v4nNeedLogin')); v4nOpenAuth('login'); return; }
    var tp = type === 'lost' ? 'lost' : 'comm';
    V4N.write = { type: tp, edit: edit || null };
    v4nFillSelects();
    var ti = v4nEl('v4nWriteTitle');
    if (ti) ti.textContent = edit ? t(tp === 'lost' ? 'v4nEditLost' : 'v4nEditComm') : t(tp === 'lost' ? 'v4nWriteLost' : 'v4nWriteComm');
    var wc = v4nEl('v4nWComm'), wl = v4nEl('v4nWLost');
    if (wc) wc.hidden = tp !== 'comm';
    if (wl) wl.hidden = tp !== 'lost';
    var sav = v4nEl('v4nWriteSave'); if (sav) sav.textContent = edit ? t('v4nSaveEdit') : t('v4nSaveBtn');
    var nk = v4nEl('v4nWriteNick'); if (nk) nk.textContent = t('v4nWriteNick', v4nNick());
    v4nWriteMsg('');
    var hp = v4nEl('v4nWWebsite'); if (hp) hp.value = '';
    if (tp === 'comm') {
      var ws = v4nEl('v4nWSido'); if (ws) ws.value = edit ? edit.sido : (V4N.comm.sido !== '전체' ? V4N.comm.sido : '전체');
      var wcat = v4nEl('v4nWCat'); if (wcat) wcat.value = edit ? edit.category : (V4N.comm.cat !== '전체' ? V4N.comm.cat : '자유');
      if (v4nEl('v4nWTitle')) v4nEl('v4nWTitle').value = edit ? edit.title : '';
      if (v4nEl('v4nWBody')) v4nEl('v4nWBody').value = edit ? edit.body : '';
    } else {
      v4nSetWriteKind(edit ? edit.kind : (V4N.lost.kind !== '전체' ? V4N.lost.kind : 'lost'));
      var wl2 = v4nEl('v4nWLostSido'); if (wl2) wl2.value = edit ? edit.sido : (V4N.lost.sido !== '전체' ? V4N.lost.sido : '전체');
      if (v4nEl('v4nWPlace')) v4nEl('v4nWPlace').value = edit ? edit.place : '';
      if (v4nEl('v4nWItem')) v4nEl('v4nWItem').value = edit ? edit.item_name : '';
      if (v4nEl('v4nWDate')) v4nEl('v4nWDate').value = edit && edit.event_date ? String(edit.event_date).slice(0, 10) : '';
      if (v4nEl('v4nWDesc')) v4nEl('v4nWDesc').value = edit ? edit.description : '';
      if (v4nEl('v4nWContact')) v4nEl('v4nWContact').value = edit && edit.contact_hint ? edit.contact_hint : '';
    }
    showModal('v4nWriteModal');
  }
  function v4nSaveWrite() {
    if (!V4N.user || !V4N.write || V4N.busy.write) return;
    var form = v4nEl('v4nWriteForm');
    if (v4nHoneypot(form)) return;
    var w = V4N.write, btn = v4nEl('v4nWriteSave');
    var lock = function (on) { V4N.busy.write = on; if (btn) { btn.disabled = on; btn.textContent = on ? t('v4nSaving') : (w.edit ? t('v4nSaveEdit') : t('v4nSaveBtn')); } };
    if (w.type === 'comm') {
      var sido = (v4nEl('v4nWSido') || {}).value || '전체', cat = (v4nEl('v4nWCat') || {}).value || '자유';
      var title = String((v4nEl('v4nWTitle') || {}).value || '').trim(), body = String((v4nEl('v4nWBody') || {}).value || '').trim();
      if (title.length < 1 || title.length > 120) return v4nWriteMsg(t('v4nErrTitle'), true);
      if (body.length < 1 || body.length > 5000) return v4nWriteMsg(t('v4nErrBody'), true);
      if (!w.edit && v4nCdBlock('post', v4nEl('v4nWriteMsg'))) return;
      lock(true);
      var q = w.edit
        ? v4nRest('PATCH', 'jk_posts?id=eq.' + encodeURIComponent(w.edit.id) + '&select=id', { sido: sido, category: cat, title: title, body: body }, 'return=representation')
        : v4nRest('POST', 'jk_posts?select=id', { sido: sido, category: cat, title: title, body: body }, 'return=representation');
      q.then(function (r) {
        lock(false);
        if (!r.ok) return v4nWriteMsg(t(v4nErrKey(r)), true);
        if (!w.edit) v4nCdMark('post');
        var id = r.data && r.data[0] && r.data[0].id;
        hideModal('v4nWriteModal');
        toast(t(w.edit ? 'v4nEdited' : 'v4nPosted'));
        var wasEdit = !!w.edit; V4N.write = null;
        v4nLoadComm();
        if (id && !wasEdit) setTimeout(function () { v4nOpenDetail('comm', id); }, 500);
      }).catch(function (e) { lock(false); v4nWriteMsg(t(e && e.offline ? 'v4nOffline' : 'v4nErrSave'), true); });
    } else {
      var kind = String((v4nEl('v4nWKindVal') || {}).value || 'lost'); if (kind !== 'lost' && kind !== 'found') kind = 'lost';
      var lsido = (v4nEl('v4nWLostSido') || {}).value || '전체';
      var place = String((v4nEl('v4nWPlace') || {}).value || '').trim(), item = String((v4nEl('v4nWItem') || {}).value || '').trim();
      var day = String((v4nEl('v4nWDate') || {}).value || '').trim();
      var desc = String((v4nEl('v4nWDesc') || {}).value || '').trim(), hint = String((v4nEl('v4nWContact') || {}).value || '').trim();
      if (!place) return v4nWriteMsg(t('v4nErrPlace'), true);
      if (!item) return v4nWriteMsg(t('v4nErrItem'), true);
      if (!desc) return v4nWriteMsg(t('v4nErrDesc'), true);
      if (!w.edit && v4nCdBlock('post', v4nEl('v4nWriteMsg'))) return;
      lock(true);
      var row = { kind: kind, sido: lsido, place: place, item_name: item, event_date: day || null, description: desc, contact_hint: hint || null };
      var q2;
      if (w.edit) q2 = v4nRest('PATCH', 'jk_lost_items?id=eq.' + encodeURIComponent(w.edit.id) + '&select=id', row, 'return=representation');
      else { row.status = 'open'; q2 = v4nRest('POST', 'jk_lost_items?select=id', row, 'return=representation'); }
      q2.then(function (r) {
        lock(false);
        if (!r.ok) return v4nWriteMsg(t(v4nErrKey(r)), true);
        if (!w.edit) v4nCdMark('post');
        var id2 = r.data && r.data[0] && r.data[0].id;
        hideModal('v4nWriteModal');
        toast(t(w.edit ? 'v4nEdited' : 'v4nPosted'));
        var wasEdit2 = !!w.edit; V4N.write = null;
        v4nLoadLost();
        if (id2 && !wasEdit2) setTimeout(function () { v4nOpenDetail('lost', id2); }, 500);
      }).catch(function (e) { lock(false); v4nWriteMsg(t(e && e.offline ? 'v4nOffline' : 'v4nErrSave'), true); });
    }
  }

  /* ── 글 상세 · 댓글 ── */
  function v4nFindPost(type, id) {
    var arr = type === 'lost' ? V4N.lost.list : V4N.comm.list;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  function v4nOpenDetail(type, id) {
    var p = v4nFindPost(type, id);
    if (!p) { toast(t('v4nNotFound')); return; }
    V4N.detail = { type: type === 'lost' ? 'lost' : 'comm', id: id }; V4N.comments = []; V4N.cState = type === 'lost' ? 'ok' : 'loading'; V4N.delConfirm = '';
    var ti = v4nEl('v4nDetailTitle'); if (ti) ti.textContent = t(type === 'lost' ? 'v4nDetailLost' : 'v4nDetailComm');
    v4nRenderDetail(); showModal('v4nDetailModal');
    if (type !== 'lost') v4nLoadComments(id);
  }
  function v4nRenderDetail() {
    var box = v4nEl('v4nDetailBody'); if (!box || !V4N.detail) return;
    var p = v4nFindPost(V4N.detail.type, V4N.detail.id);
    if (!p) { box.innerHTML = '<p class="v4n-cnote">' + esc(t('v4nNotFound')) + '</p>'; return; }
    var mine = v4nIsMine(p.author_id), admin = v4nIsAdmin(), h = '', tp = V4N.detail.type;
    if (tp === 'comm') {
      h += '<div class="v4n-mrow">' + (p.official ? v4nOfficialTagHTML() : '') + '<span class="v4n-tag v4n-tag-cat">' + esc(v4nCatLabel(p.category)) + '</span><span class="v4n-tag">' + esc(v4nSidoLabel(p.sido)) + '</span>' +
        (p.hidden ? '<span class="v4n-tag v4n-tag-hid">' + esc(t('v4nHidden')) + '</span>' : '') + '</div>';
      h += '<h3 class="v4n-dtitle">' + esc(p.title) + '</h3>';
      h += '<p class="v4n-dmeta">' + esc(p.author_nick) + ' · ' + esc(v4nFmtDate(p.created_at)) + (p.updated_at && p.updated_at !== p.created_at ? ' · ' + esc(t('v4nEditedTag')) : '') + '</p>';
      h += '<div class="v4n-likebar">' + v4nLikeBtnHTML(p.id, p.like_count, true) + '</div>';
      h += '<div class="v4n-dbody">' + esc(p.body) + '</div>';
    } else {
      h += '<div class="v4n-mrow"><span class="v4n-tag ' + (p.kind === 'lost' ? 'v4n-tag-lost' : 'v4n-tag-found') + '">' + esc(v4nKindLabel(p.kind)) + '</span>' +
        '<span class="v4n-tag ' + (p.status === 'resolved' ? 'v4n-tag-done' : 'v4n-tag-open') + '">' + esc(v4nLostState(p)) + '</span>' +
        '<span class="v4n-tag">' + esc(v4nSidoLabel(p.sido)) + '</span>' +
        (p.hidden ? '<span class="v4n-tag v4n-tag-hid">' + esc(t('v4nHidden')) + '</span>' : '') + '</div>';
      h += '<h3 class="v4n-dtitle">' + esc(p.item_name) + '</h3>';
      h += '<p class="v4n-dmeta">' + esc(p.author_nick) + ' · ' + esc(v4nFmtDate(p.created_at)) + '</p>';
      h += '<div class="v4n-kv"><div><b>' + esc(t('v4nPlace')) + '</b><span>' + esc(p.place) + '</span></div>' +
        (p.event_date ? '<div><b>' + esc(t('v4nLostDateL')) + '</b><span>' + esc(String(p.event_date).replace(/-/g, '.')) + '</span></div>' : '') +
        (p.contact_hint ? '<div><b>' + esc(t('v4nLostContactL')) + '</b><span>' + esc(p.contact_hint) + '</span></div>' : '') + '</div>';
      h += '<div class="v4n-dbody">' + esc(p.description) + '</div>';
    }
    var delOn = V4N.delConfirm === 'post:' + p.id;
    var acts = [];
    if (tp === 'lost' && mine) acts.push('<button type="button" class="btn cta sm" data-v4n-dact="' + (p.status === 'open' ? 'resolve' : 'reopen') + '" data-id="' + esc(p.id) + '">' + esc(t(p.status === 'open' ? 'v4nResolve' : 'v4nReopen')) + '</button>');
    if (mine) acts.push('<button type="button" class="btn ghost sm" data-v4n-dact="edit" data-id="' + esc(p.id) + '">' + esc(t('v4nEdit')) + '</button>');
    if (mine || admin) {
      if (delOn) acts.push('<button type="button" class="btn ghost sm v4n-danger" data-v4n-dact="delok" data-id="' + esc(p.id) + '">' + esc(t('v4nDeleteConfirm')) + '</button><button type="button" class="btn ghost sm" data-v4n-dact="delcancel">' + esc(t('v4nCancel')) + '</button>');
      else acts.push('<button type="button" class="btn ghost sm v4n-danger" data-v4n-dact="del" data-id="' + esc(p.id) + '">' + esc(t('v4nDelete')) + '</button>');
    }
    if (admin) acts.push('<button type="button" class="btn ghost sm" data-v4n-dact="' + (p.hidden ? 'restore' : 'hide') + '" data-id="' + esc(p.id) + '">' + esc(t(p.hidden ? 'v4nRestore' : 'v4nHide')) + '</button>');
    if (acts.length) h += '<div class="v4n-dact">' + acts.join('') + '</div>';
    if (delOn) h += '<p class="v4n-cnote is-err">' + esc(t('v4nConfirmDel')) + '</p>';
    if (tp === 'comm') {
      h += '<div class="v4n-cbox"><h4>' + esc(t('v4nComments')) + '</h4><div id="v4nCList">' + v4nCommentsHTML() + '</div>';
      h += '<div id="v4nCForm">' + v4nCommentFormHTML(p.id) + '</div></div>';
    }
    box.innerHTML = h;
  }
  function v4nCommentsHTML() {
    if (V4N.cState === 'loading') return v4nLoadingHTML();
    if (V4N.cState === 'error') return v4nErrHTML(V4N.cState === 'error' && V4N.commErr ? V4N.commErr : 'v4nErrLoad', 'creload');
    if (!V4N.comments.length) return '<p class="v4n-cnote">' + esc(t('v4nCommentsNone')) + '</p>';
    var admin = v4nIsAdmin();
    return '<div class="v4n-clist">' + V4N.comments.map(function (c) {
      var mine = v4nIsMine(c.author_id);
      var delOn = V4N.delConfirm === 'cm:' + c.id;
      var btns = (mine || admin) ? (delOn
        ? '<button type="button" class="v4n-linkbtn is-del" data-v4n-dact="cdelok" data-id="' + esc(c.id) + '" data-pid="' + esc(c.post_id) + '">' + esc(t('v4nDeleteConfirm')) + '</button><button type="button" class="v4n-linkbtn" data-v4n-dact="cdelcancel">' + esc(t('v4nCancel')) + '</button>'
        : '<button type="button" class="v4n-linkbtn" data-v4n-dact="cdel" data-id="' + esc(c.id) + '" data-pid="' + esc(c.post_id) + '">' + esc(t('v4nDelete')) + '</button>') : '';
      return '<div class="v4n-c" data-v4n-cid="' + esc(c.id) + '"><div class="v4n-c-h"><b>' + esc(c.author_nick) + '</b><span>' + esc(v4nFmtDate(c.created_at)) + '</span>' +
        (c.hidden ? '<span class="v4n-tag v4n-tag-hid">' + esc(t('v4nHidden')) + '</span>' : '') + btns +
        '</div><div class="v4n-c-b">' + esc(c.body) + '</div></div>';
    }).join('') + '</div>';
  }
  function v4nCommentFormHTML(pid) {
    if (!V4N.user) return '<p class="v4n-cnote">' + esc(t('v4nCommentLogin')) + '</p><button type="button" class="btn ghost sm" data-v4n-act="login">' + esc(t('v4nLoginSignup')) + '</button>';
    return '<div class="v4n-cform"><div class="hp-field v4n-hp" aria-hidden="true"><label><span>Website</span><input id="v4nCHp" name="hp_site3" type="text" tabindex="-1" autocomplete="off"></label></div>' +
      '<textarea class="v4n-inp" id="v4nCInput" rows="2" maxlength="2000" placeholder="' + esc(t('v4nCommentPh')) + '" aria-label="' + esc(t('v4nCommentAria')) + '"></textarea>' +
      '<button type="button" class="btn cta sm" id="v4nCSend" data-v4n-dact="cadd" data-id="' + esc(pid) + '">' + esc(t('v4nCommentAdd')) + '</button></div>';
  }
  function v4nLoadComments(pid) {
    V4N.cState = 'loading'; V4N.commErr = '';
    var box = v4nEl('v4nCList'); if (box) box.innerHTML = v4nCommentsHTML();
    return v4nRest('GET', 'jk_comments?select=id,post_id,author_id,author_nick,body,hidden,created_at&post_id=eq.' + encodeURIComponent(pid) + '&order=created_at.asc&limit=500').then(function (r) {
      if (!r.ok) { V4N.cState = 'error'; V4N.commErr = v4nErrKey(r); } else { V4N.comments = Array.isArray(r.data) ? r.data : []; V4N.cState = 'ok'; }
      var b = v4nEl('v4nCList'); if (b) b.innerHTML = v4nCommentsHTML();
    }).catch(function (e) { V4N.cState = 'error'; V4N.commErr = v4nStateErr(e); var b2 = v4nEl('v4nCList'); if (b2) b2.innerHTML = v4nCommentsHTML(); });
  }
  function v4nAddComment(pid) {
    if (!V4N.user) { v4nOpenAuth('login'); return; }
    if (V4N.busy.comment) { toast(t('v4nSending')); return; }
    var form = v4nEl('v4nCForm');
    if (v4nHoneypot(form)) return;
    var inp = v4nEl('v4nCInput'), body = String(inp ? inp.value : '').trim();
    if (!body) { toast(t('v4nCommentNeed')); try { if (inp) inp.focus(); } catch (e) {} return; }
    if (v4nCdBlock('comment', null)) return;
    V4N.busy.comment = true;
    var btn = v4nEl('v4nCSend'); if (btn) btn.disabled = true;
    v4nRest('POST', 'jk_comments?select=id,post_id,author_id,author_nick,body,hidden,created_at', { post_id: pid, body: body }, 'return=representation').then(function (r) {
      V4N.busy.comment = false; if (btn) btn.disabled = false;
      if (!r.ok) { toast(t(v4nErrKey(r))); return; }
      V4N.cdMarkDone = true; v4nCdMark('comment');
      if (r.data && r.data[0]) V4N.comments.push(r.data[0]);
      V4N.cState = 'ok';
      if (inp) inp.value = '';
      var b = v4nEl('v4nCList'); if (b) b.innerHTML = v4nCommentsHTML();
      toast(t('v4nCommentOk'));
    }).catch(function (e) { V4N.busy.comment = false; if (btn) btn.disabled = false; v4nErrToast(e); });
  }
  function v4nDelComment(cid) {
    if (V4N.busy.comment) return;
    V4N.busy.comment = true;
    v4nRest('DELETE', 'jk_comments?id=eq.' + encodeURIComponent(cid), null, 'return=representation').then(function (r) {
      V4N.busy.comment = false;
      if (!r.ok) { toast(t(v4nErrKey(r))); return; }
      V4N.comments = V4N.comments.filter(function (x) { return x.id !== cid; });
      V4N.delConfirm = '';
      var b = v4nEl('v4nCList'); if (b) b.innerHTML = v4nCommentsHTML();
      toast(t('v4nCommentDel'));
    }).catch(function (e) { V4N.busy.comment = false; v4nErrToast(e); });
  }
  function v4nDetailAct(kind, id) {
    if (!V4N.detail) return;
    var p = v4nFindPost(V4N.detail.type, id); if (!p) return;
    var tp = V4N.detail.type, tb = tp === 'lost' ? 'jk_lost_items' : 'jk_posts';
    if (kind === 'edit') { hideModal('v4nDetailModal'); setTimeout(function () { v4nOpenWrite(tp, p); }, 260); return; }
    if (kind === 'del') { V4N.delConfirm = 'post:' + id; v4nRenderDetail(); return; }
    if (kind === 'delcancel') { V4N.delConfirm = ''; v4nRenderDetail(); return; }
    if (kind === 'delok') {
      v4nRest('DELETE', tb + '?id=eq.' + encodeURIComponent(id), null, 'return=representation').then(function (r) {
        if (!r.ok) { toast(t(v4nErrKey(r))); return; }
        V4N.delConfirm = ''; hideModal('v4nDetailModal'); toast(t('v4nDeleted'));
        if (tp === 'lost') v4nLoadLost(); else v4nLoadComm();
      }).catch(v4nErrToast);
      return;
    }
    if (kind === 'hide' || kind === 'restore') {
      v4nRest('PATCH', 'jk_posts?id=eq.' + encodeURIComponent(id) + '&select=id', { hidden: kind === 'hide' }, 'return=representation').then(function (r) {
        if (!r.ok) { toast(t(v4nErrKey(r))); return; }
        p.hidden = kind === 'hide'; v4nRenderDetail(); v4nRenderComm(); toast(t(kind === 'hide' ? 'v4nStatusHidden' : 'v4nStatusRestored'));
      }).catch(v4nErrToast);
      return;
    }
    if (kind === 'resolve' || kind === 'reopen') {
      var st = kind === 'resolve' ? 'resolved' : 'open';
      v4nRest('PATCH', 'jk_lost_items?id=eq.' + encodeURIComponent(id) + '&select=id', { status: st }, 'return=representation').then(function (r) {
        if (!r.ok) { toast(t(v4nErrKey(r))); return; }
        p.status = st; v4nRenderDetail(); v4nRenderLost(); toast(t(st === 'resolved' ? 'v4nStatusResolved' : 'v4nStatusReopened'));
      }).catch(v4nErrToast);
      return;
    }
  }

  /* ── 정보 오류 제보 ── */
  function v4nCurValue(p, cat) {
    if (!p) return '';
    var l = STATE.lang;
    if (cat === 'hours') return String(hoursText(p) || p.hours || '').trim();
    if (cat === 'fee') return l === 'ko' ? String(p.fee || p.price || '').trim() : String(p.fee || p.price || '').trim();
    if (cat === 'parking') return String(parkingText(p) || '').trim();
    if (cat === 'pet') return p.pet ? t('v4nCatPet') : t('v4nNone');
    if (cat === 'address') return String(addrText(p) || p.addr || '').trim();
    if (cat === 'closed') return t('v4nOperating');
    return '';
  }
  function v4nReportCatChips() {
    var el = v4nEl('v4nRepCats'); if (!el) return;
    el.innerHTML = V4N_RCATS.map(function (x) { return v4nChip('rc', x[0], V4N.report.cat === x[0], t(x[1])); }).join('');
  }
  function v4nRepMsg(txt, isErr) { var e = v4nEl('v4nRepMsg'); if (!e) return; e.textContent = txt || ''; e.classList.toggle('is-err', !!isErr); }
  function v4nUpdateReportCur() {
    var cur = v4nEl('v4nRepCur'); if (!cur) return;
    var p = SIDO_PLACE(V4N.report.pid);
    var v = v4nCurValue(p, V4N.report.cat);
    cur.textContent = v || t('v4nNone');
  }
  function v4nOpenReport(pid) {
    var p = SIDO_PLACE(pid); if (!p) { toast(t('v4nNotFound')); return; }
    V4N.report.pid = pid; V4N.report.cat = 'hours';
    if (V4N.report.after !== 'report' && V4N.report.after !== 'my') V4N.report.after = V4N.report.after || '';
    var pl = v4nEl('v4nRepPlace'); if (pl) pl.textContent = nameOf(p);
    var gate = v4nEl('v4nRepGate'), form = v4nEl('v4nRepForm');
    v4nRepMsg('');
    v4nReportCatChips(); v4nUpdateReportCur();
    if (!V4N.user) {
      if (gate) gate.hidden = false; if (form) form.hidden = true;
      showModal('v4nReportModal'); return;
    }
    if (gate) gate.hidden = true; if (form) form.hidden = false;
    if (v4nEl('v4nRepSuggested')) v4nEl('v4nRepSuggested').value = '';
    if (v4nEl('v4nRepSource')) v4nEl('v4nRepSource').value = '';
    var hp = v4nEl('v4nRepHp'); if (hp) hp.value = '';
    var sb = v4nEl('v4nRepSend'); if (sb) { sb.disabled = false; sb.textContent = t('v4nSubmit'); }
    showModal('v4nReportModal');
  }
  function v4nSubmitReport() {
    if (V4N.busy.report) return;
    var form = v4nEl('v4nRepForm');
    if (v4nHoneypot(form)) return;
    var sug = String((v4nEl('v4nRepSuggested') || {}).value || '').trim();
    var src = String((v4nEl('v4nRepSource') || {}).value || '').trim();
    if (sug.length < 2 || sug.length > 500) return v4nRepMsg(t('v4nReportErrLen'), true);
    if (src && !/^https?:\/\//i.test(src)) return v4nRepMsg(t('v4nReportErrUrl'), true);
    if (!V4N.user) { v4nOpenAuth('login', 'report'); return; }
    if (v4nCdBlock('report', v4nEl('v4nRepMsg'))) return;
    var p = SIDO_PLACE(V4N.report.pid);
    if (!p) return v4nRepMsg(t('v4nNotFound'), true);
    V4N.busy.report = true;
    var sb = v4nEl('v4nRepSend'); if (sb) { sb.disabled = true; sb.textContent = t('v4nSubmitting'); }
    v4nRest('POST', 'jk_place_reports?select=id', {
      place_id: V4N.report.pid, place_name: nameOf(p), region_key: STATE.regionId || null,
      category: V4N.report.cat, current_value: v4nCurValue(p, V4N.report.cat) || null,
      suggested_value: sug, source_url: src || null
    }, 'return=representation').then(function (r) {
      V4N.busy.report = false; if (sb) { sb.disabled = false; sb.textContent = t('v4nSubmit'); }
      if (!r.ok) { v4nRepMsg(t(v4nErrKey(r)), true); return; }
      v4nCdMark('report');
      hideModal('v4nReportModal');
      toast(t('v4nReportOk'));
      V4N.report.after = '';
      if (V4N.my.on) v4nLoadMy();
    }).catch(function (e) {
      V4N.busy.report = false; if (sb) { sb.disabled = false; sb.textContent = t('v4nSubmit'); }
      v4nRepMsg(t(e && e.offline ? 'v4nOffline' : 'v4nErrSave'), true);
    });
  }

  /* ── 내 정보 제보 ── */
  function v4nOpenMy() {
    if (!V4N.user) { v4nOpenAuth('login', 'my'); return; }
    showModal('v4nMyReportsModal'); v4nLoadMy();
  }
  function v4nLoadMy() {
    V4N.my.on = true; V4N.my.loading = true; V4N.my.err = '';
    var body = v4nEl('v4nMyBody'); if (body) body.innerHTML = v4nLoadingHTML();
    return v4nRest('GET', 'jk_place_reports?select=id,place_id,place_name,category,current_value,suggested_value,source_url,status,admin_note,reviewed_at,created_at&reporter_id=eq.' + encodeURIComponent(v4nUid()) + '&order=created_at.desc&limit=50').then(function (r) {
      V4N.my.loading = false;
      if (!r.ok) V4N.my.err = v4nErrKey(r); else V4N.my.list = Array.isArray(r.data) ? r.data : [];
      v4nRenderMy();
    }).catch(function (e) { V4N.my.loading = false; V4N.my.err = v4nStateErr(e); v4nRenderMy(); });
  }
  function v4nRepCard(rp, admin) {
    var st = rp.status, stT = st === 'approved' ? t('v4nApproved') : (st === 'rejected' ? t('v4nRejected') : t('v4nPending'));
    var stCls = st === 'approved' ? 'v4n-tag-done' : (st === 'rejected' ? 'v4n-tag-lost' : 'v4n-tag-open');
    var h = '<article class="v4n-rep-card" data-v4n-rep-id="' + esc(rp.id) + '"><div class="v4n-card-hd"><span class="v4n-tag ' + stCls + '">' + esc(stT) + '</span><span class="v4n-tag v4n-tag-cat">' + esc(v4nRcatLabel(rp.category)) + '</span><span class="v4n-card-m">' + esc(v4nFmtDate(rp.created_at)) + '</span></div>' +
      '<b class="v4n-rep-t">' + esc(rp.place_name) + '</b><p class="v4n-rep-v">' + esc(rp.suggested_value) + '</p>';
    if (rp.current_value) h += '<p class="v4n-card-m">' + esc(t('v4nCurrent')) + ': ' + esc(rp.current_value) + '</p>';
    if (rp.source_url) h += '<a class="v4n-rep-a" href="' + esc(rp.source_url) + '" target="_blank" rel="noopener">' + esc(t('v4nSource')) + ' ↗</a>';
    if (rp.admin_note) h += '<p class="v4n-card-m">' + esc(t('v4nAdminNote')) + ': ' + esc(rp.admin_note) + '</p>';
    if (rp.reviewed_at) h += '<p class="v4n-card-m">' + esc(t('v4nReviewed')) + ' ' + esc(v4nFmtDate(rp.reviewed_at)) + '</p>';
    if (admin && st === 'pending') {
      h += '<input class="v4n-inp" type="text" maxlength="500" data-v4n-note="' + esc(rp.id) + '" placeholder="' + esc(t('v4nAdminNotePh')) + '" aria-label="' + esc(t('v4nAdminNotePh')) + '">' +
        '<div class="v4n-row"><button type="button" class="btn cta sm" data-v4n-review="approved" data-id="' + esc(rp.id) + '">' + esc(t('v4nApprove')) + '</button>' +
        '<button type="button" class="btn ghost sm v4n-danger" data-v4n-review="rejected" data-id="' + esc(rp.id) + '">' + esc(t('v4nRejected')) + '</button></div>';
    }
    if (admin) {
      if (V4N.adm.del === rp.id) h += '<p class="v4n-cnote is-err">' + esc(t('v4nConfirmDel')) + '</p><div class="v4n-row"><button type="button" class="btn ghost sm v4n-danger" data-v4n-rdconfirm="' + esc(rp.id) + '">' + esc(t('v4nDeleteConfirm')) + '</button><button type="button" class="btn ghost sm" data-v4n-rdcancel="1">' + esc(t('v4nCancel')) + '</button></div>';
      else h += '<div class="v4n-row"><button type="button" class="btn ghost sm v4n-danger" data-v4n-rdel="' + esc(rp.id) + '">' + esc(t('v4nDelReport')) + '</button></div>';
    }
    return h + '</article>';
  }
  function v4nRenderMy() {
    var body = v4nEl('v4nMyBody'); if (!body) return;
    if (V4N.my.err) { body.innerHTML = v4nErrHTML(V4N.my.err, 'myreload'); return; }
    if (V4N.my.loading && !V4N.my.list.length) { body.innerHTML = v4nLoadingHTML(); return; }
    if (!V4N.my.list.length) { body.innerHTML = '<p class="v4n-empty">' + esc(t('v4nMyReportsNone')) + '</p>'; return; }
    body.innerHTML = V4N.my.list.map(function (r) { return v4nRepCard(r, false); }).join('');
  }

  /* ── 관리자: 정보 오류 제보 관리 ── */
  function v4nRenderAdmin(force) {
    var body = v4nEl('v4nAdminBody'); if (!body) return;
    if (!adminAuthed()) return;
    if (!V4N.user) {
      body.innerHTML = '<div class="v4n-gate"><p>' + esc(t('v4nAdminGate')) + '</p><button type="button" class="btn cta sm" data-v4n-act="login-adm">' + esc(t('v4nLoginAdmin')) + '</button></div>';
      return;
    }
    if (!v4nIsAdmin()) {
      body.innerHTML = '<div class="v4n-gate"><p>' + esc(t('v4nAdminGate')) + '</p><p>' + esc(t('v4nAdminNotAdmin')) + '</p><button type="button" class="btn ghost sm" data-v4n-act="login-adm">' + esc(t('v4nLoginAdmin')) + '</button></div>';
      return;
    }
    if (!V4N.adm.loaded || force) { v4nLoadAdmin(); return; }
    v4nPaintAdmin();
  }
  function v4nLoadAdmin() {
    V4N.adm.on = true; V4N.adm.loading = true; V4N.adm.err = '';
    var body = v4nEl('v4nAdminBody'); if (body) body.innerHTML = v4nLoadingHTML();
    return v4nRest('GET', 'jk_place_reports?select=id,place_id,place_name,region_key,category,current_value,suggested_value,source_url,status,admin_note,reviewed_at,created_at&order=created_at.desc&limit=200').then(function (r) {
      V4N.adm.loading = false;
      if (!r.ok) V4N.adm.err = v4nErrKey(r); else { V4N.adm.list = Array.isArray(r.data) ? r.data : []; V4N.adm.loaded = 1; }
      v4nPaintAdmin();
    }).catch(function (e) { V4N.adm.loading = false; V4N.adm.err = v4nStateErr(e); v4nPaintAdmin(); });
  }
  function v4nPaintAdmin() {
    var body = v4nEl('v4nAdminBody'); if (!body) return;
    if (!v4nIsAdmin()) { v4nRenderAdmin(true); return; }
    if (V4N.adm.err) { body.innerHTML = v4nErrHTML(V4N.adm.err, 'admreload'); return; }
    if (V4N.adm.loading && !V4N.adm.list.length) { body.innerHTML = v4nLoadingHTML(); return; }
    var a = V4N.adm.list, n = { all: a.length, pending: 0, approved: 0, rejected: 0 };
    a.forEach(function (x) { if (n[x.status] != null) n[x.status]++; });
    var fl = [['pending', 'v4nPending'], ['approved', 'v4nApproved'], ['rejected', 'v4nRejected'], ['all', 'v4nAll']];
    var h = '<div class="v4n-chips" role="tablist">' + fl.map(function (x) {
      return '<button type="button" class="v4n-chip" role="tab" data-v4n-afilter="' + x[0] + '" aria-pressed="' + (V4N.adm.filter === x[0] ? 'true' : 'false') + '">' + esc(t(x[1])) + ' <b>' + n[x[0]] + '</b></button>';
    }).join('') + '</div>';
    var f = a.filter(function (x) { return V4N.adm.filter === 'all' || x.status === V4N.adm.filter; });
    if (!f.length) h += '<p class="v4n-empty">' + esc(t(a.length ? 'v4nNoReportsFilter' : 'v4nNoReports')) + '</p>';
    else h += '<div class="v4n-adm-list">' + f.map(function (x) { return v4nRepCard(x, true); }).join('') + '</div><p class="v4n-hint">' + esc(t('v4nApproveHint')) + '</p>';
    body.innerHTML = h;
  }
  function v4nReview(id, status) {
    if (!v4nIsAdmin()) { toast(t('v4nAdminNotAdmin')); return; }
    var noteEl = document.querySelector('#v4nAdminBody [data-v4n-note="' + id + '"]');
    var note = noteEl ? String(noteEl.value || '').trim() : '';
    v4nRest('PATCH', 'jk_place_reports?id=eq.' + encodeURIComponent(id) + '&select=id,status', { status: status, admin_note: note || null }, 'return=representation').then(function (r) {
      if (!r.ok || !r.data || !r.data.length) { toast(t('v4nProcessErr')); return; }
      for (var i = 0; i < V4N.adm.list.length; i++) if (V4N.adm.list[i].id === id) {
        V4N.adm.list[i].status = status; V4N.adm.list[i].admin_note = note || null; V4N.adm.list[i].reviewed_at = new Date().toISOString();
      }
      v4nPaintAdmin(); v4nLoadOverrides(); toast(t(status === 'approved' ? 'v4nApproveOk' : 'v4nRejectedDone'));
    }).catch(function (e) { toast(t(e && e.offline ? 'v4nOffline' : 'v4nProcessErr')); });
  }
  function v4nDeleteReport(id) {
    if (!v4nIsAdmin()) { toast(t('v4nDelOnlyAdmin')); return; }
    v4nRest('DELETE', 'jk_place_reports?id=eq.' + encodeURIComponent(id), null, 'return=representation').then(function (r) {
      if (!r.ok) { toast(t(v4nErrKey(r))); return; }
      V4N.adm.list = V4N.adm.list.filter(function (x) { return x.id !== id; });
      V4N.adm.del = '';
      v4nPaintAdmin(); v4nLoadOverrides(); toast(t('v4nReportDeleted'));
      v4nLoadAdmin();
    }).catch(function (e) { toast(t(e && e.offline ? 'v4nOffline' : 'v4nErrSave')); });
  }

  /* ── 승인 오버레이 (공개 뷰 jk_approved_place_overrides) ── */
  function v4nLoadOverrides() {
    return v4nRest('GET', 'jk_approved_place_overrides?select=place_id,category,suggested_value,reviewed_at&limit=999').then(function (r) {
      if (!r.ok || !Array.isArray(r.data)) return;
      V4N.ov = {};
      r.data.forEach(function (x) { V4N.ov[x.place_id + '|' + x.category] = { v: x.suggested_value, at: x.reviewed_at }; });
      v4nDecorateCards(); v4nRefreshDetailExtra();
    }).catch(function () {});
  }
  function v4nOvEntries(pid) {
    var out = [], key = pid + '|', k;
    for (k in V4N.ov) if (Object.prototype.hasOwnProperty.call(V4N.ov, k) && k.indexOf(key) === 0) out.push({ cat: k.slice(key.length), v: V4N.ov[k].v, at: V4N.ov[k].at });
    return out;
  }
  function v4nOvHTML(pid) {
    var arr = v4nOvEntries(pid); if (!arr.length) return '';
    return arr.map(function (x) {
      return '<div class="v4n-ov" data-v4n-ovcat="' + esc(x.cat) + '"><b>' + esc(t('v4nApplied')) + '</b> · ' + esc(v4nRcatLabel(x.cat)) + ': ' + esc(x.v) + ' <span class="v4n-ovd">' + esc(v4nFmtDate(x.at)) + '</span></div>';
    }).join('');
  }
  function v4nDecorateCards() {
    $$('#placeCards .pcard').forEach(function (card) {
      var id = card.getAttribute('data-id'); if (!id) return;
      var old = card.querySelector('.v4n-card-ov'); if (old) old.parentNode.removeChild(old);
      var ov = v4nOvHTML(id);
      if (ov) {
        var box = document.createElement('div'); box.className = 'v4n-card-ov'; box.innerHTML = ov;
        var facts = card.querySelector('.pcard-facts');
        if (facts && facts.parentNode) facts.parentNode.insertBefore(box, facts.nextSibling);
      }
      var acts = card.querySelector('.pcard-actions');
      if (acts && !acts.querySelector('.v4n-rbtn')) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'btn ghost sm v4n-rbtn'; b.setAttribute('data-v4n-report', id); b.textContent = t('v4nReportBtn');
        acts.appendChild(b);
      }
    });
  }
  function v4nRefreshDetailExtra() {
    if (STATE.detailId && !$('#detailModal').hidden) {
      var host = document.querySelector('#detailPanel .v4n-detail-ov'); if (host) host.innerHTML = v4nOvHTML(STATE.detailId);
    }
  }
  function v4nDetailExtra(p) {
    var panel = $('#detailPanel'); if (!panel || !p) return;
    var old = panel.querySelector('.v4n-detail-ov'); if (old) old.parentNode.removeChild(old);
    var facts = panel.querySelector('.detail-facts');
    if (facts) {
      var box = document.createElement('div'); box.className = 'v4n-detail-ov';
      box.innerHTML = v4nOvHTML(p.id);
      if (box.innerHTML) facts.parentNode.insertBefore(box, facts.nextSibling);
    }
    var acts = panel.querySelector('.detail-actions');
    if (acts && !acts.querySelector('.v4n-rbtn')) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn ghost v4n-rbtn'; b.setAttribute('data-v4n-report', p.id); b.textContent = t('v4nReportBtn');
      acts.appendChild(b);
    }
  }

  /* ── 일정 저장 (jk_saved_plans) ── */
  function v4nModeToSb(m) { return m === 'bus' ? 'transit' : (m === 'walk' ? 'walk' : 'car'); }
  function v4nSbToMode(m) { return m === 'transit' ? 'bus' : (m === 'walk' ? 'walk' : 'car'); }
  function v4nSaveBtnHTML(kind) { return '<button class="btn ghost sm v4n-savebtn" type="button" data-v4n-save="' + kind + '">' + esc(t('v4nSaveAcct')) + '</button>'; }
  function v4nBuildPlan(kind) {
    if (!STATE.region) return null;
    var mode = v4nModeToSb(tmodeNow());
    var brand = (STATE.region.brand && (STATE.region.brand[STATE.lang] || STATE.region.brand.ko)) || '';
    if (kind === 'route') {
      if (STATE.route.length < 2) return null;
      var rids = STATE.route.slice(0, 40);
      return {
        title: (brand ? brand + ' · ' : '') + t('v4nMyRoute') + ' ' + rids.length + '곳', summary: t('v4nPlanMeta', rids.length, tmodeLabel(tmodeNow())),
        region_keys: [STATE.regionId], transport_mode: mode,
        plan_payload: { v: 1, kind: 'route', regionId: STATE.regionId, ids: rids, mode: mode }
      };
    }
    if (!STATE.itinIds || !STATE.itinIds.length) return null;
    var ids = STATE.itinIds.slice(0, 40);
    var days = (STATE.itinData && STATE.itinData.days_n) || STATE.itin.days || 0;
    var span = days >= 3 ? 'v4nSpan3n' : days >= 2 ? 'v4nSpan2n' : (days === 1 ? 'v4nSpan1n' : 'v4nSpanDay');
    return {
      title: (brand ? brand + ' · ' : '') + t(span) + ' ' + t('v4nTabItinShort') + '', summary: t('v4nPlanMeta', ids.length, tmodeLabel(tmodeNow())),
      region_keys: [STATE.regionId], transport_mode: mode,
      plan_payload: { v: 1, kind: 'itin', regionId: STATE.regionId, ids: ids, days: days, theme: STATE.itin.theme, who: STATE.itin.who, mode: mode }
    };
  }
  function v4nSaveFrom(kind) {
    if (!V4N.user) { V4N.pendingSave = kind; toast(t('v4nLoginToSave')); v4nOpenAuth('login'); return; }
    var d = v4nBuildPlan(kind);
    if (!d) { toast(t('v4nNothingSave')); return; }
    if (V4N.busy.save) { toast(t('v4nSending')); return; }
    V4N.busy.save = true;
    $$('[data-v4n-save]').forEach(function (b) { b.disabled = true; });
    v4nRest('POST', 'jk_saved_plans?select=id,title,created_at', { title: d.title, summary: d.summary, region_keys: d.region_keys, transport_mode: d.transport_mode, plan_payload: d.plan_payload }, 'return=representation').then(function (r) {
      V4N.busy.save = false;
      $$('[data-v4n-save]').forEach(function (b) { b.disabled = false; });
      if (!r.ok) { toast(t(v4nErrKey(r))); return; }
      toast(t('v4nSavedOk'));
      if (V4N.saved.on) v4nLoadSaved();
    }).catch(function (e) {
      V4N.busy.save = false;
      $$('[data-v4n-save]').forEach(function (b) { b.disabled = false; });
      toast(t(e && e.offline ? 'v4nOffline' : 'v4nErrSave'));
    });
  }
  function v4nOpenSaved() { showModal('v4nSavedModal'); V4N.saved.editing = ''; V4N.saved.deleting = ''; v4nLoadSaved(); }
  function v4nLoadSaved() {
    V4N.saved.on = true; V4N.saved.loading = true; V4N.saved.err = '';
    var body = v4nEl('v4nSavedBody'); if (body) body.innerHTML = v4nLoadingHTML();
    if (!V4N.user) { V4N.saved.loading = false; V4N.saved.list = []; v4nRenderSaved(); return; }
    v4nRest('GET', 'jk_saved_plans?select=id,title,summary,region_keys,transport_mode,plan_payload,created_at,updated_at&order=created_at.desc&limit=100').then(function (r) {
      V4N.saved.loading = false;
      if (!r.ok) V4N.saved.err = v4nErrKey(r); else V4N.saved.list = Array.isArray(r.data) ? r.data : [];
      v4nRenderSaved();
    }).catch(function (e) { V4N.saved.loading = false; V4N.saved.err = v4nStateErr(e); v4nRenderSaved(); });
  }
  function v4nSavedItemHTML(it) {
    var pl = it.plan_payload || {};
    var modeKey = it.transport_mode === 'transit' ? 'bus' : (it.transport_mode === 'walk' ? 'walk' : 'car');
    var keys = Array.isArray(it.region_keys) ? it.region_keys : [];
    var chips = '';
    keys.slice(0, 4).forEach(function (k) {
      var a = STATE.sidos.filter(function (s) { return s.id === k; })[0];
      var lb = a ? ((a.brand && (a.brand[STATE.lang] || a.brand.ko)) || a.short) : k;
      chips += '<span class="v4n-tag">' + esc(lb) + '</span>';
    });
    var cnt = Array.isArray(pl.ids) ? pl.ids.length : 0;
    var editing = V4N.saved.editing === it.id, deleting = V4N.saved.deleting === it.id;
    var h = '<article class="v4n-saved-item" data-v4n-sid="' + esc(it.id) + '"><div class="v4n-saved-hd">';
    if (editing) h += '<input class="v4n-inp" id="v4nSavedEdit" type="text" maxlength="120" value="' + esc(it.title || '') + '" aria-label="' + esc(t('v4nTitle')) + '" placeholder="' + esc(t('v4nTitlePh')) + '">';
    else h += '<b class="v4n-saved-t">' + esc(it.title || '') + '</b><span class="v4n-card-m">' + esc(v4nFmtDate(it.created_at)) + '</span>';
    h += '</div><div class="v4n-card-hd"><span class="v4n-tag v4n-tag-cat">' + esc(tmodeLabel(modeKey)) + '</span>' + chips +
      (cnt ? '<span class="v4n-tag">' + esc(t('v4nPlanMeta', cnt, tmodeLabel(modeKey))) + '</span>' : '') + '</div>';
    if (editing) h += '<div class="v4n-row"><button type="button" class="btn cta sm" data-v4n-sact="rsave" data-id="' + esc(it.id) + '">' + esc(t('save')) + '</button><button type="button" class="btn ghost sm" data-v4n-sact="rcancel">' + esc(t('v4nCancel')) + '</button></div>';
    else if (deleting) h += '<p class="v4n-cnote is-err">' + esc(t('v4nConfirmDel')) + '</p><div class="v4n-row"><button type="button" class="btn ghost sm v4n-danger" data-v4n-sact="dconfirm" data-id="' + esc(it.id) + '">' + esc(t('v4nDeleteConfirm')) + '</button><button type="button" class="btn ghost sm" data-v4n-sact="dcancel">' + esc(t('v4nCancel')) + '</button></div>';
    else h += '<div class="v4n-row"><button type="button" class="btn cta sm" data-v4n-sact="load" data-id="' + esc(it.id) + '">' + esc(t('v4nLoad')) + '</button><button type="button" class="btn ghost sm" data-v4n-sact="rename" data-id="' + esc(it.id) + '">' + esc(t('v4nRename')) + '</button><button type="button" class="btn ghost sm v4n-danger" data-v4n-sact="del" data-id="' + esc(it.id) + '">' + esc(t('v4nDelete')) + '</button></div>';
    return h + '</article>';
  }
  function v4nRenderSaved() {
    var body = v4nEl('v4nSavedBody'); if (!body) return;
    if (!V4N.user) { body.innerHTML = '<div class="v4n-gate"><p>' + esc(t('v4nSavedLogin')) + '</p><button type="button" class="btn cta sm" data-v4n-act="login">' + esc(t('v4nLogin')) + '</button></div>'; return; }
    if (V4N.saved.err) { body.innerHTML = v4nErrHTML(V4N.saved.err, 'savedreload'); return; }
    if (V4N.saved.loading && !V4N.saved.list.length) { body.innerHTML = v4nLoadingHTML(); return; }
    if (!V4N.saved.list.length) { body.innerHTML = '<p class="v4n-empty">' + esc(t('v4nSavedEmpty')) + '</p>'; return; }
    body.innerHTML = '<p class="v4n-count">' + esc(t('v4nSavedCount', V4N.saved.list.length)) + '</p><div class="v4n-saved-list">' + V4N.saved.list.map(v4nSavedItemHTML).join('') + '</div>';
  }
  function v4nSavedAct(kind, id) {
    if (kind === 'login') { v4nOpenAuth('login'); return; }
    if (kind === 'rename') { V4N.saved.editing = id; V4N.saved.deleting = ''; v4nRenderSaved(); setTimeout(function () { var i = v4nEl('v4nSavedEdit'); if (i) { try { i.focus(); i.select(); } catch (e) {} } }, 30); return; }
    if (kind === 'rcancel') { V4N.saved.editing = ''; v4nRenderSaved(); return; }
    if (kind === 'del') { V4N.saved.deleting = id; V4N.saved.editing = ''; v4nRenderSaved(); return; }
    if (kind === 'dcancel') { V4N.saved.deleting = ''; v4nRenderSaved(); return; }
    if (kind === 'rsave') {
      var inp = v4nEl('v4nSavedEdit'); var v = String(inp ? inp.value : '').replace(/\s+/g, ' ').trim();
      if (!v || v.length > 120) { toast(t('v4nTitleNeed')); if (inp) try { inp.focus(); } catch (e) {} return; }
      if (V4N.busy.save) return; V4N.busy.save = true;
      v4nRest('PATCH', 'jk_saved_plans?id=eq.' + encodeURIComponent(id) + '&select=id,title,updated_at', { title: v }, 'return=representation').then(function (r) {
        V4N.busy.save = false;
        if (!r.ok) { toast(t(v4nErrKey(r))); return; }
        V4N.saved.list.forEach(function (x) { if (x.id === id) { x.title = (r.data && r.data[0] && r.data[0].title) || v; x.updated_at = (r.data && r.data[0] && r.data[0].updated_at) || x.updated_at; } });
        V4N.saved.editing = ''; v4nRenderSaved(); toast(t('v4nRenameOk'));
      }).catch(function (e) { V4N.busy.save = false; v4nErrToast(e); });
      return;
    }
    if (kind === 'dconfirm') {
      if (V4N.busy.save) return; V4N.busy.save = true;
      v4nRest('DELETE', 'jk_saved_plans?id=eq.' + encodeURIComponent(id), null, 'return=representation').then(function (r) {
        V4N.busy.save = false;
        if (!r.ok) { toast(t(v4nErrKey(r))); return; }
        V4N.saved.list = V4N.saved.list.filter(function (x) { return x.id !== id; });
        V4N.saved.deleting = ''; v4nRenderSaved(); toast(t('v4nDeleteOk'));
      }).catch(function (e) { V4N.busy.save = false; v4nErrToast(e); });
      return;
    }
    if (kind === 'load') {
      var it = V4N.saved.list.filter(function (x) { return x.id === id; })[0]; if (!it) return;
      v4nApplyPlan(it);
    }
  }
  function v4nApplyPlan(it) {
    var pl = it.plan_payload || {};
    var mode = it.transport_mode === 'transit' ? 'bus' : (it.transport_mode === 'walk' ? 'walk' : 'car');
    if (pl.mode) mode = v4nSbToMode(pl.mode);
    hideModal('v4nSavedModal');
    var rid = pl.regionId || (Array.isArray(it.region_keys) ? it.region_keys[0] : '');
    var apply = function () {
      try { setTransport(mode); } catch (e) {}
      var ids = (Array.isArray(pl.ids) ? pl.ids : []).filter(function (x) { return !!SIDO_PLACE(x); });
      if (!ids.length) { toast(t('v4nNothingSave')); return; }
      if (pl.kind === 'route') {
        STATE.route = ids.slice(0, 8); saveRoute(); renderRoute(); calcRoute(); refreshCardRouteButtons(); if (STATE.region) renderMap();
        scrollToEl('#routeCard');
      } else {
        STATE.itinMode = 'simple';
        STATE.itin.days = Math.min(3, Math.max(0, Number(pl.days) || 0));
        STATE.itin.theme = pl.theme || 'all'; STATE.itin.who = pl.who || 'any';
        renderItinOptions(); buildItinerary(); scrollToEl('#itinCard');
      }
      toast(t('v4nPlanLoaded'));
    };
    if (rid && STATE.sidos.some(function (s) { return s.id === rid; }) && STATE.regionId !== rid) {
      openSido(rid);
      var n = 0;
      (function wait() {
        if (STATE.region && STATE.regionId === rid && !STATE.loading && !$('#regionBody').hidden) { apply(); return; }
        if (++n < 80) setTimeout(wait, 100); else toast(t('v4nErrLoad'));
      })();
    } else if (STATE.region && STATE.regionId === rid) { apply(); }
    else { toast(t('v4nNothingSave')); }
  }

  /* ── 언어·목록 재렌더 ── */
  function v4nRerenderLists() {
    if (V4N.comm.on) v4nRenderComm();
    if (V4N.lost.on) v4nRenderLost();
    if (V4N.detail) { var b = v4nEl('v4nDetailBody'); if (b && !(v4nEl('v4nDetailModal') || {}).hidden) v4nRenderDetail(); }
    if (V4N.my.on) v4nRenderMy();
    if (V4N.saved.on) v4nRenderSaved();
    if (V4N.adm.loaded && adminAuthed()) v4nPaintAdmin();
    v4nDecorateCards(); v4nRefreshDetailExtra();
  }
  function v4nOnLang() {
    v4nRenderAuthBar(); v4nRenderChips(); v4nFillSelects();
    if (V4N.detail) v4nRenderDetail();
    v4nRerenderLists();
    if (!$('#v4nReportModal').hidden) { v4nReportCatChips(); v4nUpdateReportCur(); }
    var ti = v4nEl('v4nAuthTitle'); if (ti && !$('#v4nAuthModal').hidden) v4nSetAuthMode(V4N.authMode);
  }
  /* ── 이벤트 (위임) ── */
  document.addEventListener('click', function (ev) {
    var tg = ev.target; if (!tg || !tg.closest) return;
    var e;
    if ((e = tg.closest('[data-v4n-tab]'))) { ev.preventDefault(); v4nSwitchTab(e.getAttribute('data-v4n-tab')); return; }
    if ((e = tg.closest('[data-v4n-chip]'))) {
      ev.preventDefault(); var kv = String(e.getAttribute('data-v4n-chip')).split(':'); var g = kv[0], v = kv.slice(1).join(':');
      if (g === 'cs') V4N.comm.sido = v; else if (g === 'cc') V4N.comm.cat = v;
      else if (g === 'lk') V4N.lost.kind = v; else if (g === 'ls') V4N.lost.status = v; else if (g === 'lys') V4N.lost.sido = v;
      else if (g === 'rc') { V4N.report.cat = v; v4nReportCatChips(); v4nUpdateReportCur(); }
      v4nRenderChips(); v4nRenderComm(); v4nRenderLost(); return;
    }
    if ((e = tg.closest('[data-v4n-write]'))) { ev.preventDefault(); v4nOpenWrite(e.getAttribute('data-v4n-write'), null); return; }
    if ((e = tg.closest('[data-v4n-kind]'))) { ev.preventDefault(); v4nSetWriteKind(e.getAttribute('data-v4n-kind')); return; }
    if ((e = tg.closest('[data-v4n-authtab]'))) { ev.preventDefault(); v4nSetAuthMode(e.getAttribute('data-v4n-authtab')); return; }
    if ((e = tg.closest('[data-v4n-eye]'))) {
      ev.preventDefault(); var iid = e.getAttribute('data-v4n-eye'); var inp = v4nEl(iid); if (!inp) return;
      var show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; e.setAttribute('aria-pressed', show ? 'true' : 'false');
      e.setAttribute('aria-label', show ? t('v4nPwHide') : t('v4nPwShow')); return;
    }
    if ((e = tg.closest('[data-v4n-like]'))) { ev.preventDefault(); ev.stopPropagation(); v4nToggleLike(e.getAttribute('data-v4n-like')); return; }
    if ((e = tg.closest('[data-v4n-open]'))) {
      ev.preventDefault(); var k0 = e.getAttribute('data-v4n-open');
      if (k0 === 'saved') { hideModal('v4nAuthModal'); v4nOpenSaved(); }
      else if (k0 === 'myreports') { hideModal('v4nAuthModal'); v4nOpenMy(); }
      else { var o = String(k0).split(':'); v4nOpenDetail(o[0], o.slice(1).join(':')); }
      return;
    }
    if ((e = tg.closest('[data-v4n-dact]'))) {
      ev.preventDefault(); var dk = e.getAttribute('data-v4n-dact'), did = e.getAttribute('data-id') || '', dpid = e.getAttribute('data-pid') || '';
      if (dk === 'cadd') v4nAddComment(did);
      else if (dk === 'cdel') { V4N.delConfirm = 'cm:' + did; var cb = v4nEl('v4nCList'); if (cb) cb.innerHTML = v4nCommentsHTML(); }
      else if (dk === 'cdelcancel') { V4N.delConfirm = ''; var cb2 = v4nEl('v4nCList'); if (cb2) cb2.innerHTML = v4nCommentsHTML(); }
      else if (dk === 'cdelok') v4nDelComment(did);
      else v4nDetailAct(dk, did);
      return;
    }
    if ((e = tg.closest('[data-v4n-act]'))) {
      ev.preventDefault(); var a = e.getAttribute('data-v4n-act');
      if (a === 'login') v4nOpenAuth('login');
      else if (a === 'signup') v4nOpenAuth('signup');
      else if (a === 'nick') { if (V4N.user) v4nOpenAuth('profile'); else v4nOpenAuth('login'); }
      else if (a === 'logout') v4nDoLogout();
      else if (a === 'login-adm') v4nOpenAuth('login');
      else if (a === 'retrycomm') v4nLoadComm();
      else if (a === 'retrylost') v4nLoadLost();
      else if (a === 'creload' && V4N.detail) v4nLoadComments(V4N.detail.id);
      else if (a === 'myreload') v4nLoadMy();
      else if (a === 'savedreload') v4nLoadSaved();
      else if (a === 'admreload') { V4N.adm.loaded = 0; v4nLoadAdmin(); }
      return;
    }
    if ((e = tg.closest('[data-v4n-go]'))) {
      ev.preventDefault(); var go = e.getAttribute('data-v4n-go');
      var sido = STATE.regionId ? (STATE.sidos.filter(function (s) { return s.id === STATE.regionId; })[0] || {}).short : '';
      v4nGoSection(go === 'lost' ? 'lost' : 'comm', sido && V4N_SIDOS.indexOf(sido) >= 0 ? sido : '');
      return;
    }
    if ((e = tg.closest('[data-v4n-report]'))) { ev.preventDefault(); ev.stopPropagation(); v4nOpenReport(e.getAttribute('data-v4n-report')); return; }
    if ((e = tg.closest('[data-v4n-save]'))) { ev.preventDefault(); v4nSaveFrom(e.getAttribute('data-v4n-save')); return; }
    if ((e = tg.closest('[data-v4n-sact]'))) { ev.preventDefault(); v4nSavedAct(e.getAttribute('data-v4n-sact'), e.getAttribute('data-id') || ''); return; }
    if ((e = tg.closest('[data-v4n-afilter]'))) { ev.preventDefault(); V4N.adm.filter = e.getAttribute('data-v4n-afilter'); v4nPaintAdmin(); return; }
    if ((e = tg.closest('[data-v4n-review]'))) { ev.preventDefault(); v4nReview(e.getAttribute('data-id') || '', e.getAttribute('data-v4n-review')); return; }
    if ((e = tg.closest('[data-v4n-rdel]'))) { ev.preventDefault(); V4N.adm.del = e.getAttribute('data-v4n-rdel'); v4nPaintAdmin(); return; }
    if ((e = tg.closest('[data-v4n-rdcancel]'))) { ev.preventDefault(); V4N.adm.del = ''; v4nPaintAdmin(); return; }
    if ((e = tg.closest('[data-v4n-rdconfirm]'))) { ev.preventDefault(); v4nDeleteReport(e.getAttribute('data-v4n-rdconfirm')); return; }
  }, false);

  document.addEventListener('submit', function (ev) {
    var f = ev.target; if (!f || !f.id) return;
    if (f.id === 'v4nLoginForm') { ev.preventDefault(); v4nDoLogin(); }
    else if (f.id === 'v4nSignupForm') { ev.preventDefault(); v4nDoSignup(); }
    else if (f.id === 'v4nProfileForm') { ev.preventDefault(); v4nDoNick(); }
    else if (f.id === 'v4nRecForm') { ev.preventDefault(); v4nDoRecovery(); }
    else if (f.id === 'v4nWriteForm') { ev.preventDefault(); v4nSaveWrite(); }
    else if (f.id === 'v4nRepForm') { ev.preventDefault(); v4nSubmitReport(); }
  }, false);
  document.addEventListener('input', function (ev) {
    var tg = ev.target; if (!tg) return;
    if (tg.id === 'v4nCommQ') { V4N.comm.q = tg.value || ''; v4nRenderComm(); }
    else if (tg.id === 'v4nRepSuggested' || tg.id === 'v4nRepSource') v4nRepMsg('');
  }, false);
  document.addEventListener('change', function (ev) {
    var tg = ev.target; if (!tg || !tg.id) return;
    if (tg.id === 'v4nKeepLogin' || tg.id === 'v4nKeepSignup') {
      V4N.keep = !!tg.checked; LS.set('jd.v4n.keep.v1', V4N.keep);
      var a = v4nEl('v4nKeepLogin'), b = v4nEl('v4nKeepSignup'); if (a) a.checked = V4N.keep; if (b) b.checked = V4N.keep;
    }
  }, false);
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      V4N_MODALS.forEach(function (id) { var m = v4nEl(id); if (m && !m.hidden) hideModal(id); });
    } else if (ev.key === 'Enter' && ev.target && ev.target.id === 'v4nSavedEdit') {
      ev.preventDefault();
      var card = ev.target.closest('[data-v4n-sid]'); if (card) v4nSavedAct('rsave', card.getAttribute('data-v4n-sid'));
    } else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.getAttribute && ev.target.getAttribute('data-v4n-open') && ev.target.getAttribute('role') === 'button') {
      ev.preventDefault();
      var kk0 = String(ev.target.getAttribute('data-v4n-open')).split(':');
      if (kk0[0] === 'comm' || kk0[0] === 'lost') v4nOpenDetail(kk0[0], kk0.slice(1).join(':'));
    }
  }, false);

  function v4nBindStatic() {
    var fb = v4nEl('v4nForgotBtn'); if (fb) fb.addEventListener('click', function (ev) { ev.preventDefault(); v4nDoForgot(); });
    var q = v4nEl('v4nCommQ'); var sb = v4nEl('v4nCommSearchBtn');
    if (sb) sb.addEventListener('click', function (ev) { ev.preventDefault(); V4N.comm.q = q ? q.value : ''; v4nRenderComm(); });
    var loginBtn = v4nEl('v4nUserBtn');
    if (loginBtn) loginBtn.addEventListener('click', function (ev) { ev.preventDefault(); if (V4N.user) openMyTrip(); else v4nOpenAuth('login'); });
  }
  function v4nBoot() {
    V4N.keep = LS.get('jd.v4n.keep.v1', true) !== false;
    var kl = v4nEl('v4nKeepLogin'), ks = v4nEl('v4nKeepSignup'); if (kl) kl.checked = V4N.keep; if (ks) ks.checked = V4N.keep;
    v4nFillSelects(); v4nRenderChips(); v4nRenderAuthBar(); v4nBindStatic();
    v4nSwitchTab('comm');
    var rec = false;
    try { rec = v4nRecoveryFromUrl(); } catch (e0) {}
    if (v4nReadSess()) {
      v4nRefreshProfile().then(function () { v4nRenderAuthBar(); v4nRerenderLists(); v4nLoadLikes(); });
    }
    if (!rec) { if (!V4N.comm.on) v4nLoadComm(); if (!V4N.lost.on) v4nLoadLost(); }
    v4nLoadOverrides();
  }

  window.__JD_V4N = {
    state: V4N, openAuth: v4nOpenAuth, openReport: v4nOpenReport, openMy: v4nOpenMy, openSaved: v4nOpenSaved,
    openWrite: v4nOpenWrite, openDetail: v4nOpenDetail, loadComm: v4nLoadComm, loadLost: v4nLoadLost,
    loadOverrides: v4nLoadOverrides, decorateCards: v4nDecorateCards, detailExtra: v4nDetailExtra,
    saveFrom: v4nSaveFrom, applyPlan: v4nApplyPlan, renderAdmin: v4nRenderAdmin, loadAdmin: v4nLoadAdmin,
    switchTab: v4nSwitchTab, goSection: v4nGoSection, onLang: v4nOnLang, refresh: function () { return v4nRefreshProfile().then(function () { v4nRenderAuthBar(); v4nRerenderLists(); }); },
    saveBtnHTML: v4nSaveBtnHTML, sdoh: v4nSidoLabel,
    toggleLike: v4nToggleLike, loadLikes: v4nLoadLikes, likeBtnHTML: v4nLikeBtnHTML
  };

  /* ═══════════ 19. 부팅 ═══════════ */
  function boot() {
    paintThemeBtn();
    bind();
    try { v4jBind(); } catch (e4j) {}
    try { v4nBoot(); } catch (e5n) {}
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
      Promise.all([loadIndex(), loadCredits()]).then(function (res) {
        var data = res[0];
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
    openTransitGuide: openTransitGuide, requestTransitGeo: requestTransitGeo, transitUrls: transitUrls, renderTransitGuide: renderTransitGuide,
    v4j: { suggest: v4jSuggest, recent: { get: v4jGetRecent, add: v4jAddRecent, del: v4jDelRecent, clear: v4jClearRecent }, stops: v4jStops, buildIcs: v4jBuildIcs, downloadIcs: v4jDownloadIcs, shareText: v4jShareText, share: v4jShare, srcLine: v4jSrcLine, close: v4jCloseDd },
    v4l: { credits: loadCredits, credit: photoCredit, creditHTML: v4lCreditHTML },
    matchQ: matchQ, v4t: window.__JD_V4T,
    v4n: window.__JD_V4N
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

/* v4p:built */
/* ══ 전국도착 v4p — 가독성·하단 5탭·특화 2축·B2G/B2B 모듈 (코어 app.js 뒤에 붙음) ══
   ① 하단 고정 5탭(홈 · 여행지 · 내 일정 · 지도 · 전체) 클릭·스크롤 스파이
   ② 히어로 예시 검색 칩(서울 궁궐·부산 해변·제주 오름·강릉 카페 → 해당 시·도 열고 필터)
   ③ 인기 여행지 2×2 카드 → 해당 시·도(강릉은 강원 강릉 선택) 이동
   ④ 특화 2축 — 반려견 동반 건수(실데이터 런타임 집계: index.json 의 pet 합계) · 외국인 4개 국어 안내
   ⑤ B2G/B2B 협력 안내 → 기존 #partnerForm(#partnerModal)에 문의 유형 미리 채우기
   ⑥ 전체 메뉴(드로어): 저장한 일정 · 최근 본 여행지(localStorage) · 커뮤니티 · 정보 오류 제보 · 언어 설정 · 글씨 크기 3버튼
   기존 기능·모듈 호환: window.__JD / window.__JD_STATE / window.__JD_T 만 사용한다. */
(function () {
  'use strict';
  if (window.__JD_V4P) return;
  var W = window.__JD_V4P = { version: 'v4u', clicks: 0, recentWrites: 0 };
  var REC_KEY = 'jd.v4p.recent.v1';
  var REC_MAX = 8;
  var curTab = 'home';
  var lockUntil = 0;
  var petTries = 0;

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function ST() { return (window.__JD && window.__JD.state) ? window.__JD.state : null; }
  function T(k) {
    try {
      var d = window.__JD_T;
      if (d && d[k]) {
        var l = lang(), i = l === 'en' ? 1 : l === 'ja' ? 2 : l === 'zh' ? 3 : 0;
        var v = d[k][i] != null ? d[k][i] : d[k][0];
        if (v != null) return String(v);
      }
    } catch (e) {}
    return k;
  }
  function T1(k, a, b) {
    var s = T(k);
    return String(s).replace(/\{0\}/g, a == null ? '' : a).replace(/\{1\}/g, b == null ? '' : b);
  }
  function lang() {
    var s = ST(); if (s && s.lang) return s.lang;
    var d = String(document.documentElement.getAttribute('lang') || 'ko');
    return d.indexOf('zh') === 0 ? 'zh' : (d === 'en' || d === 'ja') ? d : 'ko';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m) { try { window.__JD.toast(m); } catch (e) {} }
  function motion() { try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; } catch (e) { return 'smooth'; } }
  function scrollToEl(el, top) {
    if (!el) return;
    if (top != null) el.style.scrollMarginTop = top + 'px';
    try { el.scrollIntoView({ behavior: motion(), block: 'start' }); } catch (e) { try { el.scrollIntoView(); } catch (e2) {} }
  }
  function flash(el) {
    if (!el || !el.classList) return;
    try { el.classList.remove('v4p-flash'); void el.offsetWidth; el.classList.add('v4p-flash'); setTimeout(function () { try { el.classList.remove('v4p-flash'); } catch (e) {} }, 1500); } catch (e2) {}
  }
  function goTop() { try { window.scrollTo({ top: 0, behavior: motion() }); } catch (e) { window.scrollTo(0, 0); } }
  function isRegion() { var s = ST(); return !!(s && s.regionId && s.region); }
  function drawerOpen() { var m = $('#menuModal'); return !!(m && !m.hidden); }
  function closeMenu() { if (!drawerOpen()) return; try { window.__JD.closeModal('menuModal'); } catch (e) {} }

  /* ── ① 하단 5탭 ── */
  function setTab(tab) { curTab = tab; try { window.__JD.paintTabs(tab); } catch (e) {} }
  function openAll() {
    if (drawerOpen()) { closeMenu(); setTab('home'); return; }
    try { window.__JD.openMenu(); } catch (e) {}
    setTab('menu');
  }
  function goHubPlaces() { var el = $('#v4pPlaces'); scrollToEl(el, 60); flash(el); }
  function goRegionPlaces() { var el = $('#top6Sec') || $('#districtChips'); scrollToEl(el, 70); flash(el); }
  function goRegionItin() { var el = $('#itinCard'); scrollToEl(el, 70); flash(el); }

  var tb = $('#tabbar');
  if (tb) tb.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-tab]') : null;
    if (!b) return;
    e.preventDefault();
    if (e.stopPropagation) e.stopPropagation();
    W.clicks++;
    try { var lm = $('#langMenu'); if (lm) lm.hidden = true; } catch (eL) {}
    var tab = b.getAttribute('data-tab');
    if (tab === 'home') {
      lockUntil = Date.now() + 800;
      if (isRegion()) { try { window.__JD.backToHub(); } catch (e1) {} goTop(); }
      else goTop();
      setTab('home');
    } else if (tab === 'places') {
      lockUntil = Date.now() + 1200; setTab('places');
      if (isRegion()) goRegionPlaces(); else goHubPlaces();
    } else if (tab === 'trip') {
      lockUntil = Date.now() + 1200; setTab('trip');
      if (isRegion()) goRegionItin();
      else { try { window.__JD.openMyTrip(); } catch (e2) {} }
    } else if (tab === 'map') {
      if (isRegion()) { lockUntil = Date.now() + 1200; setTab('map'); var mc = $('#mapCard'); scrollToEl(mc, 70); flash(mc); }
      else { setTab('home'); toast(T('needRegion')); goHubPlaces(); }
    } else if (tab === 'menu') {
      openAll();
    }
  }, true);

  function spy() {
    if (Date.now() < lockUntil) return;
    if (drawerOpen()) return;
    var s = ST(); if (!s) return;
    var n = curTab;
    if (!s.regionId || !s.region) {
      var y = window.pageYOffset || (document.documentElement && document.documentElement.scrollTop) || 0;
      if (y < 40) n = 'home';
      else {
        var pl = $('#v4pPlaces'), r = pl ? pl.getBoundingClientRect() : null;
        n = (r && r.width > 0 && r.top <= 140) ? 'places' : 'home';
      }
    } else {
      n = 'places';
      var tabs = [['places', $('#top6Sec')], ['map', $('#mapCard')], ['trip', $('#itinCard')]];
      for (var i = 0; i < tabs.length; i++) {
        var el = tabs[i][1]; if (!el) continue;
        var rr = el.getBoundingClientRect();
        if (rr.width <= 0 && rr.height <= 0) continue;
        if (rr.top <= 150) n = tabs[i][0];
      }
    }
    if (n !== curTab) setTab(n);
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return; ticking = true;
    (window.requestAnimationFrame || function (f) { setTimeout(f, 30); })(function () { ticking = false; try { spy(); } catch (e) {} });
  }, { passive: true });
  window.addEventListener('resize', function () { try { spy(); } catch (e) {} });

  /* ── ② 히어로 예시 검색 칩 ── */
  function waitRegion(sido, cb, tries) {
    tries = tries || 0;
    var s = ST();
    var body = $('#regionBody'), ld = $('#regionLoading');
    if (s && s.regionId === sido && s.region && !s.loading && body && !body.hidden && ld && ld.hidden) { setTimeout(cb, 40); return; }
    if (tries > 120) return;
    setTimeout(function () { waitRegion(sido, cb, tries + 1); }, 100);
  }
  function applyRegionFilter(did, q) {
    var s = ST(); if (!s || !s.region) return;
    s.filters.district = did || 'all';
    s.filters.cat = 'all';
    s.filters.pet = false;
    s.filters.q = q || '';
    s.limit = 24;
    var inp = $('#searchInput'); if (inp) inp.value = q || '';
    var clr = $('#searchClear'); if (clr) clr.hidden = !q;
    try { window.__JD.applyFilters(); } catch (e) {}
    var el = $('#listTitle') || $('#top6Sec');
    setTimeout(function () { scrollToEl(el, 80); flash(el); }, 80);
  }
  function runChip(btn) {
    if (!btn) return;
    var sido = btn.getAttribute('data-v4p-sido');
    var did = btn.getAttribute('data-v4p-did') || '';
    var q = btn.getAttribute('data-v4p-q') || '';
    if (!sido) return;
    var s = ST();
    if (s && s.regionId === sido && s.region) { applyRegionFilter(did, q); return; }
    try { window.__JD.openSido(sido); } catch (e) {}
    waitRegion(sido, function () { applyRegionFilter(did, q); });
  }
  function openCity(cid) {
    if (!cid) return;
    if (cid.indexOf('gangwon:') === 0) {
      var did = cid.split(':')[1];
      var s0 = ST(); if (s0) s0.pendingDistrict = { sido: 'gangwon', did: did };
      try { window.__JD.openSido('gangwon'); } catch (e1) {}
      return;
    }
    try { window.__JD.openSido(cid); } catch (e2) {}
  }

  /* ── ④ 특화 2축 ── */
  function petCounts() {
    var s = ST(); var arr = (s && s.sidos) || [];
    var tot = 0, reg = 0, eat = 0, stay = 0, other = 0;
    for (var i = 0; i < arr.length; i++) {
      var x = arr[i], n = Number(x.pet) || 0;
      tot += n; if (n > 0) reg++;
      eat += Number(x.petEat) || 0; stay += Number(x.petStay) || 0; other += Number(x.petOther) || 0;
    }
    return { total: tot, regions: reg, eat: eat, stay: stay, other: other, loaded: arr.length > 0 };
  }
  function updatePetCount() {
    var el = $('#v4pPetCount'); if (!el) return null;
    var c = petCounts();
    if (!c.loaded) { if (el.textContent !== T('v4pPetBusy')) el.textContent = T('v4pPetBusy'); return c; }
    el.textContent = c.total > 0 ? T1('v4pPetCount', c.total, c.regions) : T('v4pPetNone');
    return c;
  }
  function bootPetCount() {
    var c = updatePetCount();
    if ((!c || !c.loaded) && petTries < 80) { petTries++; setTimeout(bootPetCount, 250); }
  }
  function goPet() {
    if (isRegion()) {
      var s = ST();
      closeMenu();
      s.filters.pet = true; s.filters.cat = 'all'; s.filters.q = ''; s.limit = 24; s.filters.petKind = 'all'; s.filters.petCond = 'all';
      var qi = $('#searchInput'); if (qi) qi.value = '';
      var clr = $('#searchClear'); if (clr) clr.hidden = true;
      try { window.__JD.applyFilters(); } catch (e) {}
      var pc = $('#petChip'); if (pc) pc.setAttribute('aria-pressed', 'true');
      setTimeout(function () { var el = $('#listTitle') || $('#top6Sec'); scrollToEl(el, 80); flash(el); }, 240);
      return 'region-pet';
    }
    closeMenu();
    setTimeout(function () {
      if (isRegion()) { goPet(); return; }
      toast(T('needRegion')); goHubPlaces();
    }, 260);
    return 'hub-need-region';
  }
  function goLangCard() {
    if (lang() === 'ko') {
      var btn = $('#langBtn'), pop = $('#langMenu');
      if (btn) {
        if (!pop || pop.hidden) {
          setTimeout(function () {
            try { btn.click(); } catch (e) {}
            var opt = pop && pop.querySelector('[data-lang]');
            if (opt) setTimeout(function () { try { opt.focus({ preventScroll: true }); } catch (e2) {} }, 90);
          }, 0);
        }
      }
      return 'lang-pop';
    }
    closeMenu();
    setTimeout(function () { try { window.__JD.openTransitGuide(); } catch (e3) {} }, 220);
    return 'transit-guide';
  }

  /* ── ⑤ B2G · B2B ── */
  var BIZ = {
    b2g: {
      kind: '지자체·기관 협력',
      product: '지자체·관광재단 실증 협력 — 도입·실증 문의',
      msg: '지자체·관광재단 실증 협력 도입을 문의드립니다. (17개 시·도·8,109곳 데이터 맞춤 구축 · 4개 국어 안내 · GA4 익명 통계)'
    },
    b2b: {
      kind: '숙소·카페',
      product: '지역 숙소·카페 입점 패키지 (B2B · 파트너 추천)',
      msg: '지역 숙소·카페 입점 패키지(파트너 추천 시범 협력)를 문의드립니다.'
    }
  };
  function presetOf(el, val) {
    if (!el) return;
    var cur = String(el.value || '').trim();
    var ours = [BIZ.b2g.kind, BIZ.b2b.kind, BIZ.b2g.product, BIZ.b2b.product, BIZ.b2g.msg, BIZ.b2b.msg];
    if (!cur || ours.indexOf(cur) >= 0) el.value = val;
  }
  function openBiz(kind) {
    var p = BIZ[kind]; if (!p) return false;
    try { window.__JD.openPartner(); } catch (e) { return false; }
    setTimeout(function () {
      presetOf($('#pKind'), p.kind);
      presetOf($('#pProduct'), p.product);
      presetOf($('#pMsg'), p.msg);
      var nm = $('#pName'); if (nm) { try { nm.focus({ preventScroll: true }); } catch (e2) {} }
      var fm = $('#partnerForm'); if (fm) flash(fm);
    }, 130);
    return true;
  }
  function goBiz() {
    closeMenu();
    setTimeout(function () { var el = $('#v4pBiz'); scrollToEl(el, 70); flash(el); }, 260);
    return 'biz';
  }

  /* ── ⑥ 최근 본 여행지 ── */
  function readRec() {
    try {
      var a = JSON.parse(localStorage.getItem(REC_KEY) || '[]');
      if (!Array.isArray(a)) return [];
      return a.filter(function (x) { return x && typeof x === 'object' && x.id; }).slice(0, REC_MAX);
    } catch (e) { return []; }
  }
  function writeRec(a) { try { localStorage.setItem(REC_KEY, JSON.stringify((a || []).slice(0, REC_MAX))); } catch (e) {} }
  function recCount() { var n = readRec().length; $$('[data-v4p-rcnt]').forEach(function (el) { el.textContent = String(n); }); return n; }
  function record(id) {
    if (!id) return;
    var s = ST(); if (!s || !s.region) return;
    var p = null, ps = s.region.places || [];
    for (var i = 0; i < ps.length; i++) if (ps[i].id === id) { p = ps[i]; break; }
    if (!p) return;
    var a = readRec().filter(function (x) { return x.id !== id; });
    a.unshift({ id: p.id, s: s.regionId, n: p.name, tr: p.nameTr || null, at: Date.now() });
    writeRec(a); recCount(); W.recentWrites++;
    var rp = $('#v4pRecent'); if (rp && !rp.hidden) renderRecent();
  }
  function recName(it) {
    var l = lang();
    if (l === 'ko') return it.n || it.id;
    return (it.tr && (it.tr[l] || it.tr.en)) || it.n || it.id;
  }
  function sidoShort(sid) {
    var s = ST(), m = null; var arr = (s && s.sidos) || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === sid) { m = arr[i]; break; }
    if (!m) return '';
    var l = lang();
    if (l === 'en') return m.en || m.short || '';
    if (l === 'ja') return m.ja || m.ko || '';
    if (l === 'zh') return m.zh || m.ko || '';
    return m.short || m.ko || '';
  }
  function renderRecent() {
    var box = $('#v4pRecent'); if (!box) return;
    var a = readRec();
    var h = '<p class="v4p-rc-h">' + esc(T('v4pQRecent')) + '</p>';
    if (!a.length) {
      h += '<p class="v4p-rc-empty">' + esc(T('v4pRecentEmpty')) + '</p>';
    } else {
      for (var i = 0; i < a.length; i++) {
        var it = a[i], sn = sidoShort(it.s);
        h += '<button type="button" class="v4p-rc-it" data-v4p-rgo="' + esc(it.id) + '" data-v4p-rsido="' + esc(it.s || '') + '">' +
          '<span class="v4p-rc-tx"><b>' + esc(recName(it)) + '</b>' + (sn ? '<small>' + esc(sn) + '</small>' : '') + '</span>' +
          '<span class="v4p-rc-go" aria-hidden="true">' + esc(T('v4pRecentView')) + '</span></button>';
      }
      h += '<button type="button" class="v4p-rc-clr" data-v4p-rclr="1">' + esc(T('v4pRecentClear')) + '</button>';
    }
    box.innerHTML = h;
  }
  function toggleRecent(force) {
    var box = $('#v4pRecent'); if (!box) return;
    var open = (force != null) ? !!force : box.hidden;
    if (open) { renderRecent(); box.hidden = false; } else box.hidden = true;
    var b = $('[data-v4p-recent]'); if (b) b.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) setTimeout(function () { try { box.scrollIntoView({ block: 'nearest' }); } catch (e) {} }, 30);
  }
  function clearRecent() { writeRec([]); recCount(); renderRecent(); toast(T('v4pRecentCleared')); }
  function openRecentPlace(id, sid) {
    if (!id || !sid) return;
    closeMenu();
    setTimeout(function () {
      var s = ST();
      if (s && s.regionId === sid && s.region) { try { window.__JD.openDetail(id); } catch (e1) {} }
      else { try { window.__JD.openSido(sid, id); } catch (e2) {} }
    }, 260);
  }

  /* ── 드로어 안 글씨 크기·언어 영역으로 이동 ── */
  function revealInDrawer(el, focusSel) {
    if (!el) return;
    try { el.scrollIntoView({ block: 'center', behavior: 'auto' }); } catch (e) {}
    flash(el);
    if (focusSel) { var f = el.querySelector(focusSel); if (f) { try { f.focus({ preventScroll: true }); } catch (e2) {} } }
  }
  function goDrSize() {
    var box = $('#v4pSize'); if (!box) return false;
    revealInDrawer(box, '.size-btn[aria-pressed="true"]'); return true;
  }
  function goDrLang() {
    var box = $('#v4pLangBox'); if (!box) return false;
    revealInDrawer(box, '[data-lang]'); return true;
  }

  /* ── 클릭 처리 ── */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var chip = t.closest('[data-v4p-chip]');
    if (chip) { e.preventDefault(); W.clicks++; runChip(chip); return; }
    var city = t.closest('[data-v4p-city]');
    if (city) { e.preventDefault(); W.clicks++; openCity(city.getAttribute('data-v4p-city')); return; }
    var go = t.closest('[data-v4p-go]');
    if (go) {
      e.preventDefault(); W.clicks++;
      var k = go.getAttribute('data-v4p-go');
      if (k === 'places') { if (isRegion()) goRegionPlaces(); else goHubPlaces(); return; }
      if (k === 'pet') { goPet(); return; }
      if (k === 'lang') { goLangCard(); return; }
      if (k === 'biz') { goBiz(); return; }
      if (k === 'size') { goDrSize(); return; }
      if (k === 'drlang') { goDrLang(); return; }
      return;
    }
    var bz = t.closest('[data-v4p-bizgo]');
    if (bz) { e.preventDefault(); W.clicks++; openBiz(bz.getAttribute('data-v4p-bizgo')); return; }
    if (t.closest('[data-v4p-recent]')) { e.preventDefault(); W.clicks++; toggleRecent(); return; }
    var rgo = t.closest('[data-v4p-rgo]');
    if (rgo) { e.preventDefault(); W.clicks++; openRecentPlace(rgo.getAttribute('data-v4p-rgo'), rgo.getAttribute('data-v4p-rsido')); return; }
    if (t.closest('[data-v4p-rclr]')) { e.preventDefault(); W.clicks++; clearRecent(); return; }
  }, false);

  /* 최근 본 여행지 기록 — 명소 카드(상세)·TOP 6 카드 클릭 시 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var jd = t.closest('.js-detail');
    if (!jd) return;
    var host = jd.closest('[data-id]') || jd;
    var id = host ? host.getAttribute('data-id') : null;
    if (id) record(id);
  }, true);

  /* 드로어가 열리면 최근 본 여행지 접기 + 개수 갱신 */
  try {
    var mm = $('#menuModal');
    if (mm && window.MutationObserver) new MutationObserver(function () {
      if (!mm.hidden) {
        recCount();
        var rp = $('#v4pRecent'); if (rp) rp.hidden = true;
        var rb = $('[data-v4p-recent]'); if (rb) rb.setAttribute('aria-expanded', 'false');
      } else { try { spy(); } catch (e) {} }
    }).observe(mm, { attributes: true, attributeFilter: ['hidden'] });
  } catch (e) {}

  /* 언어 전환 시 동적 문구 갱신 */
  function onLang() {
    try { updatePetCount(); } catch (e) {}
    var rp = $('#v4pRecent'); if (rp && !rp.hidden) renderRecent();
  }
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.closest && t.closest('[data-lang]')) setTimeout(onLang, 220);
  }, true);
  try {
    if (window.MutationObserver) new MutationObserver(function () { setTimeout(onLang, 120); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  } catch (e2) {}

  /* ── 초기화 ── */
  function init() {
    recCount();
    bootPetCount();
    try { spy(); } catch (e) {}
    setTimeout(function () { try { updatePetCount(); } catch (e) {} }, 900);
    setTimeout(function () { try { updatePetCount(); } catch (e) {} }, 2400);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  W.setTab = setTab; W.goHubPlaces = goHubPlaces; W.goRegionPlaces = goRegionPlaces; W.goPet = goPet; W.goLangCard = goLangCard;
  W.goBiz = goBiz; W.openBiz = openBiz; W.runChip = runChip; W.openCity = openCity;
  W.record = record; W.recentList = readRec; W.renderRecent = renderRecent; W.toggleRecent = toggleRecent; W.clearRecent = clearRecent;
  W.petCounts = petCounts; W.updatePetCount = updatePetCount;
})();

/* v4s:built */
/* ══ 전국도착 v4s — 3박 4일 코스 · 한달살이·워케이션 허브 · GA4 전환 이벤트 ══
   ① 3박 4일: T.day_3 · #itinDays · #itinDetail [data-dspan="3"] · buildItinerary 4일 · .ics 4일 · 공유 DAY 4 · 저장/복원 days=3
   ② 한달살이·워케이션 허브(#v4sMonthStay): 17개 시·도 칩(별칭) · 🐾 반려견 토글 · 실집계 숙소·작업 카페·생활 인프라 · 숙소4·렌터카5·공식6 외부 연결
   ③ GA4(G-75JMC6HYLZ · PII 0): place_click · external_link_click · month_stay_open · b2g_inquiry_submit · b2b_inquiry_submit · pet_hub_open · lang_switch
   기존 window.__JD / window.__JD_STATE / window.__JD_T / window.__JD_V4P 만 사용한다. */
(function () {
  'use strict';
  if (window.__JD_V4S) return;
  var VER = 'v4u';
  var GA_ID = 'G-75JMC6HYLZ';
  var COUNTS = {"total":{"stays":1154,"cafes":971,"infra":382,"petStays":136,"petCafes":101},"bySido":{"seoul":{"stays":92,"cafes":107,"infra":18,"petStays":3,"petCafes":7},"incheon":{"stays":65,"cafes":68,"infra":10,"petStays":13,"petCafes":5},"gyeonggi":{"stays":118,"cafes":93,"infra":24,"petStays":8,"petCafes":3},"gangwon":{"stays":112,"cafes":97,"infra":132,"petStays":64,"petCafes":42},"daejeon":{"stays":48,"cafes":41,"infra":12,"petStays":2,"petCafes":3},"sejong":{"stays":28,"cafes":59,"infra":5,"petStays":2,"petCafes":3},"chungbuk":{"stays":56,"cafes":35,"infra":9,"petStays":3,"petCafes":3},"chungnam":{"stays":72,"cafes":60,"infra":9,"petStays":5,"petCafes":4},"gwangju":{"stays":48,"cafes":56,"infra":12,"petStays":2,"petCafes":3},"jeonbuk":{"stays":64,"cafes":34,"infra":13,"petStays":4,"petCafes":5},"jeonnam":{"stays":72,"cafes":31,"infra":13,"petStays":5,"petCafes":4},"busan":{"stays":87,"cafes":77,"infra":14,"petStays":3,"petCafes":3},"daegu":{"stays":60,"cafes":56,"infra":11,"petStays":4,"petCafes":5},"ulsan":{"stays":55,"cafes":32,"infra":10,"petStays":3,"petCafes":3},"gyeongbuk":{"stays":78,"cafes":54,"infra":13,"petStays":4,"petCafes":3},"gyeongnam":{"stays":65,"cafes":55,"infra":14,"petStays":4,"petCafes":3},"jeju":{"stays":34,"cafes":16,"infra":63,"petStays":7,"petCafes":2}}};
  var W = window.__JD_V4S = { version: VER, sent: 0, events: {}, counts: COUNTS };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function ST() { return (window.__JD && window.__JD.state) ? window.__JD.state : null; }
  function lang() {
    var s = ST(); if (s && s.lang) return s.lang;
    var d = String(document.documentElement.getAttribute('lang') || 'ko');
    return d.indexOf('zh') === 0 ? 'zh' : (d === 'en' || d === 'ja') ? d : 'ko';
  }
  function T(k) {
    try {
      var d = window.__JD_T;
      if (d && d[k]) {
        var i = lang() === 'en' ? 1 : lang() === 'ja' ? 2 : lang() === 'zh' ? 3 : 0;
        var v = d[k][i] != null ? d[k][i] : d[k][0];
        if (v != null) return String(v);
      }
    } catch (e) {}
    return k;
  }
  function TF(k, a, b, c) {
    return String(T(k)).replace(/\{0\}/g, a == null ? '' : a).replace(/\{1\}/g, b == null ? '' : b).replace(/\{2\}/g, c == null ? '' : c);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function str(v, n) {
    v = (v == null ? '' : String(v)).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^ +| +$/g, '');
    n = n || 100;
    return v.length > n ? v.slice(0, n) : v;
  }
  function motion() { try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; } catch (e) { return 'smooth'; } }

  /* ── ⓪ GA4 전송 레이어 — gtag 있으면 실제 전송, 없으면(미니앱 오프라인) 큐에만 적재 ── */
  var A = window.__JD_ANALYTICS;
  if (!A) {
    A = window.__JD_ANALYTICS = { version: '1.0', id: GA_ID, queue: [], max: 300, sent: 0 };
    A.send = function (name, params) {
      var p = params || {}, q = {}, k;
      for (k in p) if (Object.prototype.hasOwnProperty.call(p, k)) q[k] = p[k];
      q.ts = Date.now();
      if (A.queue.length >= A.max) A.queue.shift();
      A.queue.push([name, q]);
      try {
        if (typeof window.gtag === 'function') window.gtag('event', name, p);
        else if (window.dataLayer && window.dataLayer.push) { var o = { event: name }; for (k in p) if (Object.prototype.hasOwnProperty.call(p, k)) o[k] = p[k]; window.dataLayer.push(o); }
      } catch (e) {}
      A.sent++;
      return true;
    };
    A.flush = function () { return 0; };
  }
  var lastSig = '', lastAt = 0;
  function send(name, params) {
    var p = params || {};
    var sig = name + '|' + JSON.stringify(p);
    var now = Date.now();
    if (sig === lastSig && now - lastAt < 450) return false;
    lastSig = sig; lastAt = now;
    try { A.send(name, p); } catch (e) { return false; }
    W.sent++; W.events[name] = (W.events[name] || 0) + 1;
    return true;
  }
  W.send = send; W.analytics = A; W.str = str; W.lang = lang;

  /* ── ① place_click — 카드·TOP6·일정·동선·최근 본 여행지 → 상세 (장소 id·이름·지역·구·분류만) ── */
  function findPlace(id) {
    var s = ST();
    var ps = (s && s.region && s.region.places) || [];
    for (var i = 0; i < ps.length; i++) if (ps[i] && ps[i].id === id) return ps[i];
    return null;
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    try {
      var rec = t.closest('[data-v4p-rgo]');
      if (rec) {
        var rb = rec.querySelector('b');
        send('place_click', { place_id: str(rec.getAttribute('data-v4p-rgo') || '', 100), label: str(rb ? rb.textContent : '', 100), region: str(rec.getAttribute('data-v4p-rsido') || '', 40), source: 'recent' });
        return;
      }
      var jd = t.closest('.js-detail');
      if (jd) {
        var pid = jd.getAttribute('data-id');
        var host = jd.closest('[data-id]');
        if (!pid && host) pid = host.getAttribute('data-id');
        if (!pid || pid.indexOf('hub:') === 0) return;
        var src = jd.closest('#top6Sec') ? 'top6' : jd.closest('.itin-out') ? 'itin' : jd.closest('#routeCard') ? 'route' : jd.closest('.pcard') ? 'card' : 'detail';
        var p = findPlace(pid), s = ST();
        send('place_click', {
          place_id: str(pid, 100), label: str(p ? p.name : '', 100), region: str((s && s.regionId) || '', 40),
          city: str(p ? (p.district || '') : '', 40), category: str(p ? (p.cat || '') : '', 30), source: src
        });
      }
    } catch (e) {}
  }, true);

  /* ── ② external_link_click — 외부 예약·지도·공식 페이지 (tel:/mailto: 는 link_type 만 · 번호·주소 금지) ── */
  var CREDIT_HOST = { 'commons.wikimedia.org': 1, 'creativecommons.org': 1, 'web.archive.org': 1, 'www.kogl.or.kr': 1, 'flickr.com': 1, 'www.flickr.com': 1, '500px.com': 1, 'www.500px.com': 1, 'en.wikipedia.org': 1, 'ko.wikipedia.org': 1, 'www.wikidata.org': 1 };
  function hostType(host, path) {
    if (host === 'map.naver.com' || host === 'map.kakao.com' || host === 'm.map.kakao.com' || host === 'maps.google.com' || (host === 'www.google.com' && path.indexOf('/maps') === 0)) return 'map';
    if (host === 'search.naver.com') return 'search';
    if (host === 'www.youtube.com' || host === 'youtube.com' || host === 'youtu.be' || host === 'www.instagram.com' || host === 'instagram.com') return 'sns';
    if (/(^|\.)(go\.kr|or\.kr)$/.test(host)) return 'official';
    return 'web';
  }
  function extTrack(a) {
    var href = String(a.getAttribute('href') || '').replace(/^\s+|\s+$/g, '');
    if (!href) return false;
    var low = href.toLowerCase();
    if (low.indexOf('tel:') === 0) { send('external_link_click', { link_type: 'tel' }); return true; }
    if (low.indexOf('mailto:') === 0) { send('external_link_click', { link_type: 'email' }); return true; }
    if (low.indexOf('http:') !== 0 && low.indexOf('https:') !== 0) return false;
    var u; try { u = new URL(href, location.href); } catch (e) { return false; }
    if (u.origin === location.origin) return false;
    var host = (u.hostname || '').toLowerCase();
    if (!host || CREDIT_HOST[host]) return false;
    if (host === 'docs.google.com' || host === 'script.google.com' || host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com' || host === 'www.googletagmanager.com' || host === 'www.google-analytics.com') return false;
    if (a.closest && a.closest('#adminPanel,#v30AdminReqList,#v49mAdminBody')) return false;
    var type = hostType(host, u.pathname || '');
    if (a.classList && a.classList.contains('book-btn')) type = 'booking';
    var lt = a.getAttribute('data-v4s-lt') || '';
    if (lt) type = lt;
    var label = str(a.getAttribute('aria-label') || a.textContent || '', 90);
    var ep = { link_type: type, host: host, label: label };
    if (lt) { var c = a.getAttribute('data-v4s-city') || ''; if (c) ep.city = str(c, 40); }
    else { var s = ST(); if (s && s.regionId) ep.region = str(s.regionId, 40); }
    send('external_link_click', ep);
    return true;
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    try { var a = t.closest('a[href]'); if (a) extTrack(a); } catch (e) {}
  }, true);

  /* ── ③ pet_hub_open · lang_switch ── */
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    try {
      var g = t.closest('[data-v4p-go="pet"]');
      if (g) {
        var src = g.closest('#menuModal') ? 'drawer' : (g.id === 'v4pPetCard' ? 'niche_card' : 'link');
        send('pet_hub_open', { source: src });
      }
    } catch (e) {}
    try {
      var lb = t.closest('[data-lang]');
      if (lb) {
        var to = lb.getAttribute('data-lang') || '';
        if (to === 'ko' || to === 'en' || to === 'ja' || to === 'zh') {
          var from = lang();
          if (from !== to) send('lang_switch', { from_lang: from, to_lang: to });
        }
      }
    } catch (e2) {}
  }, true);

  /* ── ④ b2g_inquiry_submit · b2b_inquiry_submit — #partnerForm 제출 시 유형·시·도만 (PII 0) ── */
  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    if (!f || f.id !== 'partnerForm') return;
    try {
      if (f.getAttribute('aria-busy') !== 'true') return;
      var blob = String(($('#pKind') || {}).value || '') + ' ' + String(($('#pProduct') || {}).value || '') + ' ' + String(($('#pMsg') || {}).value || '');
      var type = /지자체|관광재단|실증/.test(blob) ? 'b2g' : (/입점|파트너/.test(blob) ? 'b2b' : '');
      if (!type) return;
      var sv = String(($('#pSido') || {}).value || '');
      var s = ST(), sid = 'other', arr = (s && s.sidos) || [];
      for (var i = 0; i < arr.length; i++) if (arr[i].ko === sv || arr[i].id === sv) { sid = arr[i].id; break; }
      send(type === 'b2g' ? 'b2g_inquiry_submit' : 'b2b_inquiry_submit', { city: str(sid, 40), inquiry_type: type });
    } catch (e) {}
  }, false);

  /* ══════════ 한달살이 · 워케이션 허브 ══════════ */
  var CAFE_RE = /카페|커피|로스터리|베이커리|북카페|디저트|찻집|제과/;
  var S = { sido: '', pet: false, loading: false, err: false, req: 0, cache: {} };
  var PLAT_BRAND = {
    mrmention: 'v4sLinkMrmention', liveanywhere: 'v4sLinkLiveanywhere', 'naver-stay': 'v4sLinkNaverStay', airbnb: 'v4sLinkAirbnb',
    socar: 'v4sLinkSocar', carmore: 'v4sLinkCarmore', lotte: 'v4sLinkLotte', skrent: 'v4sLinkSkrent', 'naver-rent': 'v4sLinkNaverRent',
    visitkorea: 'v4sLinkVisitkorea', knto: 'v4sLinkKnto', 'wk-guide': 'v4sLinkWkGuide', 'gw-worcation': 'v4sLinkGwWk',
    'busan-worcation': 'v4sLinkBusanWk', hyuil: 'v4sLinkHyuil'
  };

  function hasData() { var s = ST(); return !!(s && s.sidos && s.sidos.length >= 17); }
  function sidMeta(id) {
    var s = ST(), arr = (s && s.sidos) || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  function sidoName(id) {
    var m = sidMeta(id); if (!m) return id;
    var l = lang();
    return l === 'en' ? (m.en || m.short) : l === 'ja' ? (m.ja || m.short) : l === 'zh' ? (m.zh || m.short) : m.short;
  }
  function sidoBrand(id) {
    var m = sidMeta(id); if (!m) return id;
    var l = lang();
    return l === 'en' ? (m.brandEn || m.short) : l === 'ja' ? (m.brandJa || m.short) : l === 'zh' ? (m.brandZh || m.short) : m.brand;
  }
  function aggregate(region) {
    var o = { stays: [], cafes: [], mart: [], market: [], park: [], fuel: [] };
    var ps = (region && region.places) || [];
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i]; if (!p) continue;
      var c = p.cat;
      if (c === 'stay') o.stays.push(p);
      else if (c === 'eat' && CAFE_RE.test((p.summary || '') + ' ' + (p.name || '') + ' ' + (p.kind || ''))) o.cafes.push(p);
      else if (c === 'mart') o.mart.push(p);
      else if (c === 'market') o.market.push(p);
      else if (c === 'park') o.park.push(p);
      else if (c === 'fuel') o.fuel.push(p);
    }
    return o;
  }
  function statsFor(region) {
    var a = aggregate(region), ps = 0, pc = 0, i;
    for (i = 0; i < a.stays.length; i++) if (a.stays[i].pet === true) ps++;
    for (i = 0; i < a.cafes.length; i++) if (a.cafes[i].pet === true) pc++;
    return { a: a, nStay: a.stays.length, nCafe: a.cafes.length, infra: a.mart.length + a.market.length + a.park.length + a.fuel.length, petStays: ps, petCafes: pc };
  }
  function distLabel(region, did) {
    var ds = (region && region.districts) || [];
    for (var i = 0; i < ds.length; i++) if (ds[i].id === did) {
      var d = ds[i], l = lang();
      if (l === 'ko') return d.brand || d.ko || did;
      var b = d.brandTr || {};
      return b[l] || b.en || d.brand || d.ko || did;
    }
    return '';
  }
  function pName(p) { var l = lang(); if (l !== 'ko' && p.nameTr && p.nameTr[l]) return p.nameTr[l]; return p.name || ''; }
  function pKind(p) { var l = lang(); if (l !== 'ko') { var k = p.kindTr && (p.kindTr[l] || p.kindTr.en); return k || ''; } return p.kind || ''; }
  function itemHTML(p, region, sid) {
    var tag = distLabel(region, p.district), kd = pKind(p), meta = [];
    if (kd) meta.push(kd);
    if (typeof p.rating === 'number') meta.push('★ ' + p.rating);
    var h = '<li class="v4s-it"><button type="button" class="v4s-it-b" data-v4s-place="' + esc(p.id) + '" data-v4s-psid="' + esc(sid) + '">';
    h += '<span class="v4s-it-h"><b class="v4s-it-n">' + esc(pName(p)) + '</b>';
    if (tag) h += '<span class="v4s-it-tag">' + esc(tag) + '</span>';
    if (p.pet === true) h += '<span class="v4s-it-pet" aria-hidden="true">🐾</span>';
    h += '</span>';
    if (meta.length) h += '<span class="v4s-it-m">' + esc(meta.join(' · ')) + '</span>';
    return h + '</button></li>';
  }
  function linkFor(plat, sid) {
    var m = sidMeta(sid) || { short: '' };
    var short = m.short || '';
    if (plat === 'mrmention') return MR_SLUG[sid] ? ('https://www.mrmention.co.kr/monthly-stay/' + MR_SLUG[sid]) : 'https://www.mrmention.co.kr/';
    if (plat === 'liveanywhere') return 'https://www.liveanywhere.me/ko/accommodations/search-result?view-category-id=4';
    if (plat === 'naver-stay') return 'https://search.naver.com/search.naver?where=nexearch&sm=top_hty&fbm=0&ie=utf8&query=' + encodeURIComponent((short || '한국') + ' 한달살이 숙소');
    if (plat === 'airbnb') return 'https://www.airbnb.co.kr/s/' + encodeURIComponent((short || '대한민국') + '--대한민국') + '/homes';
    if (plat === 'socar') return 'https://www.socar.kr/';
    if (plat === 'carmore') return 'https://carmore.kr/home/rent';
    if (plat === 'lotte') return 'https://www.lotterentacar.net/hp/kor/main/index.do';
    if (plat === 'skrent') return 'https://rent.skdirect.co.kr/short-rent/';
    if (plat === 'naver-rent') return 'https://search.naver.com/search.naver?where=nexearch&sm=top_hty&fbm=0&ie=utf8&query=' + encodeURIComponent((short || '한국') + ' 렌트카');
    if (plat === 'visitkorea') return 'https://korean.visitkorea.or.kr/';
    if (plat === 'knto') return 'https://www.knto.or.kr/';
    if (plat === 'wk-guide') return 'https://korean.visitkorea.or.kr/detail/rem_detail.do?cotid=9a344339-0781-459a-8576-395b86ff24f3';
    if (plat === 'gw-worcation') return 'https://worcation.co.kr/gw';
    if (plat === 'busan-worcation') return 'https://www.busaness.com/';
    if (plat === 'hyuil') return 'https://thehyuil.co.kr/programs/search?group=kto-workation&tab=list&page=1';
    return '';
  }
  var MR_SLUG = { seoul: 'seoul', busan: 'busan', gangwon: 'gangwon', jeju: 'jeju' };

  function paintChips() {
    var cs = $$('.v4s-chip[data-v4s-city]');
    for (var i = 0; i < cs.length; i++) {
      var id = cs[i].getAttribute('data-v4s-city'), tx = sidoBrand(id);
      if (cs[i].textContent !== tx) cs[i].textContent = tx;
      cs[i].setAttribute('aria-pressed', id === S.sido ? 'true' : 'false');
    }
    var pb = $('#v4sPetToggle');
    if (pb) { pb.setAttribute('aria-pressed', S.pet ? 'true' : 'false'); pb.setAttribute('data-v4s-pet', S.pet ? '1' : '0'); }
  }
  function updateLinks() {
    var sid = S.sido || 'seoul';
    var as = $$('a[data-v4s-lt]');
    for (var i = 0; i < as.length; i++) {
      var a = as[i], plat = a.getAttribute('data-v4s-plat') || '';
      var href = linkFor(plat, sid); if (href) a.setAttribute('href', href);
      a.setAttribute('data-v4s-city', sid);
      var key = PLAT_BRAND[plat] || '';
      var nm = key ? T(key) : plat;
      a.setAttribute('aria-label', a.getAttribute('data-v4s-lt') === 'official_program' ? nm : (nm + ' · ' + sidoName(sid)));
    }
  }
  function render() {
    var body = $('#v4sBody'); if (!body) return;
    if (!S.sido) { body.innerHTML = '<p class="v4s-empty">' + esc(T('v4sPickSido')) + '</p>'; return; }
    if (S.loading && !S.cache[S.sido]) { body.innerHTML = '<p class="v4s-empty">' + esc(T('v4sLoading')) + '</p>'; return; }
    if (S.err && !S.cache[S.sido]) {
      body.innerHTML = '<div class="v4s-err"><p class="v4s-empty">' + esc(T('v4sLoadErr')) + '</p><button type="button" class="btn ghost sm" data-v4s-retry="1">' + esc(T('v4sRetry')) + '</button></div>';
      return;
    }
    var region = S.cache[S.sido]; if (!region) { body.innerHTML = ''; return; }
    var st = statsFor(region), a = st.a;
    var stays = a.stays, cafes = a.cafes;
    if (S.pet) {
      stays = stays.filter(function (p) { return p.pet === true; });
      cafes = cafes.filter(function (p) { return p.pet === true; });
    }
    var infraN = st.infra;
    var h = '<p class="v4s-cur"><span class="v4s-cur-c">' + esc(TF('v4sCity', sidoName(S.sido))) + '</span> <span class="v4s-cur-s">' + esc(TF('v4sSum', stays.length, cafes.length, infraN)) + '</span></p>';
    if (S.pet) h += '<p class="v4s-petnote">' + esc(TF('v4sPetOn', st.petStays, st.petCafes)) + '</p>';
    h += '<div class="v4s-grid">';
    h += '<section class="v4s-col v4s-col-stay"><h3 class="v4s-ch">' + esc(T('v4sTStay')) + ' <b class="v4s-n">' + esc(TF('v4sPn', stays.length)) + '</b></h3>';
    h += stays.length ? ('<ul class="v4s-list">' + stays.map(function (p) { return itemHTML(p, region, S.sido); }).join('') + '</ul>') : ('<p class="v4s-empty">' + esc(T(S.pet ? 'v4sPetNoStay' : 'v4sNoStay')) + '</p>');
    h += '</section>';
    h += '<section class="v4s-col v4s-col-cafe"><h3 class="v4s-ch">' + esc(T('v4sTCafe')) + ' <b class="v4s-n">' + esc(TF('v4sPn', cafes.length)) + '</b></h3>';
    h += cafes.length ? ('<ul class="v4s-list">' + cafes.map(function (p) { return itemHTML(p, region, S.sido); }).join('') + '</ul>') : ('<p class="v4s-empty">' + esc(T(S.pet ? 'v4sPetNoCafe' : 'v4sNoCafe')) + '</p>');
    h += '</section>';
    h += '<section class="v4s-col v4s-col-infra"><h3 class="v4s-ch">' + esc(T('v4sTInfra')) + ' <b class="v4s-n">' + esc(TF('v4sPn', infraN)) + '</b></h3>';
    var groups = [
      ['v4sTMart', a.mart.concat(a.market).sort(function (x, y) { return (y.rating || 0) - (x.rating || 0); })],
      ['v4sTPark', a.park], ['v4sTFuel', a.fuel]
    ];
    for (var g = 0; g < groups.length; g++) {
      var gk = groups[g][0], arr = groups[g][1];
      h += '<div class="v4s-ing"><p class="v4s-inh">' + esc(T(gk)) + ' <b class="v4s-n">' + esc(TF('v4sPn', arr.length)) + '</b></p>';
      h += arr.length ? ('<ul class="v4s-list v4s-list-sm">' + arr.map(function (p) { return itemHTML(p, region, S.sido); }).join('') + '</ul>') : ('<p class="v4s-empty v4s-empty-sm">' + esc(T('v4sNone')) + '</p>');
      h += '</div>';
    }
    h += '</section>';
    h += '</div><p class="v4s-legend">' + esc(T('v4sLegend')) + '</p>';
    body.innerHTML = h;
  }
  function defaultSido() {
    try { var v = localStorage.getItem('jd.v4s.month.sido'); if (v && sidMeta(v)) return v; } catch (e) {}
    return 'seoul';
  }
  function loadSido(sid) {
    if (!sid || !hasData()) return;
    if (!sidMeta(sid)) sid = 'seoul';
    S.sido = sid;
    try { localStorage.setItem('jd.v4s.month.sido', sid); } catch (e) {}
    paintChips(); updateLinks();
    if (S.cache[sid]) { S.loading = false; S.err = false; render(); return; }
    var req = ++S.req;
    S.loading = true; S.err = false;
    render();
    var pr;
    try { pr = (window.__JD && window.__JD.fetchRegionJson) ? window.__JD.fetchRegionJson(sid) : Promise.reject(new Error('no-fetch')); } catch (e) { pr = Promise.reject(e); }
    Promise.resolve(pr).then(function (region) {
      if (req !== S.req) return;
      if (!region || !region.places) { S.loading = false; S.err = true; render(); return; }
      S.cache[sid] = region; S.loading = false; S.err = false;
      render();
    }, function () {
      if (req !== S.req) return;
      S.loading = false; S.err = true;
      render();
    });
  }
  function ensureDefault() {
    if (!hasData()) { setTimeout(ensureDefault, 220); return; }
    if (S.sido) { if (!S.cache[S.sido] && !S.loading && !S.err) loadSido(S.sido); else { paintChips(); updateLinks(); render(); } return; }
    loadSido(defaultSido());
  }

  /* 진입 — 특화 2축 아래 배너 카드 · 드로어 빠른 메뉴 · 직접 해시(#v4sMonthStay) */
  function scrollHub() {
    var sec = document.getElementById('v4sMonthStay');
    if (sec && sec.scrollIntoView) { try { sec.scrollIntoView({ behavior: motion(), block: 'start' }); } catch (e) { try { sec.scrollIntoView(); } catch (e2) {} } }
  }
  function goMonth(source) {
    send('month_stay_open', { source: source });
    var s = ST();
    var go = function () { scrollHub(); ensureDefault(); };
    if (s && s.regionId) { try { window.__JD.backToHub(); } catch (e) {} setTimeout(go, 380); } else go();
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    if (t.closest('[data-v4s-go="month"]')) { ev.preventDefault(); goMonth('niche_card'); return; }
    var dr = t.closest('[data-v4s-drawer="month"]');
    if (dr) {
      ev.preventDefault();
      try { if (window.__JD && window.__JD.closeModal) window.__JD.closeModal('menuModal'); } catch (e) {}
      setTimeout(function () { goMonth('drawer'); }, 70);
      return;
    }
  }, false);
  function directOpen() {
    try {
      if (location.hash === '#v4sMonthStay') {
        send('month_stay_open', { source: 'direct' });
        ensureDefault();
      }
    } catch (e) {}
  }
  try { window.addEventListener('hashchange', directOpen); } catch (e) {}

  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    var ch = t.closest('.v4s-chip[data-v4s-city]');
    if (ch) { ev.preventDefault(); loadSido(ch.getAttribute('data-v4s-city')); return; }
    if (t.closest('#v4sPetToggle')) { ev.preventDefault(); S.pet = !S.pet; paintChips(); render(); return; }
    if (t.closest('[data-v4s-retry]')) { ev.preventDefault(); var sid = S.sido || defaultSido(); S.cache[sid] = null; loadSido(sid); return; }
    var pl = t.closest('[data-v4s-place]');
    if (pl) {
      ev.preventDefault();
      var pid = pl.getAttribute('data-v4s-place'), psid = pl.getAttribute('data-v4s-psid');
      if (pid && psid && window.__JD && window.__JD.openSido) window.__JD.openSido(psid, pid);
    }
  }, false);

  function onLang() { if (!hasData()) return; paintChips(); updateLinks(); render(); }
  try {
    if (window.MutationObserver) new MutationObserver(function () { setTimeout(onLang, 90); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  } catch (e) {}
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (t && t.closest && t.closest('[data-lang]')) { setTimeout(onLang, 180); setTimeout(onLang, 600); }
  }, true);

  var tries = 0;
  function boot() {
    if (!document.getElementById('v4sMonthStay')) return;
    if (!hasData() && tries < 100) { tries++; setTimeout(boot, 150); return; }
    paintChips(); updateLinks(); render();
    directOpen();
    try {
      if (window.IntersectionObserver) {
        var sec0 = document.getElementById('v4sMonthStay');
        if (sec0) {
          var io = new IntersectionObserver(function (ents) {
            for (var i = 0; i < ents.length; i++) if (ents[i].isIntersecting) { io.disconnect(); ensureDefault(); break; }
          }, { threshold: 0.15 });
          io.observe(sec0);
        }
      }
    } catch (e3) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  W.setSido = loadSido; W.setPet = function (v) { S.pet = !!v; paintChips(); render(); };
  W.state = function () { return { sido: S.sido, pet: S.pet, loading: !!S.loading, err: !!S.err, sent: W.sent, events: W.events }; };
  W.aggregate = aggregate; W.linkFor = linkFor; W.ensureDefault = ensureDefault; W.render = render;
  W.stats = function (sid) { var r = S.cache[sid]; if (!r) return null; var st = statsFor(r); return { stays: st.nStay, cafes: st.nCafe, infra: st.infra, petStays: st.petStays, petCafes: st.petCafes }; };
  W.goMonth = goMonth;
})();

/* v4t:built */
/* ══ 전국도착 v4t — 반려견 동반 식당·카페 분리 · 입장 조건별 분류 (런타임 분류 · 새 데이터·이미지 0) ══
   ① petKindOf(p): eat → 카페(CAFE_RE — v4s 작업 카페 규칙 동일) vs 식당 · stay → 숙소 · 그 외 → 명소
   ② petFlags(p): all·part·indoor·outdoor·carrier·small·large·check (petg·petr·inout·pnote·pn·(eat)kind/summary 원문)
   ③ #v4tPetBar: 종류 칩(전체·명소·🍽️ 식당·☕ 카페·숙소) + 입장 조건 칩(전체·실내 가능·야외·테라스·케이지·유모차·소형견·사전 확인) facet 실집계
   ④ 카드 뱃지 petBadgesHTML(p) · 허브 반려견 카드 전국 집계 한 줄 · 결과 문구 · 4개 국어 */
(function () {
  'use strict';
  if (window.__JD_V4T) return;
  var VER = 'v4u';
  var CAFE_RE = /카페|커피|로스터리|베이커리|북카페|디저트|찻집|제과/;
  var IND_NO_RE = /실내[^·]{0,10}(불가|제외|제한)|실내 시설 제외|실내 시설은 동반 불가/;
  var KINDS = ['all', 'spot', 'eat', 'cafe', 'stay'];
  var CONDS = ['all', 'indoor', 'outdoor', 'carrier', 'small', 'check'];
  var KKEY = { all: 'v4tKAll', spot: 'v4tKSpot', eat: 'v4tKEat', cafe: 'v4tKCafe', stay: 'v4tKStay' };
  var CKEY = { all: 'v4tCAll', indoor: 'v4tCIndoor', outdoor: 'v4tCOutdoor', carrier: 'v4tCCarrier', small: 'v4tCSmall', check: 'v4tCCheck' };
  var W = window.__JD_V4T = { version: VER, kinds: KINDS, conds: CONDS };

  function $(s, r) { return (r || document).querySelector(s); }
  function ST() { return (window.__JD && window.__JD.state) ? window.__JD.state : null; }
  function T(k) { try { var d = window.__JD_T, row = d && d[k]; if (!row) return k; var l = (ST() && ST().lang) || 'ko'; var i = l === 'en' ? 1 : l === 'ja' ? 2 : l === 'zh' ? 3 : 0; return String(row[i] != null ? row[i] : row[0]); } catch (e) { return k; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  /* ── ① 장소 종류: 명소 · 식당 · 카페 · 숙소 ── */
  function kindOf(p) {
    if (!p || !p.pet) return '';
    if (p.cat === 'stay') return 'stay';
    if (p.cat === 'eat') return CAFE_RE.test((p.summary || '') + ' ' + (p.name || '') + ' ' + (p.kind || '')) ? 'cafe' : 'eat';
    return 'spot';
  }

  /* ── ② 입장 조건 태그 (원문 근거만 — 추측 0) ── */
  function flags(p) {
    var r = p.petr || [], note = (p.pnote || '') + ' ' + (p.pn || '');
    var isEat = p.cat === 'eat', sm = isEat ? (p.summary || '') : '', kd = isEat ? String(p.kind || '') : '';
    var txt = note + ' ' + sm;
    var indNo = r.indexOf('indoor_no') >= 0 || IND_NO_RE.test(note);
    var ind = p.inout === 'indoor' || p.inout === 'both' || r.indexOf('inout') >= 0 || r.indexOf('indoor') >= 0;
    var out = p.inout === 'outdoor' || p.inout === 'both' || r.indexOf('inout') >= 0 || r.indexOf('outdoor') >= 0 || r.indexOf('outdoor_only') >= 0;
    if (!indNo && /실내/.test(note)) ind = true;
    if (/야외|실외|테라스|옥상|루프탑/.test(note)) out = true;
    if (isEat) {
      if (/^실내외/.test(kd)) { ind = true; out = true; }
      else if (/^실내/.test(kd)) ind = true;
      if (/실내/.test(sm) && !/실내[^ ]{0,6}(불가|제외|제한)/.test(sm)) ind = true;
      if (/야외|실외|테라스|옥상|루프탑|운동장/.test(sm)) out = true;
    }
    if (indNo) { ind = false; out = true; }
    var car = r.indexOf('carrier') >= 0 || r.indexOf('stroller') >= 0 || /케이지|이동장|케넬|캐리어|유모차/.test(txt);
    var small = r.indexOf('size_small') >= 0 || r.indexOf('size_sm') >= 0;
    var large = r.indexOf('size_all') >= 0;
    var i, m;
    for (i = 0; i < r.length; i++) {
      m = /^w(\d+)$/.exec(r[i]);
      if (m) { if (+m[1] <= 10) small = true; if (+m[1] >= 15) large = true; }
    }
    if (/소형견|소형/.test(txt)) small = true;
    var wm = /(\d+)\s*kg\s*(이하|미만)/g, w;
    while ((w = wm.exec(txt))) { if (+w[1] <= 10) small = true; }
    if (/전 견종|견종 크기 무관|모든 크기|소·중·대형|대형견/.test(txt)) large = true;
    return { all: p.petg === 'all', part: p.petg === 'part', indoor: ind, outdoor: out, carrier: car, small: small, large: large, check: !(ind || out || car || small || large) };
  }

  function match(p, f) {
    if (!p || !p.pet) return false;
    if (f.petKind && f.petKind !== 'all' && kindOf(p) !== f.petKind) return false;
    if (f.petCond && f.petCond !== 'all' && !flags(p)[f.petCond]) return false;
    return true;
  }
  function kindLabel(k) { return T(KKEY[k] || 'v4tKAll'); }
  function condLabel(c) { return T(CKEY[c] || 'v4tCAll'); }

  /* ── ④ 카드 입장 조건 뱃지 ── */
  function badgesHTML(p) {
    if (!p || !p.pet) return '';
    var f = flags(p), out = [];
    if (f.all) out.push(['all', T('v4qPetAll')]);
    else if (f.part) out.push(['part', T('v4qPetPart')]);
    if (f.indoor) out.push(['indoor', T('v4tCIndoor')]);
    if (f.outdoor) out.push(['outdoor', T('v4tCOutdoor')]);
    if (f.carrier) out.push(['carrier', T('v4tCCarrier')]);
    if (f.small) out.push(['small', T('v4qPR_size_small')]);
    if (f.large) out.push(['large', T('v4tBLarge')]);
    if (f.check) out.push(['check', T('v4tCCheck')]);
    return '<span class="v4t-badges">' + out.map(function (x) { return '<span class="v4t-badge b-' + x[0] + '">' + esc(x[1]) + '</span>'; }).join('') + '</span>';
  }

  /* ── ③ facet 실집계: 현재 district·검색어 + 반대 축 필터 반영 ── */
  function facet(s, dim) {
    var r = s.region, f = s.filters;
    var out = { all: 0, spot: 0, eat: 0, cafe: 0, stay: 0, indoor: 0, outdoor: 0, carrier: 0, small: 0, check: 0 };
    if (!r) return out;
    var q = norm(f.q), mq = window.__JD && window.__JD.matchQ;
    for (var i = 0; i < r.places.length; i++) {
      var p = r.places[i];
      if (!p.pet) continue;
      if (f.district !== 'all' && p.district !== f.district) continue;
      if (q && mq && !mq(p, q)) continue;
      var k = kindOf(p), fl = flags(p);
      if (dim === 'kind') {
        if (f.petCond !== 'all' && !fl[f.petCond]) continue;
        out.all++; out[k]++;
      } else {
        if (f.petKind !== 'all' && k !== f.petKind) continue;
        out.all++;
        for (var c = 1; c < CONDS.length; c++) if (fl[CONDS[c]]) out[CONDS[c]]++;
      }
    }
    return out;
  }

  function chipsHTML(dim, list, cur, cnt, attr) {
    var h = '';
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      h += '<button type="button" class="chip v4t-chip v4t-' + dim + '-chip" ' + attr + '="' + v + '" aria-pressed="' + (cur === v) + '">' +
        esc(dim === 'kind' ? kindLabel(v) : condLabel(v)) + ' <span class="n">' + (cnt[v] || 0) + '</span></button>';
    }
    return h;
  }

  function sync() {
    var s = ST(), bar = $('#v4tPetBar');
    if (!s || !bar) return;
    var f = s.filters;
    if (!f.pet || !s.region) {
      f.petKind = 'all'; f.petCond = 'all';
      if (!bar.hidden) bar.hidden = true;
      if (window.__JD_STATE) { window.__JD_STATE.petKind = 'all'; window.__JD_STATE.petCond = 'all'; }
      return;
    }
    if (KINDS.indexOf(f.petKind) < 0) f.petKind = 'all';
    if (CONDS.indexOf(f.petCond) < 0) f.petCond = 'all';
    bar.hidden = false;
    var kc = $('#v4tKindChips'), cc = $('#v4tCondChips');
    if (kc) kc.innerHTML = chipsHTML('kind', KINDS, f.petKind, facet(s, 'kind'), 'data-v4t-kind');
    if (cc) cc.innerHTML = chipsHTML('cond', CONDS, f.petCond, facet(s, 'cond'), 'data-v4t-cond');
    if (window.__JD_STATE) { window.__JD_STATE.petKind = f.petKind; window.__JD_STATE.petCond = f.petCond; }
  }

  function onBarClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-v4t-kind],[data-v4t-cond]') : null;
    if (!t) return;
    var s = ST(), f = s && s.filters;
    if (!f || !f.pet) return;
    var k = t.getAttribute('data-v4t-kind'), c = t.getAttribute('data-v4t-cond');
    if (k !== null) f.petKind = (k !== 'all' && f.petKind === k) ? 'all' : k;
    else if (c !== null) f.petCond = (c !== 'all' && f.petCond === c) ? 'all' : c;
    try { window.__JD.applyFilters(); } catch (e2) {}
  }

  function init() {
    var bar = $('#v4tPetBar');
    if (bar) bar.addEventListener('click', onBarClick);
    try { sync(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  W.kindOf = kindOf; W.flags = flags; W.match = match; W.kindLabel = kindLabel; W.condLabel = condLabel;
  W.badgesHTML = badgesHTML; W.facet = facet; W.sync = sync;
})();

/* v4u:built */
/* ══ 전국도착 v4u — 테마별 여행 5칩 · 전체 메뉴 관광객/운영 분리 · 숫자 라벨 통일 ══
   ① #v4uChips 5칩(가족여행·커플여행·반려견 동반·겨울여행·당일치기) → W.pending + #v4uPickNote(시·도 안내) →
      시·도가 열리면 openSido 완료 시 자동 적용 (기존 기능만 호출 — 새 데이터·이미지 0)
      family : 간편 일정 th_family + who_family → 일정 짜기   couple : 간편 일정 th_all + who_couple → 일정 짜기
      dog    : __JD_V4P.goPet() 반려견 필터                  winter : 상세 일정 날씨 rain(눈·비 — 실내 우선) → 일정 짜기
      day    : 간편 일정 day_0(당일) → 일정 짜기
   ② GA4 theme_chip_click {theme, position} — __JD_V4S.send (PII 0)
   ③ 언어 전환 시 안내 문구·스와이프 힌트 갱신 */
(function () {
  'use strict';
  if (window.__JD_V4U) return;
  var VER = 'v4u';
  var W = window.__JD_V4U = { version: VER, clicks: 0, pending: '', applied: '', region: '' };
  var THEMES = ['family', 'couple', 'dog', 'winter', 'day'];
  var NOTE_KEY = { family: 'v4uPickFamily', couple: 'v4uPickCouple', dog: 'v4uPickDog', winter: 'v4uPickWinter', day: 'v4uPickDay' };
  var DONE_KEY = { family: 'v4uDoneFamily', couple: 'v4uDoneCouple', dog: 'v4uDoneDog', winter: 'v4uDoneWinter', day: 'v4uDoneDay' };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function ST() { return (window.__JD && window.__JD.state) ? window.__JD.state : null; }
  function lang() {
    var s = ST(); if (s && s.lang) return s.lang;
    var d = String(document.documentElement.getAttribute('lang') || 'ko');
    return d.indexOf('zh') === 0 ? 'zh' : (d === 'en' || d === 'ja') ? d : 'ko';
  }
  function T(k) {
    try {
      var d = window.__JD_T, row = d && d[k];
      if (!row) return k;
      var l = lang(), i = l === 'en' ? 1 : l === 'ja' ? 2 : l === 'zh' ? 3 : 0;
      var v = row[i] != null ? row[i] : row[0];
      return String(v == null ? k : v);
    } catch (e) { return k; }
  }
  function T1(k, a) { return T(k).replace(/\{0\}/g, a == null ? '' : String(a)); }
  function motion() { try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; } catch (e) { return 'smooth'; } }
  function toast(m) { try { window.__JD.toast(m); } catch (e) {} }
  function flash(el) {
    if (!el || !el.classList) return;
    try { el.classList.remove('v4u-flash'); void el.offsetWidth; el.classList.add('v4u-flash'); setTimeout(function () { try { el.classList.remove('v4u-flash'); } catch (e) {} }, 1500); } catch (e2) {}
  }
  function scrollToEl(el, top) {
    if (!el) return;
    if (top != null) el.style.scrollMarginTop = top + 'px';
    try { el.scrollIntoView({ behavior: motion(), block: 'start' }); } catch (e) { try { el.scrollIntoView(); } catch (e2) {} }
  }
  function clickSel(sel) { var b = $(sel); if (!b) return false; try { b.click(); } catch (e) {} return true; }

  /* ── ② GA4 theme_chip_click {theme, position} ── */
  function track(theme, pos) {
    var p = { theme: String(theme || '').slice(0, 20), position: pos };
    try { if (window.__JD_V4S && typeof window.__JD_V4S.send === 'function') { window.__JD_V4S.send('theme_chip_click', p); return true; } } catch (e) {}
    return false;
  }

  /* ── ① 칩 상태·안내 문구 ── */
  function paintNote() {
    var note = $('#v4uPickNote'); if (!note) return;
    var tx = note.querySelector('.v4u-pick-tx');
    if (W.pending && NOTE_KEY[W.pending]) {
      if (tx) tx.textContent = T(NOTE_KEY[W.pending]);
      note.setAttribute('data-v4u-for', W.pending);
      note.hidden = false;
    } else {
      note.hidden = true;
      note.removeAttribute('data-v4u-for');
    }
  }
  function setPending(theme) {
    W.pending = (theme && THEMES.indexOf(theme) >= 0) ? theme : '';
    var chips = $$('#v4uChips [data-v4u-theme]'), i;
    for (i = 0; i < chips.length; i++) chips[i].setAttribute('aria-pressed', chips[i].getAttribute('data-v4u-theme') === W.pending ? 'true' : 'false');
    paintNote();
  }
  function pickScroll() {
    var note = $('#v4uPickNote'); if (!note || note.hidden) return;
    scrollToEl(note, 76); flash(note);
    /* 한달살이 섹션은 화면에 들어올 때 렌더되며 높이가 바뀐다 → 스크롤이 멈춘 뒤 목표 위치를 한 번 더 맞춘다 */
    var tries = 0;
    setTimeout(function settle() {
      if (!note || note.hidden) return;
      var top = note.getBoundingClientRect().top;
      if (top < 40 || top > 140) { try { note.scrollIntoView({ behavior: 'auto', block: 'start' }); } catch (e) {} }
      if (++tries < 7) setTimeout(settle, 200);
    }, 500);
  }
  function fitHint() {
    var c = $('#v4uChips'), h = $('#v4uSwipe'); if (!c) return;
    var ov = c.scrollWidth > c.clientWidth + 1;
    if (ov) { c.classList.remove('v4u-fit'); if (h) h.hidden = false; }
    else { c.classList.add('v4u-fit'); if (h) h.hidden = true; }
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    var el = t.closest('#v4uChips [data-v4u-theme]'); if (!el) return;
    ev.preventDefault();
    var theme = el.getAttribute('data-v4u-theme') || '';
    if (THEMES.indexOf(theme) < 0) return;
    var all = $$('#v4uChips [data-v4u-theme]'), pos = 0, i;
    for (i = 0; i < all.length; i++) { if (all[i] === el) { pos = i + 1; break; } }
    W.clicks++;
    track(theme, pos);
    if (W.pending === theme) { setPending(''); return; }
    setPending(theme);
    setTimeout(pickScroll, 40);
  }, false);

  /* ── ① 시·도가 열리면 대기 중인 테마를 기존 기능으로 실행 ── */
  function applyItin(theme) {
    clickSel('#itinMode [data-itinmode="simple"]');
    if (theme === 'family') { clickSel('#itinTheme [data-theme="th_family"]'); clickSel('#itinWho [data-who="who_family"]'); }
    else if (theme === 'couple') { clickSel('#itinTheme [data-theme="th_all"]'); clickSel('#itinWho [data-who="who_couple"]'); }
    else if (theme === 'day') { clickSel('#itinDays [data-days="day_0"]'); }
    if (!clickSel('#itinGo')) return false;
    var s = ST(), n = (s && s.itinIds) ? s.itinIds.length : 0;
    var out = $('#itinOut');
    setTimeout(function () {
      if (out && !out.hidden) { scrollToEl(out, 84); flash(out); }
      toast(T1(DONE_KEY[theme], n));
    }, 140);
    return true;
  }
  function applyWinter() {
    clickSel('#itinMode [data-itinmode="detail"]');
    clickSel('#itinDetail [data-dw="rain"]');
    clickSel('#itinDetail [data-dspan="1"]');
    if (!clickSel('#itinGo')) return false;
    var s = ST(), n = (s && s.itinIds) ? s.itinIds.length : 0;
    var out = $('#itinOut');
    setTimeout(function () {
      if (out && !out.hidden) { scrollToEl(out, 84); flash(out); }
      toast(T1('v4uDoneWinter', n));
    }, 140);
    return true;
  }
  function applyDog() {
    try { if (window.__JD_V4P && typeof window.__JD_V4P.goPet === 'function') window.__JD_V4P.goPet(); } catch (e) {}
    setTimeout(function () {
      var n = (window.__JD_STATE && window.__JD_STATE.filtered) || 0;
      var el = $('#listTitle') || $('#top6Sec');
      scrollToEl(el, 80); flash(el);
      toast(T1(DONE_KEY.dog, n));
    }, 300);
    return true;
  }
  function apply(theme) {
    var s = ST(); if (!s || !s.region || !s.regionId) return false;
    if (theme === 'family' || theme === 'couple' || theme === 'day') return applyItin(theme);
    if (theme === 'winter') return applyWinter();
    if (theme === 'dog') return applyDog();
    return false;
  }
  function onRegion(sido) {
    if (!W.pending) return false;
    var theme = W.pending;
    var dm = $('#detailModal'); if (dm && !dm.hidden) return false;
    setPending('');
    W.applied = theme; W.region = sido || '';
    setTimeout(function () { apply(theme); }, 80);
    return true;
  }

  function sync() { paintNote(); fitHint(); }
  window.addEventListener('resize', function () { fitHint(); });
  window.addEventListener('hashchange', function () { fitHint(); });
  setTimeout(fitHint, 60); setTimeout(fitHint, 600); setTimeout(fitHint, 1800);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync); else sync();

  W.setPending = setPending; W.onRegion = onRegion; W.apply = apply; W.track = track; W.fitHint = fitHint; W.sync = sync;
})();
