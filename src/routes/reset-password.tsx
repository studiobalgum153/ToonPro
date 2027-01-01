import { PasswordInput } from '../webtoon/PasswordInput';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { AuthShell } from '@/components/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';

export const Route = createFileRoute('/reset-password')({
  head: () => ({ meta: [
    { title: 'ToonPro · 새 비밀번호' },
    { name: 'description', content: 'ToonPro 계정의 새 비밀번호를 정합니다.' },
    { name: 'robots', content: 'noindex' },
    { property: 'og:title', content: 'ToonPro · 새 비밀번호' },
    { property: 'og:description', content: 'ToonPro 계정의 새 비밀번호를 정합니다.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: ResetPage,
});

function ResetPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<'checking' | 'ready' | 'invalid'>('checking');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const recovery = window.location.hash.includes('type=recovery');
    void supabase.auth.getSession().then(({ data }) => setState(recovery || data.session ? 'ready' : 'invalid'));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) { toast.error('비밀번호는 6자 이상이어야 합니다.'); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) { toast.error('비밀번호를 바꾸지 못했습니다. 재설정 링크를 다시 받아 주세요.'); return; }
    toast.success('비밀번호를 바꿨습니다.');
    await navigate({ to: '/' });
  };

  return (
    <AuthShell title="새 비밀번호" description="앞으로 사용할 비밀번호를 입력해 주세요.">
      {state === 'checking' && <p className="text-sm text-muted-foreground">확인 중…</p>}
      {state === 'invalid' && <p role="alert" className="text-sm">링크가 만료되었거나 올바르지 않습니다. 로그인 화면에서 비밀번호 찾기를 다시 해 주세요.</p>}
      {state === 'ready' && <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="new-password">새 비밀번호</Label>
          <PasswordInput id="new-password" autoComplete="new-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>{busy ? '처리 중…' : '비밀번호 변경'}</Button>
      </form>}
    </AuthShell>
  );
}
