# 장기모리 · JANGGIMORI

장기의 이동 규칙으로 자동 전투를 펼치는 실시간 전략 오토배틀러입니다. PvP와 보스 레이드 사이에 병력을 보충하고, 전장의 아군을 보호하는 배치를 통해 상대 장군을 처치하세요.

[브라우저에서 플레이](https://byh-playground.github.io/bloom-janggimori/)

## 핵심 특징

- **#AutoBattler** — 기물과 보스는 행동 게이지가 차면 이동하거나 공격을 준비합니다. 충전할 때마다 행동 쿨타임이 ±10% 범위에서 달라집니다. 공격 준비 중에는 피할 수 없습니다.
- **#MutualProtection** — 아군이 적의 공격 범위에 있으면 보호 기물이 자리를 지키고 반격합니다.
- **#PersistentBattlefield** — 라운드 사이 체력·위치·행동 게이지가 유지됩니다.
- **#UnitUpgrade** — 같은 기물 3개를 합성해 성장시킵니다.
- **#BossRaid** — 보스 체력을 20% 깎을 때마다 1G를 얻습니다(최대 5G). 멧돼지와 호랑이는 기물이 인접하면 반원 5칸을 휩씁니다. 보스에게 맞아 날아간 기물은 착지 후 잠시 몸을 추스르고 가까운 교차점으로 이동합니다. 생존 기물은 남은 체력으로 돌아옵니다. 장군이 쓰러지면 해당 레이드만 실패하고 다음 라운드를 HP 1로 시작합니다.
- **#CutoutAnimation** — 캐릭터, 클래식 장기말, 심볼을 선택할 수 있습니다.

## 로컬 실행

WebGL 2가 지원되는 브라우저가 필요합니다. GameKit 고정 배포 모듈을 `vendor/`에 포함합니다. 별도 빌드 없이 실행합니다. 저장소 루트에서 `python3 -m http.server 8000`을 실행한 뒤 http://localhost:8000/ 을 엽니다.

메인에서 게임 시작 → 상점에서 기물 구매 → 아군 진영에 비밀 배치 → 양쪽 병력 안착 → PvP 10초 또는 PvE 최대 30초 자동 전투. 오행 조합 시너지와 경기 중 선택하는 전술 증강으로 매 판 새로운 빌드를 구성합니다. AI 대전과 공용 매칭 서버를 사용하는 1대1 온라인 대전, 친구 코드 대전을 제공합니다. PC 마우스 및 모바일 터치를 지원합니다. 메인 화면에서 앱 설치를 선택하면 PWA로 설치할 수 있으며, 서비스 워커가 제어한 상태에서 한 번 불러온 게임은 오프라인에서도 실행할 수 있습니다.

[기획 및 전투 규칙](docs/PRD.md) · [렌더링·런타임 구조](docs/architecture.md) · [초기 이관 기록](docs/handoff.md) · [BLOOM Reference](https://github.com/byh-playground/bloom-reference) · [BLOOM GameKit](https://github.com/byh-playground/bloom-gamekit)
