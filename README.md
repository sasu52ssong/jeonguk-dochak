# 전국도착 (Jeonguk Dochak) — 대한민국 17개 시·도 통합 여행 허브 v4o

**대한민국 17개 시·도 여행을 한곳에서** — `강원도착` 수준으로 풀 상세화한 2.0 버전(v2)을 v3·v4로 다듬고, **v4b에서 전국 17개 시·도 데이터 로딩 안정성을 대수술**했습니다. 17개 시·도·**182개 시·군·구 전부에 '겉바속초' 감성 말장난 별칭**을 붙이고, 지역 첫 화면의 시·군 네이밍 칩 바 · 랜덤 히어로 실사진 · TOP 6 카드 레이아웃 수정 · 9개 시·도 Google Maps 실정보 보강을 반영했습니다. 17개 시·도 **7,538곳**(강원 892 · 제주 241 · 15개 시·도 6,405)을 시·도별 JSON으로 비동기 로딩합니다.

- 웹: https://sasu52ssong.github.io/jeonguk-dochak/
- 미니앱: `57b770b2-177f-4897-addb-1844027e791f`
- 브랜드: 전국도착 · Jeonguk Dochak · 全国到着 · 全国到达
- 다국어: 한국어 / English / 日本語 / 中文 (EN·日·中 전환 시 한글 잔여 0건)
- 디자인: 소나무·한지·금빛·청록(#00C4B4) 토큰, 다크/라이트, 모바일·PC 반응형 · **전체 타이포 주아체(Jua) 통일**(v4c)

## v4o 주요 변경 — NoFoP 5건 대체 사진 · 운영자 공식 가이드 7편(✅ 공식) · 글 좋아요(👍)

현진님 지시(3개 버튼 중 `NoFoP 5건` → `다 해줘`)에 따른 전국도착 몫입니다. 비용 0원(무료 Supabase·자유 라이선스 사진만) · `work_gangwon/` 무수정 · 기존 강원도착 테이블 불변 · 모든 DB 변경은 `jk_*` 격리.

- **① NoFoP 5건 → 자유 라이선스 안전 사진 5장 교체**: Wikimedia Commons API 로 라이선스·`NoFoP-South Korea`·`Restrictions` 없음·저작자·제목·설명·카테고리를 확인하고 썸네일을 육안 검수한 사진으로 교체. 480px WebP(`img/v4o-*.webp`, 5장 합 60 KB) + `photo_credits.json` 저작자·라이선스·원본 링크·변경본(`m:1`) 갱신, 화면 `data-nofop` 은 실제 상태대로 `0`. 옛 NoFoP 5장은 저장소에 보존하고 크레딧 `archivedNoFoP` 로 기록(활성 `n:1` 플래그 0).
  - 해운대해수욕장 `v2-busan-haeundae` → `v4o-busan-haeundae` — `Haeundae Beach 20200522 006.jpg` (Mobius6, CC BY-SA 4.0) 백사장·바다·부표만
  - 해운대 엘시티 더샵(전망대) `v2-busan-w-q5961370` → `v4o-busan-w-q5961370` — `(Haeundae) 20210821 130147.jpg` (H. Y. Shin 000, CC0) 건물 없는 해변 풍경
  - 부산국제금융센터(전망대) `v2-busan-w-q15464762` → `v4o-busan-w-q15464762` — `Busan Harbor Bridge1.jpg` (Glabb, CC BY-SA 3.0 · 구조물 PD-structure KOR, ko.wikipedia 부산국제금융센터 문서 대표 사진) 부산항대교·항만 조망
  - 롯데월드타워 서울스카이 `v2-seoul-seoulsky` → `v4o-seoul-seoulsky` — `Han River seen from Lotte World Tower.jpg` (Tristan Surtel, CC BY-SA 4.0) 전망대에서 본 한강
  - 63빌딩 `v2-seoul-w-q22968` → `v4o-seoul-w-q22968` — `63 Building, Seoul (15494846348).jpg` (Aleksandr Zykov, CC BY-SA 2.0) 63빌딩에서 본 한강·여의도
- **② 운영자 공식 가이드 7편 (✅ 공식)**: `jk_posts.official` 컬럼 + 일반 회원 위조 차단 가드 트리거·RLS, 작성자 `sasu52@naver.com`(닉네임 `쏭오빠`)·`official=true`·좋아요 0 시작. 앱 데이터(2026.12)의 주소·운영시간·요금·평점·좌표 직선거리만 인용. 목록·상세에 `✅ 공식` 배지(ko/en/ja/zh) · 공식 글 먼저 정렬(`order=official.desc,created_at.desc`).
- **③ 글 좋아요(👍)**: `jk_post_reactions`(post_id·user_id·kind='like' unique) + `jk_posts.like_count`(집계 트리거로만 갱신) + RLS(공개 SELECT, 본인 INSERT/DELETE, 숨김 글 차단). 목록 카드·상세 모달에 `👍 0` 토글(로그인 전환, 전송 중 잠금, 500ms 쿨다운, 409 중복은 '이미 좋아요' 처리, 실패·오프라인 시 잠금 해제 + 안내).
- **④ 버전**: 서비스워커 `jeonguk-dochak-v4o`, `?v=4o`, PRODID `-//JeongukDochak//v4o//KO`, 미니앱 20,029.3 KB / 20,480 KB (여유 450.7 KB).
- **검증**: API 스모크 `v4o_work/api_smoke_v4o.py` 71/71 · 모의 UI `v4o_work/mock_like_test.py` 18/18 · `verify_v4o.py` 로컬·라이브 4뷰포트 + 미니앱 오프라인.

## v4n 주요 변경 — 강원도착 v49v 이식: 회원 로그인 · 방문자 커뮤니티 · 분실물 · 정보 오류 제보(관리자 승인) · 일정 저장

현진님 지시(`전국도착에 회원·커뮤니티·제보·일정 저장 이식해줘`)로 강원도착 v49v에서 이미 운영 중인 Supabase 기반 기능 세트를 **같은 무료 Supabase 프로젝트**(서울 리전 `qbgoifxacvricbonvoig`, 비용 0원)에 **`jk_*` 접두 테이블로 격리**해 전국도착에 그대로 이식했습니다. 강원도착의 기존 테이블·RLS·계정(`sasu52@naver.com`, `role='admin'`)은 손대지 않았습니다.

- **① 회원 로그인·회원가입·비밀번호 재설정**: 이메일 회원(비밀번호 8자+) · 닉네임 1~20자 · 가입 확인 메일 · `비밀번호를 잊으셨어요?` 재설정 메일 · 재설정 링크(`#type=recovery` 해시)로 들어오면 **새 비밀번호 설정** 모달 · 로그인 상태 유지(localStorage)/해제(sessionStorage) · 닉네임 변경 · 헤더 👤 버튼·더 보기 메뉴·커뮤니티 로그인 바에서 진입. Supabase JS SDK/CDN 없이 **경량 REST(fetch) 클라이언트**로 구현해 미니앱 용량을 아꼈습니다.
- **② DB `jk_*` 격리(강원도착과 데이터 분리 · 계정 공유)**: `public.jk_posts`(커뮤니티 글) · `public.jk_comments`(댓글) · `public.jk_lost_items`(분실물 신고·습득) · `public.jk_saved_plans`(회원별 일정 저장) · `public.jk_place_reports`(정보 오류 제보) + 공개 뷰 `public.jk_approved_place_overrides`(장소·항목별 최신 승인 1건, 4개 컬럼만 공개). RLS 정책 20개 · 트리거 15개 · 인덱스 18개, `force row level security`(저장·제보). 공유: `auth.users`·`public.profiles`·`public.v49_is_admin()`.
- **③ 방문자 커뮤니티**: 카테고리 `후기·질문·동행·꿀팁·자유` × **17개 시·도 필터** · 제목·내용·닉네임 검색 · 글쓰기·수정·내 글 삭제(2단계) · 관리자 숨김/복원 · 댓글·댓글 삭제(2단계). 로그인한 회원만 작성·댓글, 목록·상세는 비로그인도 열람.
- **④ 분실물 신고·습득**: `분실 신고/습득 신고` × `찾는 중·보관 중/해결 완료` × 17개 시·도 필터 · 장소·물건·날짜·설명·연락 힌트(민감 개인정보 금지 안내) · 내 글 해결/되돌리기·수정·삭제.
- **⑤ 정보 오류 제보 → 관리자 승인 → 카드 반영**: 관광지 카드·상세의 `🚩 정보 오류 제보` 버튼 → 8개 항목(영업시간·요금·주차·대중교통·반려견·주소·휴무·폐업·기타) · 현재 표시값 · 수정 제안(2~500자) · 근거 링크(http/https 검증) → `내 정보 제보`(대기/반영 완료/반려). 같은 항목 대기 중복은 부분 유니크 인덱스로 409 안내. `🔒 관리자 잠금`(SHA-256 `828852`) + Supabase `role='admin'` **이중 확인** 뒤 `🛡️ 정보 오류 제보 관리`에서 승인·반려·메모 · 2단계 삭제. 승인되면 관광지 카드·상세에 **`✅ 제보 반영 · 항목: 수정 내용 (날짜)`** 배지가 즉시 표시됩니다(공개 뷰 조회).
- **⑥ 일정 저장**: 맞춤 일정 결과·내 동선 요약의 `💾 내 계정에 저장` → `📂 내 저장 일정`에서 불러오기(해당 시·도로 이동해 일정·동선 복원) · 이름 수정 · 2단계 삭제. RLS로 **본인만** 조회·수정·삭제.
- **⑦ 스팸 방지**: 프론트 허니팟 3폼(글·제보·댓글, `hp-field v4n-hp`) · 전송 중 잠금 · 쿨다운(댓글 10초·글/분실물/제보 30초) + DB `BEFORE INSERT` 트리거(댓글 5초·글/분실물/제보 15초, 관리자·비로그인 예외) · `author_id/reporter_id` 위조·`status` 조작·`hidden` 위조는 RLS/트리거로 차단.
- **⑧ 4개 언어·안내 문구**: `v4n*` T 키 200여 개를 ko/en/ja/zh로 추가(EN·日·中 한글 0) · 푸터 개인정보 안내(footNote)에 회원 이메일·닉네임·게시글·댓글·분실물·제보·저장 일정이 Supabase(서울 리전)에 보관되며 비밀번호는 저장하지 않는다는 문구를 반영.
- **⑨ 오프라인 미니앱 안전 폴백**: 네트워크가 닫힌 미니앱에서는 로그인·커뮤니티·제보·저장 요청이 실패해도 깨지지 않고 **"지금은 서버에 연결할 수 없어요 — 오프라인(미니앱)에서는 보기만 가능…"** 안내 + `다시 시도` 버튼으로 폴백. 지도·검색·일정·.ics 등 기존 기능은 그대로 동작.
- **⑩ 미니앱 용량**: `miniapp/index.html` **20,034.5 KB / 20,480 KB (여유 445.5 KB)** — 빌드 시 강원도착 툴체인의 terser로 압축 + 지역 변수명 축약(정적 검사가 보는 이름 `V4J_DIST`·`v4jSuggest`·`v4jBuildIcs`·`v4kHoneypotFilled`·`v4jKeepFocus`·`v4lCreditHTML` 등은 reserved로 보존) + CSS 경량화. 사용자 가시 사진·`NoFoP` 5건·크레딧 273항목·7,538곳/182개 시·군·구 데이터는 그대로.
- **버전**: 서비스워커 `jeonguk-dochak-v4n`(`assets/app.css?v=4n`·`assets/app.js?v=4n`), 푸터·README `전국도착 v4n`, `.ics` PRODID `-//JeongukDochak//v4n//KO`. 라이브 `https://sasu52ssong.github.io/jeonguk-dochak/?v=4n`.
- **검증**: ① DB/RLS/트리거 API 스모크 `v4n_work/api_smoke.py` **115/115 통과**(임시 계정 2개 생성 → 일반 회원 교차 격리 78 · 관리자 승인/반려/삭제·rate limit 예외 37 → 테스트 행·임시 계정 전부 삭제, `auth.users`=1·`profiles`=1·`admin_ok`=1, 강원도착 6개 테이블 행 수 불변) ② 프론트 통합(모의 Supabase 응답) `v4n_work/mock_ui_test.py` **46/46 통과** ③ `work_jeonguk/verify_v4n.py` 로컬·라이브 4뷰포트(390-dark·360-dark·390-light·1440-dark) + 미니앱 오프라인 스모크 — 콘솔·페이지 오류 0 · 가로 넘침 0 · 깨진 이미지 0 · 검색(초성·자동완성·× 1개)·.ics·동선·이동수단 3종·출처 크레딧·404·GA4·`NoFoP` 5건 회귀 0. 스크린샷 `work_jeonguk/v4n_shots/`(390-dark 라이브: 커뮤니티·분실물·로그인/회원가입·정보 오류 제보·내 저장 일정).

## v4m 주요 변경 — 무료 안전 사진 2차 교체 23곳 · 위험군 781 → 757참조

현진님 지시(카드 1번 "무료 마무리" → "1만 해줘")에 따라 비용 0원으로 2차 안전 사진 교체를 진행했습니다. `NoFoP` 5건 대체(2번 버튼)는 건드리지 않고 플래그만 유지했습니다.

- **① 2차 안전 교체 23곳(24참조 · 11개 시·도)**: Wikimedia Commons API 실조회로 라이선스(CC0 7 · CC BY-SA 4.0 12 · CC BY-SA 3.0 1 · CC BY-SA 2.0 1 · CC BY 2.0 1 · CC BY 4.0 1)와 `NoFoP-South Korea`·`Restrictions` 없음, 저작자·제목·설명·카테고리를 확인하고 썸네일을 육안 검수한 사진만 선택. `img/v4m-<장소id>.webp` 480px WebP(장당 13.1~69.9 KB, 평균 35.7 KB; 미니앱 360px·품질 50 인라인 장당 6.0~31.9 KB)로 저장, region JSON `img` 교체, 크레딧 즉시 연결. 이전 사진 파일은 저장소에 보존(무단 삭제 없음). 속초관광수산시장은 같은 옛 사진을 쓰던 중복 항목(spot·market)을 모두 새 사진으로 연결.
  - 서울: N서울타워(항공샷, 타워는 배경·부수 요소) · 광장시장 · 남대문시장 · 북촌한옥마을 · 서울숲공원
  - 경기: 아침고요수목원 · 두물머리 · 오이도 빨강등대 / 인천: 모래내전통시장 / 대전: 대전중앙시장
  - 강원: 속초관광수산시장 · 낙산사 · 고석정 / 충북: 청남대 · 진천 농다리
  - 전남: 보성 녹차밭 대한다원 / 경북: 문경새재 오픈세트장 · 운문사 / 경남: 다랭이마을 · 남해 독일마을
  - 부산: 다대포 해변공원 / 제주: 서귀포매일올레시장 · 오설록 티뮤지엄
  - 2차 추천 24곳 중 Commons 자유 사진이 없거나 부적합해 보류한 8곳: 스타필드 하남(몰 사진 없음) · 83타워 · 전주동물원 · 대구수목원(온실 1장) · 진도타워 · 다대포 꿈의낙조분수(분수 사진 없음) · 금강유원지 · 울산대공원(현충탑 1장). N서울타워는 건축물 주 피사체 후보 대신 `Incidental views of N Seoul Tower` 항공샷으로 대체, 나머지 7곳(남대문시장·북촌한옥마을·두물머리·오이도 빨강등대·서울숲공원·진천 농다리·고석정)은 2차 추천 밖 P2 대표 명소 중 확실히 검증된 곳.
- **② 출처 메타데이터**: `ghrepo/data/photo_credits.json` **273항목**(공용 232 + v4l 18 + v4m 23, 68.1 KB) — v4m 항목마다 제목·저작자·라이선스명·라이선스 URL·원본 Commons 페이지·변경 표시(`m:1`). 카드·상세 모달 자동 렌더링(기존 `.pcard-credit`·`.detail-credit`).
- **③ NoFoP 5건 불변**: `img/v2-busan-haeundae.webp` · `img/v2-busan-w-q15464762.webp` · `img/v2-busan-w-q5961370.webp` · `img/v2-seoul-seoulsky.webp` · `img/v2-seoul-w-q22968.webp` — 파일·크레딧·`n:1` 플래그 모두 그대로(대체는 사용자 승인 대기).
- **④ 위험군 수치**: provenance `placeRefs` 기준 **799 → 781(v4l) → 757참조(v4m)** (75.8% → 73.4%, 1,031참조 중), 고유 파일 750 → 732 → 709. 상태: 확보 완료 42(18+24참조) · 후보 대기 531 · 업체 제공 필요 226. 출처 표기 연결 250 → **273참조**. `safe_photo_plan.md`(§2b v4m 표·§4 3차 추천 24곳) · `safe_photo_candidates.json` 갱신.
- **버전**: 서비스워커 `jeonguk-dochak-v4m`(`assets/app.css?v=4m`·`assets/app.js?v=4m`), 푸터·README `전국도착 v4m`, `.ics` PRODID `-//JeongukDochak//v4m//KO`. 미니앱 **20,030.0 KB / 20,480 KB**(여유 450.0 KB, 권장 상한 20,200 KB 이내).
- **검증**: `work_jeonguk/verify_v4m.py` 로컬·라이브 4뷰포트(390-dark·360-dark·390-light·1440-dark) — 2차 교체 명소 이미지·크레딧 · 콘솔 오류 0 · 가로 넘침 0 · 이미지 깨짐 0 + v4l·v4k·v4j 회귀.

## v4l 주요 변경 — 위키미디어 공용 사진 출처 표기 완성 · NoFoP 5건 플래그 · 무료 안전 사진 1차 교체 18곳

v4k 사진 출처 점검에서 남은 과제(CC·KOGL 표시 의무 미이행 · 위험군 750참조)를 0원 조건으로 1차 정리했습니다.

- **① 위키미디어 공용 232파일(228제목) 저작자·라이선스 표시**: Wikimedia Commons API `extmetadata` 재조회(저작자·라이선스명·라이선스 URL·원본 페이지·NoFoP)로 `ghrepo/data/photo_credits.json`(250개 항목 = 공용 232 + v4l 교체 18)을 만들고, 카드(`.pcard-credit`)와 상세 모달(`.detail-credit`)에 **클릭 가능한 저작자(Commons 원본) · 라이선스(공식 URL) · 원본 ↗ 링크 + 크롭·리사이즈 변경 표시**를 표시합니다. 라이선스명·URL·저작자 없는 항목은 'License not stated'/Commons 사용자로 정직하게 표기, PD(라이선스 URL 없음)는 이름만 텍스트로. EN/JA/ZH 4개 언어 `v4lPhoto`·`v4lPhotoCredit`·`v4lAuthor`·`v4lLicense`·`v4lOriginal`·`v4lModified`·`v4lCommons` 추가. 미니앱은 `window.__JD_CREDITS`로 인라인(오프라인 동작), 웹은 `data/photo_credits.json` fetch(서비스워커 CORE 캐시).
- **② NoFoP-South Korea 5파일 주의 플래그**: 해운대해수욕장 2장(`img/v2-busan-haeundae.webp`, `img/v2-busan-w-q5961370.webp`) · 전포 삼거리 부산 전경(`img/v2-busan-w-q15464762.webp`) · 롯데월드타워(`img/v2-seoul-seoulsky.webp`) · 63빌딩(`img/v2-seoul-w-q22968.webp`)에 `photo_credits.json` `n:1` 플래그(화면 `data-nofop="1"`). 임의 삭제 없이 `work_jeonguk/safe_photo_plan.md` §3에 대체 방안(건물 없는 구도·자연 명소 대체·석촌호수/여의도 배경 사진 검색·placeholder 대안) 정리 — 사용자 승인 대기.
- **③ 무료 안전 사진 1차 시범 교체 18곳(17개 시·도)**: Google Maps·Naver·og 위험군 중 대표 명소 18곳을 Commons API로 검증한 자유 라이선스(CC0 6 · CC BY 3.0 1 · CC BY-SA 2.0 2 · CC BY-SA 3.0 4 · CC BY-SA 4.0 5, NoFoP·Restrictions 제외) 사진으로 교체. `img/v4l-<장소id>.webp` 480px WebP(11~59KB, 미니앱 360px 캐시 2~27KB)로 저장하고, region JSON `img`를 바꾸고, 크레딧을 즉시 연결. 이전 사진 파일은 저장소에 보존(무단 삭제 없음). 교체 목록: 서울 경복궁 · 부산 흰여울문화마을 · 대구 수성못 · 인천 송도 센트럴파크 · 광주 무등산 서석대 · 대전 한밭수목원 · 울산 간절곶 소망우체통 · 세종 세종호수공원 · 경기 남한산성 · 강원 경포대 · 충북 도담삼봉 · 충남 안면도 꽃지해수욕장 · 전북 부안 채석강·적벽강 · 전남 여수 오동도 · 경북 동궁과 월지 · 경남 거제 바람의언덕 · 제주 성산일출봉 · 대포주상절리.
- **④ 위험군 상태·교체 계획**: `work_jeonguk/safe_photo_candidates.json`(799참조 전수: 확보 완료 18 / 후보 대기 555 / 업체 제공 필요 226, 시·도별·우선순위 P2·P3, 2차 추천 24곳) · `work_jeonguk/safe_photo_plan.md`. provenance `placeRefs` 기준 위험군 **799 → 781참조**(v4k 리포트의 750은 Google 파일 수 584+Naver 106+og 60 계산으로 파일·참조 혼합). 출처 표기 연결 232 → **250참조**.
- **버전**: 서비스워커 `jeonguk-dochak-v4l`(`assets/app.css?v=4l`·`assets/app.js?v=4l`), 푸터·README `전국도착 v4l`, `.ics` PRODID `-//JeongukDochak//v4l//KO`. 미니앱 19,872.7 KB / 20,480 KB(20,200 KB 이내).
- **검증**: `work_jeonguk/verify_v4l.py` 로컬·라이브 4뷰포트(390-dark·360-dark·390-light·1440-dark) — 카드·상세 크레딧 링크(저작자·라이선스·원본) · 교체 명소 이미지·크레딧 · 콘솔 오류 0 · 가로 넘침 0 · 이미지 깨짐 0 + v4k·v4j 회귀.

## v4k 주요 변경 — 상업용 무료 마감 4종 (브랜드 404 · 검색창 × 중복 제거 · 제보·입점 스팸 방지 · 사진 출처 점검)

현진님 지시("404.html, 전국도착 검색창 × 중복 제거, 제보·커뮤니티 스팸 방지랑 사진 출처 점검까지 무료로 할 수 있는 건 다 진행해줘", 비용 0원 조건)에 따른 상업용 마감입니다.

- **① 브랜드 `404.html` 신설**: GitHub Pages 기본 영어 404 대신 전국도착 브랜드 404 페이지(`ghrepo/404.html`, `site_src/404.html`). 다크/라이트 자동(`prefers-color-scheme` + `jd.theme.v1`), 360·390·1440 반응형, 가로 넘침 0. 한국어 중심 + EN/JA/ZH 짧은 안내, `🏠 전국 허브로 이동`(`/jeonguk-dochak/`), `← 이전 페이지로 돌아가기`(`history.back()`), 주요 시·도 바로가기(`?sido=seoul`·`busan`·`gangwon`·`jeju`). 외부 스크립트 0 · `noindex`.
- **② 검색창 `×` 중복 제거**: `input[type="search"]`의 브라우저 기본 지우기 버튼(`::-webkit-search-cancel-button`·`::-webkit-search-decoration`·`::-webkit-search-results-*`·`::-ms-clear`)을 CSS로 숨겨, 허브(`#hubSearchClear`)·시·도(`#searchClear`) 모두 커스텀 ✕ 버튼 딱 1개만 보이게 수정. 클릭 시 검색어 초기화 + 자동완성 닫힘 + 포커스 유지(최근 검색어 패널 재팝업 없음) — `mousedown` 기본동작 차단 + `v4jKeepFocus`(600ms 포커스 오픈 억제).
- **③ 제보·입점 폼 스팸 방지(0원)**: 사용자 입력 폼 전수 — 업체 입점·제휴(`#partnerForm`, 웹훅 전송) · 정보 수정·폐업 제보(`#inquiryForm`, 기기 저장) · 관리자 잠금(`#adminForm`, 비밀번호라 제외). 두 폼 모두 ㉠ 보이지 않는 허니팟 칸(`.hp-field` `#pWebsite`·`#inqWebsite`, `tabindex=-1`·`aria-hidden`, 봇이 채우면 저장·전송 없이 조용히 차단) ㉡ 전송 중 버튼 비활성(`disabled`·`aria-busy`, 중복 클릭·중복 submit 무시) ㉢ 연속 제출 쿨다운 30초(`jd.v4k.cd.partner`·`jd.v4k.cd.inquiry` 로컬 타임스탬프 + 4개 언어 안내 토스트 `잠시 후 다시 보내 주세요 — N초 후에 보낼 수 있어요.`). 서버 없는 정적 구조라 클라이언트 방어 범위이며, 진짜 서버측 검증(레이트리밋·캡차)은 백엔드가 필요합니다.
- **④ 사진 출처 점검 리포트**: 7,538곳·이미지 1,406파일 전수 스캔 → `work_jeonguk/photo_license_audit.md` · `.json`. **사진 있는 장소 1,031곳(13.7%) vs 사진 없는 장소 6,507곳(86.3%)**, 고유 이미지 982개(참조 기준). 출처 분류: Google Maps 장소 사진 584(59.5% — v4 203·v3 62·v2 67·제주 71·강원 181) · Wikimedia Commons 232(23.6%, 228제목 실조회 — CC BY-SA 3.0 71·4.0 52·PD 27·CC BY 2.0 19·KOGL Type 1 16·CC0 11 등, NoFoP 5) · Naver Place 106(10.8%) · og:image/Commons geosearch 혼합 60(6.1%). 라이선스 메타데이터는 데이터에 0건, 파일 삭제 없음(점검만).
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4k`(`assets/app.css?v=4k`·`assets/app.js?v=4k`), 푸터·메타·README `전국도착 v4k`.
- **검증**: `work_jeonguk/verify_v4k.py` — 로컬·라이브 4뷰포트(390-dark·360-dark·390-light·1440-dark)에서 검색창 ✕ 1개·초기화 동작, 404 렌더·링크·뒤로가기, 허니팟 차단·전송 중 비활성·쿨다운 토스트(4개 언어), GA4·robots/sitemap·딥링크·`.ics` 등 v4j 회귀 확인.

## v4j 주요 변경 — 강원도착 v49o~v49p 이식 (통합 검색 · .ics/카톡 공유 · 데이터 출처 · SEO/GA4 · 접근성 대비 마감)

강원도착 v49o~v49p의 마무리 기능을 전국도착 구조에 맞게 이식했습니다.

- **① 통합 검색 다듬기**: 허브(`#hubSearchInput`)·시·도(`#searchInput`) 검색창에 **초성 검색**(표준 초성 19자 — `ㅅㅊ`→속초시, `ㅂㅅ`→부산, `ㄱㅈ`→광주/경주시), **자동완성 드롭다운**(최대 8개: 시·도 17, 시·군·구 182(별칭·행정명), 현재 시·도 장소명, 카테고리), **최근 검색어**(`localStorage jd.v4j.recent` 최대 8개, 개별 ✕·전체 삭제), **공백 무시·자모 편집거리 1 오타 보정**(결과가 적을 때만, `이렇게 찾았어요: …` 표시)을 추가했습니다. 키보드 `↑↓ Enter Esc`, 항목 최소 높이 48px(터치 44px 이상), EN/JA/ZH 번역. 시·도 JSON 지연 로드 구조는 그대로 두고, 182개 시·군·구는 가벼운 정적 인덱스(약 21KB)로만 미리 들고 있습니다. 시·군·구 제안을 고르면 그 시·도가 열리며 해당 시·군·구 필터가 바로 적용됩니다.
- **② 일정 `.ics` 캘린더 내보내기 + 카카오톡 공유**: 맞춤 일정 결과(`#itinOut`)와 내 동선 결과(`#routeSum`)에 `📅 캘린더에 추가 (.ics)`·`💬 카카오톡 공유` 버튼을 추가했습니다. `.ics`는 RFC 5545(VCALENDAR·VTIMEZONE `Asia/Seoul`·VEVENT, `DTSTART/DTEND;TZID=Asia/Seoul`, SUMMARY·LOCATION·GEO·DESCRIPTION·URL, 75옥텟 폴딩·CRLF·이스케이프)로 만들어 `jeonguk-dochak-{시도}-YYYYMMDD.ics` 파일로 내려받습니다. 카카오톡 공유는 `navigator.share` 우선 → 미지원/실패 시 `clipboard.writeText`(→ textarea 폴백) + 토스트 `일정을 복사했어요 — 카카오톡을 열어 붙여넣기 하세요.` (가짜 SDK·`kakaotalk://` 없음).
- **③ 데이터 출처 표기 + 사실/추천 구분**: 장소 카드(`.pcard`)와 상세 모달(`#detailPanel`)에 실제 데이터의 `source`·`verifiedAt` 필드만 조합한 `📎 출처: … · 최종 확인 2026.12` 줄을 표시합니다(없는 출처 창작 없음). 사실 정보(주소·운영시간·요금·주차·종류)에는 `사실 정보 · 요금·주차·영업시간·주소` 라벨, 요약·팁 문구에는 `✨ 편집자 추천` 배지를 붙였습니다. EN/JA/ZH 번역.
- **④ SEO·GA4**: `<meta name="naver-site-verification" content="">`·`<meta name="google-site-verification" content="">` 자리 추가, HTML `<title>`·description 보강, `og:image`·`twitter:card=summary_large_image` 추가, `robots.txt`·`sitemap.xml`(허브 + `?sido=…` 17개 = 18 URL) 생성. **GA4 `G-75JMC6HYLZ`** `gtag.js` 를 웹 `index.html` `<head>` 에 삽입(미니앱 빌드에서는 제거). 푸터 안내에 익명 통계 문구 추가. 절차 문서 `work_jeonguk/seo_console_setup.md`.
- **⑤ 접근성·대비 마감**: 라이트 `--muted` #667269(4.42)→#55605A, 텍스트용 `--teal-tx`(#00736A)·`--gold-tx`(#8A5A12) 분리, 라이트 신뢰도 점 색, 다크 `.foot-brand`·식사 스톱 번호 배지, `.route-draw-btn` 배경(#B8431F), `.badge.cat` 배경(72% 혼합) 보정 → 계산 스타일 대비 실패 0. `:focus-visible`, `prefers-reduced-motion`, 보이는 `h1` 1개·제목 단계 점검·빈 aria-label 0 확인.
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4j`(`assets/app.css?v=4j`·`assets/app.js?v=4j`), 푸터·메타·README `전국도착 v4j`.
- **검증**: `work_jeonguk/verify_v4j.py` — 로컬·라이브 4뷰포트(390-dark·360-dark·390-light·1440-dark)에서 초성·자동완성·최근 검색어·오타 보정, `.ics` 실제 다운로드 파일 내용, 카톡 공유(share/복사 폴백), 출처·사실/추천 표시, robots/sitemap 200, GA4 스니펫, 대비·제목·aria, 기존 v4g~v4i 회귀, 가로 넘침 0·콘솔 오류 0.

## v4i 주요 변경 — 여행 혜택·업체 제휴 · 거리 4단계 상태 · 이동 수단 3종 · EN/JA/ZH 보강

강원도착 v49j와 같은 방식으로 전국도착의 마무리 4종을 정돈했습니다.

- **🎁 여행 혜택 및 업체 제휴 섹션(`#hubBenefits`·`#regionBenefits`)**: 허브 첫 화면(시·도 그리드 아래)과 시·도 페이지(신뢰도 박스 아래 ⑧)에 접기/펼침 카드를 추가했습니다. 운영 중인 기능은 바로 연결됩니다 — 업체 입점·제휴 신청(`#partnerModal`), 대중교통 가이드·교통패스(`#transitModal`), 숙소·예약 장소 보기(숙소 필터), 경비 계산기로 이동. 아직 없는 정식 제휴 예약·지역 쿠폰은 `개발 예정`·`준비 중` 배지로 정직하게 표시하고, 누르면 준비 중 안내 토스트만 띄웁니다. 기존 섹션·기능·데이터는 그대로 보존했습니다.
- **거리 4단계 상태**: 장소 카드(`.pcard-eta`, `data-eta-state`)와 거점 카드 ETA(`#dhcEtaTx`)·지도 ETA(`#mapHubEta`)가 네 상태를 명확히 나눠 표시합니다. ① 위치 미설정 `내 위치 설정 후 거리 확인` ② 계산 중 `이동거리 계산 중` ③ 완료 `📍 현재 위치에서 약 Nkm`(출발지를 고르면 그 이름) + `🚗 약 … · 추정 · 🚌 약 … · 추정 · 🚶 약 … · 추정` ④ 실패·좌표 없음 `거리 정보를 확인할 수 없습니다.` 위치 재요청(`📍 현위치 다시 잡기`)·출발지 변경·언어 전환 시 즉시 다시 칠합니다. `계산 대기` 같은 모호한 대기 문구는 저장소 전체 0건입니다.
- **이동 수단 3종 통일**: 시·도 화면 상단 `#tmodeBar`(🚗 자가용 · 🚌 대중교통 · 🚶 도보)가 전역 상태이며, 거점 카드(`#dhcModeSeg`)·맞춤 일정 상세 05(`data-dt`)·장소 상세(`#detailModeSeg`)가 모두 같은 상태로 동기화됩니다. 길찾기 3종(네이버·카카오·Google)은 수단에 따라 `/-/car|transit|walk` · `by=car|publictransit|walk` · `travelmode=driving|transit|walking`으로 바뀌고 기존 v4h 현위치 출발 좌표 연동을 유지합니다. 동선(OSRM은 자가용만)·맞춤 일정은 수단별로 다시 계산하며(대중교통 28km/h+대기 10분, 도보 4.2km/h) 결과마다 `🚌 대중교통: 실시간 환승·배차 간격은 3.0 API 연동 예정 (길찾기 앱에서 실시간 확인)` 문구를 일관되게 표시합니다.
- **EN/JA/ZH 보강**: 새로 추가된 혜택·이동 수단·거리 상태 문구 전부와 헤더 버튼·필터·지도·모달 등 접근성 라벨(aria-label·title·placeholder)을 4개 언어로 채웠습니다. EN/JA/ZH 화면에서 한글은 언어 선택 메뉴의 원어 표기 `한국어`만 남기고 0건입니다(지명·별칭 등 고유명사는 데이터의 번역 필드 사용).
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4i`(`assets/app.css?v=4i`·`assets/app.js?v=4i`), 푸터·메타·README `전국도착 v4i`.
- **검증**: `work_jeonguk/verify_v4i.py` — 로컬·라이브 4뷰포트(390-dark·360-dark·390-light·1440-dark)에서 혜택 섹션 열기/연결, 거리 4단계 실측(미설정·계산 중·완료·실패), 이동 수단 3종 전환(길찾기 URL·동선·일정·거점·상세), EN/JA/ZH 한글 잔여 스캔, 가로 넘침 0·콘솔 오류 0.

## v4h 주요 변경 — 외국인 친화 대중교통 가이드 · 거점 대중교통 안내 · 현위치 출발 길찾기 3종(transit)

현진님이 "대중교통 기반도 자세히 만들어줘 / 외국인 관광객 유치에 도움이 될거야"라고 요청해, 외국인 관광객이 바로 쓸 수 있는 대중교통 안내를 전국 182개 거점과 장소 상세에 붙였습니다.

- **거점 카드(#districtHubCard) 대중교통 안내 강화**: 거점 유형(`ktx`·`rail`·`bus`·`air`·`ferry`)과 시·도에 맞춘 4개 언어 요약(`#dhcTransitSum`) · 유형별 공식 예매처 바로가기(`#dhcBookLink`: KORAIL·KOBUS·한국공항공사/인천공항·KSA 여객선 예매) · 정직한 안내 `⏱ 실시간 운임·시간표는 공식 예매처에서 확인 · 실시간 도착·환승 정보 API는 3.0 예정`(`#dhcTransitNote`). 확인되지 않은 운임·소요시간은 표기하지 않았습니다.
- **길찾기 3종 = 모두 대중교통(transit)**: 거점 카드(`#dhcDirNv`·`#dhcDirKk`·`#dhcDirGg`)와 장소 목록 카드·장소 상세 모달(`#detailDirNv`·`#detailDirKk`·`#detailDirGg`)의 네이버지도 · 카카오맵 · Google Maps 버튼을 모두 대중교통 길찾기로 연결했습니다.
  - 네이버: `https://map.naver.com/p/directions/{출발}/{도착}/-/transit`(좌표 경도,위도 순), 카카오: `https://m.map.kakao.com/scheme/route?sp=..&ep=..&by=publictransit`, Google: `https://www.google.com/maps/dir/?api=1&origin=..&destination=..&travelmode=transit`.
  - **GPS 현위치 출발**: 위치를 허용하면 실제 현위치 좌표가 출발지로 들어가고(`📍 출발지: 현위치`), 허용 전에는 목적지 기준(`-` 출발/`ep`만/`origin` 없음)으로 동작합니다. `📍 현위치 다시 잡기`(`#dhcGeoBtn`·`#detailGeoBtn`·`#dhcLocBtn`) 버튼을 누르면 위치를 다시 잡아 모든 길찾기 버튼에 즉시 반영합니다. 로드 시 자동으로 위치를 묻지 않습니다.
- **외국인 친화 `🚆 대중교통 가이드` 모달(`#transitModal`) 신설 — KO/EN/JA/ZH 완역**:
  - 허브 첫 화면 가이드 카드(`#hubTransitCard` → `#hubTransitBtn`), 시·도 화면 상단 칩(`#regionTransitBtn`), 전체 메뉴(`[data-menu="transit"]`), 거점 카드의 `🚆 대중교통 가이드` 버튼(`#dhcTransitGuideBtn`)에서 바로 열립니다.
  - **공항 → 전국 핵심 도시**: 인천공항(ICN)·김포공항(GMP) → 서울(AREX·공항버스), 부산·경주·대구(KTX), 강릉(KTX-이음), 전주(공항버스·KTX), 제주(국내선) + 공식 예매처 링크.
  - **교통카드·외국인 패스**: T-money · WOWPASS · 기후동행카드(서울 단기권, 외국인 구매 가능) · KORAIL Pass 비교 요약 + 공식 사이트 링크.
  - **공식 예매·호출**: KORAIL(Let's Korail 영문 지원) · SRT · KOBUS 고속버스 · 티머니 시외버스 · 카카오 T · Uber · KSA 여객선 예매.
  - **한국 대중교통 꿀팁**: 승·하차 태그 환승 / 현금 없는 버스(거스름돈 없음) / 길찾기 앱 선택(네이버·카카오 지도가 한국 대중교통 경로에 강함, Google Maps는 영문 UI) / 승강장·정류장 확인.
  - **실시간 구분 배지**: `✅ 공식 예매·길찾기 연동 운영 중` · `⏳ 실시간 버스·지하철 도착시간·환승 API는 3.0 예정` · `실시간 운임·시간표는 공식 예매처에서 확인`을 정직하게 표기.
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4h`(`assets/app.css?v=4h`·`assets/app.js?v=4h`), 푸터·메타·README `전국도착 v4h`.
- **검증**: `work_jeonguk/verify_v4h.py` — 로컬·라이브 4뷰포트(390-dark·360-dark·390-light·1440-dark)에서 가이드 열기/닫기·EN/JA/ZH 한글 0·거점 카드 transit 3종 딥링크(무위치/현위치 GPS 목 조합)·장소 상세 transit 링크·유형 5종(ktx/rail/bus/air/ferry) 요약·공식 예매처·가로 넘침 0·콘솔 오류 0 + v4g 지도 스크롤 우선·`?sido` 딥링크 회귀 0.

## v4g 주요 변경 — 모바일 스크롤 시 지도 끌림 수정 · ?sido 딥링크 점검 · 정적 기본값 정리

현진님이 서울 지도 캡처를 보내며 "스크롤 하니 지도가 따라 움직여서 불편해"라고 제보해 고쳤습니다.

- **원인**: `.map-wrap`에 `touch-action: none`이 고정돼 있고 `pointerdown/pointermove`가 터치 PointerEvent라서, 기본 1배율(overview)에서도 한 손가락 세로 스크롤이 페이지 대신 지도를 끌어 당겼습니다.
- **스크롤 우선 기본값**: 지도 컨테이너 기본을 `touch-action: pan-y`로 바꿔, 1배율·잠금 상태의 한 손가락 세로 드래그는 **페이지 스크롤 그대로** 통과합니다. 핀·이름표 탭은 그대로 동작합니다.
- **이동·확대 조작**: 지도 우상단 컨트롤 줄에 작은 **`🔒/✋ 이동` 토글**(`#mapPanToggle`, 기본 잠금)을 두었습니다. 켜면 한 손가락으로 지도를 끌 수 있고, `+` 확대(scale>1.01) 시에는 자동으로 자유 이동(`touch-action: none`, `can-pan`)이 켜집니다. `⌂`(초기화)는 1배율·스크롤 우선으로 복귀합니다. 두 손가락 핀치 확대·이동은 잠금 상태에서도 항상 동작합니다. PC 마우스 드래그는 기존과 동일하고, 마우스 휠은 Ctrl/Cmd+휠 또는 이동 잠금 해제일 때만 확대합니다(기본은 페이지 스크롤).
- **안내 문구**: 지도 캡션을 4개 언어로 갱신(`핀을 누르면 동네 장소 열림 · 스크롤은 그대로 · 확대·이동 버튼으로 지도 조절`), EN·JA·ZH 한글 0.
- **?sido 딥링크 점검**: `?sido=seoul`·`busan`·`gangwon`·`jeju`를 새 탭·강제 새로고침·서비스워커 활성 상태에서 Playwright로 확인해 모두 해당 시·도(제목·장소 수·지도·인기 TOP 6)가 정상 표시됨을 검증했습니다. JS가 없는 스크래퍼·문서 원문에 강원특별자치도가 보이던 문제를 막기 위해 `index.html`의 지역 기본값을 중립으로 정리했습니다(`#regionKicker`·`#regionTitle` 빈 값, `#regionCount`·`#regionDistricts` `hidden`, `#regionErrorMsg` 빈 값, 이모지 📍).
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4g`(`assets/app.css?v=4g`·`assets/app.js?v=4g`), 푸터·메타·README `전국도착 v4g`.
- **검증**: `work_jeonguk/verify_v4g.py` — 로컬·라이브 4뷰포트(390-dark·360-dark·390-light·1440-dark)·4딥링크에서 스크롤 시 `window.scrollY` 증가·지도 transform 불변, 이동 토글·확대 후 드래그 시 지도 transform 이동, `⌂` 초기화 복귀, 핀 클릭·가로 넘침 0·콘솔 오류 0·EN/JA/ZH 한글 0.

## v4f 주요 변경 — 15개 시·도 장소 데이터 대량 확충 (955 → 6,405곳)

현진님이 v4e 시·도 카드에서 "각 시도별 데이터가 너무 부족해 최대한 긁어와줘"라고 해, 강원(892)·제주(241)를 그대로 두고 나머지 **15개 시·도 장소를 955곳에서 6,405곳으로 6.7배 확충**했습니다(전체 2,088 → **7,538곳**).

- **수집 출처**: OpenStreetMap Overpass 실좌표·태그(명소·역사·공원·시장·음식점·카페·숙박·반려견) 4,566곳 + 위키데이터·한국어 위키백과 좌표 항목 884곳. 신규 5,450곳 중 상세 태그(영업시간·전화·웹사이트·위키)가 있는 곳은 🟡 공개자료, 이름·좌표만 있는 곳은 ⚪ 참고로 정직하게 표기했습니다(🟢 공식·확인 신규 없음).
- **정확한 시·군·구 배정**: OSM 도형이 아닌 **행정구역 경계 GeoJSON**(`v4f_tmp/sig_kb.geojson`, V-World 시군구 경계 2023)으로 점-내-폴리곤 판정해 기존 182개 district ID(154개 폴리곤)에만 넣었습니다. 경계 밖(앱에 없는 서울 11개 구·경기 9개 시·인천 서구 등)은 오배정하지 않고 제외했고, 인천 영종구/제물포구는 구(중구) 폴리곤을 경도 126.56°로 나눠 배정했습니다.
- **시·도별 전/후**: 서울 77→637 · 인천 55→425 · 경기 104→824 · 대전 47→297 · 세종 40→220 · 충북 63→363 · 충남 67→417 · 광주 47→297 · 전북 71→421 · 전남 76→476 · 부산 71→491 · 대구 53→353 · 울산 55→305 · 경북 67→467 · 경남 62→412.
- **카테고리**: 맛집·카페 2,367 · 명소 1,923 · 숙소 854 · 액티비티 179 · 전통시장 126 (+마트 1). 반려견 47곳(애견카페·애견펜션·애견호텔·반려견도그파크) 표시.
- **다국어**: 이름은 OSM `name:en/ja/zh` → 위키데이터 ko/en/ja/zh 라벨(정확 일치) → 개정 로마자 순으로 채우고, 주소·종류도 영문/일/중(없으면 영문 폴백) 제공 → EN·JA·ZH 한글 잔여 0. 요약문은 데이터(카테고리·종류·영업시간)로 앱이 조립.
- **중복 제거**: 이름 정규화 + 100m 내 동일/포함 이름, 60m 내 근접 좌표를 기존 장소 2,088곳·신규 상호 간 모두 검사해 중복 0. 개인 생활권 반경 3km 장소 22곳 제외·금지 토큰 0.
- **용량**: 새 장소는 사진을 붙이지 않아(기존 1,164장 유지) 웹 `data/regions/*.json`는 2.1MB → 4.3MB, 미니앱 단일 파일은 16.26MB → **18.87MB**(한도 20,480KB 이내).
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4f`(`assets/app.css?v=4f`·`assets/app.js?v=4f`), 푸터·메타·README `전국도착 v4f`, 첫 화면 숫자 `7,538`·`15개 시·도 6,405곳`.
- **빌드**: `v4f_collect_wd.py` → `v4f_collect_osm.py` → `v4f_process.py` → `v4f_apply.py` → `build_site.py` (소스 `v4f_geo.py`, `v4f_places.json`, `v4f_report.json`).

## v4e 주요 변경 — 강원도착 v47을 완성본으로: 캐릭터 핀 지도 · 전 182개 시·군·구 캐릭터 · 주아체 3단계 글씨 통일

- **지도 재설계(강원도착 v47식)**: ① 시·도 실루엣(전체 좌표 볼록 껍질을 부드러운 곡선으로) 위에 **시·군·구 단위 캐릭터 아바타 핀**을 먼저 보여 주고, 핀마다 겹치지 않는 **별칭 단독 이름표**(예: 종로워 · 중구난방 · 해운대박)를 붙입니다. 박스(아바타+이름표)는 약한 스프링 + 반발 반복으로 **겹침 0**을 자동으로 맞추고(`layoutBoxes`), 지도 폭·언어·글씨 크기가 바뀌면 다시 계산합니다. ② 캐릭터 핀을 누르면 그 구의 **장소 핀**만 확대해 보여 주고(자동 맞춤 `applyFit`), 장소 이름표는 8방향 후보 중 겹치지 않는 자리에 두고 자리가 없으면 숨깁니다(라벨 충돌 0). ③ 핀·이름표는 화면 좌표계 레이어(`#mapPins`·`#mapHubs`·`#mapLabels`)에 두어 확대·이동해도 크기가 일정하고, 번호 핀(①→②→③)·일정 핀은 `#mapTop` 최상위 레이어에 그립니다.
- **동선 그리기 UX(강원도착 v17/v19b식)**: 지도 아래 `👈 눌러서 동선 그리기`(`#routeDrawBtn`) → 핀을 순서대로 누르면 ①→②→③ **번호 핀과 경로선**(OSRM 실제 도로, 실패 시 직선 추정), 지도 안 **번호 핀 타임라인**(`#mapRouteNav`)과 **이동 거리·시간 합계**(`#mapRouteSum`), 마지막 핀을 다시 누르면 빠지고 `↺ 동선 초기화`(`#routeDrawReset`). 전체 지도에서는 캐릭터 핀이 그 구의 대표 교통 거점(`hub:`)을, 구 장소 보기에서는 장소 핀을 동선에 담습니다. 기존 `내 동선` 카드·최단 순서·OSRM과 같은 데이터를 씁니다.
- **지도 레벨**: `overview`(구 캐릭터 핀) → 구 핀 클릭 → `district`(그 구 장소 핀 + 거점 카드 + 목록 필터) → `←`(`#mapLevelBack`)로 전체 지도. 검색·카테고리·반려견·거리 필터가 걸리면 `places` 모드로 결과 장소 핀을 보여 줍니다.
- **전 182개 시·군·구 캐릭터**: 강원 18개(`chars/<city>.webp`)·제주 9개(`chars/jeju-0N-*.webp`)에 이어 **나머지 155개 시·군·구** 캐릭터를 강원도착과 같은 크림색 원형 배경·3D 클레이 동물 마스코트 스타일로 생성해 `chars/<sido>-<NN>-<district>.webp`(224×224 webp, 20KB 안팎)로 저장하고, 17개 시·도 JSON의 `districts[].char`에 모두 연결했습니다(`work_jeonguk/v4e_chars_defs.py`·`v4e_gen_chars.py`·`v4e_apply_chars.py`·`v4e_chars_map.json`, `build_data.py`에도 매핑 주입). 캐릭터는 지도 구 핀 · 시·군 별칭 칩 바 · 거점 카드 헤더(56px)에 표시하며, `char`가 없는 경우를 대비해 이모지 폴백이 있습니다.
- **글씨 크기 3단계를 강원도착 v47과 동일하게**: 기본 **중간 글씨(1.07배)** · 큰 글씨(1.15배) · 작은 글씨(1.0배, 원래 크기). v4d의 `html[data-text-size]` CSS px 덮어쓰기 규칙을 모두 걷어내고, 강원도착 v47과 같은 **px 스케일 엔진**(`V47_SCALES`, 글자 있는 요소의 계산된 font-size × 배율을 인라인 `font-size !important`로 적용, `MutationObserver`로 새로 그려진 요소 자동 스케일, 리사이즈·언어 전환 시 재스캔, `body.jd-lg-touch`로 터치 영역 확대)으로 바꿨습니다. `jd.textSize.v1` 저장, 기존 `jd.large.v1`(true→big, false/0→small) 호환, 저장값 없음→mid. easybar(🔍 큰 글씨·중간 글씨·작은 글씨) · 헤더 🔍 순환 · ☰ 메뉴 3단계 유지.
- **첫 화면·헤더·UI 통일**: 상단 바(🌙 · ↻ 새로고침 · 🔍 · 🌐 한 · ☰ 메뉴 — 아이콘 버튼은 원형 고정), 그 아래 **날짜·날씨·기준지 스트립**(`#statusStrip`, Open-Meteo 현재 기온·날씨, 오프라인·실패 시 동절기 표시 — 지어내지 않음), mast형 첫 화면(글씨 크기 세그먼트 → 제목 → ① 통합 검색&여행 시작 → 🧭 여행 시작하기 2버튼 → 17개 시·도 별칭 칩 바 + 스크롤 안내), 섹션 번호 kicker(①~⑦)와 제목 타이포, 거점 카드 아바타, 하단 5탭.
- **강원도착 v47의 수정 기준 적용**: 주아체 단일 스택(`--jua-stack`, Pretendard 제거) · `font-synthesis: none` · 굵기 400 · `letter-spacing: 0` · 한국어 `word-break: keep-all`, 360·390px에서 모달 가로 넘침·잘림 없음(`100svh`·`calc(100vw - 20px)`·`overflow-wrap: anywhere`), 버튼 줄바꿈, `맨 위로` 버튼 잘림 방지, 큰·중간 글씨에서 아이콘 버튼 세로 늘어남 방지.
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4e`(`assets/app.css?v=4e`·`assets/app.js?v=4e`), 푸터·메타·README `전국도착 v4e`, 미니앱 재빌드(캐릭터 data URI 인라인 포함).
- **검증**: `work_jeonguk/verify_v4e.py` — 로컬·라이브 4뷰포트(`390-dark`, `360-dark`, `390-light`, `1440-dark`) × 3글씨 크기: 17개 시·도 구 핀 라벨 교차 0·지도 밖 라벨 0·핀-라벨 겹침 0, 구 핀→구 장소 보기(장소 라벨 교차 0), 번호 핀 동선(추가·제거·초기화·타임라인·합계), 모달 넘침, 맨 위로 버튼, 기본 중간·배율 1.07/1.15/1.0·저장·호환, EN/JA/ZH 한글 0, 콘솔 오류 0. `work_jeonguk/verify_v4.py`(v4 471체크)도 4뷰포트 0 실패. v4d 검증 스크립트의 옛 전제(기본 큰 글씨·CSS px 덮어쓰기)는 이번 설계 변경으로 대체됨.
- **스크린샷**: `work_jeonguk/verify_v4e_shots/` (허브·서울·부산·강원·구 보기·동선·EN·3글씨 크기·4뷰포트 + `compare_gw_vs_jk_*.png` 강원도착 v47 나란히 비교)

## v4d 주요 변경 — 글씨 크기 3단계 (큰 글씨 · 중간 글씨 · 작은 글씨)

- **3단계 크기**: `html[data-text-size="big"|"mid"|"small"]`(+ 클래스 `large-text` / `text-mid` / `text-small`). **큰 글씨(기본)**는 v4c의 큰 글씨 수치 그대로(본문 17.5px·카드명 19.5px·TOP6 h2 25px·빠른 시작 버튼 15px/56px), **중간 글씨**는 큰 글씨와 기본의 중간값(본문 16.25px·카드명 17.75px·TOP6 h2 23.5px·빠른 시작 버튼 14.25px/54px), **작은 글씨**는 원래 기본 크기(본문 15px·카드명 16px·TOP6 h2 22px)입니다. v4c의 큰 글씨 규칙은 `html[data-text-size="big"]`로 유지하고 중간 글씨 규칙을 따로 추가했습니다.
- **easybar 세그먼트**: 단일 토글 버튼을 `큰 글씨` · `중간 글씨` · `작은 글씨` 3버튼 세그먼트(`#textSizeSeg` / `.size-btn[data-size-pick]`)로 바꾸고 현재 선택은 `aria-pressed="true"` + 청록 `#00C4B4` 강조로 표시합니다. 360px에서도 한 줄에 유지되도록 단계별 폰트(13.5/13/12.5px)와 좁은 화면 패딩을 조정했고, 안내문은 `지금은 큰/중간/작은 글씨 — 🔍 를 누르면 …`입니다.
- **헤더 🔍(`#largeBtn`)**: 누를 때마다 큰 → 중간 → 작은 → 큰 순환. `aria-label`/`title`은 현재 상태와 다음 단계를 표시(`글씨 크기: 중간 글씨 — 누르면 작은 글씨`)하고 `aria-pressed`는 큰·중간일 때 true입니다.
- **☰ 메뉴**: `🔍 큰 글씨` · `중간 글씨` · `작은 글씨` 3개 항목(`data-menu="size:big|mid|small"`)으로 현재 단계를 `aria-pressed`+청록으로 표시합니다.
- **저장·호환**: 새 키 `jd.textSize.v1` = `"big"` | `"mid"` | `"small"`, 저장값이 없으면 기본 `big`. 기존 `jd.large.v1`(true→big, false/0→small)에서 자동으로 이전되고, 호환을 위해 `jd.large.v1`도 함께 동기화합니다. `#jd-large-boot` 인라인 스크립트가 첫 페인트 전에 `data-text-size`와 클래스를 붙여 깜빡임이 없습니다.
- **토스트**: `큰 글씨로 바꿨어요` / `중간 글씨로 바꿨어요` / `작은 글씨로 바꿨어요`. i18n 18개 키(`sizeBig/Mid/Small`·`size* Aria`·`menuSize*`·`easybarHint*`·`sizeToast*`·`headerSize*`)를 ko/en/ja/zh 4개 언어로 추가(EN/JA/ZH 한글 0).
- **타이포**: Jua 유지. 세 단계 모두 버튼·칩·제목의 줄바꿈과 넘침 0을 검증했습니다.
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4d`(CORE `assets/app.css?v=4d`·`assets/app.js?v=4d`), `index.html` 자산 링크 `?v=4d`, 푸터·메타 `전국도착 v4d`.
- **검증**: `work_jeonguk/verify_v4d.py` — 로컬·라이브 4뷰포트(`390-dark`, `360-dark`, `390-light`, `1440-dark`), v4 471 + v4b 47~48 + v4d 57 체크, 0 실패.

## v4c 주요 변경 — 큰 글씨 기본 모드 · 작은 글씨 변환 버튼 · Jua 타이포 통일

- **큰 글씨 모드가 기본**: 저장값이 없으면(첫 방문·새 프로필) `html.large-text`로 시작합니다. `jd.large.v1`에 명시적으로 작게(`false`/`0`)를 저장한 경우에만 작게 유지합니다. `<head>`의 `#jd-large-boot`가 첫 페인트 전에 클래스를 붙여 깜빡임을 막습니다.
- **버튼은 반대로 변환**: 큰 글씨일 때 easybar 버튼은 `🔍 작은 글씨로 보기`(aria-label `작은 글씨 모드로 변환`, `aria-pressed="true"`), 작을 때 `🔍 큰 글씨로 보기`(aria-label `큰 글씨 모드로 변환`). 헤더 `#largeBtn`(🔍)과 메뉴 `data-menu="large"` 항목, easybar 안내문(`기본 큰 글씨 — 작게 보려면 버튼을 누르세요` / `작은 글씨 — 크게 보려면 버튼을 누르세요`)도 같은 상태를 따릅니다. 토스트는 `작은 글씨로 바꿨어요` / `큰 글씨로 바꿨어요`. ko/en/ja/zh 4개 언어 모두 번역(EN/JA/ZH 한글 0).
- **주아체(Jua) 하나로 타이포 통일**: `--display`·`--round`·`--serif`·`--body`·`--num` 모두 `"Jua"` 우선 스택. `index.html`에 Google Fonts Jua(preconnect + stylesheet) 로딩 추가, 다른 폰트 요청 없음. Jua는 400 단일 굵기라 `font-weight: 700`을 전부 400으로 정리하고 선택 상태는 배경·색·테두리로 구분합니다. 미니앱 빌드에서는 외부 웹폰트 링크를 빼고 Pickle 앱이 제공하는 Jua를 이름으로 사용합니다.
- **버튼 라벨 줄바꿈 다듬기**: 빠른 시작 버튼(`.qs-btn`)에 `word-break: keep-all` + `text-wrap: balance`(+ 지원 브라우저는 `word-break: auto-phrase`), 두 버튼 높이·아이콘 정렬·굵기(400) 통일. 큰 글씨 390px에서 `지도에서 코스 그리기`가 한 줄, 360px에서는 `지도에서` / `코스 그리기`로 공백에서만 나뉩니다(`그리/기` 금지). EN·JA·ZH 라벨도 단어/구절 경계에서만 나뉘도록 조정(ja는 좁은 화면 13px).
- **지역 네이밍 칩 바(#areaNaming/#areaChips)**: 청록 밑줄처럼 보이던 스크롤바를 중립 회색 5px로 바꾸고, 오른쪽(왼쪽)에 더 볼 칩이 있을 때만 부드러운 페이드 마스크(`fade-r`/`fade-l`, 스크롤·리사이즈 시 갱신)를 겁니다. 칩 폰트(13px Jua)·높이·선택 상태(청록 바탕 + 안쪽 링)를 통일하고, 가로 스크롤 컨테이너 밖으로 넘침이 없습니다.
- **섹션 헤더 일관 기준**: `#top6Title`+`#top6Sub`, `#listTitle`+`#listMeta`를 같은 기준으로 — h2 22px(큰 글씨 25px)·`line-height 1.3`·`letter-spacing -0.01em`·`text-transform: none`, sub 12.5px(큰 글씨 14px)·`line-height 1.5`, h2↔sub 간격 3px. 이모지·번호와 텍스트 간격도 같은 자간·줄높이로 맞췄습니다.
- **큰 글씨 모드 세부**: `body`에 `word-break: keep-all; overflow-wrap: break-word`로 단어 중간 줄바꿈 제거(허브 히어로 `한곳에서`도 `white-space: nowrap`), 빠른 시작 버튼 14.5~15px/56px, 카드 헤더 18px, 반려견 타일의 중복 🐶 이모지 제거.
- **버전**: 서비스워커 캐시 `jeonguk-dochak-v4c`(CORE에 `assets/app.css?v=4c`·`assets/app.js?v=4c`), `index.html` 자산 링크 `?v=4c`, 푸터 `전국도착 v4c`.
- **검증**: `work_jeonguk/verify_v4c.py` — 로컬/라이브 4뷰포트(390-dark, 360-dark, 390-light, 1440-dark). v4 471 + v4b 47~48 + v4c 42 체크, 로컬 4뷰포트 0 실패(560~561체크). 새 프로필 큰 글씨 기본·버튼 클릭 전환·새로고침 유지·저장값 `0` 유지·헤더/메뉴/토스트 라벨·강원/서울 화면·EN/JA/ZH 한글 0·줄바꿈 측정·Jua 로딩·콘솔 오류 0.

## v4b 주요 변경 — 데이터 로딩 안정성 대수술

- **`fetchRegionJson(id)` 헬퍼**: 메모리 캐시(`STATE.regionCache`) 우선 → `AbortController` 12초 타임아웃 → 실패·503·타임아웃·JSON 파싱 오류 시 **최대 3회 자동 재시도(400ms → 1000ms → 2000ms 지수 백오프)** → 모두 실패하면 `caches.match()`(Service Worker/Cache API) 폴백 확인. 시·도별 in-flight 요청은 중복 제거합니다.
- **로딩 스켈레톤 UI**: `#regionLoading`에 스피너·진행 문구 `불러오는 중… (재시도 n/3)`·안내 문장·스켈레톤 칩/카드(기본 레이아웃 유지)를 두고, 로딩·오류 중에는 `0곳` 알약을 숨겨 「2,083곳이라면서 0곳」 혼란을 없앴습니다.
- **지역 오류 격리**: 특정 시·도 로딩 실패는 그 지역 화면에만 격리되고 허브·다른 시·도의 데이터(`STATE.sidos`, `STATE.regionCache`)에는 영향을 주지 않습니다. 오류 화면에는 `↻ 다시 시도`(강제 네트워크 재조회) + `← 다른 시·도 보기` 버튼과 4개 언어 안내 문구를 제공합니다.
- **조용한 프리페치**: 허브의 시·도 카드에 hover / 터치 / 포커스하면 미리 불러오고, 유휴 시간(`requestIdleCallback`)에는 인기 4개 시·도(강원·서울·부산·제주)를 배경으로 미리 받아 둡니다. 프리페치 실패는 에러로 노출하지 않습니다.
- **서비스워커 `jeonguk-dochak-v4b`**: `/data/regions/*.json`은 **네트워크(8초 타임아웃) → 실패 시 캐시 폴백 → 둘 다 실패 시 503(JSON)** 구조. `gangwon.json`(683KB) 등 대용량 JSON도 정상 캐싱합니다.
- **강원도착 단독 사이트 연결**: 강원 뷰 상단에 `↗ 강원도착 단독 사이트로 보기`(`https://sasu52ssong.github.io/gangwon-dochak/`) 보조 링크(EN/JA/ZH 번역, 한글 0건).
- **교통수단 안내 명확화**: 거리·소요시간 안내에 **자동차(OSRM 실도로 추정, 실시간 교통 미반영)** 와 **대중교통·도보(네이버·카카오·구글 길찾기에서 실시간 확인 권장)** 를 구분 표기합니다(거점 상세 카드 `#dhcEtaNote`, 지도 `#mapHubEtaNote`, 맞춤 일정 `#itinNote`, 동선 출처 문구, 4개 언어 한글 0건).
- **검증**: `work_jeonguk/verify_v4b.py` — 로컬/라이브 4뷰포트(390-dark, 360-dark, 390-light, 1440-dark). v4의 471체크 유지 + v4b 체크(17개 시·도 JSON HTTP 200 & 파싱, 17개 시·도 카드 클릭 순회 0곳/loadError 0건, 1~2회 abort 후 자동 재시도 복구, 3회 재시도 실패 후 에러 UI + `↻ 다시 시도` 복구, 오류 격리, 프리페치, 강원 단독 링크, 교통수단 안내, SW 8초 타임아웃→캐시→503) 로컬 0 실패.

## v4 주요 변경

- **182개 전 지역 대표 교통 거점(hub)**: 강원 18개(`강원도착 platform.json` hubs 그대로) + 제주 9개 + 나머지 15개 시·도 155곳 = **182개 시·군·구 전부**에 대표 교통 거점(KTX·기차역, 고속/시외버스터미널, 공항, 여객선터미널)과 한 줄 도시 특징(`note`)을 한·영·일·중으로 구축했습니다. 각 `districts[]` 항목에 `hub{name,nameTr,kind,lat,lng}·note·noteTr`이 들어 있습니다. 좌표는 OpenStreetMap(Nominatim)·Google Maps 지오코딩·강원도착 platform.json 기반입니다.
- **취약 시·군·구 실정보·실사진 보강**: 장소가 0~3곳뿐이던 81개 시·군·구를 스캔해 `maps places` 조회(관광지 81 + 맛집·보강 12)로 평점·리뷰·영업시간·실사진을 보강하고 신규 203곳(모두 WebP 실사진·다국어 요약·신뢰도 배지)을 추가했습니다. 전체 1,885 → **2,088곳**, 182개 지역 모두 3곳 이상을 확보했습니다.
- **도시 거점 상세 카드(`#districtHubCard`)**: 지역 뷰에서 시·군 네이밍 칩(`#areaNaming`)이나 지도 거점 핀을 누르면 카드가 펼쳐집니다 — 별칭 단독 + 공식 지명(보조) + 한 줄 도시 특징, 대표 교통 거점(🚄/🚉/🚌/✈️/⛴️ + 종류), `내 위치 → 거점` 거리·예상 시간(브라우저 위치 또는 선택 출발지 기준 추정 → OSRM 실제 도로로 갱신, 서울 폴백 없음·권한 거부 안내), 거점 길찾기 3버튼(네이버·카카오·구글) + `＋ 거점 동선 담기`, 소속 카테고리 필터 탭(전체·명소·맛집·카페·숙소·반려견 + 건수 배지).
- **지도 거점 핀 레이어**: 시·도 지도에 소속 시·군·구의 대표 거점 핀(`#mapHubs .hub-pin`)을 표시하고, 툴바 `🚉` 토글로 보기/숨기기. 거점 핀 클릭 시 해당 도시 거점 카드와 필터가 즉시 연동됩니다. 지도 아래 `내 위치 → 거점` 도착시간 요약(`#mapHubEta`)도 표시됩니다.
- **검증**: `work_jeonguk/verify_v4.py` — 로컬/라이브 4뷰포트(390-dark, 360-dark, 390-light, 1440-dark) 471체크 + 데이터 26체크 0 실패. v3의 모든 체크 유지. 서비스워커 캐시 `jeonguk-dochak-v4`.

## v3 주요 변경

- **전국 182개 시·군·구 '겉바속초' 말장난 네이밍**: 강원 18개 시·군은 강원도착 공식 별칭(`겉바속초`, `강릉해`, `의기양양`, `춘천천히`, `앞날평창` 등)을 그대로 유지하고, 나머지 16개 시·도 164곳은 전부 지역 이름이 들어간 재치 있는 말장난으로 새로 지었습니다(예: `해운대박`, `수영하러`, `영도높이`, `종로워`, `마포텐`, `송파라다이스`, `중구난방`, `전주인공`, `여수롭다`, `담양반`, `경주마`, `수원해`, `파주말에`, `애월래요`, `성산해`). 짧은 `중·서·남·북·동` 구 이름도 도시 특색에 맞춰 각각 다르게 구분했습니다(`중구시장`·`중구녕`·`중구빵빵`·`중구짜장`·`중구난방` 등).
- **이름 두 번 반복 제거**: 한국어 화면의 칩 바·지도 라벨·TOP 6 배지·카드 헤더·상세에서 `속초 · 겉바속초` 같은 중복 표기를 없애고 **별칭 단독**으로 표시합니다. EN/JA/ZH 는 `brandTr` 번역 단독 표시(한글 0건).
- **지역 첫 화면 시·군 네이밍 칩 바**: 빠른 시작 버튼 바로 아래에 해당 시·도의 시·군 별칭 가로 스크롤 칩 바를 추가했습니다. 누르면 해당 시·군으로 즉시 필터되고 결과 위치로 스크롤됩니다(다시 누르면 전체).
- **랜덤 히어로 실사진**: 지역을 열거나 새로고침할 때마다 실사진을 보유한 장소 중 무작위로 대표 사진을 뽑습니다. 직전 사진은 `localStorage(jd.heroLast.v1.{sido})`로 기억해 연속 중복을 피하고, 히어로 위 캡션(`📸 장소명 · 시·군 별칭`)도 사진에 맞춰 함께 바뀝니다. `object-fit: cover`, EN/JA/ZH 캡션 번역, 깨진 사진 자동 교체 포함.
- **TOP 6 카드 레이아웃 수정**: 장소명 제목 줄과 아이콘/종류·별칭 메타 줄을 명확히 분리(2줄 flex column)해 제목과 부제가 한 줄에 붙던 문제를 고쳤습니다.
- **상세 라벨 한 줄 정렬**: 상세 모달의 `영업시간·운영`, `가격대` 등 짧은 항목 라벨에 `white-space: nowrap`을 적용해 두 줄로 꺾이지 않게 했습니다.
- **토스트 위치**: `큰 글씨 ON/OFF` 등 토스트를 헤더·시·도 칩 바를 가리지 않는 하단 탭 바 바로 위로 옮겼습니다. 언어 전환 시 이전 언어 토스트는 즉시 숨깁니다.
- **9개 시·도 Google Maps 실정보 보강**: 부산·대구·광주·울산·충남·전북·전남·경북·경남에 `maps places` 조회(72건)를 실행해 기존 장소 21곳의 평점·리뷰·영업시간·전화·홈페이지를 보강하고, 리뷰·평점이 좋은 맛집·숙소·명소 **62곳**을 실사진과 함께 새로 추가했습니다(전체 1,823 → **1,885곳**). 주소에 시·군·구가 명확한 장소 82곳의 시·군 배정도 바로잡았습니다(182개 지역 수 유지).

## 지역 데이터 (`data/regions/{sido}.json`)

| 시·도 | 전(v4e) | 후(v4f) | 시·군·구 | 비고 |
|---|---:|---:|---:|---|
| 강원 (`gangwon`) | 892 | 892 | 18 | `강원도착` 전체 + 공식 별칭 18개 (변경 없음) |
| 제주 (`jeju`) | 241 | 241 | 9 | `제주도착` 9개 권역 (변경 없음) |
| 서울 (`seoul`) | 77 | 637 | 14 | +560 (OSM·위키데이터) |
| 인천 (`incheon`) | 55 | 425 | 11 | +370 |
| 경기 (`gyeonggi`) | 104 | 824 | 22 | +720 |
| 대전 (`daejeon`) | 47 | 297 | 5 | +250 |
| 세종 (`sejong`) | 40 | 220 | 1 | +180 |
| 충북 (`chungbuk`) | 63 | 363 | 10 | +300 |
| 충남 (`chungnam`) | 67 | 417 | 12 | +350 |
| 광주 (`gwangju`) | 47 | 297 | 5 | +250 |
| 전북 (`jeonbuk`) | 71 | 421 | 13 | +350 |
| 전남 (`jeonnam`) | 76 | 476 | 15 | +400 |
| 부산 (`busan`) | 71 | 491 | 12 | +420 |
| 대구 (`daegu`) | 53 | 353 | 7 | +300 |
| 울산 (`ulsan`) | 55 | 305 | 5 | +250 |
| 경북 (`gyeongbuk`) | 67 | 467 | 12 | +400 |
| 경남 (`gyeongnam`) | 62 | 412 | 11 | +350 |
| **합계** | **2,088** | **7,538** | **182** | **+5,450** (OSM 4,566 · 위키데이터 884) |

- 전체 **7,538곳 · 182개 시·군·구**(전부 별칭·캐릭터 보유). 첫 화면은 `index.html` + `assets/app.css` + `assets/app.js` + `data/regions/index.json` 만 불러옵니다.
- 데이터 출처: Google Maps · Kakao Map(일부) · 위키데이터/위키백과 · OpenStreetMap Overpass · 공개 관광 자료. 사진은 Google Maps 장소 사진 · Wikimedia 공용 · 업체 웹사이트 · Naver Place 이미지(480×320 WebP).
- 별칭 원본: `work_jeonguk/v3_aliases.py` (182개 · ko/en/ja/zh). 빌드: `v4f_collect_wd.py` → `v4f_collect_osm.py` → `v4f_process.py` → `v4f_apply.py` → `build_site.py`.


## 기능 (v3)

- **지역 뷰 상단**: 랜덤 히어로 실사진 + 캡션(`📸 장소명 · 별칭`) · 빠른 시작(`지도에서 코스 그리기`, `맞춤 일정 만들기`) · **시·군 네이밍 칩 바** · **인기 여행지 TOP 6**(제목/메타 2줄 카드) · **카테고리 타일 런처**(명소 · 맛집·카페 · 숙소·예약 · 액티비티 · 🐶 반려견 여행 전문관 · 경비 계산기 · 업체 입점·제휴)
- **통합 검색·필터**: 검색(한/영/일/중) · 시군구 칩(별칭 단독) · 거리 칩(5/10/20/50km, 내 위치 기준) · 카테고리 칩 · 🐶 반려견 동반 · 📍 내 주변 거리 · 정렬(추천·평점·리뷰·이름·거리)
- **지도**: 실좌표 SVG 지도, 핀 · 시군구 윤곽/별칭 라벨 · 드래그/줌 · 동선 경로선(OSRM 실제 도로, 실패 시 직선×1.3 추정) · 일정 번호 핀(1→2→3)
- **맞춤 일정**: 간편(기간·테마·동행) / **상세 01~09**(출발 위치 · 날씨 실내 우선 · 기간 · 취향 복수 · 이동 수단 · 인원 · 예산 · 출발 시각 · 연령대 복수) → 하루 4곳 + 점심 타임라인 · 지도 번호 핀 · 일정 → 동선 담기 · `jd.itin.v1.{sido}` 저장
- **장소 카드**: 실사진(없으면 카테고리 타일), 🟢🟡⚪ 신뢰도 3단계 배지, 주소·영업시간·요금·주차 정보, 네이버·카카오·구글 길찾기, 유튜브/인스타그램 인라인 SVG 로고, `＋ 내 동선 담기`, `예약·문의 확인 ↗`, `✏️ 정보 수정·폐업 제보`
- **상세 모달**: 실사진 · 신뢰도 · 사실 정보(주소·시간·주차·가격·전화·출처·검증 시점, 라벨 한 줄) · 길찾기 3종 · 예약 확인 · 제보 · 링크 복사 · SNS
- **7대 검증 스트립**: 공식·공개 출처 / 실좌표 / 영업시간 / 주차 / 요금 / 실사진 / 한·영·일·중 번역
- **하단 5탭 바**: 홈 · 지도 · 맞춤 일정 · 내 여행 · 메뉴 (모바일 고정, 데스크톱 중앙 플로팅)
- **내 여행**: 저장된 동선(시도별) · 최근 일정 · 내가 남긴 제보
- **메뉴 시트**: 다크/라이트 · 글씨 크기 3단계(큰 글씨 · 중간 글씨 · 작은 글씨) · 언어 · 바로가기 · 입점 · 제보 · 관리자 잠금
- **글씨 크기 3단계(v4d: 기본 큰 글씨)**: easybar 세그먼트 `[data-size-pick="big|mid|small"]` · 헤더 `#largeBtn`(누를 때마다 큰→중간→작은→큰 순환) · 메뉴 `data-menu="size:big|mid|small"` → `html[data-text-size="big|mid|small"]`(+`large-text`/`text-mid`/`text-small`), `jd.textSize.v1` 저장(기존 `jd.large.v1` 호환). 저장값이 없으면 큰 글씨
- **뒤로가기(popstate)**: 어떤 모달이든 열려 있으면 뒤로가기로 닫힘(페이지 이탈 아님)
- **정보 수정·폐업 제보**: `#inquiryModal` · `jd.inquiry.v1` 저장 · 접수번호 `JK-I-YYYYMMDD-NNNN`
- **운영**: 여행 경비 계산기·엔빵 · 신뢰도 3단계 범례 · 관리자 잠금(비번 828852) · 업체 입점·제휴 신청 · 서비스워커 `jeonguk-dochak-v3`

## 검증 (v4d 기준)

`work_jeonguk/verify_v4d.py` — 로컬/라이브 4뷰포트(`390-dark`, `360-dark`, `390-light`, `1440-dark`) 자동 검증. `verify_v4.py` 471 + `verify_v4b.py` 47~48 + v4d 57 체크.

- 데이터(로컬): v4 26 + v4b 7 + v4d 22 체크 — sw 캐시 `jeonguk-dochak-v4d`·`?v=4d`·부팅 인라인 스크립트(`jd.textSize.v1`·`jd.large.v1` 호환·`data-text-size`·클래스), easybar 3버튼 세그먼트·헤더 `#largeBtn` 순환 라벨·메뉴 3단계, big 값 유지·mid 중간값 규칙·small 기본, 세그먼트 CSS, `STATE.textSize` 마이그레이션·`applyTextSize`·`toggleLarge` 순환, 새 번역 키 18개 4개 언어, footMeta v4d
- 화면(v4d): 새 프로필 큰 글씨 기본(`data-text-size="big"`·`html.large-text`, '큰 글씨' aria-pressed·청록) → '중간 글씨' 클릭(본문 16.25px·`text-mid`·`jd.textSize.v1="mid"`·토스트) → 새로고침 유지 → '작은 글씨' 클릭(본문 15px·`text-small`·토스트) → 새로고침 유지 → 헤더 🔍 3연타 순환(작은→큰→중간→작은) → 메뉴 3단계 선택·청록 강조 → 기존 `jd.large.v1` true/false/0 마이그레이션·새 키 우선 → app.js 없이 부팅 스크립트만으로 첫 페인트 전 3단계 반영 → 강원·서울 화면에서 세 단계 크기 순서(본문 17.5/16.25/15px, 카드명 19.5/17.75/16px, TOP6 h2 25/23.5/22px)·버튼 라벨 줄바꿈(단어/구절 경계)·섹션 헤더 수치 일관·칩 바 페이드·넘침 0 → EN/JA/ZH 중간 글씨 기준 한글 0·라벨·토스트 번역 → 허브 EN/JA/ZH 세그먼트·힌트·헤더 라벨 한글 0, 콘솔 오류 0, 가로 넘침 0
- HTTP(로컬·라이브): 17개 시·도 JSON 전수 HTTP 200 & JSON 파싱, SW `jeonguk-dochak-v4d` 캐시·8초 타임아웃→캐시→503
- 스크린샷: `work_jeonguk/verify_v4d_shots/` (`v4d_hub_big_*`, `v4d_hub_mid_*`, `v4d_hub_small_*`, `v4d_menu_small_*`, `v4d_gangwon_{big,mid,small}_*`, `v4d_gangwon_top6_mid_*`, `v4d_gangwon_{en,ja,zh}_mid_*`, `v4d_seoul_mid_*`, `v4d_hub_{en,ja,zh}_big_*`)
- 리포트: `work_jeonguk/v4d_report_local.json`, `v4d_report_live.json`

## 검증 (v4b 기준)

`work_jeonguk/verify_v4b.py` — 로컬/라이브 4뷰포트(`390-dark`, `360-dark`, `390-light`, `1440-dark`) 자동 검증. `verify_v4.py`의 471체크를 그대로 돌리고 v4b 체크를 더합니다.

- 데이터(로컬): v4 26체크 + v4b 7체크 — 17개 시·도 JSON 파싱·건수 일치(강원 892 · 제주 241 · 부산 71 · 서울 77), `sw.js` 캐시 v4b·8초 타임아웃·503 구조, 로딩/오류/단독링크/교통수단 요소, `fetchRegionJson`·재시도·프리페치
- HTTP(로컬·라이브): 17개 시·도 JSON 전수 **HTTP 200 & JSON 파싱** (18체크)
- 화면(v4b): 17개 시·도 카드 클릭 순회에서 `0곳` 0건 · `loadError` 0건 · 강원 단독 링크(EN/JA/ZH 한글 0) · hover/터치/idle 프리페치(조용히) · 자동차(OSRM)/도보/대중교통 안내 4개 언어 · **route.abort 2회 후 자동 재시도 복구**(재시도 n/3 문구·스켈레톤) · **3회 모두 실패 → 친절한 오류 + `↻ 다시 시도` 복구 + `← 다른 시·도 보기`** · 오류 격리(다른 시·도 정상)
- SW(로컬): `jeonguk-dochak-v4b` 캐시 · gangwon.json 캐싱 · 서버 10초 지연 시 **8초 타임아웃 후 캐시 폴백 200** · 오프라인 캐시 200 · 미캐시 503
- 스크린샷: `work_jeonguk/verify_v4b_shots/` (hub · gangwon_view/standalone · transport_note · retry_loading/error/success/recovered · v4 전체 화면)
- 리포트: `work_jeonguk/v4b_report_local.json`, `v4b_report_live.json`

## 검증 (v3 기준)

- 데이터: 182개 지역 brand 공백 0 · brandTr(en/ja/zh) 한글 0 · 별칭 중복 0 · 비강원 164곳 전부 새 이름 · 전체 1,885곳
- 화면: 시·군 별칭 단독(중복 `·` 0) · 네이밍 칩 바 + 클릭 필터/스크롤 · 랜덤 히어로(새로고침 시 변경 · 직전 회피 · 캡션 동기화 · EN 한글 0) · TOP 6 제목/메타 줄 분리 · 상세 라벨 `nowrap` · 토스트 안전 위치 · EN/JA/ZH 한글 0 · 개인 생활권 토큰 0 · 콘솔 오류 0 · 가로 넘침 0
- 스크린샷: `work_jeonguk/verify_v3_shots/` (hub · gangwon · seoul · busan · jeonnam · top6 · detail · en/light/360/1440)
- 리포트: `work_jeonguk/v3_report_local.json`, `v3_report_live.json`
