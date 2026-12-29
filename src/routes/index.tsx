import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
const Workspace = lazy(() => import("@/webtoon/Workspace"));
export const Route = createFileRoute("/")({
 head: () => ({ meta: [
 { title: "프로젝트 웹툰 · 나의 작업실" },
 { name: "description", content: "장면별 레이어와 양면 캔버스로 만드는 로컬 웹툰 작업실" },
 { property: "og:title", content: "프로젝트 웹툰" },
 { property: "og:description", content: "나의 이야기를, 나의 방식으로." },
 { property: "og:type", content: "website" },
 { name: "twitter:card", content: "summary_large_image" }
 ] }),
 component: Index,
});
function Index() { return <ClientOnly fallback={<div className="workspace-loading">작업실을 준비합니다…</div>}><Suspense fallback={<div className="workspace-loading">원고를 불러옵니다…</div>}><Workspace/></Suspense></ClientOnly>; }
