from pathlib import Path
from PIL import Image

src_dir = Path(r"C:\Users\pc\gta-web\godot\shots\gifcap\png")
dst_dir = Path(r"C:\Users\pc\Desktop\Mike_AAA_Verification_Screenshots")
dst_dir.mkdir(exist_ok=True)

mapping = [
    ("f00160.png", "01_Mike_1to1_HeadSculpt_HandsInPocket_FullBody.png"),
    ("f00320.png", "02_Mike_80s_BowlCut_FacialFeatures_CloseUp.png"),
    ("f00240.png", "03_NPC_Joyce_LookAt_IK_Conversation.png"),
    ("f00380.png", "04_TLOU_Breathing_GazeTracking_OTS_Reaction.png"),
]

for src_name, dst_name in mapping:
    im = Image.open(src_dir / src_name)
    im.save(dst_dir / dst_name)
    print("Saved:", dst_dir / dst_name)