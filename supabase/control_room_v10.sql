-- v10: 연결된 PC 정보 자동 기록 (Supabase SQL Editor에서 한 번 실행)
alter table devices add column if not exists pc_name text;
alter table devices add column if not exists win_user text;
alter table devices add column if not exists gpu text;

create or replace function report_device(p_device text, p_pc text, p_user text, p_gpu text)
returns boolean language plpgsql security definer set search_path=public as $$
declare lid uuid;
  pc text := left(ltrim(coalesce(p_pc,''),'=+-@ '),64); -- CSV 수식 주입 방지
begin
  update devices set last_seen=now(), pc_name=pc,
    win_user=left(ltrim(coalesce(p_user,''),'=+-@ '),64),
    gpu=left(ltrim(coalesce(p_gpu,''),'=+-@ '),120)
  where device=p_device returning license_id into lid;
  if not found then return false; end if;
  update licenses set owner=pc where id=lid and owner='' and pc<>'';
  return true;
end $$;
grant execute on function report_device(text,text,text,text) to anon, authenticated;
