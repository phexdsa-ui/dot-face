# Builds the launcher icon: four coloured heads in the corners looking at the middle, a centre head inside the menu ring.
import math
from PIL import Image, ImageDraw, ImageFilter, ImageChops
S = 1024
def head(name, color, size, boost=2.2):
    im = Image.open(f'/tmp/ic/{name}.png').convert('L').crop((130, 60, 590, 660))
    im = im.point(lambda v: min(255, int(v * boost)))
    im = im.resize((int(size * 460 / 600), size), Image.LANCZOS)
    col = Image.new('RGBA', im.size, color + (255,))
    fade = Image.new('L', im.size, 0); ImageDraw.Draw(fade).ellipse((im.width*0.06, im.height*0.03, im.width*0.94, im.height*0.97), fill=255)
    fade = fade.filter(ImageFilter.GaussianBlur(im.width*0.06))
    col.putalpha(ImageChops.multiply(im, fade))
    return col
bg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(bg)
d.ellipse((0, 0, S - 1, S - 1), fill=(11, 18, 32, 255))
# soft glow in the middle
glow = Image.new('RGBA', (S, S), (0, 0, 0, 0)); g = ImageDraw.Draw(glow)
g.ellipse((280, 280, 744, 744), fill=(60, 110, 255, 70)); glow = glow.filter(ImageFilter.GaussianBlur(90))
bg = Image.alpha_composite(bg, glow)
corner = 300
pos = {'tl': (130, 110), 'tr': (S - 130 - 242, 110), 'bl': (130, S - 100 - corner), 'br': (S - 130 - 242, S - 100 - corner)}
cols = {'tl': (255, 110, 170), 'tr': (255, 190, 70), 'bl': (90, 230, 140), 'br': (180, 130, 255)}
for k, (x, y) in pos.items():
    bg.alpha_composite(head(k, cols[k], corner, 3.6), (x, y))
# menu ring around the centre head
ring = ImageDraw.Draw(bg)
cx, cy, R = S // 2, S // 2 + 10, 190
ringcols = [(255,110,170),(255,190,70),(90,230,140),(76,140,255),(180,130,255),(120,220,255),(255,90,90)]
ring.ellipse((cx - R - 46, cy - R - 46, cx + R + 46, cy + R + 46), fill=(11, 18, 32, 235))
for i, c in enumerate(ringcols):
    a = -math.pi / 2 + i * 2 * math.pi / 7
    x, y = cx + R * math.cos(a), cy + R * math.sin(a)
    ring.ellipse((x - 34, y - 34, x + 34, y + 34), fill=c + (255,))
    ring.ellipse((x - 14, y - 14, x + 14, y + 14), fill=(255, 255, 255, 200))
bg.alpha_composite(head('c', (150, 195, 255), 340, 3.4), (cx - 137, cy - 170))
# keep inside the circle
mask = Image.new('L', (S, S), 0); ImageDraw.Draw(mask).ellipse((0, 0, S - 1, S - 1), fill=255)
bg.putalpha(ImageChops.multiply(bg.getchannel('A'), mask))
bg.save('/tmp/ic/icon1024.png')
prev = Image.new('RGB', (1024 + 30 + 192 + 30 + 96 + 30 + 48, 1024), (220, 220, 220))
prev.paste(bg, (0, 0), bg)
x = 1054
for s in (192, 96, 48):
    t = bg.resize((s, s), Image.LANCZOS); prev.paste(t, (x, 400), t); x += s + 30
prev.resize((prev.width // 2, 512)).save('/tmp/ic/preview.png')
