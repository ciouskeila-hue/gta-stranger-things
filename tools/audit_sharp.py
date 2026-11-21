from PIL import Image, ImageFilter
import math
def sharp(p,box,label):
    im=Image.open(p).convert("L").crop(box)
    e=im.filter(ImageFilter.FIND_EDGES)
    px=list(e.getdata())
    g=sum(px)/len(px)
    # fraction of pixels with gradient > 20
    strong=sum(1 for v in px if v>20)/len(px)*100
    print(f"{label:34s} mean_edge={g:5.1f}  pct_edge>20={strong:5.1f}%")
d=r"C:\Users\pc\Desktop"
sharp(d+r"\hawkins_06_spawn.png",(820,430,1200,780),"06 house+tree")
sharp(d+r"\hawkins_01_street.png",(1150,300,1650,660),"01 foliage")
sharp(d+r"\hawkins_04_frontage.png",(900,600,1500,900),"04 ground")
sharp(d+r"\hawkins_02_blocks.png",(1240,300,1700,620),"02 ground/tree")
sharp(d+r"\hawkins_07_night.png",(1300,60,1900,420),"07 night foliage")
