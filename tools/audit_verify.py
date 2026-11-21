from PIL import Image
def L(c): return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
d=r"C:\Users\pc\Desktop"
im=Image.open(d+r"\hawkins_07_night.png").convert("RGB")
print("night: vertical profile under lamp at x=300 (lamp head ~y=110):")
for y in range(150,1050,50):
    c=im.getpixel((300,y)); print(f"   y={y:4d} rgb={c} lum={L(c):5.1f}")
print()
im4=Image.open(d+r"\hawkins_04_frontage.png").convert("RGB")
print("frame04 x=300 vertical y 760..1000:")
for y in range(760,1001,20):
    c=im4.getpixel((300,y)); print(f"   y={y} rgb={c} lum={L(c):5.1f}")
