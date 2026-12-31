import { useEffect, useState } from 'react';

const URL_ = 'http://127.0.0.1:19850';
const DOWNLOAD = 'https://github.com/studiobalgum153/ToonPro/releases/latest/download/ToonPro_Bridge.exe';
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const pack = (_: string, v: unknown) => (v instanceof ArrayBuffer ? { $b: b64(new Uint8Array(v)) } : v instanceof Uint8Array ? { $b: b64(v) } : v);

export async function rpc(method: string, ...args: unknown[]): Promise<any> {
  const res = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, args }, pack) });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body.result;
}
export const writeLocal = async (path: string, data: Blob | string) => rpc('fs:write', path, await new Blob([data]).arrayBuffer());

const NAMES = ['status', 'openEngine', 'connect', 'items', 'addItem', 'removeItem', 'generate', 'install', 'profile', 'rules', 'importItems', 'restart', 'diagnose', 'enable'];
let viaBridge = false;
export const bridged = () => viaBridge;

/** 설치 앱이면 그대로 두고, 웹이면 브릿지를 window.tp로 연결합니다. */
export async function connectBridge() {
  if (window.tp && !viaBridge) return;
  try {
    await rpc('ping');
    viaBridge = true;
    window.tp = Object.fromEntries(NAMES.map((n) => [n, (...a: unknown[]) => rpc(n, ...a)])) as unknown as NonNullable<Window['tp']>;
    window.tpProgress = (fn) => { const t = setInterval(() => void rpc('progress').then((p) => p && fn(p), () => {}), 1000); return () => clearInterval(t); };
  } catch {
    if (viaBridge) { delete window.tp; delete window.tpProgress; viaBridge = false; }
  }
}

export function BridgeBanner() {
  const [on, setOn] = useState(bridged());
  useEffect(() => { const t = setInterval(() => void connectBridge().then(() => setOn(bridged())), 2000); return () => clearInterval(t); }, []);
  if (window.tp && !on) return null;
  if (on) return <p>🟢 로컬 연결 도우미(ToonPro Bridge) 연결됨</p>;
  return <div className="space-y-2 rounded-lg border p-3">
    <p>내 PC의 엔진을 쓰려면 연결 도우미가 필요합니다. 브라우저가 로컬 네트워크 접근을 물으면 허용해 주세요.</p>
    <a className="block rounded-md border px-2 py-1" href={DOWNLOAD}>1. 연결 도우미(ToonPro_Bridge.exe) 다운로드</a>
    <a className="block rounded-md border px-2 py-1" href="toonpro-bridge://start">2. 설치된 도우미 바로 실행</a>
  </div>;
}
