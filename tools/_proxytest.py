import os,sys
sys.path.insert(0,r"C:\Users\pc\gta-web\tools")
import importlib.util
spec=importlib.util.spec_from_file_location("ep", r"C:\Users\pc\gta-web\tools\exmr_pipeline.py")
ep=importlib.util.module_from_spec(spec); spec.loader.exec_module(ep)
s=ep.make_session(direct=True)
s.proxies={"http":"http://127.0.0.1:7897","https":"http://127.0.0.1:7897"}
fd=ep.video_ref(s, r"C:\Users\pc\gta-web\dl\mixkit\mk5065.mp4")
res=ep.reconstruct(s, fd)
print("slots:", len(res))
ref=ep.extract_bvh_ref(res)
print("bvh ref:", bool(ref))
