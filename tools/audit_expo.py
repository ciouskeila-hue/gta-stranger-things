from PIL import Image
def stat(p, box, label):
    im=Image.open(p).convert("RGB"); px=list(im.crop(box).getdata()); n=len(px)
    lum=sum(0.2126*c[0]+0.7152*c[1]+0.0722*c[2] for c in px)/n
    print(f"{label:26s} lum={lum:6.1f}")
d=r"C:\Users\pc\Desktop"
for f,n in [("01_street","01"),("02_blocks","02"),("03_corner","03"),("04_frontage","04"),("05_square","05"),("06_spawn","06"),("08_driving","08")]:
    stat(d+rf"\hawkins_{f}.png",(500,1010,1400,1070),f"{n} near-ground y1010-1070")
print()
stat(d+r"\hawkins_01_street.png",(100,120,600,320),"01 sky zone")
stat(d+r"\hawkins_04_frontage.png",(100,120,600,320),"04 sky zone")
stat(d+r"\hawkins_06_spawn.png",(100,120,600,320),"06 sky zone")
