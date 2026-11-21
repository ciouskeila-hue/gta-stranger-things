from PIL import Image
import sys
def stat(p, box, label):
    im = Image.open(p).convert("RGB")
    r = im.crop(box)
    px = list(r.getdata())
    n=len(px)
    avg = tuple(round(sum(c[i] for c in px)/n,1) for i in range(3))
    lum = round(sum(0.2126*c[0]+0.7152*c[1]+0.0722*c[2] for c in px)/n,1)
    mx = max(max(c) for c in px); mn=min(min(c) for c in px)
    print(f"{label:38s} avgRGB={avg} lum={lum} range={mn}-{mx}")
night=r"C:\Users\pc\Desktop\hawkins_07_night.png"
stat(night,(760,60,1100,200),"night SKY")
stat(night,(1560,140,1900,300),"night TREE canopy")
stat(night,(120,700,500,860),"night GRASS lawn")
stat(night,(380,900,520,1050),"night ROAD")
stat(night,(300,120,600,260),"night HOUSE roof")
stat(night,(1200,760,1350,860),"night hero hoodie")
day=r"C:\Users\pc\Desktop\hawkins_01_street.png"
stat(day,(200,60,560,200),"day SKY")
stat(day,(620,380,900,540),"day TREE canopy")
stat(day,(250,780,700,900),"day PAVEMENT")
stat(day,(700,900,1100,1020),"day ROAD")
stat(day,(1220,540,1600,700),"day GRASS verge")
stat(day,(820,980,900,1040),"hero feet shadow")
stat(day,(700,700,820,800),"hero legs")
