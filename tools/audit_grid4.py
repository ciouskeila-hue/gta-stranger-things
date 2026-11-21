from PIL import Image, ImageDraw
d=r"C:\Users\pc\Desktop"; o=r"C:\Users\pc\gta-web\tools"
def grid(src, box, out, scale=2, step=50):
    im=Image.open(src).convert("RGB").crop(box); w,h=im.size
    im=im.resize((int(w*scale),int(h*scale)), Image.LANCZOS)
    g=ImageDraw.Draw(im)
    for x in range(0,w,step):
        g.line([(x*scale,0),(x*scale,h*scale)], fill=(255,0,255))
        g.text((x*scale+2,2), str(box[0]+x), fill=(255,255,0))
    for y in range(0,h,step):
        g.line([(0,y*scale),(w*scale,y*scale)], fill=(0,255,255))
        g.text((2,y*scale+2), str(box[1]+y), fill=(255,255,0))
    im.save(out); print("wrote",out,im.size)
grid(d+r"\hawkins_06_spawn.png",(560,540,1000,820),o+r"\g06_housebase.png",2,50)
grid(d+r"\hawkins_07_night.png",(1150,380,1750,780),o+r"\g07_houses.png",1.5,50)
