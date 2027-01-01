import { createClient } from '@supabase/supabase-js';
import { createPortal } from 'react-dom';
import html from '../../electron/control-room.html?raw';

// Reuse the desktop control room without its Electron-only preload. All data
// operations use the administrator's own session and existing database RLS.
const page = html
  .replace(/<script src="https:\/\/cdn.jsdelivr.net[^>]*><\/script>/, '')
  .replace("admin.config().then((c)=>{$('url').value=c.url;$('key').value=c.key});", '')
  .replace('placeholder="Supabase 주소"', 'placeholder="Lovable Cloud 연결 주소"');

export function WebControlRoom({ onClose }: { onClose: () => void }) {
  return createPortal(<div role="dialog" aria-modal="true" aria-label="제작자 관제실" style={{ position: 'fixed', top: 16, bottom: 16, left: '50%', transform: 'translateX(-50%)', width: '94vw', maxWidth: 1080, zIndex: 2147483600, display: 'flex', flexDirection: 'column', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', padding: 10 }}><strong>제작자 관제실</strong><button className="chip" onClick={onClose}>관제실 닫기</button></header>
    <iframe title="ToonPro 관제실" srcDoc={page} style={{ flex: 1, width: '100%', border: 0 }} onLoad={(event) => {
      const frame = event.currentTarget;
      const win = frame.contentWindow as (Window & { supabase?: { createClient: typeof createClient }; admin?: { checkUrl: (url: string) => Promise<string> } }) | null;
      if (!win) return;
      win.supabase = { createClient };
      win.admin = { checkUrl: async (url) => {
        if (!url.startsWith('https://')) return 'https 주소가 아닙니다';
        try {
          const result = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
          return result.ok ? `정상 ${Math.round(Number(result.headers.get('content-length')) / 1e6) || '?'}MB` : `오류 ${result.status}`;
        } catch { return '브라우저에서 확인할 수 없습니다. 주소의 접근 허용 설정을 확인하세요.'; }
      } };
      const doc = frame.contentDocument;
      if (doc) doc.body.style.width = '100%';
      const url = doc?.getElementById('url') as HTMLInputElement | null;
      const key = doc?.getElementById('key') as HTMLInputElement | null;
      if (url) { url.value = import.meta.env['VITE_SUPABASE_URL']; url.type = 'hidden'; }
      if (key) { key.value = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY']; key.type = 'hidden'; }
    }} />
  </div>, document.body);
}
