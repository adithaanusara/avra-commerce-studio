"""Prepare CC0 frock meshes, keeping the skirt independent of leg skinning."""
from pathlib import Path
import json
import numpy as np
source=Path('build-human-assets.py').read_text().split('for source,filename,size in textures:')[0]
ns={'__name__':'__asset_builder__'};exec(compile(source,'build-human-assets.py','exec'),ns)
ns['buffers']=[];ns['offset']=0;ns['metadata']['parts']=[]
for name,folder,objname in [('shift','toigo_shift_dress','dress_shift')]:
 root=Path('source-assets/garments')/folder
 v,uv,faces,texfaces=ns['obj'](root/(objname+'.obj'))
 positions,weights=ns['proxy'](root/(folder+'.mhclo'),len(v))
 # Skirts surround both legs. Leg transforms would split and pinch the hem.
 low=np.logical_or.reduce([positions[sex][:,1]<ns['metadata']['models'][sex]['levels']['waist']+.04 for sex in positions])
 weights[low]=0;weights[low,0]=1
 ns['add_part'](name,positions,uv,faces,texfaces,weights,'photo',True)
 part=ns['metadata']['parts'][-1];part['reference']={};part['bases']={}
 for sex,p in positions.items():
  levels=ns['metadata']['models'][sex]['levels'];hem=float(p[:,1].min());top=float(p[:,1].max())
  def section(y):
   points=[]
   for face in faces:
    for a,b in zip(face,face[1:]+face[:1]):
     if (p[a,1]<=y<p[b,1])or(p[b,1]<=y<p[a,1]):points.append((p[a]+(p[b]-p[a])*(y-p[a,1])/(p[b,1]-p[a,1]))[[0,2]])
   return ns['convex_perimeter'](np.array(points))if len(points)>3 else ns['metadata']['models'][sex]['base']['hip']
  sections=[[float(y),section(y)]for y in np.linspace(hem+.008,levels['chest'],48)]
  # Uneven folded hems only intersect part of the rim at the very bottom.
  # Use the complete nearby rim section instead of an unstable tiny perimeter.
  rim=max(c for y,c in sections if y<hem+.09)
  for row in sections:
   if row[0]<hem+.06:row[1]=rim
  part['reference'][sex]={'top':top,'hem':hem,'shoulder':levels['shoulder'],'sections':sections}
  part['bases'][sex]={**ns['metadata']['models'][sex]['base'],'chest':section(levels['chest']),'waist':section(levels['waist']),'hip':section(levels['hip'])}
  print(name,sex,len(v),part['count'],top,hem,part['bases'][sex])
out=Path('dist/assets/garments');(out/'dresses.bin').write_bytes(b''.join(ns['buffers']));(out/'dresses.json').write_text(json.dumps(ns['metadata'],separators=(',',':')))
print('dress bytes',ns['offset'])
