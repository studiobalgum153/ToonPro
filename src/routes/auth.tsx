import { PasswordInput } from '../webtoon/PasswordInput';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { LovableMark } from '@lovable.dev/cloud-auth-js/react';
import { toast } from 'sonner';
import { AuthShell } from '@/components/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { lovable } from '@/integrations/lovable/index';
import { supabase } from '@/integrations/supabase/client';

export const Route = createFileRoute('/auth')({
  head: () => ({ meta: [
    { title: 'ToonPro · 로그인' },
    { name: 'description', content: 'ToonPro 계정으로 로그인하거나 새 계정을 만듭니다.' },
    { property: 'og:title', content: 'ToonPro · 로그인' },
    { property: 'og:description', content: 'ToonPro 계정으로 로그인하거나 새 계정을 만듭니다.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: AuthPage,
});

type Mode = 'signin' | 'signup' | 'forgot';

const COPY: Record<Mode, { title: string; description: string; submit: string }> = {
  signin: { title: '로그인', description: '계정으로 로그인합니다. 원고는 계속 이 기기에 보관됩니다.', submit: '로그인' },
  signup: { title: '회원가입', description: '이메일과 비밀번호로 새 계정을 만듭니다.', submit: '회원가입' },
  forgot: { title: '비밀번호 재설정', description: '가입한 이메일로 재설정 링크를 보내 드립니다.', submit: '재설정 링크 보내기' },
};

function message(error: { message: string }) {
  const m = error.message.toLowerCase();
  if (m.includes('invalid login')) return '이메일 또는 비밀번호가 올바르지 않습니다.';
  if (m.includes('not confirmed')) return '이메일 인증이 아직 끝나지 않았습니다. 받은 메일의 링크를 눌러 주세요.';
  if (m.includes('already registered')) return '이미 가입된 이메일입니다. 로그인해 주세요.';
  if (m.includes('rate limit')) return '요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.';
  if (m.includes('fetch')) return '인터넷에 연결되어 있지 않습니다.';
  return error.message;
}

function GoogleLogo() {
  return <svg aria-hidden="true" width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>;
}

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const copy = COPY[mode];

  const change = (m: Mode) => { setMode(m); setSent(null); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode !== 'forgot' && password.length < 6) { toast.error('비밀번호는 6자 이상이어야 합니다.'); return; }
    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) { toast.error(message(error)); return; }
        await navigate({ to: '/' });
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
        if (error) { toast.error(message(error)); return; }
        if (data.session) await navigate({ to: '/' });
        else setSent('인증 메일을 보냈습니다. 메일의 링크를 누르면 가입이 끝납니다.');
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        if (error) { toast.error(message(error)); return; }
        setSent('재설정 링크를 보냈습니다. 메일함을 확인해 주세요.');
      }
    } finally { setBusy(false); }
  };

  const social = async (provider: 'google' | 'lovable') => {
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
      if (result.error) { toast.error('로그인하지 못했습니다. 다시 시도해 주세요.'); return; }
      if (result.redirected) return;
      await navigate({ to: '/' });
    } finally { setBusy(false); }
  };

  return (
    <AuthShell title={copy.title} description={copy.description}>
      {sent ? <p role="status" className="rounded-md border border-border bg-muted p-3 text-sm">{sent}</p> : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">이메일</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode !== 'forgot' && <div className="space-y-1.5">
            <Label htmlFor="password">비밀번호</Label>
            <PasswordInput id="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? '처리 중…' : copy.submit}</Button>
        </form>
      )}

      {mode !== 'forgot' && !sent && <>
        <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />또는<span className="h-px flex-1 bg-border" /></div>
        <div className="space-y-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void social('google')}
            className="h-10 w-full gap-[10px] border-0 bg-[#F2F2F2] px-3 text-sm font-medium text-[#1F1F1F] hover:bg-[#E8E8E8] hover:text-[#1F1F1F]">
            <GoogleLogo />Google로 계속하기
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void social('lovable')} className="h-10 w-full gap-[10px] px-3 text-sm font-medium">
            <LovableMark className="size-[18px]" />Lovable로 계속하기
          </Button>
        </div>
      </>}

      <div className="mt-5 flex flex-wrap justify-between gap-2 text-sm">
        {mode === 'signin' ? <>
          <button type="button" className="underline underline-offset-4" onClick={() => change('signup')}>계정이 없으신가요? 회원가입</button>
          <button type="button" className="text-muted-foreground underline underline-offset-4" onClick={() => change('forgot')}>비밀번호 찾기</button>
        </> : <button type="button" className="underline underline-offset-4" onClick={() => change('signin')}>로그인으로 돌아가기</button>}
      </div>
    </AuthShell>
  );
}
