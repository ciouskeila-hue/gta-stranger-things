from pathlib import Path
from PIL import Image

src_dir = Path(r"C:\Users\pc\gta-web\godot\shots\gifcap\png")
dst_dir = Path(r"C:\Users\pc\Desktop\3A动画优化与麦克复刻验证截图")
dst_dir.mkdir(exist_ok=True)

# Frames of interest
# f00160: Mike reaction shot, full body, head tilt, eyes looking at Joyce, mop hair & straight nose, hands in pocket
# f00320: Mike cutscene close reaction, natural breathing, bowl-cut hair silhouette, jacket completely intact
# f00240: Joyce speaking, OTS view, looking at Mike, lively speaking stance
# f00380: Joyce close dialogue shot, face tracking Mike with inset comparison

mapping = [
    ("f00160.png", "01_麦克1比1头部雕刻与双手插兜全身照.png"),
    ("f00320.png", "02_麦克经典80年代蘑菇头与清秀五官特写.png"),
    ("f00240.png", "03_NPC乔伊斯注视麦克说话_动态对视IK.png"),
    ("f00380.png", "04_TLOU标准待机微呼吸与视线聚焦验证.png"),
]

for src_name, dst_name in mapping:
    src_file = src_dir / src_name
    if src_file.exists():
        im = Image.open(src_file)
        dst_file = dst_dir / dst_name
        im.save(dst_file)
        print(f"Copied {src_name} -> {dst_file}")
    else:
        print(f"Missing {src_file}")