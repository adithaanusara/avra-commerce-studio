"""Prepare CC0 shirt geometry and fitting weights. No user photos are bundled."""
from pathlib import Path
import json
import numpy as np
source=Path('build-human-assets.py').read_text();source=source[:source.index('for source,filename,size in textures:')]
ns={'__name__':'__asset_builder__'};exec(compile(source,'build-human-assets.py','exec'),ns)
ns['buffers']=[];ns['offset']=0;ns['metadata']['parts']=[]
styles=[('crew','toigo_basic_tucked_t-shirt','t_shirt_basic_tucked'),('polo','namuhekam_male_polo_shirt','Polo_t-shirt'),('long','toigo_fisherman_sweater','sweater_fisherman')]
for name,folder,objname in styles:
 root=Path('source-assets/garments')/folder;v,uv,faces,texfaces=ns['obj'](root/(objname+'.obj'));positions,weights=ns['proxy'](root/(folder+'.mhclo'),len(v));ns['add_part'](name,positions,uv,faces,texfaces,weights,'photo',True)
 part=ns['metadata']['parts'][-1];part['reference']={};part['bases']={}
 for sex,p in positions.items():
  shoulder=ns['metadata']['models'][sex]['levels']['shoulder'];torso=(weights[:,0]>.7)&(p[:,1]<shoulder-.04)&(p[:,1]>shoulder-.3)
  def section(y):
   points=[]
   for face in faces:
    if weights[face,0].mean()<.4:continue
    for a,b in zip(face,face[1:]+face[:1]):
     if (p[a,1]<=y<p[b,1])or(p[b,1]<=y<p[a,1]):points.append((p[a]+(p[b]-p[a])*(y-p[a,1])/(p[b,1]-p[a,1]))[[0,2]])
   return ns['convex_perimeter'](np.array(points))if len(points)>3 else ns['metadata']['models'][sex]['base']['hip']
  levels=ns['metadata']['models'][sex]['levels'];hem=float(p[weights[:,0]>.65,1].min())
  part['bases'][sex]={**ns['metadata']['models'][sex]['base'],'chest':section(levels['chest']),'waist':section(max(levels['waist'],hem+.03)),'hip':section(max(levels['hip'],hem+.02))}
  width=float(np.quantile(np.abs(p[torso,0]),.95));part['reference'][sex]={'halfWidth':width,'top':float(np.quantile(p[:,1],.995)),'hem':float(p[weights[:,0]>.65,1].min()),'shoulder':shoulder,'sleeve':max(float(((p-np.array(ns['metadata']['models'][sex]['joints']['shoulder.L']))@((np.array(ns['metadata']['models'][sex]['joints']['elbow.L'])-np.array(ns['metadata']['models'][sex]['joints']['shoulder.L']))/np.linalg.norm(np.array(ns['metadata']['models'][sex]['joints']['elbow.L'])-np.array(ns['metadata']['models'][sex]['joints']['shoulder.L']))))[weights[:,2:5].sum(axis=1)>.6].max()),.08)}
out=Path('dist/assets/garments');out.mkdir(parents=True,exist_ok=True)
(out/'shirts.bin').write_bytes(b''.join(ns['buffers']));(out/'shirts.json').write_text(json.dumps(ns['metadata'],separators=(',',':')))
print(json.dumps({'bytes':ns['offset'],'parts':[(p['name'],p['count'],p['reference'])for p in ns['metadata']['parts']]},indent=2))
