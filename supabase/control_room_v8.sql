-- v7 다음에 실행. 기존 행은 지우거나 바꾸지 않습니다.
alter table licenses alter column max_devices set default 1;
alter table licenses add column if not exists allowed_engines text[]; -- null = 기존처럼 제한 없음
alter table devices add column if not exists engine_status jsonb not null default '{}';
create table if not exists engine_coupons(code text primary key, engine_id text not null references engines,
  device text, used_at timestamptz, created_at timestamptz not null default now());
alter table engine_coupons enable row level security;
create policy a on engine_coupons for all using(is_admin()) with check(is_admin());
create or replace function issue_engine_code(p_engine text) returns text language plpgsql security definer set search_path=public as $$
declare c text;
begin
  if not is_admin() then raise exception '권한 없음'; end if;
  loop
    c := lpad((('x'||substr(replace(gen_random_uuid()::text,'-',''),1,7))::bit(28)::int % 1000000)::text,6,'0');
    insert into engine_coupons(code,engine_id) values(c,p_engine) on conflict do nothing;
    if found then return c; end if;
  end loop;
end $$;
drop function if exists redeem_code(text,text);
create or replace function redeem_code(p_engine text, p_code text, p_device text) returns text language plpgsql security definer set search_path=public as $$
declare e engines; c engine_coupons;
begin
  select * into e from engines where id=p_engine and enabled for update;
  if not found or length(p_device)<>36 or (e.fails>=10 and now()-e.failed_at<interval '1 minute') then return 'invalid'; end if;
  if not e.locked then return 'ok'; end if;
  select * into c from engine_coupons where code=p_code and engine_id=p_engine for update;
  if c.code is null then
    update engines set fails=case when now()-failed_at<interval '1 minute' then fails+1 else 1 end, failed_at=now() where id=p_engine;
    return 'invalid';
  end if;
  if c.device is null then update engine_coupons set device=p_device, used_at=now() where code=c.code; return 'ok'; end if;
  return case when c.device=p_device then 'ok' else 'used' end;
end $$;
create or replace function my_engines(p_device text) returns jsonb language sql security definer set search_path=public as
$$ select to_jsonb(l.allowed_engines) from devices d join licenses l on l.id=d.license_id where d.device=p_device $$;
create or replace function report_engine(p_device text, p_engine text, p_state text) returns void language sql security definer set search_path=public as
$$ update devices set engine_status = engine_status || jsonb_build_object(p_engine, jsonb_build_object('s',p_state,'at',now())), last_seen=now()
   where device=p_device and p_engine in('ai','text','image','lora','tts','motion') and p_state in('ok','loading','error') $$;
-- 시리얼 하나에는 PC 한 대만. 이미 등록된 PC는 그대로 사용합니다.
create or replace function checkin(p_device text, p_key text default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb; s settings; lid uuid;
begin
  if coalesce(p_key,'')<>'' then
    select id into lid from licenses where key=upper(p_key) for update;
    if exists(select 1 from devices where license_id=lid and device<>p_device)
       and not exists(select 1 from devices where license_id=lid and device=p_device) then
      return jsonb_build_object('error','PC 대수 초과'); end if;
  end if;
  r := checkin_base(p_device,p_key);
  if r ? 'error' then return r; end if;
  select * into s from settings;
  return r || jsonb_build_object('offline_days',s.offline_days,
    'notice', concat_ws(' · ', case when s.notice_on then nullif(s.notice,'') end,
      (select nullif(l.notice,'') from devices d join licenses l on l.id=d.license_id where d.device=p_device)));
end $$;
