import re,urllib.request,json
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
url="https://mixkit.co/free-stock-video/walking/"
h=urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":UA}),timeout=45).read().decode("utf-8","replace")
blocks=re.split(r'data-item-grid--video-player-item-id-value="', h)[1:]
rows=[]
for b in blocks:
    vid=b.split('"')[0]
    m=re.search(r'item-grid-video-player__overlay-video-title">\s*(.*?)\s*</span>', b, re.S)
    d=re.search(r'item-grid-video-player__overlay-video-description">\s*(.*?)\s*</span>', b, re.S)
    rows.append((vid,(m.group(1) if m else "")[:50],(d.group(1) if d else "")[:70]))
print("grid items:",len(rows),"unique:",len({r[0] for r in rows}))
for r in rows[:8]: print(r)
