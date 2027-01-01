# 원본은 두고 학습용 사본만 생성: 웹툰 통파일 컷 분할 + 리사이징
import sys, os, glob
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out, res, mono = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4] == '1'

def cuts(im):
    w, h = im.size
    if h <= w * 1.8:
        return [im]
    g = np.asarray(im.convert('L'))
    blank = (g.std(axis=1) < 6) & ((g.mean(axis=1) > 240) | (g.mean(axis=1) < 15))
    parts, start = [], None
    for y in range(h + 1):
        ink = y < h and not blank[y]
        if ink and start is None:
            start = y
        elif not ink and start is not None:
            if y - start > w * 0.25:
                n = max(1, round((y - start) / (w * 1.3)))  # 여백 없는 긴 구간은 균등 분할
                step = (y - start) / n
                parts += [im.crop((0, int(start + i * step), w, int(start + (i + 1) * step))) for i in range(n)]
            start = None
    return parts or [im]

# 모든 컷 중 선 밀도가 있는 대표 컷을 원고 전체에서 고르게 최대 150장 선별
def pick(paths, limit=150):
    found = []
    for i, f in enumerate(paths):
        with Image.open(f) as raw:
            im = raw.convert('RGBA')
        im = Image.alpha_composite(Image.new('RGBA', im.size, 'white'), im).convert('RGB')
        for j, c in enumerate(cuts(im)):
            small = np.asarray(c.convert('L').resize((128, 128)), dtype=np.float32)
            found.append((float(np.abs(np.diff(small, axis=1)).mean()), i, j))
    good = [x for x in found if x[0] > 2] or found
    if len(good) > limit:
        good = [max(good[k * len(good) // limit:(k + 1) * len(good) // limit]) for k in range(limit)]
    return {(i, j) for _, i, j in good}

paths = sorted(glob.glob(os.path.join(src, '*')))
chosen = pick(paths)
n = 0
for fi, f in enumerate(paths):
    im = Image.open(f).convert('RGBA')
    im = Image.alpha_composite(Image.new('RGBA', im.size, 'white'), im).convert('RGB')
    for ci, c in enumerate(cuts(im)):
        if (fi, ci) not in chosen:
            continue
        k = min(1, res / (c.width * c.height) ** 0.5)  # 비율 유지, 면적을 학습 해상도에 맞춤
        c = c.resize((max(64, int(c.width * k)), max(64, int(c.height * k))), Image.LANCZOS)
        if mono:
            c = c.convert('L').convert('RGB')
        c.save(os.path.join(out, f'{n}.png'))
        n += 1
print(f'CUTS {n}')
