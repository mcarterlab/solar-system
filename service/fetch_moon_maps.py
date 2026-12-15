import urllib.request, urllib.parse, re, os, sys, json

BODIES = [
    ("phobos",  "mars/phobos_simp_cyl.map"),
    ("deimos",  "mars/deimos_simp_cyl.map"),
    ("io",      "jupiter/io_simp_cyl.map"),
    ("europa",  "jupiter/europa_simp_cyl.map"),
    ("ganymede","jupiter/ganymede_simp_cyl.map"),
    ("callisto","jupiter/callisto_simp_cyl.map"),
    ("mimas",   "saturn/mimas_simp_cyl.map"),
    ("enceladus","saturn/enceladus_simp_cyl.map"),
    ("tethys",  "saturn/tethys_simp_cyl.map"),
    ("dione",   "saturn/dione_simp_cyl.map"),
    ("rhea",    "saturn/rhea_simp_cyl.map"),
    ("titan",   "saturn/titan_simp_cyl.map"),
    ("iapetus", "saturn/iapetus_simp_cyl.map"),
    ("triton",  "neptune/triton_simp_cyl.map"),
]

BASE = "https://planetarymaps.usgs.gov/cgi-bin/mapserv"
OUT = r"C:\Slate\space-earth\assets\textures\moons"
os.makedirs(OUT, exist_ok=True)

def get(url, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(req, timeout=timeout).read()

def first_layer(cap):
    # MapServer nests layers, so parse <Name> values in document order (the first
    # is the service name) and choose the most image-like layer. Fixed planetocentric
    # bbox: every _simp_cyl map spans 360 x 180 degrees.
    names = re.findall(r"<Name>([^<]+)</Name>", cap)[1:]
    if not names:
        return None
    names = [n for n in names if not re.search(r"GRID|GENERIC|NOMEN", n, re.I)] or names
    def rank(n):
        u = n.upper()
        if "COLOR" in u or "CLR" in u:
            return 0
        if "CASSINI" in u or "VOYAGER" in u or "SSI" in u:
            return 1
        return 2
    names.sort(key=rank)
    return {"name": names[0], "bbox": ["-180", "-90", "360", "90"], "crs": "CRS:84",
            "title": ""}

results = {}
for key, mappath in BODIES:
    url = "%s?map=/maps/%s&service=WMS&version=1.3.0&request=GetCapabilities" % (BASE, mappath)
    try:
        cap = get(url).decode("utf-8", "replace")
        if "<Layer" not in cap:
            results[key] = "no capabilities at " + mappath
            continue
        L = first_layer(cap)
        if not L:
            results[key] = "no layer in " + mappath
            continue
        b = L["bbox"]
        if None in b:
            b = ["-180", "-90", "360", "90"]
        gm = ("%s?map=/maps/%s&service=WMS&version=1.3.0&request=GetMap"
              "&layers=%s&styles=&crs=%s&bbox=%s,%s,%s,%s&width=2048&height=1024"
              "&format=image/jpeg" % (BASE, mappath, urllib.parse.quote(L["name"]),
                                       urllib.parse.quote(L["crs"]), b[0], b[1], b[2], b[3]))
        data = get(gm, 90)
        if data[:2] == b"\xff\xd8":
            fn = os.path.join(OUT, key + ".jpg")
            open(fn, "wb").write(data)
            results[key] = "ok %d bytes layer=%s crs=%s bbox=%s" % (len(data), L["name"], L["crs"], b)
        else:
            results[key] = "not jpeg: " + data[:160].decode("utf-8", "replace")
    except Exception as e:
        results[key] = "ERR %r" % (e,)

print(json.dumps(results, indent=1))
