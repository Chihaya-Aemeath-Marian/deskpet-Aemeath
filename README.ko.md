# deskpet-Aemeath (v1.1)

[日本語](README.md) | [中文](README.zh.md) | [English](README.en.md) | **한국어**

Electron 39 + Vite + Three.js(`MMDLoader` / `CCDIKSolver` / `MMDAnimationHelper`)로 제작된 **Windows용 로컬 「에이메스」 3D 데스크톱 AI 펫**입니다.  
**클라우드 LLM(Gemini / OpenAI 호환 등)**과 **로컬 LLM(Ollama / llama.cpp 등)**을 모두 지원하며, **다중 로컬 호환 TTS 엔진**을 등록해 실시간 립싱크 음성 대화를 즐길 수 있습니다(TTS 미연결 시 텍스트 대화만으로도 정상 동작).

> **문서**: 📘 [설치 및 사용 가이드 (GUIDE.md)](GUIDE.md) ｜ 📝 [v1.1 변경 이력 (CHANGELOG.md)](CHANGELOG.md) ｜ 💃 [VMD 폴더 가이드 (motions/HOW_TO_USE.md)](motions/HOW_TO_USE.md)

> [!CAUTION]
> **【저작권 및 이용상 중요 안내】**  
> 본 프로젝트는 **비공식 팬메이드(개인 이용 목적) 도구**이며, 원작 『명조(Wuthering Waves)』 및 KURO GAMES와 일절 관련이 없습니다.  
> 본 저장소에는 **`.pmx` 3D 모델, 텍스처, 원작 성우 음성, API 키 등이 포함되어 있지 않습니다**. 외부 모델 및 음성을 사용할 때는 반드시 공식 배포처의 약관을 준수하시고, **상업적 이용·재배포·권리 침해 행위를 엄격히 금합니다**.

---

## 주요 기능

* **3D 뷰어 및 물리 표현**: 투명 최상단 분리 창 구조, 전신/바스트 줌 전환, 화면 모서리 위치 유지, 3가지 렌더링 스타일(`정밀 실기` / `경량 툰` / `원판 소프트`), 의상별 전체·부위별(얼굴/눈/피부/머리카락/의상/장식) 재질 조정 및 사용자 질감 프리셋 저장, 머리카락·소매·치마 천 물리, 안구 선행 시선 추적, 자율 행동 및 부위별 인터랙션.
* **향상된 `.vmd` 모션 재생**: VMD 선택·랜덤 재생·볼륨 조절(0%~100%), 동일 하위 폴더의 소품(`.pmx`+`.vmd`) 및 반주 음원 자동 동기화, 30fps VMD 60/120 FPS 부드러운 보간, 재생 시작 시 표정 초기화 및 눈 감김 중복 방지, 종료 시 0.78초 자연 복귀.
* **AI 대화 및 다중 TTS 엔진**: 다중 LLM 프로필, 사용자 정의 로컬 TTS 프로필 관리(추가/삭제, 엔진 폴더 및 선택적 실행 스크립트 `.bat / .exe` 지정), 대화창 실시간 음성 볼륨 슬라이더(0%~100%, 립싱크 정확도 유지), 4개 언어 UI·대화(일본어/중국어 간·번체/영어/한국어), 마이크 음성 입력(STT), PC 음악 비트 반응, 정기 알림, 검색·재생 지원 대화 기록 및 저토큰 장기 기억.
* **게임 모드 및 고주사율·멀티모니터/터치 지원**: `30 / 60 / 120 FPS` 선택(게임 모드 및 대기 시 자동 `30 FPS`), 전체화면/보더리스 게임 자동 감지 및 완전 클릭 투과, 혼합 DPI 멀티모니터 원클릭 이동(2K / 4K / 세로형 터치스크린 HYTE Y70 Touch 등), 28종 앱 아이콘 선택.

전체 v1.1 변경 사항은 [CHANGELOG.md](CHANGELOG.md)를 참고하세요.

---

## 빠른 시작

> [!NOTE]
> 모델 재배포가 금지되어 있어 `.pmx` 파일은 포함되어 있지 않습니다. 아래 공식 배포 페이지에서 직접 다운로드 후 설정에서 연결하거나 `models/` 폴더에 배치해 주세요.

| 의상 | 공식 배포 페이지 (『명조』 공식 / AplayBox) |
| :--- | :--- |
| **에이메스 (교복)** | https://www.aplaybox.com/details/model/aSj9BWmAJGLd |
| **에이메스 (전투복)** | https://www.aplaybox.com/details/model/VAUBif86B0mu |
| **에이메스 (어린 시절)** | https://www.aplaybox.com/details/model/A04Gv0dhsIe2 |

```bash
npm install
npm run build:web
# 이후 start-pet.bat 실행 (또는 npx electron .)
```

> [!TIP]
> ### 📘 상세 설치・설정・사용 가이드 → **[GUIDE.md 열기](GUIDE.md)**
> 모델 연결, LLM / 로컬 TTS 엔진 설정, `.vmd` 모션 폴더 구성, 멀티모니터 전환 및 일상 조작의 자세한 방법은 **[GUIDE.md](GUIDE.md)** 를 참고해 주세요.

---

## 전역 단축키

| 단축키 | 동작 |
| :--- | :--- |
| `Alt + Shift + A` | 조작 패널을 앞으로 표시하고 채팅 입력란에 포커스 |
| `Alt + Shift + G` | 게임 모드(완전 클릭 투과 · 30 FPS 고정) ON / OFF |
| `Alt + Shift + H` | 앱 전체 표시 / 숨기기(시스템 트레이 보관) |

---

## 출처 및 감사 (Credits & Acknowledgements)

> [!IMPORTANT]
> 성우의 권리와 저작권 보호를 위해 본 저장소에는 **AI 음성 합성에 공식 허용된 공개 코퍼스 샘플만** 포함되어 있습니다. 별도 참조 음성을 사용할 때도 저작권과 음성 권리를 존중하고 무단 공개·재배포를 삼가 주세요.

* **JVNV Corpus**: 도쿄대학교 사루와타리 연구실 ([litagin/jvnv_corpus_v1_no_nv](https://huggingface.co/datasets/litagin/jvnv_corpus_v1_no_nv) / **CC BY-SA 4.0**) — 포함: `voices/ja/jvnv_F1_happy_regular_02.wav`, `jvnv_F2_happy_regular_02.wav`
* **오픈소스 및 API**: [Three.js](https://threejs.org/) (MIT) / Electron (MIT) / Vite (MIT) / TypeScript (Apache-2.0) / [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS) (MIT) / [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT) / Ollama (MIT) / Google Gemini API

---

## 보안 및 개인정보 (Security & Privacy)

* **전체 소스 코드 공개**: 난독화된 코드나 출처 불명의 사전 빌드 `.exe`는 포함되어 있지 않습니다.
* **로컬 완결 · 텔레메트리 없음**: 설정, API 키, 대화 기록, 장기 기억, 음성 캐시는 모두 사용자 PC 내부에만 저장됩니다.
* **프로세스·게임명 수집 없음**: 게임 모드 자동 감지는 전체화면 상태만 확인하며 실행 중인 프로세스나 게임 이름을 읽거나 전송하지 않습니다.
* **완전 오프라인 지원**: 로컬 LLM + 로컬 TTS 조합 시 오프라인으로 동작합니다.

---

## ⚠️ 저작권 및 면책 사항 (필독)

> [!CAUTION]
> * **비공식 프로젝트**: 『명조(Wuthering Waves)』 및 캐릭터의 모든 저작권·지식재산권은 **KURO GAMES**에 귀속됩니다.
> * **모델·개인 데이터 미포함**: 본 저장소에는 `.pmx` 모델, 텍스처, `.vmd` 모션, 개인 음성 파일, API 키가 일절 포함되어 있지 않습니다.
> * **약관 준수**: 공식 배포처에서 받은 `.pmx` 모델과 외부 음원에 대해 **재배포·상업적 이용·R18·공서양속 위반** 금지 사항을 반드시 지켜 주세요.
> * **면책**: 본 도구 및 외부 모델·음성·API 이용으로 발생하는 모든 문제와 손해에 대해 제작자는 책임을 지지 않으며, 모든 이용은 **사용자 본인의 책임** 하에 진행됩니다.
