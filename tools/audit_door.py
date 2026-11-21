from PIL import Image
def lum(p,x,y):
    r,g,b=Image.open(p).convert("RGB").getpixel((x,y)); return 0.2126*r+0.7152*g+0.0722*b
# column scan: find vertical dark/light runs along a column to locate door top/bottom
def runs(p,x,y0,y1,thresh):
    im=Image.open(p).convert("RGB"); seq=[]
    for y in range(y0,y1):
        r,g,b=im.getpixel((x,y)); seq.append(0.2126*r+0.7152*g+0.0722*b<thresh)
    out=[];cur=seq[0];start=y0
    for i,v in enumerate(seq[1:],1):
        if v!=cur:
            out.append((start,y0+i-1,cur)); cur=v; start=y0+i
    out.append((start,y1-1,cur)); return [o for o in out if o[1]-o[0]>6]
d4=r"C:\Users\pc\Desktop\hawkins_04_frontage.png"
print("f04 column x=380 dark runs (door/window):", runs(d4,380,380,900,95))
print("f04 column x=830:", runs(d4,830,380,900,95))
d6=r"C:\Users\pc\Desktop\hawkins_06_spawn.png"
print("f06 column x=1230 (house door):", runs(d6,1230,430,780,95))
print("f06 column x=700 (hero):", runs(d6,700,520,900,95))
