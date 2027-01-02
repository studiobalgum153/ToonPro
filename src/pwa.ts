// 설치 버튼 상태와 오프라인 실행(서비스 워커) 등록을 맡는 유일한 모듈입니다.
import { toast } from "sonner";

type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export type InstallState = "hidden" | "prompt" | "ios" | "manual";

const INSTALLED = "project-webtoon:installed";
const SW_PATH = "/sw.js";
let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
const flag = (on?: boolean) => {
  try {
    if (on === undefined) return localStorage.getItem(INSTALLED) === "1";
    if (on) localStorage.setItem(INSTALLED, "1"); else localStorage.removeItem(INSTALLED);
  } catch { /* 저장소를 쓸 수 없으면 표시만 유지 */ }
  return on ?? false;
};

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallPrompt; flag(false); notify(); });
  window.addEventListener("appinstalled", () => { deferred = null; flag(true); notify(); });
}

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
export const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function installState(): InstallState {
  if (typeof window === "undefined" || isStandalone() || "webtoon" in window) return "hidden";
  if (deferred) return "prompt";
  if (isIos()) return "ios";
  return flag() ? "hidden" : "manual";
}
export function subscribeInstall(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** 브라우저 설치 창을 띄웁니다. 띄울 수 없으면 false를 돌려줍니다. */
export async function promptInstall() {
  const p = deferred;
  if (!p) return false;
  await p.prompt();
  const { outcome } = await p.userChoice;
  deferred = null;
  if (outcome === "accepted") flag(true);
  notify();
  return true;
}

/** 편집기 미리보기·개발 환경·프레임 안에서는 오프라인 실행을 켜지 않습니다. */
export function swRefused(hostname: string, search: string, framed: boolean, prod: boolean) {
  const host = hostname.toLowerCase();
  const label = host.split(".")[0] ?? "";
  const lovableHost = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"].some((d) => host.endsWith(d));
  const under = (d: string) => host === d || host.endsWith("." + d);
  return (
    !prod || framed ||
    new URLSearchParams(search).get("sw") === "off" ||
    (lovableHost && /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label)) ||
    (lovableHost && /^project--.+-dev$/.test(label)) ||
    under("lovableproject.com") || under("lovableproject-dev.com") || under("beta.lovable.dev")
  );
}

/** 새로고침이 반복되지 않도록 1분에 한 번만 허용합니다. 기록할 수 없으면 알림으로 대신합니다. */
function firstAutoReload() {
  try {
    if (Date.now() - Number(sessionStorage.getItem("tp.autoReload") ?? 0) < 60_000) return false;
    sessionStorage.setItem("tp.autoReload", String(Date.now()));
    return true;
  } catch { return false; }
}

let started = false;
export async function registerPwa() {
  if (started || typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  started = true;
  let framed = true;
  try { framed = window.self !== window.top; } catch { /* 다른 출처의 프레임 */ }
  try {
    if (swRefused(location.hostname, location.search, framed, import.meta.env.PROD)) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs
        .filter((r) => [r.active, r.waiting, r.installing].some((w) => w && new URL(w.scriptURL).pathname === SW_PATH))
        .map((r) => r.unregister()));
      return;
    }
    let controlled = !!navigator.serviceWorker.controller;
    // 켠 직후(20초 안)이고 아직 아무것도 누르지 않았으면 알림 없이 바로 최신 화면으로 바꿉니다.
    let touched = false;
    const mark = () => { touched = true; };
    window.addEventListener("pointerdown", mark, { capture: true, once: true });
    window.addEventListener("keydown", mark, { capture: true, once: true });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (controlled && !touched && performance.now() < 20_000 && firstAutoReload()) { location.reload(); return; }
      if (controlled) toast("새 버전이 준비되었습니다", {
        description: "저장된 원고는 그대로 유지됩니다. 저장 완료 표시를 확인한 뒤 새로 고치세요.",
        duration: Infinity,
        action: { label: "새로 고침", onClick: () => location.reload() },
      });
      controlled = true;
    });
    const reg = await navigator.serviceWorker.register(SW_PATH);
    void navigator.storage?.persist?.().catch(() => false);
    const cache = await caches.open(`workbox-runtime-${reg.scope}`);
    if (!(await cache.match(location.pathname))) await cache.add(location.pathname);
  } catch { /* 오프라인 준비 실패는 작업을 막지 않습니다 */ }
}
