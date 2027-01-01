-- v5 다음에 실행: 시작 화면 배너 설정과 이미지 저장소
alter table settings add column if not exists banner jsonb not null default '{"enabled":false,"effect":"fade","seconds":5,"items":[]}';
create or replace function get_banner() returns jsonb language sql security definer set search_path=public as $$
  select case when (banner->>'enabled')::boolean then
    jsonb_set(banner,'{items}',coalesce((select jsonb_agg(x order by n) from jsonb_array_elements(banner->'items') with ordinality t(x,n) where (x->>'on')::boolean),'[]'))
  else '{"enabled":false,"items":[]}'::jsonb end from settings where id=1 $$;
insert into storage.buckets(id,name,public) values('banners','banners',true) on conflict do nothing;
create policy banner_admin on storage.objects for all using(bucket_id='banners' and is_admin()) with check(bucket_id='banners' and is_admin());
