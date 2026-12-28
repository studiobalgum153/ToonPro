import { useEffect, useState } from 'react';
const SITES = { ChatGPT:'https://chatgpt.com', Claude:'https://claude.ai', Midjourney:'https://www.midjourney.com' };
export default function AiDock() {
  const [url, setUrl] = useState(SITES.ChatGPT);
  useEffect(() => window.webtoon?.onAiImage(data => dispatchEvent(new CustomEvent('insert-image', { detail: data }))), []);
  return <aside className="dock">
    <div className="bar">{Object.entries(SITES).map(([n, u]) =>
      <button key={n} onClick={() => window.webtoon ? setUrl(u) : open(u, '_blank', 'noopener')}>{n}</button>)}</div>
    {window.webtoon && <webview src={url} partition="persist:ai" style={{ flex: 1 }} />}
    <p>이미지를 내려받거나, 복사한 뒤 편집창에서 Ctrl+V 하면 현재 레이어에 들어갑니다.</p>
  </aside>;
}
