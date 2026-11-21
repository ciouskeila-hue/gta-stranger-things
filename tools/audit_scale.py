from PIL import Image
def bbox(p, box, pred):
    im=Image.open(p).convert("RGB"); a,b,c,e=box
    xs=[];ys=[]
    for y in range(b,e):
        for x in range(a,c):
            if pred(im.getpixel((x,y))): xs.append(x);ys.append(y)
    if not xs: return None
    return (min(xs),min(ys),max(xs),max(ys),max(xs)-min(xs),max(ys)-min(ys))
dark=lambda c: 0.2126*c[0]+0.7152*c[1]+0.0722*c[2] < 70
p6=r"C:\Users\pc\Desktop\hawkins_06_spawn.png"
print("frame06 hero bbox (x0,y0,x1,y1,w,h):", bbox(p6,(600,560,860,1070),dark))
p8=r"C:\Users\pc\Desktop\hawkins_08_driving.png"
print("frame08 hero bbox:", bbox(p8,(380,660,700,1070),dark))
print("frame08 car bbox (blue-ish body):", bbox(p8,(960,780,1330,1000),lambda c: c[2]>c[0]+18 and c[2]>70))
# kerb / pavement white
print("frame08 near-white pavement bbox:", bbox(p8,(900,950,1500,1075),lambda c: min(c)>185))
