import sys,os,random; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from lib3d import *
HI=int(os.environ.get('SAMP','96'))>40; K=1.0 if HI else .45
def R(w,h): return (int(w*K),int(h*K))
def start(k=.55): s=reset(); grad(); studio(k,1.0); return s
def hub(loc,m,p,a=0,r=.075):
    e=empty('hub',loc,(0,0,a)); e.parent=p; import math as M
    cyl('ring',r,.03,(0,0,0),m,.004,48,parent=e); h=cyl('hole',r*.62,.036,(0,0,.002),mat('dk','#0c0e1c'),0,48,parent=e)
    for i in range(6): t=box('t',(r*.26,r*.16,.04),(M.cos(i*M.pi/3)*r*.55,M.sin(i*M.pi/3)*r*.55,.004),m,.002,2,(0,0,i*M.pi/3),e)
    return e
def cassette(p,z=0,a=0,body='#20264f'):
    b=mat('cb',body,rough=.38,spec=.5); w=mat('w','#f4f2ea',rough=.4); dk=mat('dk2','#0c0e1c',rough=.2); br=mat('br','#5a3a26',rough=.35)
    box('body',(1.0,.64,.085),(0,0,z),b,.02,5,parent=p); box('foot',(.62,.13,.105),(0,-.255,z),b,.012,4,parent=p)
    l=sheet('lab',.88,.46,(0,.055,z+.0435),mat('lab',img='cass.png',rough=.6),thick=0,parent=p)
    box('win',(.46,.15,.004),(0,-.055,z+.0445),dk,.03,5,parent=p); 
    cyl('t1',.12,.003,(-.17,-.055,z+.0455),br,0,64,parent=p) if 0 else None
    for x in (-.135,.135): hub((x,-.055,z+.046),w,p,a+(.2 if x>0 else 0),.052)
    box('mid',(.10,.10,.004),(0,-.055,z+.047),br,.01,3,parent=p)
    for x,y in ((-.465,.285),(.465,.285),(-.465,-.285),(.465,-.285)): cyl('sc',.014,.006,(x,y,z+.043),mat('m','#c9ccd6',rough=.3,metal=1),.001,24,parent=p)
def print_(n,tex,rot,curl=.07,tw=.05):
    from PIL import Image
def T_cassette():
    start(); p=empty(rot=(math.radians(-18),math.radians(16),math.radians(-14))); cassette(p); cam((0,0,6),(0,0,0),1.24,res=R(1100,900)); render('cassette')
def prints():
    P=[('j1',(-14,12,-7),.05,.10),('j12',(-10,-14,6),.05,-.08),('j17',(-16,-12,9),.06,.09),('j19',(-12,14,-5),.05,-.10),('j46',(-12,12,-8),.05,.08),('j31',(-14,-10,5),.06,.08),('j48',(-10,10,8),.05,-.08),('c18',(-14,14,-4),.06,.08),('c22',(-14,-13,7),.05,-.09),('j45',(-12,12,6),.05,.08)]
    for n,r,c,t in P:
        start(.6); img=bpy.data.images.load(T+f'p-{n}.png'); w,h=img.size; k=1/max(w,h); 
        sheet(n,w*k,h*k,m=mat('p',img=f'p-{n}.png',rough=.32,spec=.45),back=mat('bk','#efe8d6',rough=.8),curl=c,twist=t,thick=.005,rot=[math.radians(a) for a in r])
        cam((0,0,6),(0,0,0),1.16,res=R(1000,1000)); render('print-'+n)
def T_slide():
    start(); p=empty(rot=(math.radians(-20),math.radians(-18),math.radians(11))); m=mat('s',img='slide.png',rough=.7,alpha=True); s=sheet('s',1,1,(0,0,.021),m,thick=0,parent=p)
    b=box('sb',(1,1,.04),(0,0,0),mat('sb','#fbf8ef',rough=.8),.04,6,parent=p); b.modifiers['b'].width=.018; bpy.context.view_layer.update(); m.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value=1
    cam((0,0,6),(0,0,0),1.36,res=R(900,900)); render('slide')
def T_fan():
    start(); p=empty(rot=(math.radians(-10),math.radians(17),math.radians(13))); f=sheet('f',1.05,1.05,(0,.25,.012),mat('f',img='fan.png',rough=.6,alpha=True),curl=.03,thick=0,parent=p)
    fb=sheet('fb',1.05,1.05,(0,.25,.0),mat('fb',img='fan.png',rough=.6,alpha=True),curl=.03,thick=0,parent=p); wood=mat('wood','#d9a866',rough=.6,bump=.4,scale=60)
    box('st',(.085,1.15,.02),(0,-.42,-.016),wood,.03,5,parent=p); 0
    cam((0,-.1,6),(0,-.1,0),1.95,res=R(900,1200)); render('fan')
def T_env():
    start(); p=empty(rot=(math.radians(-16),math.radians(-15),math.radians(-10))); sheet('e',1,.573,m=mat('e',img='env.png',rough=.75,bump=.15,scale=200),back=mat('eb','#efe3c8',rough=.8),curl=.03,twist=.05,thick=.016,parent=p)
    cam((0,0,6),(0,0,0),1.14,res=R(1100,800)); render('letter')
def T_record():
    start(); p=empty(rot=(math.radians(-24),math.radians(20),math.radians(-12))); m=mat('v','#15161d',rough=.3,spec=.6); nt=m.node_tree; b=nt.nodes['Principled BSDF']; tc=nt.nodes.new('ShaderNodeTexCoord'); w=nt.nodes.new('ShaderNodeTexWave'); w.wave_type='RINGS'; w.rings_direction='Z'; w.inputs['Scale'].default_value=34; bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.35; bp.inputs['Distance'].default_value=.004; nt.links.new(tc.outputs['Object'],w.inputs[0]); nt.links.new(w.outputs[1],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
    cyl('v',.5,.014,(0,0,0),m,.004,192,parent=p); sheet('l',.52,.52,(0,0,.0082),mat('l',img='rec.png',rough=.6,alpha=True),thick=0,parent=p); h=cyl('h',.108,.03,(0,0,0),None,0,96,parent=p); hm=bpy.data.materials.new('ho'); hm.use_nodes=True; hm.node_tree.nodes.clear(); o=hm.node_tree.nodes.new('ShaderNodeOutputMaterial'); hh=hm.node_tree.nodes.new('ShaderNodeHoldout'); hm.node_tree.links.new(hh.outputs[0],o.inputs[0]); h.data.materials.append(hm)
    cam((0,0,6),(0,0,0),1.08,res=R(1000,1000)); render('record')
def T_program():
    start(); p=empty(rot=(math.radians(-14),math.radians(18),math.radians(9))); sheet('in',.68,.985,(0.01,0,-.05),mat('in','#f7ecd0',rough=.8),back=mat('b1','#efe3c8'),curl=.05,twist=-.07,parent=p); sheet('c',.692,1,(0,0,0),mat('c',img='prog.png',rough=.7),back=mat('b2','#efe3c8'),curl=.08,twist=.09,parent=p)
    cam((0,0,6),(0,0,0),1.2,res=R(900,1100)); render('program')
def T_key():
    start(.5); p=empty(rot=(math.radians(-28),math.radians(22),math.radians(-38))); br=mat('br','#c9963f',rough=.24,metal=1)
    bpy.ops.mesh.primitive_torus_add(major_radius=.17,minor_radius=.036,location=(0,.42,0),major_segments=96,minor_segments=24); t=bpy.context.object; t.data.materials.append(br); t.parent=p; [setattr(f,'use_smooth',True) for f in t.data.polygons]
    cyl('s',.036,.74,(0,-.12,0),br,.006,48,rot=(math.pi/2,0,0),parent=p); cyl('c1',.058,.04,(0,.22,0),br,.01,48,rot=(math.pi/2,0,0),parent=p); cyl('c2',.05,.03,(0,.15,0),br,.01,48,rot=(math.pi/2,0,0),parent=p)
    for y,w in ((-.44,.17),(-.35,.11),(-.27,.17)): box('b',(w,.052,.05),(.03+w/2,y,0),br,.008,3,parent=p)
    q=empty('q',(-.2,.60,.05),(0,0,math.radians(64))); q.parent=p; tg=sheet('tag',.46,.26,(-.02,.17,0),mat('tg',img='tag.png',rough=.8),back=mat('tb','#efe3c8'),thick=.012,curl=.02,parent=q)
    cu=bpy.data.curves.new('str','CURVE'); cu.dimensions='3D'; cu.bevel_depth=.008; sp=cu.splines.new('BEZIER'); sp.bezier_points.add(2)
    for bp,c in zip(sp.bezier_points,((-.02,.585,0),(-.14,.60,.07),(-.27,.52,.06))): bp.co=c; bp.handle_left_type=bp.handle_right_type='AUTO'
    so=bpy.data.objects.new('str',cu); bpy.context.collection.objects.link(so); so.parent=p; cu.materials.append(mat('st','#fff1d0',rough=.9))
    cam((-.02,.2,6),(-.02,.2,0),1.9,res=R(900,1100)); render('key')
def T_sign():
    start(.6); p=empty(rot=(math.radians(-4),math.radians(18),0)); m=mat('sg',img='sign.png',rough=.4,spec=.5); box('pl',(1.0,1.42,.05),(0,0,0),mat('pr','#ff5426',rough=.4),.03,5,parent=p); sheet('s',.985,1.405,(0,0,.0265),m,thick=0,parent=p); st=mat('stl','#e9ecf4',rough=.35,metal=1)
    cyl('post',.055,2.4,(0,-.75,-.09),mat('po','#2a3166',rough=.45),.01,64,rot=(math.pi/2,0,0),parent=p)
    for x,y in ((-.4,.6),(.4,.6),(-.4,-.6),(.4,-.6)): pass
    cam((0,-.45,8),(0,-.45,0),2.45,res=R(1000,1400)); render('sign')
def recorder(play=False,a=0):
    p=empty(rot=(math.radians(-24),math.radians(0),math.radians(0))); cr=mat('cr','#fff3d9',rough=.42,spec=.5); ink=mat('ink','#1b2048',rough=.4); org=mat('org','#ff5426',rough=.38); st=mat('st','#cfd4e2',rough=.25,metal=1); dk=mat('dk','#0c0e1c',rough=.35)
    box('b',(1.75,2.72,.44),(0,0,0),cr,.13,8,parent=p); 
    # speaker
    box('sp',(1.42,.76,.02),(0,.86,.215),mat('spm','#f1dfb8',rough=.6),.08,6,parent=p); import bmesh
    nx,ny=19,10; me=bpy.data.meshes.new('d'); bm=bmesh.new()
    for i in range(nx):
        for j in range(ny):
            r=bmesh.ops.create_circle(bm,cap_ends=True,radius=.0215,segments=20); [setattr(v,'co',v.co+Vector(((i-(nx-1)/2)*.068,.86+(j-(ny-1)/2)*.068,.2262))) for v in r['verts']]
    bm.to_mesh(me); bm.free(); d=bpy.data.objects.new('d',me); me.materials.append(dk); bpy.context.collection.objects.link(d); d.parent=p
    # cassette bay
    box('bay',(1.30,.86,.03),(0,-.20,.212),dk,.05,5,parent=p); c=empty('c',(0,-.20,.0)); c.parent=p; c.scale=(1.12,1.12,1.12); cassette(c,.176,a)
    sheet('bd',.62,.124,(-.33,.352,.2215),mat('bg',img='badge.png',alpha=True,rough=.5),thick=0,parent=p)
    # piano keys
    w=.285
    for i in range(5):
        x=(i-2)*(w+.022); down=play and i==2; ky=empty('ky',(x,-.98,.235),(math.radians(9 if down else -7),0,0)); ky.parent=p; box('k',(w,.40,.15),(0,0,-.035 if down else .025),org if i==0 else ink,.025,5,parent=ky); sheet('i',.17,.17,(0,-.02,(-.035 if down else .025)+.0765),mat(f'k{i}',img=f'k{i+1}.png',alpha=True,rough=.5),thick=0,parent=ky)
    box('slot',(1.62,.47,.03),(0,-.97,.208),dk,.03,4,parent=p)
    cam((0,-.02,9),(0,-.02,0),3.02,res=R(1100,1450))
def T_recorder(): start(.62); recorder(False); render('recorder')
def T_recorder_play(): start(.62); recorder(True); render('recorder-play')
def T_reels():
    for f in range(6):
        s=start(.62); recorder(True,math.radians(10*f)); s.render.use_border=True; s.render.use_crop_to_border=True; s.render.border_min_x,s.render.border_max_x,s.render.border_min_y,s.render.border_max_y=.30,.70,.40,.50; render(f'reel-{f}')
if __name__=='__main__':
    for a in sys.argv[sys.argv.index('--')+1:]: (globals()['T_'+a] if 'T_'+a in globals() else globals()[a])()
