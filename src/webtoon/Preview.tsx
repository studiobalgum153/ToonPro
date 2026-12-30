import { useEffect, useRef } from 'react';
import { useStudio } from './store';
import { deleteCut } from './cutDelete';
import { compositeCut } from './render';
import { H,W,type Cut } from './types';
export function CutPreview({cut,active=false,onClick}:{cut:Cut;active?:boolean;onClick?:()=>void}){const s=useStudio();const ref=useRef<HTMLCanvasElement>(null);const v=s.versions[cut.id];useEffect(()=>{const ctx=ref.current?.getContext('2d');if(ctx)compositeCut(ctx,cut,s.layers)},[cut,s.layers,v,s.loaded]);return <button aria-label={cut.name+' 미리보기'} onClick={onClick} className={'preview-paper '+(active?'active':'')}><canvas ref={ref} width={W} height={H}/><span className="paper-cut-label">{cut.name}</span></button>}
export function Preview(){const s=useStudio();return <div className={'preview-scroll '+(s.ws.phone?'phone-preview':'')}><div className="preview-caption"><span>{s.ws.phone?'휴대폰 화면 · 375px':'세로 스크롤 원고'}</span><span>{W} × {H} px / 컷</span></div><div className="preview-pages" style={{gap:s.ws.gap*.3}}>{s.scene?.cuts.map(c=><div key={c.id} className="cut-card"><CutPreview cut={c} active={s.cut?.id===c.id} onClick={()=>s.selectCut(c.id)}/><button type="button" className="cut-x" aria-label={c.name+' 삭제'} title="컷 삭제" onClick={()=>deleteCut(s,c.id)}>×</button></div>)}</div><div className="preview-end">장면 끝 · {s.scene?.cuts.length??0}컷</div></div>}
