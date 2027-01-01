-- v5 다음에 실행: 기본 3대 엔진 추가와 전체 상태 조회
insert into engines(id,name,enabled,locked) values('text','글 엔진',true,false),('image','그림 엔진',true,false),('audio','사운드 엔진',true,false) on conflict (id) do nothing;
create or replace function engine_states() returns json language sql security definer set search_path=public as
$$ select coalesce(json_object_agg(id, case when not enabled then 'hidden' when locked then 'locked' else 'open' end),'{}') from engines $$;
grant execute on function engine_states() to anon, authenticated;
