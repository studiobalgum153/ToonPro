import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { LogIn, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAuthUser } from '@/hooks/useAuthUser';
import { supabase } from '@/integrations/supabase/client';

// 로그인은 선택 사항입니다. 로그인하지 않아도 작업실은 그대로 쓸 수 있습니다.
export function AccountButton() {
  const user = useAuthUser();
  const queryClient = useQueryClient();
  if (!user) return <Button asChild variant="outline" size="sm"><Link to="/auth"><LogIn size={14}/>로그인</Link></Button>;
  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
  };
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="outline" size="sm" aria-label="내 계정"><UserRound size={14}/>내 계정</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuLabel className="max-w-56 truncate text-xs font-normal">{user.email}</DropdownMenuLabel>
      <DropdownMenuSeparator/>
      <DropdownMenuItem onSelect={() => void signOut()}>로그아웃</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
