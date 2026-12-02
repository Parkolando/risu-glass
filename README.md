# RisuGlass

Apple **Liquid Glass** 디자인 언어로 통일된 **iOS / iPadOS / Android**용 RisuAI 호환 모바일 클라이언트입니다.  
기존 RisuAI 사용자가 사용하던 **캐릭터 파일, 모듈, 프롬프트 프리셋**을 그대로 가져와 이어서 사용할 수 있습니다.

## 주요 기능

### 1. RisuAI 마이그레이션 호환
- **캐릭터 카드**: `.charx` (ZIP + 내장 `module.risum` + 에셋), `.jpeg`/`.jpg` (CharX-embedded JPEG), `.png` (Character Card v3 `ccv3` / v2 `chara` + `chara-ext-asset_*`), `.json` 임포트 및 `.charx`/`.png`/`.json` 익스포트
- **모듈**: `.risum` (RPack 바이너리 + 에셋), `.lorebook`, RisuAI/SillyTavern 로어북 `.json` 임포트 및 `.risum` 익스포트
- **프롬프트 프리셋**: `.risup` (RPack + zlib + msgpack + AES-256-GCM), `.risupreset`, RisuAI 및 SillyTavern `.json` 임포트 및 `.risup`/`.json` 익스포트

### 2. RisuAI 호환 런타임 엔진
- **멀티 LLM 스트리밍**: OpenAI, Anthropic, Google Gemini, OpenRouter, Custom Reverse Proxy
- **CBS (`{{...}}`) 매크로**: `{{char}}`, `{{user}}`, `{{getvar::}}`, `{{setvar::}}`, `{{addvar::}}`, `{{#if}}`, `{{equal::}}`, `{{random::}}`, `{{roll::}}`, `{{img::}}`, `{{raw::}}` 등 중첩 매크로 지원
- **로어북 활성화**: 상시 활성화(`constant`), 선택적 보조키(`selective`), 정규식 키, 대소문자 구분, `insertorder` 정렬, 재귀 스캔
- **정규식 스크립트**: `editinput`, `editprocess`, `editoutput`, `editdisplay` 파이프라인
- **커스텀 HTML/CSS 출력**: `backgroundHTML`, 모듈 `backgroundEmbedding`, 상태창 HTML/CSS, 내장 이미지 에셋 자동 리사이징 WebView 렌더링
- **Lua 5.3 트리거 VM**: 순수 JS `fengari` 샌드박스에서 `onStart`/`onInput`/`onOutput`/`onDisplay` 및 `getChatVar`, `setChatVar`, `getChat`, `setChat`, `addChat`, `getLoreBooks`, `cbs`, `alertNormal`, `stopChat` 등 RisuAI API 실행

### 3. Apple Liquid Glass 통합 디자인
- **iOS 26 / iPadOS 26 (iPad Pro 13" M4, iPad Air 11" M2)**: `expo-glass-effect`를 통한 Apple 네이티브 `UIGlassEffect` + `GlassContainer` 모핑, 768pt 이상 태블릿 적응형 Split View 사이드바
- **Android (Galaxy S26 Ultra)**: 과도한 굴절/색수차 셰이더 없이 깔끔한 Frosted Blur + 반투명 글래스 + 1px 하이라이트 보더

## 맥(Mac) 없이 빌드 및 설치하기 (GitHub Actions)

### iPadOS / iOS (`RisuGlass-unsigned.ipa`)
1. GitHub 레포의 **Actions** 탭 → **Build iOS / iPadOS Unsigned IPA (Liquid Glass)** → **Run workflow** 클릭
2. 완료 후 Artifacts에서 `RisuGlass-iOS-iPadOS-unsigned-ipa` 다운로드
3. **SideStore / AltStore / Sideloadly**로 iPad Pro 13" M4 또는 iPad Air 11" M2에 설치

### Android (`RisuGlass-android.apk`)
1. GitHub 레포의 **Actions** 탭 → **Build Android APK** → **Run workflow** 클릭
2. 완료 후 Artifacts에서 `RisuGlass-Android-APK` 다운로드 후 Galaxy S26 Ultra에 설치

## 로컬 개발 (Windows)

```bash
npm install
npm run typecheck
npm test
npm start
```
