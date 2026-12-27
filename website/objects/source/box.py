import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from lib3d import *
def build(color='#ff5426',tape='tape.png',card='card.png',inside='#e9dcc0'):
    red=mat('red',color,rough=.62,bump=.25,scale=420); ins=mat('ins',inside,rough=.8,bump=.3,scale=300); met=mat('met','#b9a26a',rough=.3,metal=1); crd=mat('crd',img=card,rough=.7)
    W,D,H,t=2.3,1.5,1.12,.035; g={}
    g['front']=[box('f',(W,t,H),(0,-D/2,H/2),red,.012)]; g['back']=[box('b',(W,t,H),(0,D/2,H/2),red,.012)]
    g['left']=[box('l',(t,D-t,H),(-W/2+t/2,0,H/2),red,.012)]; g['right']=[box('r',(t,D-t,H),(W/2-t/2,0,H/2),red,.012)]
    g['floor']=[box('fl',(W-.02,D-.02,t),(0,0,t/2),ins,0)]
    # paper lining on the inside of each wall
    for nm,s,l in (('back',(W-2*t,.004,H-.02),(0,D/2-t/2-.003,H/2)),('front',(W-2*t,.004,H-.02),(0,-D/2+t/2+.003,H/2)),('left',(.004,D-2*t,H-.02),(-W/2+t+.003,0,H/2)),('right',(.004,D-2*t,H-.02),(W/2-t-.003,0,H/2))): g[nm].append(box('in',s,l,ins,0))
    y=-D/2-t/2
    if card:
        g['front'].append(box('hold',(.72,.022,.31),(0,y-.010,.235),met,.02)); c=sheet('card',.63,.24,(0,y-.0235,.235),crd,thick=0); c.rotation_euler=(math.pi/2,0,0); g['front'].append(c)
        for x in (-.337,.337): g['front'].append(cyl('riv',.012,.012,(x,y-.022,.235),met,.004,32,rot=(math.pi/2,0,0)))
    if tape:
        tp=sheet('tape',1.62,.292,(-.04,y-.004,.60),mat('tp',img=tape,rough=.75,alpha=True),thick=0); tp.rotation_euler=(math.pi/2,math.radians(2.2),0); g['front'].append(tp)
    return g,(W,D,H,t),red,met
def lid(red,W,D,t,loc,rot,inside=None):
    e=empty('lid',loc,rot); h=.3; ins=mat('lin','#e9dcc0',rough=.8)
    a=box('top',(W+.07,D+.07,t),(0,0,h),red,.014,parent=e); 
    for s,l in (((W+.07,t,h),(0,-(D+.07)/2+t/2,h/2)),((W+.07,t,h),(0,(D+.07)/2-t/2,h/2)),((t,D+.07,h),(-(W+.07)/2+t/2,0,h/2)),((t,D+.07,h),((W+.07)/2-t/2,0,h/2))): box('s',s,l,red,.014,parent=e)
    box('li',(W,D,.004),(0,0,h-t/2-.003),ins,0,parent=e); return e
def fill():
    """What still sits in the open box: folders and prints standing on edge."""
    fo=[('#f0c56a',.44,.10,-4),('#8fb0e8',.30,.04,3),('#f4e3bd',.12,.16,-2),('#e98f6c',-.05,.02,4)]
    for i,(c,y,up,r) in enumerate(fo):
        m=mat('fo%d'%i,c,rough=.8,bump=.2); box('fo',(1.95-.05*i,.035,.98),(.03*(-1)**i,y,.56+up*.5),m,.012,3,rot=(math.radians(-7),math.radians(r*.4),0)); box('tab',(.46,.035,.12),(-.6+.42*i,y+.055,1.09+up*.5),m,.03,4,rot=(math.radians(-7),math.radians(r*.4),0))
    for n,x,y,z,a,r,k in (('p-j30.png',-.5,-.16,.80,-10,-7,.92),('p-j9.png',.5,-.24,.76,-13,6,.92),('p-j72.png',-.12,-.36,.70,-9,-2,.86)):
        img=bpy.data.images.load(T+n); w,h=img.size; s=k/max(w,h); q=sheet('pp',w*s,h*s,(x,y,z),mat('pp',img=n,rough=.35),back=mat('bk','#efe8d6'),curl=.04,rot=(math.radians(90+a),math.radians(r),0))
def hide(o): o.visible_camera=False
if __name__=='__main__':
    which=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['open']; HI=int(os.environ.get('SAMP','96'))>40
    SH={'mama':('#ff5426','tape.png','card.png'),'museum':('#20264f','tape-museum.png','card-museum.png'),'talks':('#ffc64a','tape-talks.png','card-talks.png'),'now':('#8db8ff','tape-now.png','card-now.png'),'artist':('#fbf6ea','tape-artist.png','card-artist.png')}
    for w in which:
        s=reset(); grad()
        if w in SH:
            c,tp,cd=SH[w]; g,(W,D,H,t),red,met=build(c,tp,cd); studio(.62,1.25); lid(red,W,D,t,(0,0,H-.27),(0,0,0)); cam((0,-9,2.6),(0,0,.60),lens=112,res=(1200,760) if HI else (600,380)); fl=box('g',(30,30,.01),(0,0,-.006),mat('g','#ffffff'),0); fl.is_shadow_catcher=True; render('shelf-'+w); continue
        g,(W,D,H,t),red,met=build(); studio(.62,1.25); cam((-2.6,-8.2,4.6),(0,0,.86),lens=84,res=(1700,1500) if HI else (850,750))
        if w!='front' and w!='lid': fl=box('g',(30,30,.01),(0,0,-.006),mat('g','#ffffff'),0); fl.is_shadow_catcher=True
        if w=='open': fill()
        if w=='closed': lid(red,W,D,t,(0,0,H-.27),(0,0,0))
        if w=='front':
            fill(); [hide(o) for o in bpy.data.objects if o.type=='MESH' and o not in g['front']+g['left']]
        if w=='lid':
            [hide(o) for o in bpy.data.objects if o.type=='MESH']; lid(red,W,D,t,(0,0,H-.27),(0,0,0))
        render('box-'+w)
