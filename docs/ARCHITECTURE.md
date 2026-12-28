# 프로젝트 웹툰 설계

## 1. 아키텍처와 데이터 흐름
```mermaid
flowchart LR
  UI[React UI<br/>작업실·캔버스] -->|IPC| M[Electron Main]
  UI --> R{AI 라우터}
  M --> FS[(로컬 작품 폴더)]
  M --> PY[Python 엔진<br/>FastAPI 127.0.0.1]
  R -->|offline| PY --> C[ComfyUI :8188<br/>ControlNet·LoRA·IP-Adapter]
  R -->|offline| L[로컬 LLM<br/>Ollama]
  R -->|online| G[클라우드 API 게이트웨이<br/>LLM·GPU]
  FS <-->|선택 동기화| S[(클라우드 저장소)]
  WEB[웹 버전] --> R
```
- 원본은 항상 로컬 프로젝트이고, 클라우드는 선택 동기화입니다.
- 웹 버전은 File System Access API 또는 업로드를 쓰며, 로컬 GPU는 별도 로컬 에이전트로 연결합니다.
- 오프라인 모드는 외부 요청을 차단합니다. 실패해도 자동으로 온라인 전환하지 않습니다(원고 유출 방지).
- API 키는 Main 프로세스의 safeStorage에 둡니다.

```ts
interface AIProvider {            // LocalProvider, CloudProvider가 구현
  story(req: StoryConfig): Promise<Scene[]>;
  render(job: { stage: Stage; input: string; styleId: string; characters: string[] }): Promise<string>;
}
```

### 파이프라인: 시작점과 도착점 선택
```mermaid
flowchart LR
  S1[1 스토리] --> S2[2 콘티] --> S3[3 데생] --> S4[4 펜터치] --> S5[5 채색] --> S6[6 대사·효과]
  S1 -.직행.-> S6
  S2 -.직행.-> S6
  IN[데생 파일] -.-> S3
```
직행은 중간 단계를 자동 실행하고 결과를 모두 저장합니다. 그래서 나중에 어느 단계든 수정할 수 있습니다.

### 핵심 처리
- **데생 → 원고**: 컷 검출(OpenCV) → 작가 확인 → ControlNet(lineart) + 작가 LoRA + IP-Adapter → 펜선·밑색·명암을 별도 레이어로 저장. 생성 AI는 화풍 100% 일치를 보장할 수 없어 후보 비교와 수동 보정을 둡니다.
- **배경 일괄**: Scene이 컷 범위를 갖고, 컷의 `bgOverride`(undefined=상속, null=삭제)가 우선합니다.
- **효과 일괄**: 조감도에서 `Set<cutId>`로 다중 선택 → 한 번의 명령(실행취소 1회)으로 적용.

## 2. 폴더 구조 (★ 이번 MVP에 구현)
```
project-webtoon/
├ electron/      main.cjs★  preload.cjs  ipc/{fs,library,secrets}.ts
├ src/           App.jsx★  Canvas.jsx★  shortcuts.js★  styles.css★
│  ├ workspace/  도킹·플로팅·프리셋
│  ├ engine/     브러시(WebGL)·레이어·히스토리
│  ├ pipeline/   단계 실행기
│  ├ ai/         router, local, cloud
│  └ overview/   컷 조감도·일괄 적용
├ python/        server.py  comfy_client.py  workflows/  panels.py  psd.py
└ schemas/       *.schema.json
작품폴더/  project.json  episodes/  library/{characters,outfits,items}  styles/  effects/
```

## 3. 데이터 스키마
```ts
type Stage = 'story'|'storyboard'|'sketch'|'ink'|'color'|'lettering';
interface Project { version:1; id:string; title:string; mode:'offline'|'online';
  story:StoryConfig; format:PageFormat; storyboardStyle:string;
  pipeline:{from:Stage; to:Stage; manualStops:Stage[]}; panelBorder:{width:number; color:string; line:'solid'|'rough'|'double'};
  styleRefs:{lora?:string; ink:string[]; color:string[]}; }
interface StoryConfig { length:'short'|'medium'|'long'; genres:string[]; type:string;
  twists:{position:number /*0~1*/; note?:string}[]; /* 반전 횟수=length */ cutCount:number; }
interface PageFormat { id:string; name:string; kind:'scroll'|'page'|'slide'; width:number; height:number;
  unit:'px'|'mm'; dpi:number; margin:{top:number;right:number;bottom:number;left:number};
  bleed:number; binding?:'left'|'right'; }
interface Character { id:string; name:string; traits:string[]; fullBody:string[];
  views:Record<string,string>; expressions:Record<string,string>; lora?:string;
  outfits:{id:string; name:string; images:string[]}[]; items:{id:string; name:string; images:string[]}[]; }
// 경로는 작품폴더 기준 상대경로. library/characters/<id>/character.json 을 스캔해 색인
interface Cast { slot:'캐릭터1'|'캐릭터2'|'캐릭터3'; characterId:string; outfitId?:string; itemIds:string[]; }
interface Scene { id:string; cutIds:string[]; backgroundId?:string; }
interface Cut { id:string; rect:[number,number,number,number]; cast:Cast[]; bgOverride?:string|null;
  effectIds:string[]; dialogue:{who:string; text:string}[]; }
interface Effect { id:string; name:string; image:string; blend:GlobalCompositeOperation; opacity:number; }
type ShortcutMap = Record<string /* "Ctrl+KeyZ" */, string /* "undo" */>;
```
