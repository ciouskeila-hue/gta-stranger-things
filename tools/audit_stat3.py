from PIL import Image
def stat(p, box, label):
    im=Image.open(p).convert("RGB"); r=im.crop(box)
    px=list(r.getdata()); n=len(px)
    avg=tuple(round(sum(c[i] for c in px)/n,1) for i in range(3))
    lum=round(sum(0.2126*c[0]+0.7152*c[1]+0.0722*c[2] for c in px)/n,1)
    print(f"{label:30s} avgRGB={avg} lum={lum}")
p2=r"C:\Users\pc\Desktop\hawkins_02_blocks.png"
stat(p2,(300,430,1200,470),"02 road strip")
stat(p2,(300,470,1200,520),"02 pavement strip")
stat(p2,(200,560,700,660),"02 lawn")
p1=r"C:\Users\pc\Desktop\hawkins_01_street.png"
stat(p1,(560,900,1100,940),"01 road strip near")
stat(p1,(560,820,1100,860),"01 sidewalk strip")
p5=r"C:\Users\pc\Desktop\hawkins_05_square.png"
stat(p5,(400,640,1200,680),"05 road far strip")
p8=r"C:\Users\pc\Desktop\hawkins_08_driving.png"
stat(p8,(200,850,1500,900),"08 road near")
p7=r"C:\Users\pc\Desktop\hawkins_07_night.png"
stat(p7,(700,950,1200,1000),"07 road near")
# brick wall scale check: sample variance
im=Image.open(p2).convert("L").crop((1600,150,1900,300))
print("brick wall local std (higher=texture visible):", round(__import__('statistics').pstdev(list(im.getdata())),1))
im2=Image.open(p1).convert("L").crop((240,560,420,700))
print("frame01 wall std:", round(__import__('statistics').pstdev(list(im2.getdata())),1))
