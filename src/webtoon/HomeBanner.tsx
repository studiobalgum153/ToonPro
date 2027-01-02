// 관제실이 올린 배너를 30초마다(창으로 돌아올 때도) 새로 받아 보여 줍니다.
import { useEffect, useState } from 'react';
import cfg from '../../electron/toonpro.config.json';
import './home.css';
import '../../electron/banner-themes.css';
import { DEFAULT_BANNERS, PresetArt } from './bannerPresets';

type Banner = { enabled: boolean; effect?: 'fade' | 'slide' | 'vflip' | 'cube' | 'zoom' | 'wipe' | 'single'; motion?: 'none' | 'aurora' | 'particles' | 'float' | 'neon'; seconds?: number; items: { themeId?: string; layoutId?: string; preset?: string; image: string; title: string; sub: string; link: string }[] };
const KEY = 'tp.banner';
const web = (u: string) => /^https?:\/\//i.test(u);
const FALLBACK: Banner = { enabled: true, effect: 'fade', seconds: 5, items: DEFAULT_BANNERS };
const cached = (): Banner | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };

export function HomeBanner() {
  const [data, setData] = useState(cached);
  const [at, setAt] = useState(0);
  const [pause, setPause] = useState(false);
  useEffect(() => {
    if (!cfg.supabaseUrl || !cfg.supabaseKey) { setData(FALLBACK); return; }
    const load = () => fetch(`${cfg.supabaseUrl}/rest/v1/rpc/get_banner`, { method: 'POST', body: '{}', signal: AbortSignal.timeout(6000),
      headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, 'Content-Type': 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((b: Banner) => { setData(b); try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* 저장 불가 */ } }, () => setData((old) => old ?? FALLBACK)); // 오프라인: 마지막 배너, 없으면 기본 3종
    void load();
    const t = setInterval(load, 30000);
    addEventListener('focus', load);
    return () => { clearInterval(t); removeEventListener('focus', load); };
  }, []);
  // 관제실에서 끄면 숨기고, 켜져 있는데 목록이 통째로 없으면 기본 3종을 씁니다.
  const items = !data?.enabled ? [] : data.items ?? DEFAULT_BANNERS;
  const effect = data?.effect ?? 'fade';
  const count = effect === 'single' ? Math.min(1, items.length) : items.length;
  const now = count ? at % count : 0;
  useEffect(() => {
    if (pause || count < 2) return;
    const t = setTimeout(() => setAt(now + 1), Math.max(1, data?.seconds ?? 5) * 1000);
    return () => clearTimeout(t);
  }, [pause, count, now, data?.seconds]);
  if (!count) return null;
  return <section className={`tp-banner ${effect} m-${data?.motion ?? 'none'}`} aria-label="배너" onMouseEnter={() => setPause(true)} onMouseLeave={() => setPause(false)}>
    {items.slice(0, count).map((b, i) => <button key={i} type="button" className={`${!web(b.image) && b.preset ? `preset-${b.preset}` : !web(b.image) && b.themeId ? `bnart th-${b.themeId} ly-${b.layoutId ?? 'left'}` : ''}${i === now ? ' on' : count > 1 && i === (now - 1 + count) % count ? ' prev' : ''}`} tabIndex={i === now ? 0 : -1} aria-hidden={i !== now}
      style={effect === 'slide' ? { transform: `translateX(${(i - now) * 100}%)` } : undefined}
      onClick={() => { if (web(b.link)) window.open(b.link, '_blank', 'noopener,noreferrer'); }}>
      {web(b.image) ? <img src={b.image} alt="" /> : b.preset && <PresetArt preset={b.preset} />}
      {(b.title || b.sub) && <span><b>{b.title}</b><small>{b.sub}</small></span>}
    </button>)}
    {data?.motion === 'particles' && Array.from({ length: 12 }, (_, i) => <i key={i} aria-hidden className="tp-spark" style={{ left: `${(i * 37 + 7) % 97}%`, animationDelay: `${-(i * 0.9)}s`, animationDuration: `${4 + (i % 4)}s` }} />)}
    {count > 1 && <div className="dots">{items.map((_, i) => <button key={i} type="button" aria-label={`배너 ${i + 1}`} className={i === now ? 'on' : ''} onClick={() => setAt(i)} />)}</div>}
  </section>;
}
