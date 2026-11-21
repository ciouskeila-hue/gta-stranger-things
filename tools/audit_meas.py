from PIL import Image
p=r"C:\Users\pc\Desktop\hawkins_02_blocks.png"
im=Image.open(p).convert("RGB")
def bbox(box,pred):
    a,b,c,e=box; xs=[];ys=[]
    for y in range(b,e):
        for x in range(a,c):
            if pred(im.getpixel((x,y))): xs.append(x);ys.append(y)
    return (min(xs),min(ys),max(xs),max(ys),max(xs)-min(xs),max(ys)-min(ys)) if xs else None
# maroon slab
slab=bbox((1150,20,1920,700), lambda c: c[0]>60 and c[0]<130 and c[0]>c[2]+25 and abs(c[0]-c[1])>10)
print("maroon slab bbox:", slab)
# blue house
blue=bbox((1200,420,1420,700), lambda c: c[2]>c[0]+18 and c[2]>90)
print("blue house bbox:", blue)
# door: dark brown inside house
door=bbox((1290,540,1340,660), lambda c: 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]<75)
print("blue house door bbox:", door)
# ghost rectangles on slab: look for near-uniform light grey patches
pts=[(x,y) for y in range(150,420) for x in range(1500,1750) if abs(im.getpixel((x,y))[0]-im.getpixel((x,y))[2])<6 and im.getpixel((x,y))[0]>115]
print("grey ghost pixel count in slab band:", len(pts))
if pts:
    xs=[q[0] for q in pts]; ys=[q[1] for q in pts]
    print("ghost patch extent:", (min(xs),min(ys)),(max(xs),max(ys)))
