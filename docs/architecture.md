# 런타임 구조

- 기준: 초기 목업 v0.12 이관 커밋 12c42cbacc97978d6c51471d15874d7a1a2f82d8. 제품 버전 v0.1.0 유지(PM-001). 규칙·수치·기물 파츠를 바꾸지 않는 내부 이관.
- game.js: 상태·장기 규칙·경제의 소유자, UI에 대한 DOM 의존 없음. combat.js: 행동 전이 및 계획. render.js/ui.js: 표시 및 입력. runtime.js: GameKit 로컬 세션 연결. view-state.js: 표시 전용 상태.
- GameKit v0.67.77 (불변 커밋 c6fd70c7ac0505f60be46ad5db4c053b49f7059e) simloop·deterministic만 포함. manifest의 SHA-256 기록. 20 TPS, 시간 설정 단위 ms, 경과 시각은 tickTime과 절대 틱에서 파생. 기존 LCG 난수열은 회귀 호환을 위해 유지. 1·2·4배속은 시뮬레이션 시간 자체가 아닌 simloop pace로 제어.
- 장기 고유 합법수와 발판/길막 기반 BFS는 일반 지형 탐색과 계약이 달라 게임 코드에 둔다. 전장과 캐릭터는 GameKit WebGL 2로 제출한다. 멀티플레이·PWA·3D는 추가하지 않는다.
- 렌더의 예상 배치는 원본 기물을 변경하지 않고 가상 기물로 평가한다. 게임 종료 DOM 처리는 UI에서 읽는다.

## 검증 기준

- 기존 v0.12 목업과 GameKit 이관 후보의 Chromium 고정 시드 5종을 동일한 구매·배치 정책으로 비교한다. 각 결과의 종료 라운드, 승자, 틱 수가 일치해야 한다.
- 모바일 390×844 HTTP 진입, 구매·배치·스킨 전환·4배속 전투·한 화면 UX를 확인한다. 실제 기기 검증은 별도다.
- 2026-12-14 이관 후보 c2fb1d430d77fcdc0d00b3c9d6ace608047268d6: 브라우저 시나리오 통과. 시드 11/22/33/44/55의 종료 라운드 14/7/9/6/6, 승자 1/0/1/1/1, 틱 2771/1288/1695/1192/1187로 원본과 일치. 정적 검사에서 발견한 포맷 및 미사용 변수는 후속 커밋에서 정리한다.

## WebGL 2 렌더링

- GameKit v0.67.77의 rendering 및 vector-assets-loader 불변 배포본을 추가한다. 원본 파츠 SVG는 `assets/parts/`에 한 번만 정의한다. 시작 시 한 번 컴파일하고 MeshBuilder.combine으로 7종×2진영 보관 메시를 조립한다. 생성 geometry는 커밋하지 않는다.
- 파츠의 회전·스케일·이동은 기존 애니메이션과 동일한 숫자 pose를 사용한다. GameKit VectorContext가 부품별 affine 행렬을 GPU에 제출한다. 등급은 기존 크기/별 개수만 변경한다.
- 기존 760×650 논리 좌표와 y-sort 유지. 보드·경로·게이지·효과·심볼은 VectorContext의 도형/메시, 글자만 기존 네이티브 폰트 호환용 SVG HUD. Canvas 2D fallback이나 전장 전체 이미지 업로드 없음.
- 인접 primitive는 GameKit 공용 stream, 독립적으로 움직이는 캐릭터는 결합 메시 한 번씩 제출한다. 원본 painter order 때문에 그림자와 메시 경계가 배치를 끊는다. 모든 기물이 한 draw인 것은 아니다. `window.__game.renderStats()`에서 drawCalls, vertices, textureCount, mesh 및 buffer 통계를 읽는다. 실제 GPU 성능은 별도 측정한다.
- WebGL context loss/restore는 GameKit 장치와 보관 메시가 소유한다. 초기화 실패는 명시적으로 화면에 알린다.
