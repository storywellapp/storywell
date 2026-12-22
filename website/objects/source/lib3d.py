import bpy,math,os,sys
from mathutils import Vector
T=os.path.join(os.path.dirname(os.path.abspath(__file__)),'work','tex','')
O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'work','ren',''); os.makedirs(O,exist_ok=True)
def lin(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]; return tuple(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4 for x in c)+(1,)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
    for d in p.devices: d.use=True
    s.cycles.device='GPU'; s.cycles.samples=int(os.environ.get('SAMP','96')); s.cycles.use_denoising=True; s.render.film_transparent=True
    s.view_settings.view_transform='Standard'; s.view_settings.look='None'
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=(1,1,1,1); b.inputs[1].default_value=.5
    return s
def mat(n,color=None,img=None,rough=.55,spec=.4,metal=0,bump=0,scale=300,trans=0,alpha=False):
    m=bpy.data.materials.new(n); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Specular IOR Level'].default_value=spec
    if trans: b.inputs['Transmission Weight'].default_value=trans
    if color: b.inputs['Base Color'].default_value=lin(color)
    if img:
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(T+img); t.extension='EXTEND'; nt.links.new(t.outputs[0],b.inputs['Base Color'])
        if alpha: nt.links.new(t.outputs[1],b.inputs['Alpha'])
    if bump:
        n1=nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=scale; bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.002; nt.links.new(n1.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],b.inputs['Normal'])
    return m
def box(n,size,loc=(0,0,0),m=None,bev=.01,seg=4,rot=(0,0,0),parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc,rotation=rot); o=bpy.context.object; o.name=n; o.scale=size; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=seg; b.limit_method='ANGLE'
    for p in o.data.polygons: p.use_smooth=True
    if bev: o.modifiers.new('w','WEIGHTED_NORMAL')
    if m: o.data.materials.append(m)
    if parent: o.parent=parent
    return o
def cyl(n,r,h,loc=(0,0,0),m=None,bev=.005,v=96,rot=(0,0,0),parent=None):
    bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=h,location=loc,rotation=rot,vertices=v); o=bpy.context.object; o.name=n
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=3; b.limit_method='ANGLE'
    for p in o.data.polygons: p.use_smooth=True
    if bev: o.modifiers.new('w','WEIGHTED_NORMAL')
    if m: o.data.materials.append(m)
    if parent: o.parent=parent
    return o
def sheet(n,w,h,loc=(0,0,0),m=None,back=None,curl=0,twist=0,thick=.006,rot=(0,0,0),parent=None,res=24,shape=None):
    """A sheet of paper in the XY plane facing +Z, UV mapped edge to edge."""
    import bmesh
    me=bpy.data.meshes.new(n); bm=bmesh.new(); uv=bm.loops.layers.uv.new(); V=[[None]*(res+1) for _ in range(res+1)]
    for i in range(res+1):
        for j in range(res+1):
            u,v=i/res,j/res; x,y=(u-.5)*w,(v-.5)*h; z=curl*((u-.5)**2*4)*w*.25+twist*(u-.5)*(v-.5)*w; V[i][j]=bm.verts.new((x,y,z))
    for i in range(res):
        for j in range(res):
            f=bm.faces.new((V[i][j],V[i+1][j],V[i+1][j+1],V[i][j+1])); f.smooth=True
            for l,(a,b) in zip(f.loops,((i,j),(i+1,j),(i+1,j+1),(i,j+1))): l[uv].uv=(a/res,b/res)
    bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(n,me); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=rot
    if m: me.materials.append(m)
    if thick:
        s=o.modifiers.new('s','SOLIDIFY'); s.thickness=thick; s.offset=-1
        if back: me.materials.append(back); s.material_offset=1; s.material_offset_rim=1
    if parent: o.parent=parent
    return o
def empty(n='e',loc=(0,0,0),rot=(0,0,0)):
    e=bpy.data.objects.new(n,None); bpy.context.collection.objects.link(e); e.location=loc; e.rotation_euler=rot; return e
def area(loc,size,power,target=(0,0,0),color=(1,1,1)):
    l=bpy.data.lights.new('l','AREA'); l.size=size; l.energy=power; l.color=color; o=bpy.data.objects.new('l',l); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def studio(k=1.0,s=1.0):
    area((-3*s,-3*s,5*s),2.2*s,330*k*s*s); area((4*s,-2*s,2.5*s),3*s,90*k*s*s,color=(.86,.92,1)); area((1*s,4*s,3*s),2*s,160*k*s*s)
def cam(loc,target,scale=None,lens=70,res=(1000,1000)):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.lens=lens
    if scale: c.type='ORTHO'; c.ortho_scale=scale
    s=bpy.context.scene; s.camera=o; s.render.resolution_x,s.render.resolution_y=res; return o
def grad():
    nt=bpy.context.scene.world.node_tree; b=nt.nodes['Background']; tc=nt.nodes.new('ShaderNodeTexCoord'); sx=nt.nodes.new('ShaderNodeSeparateXYZ'); r=nt.nodes.new('ShaderNodeValToRGB'); mp=nt.nodes.new('ShaderNodeMapRange'); mp.inputs[1].default_value=-1; nt.links.new(tc.outputs['Generated'],sx.inputs[0]); nt.links.new(sx.outputs[2],mp.inputs[0]); nt.links.new(mp.outputs[0],r.inputs[0]); e=r.color_ramp.elements; e[0].position=.25; e[0].color=(.16,.19,.3,1); e[1].position=.75; e[1].color=(1,1,1,1); nt.links.new(r.outputs[0],b.inputs[0])
def render(n): bpy.context.scene.render.filepath=O+n+'.png'; bpy.ops.render.render(write_still=True); print('RENDERED',n)
