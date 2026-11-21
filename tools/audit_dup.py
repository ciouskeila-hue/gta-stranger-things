from PIL import Image, ImageChops
import statistics
p=r"C:\Users\pc\Desktop\hawkins_02_blocks.png"
im=Image.open(p).convert("RGB")
# take a tree clump template from the right side and search a band for replicas
def diff(a,b):
    d=ImageChops.difference(a,b).convert("L")
    px=list(d.getdata()); return sum(px)/len(px)
tmpl=im.crop((1760,940,1900,1060))  # 140x120 clump bottom-right
best=[]
for y in range(560,1060,10):
    for x in range(1600,1830,10):
        if abs(x-1760)<40 and abs(y-940)<40: continue
        c=im.crop((x,y,x+140,y+120))
        d=diff(tmpl,c)
        if len(best)<6: best.append((round(d,1),x,y)); best.sort()
        elif d<best[-1][0]: best[-1]=(round(d,1),x,y); best.sort()
print("lowest-difference copies of a 140x120 canopy patch (frame02):")
for d,x,y in best: print(f"  diff={d} at ({x},{y})")
