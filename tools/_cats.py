import json,time,urllib.parse,urllib.request
API="https://commons.wikimedia.org/w/api.php"
UA="gta-web-mocap/1.0"
def api(p):
    u=API+"?"+urllib.parse.urlencode(p)
    for _ in range(5):
        try:
            r=urllib.request.Request(u,headers={"User-Agent":UA})
            with urllib.request.urlopen(r,timeout=45) as f: return json.loads(f.read().decode())
        except Exception as e:
            print("retry",e); time.sleep(6)
    return {}
out=[]
cont=None
for _ in range(6):
    p={"action":"query","format":"json","list":"allcategories","acprefix":"Videos of ","aclimit":"500"}
    if cont: p["acfrom"]=cont
    j=api(p)
    for c in j.get("query",{}).get("allcategories",[]):
        out.append(c["*"])
    if "continue" in j: cont=j["continue"].get("acfrom")
    else: break
for c in out: print(c)
