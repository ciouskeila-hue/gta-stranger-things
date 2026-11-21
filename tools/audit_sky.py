from PIL import Image
d=r"C:\Users\pc\Desktop\hawkins_01_street.png"
im=Image.open(d).convert("RGB")
print("frame01 vertical sky scan at x=500:")
for y in range(0,420,30):
    print(f"  y={y:4d} {im.getpixel((500,y))}")
d3=r"C:\Users\pc\Desktop\hawkins_03_corner.png"
im3=Image.open(d3).convert("RGB")
print("frame03 vertical scan at x=1500:")
for y in range(0,420,30):
    print(f"  y={y:4d} {im3.getpixel((1500,y))}")
d5=r"C:\Users\pc\Desktop\hawkins_05_square.png"
im5=Image.open(d5).convert("RGB")
print("frame05 vertical scan at x=1900:")
for y in range(0,420,30):
    print(f"  y={y:4d} {im5.getpixel((1900,y))}")
