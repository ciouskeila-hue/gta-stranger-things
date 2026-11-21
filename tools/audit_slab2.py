from PIL import Image
p=r"C:\Users\pc\Desktop\hawkins_03_corner.png"
im=Image.open(p).convert("RGB")
# the grey slab was around x=950+250=1200? from sh03 crop (950,430)+(250,180) => (1200,610). scan that area for uniform grey
def isgrey(c):
    r,g,b=c
    return abs(r-g)<12 and abs(g-b)<12 and 60<r<150
pts=[(x,y) for y in range(560,700,2) for x in range(1100,1400,2) if isgrey(im.getpixel((x,y)))]
if pts:
    xs=[q[0] for q in pts]; ys=[q[1] for q in pts]
    print("grey slab bbox:", (min(xs),min(ys)), (max(xs),max(ys)), "w",max(xs)-min(xs),"h",max(ys)-min(ys))
else: print("none found")
# also check scanning wider
pts=[(x,y) for y in range(450,760,2) for x in range(900,1500,2) if isgrey(im.getpixel((x,y)))]
xs=[q[0] for q in pts]; ys=[q[1] for q in pts]
print("wider grey bbox:", (min(xs),min(ys)), (max(xs),max(ys)), "count",len(pts))
