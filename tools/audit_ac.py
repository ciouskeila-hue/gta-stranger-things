from PIL import Image
import statistics
def autocorr_pitch(p, box, label):
    im=Image.open(p).convert("L").crop(box)
    w,h=im.size
    row=[im.getpixel((x,h//2)) for x in range(w)]
    m=sum(row)/len(row)
    row=[v-m for v in row]
    best=[]
    for lag in range(8,201):
        num=sum(row[i]*row[i+lag] for i in range(len(row)-lag))
        den=(sum(v*v for v in row[:len(row)-lag])**0.5)*(sum(v*v for v in row[lag:])**0.5) or 1
        best.append((num/den,lag))
    best.sort(reverse=True)
    print(f"{label}: top periodicity lags {[ (round(c,2),l) for c,l in best[:4]]}")
d=r"C:\Users\pc\Desktop"
autocorr_pitch(d+r"\hawkins_07_night.png",(200,900,1700,905),"07 night ground row")
autocorr_pitch(d+r"\hawkins_06_spawn.png",(100,1000,1700,1005),"06 pavement row")
autocorr_pitch(d+r"\hawkins_01_street.png",(100,1000,1700,1005),"01 road row")
