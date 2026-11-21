from PIL import Image
import statistics
def pitch(p, y, x0, x1, label):
    im=Image.open(p).convert("RGB")
    row=[im.getpixel((x,y)) for x in range(x0,x1)]
    def q(c): return tuple(v//14 for v in c)
    runs=[];cur=1
    for i in range(1,len(row)):
        if q(row[i])==q(row[i-1]): cur+=1
        else: runs.append(cur);cur=1
    runs.append(cur)
    big=[r for r in runs if r>=6]
    print(f"{label}: n={len(big)} median={statistics.median(big) if big else 0:.0f}px max={max(big) if big else 0}px")
d4=r"C:\Users\pc\Desktop\hawkins_04_frontage.png"
pitch(d4,820,60,900,"04 pavement y=820")
pitch(d4,980,100,900,"04 pavement y=980")
pitch(d4,900,950,1750,"04 pavement right y=900")
d6=r"C:\Users\pc\Desktop\hawkins_06_spawn.png"
pitch(d6,760,120,700,"06 ground y=760")
pitch(d6,900,150,800,"06 ground y=900")
d1=r"C:\Users\pc\Desktop\hawkins_01_street.png"
pitch(d1,860,300,900,"01 walk y=860")
pitch(d1,960,300,900,"01 road y=960")

# hero silhouette height in frame 01: scan for dark pixels column-wise
def hero_bbox(p, box, thresh=80):
    im=Image.open(p).convert("RGB")
    a,b,c,e=box
    xs=[];ys=[]
    for y in range(b,e,2):
        for x in range(a,c,2):
            r,g,bl=im.getpixel((x,y))
            if 0.2126*r+0.7152*g+0.0722*bl < thresh:
                xs.append(x);ys.append(y)
    if not xs: return None
    return (min(xs),min(ys),max(xs),max(ys))
print("hero bbox f01 rough:", hero_bbox(d1,(700,600,900,1080)))
print("hero bbox f06 rough:", hero_bbox(d6,(820,560,1050,1080)))
print("hero bbox f08 rough:", hero_bbox(r"C:\Users\pc\Desktop\hawkins_08_driving.png",(600,640,900,1080)))
