from PIL import Image
import numpy as np

img3 = Image.open(r"C:\Users\pc\Desktop\GTA_Overhaul_Verification_Screenshots\03_sweat_and_mud_splatter.png")
img4 = Image.open(r"C:\Users\pc\Desktop\GTA_Overhaul_Verification_Screenshots\04_water_wash_clean_mud.png")

diff = np.abs(np.array(img3).astype(int) - np.array(img4).astype(int))
print("Max diff between 03 and 04:", np.max(diff))
print("Mean diff between 03 and 04:", np.mean(diff))

img1 = Image.open(r"C:\Users\pc\Desktop\GTA_Overhaul_Verification_Screenshots\01_gta6_close_ots_natural_arms.png")
img2 = Image.open(r"C:\Users\pc\Desktop\GTA_Overhaul_Verification_Screenshots\02_gta_running_natural_arm_swing.png")
diff_run = np.abs(np.array(img1).astype(int) - np.array(img2).astype(int))
print("Max diff between 01 and 02:", np.max(diff_run))
print("Mean diff between 01 and 02:", np.mean(diff_run))
