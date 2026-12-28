"""pip install pillow psd-tools"""
import sys, io, zipfile, pathlib
import xml.etree.ElementTree as ET
from urllib.parse import quote, unquote
from PIL import Image, TiffImagePlugin

def export(out, src):
    files = sorted(pathlib.Path(src).glob('*.png'), key=lambda p: int(p.stem.split('_')[0]))
    layers = [(p.stem.split('_', 1)[1], Image.open(p).convert('RGBA')) for p in files]
    flat = Image.new('RGBA', layers[0][1].size, 'white')
    for _, im in layers: flat.alpha_composite(im)
    ext = pathlib.Path(out).suffix.lower()
    if ext == '.ora':
        root = ET.Element('image', version='0.0.3', w=str(flat.width), h=str(flat.height))
        stack = ET.SubElement(root, 'stack')
        with zipfile.ZipFile(out, 'w') as z:
            z.writestr('mimetype', 'image/openraster')
            def put(path, im):
                b = io.BytesIO(); im.save(b, 'PNG'); z.writestr(path, b.getvalue())
            for i, (name, im) in reversed(list(enumerate(layers))):  # ORA는 위 레이어가 먼저
                put(f'data/{i}.png', im); ET.SubElement(stack, 'layer', name=name, src=f'data/{i}.png')
            z.writestr('stack.xml', ET.tostring(root, encoding='utf-8'))
            put('mergedimage.png', flat)
            thumb = flat.copy(); thumb.thumbnail((256, 256)); put('Thumbnails/thumbnail.png', thumb)
    elif ext in ('.tif', '.tiff'):  # 페이지 = 레이어, 페이지 이름 태그(285)
        pages = []
        for name, im in layers:
            info = TiffImagePlugin.ImageFileDirectory_v2(); info[285] = quote(name)  # 태그는 ASCII만 저장되므로 한글 이름은 인코딩
            im.encoderinfo = {'tiffinfo': info}; pages.append(im)
        pages[0].save(out, save_all=True, append_images=pages[1:], tiffinfo=pages[0].encoderinfo['tiffinfo'])
    else:
        (flat.convert('RGB') if ext in ('.jpg', '.jpeg', '.bmp') else flat).save(out)

def load(path):  # [(이름, 이미지)] 아래→위
    ext = pathlib.Path(path).suffix.lower()
    if ext in ('.psd', '.psb'):
        from psd_tools import PSDImage
        psd = PSDImage.open(path)
        return [(l.name, l.composite(viewport=psd.viewbox)) for l in psd]
    if ext == '.ora':
        with zipfile.ZipFile(path) as z:
            root = ET.fromstring(z.read('stack.xml'))
            out = []
            for l in reversed(list(root.iter('layer'))):
                canvas = Image.new('RGBA', (int(root.get('w')), int(root.get('h'))))
                canvas.paste(Image.open(io.BytesIO(z.read(l.get('src')))).convert('RGBA'), (int(l.get('x', 0)), int(l.get('y', 0))))
                out.append((l.get('name'), canvas))
            return out
    im = Image.open(path); out = []
    for i in range(getattr(im, 'n_frames', 1)):
        im.seek(i); name = unquote(getattr(im, 'tag_v2', {}).get(285, '') or '') or f'이미지{i+1}'
        out.append((name, im.convert('RGBA')))
    return out

if __name__ == '__main__':
    cmd, a, b = sys.argv[1:4]
    if cmd == 'export': export(a, b)
    else:
        for i, (name, im) in enumerate(load(a)):
            safe = ''.join(c for c in name if c not in '\\/:*?"<>|')
            im.save(pathlib.Path(b) / f'{i}_{safe}.png')
