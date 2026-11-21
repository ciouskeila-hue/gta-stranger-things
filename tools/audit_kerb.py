from PIL import Image
d=r"C:\Users\pc\Desktop"
def L(c): return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
# hero standing height in frame 06 measured against kerb/sidewalk
im=Image.open(d+r"\hawkins_06_spawn.png").convert("RGB")
# find the kerb face (bright white horizontal band) rows near x=1450
print("f06 x=1450 vertical profile y 830..920:")
for y in range(830,921,6):
    print("  ",y,im.getpixel((1450,y)), round(L(im.getpixel((1450,y)))))
im8=Image.open(d+r"\hawkins_08_driving.png").convert("RGB")
print("f08 x=800 vertical profile y 900..1000 (kerb height):")
for y in range(900,1001,6):
    print("  ",y,im8.getpixel((800,y)), round(L(im8.getpixel((800,y)))))
