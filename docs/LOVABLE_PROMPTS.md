# 러버블 3단계 프롬프트 (v2, 순서대로)
## 1. 화면
웹툰·만화 제작 도구 "프로젝트 웹툰"의 UI를 만들어줘. 샘플 데이터만 쓰고 DB·로그인은 제외. 한국어, 데스크톱 우선, 회색 작업대 + 파란 포인트.
- 좌 완성 미리보기 / 우 편집. 분할선, 패널 위치 변경, 한쪽 보기, 콘티 플로팅, 작업 환경 저장
- 6단계 바(스토리, 콘티, 데생, 펜터치, 채색, 대사·효과): 시작·도착 선택, 직행 버튼
- 스토리(단편·장편, 장르, 유형, 반전 횟수·위치, 컷 수), 콘티(연출 스타일, 직접 수정)
- 원고 규격(페이지, 세로 스크롤, 가로, 직접 입력: 크기·DPI·여백)
- 라이브러리(캐릭터, 복장, 아이템, 배경, 효과), 컷 조감도
- AI 도킹 패널: ChatGPT, Claude, Midjourney를 새 창으로 여는 버튼과 결과 붙여넣기 영역. iframe과 API 키는 쓰지 마.
## 2. DB
디자인은 유지하고 Lovable Cloud로 이메일 로그인, DB, 비공개 저장소를 연결해줘.
테이블: projects, page_formats, episodes, scenes, cuts, layer_nodes(cut_id, parent_id, kind, name, character_id, order_index, visible, locked, opacity, blend_mode), characters, outfits, items, cut_cast, backgrounds, effects, cut_effects, workspace_presets, shortcut_maps.
모든 테이블에 소유자 기준 RLS. 이미지는 기본적으로 IndexedDB에 두고 동기화를 켠 경우만 업로드. 샘플 데이터를 실제 저장·조회로 바꿔줘.
## 3. 편집 기능
화면과 DB는 유지하고 추가해줘.
- 선택한 장면만 편집. 컷 > 대상(캐릭터별, 배경, 대사, 효과) > 부위 > 선화·밑색·명암. 부위는 추가·삭제·순서·그룹 자유, 캐릭터별 템플릿
- 필압, 손떨림 보정, 브러시, 지우개, 올가미, 채우기, 블렌딩 모드, 색보정, 말풍선·대사, 실행취소
- 포토샵/클립스튜디오 단축키 프리셋 선택과 직접 변경(event.code)
- 선으로 컷 분할, 저장된 테두리 굵기·모양·색 적용
- 캐릭터1~3 슬롯 연결, 복장·아이템 교체, 장면 배경 일괄 지정과 컷별 수정, 조감도 다중 선택 효과 일괄 적용
- PNG·JPG·WebP 입출력, ag-psd로 PSD·PSB 레이어 유지
- 직행 자동화는 AIProvider 인터페이스와 가짜 응답으로 구현
