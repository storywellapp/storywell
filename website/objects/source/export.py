# Trims the renders and saves them as the pictures the site uses.
import sys,os
from PIL import Image,ImageChops
R='work/ren/'; T='work/tex/'; O=sys.argv[1]; os.makedirs(O,exist_ok=True)
def save(im,n,w,q=84): 
    if im.width>w: im=im.resize((w,round(im.height*w/im.width)),Image.LANCZOS)
    im.save(f'{O}/{n}.webp',quality=q,method=6); print(n,im.size,os.path.getsize(f'{O}/{n}.webp')//1024,'KB')
def bbox(im,t=6): return im.getchannel('A').point(lambda v:255 if v>t else 0).getbbox()
op=Image.open(R+'box-open.png').convert('RGBA'); fr=Image.open(R+'box-front.png').convert('RGBA'); lid=Image.open(R+'box-lid.png').convert('RGBA')
# one frame for all the box layers, so they line up; the shadow fades to nothing before the edge
b=bbox(fr); m=int((b[2]-b[0])*.17); c=(max(0,b[0]-m),max(0,bbox(lid)[1]-10),min(op.width,b[2]+int(m*1.35)),min(op.height,b[3]+int(m*.42)))
def edge(im,f=70):
    from PIL import ImageDraw,ImageFilter
    k=Image.new('L',im.size,0); ImageDraw.Draw(k).rectangle((f,0,im.width-f,im.height-f),fill=255); k=k.filter(ImageFilter.GaussianBlur(f*.42)); im.putalpha(ImageChops.multiply(im.getchannel('A'),k)); return im
back=op.crop(c); front=op.copy(); front.putalpha(fr.getchannel('A')); solid=op.copy(); 
save(edge(back.copy()),'box-back',1400); save(front.crop(c),'box-front',1400); save(lid.crop(c),'box-lid',1400)
print('frame',c,'aspect',(c[2]-c[0])/(c[3]-c[1]))
for n,w in (('cassette',760),('fan',700),('key',520),('letter',860),('record',760),('program',640),('slide',620),('sign',820),('recorder',1000),('recorder-play',1000)):
    im=Image.open(R+n+'.png').convert('RGBA'); 
    if n.startswith('recorder'): im=im.crop(bbox(Image.open(R+'recorder.png').convert('RGBA')))
    else: im=im.crop(bbox(im))
    save(im,n,w)
for n in ('j1','j12','j17','j19','j46','j31','j48','c18','c22','j45'):
    f=R+f'print-{n}.png'
    if os.path.exists(f) and os.path.getsize(f)>3e5: im=Image.open(f).convert('RGBA'); save(im.crop(bbox(im)),'print-'+n,700)
for n in ('mama','museum','talks','now','artist'):
    im=Image.open(R+f'shelf-{n}.png').convert('RGBA'); b=bbox(im,235); im=im.crop((b[0]-60,b[1],b[2]+60,b[3]+2)); save(im,'shelf-'+n,900)
for i in range(6):
    f=R+f'reel-{i}.png'
    if os.path.exists(f): im=Image.open(f).convert('RGBA'); print('reel',im.size); save(im,f'reel-{i}',400)
for n,w in (('env',900),('prog',560)): save(Image.open(T+n+'.png').convert('RGB'),n,w)
for n in ('j1','j12','j17','j19','j46','j31','j48','c18','c22','j45','j30','j9','j49','j5','j77'):
    im=Image.open(T+f'p-{n}.png').convert('RGB'); im=im.crop((54,54,im.width-54,im.height-54)); save(im,'photo-'+n,900,80)

im=Image.open(R+'box-closed.png').convert('RGBA'); save(edge(im.crop(c)),'box-closed',1400)
