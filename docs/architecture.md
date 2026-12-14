# 런타임 구조

- 기준: 초기 목업 v0.12 이관 커밋 12c42cbacc97978d6c51471d15874d7a1a2f82d8. 제품 버전 v0.1.0 유지(PM-001). 규칙·수치·기물 파츠를 바꾸지 않는 내부 이관.
- game.js: 상태·장기 규칙·경제의 소유자, UI에 대한 DOM 의존 없음. combat.js: 행동 전이 및 계획. render.js/ui.js: 표시 및 입력. runtime.js: GameKit 로컬 세션 연결. view-state.js: 표시 전용 상태.
- GameKit v0.67.77 (불변 커밋 c6fd70c7ac0505f60be46ad5db4c053b49f7059e) simloop·deterministic만 포함. manifest의 SHA-256 기록. 20 TPS, 시간 설정 단위 ms, 경과 시각은 tickTime과 절대 틱에서 파생. 기존 LCG 난수열은 회귀 호환을 위해 유지. 1·2·4배속은 시뮬레이션 시간 자체가 아닌 simloop pace로 제어.
- 장기 고유 합법수와 발판/길막 기반 BFS는 일반 지형 탐색과 계약이 달라 게임 코드에 둔다. 현재 Canvas 2D 파츠 렌더는 WebGL 전환 요청이 없으므로 보존한다. 멀티플레이·PWA·3D는 추가하지 않는다.
- 렌더의 예상 배치는 원본 기물을 변경하지 않고 가상 기물로 평가한다. 게임 종료 DOM 처리는 UI에서 읽는다.
