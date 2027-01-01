-- v6 다음에 실행: 기본 브랜드 배너 3종
create or replace function default_banners() returns jsonb language sql immutable as $$ select jsonb_build_array(
 jsonb_build_object('preset','toonpro','image','','link','','on',true,'title','상상을 현실로 그리는 AI 웹툰·애니메이션 스튜디오, ToonPro','sub','작가 화풍 AI 학습부터 100장 무인 일괄 마감·모션 전이까지 완벽한 창작 파트너'),
 jsonb_build_object('preset','balgum','image','','link','','on',true,'title','창작과 현장의 내일을 밝히는 소프트웨어, 스튜디오 밝음 (Studio Balgum)','sub','누구나 쉽고 강력하게 쓰는 차세대 AI·업무 자동화 솔루션을 만듭니다'),
 jsonb_build_object('preset','scrap','image','','link','','on',true,'title','자원순환·고물상 스마트 계근 통합 솔루션, ScrapPro','sub','음성 자동 입력, 차량 계근, 모바일·관제실 실시간 연동까지 현장에 딱 맞춘 스마트 시스템')) $$;
-- 아직 등록한 배너가 없을 때만 채우고 켭니다.
update settings set banner = banner || jsonb_build_object('enabled',true,'items',default_banners()) where id=1 and jsonb_array_length(banner->'items')=0;
