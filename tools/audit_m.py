from PIL import Image
import statistics
d=r"C:\Users\pc\Desktop\hawkins_07_night.png"
im=Image.open(d).convert("RGB")
# block run-length along a horizontal scan through the ground
for y in (700,820,950):
    row=[im.getpixel((x,y)) for x in range(200,1700)]
    runs=[]; cur=1
    def q(c): return tuple(v//18 for v in c)
    for i in range(1,len(row)):
        if q(row[i])==q(row[i-1]): cur+=1
        else: runs.append(cur); cur=1
    runs.append(cur)
    runs=[r for r in runs if r>=8]
    print(f"y={y} ground hue-blocks: n={len(runs)} median_width={statistics.median(runs):.0f}px max={max(runs)}px")

# near-white fringe pixels in canopy
d3=r"C:\Users\pc\Desktop\hawkins_03_corner.png"
im3=Image.open(d3).convert("RGB")
def whiteness(px): return sum(1 for c in px if min(c)>195)/len(px)
regions={"03 canopy (600,80)-(1050,330)":(600,80,1050,330),
         "03 canopy (1150,100)-(1500,340)":(1150,100,1500,340),
         "01 canopy (1220,300)-(1500,560)":(1220,300,1500,560)}
for k,(a,b,c,e) in regions.items():
    p=im3 if k.startswith("03") else Image.open(r"C:\Users\pc\Desktop\hawkins_01_street.png").convert("RGB")
    px=list(p.crop((a,b,c,e)).getdata())
    print(f"{k}: near-white px = {whiteness(px)*100:.1f}%")
