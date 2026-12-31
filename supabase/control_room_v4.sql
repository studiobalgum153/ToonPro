-- v3 다음에 실행. 비어 있는 주소만 채우고 직접 저장한 값은 유지합니다.
update settings set manifest = manifest || (
  select jsonb_object_agg(d.id, coalesce(manifest->d.id,'{}') ||
    case when coalesce(manifest->d.id->>'url','')='' then jsonb_build_object('url',d.url,'version','latest') else '{}'::jsonb end)
  from (values
('sevenzip','https://www.7-zip.org/a/7zr.exe'),
('comfyui','https://github.com/Comfy-Org/ComfyUI/releases/latest/download/ComfyUI_windows_portable_nvidia.7z'),
('comfyui_old','https://github.com/Comfy-Org/ComfyUI/releases/latest/download/ComfyUI_windows_portable_nvidia_cu126.7z'),
('ipadapter','https://github.com/cubiq/ComfyUI_IPAdapter_plus/archive/refs/heads/main.zip'),
('ollama','https://ollama.com/download/OllamaSetup.exe'),
('그림 모델','https://huggingface.co/cagliostrolab/animagine-xl-3.1/resolve/main/animagine-xl-3.1.safetensors'),
('윤곽 모델','https://huggingface.co/diffusers/controlnet-canny-sdxl-1.0/resolve/main/diffusion_pytorch_model.fp16.safetensors'),
('화풍 참조 모델','https://huggingface.co/h94/IP-Adapter/resolve/main/sdxl_models/ip-adapter-plus_sdxl_vit-h.safetensors'),
('얼굴 참조 모델','https://huggingface.co/h94/IP-Adapter/resolve/main/sdxl_models/ip-adapter-plus-face_sdxl_vit-h.safetensors'),
('이미지 인식 모델','https://huggingface.co/h94/IP-Adapter/resolve/main/models/image_encoder/model.safetensors')
  ) as d(id,url)
) where id=1;
