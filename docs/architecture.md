# 런타임 구조

- 기준: 초기 목업 v0.12 이관 커밋 12c42cbacc97978d6c51471d15874d7a1a2f82d8. 제품 버전 v0.1.0 유지(PM-001). 규칙·수치·기물 파츠를 바꾸지 않는 내부 이관.
- game.js: 상태·장기 규칙·경제의 소유자, UI에 대한 DOM 의존 없음. combat.js: 행동 전이 및 계획. render.js/ui.js: 표시 및 입력. runtime.js: GameKit 로컬 세션 연결. view-state.js: 표시 전용 상태.
- GameKit v0.67.77 (불변 커밋 c6fd70c7ac0505f60be46ad5db4c053b49f7059e) simloop·deterministic·rendering을 사용. manifest의 SHA-256 기록. 20 TPS, 시간 설정 단위 ms, 경과 시각은 tickTime과 절대 틱에서 파생. 기존 LCG 난수열은 회귀 호환을 위해 유지. 1·2·4배속은 시뮬레이션 시간 자체가 아닌 simloop pace로 제어.
- 장기 고유 합법수와 발판/길막 기반 BFS는 일반 지형 탐색과 계약이 달라 게임 코드에 둔다. 전장과 캐릭터는 GameKit WebGL 2로 제출한다. 멀티플레이·PWA·3D는 추가하지 않는다.
- 렌더의 예상 배치는 원본 기물을 변경하지 않고 가상 기물로 평가한다. 게임 종료 DOM 처리는 UI에서 읽는다.

## 검증 기준

- 기존 v0.12 목업과 GameKit 이관 후보의 Chromium 고정 시드 5종을 동일한 구매·배치 정책으로 비교한다. 각 결과의 종료 라운드, 승자, 틱 수가 일치해야 한다.
- 모바일 390×844 HTTP 진입, 구매·배치·스킨 전환·4배속 전투·한 화면 UX를 확인한다. 실제 기기 검증은 별도다.
- 2026-12-14 이관 후보 c2fb1d430d77fcdc0d00b3c9d6ace608047268d6: 브라우저 시나리오 통과. 시드 11/22/33/44/55의 종료 라운드 14/7/9/6/6, 승자 1/0/1/1/1, 틱 2771/1288/1695/1192/1187로 원본과 일치. 정적 검사까지 통과한 후 PR #1을 병합했다.

## WebGL 2 스프라이트 렌더링

- GameKit v0.67.77의 `Pbr2DRenderer`와 `PostProcess2D`를 사용한다. 일반 VectorContext는 화면 HUD만 담당한다. 벡터 메시와 SVG 컴파일러는 전장에 쓰지 않는다.
- 27종 원본 SVG와 장기판·토큰의 저작된 도형을 초기화에서만 알베도 텍스처로 래스터화한다. 아틀라스 재질을 선등록하고 색이 동일한 파츠를 공유한다. 전투 중 이미지 생성·업로드는 하지 않는다.
- 공용 정점 4개·인덱스 6개 Quad, Material ID(56B/instance), 최대 4,096 인스턴스/chunk. 장기판·선택 표시·유닛의 독립 파츠·현재 타격 이펙트를 기존 painter 순서로 한 PBR 장면 pass에 제출한다. 개체별 메시나 재질별 draw는 없다.
- v0.1.0 기준 컬러 아틀라스 2,048² 1 layer, Unlit 및 선형 RGBA8 scene target, sRGB resolve 1 pass로 검증했다. 현재 재질과 후처리 설정은 아래 v0.1.1 절을 따른다.
- 760×650 논리 좌표, 기존 파츠 수치와 별 크기를 유지한다. 깃발/귀/코의 기존 초 단위 각속도 표현을 ms 단위로 환산한다. 원본 UI 글자는 네이티브 SVG HUD를 사용하고 체력·행동 게이지와 함께 후처리 밖에 둔다.
- `window.__game.renderStats()`에서 실제 drawCalls, worldInstances, sceneDraws, instanceBytes, textureCount, imageTexUploadCount 등을 읽는다. 수치는 GPU 시간 측정이 아니다.

- 고정 36기 검수(시드 11, Chromium SwiftShader, 390×844): 월드 389 instances, PBR scene 1 draw, resolve 1 draw, HUD 1 draw. 월드 instance 전송 21,784B, 전체 버퍼 전송 475,384B(HUD 포함), 정상 프레임 이미지 업로드 0, 기물별 mesh 0. GPU 실행 시간·실기기 성능은 측정하지 않았다. 기존 렌더와 동일한 시드 14기 장면의 세 스킨과 모바일·데스크톱을 시각 확인했다.

## v0.1.1 VFX · 재질

- GameKit v0.67.77 PBR sprite relief 모델, 방향광 2개 및 실제 hit/counter/death에서 최대 8개 점광원. 동시 광원 초과 시 강도가 높은 것을 우선한다. 파츠·장기판·토큰의 원본 알베도, procedural Normal 및 ORMH를 로딩 시에만 생성하며 material ID를 공유한다. 원본 SVG, 기존 파츠 모양 및 논리 판정 유지. 나무결·베벨·금속/천/피부 재질 분리, 부드러운 접지 그림자.
- HDR 가능 장치에서 RGBA16F, 1/2 해상도 Bloom, filmic tone mapping, sRGB resolve. HDR 미지원 장치는 RGBA8 + filmic으로 명시적 품질 저하, Bloom 미실행. 전장 외 UI 및 게이지는 후처리 밖이다.
- 공격 동작의 실제 진행 위상과 명중 이벤트에 동기화된 무기별 타격 형태, 포의 폭발/연기, 돌진 먼지, 반격, 사망 소멸, hit flash. 실제 빗나감에는 피해 섬광/광원을 내지 않는다. statelessRandom은 표시 입자에만 사용한다. 물리, HP, AI, 행동 쿨, 히트스톱 변경 없음.
- 모든 세계 효과는 동일한 PBR 배치의 공용 Quad이며 이미지·재질 등록은 시작 시 완료된다. 광원과 Bloom은 정해진 렌더 상태/pass만 추가하고 기물 종류별 draw를 생성하지 않는다. GPU pose 및 월드 height shadow는 이번 범위에서 미사용. 성능 실측과 별개로 기능/시각 검수한다.

- 고정 seed 11, 14기, 1024×900 화면의 배치·tick 35·80 및 390×844 화면을 기준본과 비교했다. 첫 후보의 섬광이 유닛을 가려 접지광/충격파는 유닛 뒤로 옮기고 전면 섬광의 크기와 강도를 줄였다. 두 번째 후보의 실제 명중 장면에서 4개 광원, 월드 1 draw, HDR/Bloom 및 resolve 4 draws, HUD 1 draw를 확인했다. 장치 실성능 및 독립 검수는 별도다.

## v0.1.2 메인 · FTUE · 신규 배치 공개

- 기준 main: 4dd79f8643f81dd45880790f4fb3f1c9eb290db5 (v0.1.1). 메인과 플레이는 별도 URL 모드이며 시연은 같은 런타임을 별도 iframe에서 실행한다. 메인 이탈 시 iframe을 제거하며 실제 플레이 상태와 공유하지 않는다. 기존 고정 GameKit simloop를 재사용한다. GameKit scenario 번들은 현재 vendor에 없어 이번에는 고정 seed·장면 정의와 기존 루프로 시연한다.
- 배치 시각 정보는 game.js의 visibleBoard/visibleOcc로 한정한다. 실제 AI 모델은 기존 occ를 사용한다. 이번 라운드 place로 표시된 적 기물만 비공개이며 실제 전투 계획 및 RNG의 기존 순서는 유지한다. 이는 로컬 AI 대전의 표시 계약이고 온라인 비밀 입력 프로토콜은 포함하지 않는다.
- shop → deploy → battle 전이. deploy 동안 simloop의 전투 advance가 금지되며 시각 좌표만 보간한다. 480ms 비행, 최대 100ms 시차, 120ms 안착 총 700ms. 기존 PBR 공용 Quad와 HUD를 사용하며 런타임 이미지 로드는 추가하지 않는다. 결정론 하네스는 표현 단계를 생략하고 모델 전투를 직접 시작한다.
- 튜토리얼은 현재 실제 모델 상태로 단계를 유도한다. localStorage에는 완료 여부만 저장하며 본게임 저장은 추가하지 않는다.
- 검수 후보: 메인 진입, 튜토리얼 단계, 신규 적 기물 비공개, 공개 중 틱 동결, 전투 시작 및 기존 고정 seed 결과. 브라우저·실기기 검증 및 배포 결과는 별도 확인이 필요하다.
