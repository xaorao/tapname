# Labelled contact sheet: python3 sheet.py out.png cols width height files...
import sys
from PIL import Image, ImageDraw, ImageFont
out, cols, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
fs = sys.argv[5:]
f = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 20)
rows = (len(fs) + cols - 1) // cols
s = Image.new("RGB", (cols * (W + 8), rows * (H + 34)), "white")
d = ImageDraw.Draw(s)
for i, fn in enumerate(fs):
    im = Image.open(fn).convert("RGB")
    im = im.resize((W, int(im.height * W / im.width))).crop((0, 0, W, H))
    x, y = (i % cols) * (W + 8), (i // cols) * (H + 34)
    d.text((x + 4, y + 6), fn.split("/")[-1][:-4][-48:], fill="black", font=f)
    s.paste(im, (x, y + 34))
s.save(out)
print(out, len(fs))
