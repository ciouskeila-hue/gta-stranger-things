from PIL import Image, ImageDraw
def grid(src, box, out, step=50):
    im=Image.open(src).convert("RGB").crop(box)
    w,h=im.size
    im=im.resize((w*2,h*2), Image.LANCZOS)
    d=ImageDraw.Draw(im)
    for x in range(0,w,step):
        c=(255,0,255) if (x//step)%2==0 else (0,255,255)
        d.line([(x*2,0),(x*2,h*2)], fill=c, width=1)
        d.text((x*2+2,2), str(box[0]+x), fill=(255,255,0))
    for y in range(0,h,step):
        c=(255,0,255) if (y//step)%2==0 else (0,255,255)
        d.line([(0,y*2),(w*2,y*2)], fill=c, width=1)
        d.text((2,y*2+2), str(box[1]+y), fill=(255,255,0))
    im.save(out); print("wrote", out, im.size)
d=r"C:\Users\pc\Desktop"
o=r"C:\Users\pc\gta-web\tools"
grid(d+r"\hawkins_02_blocks.png", (1240,260,1720,620), o+r"\grid02_trees.png", 50)
grid(d+r"\hawkins_01_street.png", (1150,300,1650,660), o+r"\grid01_trees.png", 50)
