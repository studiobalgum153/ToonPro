-- v7 다음에 실행: 엔진 마스터 목록, 사용자별 허용 엔진, PC 엔진 상태 보고
create table if not exists hub_engines(id text primary key check(id ~ '^[a-z0-9_-]{2,30}$'), name text not null,
  url text not null default '', ok boolean, tested_at timestamptz, sort int not null default 100);
alter table hub_engines enable row level security;
create policy a on hub_engines for all using(is_admin()) with check(is_admin());
insert into hub_engines(id,name,url,sort) values
 ('online','온라인AI','',1),('text','글 엔진','http://127.0.0.1:11434',2),('image','그림 엔진','http://127.0.0.1:8188',3),
 ('lora','작가화풍 LoRA','',4),('audio','소리 TTS','http://127.0.0.1:9880',5),('motion','애니 엔진','',6) on conflict do nothing;
-- engines 가 null 이면 '미설정'(기존처럼 전체 허용)
alter table licenses add column if not exists engines text[];
alter table licenses add column if not exists plan text;
alter table licenses add column if not exists prev_kind text;
alter table devices add column if not exists status jsonb not null default '{}';
alter table devices add column if not exists status_at timestamptz;
create table if not exists engine_logs(id bigint generated always as identity primary key,
  device text not null references devices on delete cascade, at timestamptz not null default now(), status jsonb not null);
alter table engine_logs enable row level security;
create policy a on engine_logs for all using(is_admin()) with check(is_admin());
create or replace function report_status(p_device text, p_status jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare d devices; l licenses; clean jsonb;
begin
  select * into d from devices where device=p_device for update;
  if d.device is null then return jsonb_build_object('engines',null); end if;
  select coalesce(jsonb_object_agg(key,value),'{}') into clean from jsonb_each_text(p_status)
    where key in('online','text','image','lora','audio','motion') and value in('ready','loading','error');
  if clean is distinct from d.status then
    insert into engine_logs(device,status) values(p_device,clean);
    delete from engine_logs where device=p_device and id not in(select id from engine_logs where device=p_device order by id desc limit 20);
  end if;
  update devices set status=clean, status_at=now(), last_seen=now() where device=p_device;
  select * into l from licenses where id=d.license_id;
  if l.id is null then return jsonb_build_object('engines',null); end if;
  if l.kind='blocked' or (l.kind<>'lifetime' and coalesce(l.ends<current_date,false)) then return jsonb_build_object('engines','[]'::jsonb); end if;
  return jsonb_build_object('engines',to_jsonb(l.engines));
end $$;
grant execute on function report_status(text,jsonb) to anon, authenticated;
