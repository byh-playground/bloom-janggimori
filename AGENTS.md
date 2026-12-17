# 장기모리 개발 안내

작업 전에 https://raw.githubusercontent.com/byh-playground/bloom-reference/main/AGENTS.md 를 받아 전부 읽고 규칙 줄을 따릅니다. 상세는 각 줄 끝 링크 절만 읽고 규칙 적용·위반은 ID로 보고합니다.

- 게임 규칙과 현재 능력치는 [PRD](docs/PRD.md) 및 해당 기능 소스를 기준으로 합니다.
- 수정 전 최신 main/태그/커밋을 확인하고 작업 브랜치에서 검증한 뒤 PR을 병합합니다.
- 게임 로직은 GameKit simloop 기반 고정 10 TPS, 시간은 ms 단위입니다. UI·렌더는 모델에서 분리합니다. 판정과 시각 애니메이션을 분리합니다.
- 화면은 전장 → 대기석 → 상점 순서로 한 화면에 표시하며, 터치와 마우스를 함께 지원합니다.
- HTML/CSS/화면 JS는 정적으로 실행합니다. Worker 권위 런타임만 같은 GameKit 배포 도구로 내용 주소형 자산으로 패키징합니다. GameKit은 `vendor/gamekit.json`에 기록한 불변 배포 버전을 사용합니다. 배포 번들을 직접 수정하지 않습니다.
- 검증 결과와 미실행 범위를 기록하고, 실제 플레이·화면 관찰과 원격 배포 결과를 구분합니다.

- 전장과 파츠는 GameKit PBR 공용 Quad 스프라이트 인스턴싱을 사용합니다. 기물은 GameKit의 PNG/PBR 아틀라스 로더로 사전 저작한 맵과 프레임을 초기화 때 등록합니다. 기물 SVG 원본은 `tools/art-source/units/`에만 두며 배포·런타임 로딩·SVG 래퍼를 금지합니다. 전투 중 이미지 업로드·기물별 메시·Canvas2D 전장 fallback을 두지 않습니다. HUD는 후처리 이후에 표시합니다.
