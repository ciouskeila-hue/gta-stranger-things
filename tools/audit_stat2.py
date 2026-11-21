from PIL import Image
def stat(p, box, label):
    im = Image.open(p).convert("RGB")
    r = im.crop(box); px=list(r.get_flattened_data()) if hasattr(r,'get_flattened_data') else list(r.getdata())
    n=len(px); avg=tuple(round(sum(c[i] for c in px)/n,1) for i in range(3))
    lum=round(sum(0.2126*c[0]+0.7152*c[1]+0.0722*c[2] for c in px)/n,1)
    white=sum(1 for c in px if min(c)>225)/n
    print(f"{label:34s} avg={avg} lum={lum} pct_near_white={white*100:.1f}%")
d=r"C:\Users\pc\Desktop\hawkins_01_street.png"
stat(d,(300,760,900,880),"01 pavement foreground")
stat(d,(1150,700,1500,820),"01 pavement right")
stat(d,(200,650,420,760),"01 lawn left")
d3=r"C:\Users\pc\Desktop\hawkins_03_corner.png"
stat(d3,(120,620,760,820),"03 pavement center")
stat(d3,(1050,560,1750,760),"03 asphalt")
stat(d3,(900,660,1300,760),"03 hard shadow band")
d4=r"C:\Users\pc\Desktop\hawkins_04_frontage.png"
stat(d4,(300,780,1200,1000),"04 plaza ground")
d5=r"C:\Users\pc\Desktop\hawkins_05_square.png"
stat(d5,(300,700,1300,1000),"05 plaza")
stat(d5,(1400,700,1850,900),"05 lawn right")
d7=r"C:\Users\pc\Desktop\hawkins_07_night.png"
stat(d7,(1400,880,1850,1010),"07 lawn night")
stat(d7,(300,820,700,960),"07 luminous patch")

# fog/sky strip far vs near ground
stat(d,(150,240,450,300),"01 sky low")
stat(d,(150,60,450,140),"01 sky top")
stat(d3,(300,430,700,470),"03 far horizon haze")
