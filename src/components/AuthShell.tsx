import { useEffect, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { applyStoredTheme } from '@/lib/stored-theme';

export function AuthShell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  useEffect(() => { applyStoredTheme(); }, []);
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-7 shadow-sm">
        <Link to="/" className="text-lg font-bold tracking-tight">Toon<em className="text-primary not-italic">Pro</em></Link>
        <h1 className="mt-5 text-xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        <div className="mt-6">{children}</div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          <Link to="/" className="underline underline-offset-4">로그인 없이 작업실로 돌아가기</Link>
        </p>
      </div>
    </main>
  );
}
