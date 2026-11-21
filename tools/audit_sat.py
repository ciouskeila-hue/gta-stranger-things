from PIL import Image
import colorsys
def sat(p,box,label):
    im=Image.open(p).convert("RGB"); px=list(im.crop(box).getdata())
    ss=[];vs=[]
    for r,g,b in px:
        h,s,v=colorsys.rgb_to_hsv(r/255,g/255,b/255); ss.append(s);vs.append(v)
    print(f"{label:30s} meanSat={sum(ss)/len(ss)*100:5.1f}%  meanVal={sum(vs)/len(vs)*100:5.1f}%")
d=r"C:\Users\pc\Desktop"
sat(d+r"\hawkins_07_night.png",(300,700,1200,1000),"07 night ground")
sat(d+r"\hawkins_07_night.png",(700,60,1100,200),"07 night sky")
sat(d+r"\hawkins_01_street.png",(300,700,1200,1000),"01 day ground")
sat(d+r"\hawkins_08_driving.png",(200,800,900,1050),"08 road")
sat(d+r"\hawkins_05_square.png",(300,700,1200,1000),"05 plaza")
# check for the cyan streak rows in night ground
im=Image.open(d+r"\hawkins_07_night.png").convert("RGB")
print("night ground column x=800, y 880..1000:")
for y in range(880,1000,8):
    r,g,b=im.getpixel((800,y)); print(f"  y={y} {r,g,b}")
