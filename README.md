# 프로젝트 웹툰 — 장면별 작업실

기존 ZIP의 양면 보기, 드로잉 캔버스, AI 도킹, Electron IPC, Python 포맷 엔진을 유지하며 장면 트리와 v4 매일 쓰는 편의 기능을 통합했습니다.
Lovable 실행 환경에 맞춰 웹 진입점은 React + TanStack Start로 이식했습니다. 기존 JSX 원본은 `docs/legacy-src/`에 보관했습니다.

## 로컬 실행

필요: Node.js 22.12 이상(또는 최신 LTS), npm, Python 3.10 이상.

압축을 풀고 `project-webtoon-integrated` 폴더에서:

```sh
npm install
npm run dev
```

브라우저에서 **http://localhost:8080** 을 엽니다.

Electron 창까지 함께 실행하려면 처음 한 번:

```sh
python -m pip install -r python/requirements.txt
cd electron
npm install
npm run dev
```

macOS/Linux에서 `python` 명령이 없다면 `python3`를 쓰세요. Electron은 Windows에서 python, 나머지에서는 python3를 기본으로 호출합니다. 다른 Python 경로를 쓰려면 `PYTHON` 환경 변수를 지정합니다.
`electron/npm run dev`는 웹 서버와 Electron을 같이 실행합니다. 이미 루트에서 웹 서버를 실행했다면 electron 폴더에서는 **npm start** 만 실행하세요.
웹 서버는 8080 포트를 고정 사용합니다. 포트를 점유한 다른 프로그램이 있으면 종료하세요.

## 이번 통합에서 사용할 수 있는 기능

- 좌측 완성 원고 / 우측 편집, 양면·편집만·미리보기만, 좌우 바꾸기와 너비 조절
- 선택한 장면의 컷 > 대상 > 부위 > 선화·밑색·명암 트리
- 노드 추가(선택에 따라 대상·부위·레이어), 이름 변경, 복제, 삭제, 같은 부모 안의 순서 이동, 표시·잠금, 불투명도, 전문가 모드 블렌딩
- 필압·손떨림 보정 브러시, 지우개, 채우기, 올가미 채움, 스포이드, 컷 선, 말풍선 입력·이동·삭제
- 초보·전문가 모드, 집중 모드, 좌우 반전·회전, 우클릭 원형 메뉴, Ctrl+K 명령 검색, 왼손잡이 배치
- 참고 이미지 고정 창(제목줄 드래그), 대사 원고 배분(빈 줄/---/#컷 구분), 컷 간격과 휴대폰 형태 미리보기
- 회차 진행률(컷 완료 체크), 마감일, 직전 컷 어니언 스킨
- 원고와 레이어 이미지 IndexedDB 자동 저장, 마지막 저장본 재시작 복구, 실행취소·다시 실행·기록 이동(최대 30개; 기록은 앱 실행 동안 유지)
- 현재 컷/장면 PNG, PSD/PSB 트리 보존 내보내기, PSD/PSB 가져오기(새 대상에 넣어 원본을 덮어쓰지 않음)
- Electron의 Python 엔진을 통한 ORA/TIFF/일반 이미지 변환; PSD·PSB는 웹의 ag-psd로 내보내기, Python으로 가져오기
- AI 도킹 새 창 링크, 결과 이미지 넣기; Electron 전용 AI 창의 다운로드 이미지 전달 유지

## 단축키

B 브러시 / E 지우개 / G 채우기 / L 올가미 / I 스포이드 / T 대사 / U 컷 선 / V 말풍선 이동

Ctrl+Z 실행취소 / Ctrl+Shift+Z 다시 실행 / Ctrl+S 저장 / Ctrl+K 검색

H 반전 / Shift+R 오른쪽 15° 회전 / Shift+E 왼쪽 15° 회전 / Shift+F 집중 모드 / Ctrl+0 보기 초기화

Space+드래그 이동 / Ctrl+휠 또는 Alt+휠 확대 / [ ] 브러시 굵기

## 앱 설치와 오프라인 실행

게시된 주소에서 상단의 **앱 설치** 버튼으로 설치하면 독립 창으로 열립니다. iPhone/iPad는 Safari의 공유 → 홈 화면에 추가를 사용합니다.
게시된 주소에 한 번 접속한 뒤에는 인터넷 없이도 열리고 그리기·저장이 됩니다. 새 버전은 알림으로 안내하며 저장된 원고는 지우지 않습니다.
편집기 미리보기와 `npm run dev`에서는 오프라인 실행을 켜지 않습니다. 주소 끝에 `?sw=off`를 붙이면 오프라인 실행을 끕니다.

## 로컬 보관 주의

원고는 **현재 브라우저·현재 주소의 저장 공간**에 저장됩니다. 시크릿 창 종료, 사이트 데이터 삭제, 다른 브라우저 사용, 주소 변경 시 기존 원고가 보이지 않을 수 있습니다. 중요한 원고는 PSD/PSB로 별도 저장하세요.
웹과 Electron의 저장 공간은 별도입니다. 기존 ZIP의 file:// 저장 공간은 새 localhost 주소와 같지 않아 작업 환경이 자동 이전되지 않습니다.
자동 저장은 변경 후 약 1.2초에 시작합니다. 저장 완료 표시 전에 종료하면 최신 변경은 복구되지 않을 수 있습니다.
원고를 외부 AI로 자동 전송하지 않습니다. AI 링크 버튼을 누를 때만 외부 사이트를 엽니다.

## 유지되지만 연결 검증이 필요한 부분

- Electron 실제 창 실행 및 사용자 PC의 Python 경로
- ComfyUI `127.0.0.1:8188`의 실제 워크플로우·모델: 기존 IPC 호출 함수를 보존했지만 이번에 AI 자동 생성을 연결하지 않았습니다.
- Electron AI 다운로드 가로채기는 브릿지 코드가 유지되어 있으나 실제 AI 사이트 계정으로 다운로드 검증하지 않았습니다.

## 이번 UI 통합 범위에 포함하지 않은 고급 기능

v4의 동작 녹화·일괄 재생, 포즈/효과 즐겨찾기, 내보내기 프리셋·긴 원고 자동 분할, 인쇄 점검, 캐릭터 설정 비교, 버전 겹침 비교와 맞춤법 검사는 구현하지 않았습니다.
v3의 AI 후보 A/B/C 생성, Inpaint, LoRA 학습, 실제 캐릭터 라이브러리, 작품 폴더 `_backup/` 10분 백업은 연결하지 않았습니다. 실행되지 않는 가짜 생성 버튼이나 가짜 후보를 표시하지 않습니다.
제작 단계 바는 UI 선택용이며 자동 직행 실행은 하지 않습니다. 휴대폰 미리보기는 세로 원고 폭을 좁힌 보기이지 특정 기기 시뮬레이션은 아닙니다.

## 검증

```sh
npm run test -- --maxWorkers=2
```

웹 화면에서 양면 보기, 편의 기능, 대사 배분, PNG/PSD 다운로드를 확인했습니다. Python ORA·TIFF 왕복과 일반 이미지 변환을 실행했습니다.
Electron 실제 창은 이 환경에서 실행 확인하지 않았습니다.

## 변경 파일 요약

| 파일 | 변경 |
|---|---|
| `src/routes/index.tsx` | 웹 진입점, 브라우저 전용 작업실 지연 로딩 |
| `src/webtoon/Workspace.tsx` | 양면 레이아웃, 도구·제작 단계·편의 기능 메뉴 |
| `src/webtoon/Canvas.tsx` | 기존 드로잉 로직의 트리 기반 이식, 회전/반전/우클릭/어니언 스킨 |
| `src/webtoon/Tree.tsx`, `types.ts` | 장면·컷·대상·부위·레이어 구성과 편집 |
| `src/webtoon/store.tsx`, `storage.ts` | 상태·기록·자동 저장·복구 |
| `src/webtoon/Panels.tsx`, `dialogue.ts`, `RadialMenu.tsx`, `Preview.tsx` | AI 도킹·참고·대사 배분·원형 메뉴·미리보기 |
| `src/webtoon/files.ts`, `render.ts`, `shortcuts.ts` | 포맷 입출력·합성·단축키 |
| `electron/main.cjs`, `preload.cjs`, `package.json` | 기존 IPC 보존, 웹 서버 연결·AI 전용 창 |
| `python/formats.py` | 원래 변환 엔진 보존, TIFF 한글 레이어명 보정 |
| `src/styles.css`, `src/routes/__root.tsx`, `public/favicon.svg` | 한국어 작업실 색상·상태 알림·아이콘 |
| `vite.config.ts`, 루트 `package.json` | 웹 의존성과 8080 로컬 실행 설정 |
| `src/test/webtoon*.test.ts` | 트리·배분·진행률·마감일·로컬 저장 테스트 |

변경된 파일의 전체 내용은 이 소스 ZIP에 포함됩니다. `docs/HANDOVER_v4.md`에 원문 명세도 보관했습니다.
