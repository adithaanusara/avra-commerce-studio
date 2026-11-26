"""Actual native face inference for reference preparation and QA, not browser QA."""
import argparse,json
from pathlib import Path
import mediapipe as mp
import numpy as np
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('images',nargs='+');p.add_argument('--output',default='qa-output/faces');a=p.parse_args();out=Path(a.output);out.mkdir(parents=True,exist_ok=True)
options=mp.tasks.vision.FaceLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_path='dist/vendor/face_landmarker.task',delegate=mp.tasks.BaseOptions.Delegate.CPU),running_mode=mp.tasks.vision.RunningMode.IMAGE,num_faces=2)
with mp.tasks.vision.FaceLandmarker.create_from_options(options) as task:
 for name in a.images:
  im=Image.open(name).convert('RGB');result=task.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.array(im)))
  data={'width':im.width,'height':im.height,'landmarks':[[{'x':v.x,'y':v.y,'z':v.z}for v in face]for face in result.face_landmarks]}
  dest=out/(Path(name).stem+'.json');dest.write_text(json.dumps(data));print(name,len(result.face_landmarks),dest)
