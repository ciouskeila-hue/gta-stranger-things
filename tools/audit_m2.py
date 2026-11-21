from PIL import Image
def stat(p, box, label):
    im=Image.open(p).convert("RGB"); r=im.crop(box); px=list(r.getdata()); n=len(px)
    avg=tuple(round(sum(c[i] for c in px)/n) for i in range(3))
    lum=round(sum(0.2126*c[0]+0.7152*c[1]+0.0722*c[2] for c in px)/n)
    white=sum(1 for c in px if min(c)>200)/n*100
    print(f"{label:32s} avg={avg} lum={lum} nearwhite={white:.1f}%")
d=r"C:\Users\pc\Desktop\hawkins_07_night.png"
stat(d,(1400,0,1900,120),"07 sky top-right")
stat(d,(300,0,700,100),"07 sky top-left")
stat(d,(760,930,1150,1000),"07 road/hard shadow")
stat(d,(1420,60,1620,300),"07 tree canopy right")
stat(d,(1250,120,1420,420),"07 brick wall")
stat(d,(1300,40,1900,110),"07 roof ridge")
d6=r"C:\Users\pc\Desktop\hawkins_06_spawn.png"
stat(d6,(150,700,700,900),"06 ground lower-left")
stat(d6,(1000,900,1600,1050),"06 pavement BR")
d4=r"C:\Users\pc\Desktop\hawkins_04_frontage.png"
stat(d4,(60,700,560,1000),"04 sidewalk BL")
stat(d4,(1200,880,1800,1060),"04 ground BR")
