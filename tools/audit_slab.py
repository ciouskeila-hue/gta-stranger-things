from PIL import Image
p=r"C:\Users\pc\Desktop\hawkins_02_blocks.png"
im=Image.open(p).convert("RGB")
w,h=im.size
# locate the dark maroon slab: low lum, red > blue, contiguous top-right region
def is_slab(c):
    r,g,b=c
    return (0.2126*r+0.7152*g+0.0722*b) < 85 and r > b+8 and r < 110
xs=[];ys=[]
for y in range(0,700,2):
    for x in range(1100,w,2):
        if is_slab(im.getpixel((x,y))): xs.append(x);ys.append(y)
print("slab approx bbox:", (min(xs),min(ys),max(xs),max(ys)), "covers", round(len(xs)/((1800/2)*(700/2))*100,1),"% of sampled area")
lum=sum(0.2126*im.getpixel((x,y))[0]+0.7152*im.getpixel((x,y))[1]+0.0722*im.getpixel((x,y))[2] for y in range(220,400,4) for x in range(1300,1700,4))
n=len(range(220,400,4))*len(range(1300,1700,4))
print("slab mean lum:", round(lum/n,1))
# texture of slab
from PIL import ImageFilter
sl=im.crop((1300,220,1700,400)).convert("L").filter(ImageFilter.FIND_EDGES)
px=list(sl.getdata()); print("slab edge energy:", round(sum(px)/len(px),2))
# frame01: worst tree region bottom edge - check for hard horizontal cut
p1=r"C:\Users\pc\Desktop\hawkins_01_street.png"
im1=Image.open(p1).convert("RGB")
print("frame01 column scans through the black tree (x=1290..1420):")
for x in (1300,1350,1400):
    col=[]
    for y in range(600,900,10):
        r,g,b=im1.getpixel((x,y)); col.append((y,round(0.2126*r+0.7152*g+0.0722*b)))
    print(" x",x,col)
