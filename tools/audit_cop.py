from PIL import Image
p=r"C:\Users\pc\Desktop\hawkins_07_night.png"
im=Image.open(p).convert("RGB")
def bright(c): return min(c)>150
pts=[(x,y) for y in range(380,470) for x in range(330,560) if bright(im.getpixel((x,y)))]
xs=[q[0] for q in pts]; ys=[q[1] for q in pts]
print("white coping bar bbox:", (min(xs),min(ys)),(max(xs),max(ys)), "w",max(xs)-min(xs),"h",max(ys)-min(ys))
# sample colours
for x in (360,380,400,420):
    print(x, im.getpixel((x,410)))
