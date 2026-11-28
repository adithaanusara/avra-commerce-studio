"""Prepare CC0 frock meshes, keeping the skirt independent of leg skinning."""
from pathlib import Path
import json
import numpy as np
source=Path('build-human-assets.py').read_text().split('for source,filename,size in textures:')[0]
source=source.replace('        data,faces=subdivide(data,faces);partuv,texfaces=subdivide(partuv,texfaces)',"        data,faces=subdivide(data,faces);partuv,texfaces=subdivide(partuv,texfaces)\n        if name in ('sleeved','tee'):data,faces=subdivide(data,faces);partuv,texfaces=subdivide(partuv,texfaces)")
ns={'__name__':'__asset_builder__'};exec(compile(source,'build-human-assets.py','exec'),ns)
ns['buffers']=[];ns['offset']=0;ns['metadata']['parts']=[]
for name,folder,objname in [('shift','toigo_shift_dress','dress_shift'),('sleeved','namuhekam_male_polo_shirt','Polo_t-shirt'),('tee','toigo_basic_tucked_t-shirt','t_shirt_basic_tucked')]:
 root=Path('source-assets/garments')/folder
 v,uv,faces,texfaces=ns['obj'](root/(objname+'.obj'))
 positions,weights=ns['proxy'](root/(folder+'.mhclo'),len(v))
 # Skirts surround both legs. Leg transforms would split and pinch the hem.
 arm=weights[:,2:8].sum(axis=1)
 low=(arm<.15)&np.logical_or.reduce([positions[sex][:,1]<ns['metadata']['models'][sex]['levels']['waist']+.04 for sex in positions])
 weights[low]=0;weights[low,0]=1
 if name in ('sleeved','tee'):
  # Replace the polo's curved/slit shirt tail with a complete level dress rim.
  edges={}
  for face in faces:
   for a,b in zip(face,face[1:]+face[:1]):
    edge=tuple(sorted((a,b)));edges[edge]=edges.get(edge,0)+1
  boundary=set(i for edge,count in edges.items() if count==1 for i in edge)
  for sex,p in positions.items():
   waist=ns['metadata']['models'][sex]['levels']['waist']
   rim=[i for i in boundary if p[i,1]<waist and weights[i,0]>.8]
   p[rim,1]=min(p[rim,1])
 if name=='tee':
  for sex,p in positions.items():
   lv=ns['metadata']['models'][sex]['levels'];anchor=lv['waist']+.04;oldHem=p[weights[:,0]>.8,1].min();target=lv['hip']-.07
   lower=(p[:,1]<anchor)&(weights[:,0]>.8)
   p[lower,1]=anchor-(anchor-p[lower,1])*(anchor-target)/(anchor-oldHem)
 ns['add_part'](name,positions,uv,faces,texfaces,weights,'photo',True)
 part=ns['metadata']['parts'][-1];part['reference']={};part['bases']={}
 for sex,p in positions.items():
  levels=ns['metadata']['models'][sex]['levels'];hem=float(p[weights[:,0]>.65,1].min());top=float(p[:,1].max()) if name=='shift' else levels['shoulder']+.012
  def section(y):
   points=[]
   for face in faces:
    if weights[face,0].mean()<.5:continue
    for a,b in zip(face,face[1:]+face[:1]):
     if (p[a,1]<=y<p[b,1])or(p[b,1]<=y<p[a,1]):points.append((p[a]+(p[b]-p[a])*(y-p[a,1])/(p[b,1]-p[a,1]))[[0,2]])
   return ns['convex_perimeter'](np.array(points))if len(points)>3 else ns['metadata']['models'][sex]['base']['hip']
  sections=[[float(y),section(y)]for y in np.linspace(hem+.008,levels['chest'],48)]
  # Uneven folded hems only intersect part of the rim at the very bottom.
  # Use the complete nearby rim section instead of an unstable tiny perimeter.
  rim=max(c for y,c in sections if y<hem+.09)
  for row in sections:
   if row[0]<hem+.06:row[1]=rim
  part['reference'][sex]={'top':top,'hem':hem,'shoulder':levels['shoulder'],'sections':sections,'sleeved':name in ('sleeved','tee')}
  part['bases'][sex]={**ns['metadata']['models'][sex]['base'],'chest':section(levels['chest']),'waist':section(levels['waist']),'hip':section(levels['hip'])}
  print(name,sex,len(v),part['count'],top,hem,part['bases'][sex])
out=Path('dist/assets/garments');(out/'dresses.bin').write_bytes(b''.join(ns['buffers']));(out/'dresses.json').write_text(json.dumps(ns['metadata'],separators=(',',':')))
print('dress bytes',ns['offset'])
