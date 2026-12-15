import json, sys, time
sys.path.insert(0, r"C:\Slate\space-earth\tools")
import bake_weather as b

man = json.loads(b.MAN.read_text())
days = sorted(man["frames"])
todo = [d for d in days if not (b.FRAC / (d + "-aqua.png")).exists()]
print(f"{len(days)} archive days, {len(todo)} need the Aqua pass", flush=True)
for i, d in enumerate(todo):
    r = b.fetch_cf2(d)
    print(f"{d} aqua={r}", flush=True)
    time.sleep(0.35)
b.sync()
