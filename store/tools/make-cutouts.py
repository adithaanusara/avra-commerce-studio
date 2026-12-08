#!/usr/bin/env python3
"""Make transparent cut-outs for the "Shop the look" section.

For each photo this writes two transparent WebPs into OUT_DIR:
  <name>-model.webp    the whole person (stands on the look stage)
  <name>-garment.webp  only the clothes (hangs on the rail and drops into the bag)

Needs: pip install "rembg[cpu]" pillow numpy scipy   (first run downloads the AI models, ~350 MB)
Usage: python3 tools/make-cutouts.py OUT_DIR photo1.jpg [photo2.webp ...]
Then upload the files in Admin -> Settings -> Sale lookbook. Check each result: busy backgrounds,
chairs or hair the same colour as the dress can need a manual touch-up.
"""
import os
import sys

import numpy as np
from PIL import Image
from rembg import new_session, remove
from scipy import ndimage


def trim(im, pad=8):
    box = im.getchannel('A').point(lambda a: 255 if a > 12 else 0).getbbox()
    if not box:
        return None
    l, t, r, b = box
    return im.crop((max(0, l - pad), max(0, t - pad), min(im.width, r + pad), min(im.height, b + pad)))


def fit(im, max_h):
    return im if im.height <= max_h else im.resize((round(im.width * max_h / im.height), max_h), Image.LANCZOS)


def largest(mask):
    lab, n = ndimage.label(mask)
    if n <= 1:
        return mask
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    keep = 1 + int(np.argmax(sizes))
    # Keep the main piece plus any part at least 15% of its size (e.g. a separate skirt).
    return np.isin(lab, [i + 1 for i, s in enumerate(sizes) if i + 1 == keep or s > 0.15 * sizes.max()])


def garment_mask(src, person_alpha, cloth):
    stacked = np.array(remove(src, session=cloth, only_mask=True).convert('L'))
    h, w = src.height, src.width
    cloth_m = np.zeros((h, w), dtype=np.uint8)
    for k in range(stacked.shape[0] // h):  # upper / lower / full-body masks, stacked vertically
        cloth_m = np.maximum(cloth_m, stacked[k * h:(k + 1) * h, :w])
    m = cloth_m > 110
    r = max(3, w // 160)
    m = ndimage.binary_closing(m, structure=np.ones((r, r)), iterations=2)
    m = ndimage.binary_fill_holes(m)
    m = largest(ndimage.binary_opening(m, structure=np.ones((3, 3))))
    # Soft edge from the person cut-out, limited to the cleaned clothing area.
    soft = ndimage.gaussian_filter(m.astype(np.float32), 1.2)
    return Image.fromarray((np.minimum(soft, person_alpha / 255.0) * 255).astype(np.uint8))


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    out_dir, photos = sys.argv[1], sys.argv[2:]
    os.makedirs(out_dir, exist_ok=True)
    person = new_session('isnet-general-use')
    cloth = new_session('u2net_cloth_seg')
    for path in photos:
        name = os.path.splitext(os.path.basename(path))[0]
        src = Image.open(path).convert('RGB')
        cut = remove(src, session=person, post_process_mask=True).convert('RGBA')
        model = trim(cut)
        if model:
            fit(model, 1600).save(os.path.join(out_dir, f'{name}-model.webp'), 'WEBP', quality=90, method=6)
        garment = src.convert('RGBA')
        garment.putalpha(garment_mask(src, np.array(cut.getchannel('A'), dtype=np.float32), cloth))
        garment = trim(garment)
        if garment:
            fit(garment, 1100).save(os.path.join(out_dir, f'{name}-garment.webp'), 'WEBP', quality=90, method=6)
        print('done', name, model.size if model else None, garment.size if garment else None)


if __name__ == '__main__':
    main()
