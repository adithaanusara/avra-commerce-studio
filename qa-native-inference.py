"""Run actual sample files through the bundled Pose Landmarker model on CPU.

Native inference is an additional integration check, not a mobile-browser test.
Requires mediapipe==0.10.21, numpy and pillow in an isolated Python 3.12 env.
"""
import argparse
import json
from pathlib import Path
from time import perf_counter

import mediapipe as mp
import numpy as np
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('--front', required=True, type=Path)
parser.add_argument('--side', required=True, type=Path)
parser.add_argument('--max-side', type=int, default=768)
parser.add_argument('--model', type=Path, default=Path('dist/vendor/pose_landmarker_lite.task'))
parser.add_argument('--output', type=Path, default=Path('qa-output/native'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
options = mp.tasks.vision.PoseLandmarkerOptions(
    base_options=mp.tasks.BaseOptions(model_asset_path=str(args.model), delegate=mp.tasks.BaseOptions.Delegate.CPU),
    running_mode=mp.tasks.vision.RunningMode.IMAGE,
    num_poses=2,
    output_segmentation_masks=True,
    min_pose_detection_confidence=0.5,
    min_pose_presence_confidence=0.5,
)
with mp.tasks.vision.PoseLandmarker.create_from_options(options) as model:
    for view, filename in [('front', args.front), ('side', args.side)]:
        image = Image.open(filename).convert('RGB')
        scale = min(1, args.max_side / max(image.size))
        image = image.resize((round(image.width * scale), round(image.height * scale)))
        pixels = np.asarray(image)
        start = perf_counter()
        result = model.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=pixels))
        elapsed = (perf_counter() - start) * 1000
        assert len(result.pose_landmarks) == 1, f'{view}: expected one person'
        assert result.segmentation_masks, f'{view}: missing mask'
        mask = result.segmentation_masks[0].numpy_view().copy()
        height, width = mask.shape
        mask.astype('<f4').tofile(args.output / f'{view}-mask.f32')
        Image.fromarray((np.clip(mask, 0, 1) * 255).astype('uint8')).save(args.output / f'{view}-mask.png')
        landmarks = [[{'x': p.x, 'y': p.y, 'visibility': p.visibility} for p in person] for person in result.pose_landmarks]
        metadata = {'width': width, 'height': height, 'landmarks': landmarks,
                    'milliseconds': elapsed, 'min': float(mask.min()), 'max': float(mask.max()),
                    'foregroundPixels': int(np.count_nonzero(mask > 0.5))}
        (args.output / f'{view}.json').write_text(json.dumps(metadata))
        print(json.dumps({'view': view, **{k: v for k, v in metadata.items() if k != 'landmarks'}}))
