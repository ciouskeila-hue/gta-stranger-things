from PIL import Image
import math
p=r"C:\Users\pc\Desktop\hawkins_06_spawn.png"
im=Image.open(p).convert("RGB")
a,b,c,e = 1140,500,1240,560   # brick pier only
# find dark mortar lines: for each x, y of darkest pixel in the band
pts=[]
for x in range(a,c):
    besty=None;bestv=999
    for y in range(b,e):
        r,g,bl=im.getpixel((x,y)); v=0.2126*r+0.7152*g+0.0722*bl
        if v<bestv: bestv=v;besty=y
    if bestv<70: pts.append((x,besty))
print("mortar-line sample points:", pts[:6], "...", pts[-6:] if len(pts)>6 else "")
if len(pts)>10:
    xs=[q[0] for q in pts]; ys=[q[1] for q in pts]
    mx=sum(xs)/len(xs); my=sum(ys)/len(ys)
    num=sum((x-mx)*(y-my) for x,y in pts); den=sum((x-mx)**2 for x,y in pts) or 1
    print("mortar line slope dy/dx =", round(num/den,4), " => angle", round(math.degrees(math.atan(num/den)),2),"deg")
# brick tint variance: are bricks a repeating tiled photo?
regions=[(1160,470,1240,520),(1160,540,1240,590),(1160,610,1240,660)]
import statistics
for i,rg in enumerate(regions):
    px=list(im.crop(rg).getdata())
    avg=tuple(round(sum(q[k] for q in px)/len(px)) for k in range(3))
    print(f"brick band {i} avg RGB {avg}")
