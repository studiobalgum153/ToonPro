-- v4 다음에 실행: 추가 엔진 노출·잠금·승인 코드
create table if not exists engines(id text primary key, name text not null, enabled bool not null default false,
  locked bool not null default true, code text not null default '', fails int not null default 0, failed_at timestamptz not null default now());
alter table engines enable row level security;
create policy a on engines for all using(is_admin()) with check(is_admin());
insert into engines(id,name) values('lora','작가 화풍 LoRA 정밀 학습 엔진'),('motion','2D 애니메이션 & 모션 전이 엔진'),('tts','고급 성우 더빙 TTS') on conflict do nothing;
create or replace function list_engines() returns json language sql security definer set search_path=public as
$$ select coalesce(json_agg(json_build_object('id',id,'name',name,'locked',locked) order by id),'[]') from engines where enabled $$;
-- 1분에 10번 넘게 틀리면 잠시 거절합니다.
create or replace function redeem_code(p_engine text, p_code text) returns boolean language plpgsql security definer set search_path=public as $$
declare e engines;
begin
  select * into e from engines where id=p_engine and enabled for update;
  if not found or (e.fails>=10 and now()-e.failed_at<interval '1 minute') then return false; end if;
  if not e.locked or (e.code<>'' and e.code=p_code) then update engines set fails=0 where id=p_engine; return true; end if;
  update engines set fails=case when now()-failed_at<interval '1 minute' then fails+1 else 1 end, failed_at=now() where id=p_engine;
  return false;
end $$;
