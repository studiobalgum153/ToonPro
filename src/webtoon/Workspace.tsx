import { SpecPanel } from './SpecPanel';
import { DockGrip, StudioHub } from './StudioHub';
import { setTargetCuts } from './workSpec';
import { HelpMenu } from './HelpMenu';
import { FLOW } from './studio';
import { ModeCapsule, modeStore } from './contentModes';
import { Gated } from './engineGate';
import { usePrefs } from './prefs';
import { ProjectMenu, codes, stepName } from './studio';
import { ScriptEditor, ExtraTool, isTrack } from './centerWork';
import { AiHub } from './aiSystems';
import { TaskBar } from './TaskBar';
import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeftRight, Brush, Check, ChevronDown, Download, Eraser, Focus, FlipHorizontal2, Hand, Pencil, ImagePlus, Lasso, MessageSquareText, MousePointer2, PaintBucket, PenLine, Pipette, Redo2, RotateCcw, RotateCw, Save, Search, Settings2, ShieldCheck, Smartphone, Sparkles, Undo2, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { CommandDialog, CommandInput, CommandList, CommandEmpty, CommandItem, CommandGroup } from '@/components/ui/command';
import { DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Canvas } from './Canvas';
import { InstallButton } from './InstallButton';
import { StoryStudio } from './StoryStudio';
import { ContiBoard } from './ContiBoard';
import { StageSide } from './StageInspector';
import { PanelButton } from './PanelTool';
import { ImportSheet } from './ImportSheet';
import { ImageFx, Timeline, VoiceBar, KeyPreset } from './ProTools';
import { AdvanceBar, LineWidth, HomeMenu, TextStage, ArtStage } from './Pipeline';
import { AuthorRuleBuilderModal } from './AuthorRuleBuilderModal';
import { Clock, EngineLed, StageBar, Splitter, HeadSplit, useSaved } from './Shell';
import { OllamaLight } from './ollama';
import { TabBar } from './TabBar';
import { ThemeButton } from './ThemeButton';
import './startMenu.css';
import { BatchModal } from './BatchModal';
import { Settings } from './Settings';
import { SelectButtons } from './SelectTool';
import { Splash } from './Splash';
import { EngineBar } from './Engine';
import { FolderSave } from './FolderSave';
import { StoryPanel, CutSummary } from './StoryPanel';
import { Tree } from './Tree';
import { Preview } from './Preview';
import { FloatWindow } from './FloatWindow';
import { setPrefs } from './prefs';
import { AiDock, Reference, ScriptDialog, BubbleInspector } from './Panels';
import { StudioProvider, useStudio, TOOLS, PENS, BEGINNER_TOOLS, type Tool } from './store';
import { AdminGate } from './AdminGate';
import { MotionTransfer } from './MotionTransfer';
import { StageChat } from './StageChat';
import { combo, loadHidden, loadMap, SHORTCUT_LABEL } from './shortcuts';
import { progress, daysLeft, ddayLabel } from './types';
import { dataUrlToCanvas, exportPng, exportPsd, exportScenePng, importedToNodes, layersForExport, readPsdFile, flatten, download } from './files';

function IconButton({label,onClick,active,disabled,children}:{label:string;onClick:()=>void;active?:boolean;disabled?:boolean;children:ReactNode}){return <button className={'icon-button '+(active?'active':'')} aria-label={label} title={label} onClick={onClick} disabled={disabled}>{children}</button>}
const toolIcons={brush:Brush,eraser:Eraser,lasso:Lasso,fill:PaintBucket,text:MessageSquareText,picker:Pipette,cut:PenLine,bubble:MousePointer2};
const stages=['스토리','콘티','데생','펜선','채색','대사·효과'];

function Workbench(){const s=useStudio();const [stage,setStage]=useState(0);const [ltab,setLtab]=useState(0);const fresh=useRef(false);
  // 새 작품은 [작품 규격]부터, 기존 작품은 [레이어 트리]부터. 적용하면 레이어 트리로.
  useEffect(()=>{const add=()=>{fresh.current=true;setLtab(1);},done=()=>setLtab(0);addEventListener('tp-new-work',add);addEventListener('tp-spec-applied',done);return()=>{removeEventListener('tp-new-work',add);removeEventListener('tp-spec-applied',done);};},[]);
  useEffect(()=>{setLtab(fresh.current?1:0);fresh.current=false;},[s.doc.scenes[0]?.id]);
  // 레이어 트리를 숨겨도 콘티 목표 컷 수는 현재 작품을 따른다
  const spec=(s.doc as {spec?:{kind:string;count:number;per:number}}).spec;
  useEffect(()=>{setTargetCuts(spec?.kind==='webtoon'?spec.count:spec?.kind==='sns'?spec.count*spec.per:0);},[spec]);
 const pro=true; // 모드 구분 없이 모든 도구를 보여줍니다.
 const [hand,setHand]=useState(false);const [hidden,setHidden]=useState(loadHidden);
 useEffect(()=>{const on=()=>setHidden(loadHidden());addEventListener('tools-changed',on);return()=>removeEventListener('tools-changed',on)},[]);
 useEffect(()=>{dispatchEvent(new CustomEvent('tp-hand',{detail:hand}))},[hand,stage]);
 const pick=(t:Tool)=>{setHand(false);s.setTool(t)};const pencil=()=>{pick('brush');s.setPen('연필')};
 const [tabId,setTabId]=useState('');const [empty,setEmpty]=useState(false);const onTabs=useCallback((id:string,none:boolean)=>{setTabId(id);setEmpty(none)},[]);
 const goStage=(i:number)=>{setStage(i);setRtab(0);dispatchEvent(new CustomEvent('story-panel',{detail:false}));if(i<2)return;if(s.ws.view==='preview')s.patchWs({view:'both'});
  const layer=(name:string)=>{const n=s.cut?.nodes.find(x=>x.kind==='layer'&&x.name===name&&s.cut?.nodes.some(p=>p.id===x.parentId&&p.name!=='배경'));if(n)s.setSel({nodeId:n.id})};
  if(i===2){s.setTool('brush');s.setPen('연필');s.setColor('#3a6ea5');s.setSize(5);layer(s.cut?.nodes.some(n=>n.kind==='layer'&&n.name==='데생')?'데생':'선화')}
  else if(i===3){s.setTool('brush');s.setPen('G펜');s.setColor('#1b1b1f');s.setSize(8);layer('선화')}
  else if(i===4){s.setTool('fill');s.setColor('#f2c6a0');layer('밑색')}
  else if(i===5){s.setTool('text');s.setColor('#1b1b1f')}
 };const [overview,setOverview]=useState(false);const [busy,setBusy]=useState(false);const file=useRef<HTMLInputElement>(null);const p=progress(s.doc);const actions=[
 {name:'작업 저장',run:()=>dispatchEvent(new Event('tp-tab-save'))}, {name:'실행취소',run:()=>void s.undo()}, {name:'다시 실행',run:()=>void s.redo()}, {name:'집중 모드',run:()=>s.setFocus(v=>!v)}, {name:'좌우 반전',run:()=>s.setFlip(v=>!v)}, {name:'오른쪽 회전',run:()=>s.setRotation(v=>(v+15)%360)}, {name:'참고 이미지',run:()=>s.setRefOpen(v=>!v)}, {name:'대사 원고 배분',run:()=>s.setScriptOpen(true)}, {name:'AI 도킹',run:()=>s.setDock(v=>!v)}, {name:'왼손잡이 배치',run:()=>s.patchWs({leftHanded:!s.ws.leftHanded})}, {name:'휴대폰 미리보기',run:()=>s.patchWs({phone:!s.ws.phone})},
];
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.target as HTMLElement)?.closest('input,textarea,[contenteditable=true],[role=dialog]'))return;const a=loadMap()[combo(e)];if(!a)return;e.preventDefault();if(empty&&a!=='settings')return;if(a==='settings')dispatchEvent(new Event('open-settings'));else if(a in TOOLS)pick(a as Tool);else if(a==='pencil')pencil();else if(a==='hand')setHand(v=>!v);else if(a==='palette')s.setPaletteOpen(v=>!v);else if(a==='undo')s.undo();else if(a==='redo')s.redo();else if(a==='save')dispatchEvent(new Event('tp-tab-save'));else if(a==='flip')s.setFlip(v=>!v);else if(a==='focus')s.setFocus(v=>!v);else if(a==='rotateRight')s.setRotation(v=>v+15);else if(a==='rotateLeft')s.setRotation(v=>v-15);else if(a==='resetView'){s.setZoom(.55);s.setFlip(false);s.setRotation(0)}else if(a==='zoomIn')s.setZoom(v=>Math.min(4,v*1.15));else if(a==='zoomOut')s.setZoom(v=>Math.max(.15,v/1.15));else if(a==='smaller')s.setSize(v=>Math.max(1,v-1));else if(a==='bigger')s.setSize(v=>Math.min(100,v+1));};addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[s,empty]);
 const exportFile=async(kind:string)=>{if(!s.cut)return;setBusy(true);try{if(kind==='png')exportPng(s.cut,s.layers);else if(kind==='scene'&&s.scene)exportScenePng(s.scene,s.layers,s.ws.gap);else if(kind==='engine')await window.webtoon?.exportLayers(layersForExport(s.cut,s.layers));else await exportPsd(s.cut,s.layers,kind==='psb')}catch(e){toast.error(e instanceof Error?e.message:'내보내기에 실패했습니다.')}finally{setBusy(false)}};
 const importFile=async(f:File)=>{if(!s.cut)return;if(/\.(png|jpe?g|webp)$/i.test(f.name)){const r=new FileReader();r.onload=()=>dispatchEvent(new CustomEvent('insert-image',{detail:r.result}));r.readAsDataURL(f);return}setBusy(true);try{const items=await readPsdFile(f);const added=importedToNodes(f.name,items);for(const [id,c] of added.canvases){s.layers.set(id,c);s.touch(s.cut.id,id)}s.updateCut('PSD 가져오기',s.cut.id,c=>({...c,nodes:[...c.nodes,...added.nodes]}));toast.success('새 대상에 레이어를 가져왔습니다.')}catch(e){toast.error(e instanceof Error?e.message:'가져오기에 실패했습니다.')}finally{setBusy(false)}};
 
 const [mode,setMode]=useSaved('tp.mode','웹툰');modeStore().use();const [picking,setPicking]=useState(false);const [editing,setEditing]=useState(false);const clickT=useRef(0);
 const [w,setW]=useSaved<{p:number;t:number;r:number;j?:number;s?:number;m?:number}>('tp.widths',{p:200,t:220,r:270});
 const closePick=useCallback(()=>setPicking(false),[]);const [swapped,setSwapped]=useSaved('tp.swap',false);const [rtab,setRtab]=useState(0);const L=usePrefs();const [pvOut,setPvOut]=useState(false);
 useEffect(()=>{const swap=()=>setSwapped(v=>!v),reset=()=>{setSwapped(false);setW({p:200,t:220,r:270})};addEventListener('tp-swap',swap);addEventListener('tp-layout-reset',reset);return()=>{removeEventListener('tp-swap',swap);removeEventListener('tp-layout-reset',reset)}},[]);const [menu,setMenu]=useState(false);
 useEffect(()=>{const k=(e:KeyboardEvent)=>{if(e.key!=='Tab'||e.shiftKey||(e.target as HTMLElement).closest('input,select,textarea,button,[role=dialog]'))return;e.preventDefault();s.setFocus(v=>!v)};addEventListener('keydown',k);return()=>removeEventListener('keydown',k)},[s.setFocus]);
 useEffect(()=>{const c=codes(mode);if(!c.includes(stage))goStage(c[0]!)},[mode]);
 // 첫 실행·새 작업·콘텐츠 변경 시 첫 단계에서 시작
  useEffect(()=>{setStage(FLOW[mode]![0]!.code);setRtab(0);},[mode,s.doc.scenes[0]?.id]);
  useEffect(()=>{const on=(e:Event)=>setMode((e as CustomEvent<string>).detail);addEventListener('tp-mode',on);return()=>removeEventListener('tp-mode',on)},[setMode]);
 const track=!empty&&isTrack(mode,stage);
 const [console_,setConsole]=useState(true);
 useEffect(()=>{setConsole(true)},[mode]);
 useEffect(()=>{if(stage!==codes(mode)[0])setConsole(false)},[stage]);
 const draw=!empty&&stage>=2&&!track;
 const toolBtn=(k:Tool)=>{const Icon=toolIcons[k];return <button key={k} className={'tp-chip '+(!hand&&s.tool===k&&s.pen!=='연필'?'on':'')} onClick={()=>{pick(k);if(k==='brush'&&s.pen==='연필')s.setPen('G펜')}}><Icon size={14} className="inline"/> {TOOLS[k]}</button>};
 const main:Tool[]=stage===2?['eraser','lasso']:stage===3?['brush','eraser','lasso']:stage===4?['fill','brush','picker','eraser']:['text','bubble','brush','eraser'];const rest=(Object.keys(TOOLS) as Tool[]).filter(k=>!main.includes(k));
 const pencilBtn=<button key="pencil" className={'tp-chip '+(!hand&&s.tool==='brush'&&s.pen==='연필'?'on':'')} onClick={pencil}><Pencil size={14} className="inline"/> 연필</button>;
 const preview=<section key="p" className="tp-panel side" style={{width:w.p}}><header>미리보기<button onClick={()=>setPvOut(true)} title="새 창으로 꺼내기" aria-label="미리보기 새 창으로 꺼내기">↗</button><button onClick={()=>setSwapped(v=>!v)} aria-label="미리보기와 레이어 트리 자리 바꾸기"><ArrowLeftRight size={14}/></button></header><div className="scroll">{pvOut?<p className="p-3">새 창에서 보는 중입니다.</p>:<Preview mode={mode}/>}</div><FloatWindow open={pvOut} title="미리보기" onClose={()=>setPvOut(false)} width={420} height={800}>{pvOut&&<Preview mode={mode}/>}</FloatWindow></section>;
 const tree=<section key="t" className="tp-panel side" style={{width:w.t}}><header><span className="tp-tabs">{['레이어 트리','작품 규격'].map((t,i)=><button key={t} className={ltab===i?'on':''} aria-pressed={ltab===i} onClick={()=>setLtab(i)}>{t}</button>)}</span><button onClick={()=>setSwapped(v=>!v)} aria-label="자리 바꾸기"><ArrowLeftRight size={14}/></button></header><div className="scroll"><div hidden={ltab!==0}><Tree/></div><div hidden={ltab!==1}><SpecPanel mode={mode}/></div></div></section>;
 const left=swapped?[['t',tree],['p',preview]] as const:[['p',preview],['t',tree]] as const;
 return <div className={'tp-shell '+(s.focus?'focus':'')}>
 <TaskBar/>
 <AuthorRuleBuilderModal/>
  <StageChat stage={stage} stageName={empty?'첫 화면':stepName(mode,stage)} home={empty}/>
 <header className="tp-top"><AdminGate><h1>Toon<em>Pro</em> <small>v3.2</small></h1></AdminGate><Clock/><div className="tp-top-tools"><ThemeButton/><EngineLed/></div></header>
 <div className="tp-head" style={{'--right':w.r+'px','--proj':(w.j??200)+'px',...(w.s?{'--stages':w.s+'px'}:{}),...(w.m?{'--modew':w.m+'px'}:{})} as CSSProperties}>
  <ProjectMenu mode={mode}/>
  <HeadSplit label="프로젝트 버튼 폭 조절" set={n=>setW(v=>({...v,j:n}))}/>
  <StageBar mode={mode} stage={stage} goStage={goStage} editing={editing} setStagesWidth={n=>setW(v=>({...v,s:n}))}/>
  <HeadSplit next label="프리셋 영역과 MODE 영역 폭 조절" set={n=>setW(v=>({...v,m:n}))}/>
  <ModeCapsule mode={mode} editing={editing} picking={picking} setMode={setMode} onClose={closePick} onPick={()=>setPicking(v=>!v)} onEdit={()=>setEditing(v=>!v)}/>
  <button type="button" className="tp-chip" title="투니 부르기" aria-label="투니 부르기" style={{gridColumn:6,gridRow:1,justifySelf:'start',alignSelf:'center',marginLeft:8,width:34,height:34,padding:0,borderRadius:'50%',fontWeight:800}} onClick={e=>dispatchEvent(new CustomEvent('tp-tooni',{detail:e.currentTarget.getBoundingClientRect()}))}>?</button>
 </div>
 <div className="tp-strip"><TabBar onTabs={onTabs}/></div>
 <div className="tp-main">
  {!empty&&left.filter(([k])=>k==='p'?!L.hidePreview:!L.hideTree).map(([k,el])=><Fragment key={k}>{el}<Splitter width={w[k]} dir={1} set={n=>setW(v=>({...v,[k]:n}))}/></Fragment>)}
  <section className="tp-panel tp-canvas">
   {!empty&&mode==='애니메이션'&&<header>{console_?'애니메이션 콘솔':'작업 화면'}<button className="tp-chip" onClick={()=>setConsole(v=>!v)}>{console_?'작업 화면 보기':'콘솔 보기'}</button></header>}
   {!empty&&mode==='애니메이션'&&console_?<div className="scroll"><MotionTransfer/></div>:<>
   {!empty&&stage===0&&<><ScriptEditor/><ExtraTool title="스토리 옵션 · 초안 도구"><StoryStudio key={tabId} onConti={(to)=>goStage(to??1)}/></ExtraTool></>}
   {!empty&&stage===1&&!track&&<div className="scroll"><ContiBoard key={tabId} goStage={goStage}/></div>}
   {track&&<><header>{stepName(mode,stage)} · 트랙 타임라인</header><div className="scroll"><Timeline/><VoiceBar/></div>{stage===1&&<ExtraTool title="콘티 · 캐스팅"><ContiBoard key={tabId} goStage={goStage}/></ExtraTool>}</>}
   {draw&&<><header>{s.scene?.name} / {s.cut?.name}<span><button onClick={()=>s.setFlip(v=>!v)} aria-label="좌우 반전"><FlipHorizontal2 size={14}/></button> <button onClick={()=>s.setRotation(v=>v-15)} aria-label="왼쪽 회전"><RotateCcw size={14}/></button> <button onClick={()=>s.setRotation(v=>v+15)} aria-label="오른쪽 회전"><RotateCw size={14}/></button> <button onClick={()=>s.setZoom(v=>Math.max(.15,v/1.15))} aria-label="축소"><ZoomOut size={14}/></button> {Math.round(s.zoom*100)}% <button onClick={()=>s.setZoom(v=>Math.min(4,v*1.15))} aria-label="확대"><ZoomIn size={14}/></button></span></header><Canvas/><BubbleInspector/></>}
   </>}
  </section>
  {<><div className={L.rightLeft?'tp-rsplit-left':'tp-rsplit'}><Splitter width={w.r} dir={L.rightLeft?1:-1} set={n=>setW(v=>({...v,r:n}))}/></div><section className={'tp-panel side '+(L.rightLeft?'tp-right-left':'')} style={{width:w.r}}>
   {!empty&&<div className="tp-tabs">{['현재창 세팅','다음단계 세팅'].map((t,i)=><button key={t} className={rtab===i?'on':''} onClick={()=>setRtab(i)}>{t}</button>)}</div>}
   <div className="scroll">{empty?<HomeMenu onImport={()=>file.current?.click()}/>:<div className="tp-next">{rtab===1?<ArtStage key={'n'+stage} next mode={mode} stage={stage}/>:stage<2?<TextStage stage={stage}/>:track?<ArtStage key={stage} mode={mode} stage={stage}/>:<><ArtStage key={stage} mode={mode} stage={stage}/><label>브러시<select value={s.pen} onChange={e=>s.setPen(e.target.value)}>{Object.keys(PENS).map(n=><option key={n}>{n}</option>)}</select></label>
    <label>크기 {s.size}px<input type="range" min="1" max="100" value={s.size} onChange={e=>s.setSize(+e.target.value)}/></label>
    <label>색상<input type="color" value={s.color} onChange={e=>s.setColor(e.target.value)}/></label>
    <label>컷 간격 {s.ws.gap}px<input type="range" min="0" max="200" value={s.ws.gap} onChange={e=>s.patchWs({gap:+e.target.value})}/></label>
    <label><span><input type="checkbox" checked={s.ws.onion} onChange={e=>s.patchWs({onion:e.target.checked})}/> 어니언 스킨</span></label>
    <ImageFx/><StageSide stage={stage} tree={null} exportFile={exportFile}/></>}</div>}</div>{!empty&&<AdvanceBar stage={stage} goStage={goStage}/>}</section></>}
  {s.dock&&!s.focus&&<AiDock/>}
 </div>
 {!empty&&!track&&['동영상','광고','유튜브'].includes(mode)&&<Timeline/>}
 {!empty&&!track&&(mode==='사운드'||stage===5)&&<VoiceBar/>}
 <footer className={'tp-dock '+(L.startLeft?'start-left':'')}><DockGrip/>
  <button className={'tp-chip tp-ai '+(s.dock?'on':'')} onClick={()=>dispatchEvent(new CustomEvent('tp-ai'))}><Sparkles size={14} className="inline"/> AI 허브</button>
  <nav className="tp-tools" aria-label="도구툴">
   {!empty&&stage===0&&<><button className="tp-chip" onClick={()=>dispatchEvent(new Event('tp-story'))}>스토리 작성</button><button className="tp-chip" onClick={()=>dispatchEvent(new CustomEvent('tp-conti',{detail:1}))}>콘티 만들기</button></>}
   {!empty&&stage===1&&<><button className="tp-chip" onClick={()=>dispatchEvent(new CustomEvent('tp-conti',{detail:1}))}>콘티 다시 만들기</button><button className="tp-chip" onClick={()=>goStage(2)}>데생으로</button></>}
   {draw&&<>{stage===2&&<>{pencilBtn}{(['eraser','lasso'] as Tool[]).map(toolBtn)}<SelectButtons/></>}
    {stage===3&&<><button className={'tp-chip '+(!hand&&s.tool==='brush'&&s.pen!=='연필'?'on':'')} onClick={()=>{pick('brush');s.setPen('G펜')}}><Brush size={14} className="inline"/> 펜</button><LineWidth/>{(['eraser','lasso'] as Tool[]).map(toolBtn)}<SelectButtons/></>}
    {stage===4&&<>{(['fill','brush','picker','eraser','lasso'] as Tool[]).map(toolBtn)}<SelectButtons/></>}
    {stage===5&&<>{(['text','bubble','brush','eraser','lasso'] as Tool[]).map(toolBtn)}<SelectButtons/></>}
    {(Object.keys(TOOLS) as Tool[]).filter(k=>!(stage===4?['fill','brush','picker','eraser','lasso']:stage===5?['text','bubble','brush','eraser','lasso']:stage===3?['brush','eraser','lasso']:['eraser','lasso']).includes(k)).map(toolBtn)}{stage!==2&&pencilBtn}<PanelButton/><button className="tp-chip" onClick={()=>dispatchEvent(new CustomEvent('tp-ai'))}>AI 창으로 보내기</button><button className={'tp-chip '+(hand?'on':'')} onClick={()=>setHand(v=>!v)}><Hand size={14} className="inline"/> 손</button><button className="tp-chip" onClick={()=>void s.undo()} aria-label="실행취소"><Undo2 size={14}/></button><button className="tp-chip" onClick={()=>void s.redo()} aria-label="다시 실행"><Redo2 size={14}/></button></>}
  </nav>
  <div className="tp-corner" style={{width:w.r}}>
   <span className="tp-start">
    <div className={'tp-glass tp-menu '+(menu?'open':'')}>
   <details className="tp-acc" open><summary>📁 파일 · 열기</summary><div className="tp-acc-body">
   <button onClick={()=>dispatchEvent(new Event('tp-tab-new'))}>새 작업</button><ImportSheet/><button onClick={()=>dispatchEvent(new Event('tp-tab-save'))}>저장</button>
   <details className="tp-sub"><summary>내보내기</summary><div className="tp-acc-body tp-acc-grid">
   {['png','scene','psd','psb'].map(k=><button key={k} disabled={busy} onClick={()=>void exportFile(k)}>{k==='scene'?'장면 PNG':k.toUpperCase()}</button>)}
   {(['jpeg','webp'] as const).map(k=><button key={k} onClick={()=>{if(s.cut){const name=s.cut.name;flatten(s.cut,s.layers).toBlob(b=>{if(b)download(b,`${name}.${k==='jpeg'?'jpg':k}`)},'image/'+k,.95)}}}>{k==='jpeg'?'JPG':'WebP'}</button>)}
   {window.webtoon&&<><button onClick={()=>void exportFile('engine')}>Python 포맷 내보내기</button><button onClick={()=>{void (async()=>{if(!s.cut)return;try{const input=await window.webtoon!.importFile();if(!input.length)return;const items=await Promise.all(input.map(async l=>({name:l.name,group:'가져온 레이어',canvas:await dataUrlToCanvas(l.data)})));const added=importedToNodes('Python 가져오기',items);for(const [id,c] of added.canvases){s.layers.set(id,c);s.touch(s.cut.id,id)}s.updateCut('Python 포맷 가져오기',s.cut.id,c=>({...c,nodes:[...c.nodes,...added.nodes]}))}catch{toast.error('포맷 가져오기에 실패했습니다. Python 설치를 확인하세요.')}})()}}>Python 포맷 가져오기</button></>}
   </div></details>
   <details className="tp-sub"><summary>더보기</summary><div className="tp-acc-body">
   <button onClick={()=>file.current?.click()}>PSD·PSB·이미지 가져오기</button>{!empty&&<button onClick={()=>dispatchEvent(new Event('tp-tab-close'))}>작업 종료</button>}
   </div></details></div></details>
   <details className="tp-acc"><summary>🎬 편집 · 보기</summary><div className="tp-acc-body">
   <div className="tp-acc-grid" style={{display:'grid'}}><button onClick={()=>void s.undo()}>↶ 실행 취소</button><button onClick={()=>void s.redo()}>↷ 다시 실행</button></div>
   <label className="tp-toggle"><span>미리보기</span><input type="checkbox" role="switch" checked={!L.hidePreview} onChange={e=>setPrefs({hidePreview:!e.target.checked})}/></label>
   <button onClick={()=>{setMenu(false);dispatchEvent(new Event('tp-theme-open'))}}>테마 변경</button>
   <details className="tp-sub"><summary>더보기</summary><div className="tp-acc-body">
   <StoryPanel/><BatchModal work={s.doc.title}/><button onClick={()=>s.setScriptOpen(true)}>대사 배분</button><button onClick={()=>s.setRefOpen(v=>!v)}>참고 이미지</button><button onClick={()=>setOverview(true)}>컷 조감도</button>
   <label className="tp-toggle"><span>휴대폰 미리보기</span><input type="checkbox" role="switch" checked={s.ws.phone} onChange={e=>s.patchWs({phone:e.target.checked})}/></label><label className="tp-toggle"><span>자동 저장</span><input type="checkbox" role="switch" checked={s.ws.autosave} onChange={e=>s.patchWs({autosave:e.target.checked})}/></label>
   <Settings/><KeyPreset/><InstallButton/><button onClick={s.saveWorkspace}>작업 환경 저장</button>
   <label>마감일 {ddayLabel(daysLeft(s.doc.deadline))} <input type="date" value={s.doc.deadline??''} onChange={e=>s.updateDoc('마감일 변경',d=>({...d,deadline:e.target.value||null}))}/></label><small>진행률 {p.done}/{p.total}컷 ({p.percent}%)</small>
   </div></details></div></details>
   <details className="tp-acc"><summary>🎨 작가 스튜디오</summary><div className="tp-acc-body">
   <StudioHub mode={mode} stage={stage}/><button onClick={()=>dispatchEvent(new Event('tp-author-builder'))}>내 규칙 · 프리셋 관리</button>
   </div></details>
   <details className="tp-acc"><summary>ℹ️ 프로그램 정보</summary><div className="tp-acc-body"><HelpMenu/></div></details>
  </div>
   <button className={'tp-chip '+(menu?'on':'')} aria-expanded={menu} onClick={()=>setMenu(v=>!v)}>☰ 시작</button>
   </span>
  </div>
 </footer>
 <CommandDialog open={s.paletteOpen} onOpenChange={s.setPaletteOpen}><DialogTitle className="sr-only">명령 검색</DialogTitle><DialogDescription className="sr-only">작업실 명령을 검색하여 실행합니다.</DialogDescription><CommandInput placeholder="어떤 작업을 할까요?"/><CommandList><CommandEmpty>찾는 명령이 없습니다.</CommandEmpty><CommandGroup heading="작업실 명령">{actions.map(a=><CommandItem key={a.name} onSelect={()=>{a.run();s.setPaletteOpen(false)}}>{a.name}</CommandItem>)}</CommandGroup></CommandList></CommandDialog>
 {overview&&<div className="overview"><div className="panel-title"><b>컷 조감도</b><span>{s.scene?.name}</span><button aria-label="컷 조감도 닫기" onClick={()=>setOverview(false)}><X size={15}/></button></div><div>{s.scene?.cuts.map(c=><button className={s.cut?.id===c.id?'active':''} onClick={()=>{s.selectCut(c.id);setOverview(false)}} key={c.id}><span>{c.name}</span><b>{c.done?'완료':'작업 중'}</b><small>{c.bubbles.length}개 대사 · {c.nodes.filter(n=>n.kind==='layer').length}개 레이어</small><CutSummary cut={c}/></button>)}</div></div>}
 <Reference/><ScriptDialog/><AiHub><Gated id="text"><OllamaLight/></Gated><EngineBar work={s.doc.title} stage={stage}/></AiHub><input ref={file} type="file" className="hidden" accept=".psd,.psb,.png,.jpg,.jpeg,.webp" aria-label="PSD 가져오기" onChange={e=>{const f=e.target.files?.[0];if(f)void importFile(f);e.target.value=''}}/>
 </div>
}
export default function Workspace(){return <StudioProvider><Workbench/><FolderSave/><Splash/></StudioProvider>}
