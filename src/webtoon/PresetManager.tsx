// 프리셋 종합 관리: 분류 탭, 노출, 적용 범위, 등록, 수정, 영구 삭제
import { useState } from 'react';
import { FLOW } from './studio';
import { presetLists, presetMeta, setMeta } from './configStore';
import { useStyles, removeStyle, StylePresets } from './StylePresets';
import { useStudio } from './store';

const TABS = ['스토리 연출', '콘티 구도', '데생/펜선', '채색/톤', '작가 화풍 LoRA', '특수 효과', '사운드'];
const tabOf = (mode: string, code: number) => (mode === '사운드' ? 6 : [0, 1, 2, 2, 3, 5][code] ?? 5);

export function PresetManager({ mode }: { mode: string }) {
  const lists = presetLists.use(), meta = presetMeta.use(), styles = useStyles(), s = useStudio();
  const [tab, setTab] = useState(0);
  const [name, setName] = useState('');
  const [target, setTarget] = useState(mode);
  const text = Object.entries(FLOW).flatMap(([m, steps]) => steps.flatMap((st) => {
    const key = `${m}:${st.code}`;
    return tabOf(m, st.code) === tab ? (lists[key] ?? st.presets ?? []).map((p) => ({ key, m, p, all: lists[key] ?? st.presets ?? [], step: st.name })) : [];
  }));
  const save = (key: string, next: string[]) => presetLists.set({ ...presetLists.get(), [key]: next });
  const steps = (FLOW[target] ?? []).filter((st) => tabOf(target, st.code) === tab);
  const controls = (id: string, base: string, m: string) => <>
    <label><input type="checkbox" role="switch" checked={!meta[id]?.hidden} onChange={(e) => setMeta(id, { hidden: !e.target.checked })} /> 상단 바 노출</label>
    <select aria-label="적용 범위" value={meta[id]?.scope ?? base} onChange={(e) => setMeta(id, { scope: e.target.value })}>
      <option value="all">전체 공통</option><option value={`mode:${m}`}>{m} 전용</option><option value={`work:${s.doc.title}`}>현재 작품 전용</option>
      {meta[id]?.scope?.startsWith('work:') && meta[id]!.scope !== `work:${s.doc.title}` && <option value={meta[id]!.scope}>{meta[id]!.scope!.slice(5)} 전용</option>}
    </select></>;
  return <div className="tp-hub">
    <nav>{TABS.map((t, i) => <button key={t} className={'tp-chip ' + (i === tab ? 'on' : '')} onClick={() => setTab(i)}>{t}</button>)}</nav>
    {tab === 4 ? <>
      {styles.map((x) => <div key={x.id} className="tp-line"><img src={x.thumb} alt="" width={24} height={24} /><b>{x.name}{x.lora ? ' · LoRA' : ''}</b>
        {controls(`a:${x.id}`, 'all', mode)}
        <button className="tp-chip" onClick={() => dispatchEvent(new CustomEvent('tp-style-edit', { detail: x.id }))}>수정</button>
        <button className="tp-chip" onClick={() => { if (confirm(`'${x.name}' 프리셋을 영구 삭제할까요?`)) void removeStyle(x.id); }}>영구 삭제</button></div>)}
      <div><StylePresets managerOnly onTextPreset={() => {}} /></div>
    </> : <>
      {text.map(({ key, m, p, all, step }) => <div key={`${key}:${p}`} className="tp-line"><b>{p}</b><small>{m} · {step}</small>
        {controls(`t:${key}:${p}`, `mode:${m}`, m)}
        <button className="tp-chip" onClick={() => { const v = prompt('프리셋 이름', p)?.trim(); if (!v || all.includes(v)) return; save(key, all.map((x) => (x === p ? v : x))); setMeta(`t:${key}:${v}`, meta[`t:${key}:${p}`] ?? {}); }}>수정</button>
        <button className="tp-chip" onClick={() => { if (confirm(`'${p}' 프리셋을 영구 삭제할까요?`)) save(key, all.filter((x) => x !== p)); }}>영구 삭제</button></div>)}
      <div className="tp-line"><input placeholder="새 프리셋 이름" value={name} onChange={(e) => setName(e.target.value)} />
        <select value={target} onChange={(e) => setTarget(e.target.value)}>{Object.keys(FLOW).map((m) => <option key={m}>{m}</option>)}</select>
        <button className="tp-chip on" disabled={!steps.length || !name.trim()} onClick={() => {
          const st = steps[0]!, key = `${target}:${st.code}`, all = lists[key] ?? st.presets ?? [];
          if (!all.includes(name.trim())) save(key, [...all, name.trim()]);
          setName('');
        }}>+ 새 프리셋 등록</button></div>
    </>}
  </div>;
}
