import urllib.request
import json
import re

uid = "f1df4e59008c4d82b33c996b2fdb788d"
url = f"https://sketchfab.com/3d-models/none-{uid}"
req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
try:
    with urllib.request.urlopen(req, timeout=15) as resp:
        html = resp.read().decode('utf-8', errors='ignore')
    print("Fetched HTML:", len(html))
    
    # Search for all url patterns
    urls = re.findall(r'https://[^"\'\s]+\.(?:bin|binz|gltf|glb|zip|png|jpg|jpeg)', html)
    print("Found urls:", len(urls))
    for u in urls[:15]:
        print("  ", u)
except Exception as e:
    print("Fetch error:", e)