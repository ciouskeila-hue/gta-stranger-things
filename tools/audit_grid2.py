from PIL import Image, ImageDraw
def grid(src, box, out, scale=2, step=50):
    im=Image.open(src).convert("RGB").crop(box); w,h=im.size
    im=im.resize((int(w*scale),int(h*scale)), Image.LANCZOS)
    d=ImageDraw.Draw(im)
    for x in range(0,w,step):
        d.line([(x*scale,0),(x*scale,h*scale)], fill=(255,0,255), width=1)
        d.text((x*scale+2,2), str(box[0]+x), fill=(255,255,0))
    for y in range(0,h,step):
        d.line([(0,y*scale),(w*scale,y*scale)], fill=(0,255,255), width=1)
        d.text((2,y*scale+2), str(box[1]+y), fill=(255,255,0))
    im.save(out); print("wrote",out,im.size)
d=r"C:\Users\pc\Desktop"; o=r"C:\Users\pc\gta-web\tools"
grid(d+r"\hawkins_07_night.png",(0,0,520,480),o+r"\grid07_tl.png",2,50)
grid(d+r"\hawkins_08_driving.png",(0,540,760,1080),o+r"\grid08_bl.png",1.4,50)
grid(d+r"\hawkins_06_spawn.png",(520,380,1000,760),o+r"\grid06_tree.png",2,50)
