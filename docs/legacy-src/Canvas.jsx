import { useEffect, useRef, useState } from 'react';
import { writePsd, readPsd } from 'ag-psd';
import { loadMap, combo } from './shortcuts';

export const W = 800, H = 1200;
const LAYERS = ['배경','밑색','명암','효과','펜선','말풍선']; // 아래 → 위
const TOOLS = { brush:'브러시 B', eraser:'지우개 E', lasso:'올가미 L', fill:'채우기 G', text:'텍스트 T', picker:'스포이드 I', cut:'컷 선 U' };
const PENS = { 'G펜':{min:.1,alpha:1,smooth:.5}, '둥근펜':{min:.8,alpha:1,smooth:.4}, '연필':{min:.5,alpha:.45,smooth:.2}, '먹선':{min:.35,alpha:1,smooth:.7} };

export function composite(ctx, layers, hidden = {}) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  LAYERS.forEach((n, i) => { if (!hidden[n] && layers[i]) ctx.drawImage(layers[i], 0, 0); });
}

export default function Canvas({ layers, onChange }) {
  const [tool, setTool] = useState('brush'), [active, setActive] = useState(4);
  const [color, setColor] = useState('#1b1b1f'), [size, setSize] = useState(8), [pen, setPen] = useState('G펜');
  const [zoom, setZoom] = useState(.6), [hidden, setHidden] = useState({}), [typing, setTyping] = useState(null);
  const host = useRef(), scroll = useRef(), space = useRef(false), drag = useRef(null);
  const past = useRef([]), future = useRef([]);
  const ctx = i => layers[i].getContext('2d', { willReadFrequently: true });

  useEffect(() => { layers.forEach(c => host.current.appendChild(c)); }, [layers]);
  useEffect(() => { layers.forEach((c, i) => c.style.display = hidden[LAYERS[i]] ? 'none' : ''); onChange(hidden); }, [hidden]);

  const snap = i => ({ i, data: ctx(i).getImageData(0, 0, W, H) });
  const save = (i = active) => { past.current.push(snap(i)); if (past.current.length > 30) past.current.shift(); future.current = []; };
  const travel = (from, to) => {
    const s = from.current.pop(); if (!s) return;
    to.current.push(snap(s.i)); ctx(s.i).putImageData(s.data, 0, 0); onChange(hidden);
  };

  const place = (src, i = active) => new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => { save(i); const k = Math.min(1, W/im.width, H/im.height); ctx(i).drawImage(im, 0, 0, im.width*k, im.height*k); onChange(hidden); ok(); };
    im.onerror = no; im.src = src;
  });
  const fromFile = file => { if (!file?.type.startsWith('image/')) return; const r = new FileReader(); r.onload = () => place(r.result); r.readAsDataURL(file); };
  useEffect(() => {
    const insert = e => place(e.detail), paste = e => fromFile(e.clipboardData.files[0]);
    addEventListener('insert-image', insert); addEventListener('paste', paste);
    return () => { removeEventListener('insert-image', insert); removeEventListener('paste', paste); };
  });
  const exportAll = () => window.webtoon.exportLayers(LAYERS.map((name, i) => ({ name, data: layers[i].toDataURL() }))).catch(e => alert(e.message));
  const importAll = async () => {
    try { for (const l of await window.webtoon.importFile()) await place(l.data, LAYERS.includes(l.name) ? LAYERS.indexOf(l.name) : active); }
    catch (e) { alert(e.message); }
  };

  useEffect(() => {
    const down = e => {
      if (e.target.matches('input[type=text]')) return;
      if (e.code === 'Space') { e.preventDefault(); space.current = true; return; }
      const a = loadMap()[combo(e)]; if (!a) return;
      e.preventDefault();
      if (drag.current) return;
      if (TOOLS[a]) setTool(a);
      else if (a === 'undo') travel(past, future);
      else if (a === 'redo') travel(future, past);
      else if (a === 'zoomIn') setZoom(z => Math.min(4, z * 1.2));
      else if (a === 'zoomOut') setZoom(z => Math.max(.2, z / 1.2));
      else if (a === 'smaller') setSize(s => Math.max(1, s - 1));
      else if (a === 'bigger') setSize(s => Math.min(100, s + 1));
      else if (a === 'layerUp') setActive(i => Math.min(5, i + 1));
      else if (a === 'layerDown') setActive(i => Math.max(0, i - 1));
    };
    const up = e => { if (e.code === 'Space') space.current = false; };
    addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  });

  const point = e => { const r = host.current.getBoundingClientRect(); return { x:(e.clientX-r.left)*W/r.width, y:(e.clientY-r.top)*H/r.height }; };
  const merged = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); composite(x, layers, hidden); return [c, x]; };

  function floodFill(p) {
    const src = merged()[1].getImageData(0, 0, W, H).data, c = ctx(active), out = c.getImageData(0, 0, W, H);
    const start = (p.y|0)*W + (p.x|0), ref = src.slice(start*4, start*4+3), seen = new Uint8Array(W*H), stack = [start];
    const rgb = [1,3,5].map(i => parseInt(color.slice(i, i+2), 16));
    while (stack.length) {
      const n = stack.pop();
      if (n < 0 || n >= W*H || seen[n]) continue;
      seen[n] = 1;
      if (ref.some((v, k) => Math.abs(v - src[n*4+k]) > 40)) continue;
      out.data.set([...rgb, 255], n*4);
      stack.push(n-W, n+W);
      if (n % W) stack.push(n-1);
      if (n % W < W-1) stack.push(n+1);
    }
    c.putImageData(out, 0, 0);
  }

  function onDown(e) {
    if (e.button !== 0) return;
    const p = point(e);
    if (space.current) { drag.current = { pan:true, x:e.clientX, y:e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); return; }
    if (p.x < 0 || p.y < 0 || p.x >= W || p.y >= H) return;
    if (tool === 'picker') { const d = merged()[1].getImageData(p.x, p.y, 1, 1).data; setColor('#' + [...d].slice(0,3).map(v => v.toString(16).padStart(2,'0')).join('')); return; }
    if (tool === 'text') { e.preventDefault(); setTyping(p); return; }
    if (hidden[LAYERS[active]]) return;
    save();
    if (tool === 'fill') { floodFill(p); onChange(hidden); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { last:p, start:p, path:[p], base: tool === 'cut' ? past.current.at(-1).data : null };
  }

  function onMove(e) {
    const d = drag.current; if (!d) return;
    if (d.pan) { scroll.current.scrollLeft -= e.clientX-d.x; scroll.current.scrollTop -= e.clientY-d.y; d.x = e.clientX; d.y = e.clientY; return; }
    const c = ctx(active), raw = point(e);
    if (tool === 'lasso') { d.path.push(raw); return; }
    const b = PENS[pen], k = tool === 'cut' ? 0 : b.smooth;
    const p = { x: raw.x + (d.last.x-raw.x)*k, y: raw.y + (d.last.y-raw.y)*k };
    if (tool === 'cut') c.putImageData(d.base, 0, 0);
    c.save();
    c.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
    c.globalAlpha = tool === 'brush' ? b.alpha : 1;
    c.strokeStyle = color; c.lineCap = 'round';
    c.lineWidth = tool === 'cut' ? size : size * (b.min + (1-b.min) * (e.pressure || .5) * 1.5);
    c.beginPath(); const from = tool === 'cut' ? d.start : d.last; c.moveTo(from.x, from.y); c.lineTo(p.x, p.y); c.stroke();
    c.restore(); d.last = p;
  }

  function onUp() {
    const d = drag.current; drag.current = null;
    if (!d || d.pan) return;
    if (tool === 'lasso') { const c = ctx(active); c.fillStyle = color; c.beginPath(); d.path.forEach(p => c.lineTo(p.x, p.y)); c.fill(); }
    onChange(hidden);
  }

  function putText(value) {
    if (value) { save(5); const c = ctx(5); c.fillStyle = color; c.font = '28px sans-serif'; c.fillText(value, typing.x, typing.y); onChange(hidden); }
    setTyping(null);
  }

  function exportPsd() {
    const psb = confirm('대용량 PSB로 저장할까요? (취소하면 PSD)');
    const buf = writePsd({ width:W, height:H, canvas: merged()[0], children: LAYERS.map((name, i) => ({ name, canvas: layers[i], hidden: !!hidden[name] })) }, { psb });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf])); a.download = psb ? '원고.psb' : '원고.psd'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function importPsd(e) {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const psd = readPsd(await file.arrayBuffer());
    const found = (psd.children || []).filter(l => LAYERS.includes(l.name) && l.canvas);
    if (psd.width !== W || psd.height !== H || !found.length) return alert('800×1200 크기의 이 앱 레이어 구조 PSD만 불러올 수 있습니다.');
    layers.forEach((_, i) => ctx(i).clearRect(0, 0, W, H));
    found.forEach(l => ctx(LAYERS.indexOf(l.name)).drawImage(l.canvas, l.left || 0, l.top || 0));
    past.current = []; future.current = []; onChange(hidden);
  }

  return <div className="editor">
    <div className="bar">
      {Object.entries(TOOLS).map(([k, v]) => <button key={k} className={tool === k ? 'on' : ''} onClick={() => setTool(k)}>{v}</button>)}
      <select value={pen} onChange={e => setPen(e.target.value)}>{Object.keys(PENS).map(n => <option key={n}>{n}</option>)}</select>
      <input type="color" value={color} onChange={e => setColor(e.target.value)} />
      <label>굵기 {size}<input type="range" min="1" max="100" value={size} onChange={e => setSize(+e.target.value)} /></label>
      <button onClick={exportPsd}>PSD·PSB 저장</button>
      {window.webtoon && <><button onClick={importAll}>가져오기</button><button onClick={exportAll}>내보내기</button></>}
      <label>PSD 열기<input type="file" accept=".psd" onChange={importPsd} /></label>
    </div>
    <div className="bar">{LAYERS.map((n, i) => <span key={n}>
      <button className={active === i ? 'on' : ''} onClick={() => setActive(i)}>{n}</button>
      <input type="checkbox" title={n + ' 표시'} checked={!hidden[n]} onChange={() => setHidden(h => ({ ...h, [n]: !h[n] }))} />
    </span>)}</div>
    <div className="scroll" ref={scroll} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); fromFile(e.dataTransfer.files[0]); }}>
      <div className="paper" ref={host} style={{ width: W*zoom, height: H*zoom }}>
        {typing && <input type="text" autoFocus placeholder="대사 입력 후 Enter" style={{ left: typing.x*zoom, top: typing.y*zoom }}
          onPointerDown={e => e.stopPropagation()} onBlur={() => setTyping(null)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) putText(e.target.value); if (e.key === 'Escape') setTyping(null); }} />}
      </div>
    </div>
  </div>;
}
