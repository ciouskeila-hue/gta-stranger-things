from PIL import Image
p=r"C:\Users\pc\Desktop\hawkins_06_spawn.png"
im=Image.open(p).convert("RGB")
def L(c): return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]
# the pale door/pale rectangle at approx (1230..1290, 560..680) per house06 crop
print("scan x=1255 y 520..720:")
for y in range(520,721,10):
    c=im.getpixel((1255,y)); print(f"  y={y} {c} lum={L(c):5.1f}")
print()
print("scan y=620 x 1180..1360:")
for x in range(1180,1361,10):
    c=im.getpixel((x,620)); print(f"  x={x} {c} lum={L(c):5.1f}")
