import json,urllib.parse,urllib.request
API="https://commons.wikimedia.org/w/api.php"
t="File:Golden mime artist (Basilica di San Fedele, Lago di Como).webm"
p={"action":"query","format":"json","titles":t,"prop":"videoinfo","viprop":"url|size|derivatives"}
u=API+"?"+urllib.parse.urlencode(p)
r=urllib.request.Request(u,headers={"User-Agent":"gta-web-mocap/1.0"})
with urllib.request.urlopen(r,timeout=60) as f: j=json.loads(f.read().decode())
for pg in j["query"]["pages"].values():
    vi=pg.get("videoinfo",[{}])[0]
    for d in vi.get("derivatives",[]):
        if d.get("transcodekey")=="480p.vp9.webm":
            urllib.request.urlretrieve(d["src"], r"C:\Users\pc\gta-web\dl\mocap\mime480.webm")
            print("saved", d["src"][:150])
