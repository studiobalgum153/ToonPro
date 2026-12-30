// 모든 불러오기 버튼과 드래그 앤 드롭이 함께 쓰는 파일 처리.
import { toast } from 'sonner';
import { openInNewTab, openTabCount } from './TabBar';
import { readPsdFile } from './files';
import { H, W, sampleDoc, type Doc } from './types';

export const ACCEPT = '.toon,image/*,.png,.jpg,.jpeg,.webp,.psd,.tiff,.tif,.bmp';
export const IMAGE_EVENT = 'tp-image';

/** 이미지·PSD·TIFF를 800×1200 흰 종이에 비율대로 올립니다. */
async function toPage(file: File) {
  const page = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = page.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  const fit = (img: CanvasImageSource, w: number, h: number) => {
    const k = Math.min(W / w, H / h);
    g.drawImage(img, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k);
  };
  if (/\.psd$/i.test(file.name)) {
    for (const item of await readPsdFile(file)) g.drawImage(item.canvas, 0, 0);
  } else if (/\.tiff?$/i.test(file.name)) {
    const UTIF = await import('utif2');
    const data = await file.arrayBuffer();
    const first = UTIF.decode(data)[0]!;
    UTIF.decodeImage(data, first);
    const rgba = new Uint8ClampedArray(UTIF.toRGBA8(first));
    const c = Object.assign(document.createElement('canvas'), { width: first.width, height: first.height });
    c.getContext('2d')!.putImageData(new ImageData(rgba, first.width, first.height), 0, 0);
    fit(c, c.width, c.height);
  } else {
    const img = await createImageBitmap(file);
    fit(img, img.width, img.height);
  }
  return page;
}

async function openToon(file: File) {
  const data = JSON.parse(await file.text()) as { app: string; doc: Doc; images: Record<string, string> };
  if (data.app !== 'toonpro' || !data.doc?.scenes) throw new Error('format');
  const images = await Promise.all(Object.entries(data.images).map(async ([id, url]) => [id, await (await fetch(url)).blob()] as [string, Blob]));
  await openInNewTab(data.doc, images);
}

export async function handleFileLoad(file: File | undefined) {
  if (!file) return;
  if (/\.(toon|toonpro)$/i.test(file.name)) {
    try { await openToon(file); }
    catch { toast.error(`‘${file.name}’은(는) 손상됐거나 ToonPro 작업 파일이 아닙니다.`); }
    return;
  }
  if (!/\.(png|jpe?g|webp|psd|tiff?|bmp|gif)$/i.test(file.name) && !file.type.startsWith('image/')) {
    toast.error(`‘${file.name}’은(는) 열 수 없는 형식입니다. .toon 또는 PNG·JPG·WebP·PSD·TIFF·BMP 파일을 골라 주세요.`);
    return;
  }
  const name = file.name.replace(/\.\w+$/, '');
  try {
    const page = await toPage(file); // 탭을 만들기 전에 먼저 읽어 봅니다.
    if (!openTabCount()) {
      const d = sampleDoc(), scene = d.scenes[0]!;
      await openInNewTab({ ...d, title: name, episode: '1', story: '', scenes: [{ ...scene, name: '장면 1', cuts: [{ ...scene.cuts[0]!, name: '컷 1', bubbles: [] }] }] }, []);
    }
    setTimeout(() => dispatchEvent(new CustomEvent(IMAGE_EVENT, { detail: { page, name } })), 100);
  } catch {
    const kind = name && file.name.split('.').pop()!.toUpperCase();
    toast.error(`‘${file.name}’ ${kind} 파일을 읽지 못했습니다. 파일이 손상됐거나 지원하지 않는 저장 방식입니다.`);
  }
}

/** 화면 어디에 놓아도 같은 방식으로 엽니다. */
export function listenDrop() {
  const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
  const over = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
  const drop = (e: DragEvent) => {
    if (!has(e)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer!.files.length > 1) toast.info('첫 번째 파일만 엽니다.');
    void handleFileLoad(e.dataTransfer!.files[0]);
  };
  addEventListener('dragover', over, true);
  addEventListener('drop', drop, true);
  return () => { removeEventListener('dragover', over, true); removeEventListener('drop', drop, true); };
}
