import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const AUTH_USER_KEY = ['auth-user'] as const;

// 로그인한 사용자를 읽습니다. 변경 감지는 __root.tsx의 리스너 한 곳에서만 합니다.
export function useAuthUser() {
  const { data } = useQuery({
    queryKey: AUTH_USER_KEY,
    queryFn: async () => (await supabase.auth.getSession()).data.session?.user ?? null,
    staleTime: Infinity,
    retry: false,
  });
  return data ?? null;
}
