"""Drava Grid room, 25 x 20 x 14 ft, meters, Y up.
Same finishes, lighting and bake as the White Tusker 50 x 30 room (its source:
drava-nex/packages/drava-world/public/WT_Room_50x30/source); new layout: screens
wall to wall on the front, right and rear walls, the left wall plain red, the
entry in the rear-left corner, the white pedestal kiosk in the middle.
Front wall at -z, entry side at +z, left at -x."""
from pathlib import Path
import numpy as np
import trimesh,json,struct,pickle,math
SOURCE=Path(__file__).resolve().parent;ROOT=SOURCE.parent;WORK=ROOT/'_cache';OUT=ROOT
WORK.mkdir(parents=True,exist_ok=True);OUT.mkdir(parents=True,exist_ok=True)
FT=.3048;W,D,H=np.array([25,20,14])*FT
import sys
# The screens: '16x9' (the default): a 16 x 9 ft screen centred on each of the front, right and rear
# walls; 'wall': screens wall to wall (WT_Room_25x20_Grid.glb). python source/build_room.py [16x9|wall]
LAYOUT=sys.argv[1] if len(sys.argv)>1 else '16x9'
assert LAYOUT in ('16x9','wall'),LAYOUT
NAME='WT_Room_25x20_Grid' if LAYOUT=='wall' else 'WT_Room_25x20_Grid_16x9'
# The wall screens' baked glow, relative to the original room's full-white screens
# (they show content, not white, and this room is smaller, so closer to them).
SCREEN_GLOW=.75 if LAYOUT=='wall' else 1.0   # about the same light into the room either way
objects=[];emitters=[]
# Linear base colours, metalness, roughness, clearcoat, emission.
materials={
 'graphite':dict(base=[.025,.029,.034],metal=.78,rough=.30,coat=.24),
 'red_metal':dict(base=[.32,.020,.008],metal=.68,rough=.32,coat=.32),
 'floor':dict(base=[.030,.034,.039],metal=.60,rough=.25,coat=.32),
 'ceiling':dict(base=[.028,.032,.038],metal=.68,rough=.34,coat=.16),
 'black_trim':dict(base=[.010,.012,.015],metal=.75,rough=.25,coat=.22),
 'silver':dict(base=[.63,.66,.70],metal=.88,rough=.29,coat=.10),
 'kiosk_pearl':dict(base=[.63,.65,.68],metal=.50,rough=.27,coat=.30),
 'white_screen':dict(base=[.025,.027,.03],metal=0.,rough=.32,coat=.10,emission=[1.1,1.14,1.18]),
 'kiosk_white':dict(base=[.80,.79,.76],metal=0.,rough=.45,coat=.25),
 'kiosk_grey':dict(base=[.27,.28,.30],metal=.40,rough=.35,coat=.15),
 'kiosk_screen':dict(base=[.015,.02,.025],metal=0.,rough=.23,coat=.20,emission=[.75,.82,.88]),
 'disc_light':dict(base=[.03,.03,.03],metal=0.,rough=.6,coat=0,emission=[2.5,2.25,2.0]),
 'cove_light':dict(base=[.03,.025,.02],metal=0.,rough=.5,coat=0,emission=[3.0,1.8,1.1]),
}
def rotation(axis,angle):return trimesh.transformations.rotation_matrix(angle,axis)
def add(name,mesh,mat,transform=None,extras=None,bake_res=256):
 mesh=mesh.copy()
 if transform is not None:mesh.apply_transform(transform)
 # Flat architectural faces with smoothly rounded outline segments.
 v=np.asarray(mesh.vertices).copy();f=np.asarray(mesh.faces).copy()
 # Smooth only across neighbouring faces whose normals differ by <35 degrees.
 fn=mesh.face_normals;norm=[]
 vf=mesh.vertex_faces
 for fi,face in enumerate(f):
  for vi in face:
   adjacent=vf[vi];adjacent=adjacent[adjacent>=0];close=adjacent[(fn[adjacent]@fn[fi])>math.cos(math.radians(35))]
   nn=(fn[close]*mesh.area_faces[close,None]).sum(0);nn/=max(np.linalg.norm(nn),1e-9);norm.append(nn)
 n=np.asarray(norm);vertices=v[f].reshape(-1,3);faces=np.arange(len(vertices)).reshape(-1,3)
 objects.append(dict(name=name,v=vertices,n=n,f=faces,material=mat,extras=extras or {},bake_res=bake_res))
 return objects[-1]
def box(name,size,center,mat,extras=None,bake_res=256):
 mesh=trimesh.creation.box(extents=size);mesh.apply_translation(center);return add(name,mesh,mat,extras=extras,bake_res=bake_res)
def rounded_loop(w,h,r,n=10):
 pts=[]
 for cx,cy,start in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]:
  for a in np.linspace(start,start+90,n,endpoint=False):pts.append([cx+r*math.cos(math.radians(a)),cy+r*math.sin(math.radians(a))])
 return np.array(pts)
def slab(w,h,r,depth,bevel=.01):
 b=min(bevel,depth*.25,r*.4);loops=[]
 for z,inset in [(-depth/2,b),(-depth/2+b,0),(depth/2-b,0),(depth/2,b)]:
  xy=rounded_loop(w-2*inset,h-2*inset,r-inset);loops.append(np.column_stack([xy,np.full(len(xy),z)]))
 verts=np.concatenate(loops);count=len(loops[0]);faces=[]
 for layer in range(3):
  for i in range(count):
   k=(i+1)%count;a=layer*count+i;c=(layer+1)*count+i;bb=layer*count+k;dd=(layer+1)*count+k;faces.extend([[a,bb,dd],[a,dd,c]])
 verts=np.vstack([verts,[0,0,-depth/2],[0,0,depth/2]])
 for i in range(count):
  k=(i+1)%count;faces.extend([[4*count,k,i],[4*count+1,3*count+i,3*count+k]])
 return trimesh.Trimesh(verts,faces,process=False)
def transform(center,axis=None,angle=0):
 t=np.eye(4) if axis is None else rotation(axis,angle);t[:3,3]=center;return t
def plane(name,width,height,center,mat,ry=0,rx=0,extras=None):
 v=np.array([[-width/2,-height/2,0],[width/2,-height/2,0],[width/2,height/2,0],[-width/2,height/2,0]])
 t=transform(center,[0,1,0],ry)@rotation([1,0,0],rx)
 mesh=trimesh.Trimesh(v,[[0,1,2],[0,2,3]],process=False);o=add(name,mesh,mat,t,extras=extras,bake_res=0)
 # Preserve 0..1 screen UVs on the independent active display surface.
 uv=np.array([[0,1],[1,1],[1,0],[0,0]])
 o['uv']=uv[np.array([[0,1,2],[0,2,3]])].reshape(-1,2)
 return o,t

# All shell thickness is outside the specified clear room dimensions.
box('Floor',[W+.30,.12,D+.30],[0,-.06,0],'floor',bake_res=768)
box('Wall_Front',[W,H,.15],[0,H/2,-D/2-.075],'graphite',bake_res=512)
box('Wall_Left',[.15,H,D+.30],[-W/2-.075,H/2,0],'graphite',bake_res=512)
box('Wall_Right',[.15,H,D+.30],[W/2+.075,H/2,0],'graphite',bake_res=512)
# Entry: 5 ft wide, 9 ft high, in the left corner of the rear wall.
opening=5*FT;door_h=9*FT;entry_x=-W/2+opening/2
box('Wall_Rear',[W-opening,H,.15],[opening/2,H/2,D/2+.075],'graphite',bake_res=512)
box('Entry_Header',[opening,H-door_h,.15],[entry_x,door_h+(H-door_h)/2,D/2+.075],'graphite',bake_res=256)
box('Ceiling_Shell',[W+.3,.12,D+.3],[0,H+.06,0],'ceiling',bake_res=512)
add('Ceiling_Inset',slab(W-.48,D-.48,.36,.075,.008),'ceiling',transform([0,H-.070,0],[1,0,0],-math.pi/2),bake_res=512)
# Red front and left wall panels keep the original colour arrangement; the
# front one shows as a red reveal above and below the front screen.
panel_bottom=.40;panel_top=3.70;ph=panel_top-panel_bottom
box('Red_Front_Panel',[W-.42,ph,.045],[0,(panel_top+panel_bottom)/2,-D/2+.0275],'red_metal',bake_res=768)
box('Red_Left_Panel',[.045,ph,D-.42],[-W/2+.0275,(panel_top+panel_bottom)/2,0],'red_metal',bake_res=768)
# Dark shadow gap / skirting at floor level.
box('Front_Skirting',[W,.18,.035],[0,.09,-D/2+.020],'black_trim',bake_res=128)
box('Left_Skirting',[.035,.18,D],[-W/2+.020,.09,0],'black_trim',bake_res=128)
box('Right_Skirting',[.035,.18,D],[W/2-.020,.09,0],'black_trim',bake_res=128)
box('Rear_Skirting',[W-opening,.18,.035],[opening/2,.09,D/2-.020],'black_trim',bake_res=128)

# Three screens, 9 ft high from 2 ft to 11 ft, each face OFF=.15 m off its wall in
# a slim dark frame (FB each side). 'wall': wall to wall, the front and right, and
# the right and rear, meeting frame to frame in the right corners. '16x9': 16 x 9 ft,
# laid out for someone facing the right wall: its screen is the centre one, centred
# on that wall; the front (left) and rear (right) screens face each other, square
# across the room, both centred on the rear wall's stretch beside the entry.
SH=9*FT;screen_y=2*FT+SH/2;OFF=.15;FB=.05
front=(-W/2+.05+FB,W/2-OFF-FB)          # x: from the red panel to the right corner
right=(-D/2+OFF+FB,D/2-OFF-FB)          # z: from the front corner to the rear corner
rear=(-W/2+opening+.10+FB,W/2-OFF-FB)   # x: from beside the entry to the right corner
if LAYOUT=='16x9':
 half=8*FT
 mid=(rear[0]+rear[1])/2
 right=(-half,half);front=rear=(mid-half,mid+half)
screen_specs=[
 ('Screen_Front',front[1]-front[0],[(front[0]+front[1])/2,screen_y,-D/2+OFF],0),
 ('Screen_Right',right[1]-right[0],[W/2-OFF,screen_y,(right[0]+right[1])/2],-math.pi/2),
 ('Screen_Rear',rear[1]-rear[0],[(rear[0]+rear[1])/2,screen_y,D/2-OFF],math.pi),
]
screen_report=[]
for name,SW,center,angle in screen_specs:
 t=transform(center,[0,1,0],angle);normal=t[:3,2]
 add(name+'_Frame',slab(SW+2*FB,SH+2*FB,.035,.085,.009),'black_trim',transform(np.array(center)-normal*.053,[0,1,0],angle),bake_res=384)
 o,tt=plane(name,SW,SH,center,'white_screen',ry=angle,extras={'role':'wall_display','aspect_ratio':f'{SW/SH:.3f}:1','active_width_m':SW,'active_height_m':SH})
 screen_report.append({'name':name,'active_width_ft':round(SW/FT,2),'active_height_ft':9,'active_width_m':SW,'active_height_m':SH,'center_m':center,'normal':normal.tolist()})
 # Its light, as segments about 4 ft wide (8 samples each, 4 across x 2 high).
 seg=max(1,round(SW/(4*FT)))
 for k in range(seg):
  c=np.array(center)+t[:3,0]*SW*((k+.5)/seg-.5)
  emitters.append(dict(center=c+normal*.002,u=t[:3,0]*SW/seg,v=t[:3,1]*SH,normal=normal,radiance=np.array([2.2,2.28,2.36])*SCREEN_GLOW,samples=8))

# Circular ceiling diffuser with a slim dark mounting rim, 12 ft for this ceiling.
disc_d=12*FT;disc_y=H-.19
c=trimesh.creation.cylinder(radius=disc_d/2+.025,height=.065,sections=96);add('Ceiling_Disc_Rim',c,'black_trim',transform([0,disc_y+.03,0],[1,0,0],math.pi/2),bake_res=256)
xy=np.array([[0,0]]+[[disc_d/2*math.cos(a),disc_d/2*math.sin(a)] for a in np.linspace(0,2*math.pi,97)[:-1]])
verts=np.column_stack([xy,np.zeros(len(xy))]);faces=[[0,i+1,(i+1)%96+1] for i in range(96)]
add('Ceiling_Disc_Light',trimesh.Trimesh(verts,faces,process=False),'disc_light',transform([0,disc_y-.004,0],[1,0,0],math.pi/2),bake_res=0)
for i in range(20):
 r=disc_d/2*math.sqrt((i+.5)/20);a=i*2.3999632297
 emitters.append(dict(point=np.array([r*math.cos(a),disc_y-.008,r*math.sin(a)]),normal=np.array([0,-1,0]),power=np.array([2.5,2.25,2.0])*(math.pi*(disc_d/2)**2/20)))

# Continuous rounded rectangular warm cove, visible as one uninterrupted line.
outer=rounded_loop(W-.38,D-.38,.40,14);inner=rounded_loop(W-.48,D-.48,.35,14);n=len(outer);y=H-.11
verts=np.vstack([np.column_stack([outer[:,0],np.full(n,y),outer[:,1]]),np.column_stack([inner[:,0],np.full(n,y),inner[:,1]])]);faces=[]
for i in range(n):
 k=(i+1)%n;faces.extend([[i,k,n+k],[i,n+k,n+i]])
mesh=trimesh.Trimesh(verts,faces,process=False)
if mesh.face_normals[0,1]>0:mesh.invert()
add('Warm_Perimeter_Cove',mesh,'cove_light',bake_res=0)
for k in range(0,n,2):
 nxt=(k+2)%n;center=(outer[k]+outer[nxt])/2
 emitters.append(dict(point=np.array([center[0],y-.025,center[1]]),normal=np.array([0,-1,0]),power=np.array([3.,1.8,1.1])*np.linalg.norm(outer[nxt]-outer[k])*.07))

# The white pedestal kiosk, in the middle, its screen facing the entry side (+z):
# the Nex Zone's kiosk (src/zones/cms/room.js, KIOSK and buildKiosk), measure for
# measure. A 2.1 m 20:9 screen leaning back 78 deg from horizontal, front edge at
# 0.45 m, in a deep white head; a cranked white column with two grey panels; a
# flat white base plate.
KW=2.1;KH=KW*9/20;tilt=math.radians(78);front_y=.45;bezel=.07;kdepth=.14;kround=.05
centre_y=front_y+KH/2*math.sin(tilt)
add('Kiosk_Base',slab(.92,.68,.03,.035,.012),'kiosk_white',transform([0,.0175,.04],[1,0,0],-math.pi/2),bake_res=256)
bend=.5;back=.24;lean=.2;top=centre_y-.06;colw=.46
lower=[(.14,.035),(.14-lean,bend),(.14-back-lean,bend),(.14-back,.035)]
upper=[(.14-lean,bend),(.14-lean,top),(.14-lean-back,top+.12),(.14-lean-back,bend)]
parts=[trimesh.convex.convex_hull(np.array([[x,yy,z] for z,yy in prof for x in (-colw/2,colw/2)])) for prof in (lower,upper)]
add('Kiosk_Column',trimesh.util.concatenate(parts),'kiosk_white',bake_res=256)
for side,x in [('L',-.095),('R',.095)]:
 add('Kiosk_Panel_'+side,slab(.12,.16,.005,.012,.002),'kiosk_grey',transform([x,bend+.17,.14-lean+.006]),bake_res=64)
mount=transform([0,centre_y,0],[1,0,0],-(math.pi/2-tilt))
def in_mount(z):t=mount.copy();t[:3,3]+=mount[:3,2]*z;return t
add('Kiosk_Head',slab(KW+bezel*2,KH+bezel*2,kround,kdepth,.02),'kiosk_white',in_mount(-kdepth/2-.004),bake_res=384)
add('Kiosk_Reveal',slab(KW+.03,KH+.03,kround*.5,.004,.001),'black_trim',in_mount(-.002),bake_res=128)
kc=mount[:3,3]+mount[:3,2]*.001
ko,kt=plane('Kiosk_Screen',KW,KH,kc,'kiosk_screen',rx=-(math.pi/2-tilt),extras={'role':'kiosk_display','aspect_ratio':'20:9','tilt_degrees_from_horizontal':78,'active_width_m':KW,'active_height_m':KH})
emitters.append(dict(center=kc+kt[:3,2]*.003,u=kt[:3,0]*KW,v=kt[:3,1]*KH,normal=kt[:3,2],radiance=np.array([.75,.82,.88]),samples=4))
# 16x9: the kiosk turns to face whoever stands facing the centre (right wall) screen,
# its screen toward -x, so they look over it at the centre screen.
if LAYOUT=='16x9':
 KR=rotation([0,1,0],-math.pi/2)[:3,:3]
 for o in objects:
  if o['name'].startswith('Kiosk_'):o['v']=o['v']@KR.T;o['n']=o['n']@KR.T
 e=emitters[-1]
 for k in ('center','u','v','normal'):e[k]=KR@e[k]
 kc=KR@kc

report={'project':'Drava Grid room, 25 x 20 x 14 ft','units':'meters','clear_room_dimensions_ft':[25,20,14],'clear_room_dimensions_m':[W,D,H],'wall_thickness_m':.15,'wall_screens':screen_report,'wall_display_count':3,'screen_layout':LAYOUT,'screen_vertical_range_ft':[2,11],'kiosk':{'center_plan_m':[0,0],'screen_faces':'-x (toward the left wall; its user faces the centre screen)' if LAYOUT=='16x9' else '+z (toward the entry side)','active_width_m':KW,'active_height_m':KH,'aspect_ratio':'20:9','tilt_from_horizontal_deg':78,'active_surface_center_m':kc.tolist()},'rear_entry':{'clear_width_ft':5,'clear_height_ft':9,'center_x_m':entry_x,'note':'left corner of the rear wall'},'ceiling_disc_diameter_ft':12,'layout_notes':'Front wall spans the 25 ft width; left and right walls span the 20 ft depth. '+('Screens run wall to wall on the front, right and rear walls and meet in the two right corners;' if LAYOUT=='wall' else 'A 16 x 9 ft (16:9) screen on each of the front, right and rear walls, laid out for someone facing the right wall: the right wall screen is the centre one, centred on its wall; the front (left) and rear (right) screens face each other square across the room, both centred on the rear wall stretch beside the entry; the kiosk faces the centre screen;')+' the left wall is plain red. The entry is in the rear-left corner.','material_reference':'Same finishes as WT_Room_50x30 (02-1001069430.jpg, WTZ1 glossy finish).'}
pickle.dump(dict(objects=objects,materials=materials,emitters=emitters,report=report,name=NAME),open(WORK/'scene.pkl','wb'))
(OUT/'Dimensions_and_Materials.json').write_text(json.dumps(report,indent=2))
print(json.dumps({'objects':len(objects),'triangles':sum(len(o['f']) for o in objects),'lights':len(emitters),'room_m':[W,D,H],'screens_ft':[round(s['active_width_ft'],2) for s in screen_report]}),flush=True)
