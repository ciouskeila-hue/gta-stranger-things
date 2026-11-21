from PIL import Image, ImageChops
import colorsys, statistics
d=r"C:\Users\pc\Desktop"
# proper duplicate-tree search frame03
im=Image.open(d+r"\hawkins_03_corner.png").convert("RGB")
def diff(a,b):
    return sum(ImageChops.difference(a,b).convert("L").getdata())/ (a.size[0]*a.size[1])
tmpl=im.crop((150,150,290,290))
res=[]
for y in range(120,400,8):
    for x in range(300,1800,8):
        res.append((diff(tmpl,im.crop((x,y,x+140,y+140))),x,y))
res.sort()
print("frame03: closest matches to canopy patch at (150,150):")
for dv,x,y in res[:6]: print(f"   diff={dv:.1f} at ({x},{y})")
print("frame03: worst (most different) for reference:", f"{res[-1][0]:.1f}")

# night hue analysis - is everything one hue?
def hue_hist(p,box,label):
    im2=Image.open(p).convert("RGB"); px=list(im2.crop(box).getdata())
    hs=[]
    for r,g,b in px:
        h,s,v=colorsys.rgb_to_hsv(r/255,g/255,b/255)
        if s>0.25 and v>0.06: hs.append(h*360)
    print(f"{label:26s} n={len(hs):6d} median_hue={statistics.median(hs):5.0f}deg  IQR={statistics.quantiles(hs,n=4)[2]-statistics.quantiles(hs,n=4)[0]:5.0f}deg")
hue_hist(d+r"\hawkins_07_night.png",(100,600,1800,1050),"07 night ground")
hue_hist(d+r"\hawkins_07_night.png",(900,100,1800,400),"07 night buildings/trees")
hue_hist(d+r"\hawkins_01_street.png",(100,600,1800,1050),"01 day ground")
