# 프로젝트 웹툰 이어받기 v4 (통합본: 스마트 기능 반영)

AI에게: 아래 요약과 코드를 읽고 현재 상태를 3줄로 확인한 뒤, 내가 말하는 작업부터 이어서 해줘. 기존 구조는 유지하고, 바꾼 파일은 전체 내용을 주고, 실행해 보지 않은 것은 그렇다고 말해줘. ARCHITECTURE와 v2가 다르면 v2(및 v3 보완 사항)를 따라줘. 끝의 v4 작가 편의 명세가 가장 최신이다.

---
## 파일: HANDOVER.md
# 프로젝트 웹툰: 인수인계 요약 (v3 갱신)
(2026-12-28 기준. 새 대화에서는 이 파일과 project-webtoon.zip을 첨부하고 "이어서 해줘"라고 하세요.)

## 의도
웹툰·만화 작가가 자기 의도대로 기획부터 완성 원고까지 한 프로그램에서 만든다.
오프라인(로컬 GPU)과 온라인(클라우드 AI)을 함께 쓰고, 원고와 캐릭터 자료는 기본적으로 내 PC에 둔다.

## 10대 핵심 요구사항 + v3 스마트 생산성 보완
1. Electron + 웹, 로컬/온라인 AI 라우터 (ComfyUI, ControlNet, LoRA, IP-Adapter) 및 오프라인 잠금 배지
2. 좌 미리보기 / 우 편집, 모듈형 패널, 작업 환경 저장, 외부 AI 도킹(AiDock)
3. CSP·PS급 드로잉·채색, 표준·커스텀 단축키, PSD·PSB·ORA·TIFF 입출력
4. 스토리·콘티 옵션(분량, 복합 장르, 유형, 반전 횟수·위치, 컷 수), 사용자 원고 규격
5. 6단계 파이프라인(스토리→콘티→데생→펜터치→채색→대사·효과), 원하는 시작점과 직행(중간 결과 저장)
6. 데생 인식, 코페인터식 원클릭 선화·밑색·명암 레이어 자동 분리, 후보 3안(A/B/C) 스와이프 선택, 부분 재연산(Inpaint)
7. 로컬 캐릭터·복장·아이템 라이브러리, 슬롯 연동, 감정×각도 빠른 전환 매트릭스
8. 장면별 배경 일괄 지정(컷별 오버라이드), 조감도 다중 선택 효과 일괄 적용, 직전 컷 어니언 스킨(시선·동선 연결)
9. 감정 기반 자동 말풍선 모양 및 효과음 추천
10. 로컬 작품 폴더 10분 단위 자동 스냅샷 백업(`_backup/`) 및 작가 화풍 LoRA 원클릭 학습·가중치 슬라이더

## 추가 요청
- 선택한 장면만 편집. 트리: 장면 > 컷 > 대상(캐릭터별·배경·대사·효과) > 부위(머리·얼굴·몸·복장·아이템) > 선화·밑색·명암. 옵션은 작가가 자유롭게 구성.
- 무료 사용이 끝나기 전에 요약과 파일 다운로드를 챙겨 주기.

## 현재 상태
- 완료: ARCHITECTURE_v2.md(v3 보완), LOVABLE_PROMPTS.md(v3 보완), MVP 코드(양면 화면, 드로잉 캔버스, 단축키, 6개 레이어, PSD·PSB·ORA·TIFF 입출력, AI 도킹, ComfyUI 호출 함수). 코드는 실행 검증 전.
- 프롬프트 작성 완료: 러버블 3단계 + 장면·부위별 레이어 + 스마트 생산성 기능 (아직 러버블 코드 미생성)
- 다음 추천: 러버블에서 `LOVABLE_PROMPTS.md`의 1단계 프롬프트부터 실행해 UI 확정 후, 로컬 작품 폴더 및 ComfyUI 워크플로우 연동

## 실행
포맷 기능: `pip install pillow psd-tools`
앱 실행: `npm install` 후 `npm run dev`

---
## 파일: ARCHITECTURE_v2.md (v3 스마트 기능 통합)
# 통합 아키텍처 v2.3
```mermaid
flowchart TB
  subgraph UI[React 화면 - 오프라인/온라인 상태 배지]
    P[완성 미리보기]; E[장면·레이어 편집<br/>어니언스킨·부분재연산]; D[AI 도킹]; O[컷 조감도]
  end
  D -->|다운로드 가로채기·붙여넣기·끌어놓기| E
  E <--> P
  O -->|배경·효과 일괄 명령| E
  UI -->|preload IPC| M[Electron Main]
  M --> F[(작품 폴더<br/>캐릭터·복장·아이템·원고·_backup)]
  M --> Y[Python 포맷 엔진<br/>PSD·PSB·TIFF·ORA]
  M --> C[ComfyUI 127.0.0.1:8188<br/>ControlNet·LoRA·IP-Adapter<br/>선화/밑색/명암 3레이어 분리 & 3안 생성]
  D --> W[외부 AI 웹사이트<br/>작가 본인 계정]
  F <-->|선택 동기화| S[(Lovable Cloud)]
```
파이프라인: 스토리 → 콘티 → 데생 → 펜터치 → 채색 → 대사·효과. 시작·도착 단계를 고르며, 직행해도 중간 결과를 저장합니다.
자동 직행은 로컬 ComfyUI·로컬 LLM에서만 합니다. 외부 AI 웹사이트는 작가가 직접 조작합니다(자동 조작은 약관 위반이 될 수 있음).

| 요구 | 담당 | 코드 상태 |
|---|---|---|
| 1 하이브리드 & 보안 배지 | Electron + AI 라우터 | Electron, ComfyUI 호출 함수 |
| 2 AI 도킹 | AiDock | 뼈대 구현 |
| 3 모듈형 UI | workspace | 양면·전환·저장 |
| 4 편집기·단축키 | Canvas | 기본 도구 |
| 5 포맷 & 자동 백업 | formats.py, ag-psd, snapshot | 뼈대 구현 |
| 6 스토리·규격 | project.json, PageFormat | 설계 |
| 7 직행 & 3안 비교 | pipeline, CandidatePicker | 설계 |
| 8 자동 컷·레이어 분리·부분재연산 | OpenCV + ComfyUI (3-Pass) | 설계 |
| 9 라이브러리 & 표정 매트릭스 | library 색인, ExpressionGrid | 설계 |
| 10 일괄 적용 & 어니언 스킨 | overview, OnionSkin | 설계 |

## 코페인터식 로컬 ComfyUI 3-Pass 파이프라인
1. **전처리**: 러프 스케치(또는 데생)에서 Lineart/Canny 뼈대 추출 + 캐릭터 슬롯(IP-Adapter) 및 작가 LoRA(가중치 0~100%) 결합.
2. **단계별 분리 생성**: 한 번에 합치지 않고 `[1차: 투명 배경 선화] → [2차: 밑색] → [3차: 명암]` 순으로 별도 출력하여 `LayerNode` 트리에 자동 배치.
3. **후보 3안 및 부분 재연산**: 컷당 시드를 달리한 3개 후보(A/B/C)를 생성해 선택하며, 수정할 부위만 마스크로 칠해 부분 재연산(Inpaint) 실행.

## 통합 폴더 (★ 코드 있음)
```
electron/ main.cjs★ preload.cjs★
src/ App★ Canvas★ AiDock★ shortcuts★ | pipeline/ overview/ library/ ai/
python/ formats.py★ | panels.py workflows/
작품폴더/ project.json episodes/ library/{characters,outfits,items,backgrounds} styles/ effects/ _backup/
```
데이터 스키마는 ARCHITECTURE.md를 따르며, 장면 레이어는 `LayerNode(parentId, kind, characterId, blend, opacity)` 트리로 확장합니다.

---
## 파일: LOVABLE_PROMPTS.md (v3 스마트 기능 통합)
# 러버블 3단계 프롬프트 (v3, 순서대로 복사해 사용)

## 1. 화면
웹툰·만화 제작 도구 "프로젝트 웹툰"의 UI를 만들어줘. 샘플 데이터만 쓰고 DB·로그인은 제외. 한국어, 데스크톱 우선, 회색 작업대(#c9ced3) + 파란 포인트(#2f7fc1).
- 상단 헤더: 작품명, [양면 보기 / 작업창만 / 미리보기만], 좌우 바꾸기, 분할선 비율 조절, 콘티 플로팅 버튼, 작업 환경 저장, AI 도킹 토글, 현재 모드 표시 배지([오프라인 안전 모드] / [온라인 연결])
- 6단계 바(스토리, 콘티, 데생, 펜터치, 채색, 대사·효과): 시작·도착 단계 선택, [바로 직행] 버튼
- 좌 완성 미리보기 / 우 편집 창 (직전 컷 반투명 어니언 스킨 겹쳐보기 토글 포함)
- 편집 창 우측 레이어 트리 패널: 선택한 장면만 표시하며 `컷 > 대상(캐릭터별·배경·대사·효과) > 부위(머리·얼굴·몸·복장·아이템) > 선화·밑색·명암` 구조와 AI 생성 후보 3안(A/B/C) 비교 선택 탭
- 스토리(단편·중편·장편, 복합 장르, 유형, 반전 횟수·위치, 컷 수), 콘티(연출 스타일, 직접 수정), 원고 규격(페이지 좌철·우철·재단선, 세로 스크롤, 가로 슬라이드, 직접 입력: 크기·DPI·여백)
- 라이브러리(캐릭터, 복장, 아이템, 배경, 효과) 및 컷 조감도(다중 선택 일괄 적용)
- AI 도킹 패널: ChatGPT, Claude, Midjourney를 새 창으로 여는 버튼과 결과 붙여넣기 영역. iframe과 API 키는 쓰지 마.

## 2. DB
디자인은 유지하고 Lovable Cloud로 이메일 로그인, DB, 비공개 저장소를 연결해줘.
테이블: projects, page_formats, episodes, scenes, cuts, layer_nodes(cut_id, parent_id, kind, name, character_id, order_index, visible, locked, opacity, blend_mode, color_label, image_path), characters, outfits, items, cut_cast, backgrounds, effects, cut_effects, workspace_presets, shortcut_maps.
모든 테이블에 소유자 기준 RLS. 이미지는 기본적으로 IndexedDB에 두고 동기화를 켠 경우만 업로드. 샘플 데이터를 실제 저장·조회로 바꿔줘.

## 3. 편집 기능
화면과 DB는 유지하고 추가해줘.
- 선택한 장면만 편집. `컷 > 대상(캐릭터별, 배경, 대사, 효과) > 부위 > 선화·밑색·명암`. 부위는 추가·삭제·이름·순서·그룹·복제·병합 자유, 캐릭터별 부위 템플릿 제공
- 필압, 손떨림 보정, 브러시, 지우개, 올가미(선택 영역을 부위 레이어로 이동 및 AI 부분 재연산 마스크 지정), 채우기, 블렌딩 모드, 색조·변형(이동·크기·회전), 실행취소
- 감정 기반 말풍선·대사 입력(느낌표/물음표 인식 자동 말풍선 모양 및 효과음 추천)
- 포토샵/클립스튜디오 단축키 프리셋 선택과 직접 변경(event.code 사용)
- 선으로 컷 분할, 저장된 테두리 굵기·모양·색 적용
- 캐릭터1~3 슬롯 연결, 감정(기쁨·분노·슬픔·놀람)×각도(정면·반측면·측면) 빠른 전환 매트릭스, 복장·아이템 교체
- 장면 배경 일괄 지정과 컷별 수정(상속/변경/삭제), 조감도 다중 선택 효과 일괄 적용
- PNG·JPG·WebP 입출력, ag-psd로 PSD·PSB 레이어 유지, 10분 단위 자동 스냅샷 백업 복원 UI
- 직행 자동화 및 코페인터식 선화·밑색·명암 3레이어 분리 생성(후보 3안)은 AIProvider 인터페이스와 가짜 응답으로 구현

---
## 파일: ARCHITECTURE.md (원본 기준 스키마 유지)
# 프로젝트 웹툰 설계

## 1. 아키텍처와 데이터 흐름
- 원본은 항상 로컬 프로젝트이고, 클라우드는 선택 동기화입니다.
- 웹 버전은 File System Access API 또는 업로드를 쓰며, 로컬 GPU는 별도 로컬 에이전트로 연결합니다.
- 오프라인 모드는 외부 요청을 차단합니다. 실패해도 자동으로 온라인 전환하지 않습니다(원고 유출 방지).
- API 키는 Main 프로세스의 safeStorage에 둡니다.

```ts
interface AIProvider {            // LocalProvider, CloudProvider가 구현
  story(req: StoryConfig): Promise<Scene[]>;
  render(job: { stage: Stage; input: string; styleId: string; characters: string[]; loraWeight?: number; candidates?: number }): Promise<{ layers: Record<string, string>[] }>;
  inpaint(job: { image: string; mask: string; prompt: string; styleId: string }): Promise<string[]>;
}
```

## 2. 데이터 스키마
```ts
type Stage = 'story'|'storyboard'|'sketch'|'ink'|'color'|'lettering';
interface Project { version:1; id:string; title:string; mode:'offline'|'online';
  story:StoryConfig; format:PageFormat; storyboardStyle:string;
  pipeline:{from:Stage; to:Stage; manualStops:Stage[]}; panelBorder:{width:number; color:string; line:'solid'|'rough'|'double'};
  styleRefs:{lora?:string; loraWeight?:number; ink:string[]; color:string[]}; }
interface StoryConfig { length:'short'|'medium'|'long'; genres:string[]; type:string;
  twists:{position:number /*0~1*/; note?:string}[]; /* 반전 횟수=length */ cutCount:number; }
interface PageFormat { id:string; name:string; kind:'scroll'|'page'|'slide'; width:number; height:number;
  unit:'px'|'mm'; dpi:number; margin:{top:number;right:number;bottom:number;left:number};
  bleed:number; binding?:'left'|'right'; }
interface Character { id:string; name:string; traits:string[]; fullBody:string[];
  views:Record<string,string>; expressions:Record<string,string>; lora?:string;
  outfits:{id:string; name:string; images:string[]}[]; items:{id:string; name:string; images:string[]}[]; }
interface Cast { slot:'캐릭터1'|'캐릭터2'|'캐릭터3'; characterId:string; outfitId?:string; itemIds:string[]; expression?:string; view?:string; }
interface Scene { id:string; cutIds:string[]; backgroundId?:string; }
interface Cut { id:string; rect:[number,number,number,number]; cast:Cast[]; bgOverride?:string|null;
  effectIds:string[]; dialogue:{who:string; text:string; bubbleType?:string}[]; }
interface Effect { id:string; name:string; image:string; blend:GlobalCompositeOperation; opacity:number; }
type ShortcutMap = Record<string /* "Ctrl+KeyZ" */, string /* "undo" */>;
```

---
## 기존 MVP 코드 파일 목록 (project-webtoon.zip 내 유지)
- `electron/main.cjs` (Electron 창, AI 도킹 다운로드 가로채기, Python 포맷 호출, ComfyUI API 호출)
- `electron/preload.cjs` (IPC 브릿지)
- `python/formats.py` (PSD, PSB, ORA, TIFF, PNG, JPG, WebP, BMP 레이어 변환)
- `src/App.jsx`, `src/Canvas.jsx`, `src/AiDock.jsx`, `src/shortcuts.js`, `src/styles.css`, `index.html`, `package.json`, `vite.config.js`

---
## v4 작가 편의 명세 (설계만, 코드 없음)
원칙: 기본 화면은 단순하게, 고급 옵션은 접어 둔다. 모든 자동 기능은 끌 수 있고, 되돌릴 수 있고, 원본을 덮어쓰지 않는다.

### 1순위: 매일 쓰는 기능
- 자동 저장, 실행취소 기록, 비정상 종료 후 복구
- 캔버스 좌우 반전·회전, 집중 모드(패널 숨김)
- 펜 버튼·우클릭 원형 메뉴, 명령 검색(Ctrl+K), 왼손잡이 배치
- 참고 이미지 고정 창
- 대사 원고를 붙여넣으면 컷별 말풍선으로 배분(위치는 작가가 조정)
- 세로 스크롤 컷 간격 조절과 휴대폰 화면 미리보기

### 2순위: 반복 작업 줄이기
- 컷 템플릿, 자주 쓰는 포즈·효과 즐겨찾기
- 작업 동작 녹화 후 여러 컷에 적용
- 내보내기 프리셋(연재처 규격은 작가가 직접 입력), 긴 원고 자동 분할
- 인쇄 점검(해상도, 재단선, 안전 여백)
- 회차 진행률과 마감일 표시

### 3순위: 품질 점검
- 캐릭터 설정표와 컷을 나란히 비교(복장·아이템 누락 확인)
- 버전 비교(전/후 겹쳐 보기), 맞춤법 확인

## 러버블 4단계 프롬프트 (1~3단계 확인 후)
기존 화면·DB·기능은 유지하고 작가 편의 기능을 추가해줘. 초보 모드(핵심 도구만)와 전문가 모드 전환, 자동 저장 상태 표시, 캔버스 반전·회전, 집중 모드, 우클릭 원형 메뉴, Ctrl+K 명령 검색, 왼손잡이 배치, 참고 이미지 창, 대사 붙여넣기 후 컷별 말풍선 배분, 세로 스크롤 간격 조절과 휴대폰 미리보기, 회차 진행률·마감일.
