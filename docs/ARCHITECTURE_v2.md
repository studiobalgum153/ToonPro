# 통합 아키텍처 v2
```mermaid
flowchart TB
  subgraph UI[React 화면]
    P[완성 미리보기]; E[장면·레이어 편집]; D[AI 도킹]; O[컷 조감도]
  end
  D -->|다운로드 가로채기·붙여넣기·끌어놓기| E
  E <--> P
  O -->|배경·효과 일괄 명령| E
  UI -->|preload IPC| M[Electron Main]
  M --> F[(작품 폴더<br/>캐릭터·복장·아이템·원고)]
  M --> Y[Python 포맷 엔진<br/>PSD·PSB·TIFF·ORA]
  M --> C[ComfyUI 127.0.0.1:8188<br/>ControlNet·LoRA·IP-Adapter]
  D --> W[외부 AI 웹사이트<br/>작가 본인 계정]
  F <-->|선택 동기화| S[(Lovable Cloud)]
```
파이프라인: 스토리 → 콘티 → 데생 → 펜터치 → 채색 → 대사·효과. 시작·도착 단계를 고르며, 직행해도 중간 결과를 저장합니다.
자동 직행은 로컬 ComfyUI·로컬 LLM에서만 합니다. 외부 AI 웹사이트는 작가가 직접 조작합니다(자동 조작은 약관 위반이 될 수 있음).

| 요구 | 담당 | 코드 상태 |
|---|---|---|
|1 하이브리드|Electron + AI 라우터|Electron, ComfyUI 호출 함수|
|2 AI 도킹|AiDock|뼈대 구현|
|3 모듈형 UI|workspace|양면·전환·저장|
|4 편집기·단축키|Canvas|기본 도구|
|5 포맷|formats.py, ag-psd|뼈대 구현|
|6 스토리·규격|project.json, PageFormat|설계|
|7 직행|pipeline|설계|
|8 자동 컷·화풍|OpenCV + ComfyUI|설계|
|9 라이브러리|library 색인|설계|
|10 일괄 적용|overview|설계|

## 통합 폴더 (★ 코드 있음)
```
electron/ main.cjs★ preload.cjs★
src/ App★ Canvas★ AiDock★ shortcuts★ | pipeline/ overview/ library/ ai/
python/ formats.py★ | panels.py workflows/
작품폴더/ project.json episodes/ library/{characters,outfits,items,backgrounds} styles/ effects/
```
데이터 스키마는 ARCHITECTURE.md를 따르며, 장면 레이어는 LayerNode(parentId, kind, characterId, blend, opacity) 트리로 확장합니다.
