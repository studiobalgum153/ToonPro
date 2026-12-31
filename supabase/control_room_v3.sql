-- 기본 다운로드 주소 채우기. 이미 저장한 항목은 덮어쓰지 않습니다.
update settings set manifest = jsonb_build_object(
 'sherpa-onnx', jsonb_build_object('url','https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.3/sherpa-onnx-v2.0.3-win-x64-shared-MT-Release.tar.bz2','version','2.0.3','required',true),
 'sherpa-ko', jsonb_build_object('url','https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-korean-2024-06-16.tar.bz2','version','2024-06-16','required',true),
 'ffmpeg', jsonb_build_object('url','https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip','version','release','required',true)
) || manifest where id=1;
