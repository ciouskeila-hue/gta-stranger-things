from PIL import Image
p=r"C:\Users\pc\Desktop\hawkins_06_spawn.png"
im=Image.open(p).convert("RGB")
def bbox(box,pred,step=1):
    a,b,c,e=box; xs=[];ys=[]
    for y in range(b,e,step):
        for x in range(a,c,step):
            if pred(im.getpixel((x,y))): xs.append(x);ys.append(y)
    return (min(xs),min(ys),max(xs),max(ys),max(xs)-min(xs),max(ys)-min(ys)) if xs else None
dark=lambda c: 0.2126*c[0]+0.7152*c[1]+0.0722*c[2] < 55
print("hero:", bbox((560,540,880,1080),dark))
print("house door (dark rect in blue wall):", bbox((1180,560,1300,800),dark))
print("house wall extent (blue-grey):", bbox((1100,420,1700,800), lambda c: c[2]>=c[0] and 70<0.2126*c[0]+0.7152*c[1]+0.0722*c[2]<150,2))
