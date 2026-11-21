import math, random, os
from PIL import Image, ImageDraw

os.makedirs(r"C:\Users\pc\gta-web\godot\assets\fx", exist_ok=True)

size = (512, 512)
img = Image.new("RGBA", size, (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

random.seed(42)
cx, cy = 256, 256
for _ in range(80):
    rad = random.uniform(8, 65)
    angle = random.uniform(0, 6.283)
    dist = random.gauss(0, 90)
    x = cx + math.cos(angle) * dist
    y = cy + math.sin(angle) * dist
    r = random.uniform(4, 28)
    mud_rgb = (random.randint(55, 85), random.randint(38, 58), random.randint(22, 38))
    alpha = random.randint(180, 245)
    draw.ellipse([x - r, y - r, x + r, y + r], fill=(*mud_rgb, alpha))

for _ in range(400):
    angle = random.uniform(0, 6.283)
    dist = random.uniform(20, 220)
    x = cx + math.cos(angle) * dist
    y = cy + math.sin(angle) * dist
    r = random.uniform(1.5, 6.0)
    mud_rgb = (random.randint(48, 75), random.randint(32, 50), random.randint(18, 32))
    alpha = random.randint(140, 230)
    draw.ellipse([x - r, y - r, x + r, y + r], fill=(*mud_rgb, alpha))

mud_path = r"C:\Users\pc\gta-web\godot\assets\fx\mud_splatter.png"
img.save(mud_path)
print("Saved mud splatter texture to:", mud_path)