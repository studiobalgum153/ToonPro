alter table settings add column if not exists notice_on boolean not null default false;
alter table settings add column if not exists offline_days int not null default 14;
alter function checkin(text,text) rename to checkin_base;
revoke execute on function checkin_base(text,text) from public, anon, authenticated;
create function checkin(p_device text, p_key text default null) returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb := checkin_base(p_device,p_key); s settings;
begin
  select * into s from settings;
  if r ? 'error' then return r; end if;
  return r || jsonb_build_object('offline_days',s.offline_days,
    'notice', concat_ws(' · ', case when s.notice_on then nullif(s.notice,'') end,
      (select nullif(l.notice,'') from devices d join licenses l on l.id=d.license_id where d.device=p_device)));
end $$;
