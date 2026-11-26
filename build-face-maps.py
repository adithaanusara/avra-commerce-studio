"""Bake photo-to-head UV lookup maps from the actual generic head references.

Requires numpy, scipy and Pillow. References are detected on qa-render-human.py
frontal head renders, not on a person's photos. No user image is bundled.
"""
import json
from pathlib import Path
import numpy as np
from scipy.spatial import Delaunay,ConvexHull
from scipy.ndimage import distance_transform_edt
from PIL import Image,ImageDraw
root=Path('dist/assets/human');meta=json.loads((root/'human.json').read_text());binary=(root/'human.bin').read_bytes();part=meta['parts'][0];size=2048
def read(entry):return np.frombuffer(binary,dtype=np.dtype(entry['type']),count=entry['length'],offset=entry['offset'])
uv=read(part['uv']).reshape(-1,2)
for sex in ['female','male']:
 reference=json.loads(Path(f'source-assets/face-reference/{sex}.json').read_text());landmarks=np.array([[p['x']*780,p['y']*1120]for p in reference['landmarks'][0][:468]])
 triangulation=Delaunay(landmarks);v=read(part[sex]).reshape(-1,3);index=read(part[sex+'Index']).reshape(-1,3)
 screen=np.c_[v[:,0]*(1120/.46)+390,1078-(v[:,1]-1.34)*(1120/.46)]
 polygon=Image.new('L',(780,1120));hull=landmarks[ConvexHull(landmarks).vertices];ImageDraw.Draw(polygon).polygon([tuple(p)for p in hull],fill=255)
 distance=distance_transform_edt(np.array(polygon)>0);feather=np.clip(distance/22,0,1)
 pixels=[];ids=[];weights=[];alphas=[]
 for tri in index:
  points=v[tri];normal=np.cross(points[1]-points[0],points[2]-points[0])
  if points[:,1].max()<1.46 or normal[2]<=0:continue
  projected=screen[tri];a,b,c=uv[tri]*[size-1,-size+1]+[0,size-1]
  lo=np.maximum(np.floor(np.minimum(np.minimum(a,b),c)).astype(int),0);hi=np.minimum(np.ceil(np.maximum(np.maximum(a,b),c)).astype(int),size-1)
  x0,y0=lo;x1,y1=hi
  if x1<x0 or y1<y0:continue
  den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
  if abs(den)<1e-9:continue
  yy,xx=np.mgrid[y0:y1+1,x0:x1+1];u=((b[1]-c[1])*(xx+.5-c[0])+(c[0]-b[0])*(yy+.5-c[1]))/den;w=((c[1]-a[1])*(xx+.5-c[0])+(a[0]-c[0])*(yy+.5-c[1]))/den;t=1-u-w
  valid=(u>=-1e-5)&(w>=-1e-5)&(t>=-1e-5);query=u[:,:,None]*projected[0]+w[:,:,None]*projected[1]+t[:,:,None]*projected[2]
  xy=query.reshape(-1,2);simplex=triangulation.find_simplex(xy);valid=valid.ravel()&(simplex>=0)&(xy[:,0]>=0)&(xy[:,0]<780)&(xy[:,1]>=0)&(xy[:,1]<1120)
  at=np.where(valid)[0]
  if not len(at):continue
  q=xy[at];alpha=feather[q[:,1].astype(int),q[:,0].astype(int)];keep=alpha>.015;at=at[keep];q=q[keep];alpha=alpha[keep];s=simplex[at]
  if not len(at):continue
  bary=np.einsum('ijk,ik->ij',triangulation.transform[s,:2],q-triangulation.transform[s,2]);pixels.extend((yy.ravel()[at]*size+xx.ravel()[at]).tolist());ids.extend(s.tolist());weights.extend(np.clip(np.rint(bary*65535),0,65535).astype('uint16').tolist());alphas.extend((alpha*255).astype('uint8').tolist())
 chunks=[];offset=0;desc={'size':size,'count':len(pixels),'reference':reference['landmarks'][0],'feature':'approximate portrait appearance','triangles':triangulation.simplices.tolist()}
 for name,values,dtype in [('pixels',pixels,'uint32'),('ids',ids,'uint16'),('weights',weights,'uint16'),('alpha',alphas,'uint8')]:
  pad=(-offset)%4;chunks.append(bytes(pad));offset+=pad;arr=np.array(values,dtype=dtype).ravel();desc[name]={'offset':offset,'length':len(arr),'type':dtype};chunks.append(arr.tobytes());offset+=arr.nbytes
 (root/f'face-{sex}.bin').write_bytes(b''.join(chunks));(root/f'face-{sex}.json').write_text(json.dumps(desc,separators=(',',':')))
 print(sex,len(pixels),offset)
