import { useState, type ComponentProps } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../lib/utils';

/** 눈 모양 버튼으로 표시/숨김을 바꾸는 비밀번호 입력란. Enter는 감싼 form이나 onKeyDown이 처리합니다. */
export function PasswordInput({ className, style, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const [show, setShow] = useState(false);
  return <span style={{ position: 'relative', display: 'block', width: '100%' }}>
    <input {...props} type={show ? 'text' : 'password'} className={cn('w-full rounded-md border bg-transparent px-3 py-2 text-sm', className)} style={{ ...style, paddingRight: 38 }} />
    <button type="button" aria-label={show ? '비밀번호 숨기기' : '비밀번호 표시'} aria-pressed={show} onClick={() => setShow((v) => !v)}
      style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', padding: 4, opacity: 0.75 }}>
      {show ? <EyeOff size={16} /> : <Eye size={16} />}
    </button>
  </span>;
}
