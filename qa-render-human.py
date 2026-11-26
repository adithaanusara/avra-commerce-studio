"""CPU rasterizer for asset QA. Does not control or screenshot a browser."""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter

p=argparse.ArgumentParser();p.add_argument('input',type=Path);p.add_argument('output',type=Path);p.add_argument('--angle',type=float,default=0);p.add_argument('--face',action='store_true');args=p.parse_args()
data=json.loads(args.input.read_text());W,H=780,1120;scale=H/(.46 if args.face else 1.96);base_y=1.34 if args.face else 0;angle=np.deg2rad(args.angle)
R=np.array([[np.cos(angle),0,np.sin(angle)],[0,1,0],[-np.sin(angle),0,np.cos(angle)]])
image=np.zeros((H,W,3),np.float32)
for y in range(H):image[y,:,:]=np.array([242,240,247])*(.96+.04*(1-y/H))
depth=np.full((H,W),-1e9);light=np.array([-.5,.65,1.]);light/=np.linalg.norm(light)
for part in data['parts']:
 v=np.array(part['position']).reshape(-1,3)@R.T;uv=np.array(part['uv']).reshape(-1,2);tri=np.array(part['index']).reshape(-1,3)
 screen=np.c_[v[:,0]*scale+W/2,H-42-(v[:,1]-base_y)*scale,v[:,2]]
 face_n=np.cross(v[tri[:,1]]-v[tri[:,0]],v[tri[:,2]]-v[tri[:,0]]);normal=np.zeros_like(v)
 for k in range(3):np.add.at(normal,tri[:,k],face_n)
 normal/=np.maximum(np.linalg.norm(normal,axis=1)[:,None],1e-10)
 texture=np.asarray(Image.open(Path('dist/assets/human')/part['texture']).convert('RGBA'))/255
 th,tw=texture.shape[:2];solid=part['name']=='body'
 for fi,ids in enumerate(tri):
  if solid and face_n[fi,2]<=0:continue
  a,b,c=screen[ids];x0=max(0,int(np.floor(min(a[0],b[0],c[0]))));x1=min(W-1,int(np.ceil(max(a[0],b[0],c[0]))));y0=max(0,int(np.floor(min(a[1],b[1],c[1]))));y1=min(H-1,int(np.ceil(max(a[1],b[1],c[1]))))
  if x1<x0 or y1<y0:continue
  denominator=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
  if abs(denominator)<1e-9:continue
  yy,xx=np.mgrid[y0:y1+1,x0:x1+1];px=xx+.5;py=yy+.5
  u=((b[1]-c[1])*(px-c[0])+(c[0]-b[0])*(py-c[1]))/denominator
  w=((c[1]-a[1])*(px-c[0])+(a[0]-c[0])*(py-c[1]))/denominator;t=1-u-w;z=u*a[2]+w*b[2]+t*c[2]
  valid=(u>=-1e-5)&(w>=-1e-5)&(t>=-1e-5)&(z>depth[y0:y1+1,x0:x1+1])
  if not valid.any():continue
  U=u*uv[ids[0],0]+w*uv[ids[1],0]+t*uv[ids[2],0];V=u*uv[ids[0],1]+w*uv[ids[1],1]+t*uv[ids[2],1]
  color=texture[np.clip(((1-V)*(th-1)).astype(int),0,th-1),np.clip((U*(tw-1)).astype(int),0,tw-1)].copy()
  if solid and fi*3>=part['skinCount']:color[:,:,:3]=np.array([.055,.065,.085]);color[:,:,3]=1
  valid&=color[:,:,3]>=.38
  n=u[:,:,None]*normal[ids[0]]+w[:,:,None]*normal[ids[1]]+t[:,:,None]*normal[ids[2]];n/=np.maximum(np.linalg.norm(n,axis=2)[:,:,None],1e-8)
  diffuse=n@light
  if not solid:diffuse=np.abs(diffuse)
  shade=.58+.44*np.maximum(diffuse,0);rgb=np.clip(color[:,:,:3]*shade[:,:,None]*255,0,255)
  view=image[y0:y1+1,x0:x1+1];view[valid]=rgb[valid];depth[y0:y1+1,x0:x1+1][valid]=z[valid]
out=Image.fromarray(image.astype('uint8'));args.output.parent.mkdir(parents=True,exist_ok=True);out.save(args.output);print(args.output)
