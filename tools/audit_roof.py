from PIL import Image
def L(c): return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
def stat(p, box, label):
    im=Image.open(p).convert("RGB"); px=list(im.crop(box).getdata()); n=len(px)
    lum=sum(L(c) for c in px)/n
    mx=max(L(c) for c in px); mn=min(L(c) for c in px)
    print(f"{label:34s} lum={lum:6.1f}  min={mn:5.1f} max={mx:5.1f}")
d=r"C:\Users\pc\Desktop"
# frame01 house: wall vs roof
stat(d+r"\hawkins_01_street.png",(200,470,420,600),"01 house WALL")
stat(d+r"\hawkins_01_street.png",(220,430,430,470),"01 house ROOF")
# frame02 blue house
stat(d+r"\hawkins_02_blocks.png",(1200,560,1420,640),"02 blue house WALL")
stat(d+r"\hawkins_02_blocks.png",(1230,450,1400,500),"02 blue house ROOF")
# frame02 maroon slab
stat(d+r"\hawkins_02_blocks.png",(1400,200,1800,400),"02 maroon slab WALL")
stat(d+r"\hawkins_02_blocks.png",(1400,40,1800,90),"02 maroon slab ROOF/cap")
# frame04 blown ground + black band
stat(d+r"\hawkins_04_frontage.png",(60,720,560,860),"04 BL pavement")
stat(d+r"\hawkins_04_frontage.png",(60,880,560,1000),"04 BL black band")
# frame05 near-black facade
stat(d+r"\hawkins_05_square.png",(1650,120,1850,400),"05 black facade")
