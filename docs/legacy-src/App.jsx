import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Canvas, { W, H, composite } from './Canvas';
import './styles.css';
import AiDock from './AiDock';

const makeLayers = () => Array.from({ length: 6 }, () => Object.assign(document.createElement('canvas'), { width: W, height: H }));
const initial = () => { try { return JSON.parse(localStorage.getItem('workspace')); } catch { return null; } };

function App() {
  const [layers] = useState(makeLayers), preview = useRef();
  const [ws, setWs] = useState(() => initial() || { view:'both', swap:false, ratio:35 });
  const [dock, setDock] = useState(false);
  const set = patch => setWs(w => ({ ...w, ...patch }));
  const redraw = hidden => composite(preview.current.getContext('2d'), layers, hidden);

  return <>
    <header>
      <h1>프로젝트 웹툰</h1>
      <select value={ws.view} onChange={e => set({ view: e.target.value })}>
        <option value="both">양면 보기</option><option value="edit">작업창만</option><option value="preview">미리보기만</option>
      </select>
      <button onClick={() => set({ swap: !ws.swap })}>좌우 바꾸기</button>
      <label>미리보기 너비<input type="range" min="20" max="60" value={ws.ratio} onChange={e => set({ ratio: +e.target.value })} /></label>
      <button onClick={() => localStorage.setItem('workspace', JSON.stringify(ws))}>작업 환경 저장</button>
      <button onClick={() => setDock(!dock)}>AI 도킹</button>
    </header>
    <main style={{ flexDirection: ws.swap ? 'row-reverse' : 'row' }}>
      <section className="preview" style={{ display: ws.view === 'edit' ? 'none' : '', flexBasis: ws.view === 'both' ? ws.ratio + '%' : '100%' }}>
        <canvas ref={preview} width={W} height={H} />
      </section>
      <section style={{ display: ws.view === 'preview' ? 'none' : '', flex: 1 }}>
        <Canvas layers={layers} onChange={redraw} />
      </section>
      {dock && <AiDock />}
    </main>
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
