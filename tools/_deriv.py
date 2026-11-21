import json,urllib.parse,urllib.request,time
API="https://commons.wikimedia.org/w/api.php"
t="File:Golden mime artist (Basilica di San Fedele, Lago di Como).webm"
p={"action":"query","format":"json","titles":t,"prop":"videoinfo","viprop":"url|size|derivatives"}
u=API+"?"+urllib.parse.urlencode(p)
r=urllib.request.Request(u,headers={"User-Agent":"gta-web-mocap/1.0"})
with urllib.request.urlopen(r,timeout=60) as f: j=json.loads(f.read().decode())
for pg in j["query"]["pages"].values():
    vi=pg.get("videoinfo",[{}])[0]
    print("orig:", vi.get("url"))
    for d in vi.get("derivatives",[]):
        print(d.get("transcodekey"), d.get("width"), d.get("type"), d.get("src")[:120])
