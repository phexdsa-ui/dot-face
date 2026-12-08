# Makes the app icon (res/drawable/ic_face.xml): python3 android/tools/icon.py xml > android/app/src/main/res/drawable/ic_face.xml
# (svg instead of xml gives a preview). Part of the reserved app icon, see NOTICE.md.
import math, sys
# viewport 48x48, dark round tile, head made of dots on a hex grid, sphere shaded
CX, CY = 24, 21.5
def inside(x, y):
    # head: egg oval, narrower towards the chin
    dy = (y - CY)
    b = 15.5                        # half height
    t = dy / b
    if t < -0.96 or t > 1: return None
    a = 11.8 * (1 - 0.30 * max(0, t) ** 1.6)   # half width, tapers to the jaw
    w = a * math.sqrt(max(0, 1 - t * t)) ** 0.85
    if abs(x - CX) > w: return None
    return (x - CX) / 11.8, t
def neck(x, y):
    return 35.5 < y < 41 and abs(x - CX) < 5.2 - (41 - y) * 0.05
feat = [((-4.6, -0.8), 2.0), ((4.6, -0.8), 2.0)]   # eyes (offset from centre, radius)
dots = []
step = 2.0
r0 = 0.62
row = 0
y = 6.0
while y < 44:
    off = (step / 2) if row % 2 else 0
    x = 4 + off
    while x < 44:
        h = inside(x, y)
        if h or neck(x, y):
            if h:
                nx, ny = h
                # light from upper left
                nz = math.sqrt(max(0.0, 1 - min(1, nx * nx + ny * ny)))
                light = max(0.15, 0.35 + 0.65 * (-0.45 * nx - 0.5 * ny + 0.75 * nz))
            else:
                light = 0.22
            ex = x - CX; ey = y - CY
            skip = False
            for (fx, fy), fr in feat:
                d = math.hypot(ex - fx, ey - fy)
                if d < fr: skip = True
            # mouth: gentle smile arc
            if abs(ex) < 4.6 and abs(ey - (7.6 - 0.07 * ex * ex)) < 0.85: skip = True
            if not skip:
                dots.append((x, y, r0 * (0.55 + 0.6 * light), light))
        x += step
    y += step * 0.866
    row += 1
# eye pupils: bright big dots
extra = [(CX - 4.6, CY - 0.8, 0.95, 1.3), (CX + 4.6, CY - 0.8, 0.95, 1.3)]
tones = [(0.3, '#FF2A4E8F'), (0.55, '#FF3A6FD0'), (0.8, '#FF4C8CFF'), (1.2, '#FF9CC2FF'), (9, '#FFE8F0FF')]
def tone(l):
    for lim, c in tones:
        if l < lim: return c
groups = {}
for x, y, r, l in dots + extra:
    groups.setdefault(tone(l), []).append(f"M{x-r:.2f},{y:.2f}a{r:.2f},{r:.2f} 0 1,0 {2*r:.2f},0a{r:.2f},{r:.2f} 0 1,0 {-2*r:.2f},0z")
fmt = sys.argv[1]
if fmt == 'xml':
    print('<?xml version="1.0" encoding="utf-8"?>')
    print('<!-- Pointella app icon: a dark round tile with a head drawn in dots, lit from the upper left. Made by android/tools/icon.py. -->')
    print('<vector xmlns:android="http://schemas.android.com/apk/res/android"\n    android:width="48dp" android:height="48dp"\n    android:viewportWidth="48" android:viewportHeight="48">')
    print('    <path android:fillColor="#FF0B1220" android:pathData="M24,2a22,22 0 1,0 0.01,0z" />')
    for c, ps in groups.items():
        print(f'    <path android:fillColor="{c}" android:pathData="{"".join(ps)}" />')
    print('</vector>')
else:
    print('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="512" height="512"><circle cx="24" cy="24" r="22" fill="#0B1220"/>')
    for c, ps in groups.items():
        print(f'<path fill="#{c[3:]}" d="{"".join(ps)}"/>')
    print('</svg>')
print(len(dots), file=sys.stderr)
