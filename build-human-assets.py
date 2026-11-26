"""Build the web avatar from MakeHuman CC0 meshes, morph targets and system assets.

No MakeHuman program code is included. Sources are documented in ASSET-SOURCES.md.
Requires numpy and Pillow. Produces a compact binary bundle plus JSON metadata.
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image
import argparse

parser=argparse.ArgumentParser();parser.add_argument('--geometry-only',action='store_true');args=parser.parse_args()

ROOT=Path('source-assets/makehuman')
SYSTEM=ROOT/'system'
OUT=Path('dist/assets/human');OUT.mkdir(parents=True,exist_ok=True)
REGIONS=14

def obj(path,group=None):
    vertices=[];uv=[];faces=[];texfaces=[];active=''
    for line in path.read_text().splitlines():
        p=line.split()
        if not p:continue
        if p[0]=='v':vertices.append([float(x)for x in p[1:4]])
        elif p[0]=='vt':uv.append([float(x)for x in p[1:3]])
        elif p[0]=='g':active=' '.join(p[1:])
        elif p[0]=='f' and (group is None or active==group):
            terms=[x.split('/')for x in p[1:]]
            faces.append([int(t[0])-1 for t in terms]);texfaces.append([int(t[1])-1 for t in terms])
    return np.array(vertices,dtype=float),np.array(uv,dtype=float),faces,texfaces

base,uv,bodyfaces,bodyuv=obj(ROOT/'base.obj','body')
rig=json.loads((ROOT/'default.mhskel').read_text())

def bone_region(name):
    side=0 if name.endswith('.L')else 1
    if name.startswith('upperarm'):return 2+side*3
    if name.startswith('lowerarm'):return 3+side*3
    if name.startswith(('finger','metacarpal','wrist')):return 4+side*3
    if name.startswith('upperleg'):return 8+side*3
    if name.startswith('lowerleg'):return 9+side*3
    if name.startswith(('foot','toe')):return 10+side*3
    ancestor=name
    while ancestor:
        if ancestor=='head' or ancestor.startswith('neck'):return 1
        ancestor=rig['bones'].get(ancestor,{}).get('parent')
    return 0

weights=np.zeros((len(base),REGIONS))
for bone,entries in json.loads((ROOT/'default_weights.mhw').read_text())['weights'].items():
    region=bone_region(bone)
    for index,value in entries:weights[index,region]+=value
for i,w in enumerate(weights):
    if w.sum()<1e-6:w[1 if base[i,1]>5.8 else 0]=1
weights/=weights.sum(axis=1)[:,None]

def morph(name):
    v=base.copy()
    for filename in [f'{name}.target',f'{name}-weight.target']:
        for line in (ROOT/filename).read_text().splitlines():
            p=line.split()
            if len(p)==4 and p[0].isdigit():v[int(p[0])]+=np.array(p[1:],float)
    return v

bodyused=sorted({i for f in bodyfaces for i in f})
raw={name:morph(name)for name in ['female','male']}
models={};transforms={}
for name,vertices in raw.items():
    floor=float(vertices[bodyused,1].min());scale=1.75/(vertices[bodyused,1].max()-floor)
    transforms[name]=(floor,scale)
    models[name]=vertices.copy()*scale;models[name][:,1]-=floor*scale

def joint(vertices,bone,end='head'):
    return vertices[rig['joints'][rig['bones'][bone][end]]].mean(axis=0)

def convex_perimeter(points):
    p=sorted(set((round(float(x),7),round(float(z),7))for x,z in points))
    def cross(a,b,c):return(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    lower=[]
    for v in p:
        while len(lower)>=2 and cross(lower[-2],lower[-1],v)<=0:lower.pop()
        lower.append(v)
    upper=[]
    for v in reversed(p):
        while len(upper)>=2 and cross(upper[-2],upper[-1],v)<=0:upper.pop()
        upper.append(v)
    hull=np.array(lower[:-1]+upper[:-1]);return float(np.linalg.norm(hull-np.roll(hull,1,axis=0),axis=1).sum())

def section(vertices,y):
    points=[]
    for face in bodyfaces:
        if weights[face,0].mean()<.45:continue
        for a,b in zip(face,face[1:]+face[:1]):
            va,vb=vertices[a],vertices[b]
            if (va[1]<=y<vb[1])or(vb[1]<=y<va[1]):
                p=va+(vb-va)*(y-va[1])/(vb[1]-va[1]);points.append(p[[0,2]])
    return convex_perimeter(points)

metadata={'version':1,'license':'CC0-1.0','source':'MakeHuman Community core assets','models':{},'parts':[]}
for name,vertices in models.items():
    joints={}
    for side in ['L','R']:
        for key,bone in [('shoulder','upperarm01'),('elbow','lowerarm01'),('wrist','wrist'),('hip','upperleg01'),('knee','lowerleg01'),('ankle','foot')]:joints[f'{key}.{side}']=joint(vertices,f'{bone}.{side}').tolist()
    joints['neck']=joint(vertices,'neck01').tolist()
    hip=(np.array(joints['hip.L'])+np.array(joints['hip.R']))*.5
    shoulder=(np.array(joints['shoulder.L'])+np.array(joints['shoulder.R']))*.5
    levels={'hip':float(hip[1]+.025),'waist':float(hip[1]+(shoulder[1]-hip[1])*.34),'chest':float(hip[1]+(shoulder[1]-hip[1])*.7),'shoulder':float(shoulder[1]),'neck':float(joints['neck'][1])}
    circumferences={k:section(vertices,levels[k])for k in ['hip','waist','chest']}
    # Shoulder input represents the outer deltoids, rather than joint centres.
    circumferences['shoulders']=abs(joints['shoulder.L'][0]-joints['shoulder.R'][0])+.075
    metadata['models'][name]={'height':1.75,'joints':joints,'levels':levels,'base':circumferences}

def compact(data,faces):
    used=sorted({i for face in faces for i in face});mapping={v:i for i,v in enumerate(used)}
    return data[used],[[mapping[v]for v in face]for face in faces]

def subdivide(data,faces):
    facepoints=np.array([data[f].mean(axis=0)for f in faces]);edges={};vfaces=[[]for _ in data];vedges=[[]for _ in data]
    for fi,f in enumerate(faces):
        for v in f:vfaces[v].append(fi)
        for a,b in zip(f,f[1:]+f[:1]):edges.setdefault(tuple(sorted((a,b))),[]).append(fi)
    edgekeys=list(edges);emap={key:len(data)+i for i,key in enumerate(edgekeys)}
    for a,b in edgekeys:vedges[a].append((a,b));vedges[b].append((a,b))
    points=[]
    for key in edgekeys:
        a,b=key;adj=edges[key]
        points.append((data[a]+data[b]+facepoints[adj].sum(axis=0))/4 if len(adj)==2 else(data[a]+data[b])*.5)
    updated=data.copy()
    for v,adj in enumerate(vfaces):
        if not adj:continue
        boundary=[b if a==v else a for a,b in vedges[v]if len(edges[(a,b)])==1]
        if len(boundary)==2:updated[v]=data[v]*.75+(data[boundary[0]]+data[boundary[1]])*.125
        elif not boundary:
            f=facepoints[adj].mean(axis=0);r=np.array([(data[a]+data[b])*.5 for a,b in vedges[v]]).mean(axis=0);n=len(adj);updated[v]=(f+2*r+(n-3)*data[v])/n
    result=np.concatenate([updated,np.array(points),facepoints]);output=[]
    for fi,f in enumerate(faces):
        center=len(data)+len(edges)+fi
        for j,v in enumerate(f):output.append([v,emap[tuple(sorted((v,f[(j+1)%len(f)])))],center,emap[tuple(sorted((f[j-1],v)))]])
    return result,output

buffers=[];offset=0
body_bake=None
def buffer(array,dtype):
    global offset
    a=np.asarray(array,dtype=dtype).flatten();padding=(-offset)%4
    if padding:buffers.append(bytes(padding));offset+=padding
    entry={'offset':offset,'length':len(a),'type':np.dtype(dtype).name};data=a.tobytes();buffers.append(data);offset+=len(data);return entry

def add_part(name,positions,partuv,faces,texfaces,partweights,texture,subdivide_body=False,visible=None):
    global body_bake
    data=np.concatenate([positions['female'],positions['male'],partweights],axis=1)
    if subdivide_body:
        data,faces=compact(data,faces);partuv,texfaces=compact(partuv,texfaces)
        data,faces=subdivide(data,faces);partuv,texfaces=subdivide(partuv,texfaces)
    mapping={};expanded=[];uvexpanded=[];weld=[];triangles=[]
    for f,t in zip(faces,texfaces):
        ids=[]
        for vi,ti in zip(f,t):
            key=(vi,ti)
            if key not in mapping:mapping[key]=len(expanded);expanded.append(data[vi]);uvexpanded.append(partuv[ti]);weld.append(vi)
            ids.append(mapping[key])
        for i in range(1,len(ids)-1):triangles.append([ids[0],ids[i],ids[i+1]])
    expanded=np.array(expanded);triangles=np.array(triangles,dtype=np.uint32)
    influences=expanded[:,6:];order=np.argsort(-influences,axis=1)[:,:4];selected=np.take_along_axis(influences,order,axis=1);selected/=selected.sum(axis=1)[:,None]
    part={'name':name,'count':len(expanded),'female':buffer(expanded[:,:3],'<f4'),'male':buffer(expanded[:,3:6],'<f4'),'uv':buffer(uvexpanded,'<f4'),'regions':buffer(order,'u1'),'weights':buffer(selected,'<f4'),'weld':buffer(weld,'<u4'),'texture':texture}
    if visible:part['visible']=visible
    if name=='body':
        body_bake={'female':expanded[:,:3],'male':expanded[:,3:6],'uv':np.array(uvexpanded),'triangles':triangles,'torso':influences[:,0]}
        shared_index=buffer(triangles,'<u2')
        for mi,sex in enumerate(['female','male']):
            p=expanded[:,mi*3:mi*3+3];skin=[];garment=[];lv=metadata['models'][sex]['levels'];hip=metadata['models'][sex]['joints']['hip.L'][1];h=1.75
            for tri in triangles:
                x,y,z=p[tri].mean(axis=0);influence=influences[tri].mean(axis=0)
                torso=influence[0]>.45
                briefs=(hip-.155<y<hip+.073 and abs(x)<.23)
                if sex=='female':
                    lower=hip-.13+min(abs(x)/.19,1)*.10
                    briefs=briefs and y>lower
                    cup_top=h*.765-h*.035*(1-min(abs(x)/.095,1))**2
                    front_bra=(torso and z>0 and h*.682<y<cup_top)
                    back_band=(torso and z<=0 and h*.685<y<h*.715)
                    straps=(torso and abs(abs(x)-.105)<.012 and h*.72<y<lv['shoulder']+.02)
                    dressed=briefs or front_bra or back_band or straps
                else:dressed=briefs
                (garment if dressed else skin).append(tri)
            part[sex+'Index']=shared_index;part[sex+'SkinCount']=len(triangles)*3;part[sex+'GarmentFaces']=len(garment)
    else:part['index']=buffer(triangles,'<u2')
    metadata['parts'].append(part)

add_part('body',models,uv,bodyfaces,bodyuv,weights,{'female':'female-skin.webp','male':'male-skin.webp'},True)

def proxy(path,vertices_count):
    lines=path.read_text().splitlines();assert 'CC0' in path.read_text(),path
    scales={};rows=[];started=False
    for line in lines:
        p=line.split()
        if not p or p[0].startswith('#'):continue
        if p[0] in ['x_scale','y_scale','z_scale']:scales['xyz'.index(p[0][0])]=(int(p[1]),int(p[2]),float(p[3]))
        if p[0]=='verts':started=True;continue
        if started and (len(p)==1 or len(p)==9):
            try:rows.append([float(x)for x in p])
            except ValueError:continue
            if len(rows)==vertices_count:break
    assert len(rows)==vertices_count,(path,len(rows),vertices_count)
    positions={};w=np.zeros((vertices_count,REGIONS))
    for sex,vertices in raw.items():
        axis_scale=np.ones(3)
        for axis,(a,b,denom)in scales.items():axis_scale[axis]=abs(vertices[a,axis]-vertices[b,axis])/denom
        fitted=[]
        for i,row in enumerate(rows):
            if len(row)==1:
                vertex=int(row[0]);fitted.append(vertices[vertex]);w[i]=weights[vertex]
            else:
                ids=np.array(row[:3],int);coeff=np.array(row[3:6]);fitted.append((vertices[ids]*coeff[:,None]).sum(axis=0)+np.array(row[6:9])*axis_scale);w[i]=(weights[ids]*coeff[:,None]).sum(axis=0)
        floor,scale=transforms[sex];p=np.array(fitted)*scale;p[:,1]-=floor*scale;positions[sex]=p
    w=np.maximum(w,0);w/=np.maximum(w.sum(axis=1)[:,None],1e-8)
    return positions,w

for name,folder,base_name,texture,visible in [
    ('eyes','eyes/high-poly','high-poly','eyes.webp',None),
    ('brows','eyebrows/eyebrow001','eyebrow001','brows.webp',None),
    ('lashes','eyelashes/eyelashes01','eyelashes01','lashes.webp',None),
    ('ponytail','hair/ponytail01','ponytail01','ponytail.webp','female'),
    ('short-hair','hair/short04','short04','short-hair.webp','male'),
]:
    folder=SYSTEM/folder;v,t,f,tf=obj(folder/(base_name+'.obj'));positions,w=proxy(folder/(base_name+'.mhclo'),len(v));add_part(name,positions,t,f,tf,w,texture,visible=visible)

textures=[
    ('skins/young_caucasian_female/young_lightskinned_female_diffuse.png','female-skin.webp',2048),
    ('skins/young_caucasian_male/young_lightskinned_male_diffuse.png','male-skin.webp',2048),
    ('eyes/materials/brown_eye.png','eyes.webp',1024),
    ('eyebrows/eyebrow001/eyebrow001.png','brows.webp',512),
    ('eyelashes/eyelashes01/eyelashes01.png','lashes.webp',512),
    ('hair/ponytail01/ponytail01_diffuse.png','ponytail.webp',1024),
    ('hair/short04/short04_diffuse.png','short-hair.webp',1024),
]
def bake_underwear(image,sex):
    pixels=np.array(image.convert('RGB')).copy();height,width=pixels.shape[:2]
    vertices=body_bake[sex];uv=body_bake['uv'];screen=uv*np.array([width-1,-height+1])+np.array([0,height-1]);hip=metadata['models'][sex]['joints']['hip.L'][1];shoulder=metadata['models'][sex]['levels']['shoulder'];H=1.75;feather=.0012
    def step(edge,x):
        t=np.clip((x-edge+feather)/(2*feather),0,1);return t*t*(3-2*t)
    for ids in body_bake['triangles']:
        a,b,c=screen[ids];lo=np.maximum(np.floor(np.minimum(np.minimum(a,b),c)).astype(int),[0,0]);hi=np.minimum(np.ceil(np.maximum(np.maximum(a,b),c)).astype(int),[width-1,height-1])
        if np.any(hi<lo):continue
        x0,y0=lo;x1,y1=hi;den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(den)<1e-10:continue
        yy,xx=np.mgrid[y0:y1+1,x0:x1+1];u=((b[1]-c[1])*(xx+.5-c[0])+(c[0]-b[0])*(yy+.5-c[1]))/den;v=((c[1]-a[1])*(xx+.5-c[0])+(a[0]-c[0])*(yy+.5-c[1]))/den;w=1-u-v;valid=(u>=-1e-5)&(v>=-1e-5)&(w>=-1e-5)
        if not valid.any():continue
        point=u[:,:,None]*vertices[ids[0]]+v[:,:,None]*vertices[ids[1]]+w[:,:,None]*vertices[ids[2]];x,y,z=point[:,:,0],point[:,:,1],point[:,:,2];ax=np.abs(x)
        torso=u*body_bake['torso'][ids[0]]+v*body_bake['torso'][ids[1]]+w*body_bake['torso'][ids[2]]
        lower=hip-.13+np.minimum(ax/.19,1)*.1 if sex=='female'else hip-.155
        briefs=step(lower,y)*(1-step(hip+.073,y))*(1-step(.23,ax))
        garment=briefs
        if sex=='female':
            cup_top=H*.758-.04*(1-np.minimum(ax/.095,1))**2
            front=step(0,z);cups=step(H*.682,y)*(1-step(cup_top,y))*front
            back=step(H*.685,y)*(1-step(H*.715,y))*(1-front)
            straps=(1-step(.009,np.abs(ax-.105)))*step(H*.72,y)*(1-step(shoulder+.075,y))
            garment=np.maximum(briefs,np.maximum(np.maximum(cups,back),straps)*np.clip((torso-.2)/.2,0,1))
        amount=np.clip(garment,0,1)*valid;view=pixels[y0:y1+1,x0:x1+1];shade=np.array([20,24,32]);view[:]=np.clip(view*(1-amount[:,:,None])+shade*amount[:,:,None],0,255).astype('uint8')
    return Image.fromarray(pixels)

for source,filename,size in textures:
    if args.geometry_only:continue
    image=Image.open(SYSTEM/source);image.thumbnail((size,size),Image.Resampling.LANCZOS)
    if filename in ['female-skin.webp','male-skin.webp']:image=bake_underwear(image,'female'if filename.startswith('female')else'male')
    image.save(OUT/filename,'WEBP',quality=90,method=6)
(OUT/'human.bin').write_bytes(b''.join(buffers));(OUT/'human.json').write_text(json.dumps(metadata,separators=(',',':')))
(OUT/'LICENSE.txt').write_text((ROOT/'LICENSE.ASSETS.md').read_text())
print(json.dumps({'bytes':offset,'parts':[(p['name'],p['count'])for p in metadata['parts']],'models':metadata['models']},indent=2))
