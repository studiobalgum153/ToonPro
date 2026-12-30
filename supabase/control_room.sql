create table admins(user_id uuid primary key references auth.users);
create table settings(id int primary key default 1 check(id=1), trial_days int not null default 7, notice text not null default '', manifest jsonb not null default '{}');
insert into settings default values;
create table licenses(id uuid primary key default gen_random_uuid(),
  key text unique not null default upper(replace(gen_random_uuid()::text,'-','')),
  owner text not null default '', region text not null default '',
  kind text not null default 'trial' check(kind in('trial','period','lifetime','blocked')),
  starts date not null default current_date, ends date, max_devices int not null default 1, notice text not null default '');
create table devices(device text primary key, license_id uuid references licenses on delete set null, last_seen timestamptz not null default now());
alter table admins enable row level security;
alter table settings enable row level security;
alter table licenses enable row level security;
alter table devices enable row level security;
create function is_admin() returns boolean language sql security definer set search_path=public as $$ select exists(select 1 from admins where user_id=auth.uid()) $$;
create policy a on settings for all using(is_admin()) with check(is_admin());
create policy a on licenses for all using(is_admin()) with check(is_admin());
create policy a on devices for all using(is_admin()) with check(is_admin());
create function get_manifest() returns jsonb language sql security definer set search_path=public as $$ select manifest from settings $$;
create function checkin(p_device text, p_key text default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare d devices; l licenses; s settings;
begin
  if length(p_device)<>36 then return jsonb_build_object('error','bad device'); end if;
  select * into s from settings;
  if coalesce(p_key,'')<>'' then
    select * into l from licenses where key=upper(p_key) for update;
    if l.id is null then return jsonb_build_object('error','없는 시리얼'); end if;
    if (select count(*) from devices where license_id=l.id and device<>p_device)>=l.max_devices then return jsonb_build_object('error','PC 대수 초과'); end if;
    insert into devices values(p_device,l.id,now()) on conflict(device) do update set license_id=l.id;
  end if;
  select * into d from devices where device=p_device;
  if d.device is null then
    insert into licenses(ends) values(current_date+s.trial_days-1) returning * into l;
    insert into devices values(p_device,l.id,now()) returning * into d;
  end if;
  update devices set last_seen=now() where device=p_device;
  select * into l from licenses where id=d.license_id;
  return jsonb_build_object('kind',coalesce(l.kind,'released'),
    'allowed', coalesce(l.kind='lifetime' or (l.kind in('trial','period') and current_date between l.starts and l.ends),false),
    'until', case when l.kind='lifetime' then null else (extract(epoch from (l.ends+1)::timestamp)*1000)::bigint end,
    'notice', concat_ws(E'\n',nullif(s.notice,''),nullif(l.notice,'')));
end $$;
