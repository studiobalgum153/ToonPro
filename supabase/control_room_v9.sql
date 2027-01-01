-- v8 다음에 실행. 기존 데이터는 지우지 않습니다.
create or replace function verify_engine_code(p_engine text, p_code text, p_device text) returns text language plpgsql security definer set search_path=public as $$
declare r text;
begin
  r := redeem_code(p_engine,p_code,p_device);
  if r='ok' then -- 이 PC의 시리얼에 권한을 표시합니다.
    update licenses l set allowed_engines=array_append(coalesce(l.allowed_engines,array['ai','text','image','tts']),p_engine)
      from devices d where d.device=p_device and d.license_id=l.id
      and not (p_engine=any(coalesce(l.allowed_engines,array['ai','text','image','tts'])));
  end if;
  return r;
end $$;
create or replace function heartbeat(p_device text, p_status jsonb) returns void language sql security definer set search_path=public as $$
  update devices set last_seen=now(), engine_status = engine_status || coalesce((
    select jsonb_object_agg(k, jsonb_build_object('s',v->>'status','m',left(coalesce(v->>'error_message',''),200),'at',now()))
    from jsonb_each(p_status) t(k,v) where k in('ai','text','image','lora','tts','motion') and v->>'status' in('granted','active','error')),'{}')
  where device=p_device $$;
