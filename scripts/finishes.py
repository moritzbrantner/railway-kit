"""Bake the kit's finishes from CC0 photographs (ambientCG and Poly Haven): colour, normal and occlusion-roughness-metal at 1024.

    python3 -I scripts/finishes.py .kit/finishes [name ...]        # needs Pillow and numpy

`tone` moves the average colour to a linear RGB and keeps the differences. `calm` below 1 takes some of the differences out.
`turn` lays the grain of wood along U, which is how every beam and board of the kit is mapped.
Paint is baked nearly white, because the kit colours it corner by corner. `flat` makes what is under it paint too.
Adapted from village-kit (MIT).
"""
import hashlib, io, json, pathlib, sys, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

F = {
    # name: (photograph, options)
    "Paint": ("PaintedMetal004", dict(tone=(.74, .74, .73), calm=.22, rough=.8, flat=1)),
    "Enamel": ("PaintedMetal004", dict(tone=(.74, .74, .73), calm=.12, rough=.52, flat=1)),
    "Painted wood": ("PaintedWood009C", dict(tone=(.72, .72, .70), calm=.7, rough=.85)),
    "Black iron": ("Metal046B", dict(tone=(.026, .026, .028), calm=1.3, rough=1.15)),
    "Soot": ("Metal059C", dict(tone=(.021, .020, .019), calm=1.2, rough=1.45, metal=.5)),
    "Rod steel": ("Metal049C", dict(tone=(.44, .44, .45), rough=1.1)),
    "Rail rust": ("Rust004", dict(tone=(.105, .056, .036), rough=.95)),
    "Rail top": ("Metal049C", dict(tone=(.52, .51, .50), rough=.8)),
    "Rusted iron": ("Metal056C", dict(tone=(.13, .062, .034), rough=1.1)),
    "Brass": ("Metal048C", dict(tone=(.68, .42, .15), rough=1.0)),
    "Copper": ("Metal057C", dict(tone=(.62, .25, .125), rough=1.0)),
    "Creosote": ("ph:rough_wood", dict(tone=(.062, .043, .032), turn=1, rough=1.05)),
    "Grey timber": ("ph:rough_wood", dict(tone=(.21, .165, .125), turn=1, rough=1.05)),
    "Fir": ("Wood063", dict(tone=(.27, .165, .085), rough=1.1)),
    "Rock ashlar": ("ph:stone_brick_wall_001", dict(tone=(.27, .235, .18), calm=.95)),
    "Limestone rubble": ("Bricks102", dict(tone=(.36, .33, .27), calm=.9)),
    "Dressed stone": ("Concrete036", dict(tone=(.40, .355, .275), calm=.95)),
    "Red brick": ("Bricks085", dict(tone=(.25, .098, .062), calm=1.0)),
    "Board concrete": ("Concrete031", dict(tone=(.37, .365, .35), calm=.9)),
    "Concrete": ("Concrete034", dict(tone=(.44, .43, .41), calm=1.3)),
    "Granite ballast": ("Gravel022", dict(tone=(.20, .185, .17), calm=.85)),
    "Limestone ballast": ("Gravel023", dict(tone=(.34, .32, .28), calm=1.0)),
    "Cinder": ("Gravel036S", dict(tone=(.17, .135, .10), calm=1.0)),
    "Coal": ("ph:gravel_stones", dict(tone=(.014, .014, .016), calm=1.2, rough=.62)),
    "Slate": ("Concrete024", dict(tone=(.115, .125, .135), calm=1.1, rough=.85)),
}
SIZE = 1024
AGENT = {"User-Agent": "asset-kit"}
cache = pathlib.Path(".kit/photographs")
get = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=180).read()

def kept(name, url):
    cache.mkdir(parents=True, exist_ok=True)
    path = cache / name
    if not path.exists():
        path.write_bytes(get(url))
    return path.read_bytes()

def pixels(data):
    image = Image.open(io.BytesIO(data))
    if image.mode.startswith("I"):
        image = Image.fromarray((np.asarray(image, np.float32) / 257).astype(np.uint8))
    return np.asarray(image.convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)).astype(np.float32) / 255

def photograph(name):
    """Colour, normal and occlusion-roughness-metal of one photographed surface, and the hash of what was fetched."""
    if name.startswith("ph:"):
        name = name[3:]
        files = json.loads(kept(f"{name}.json", f"https://api.polyhaven.com/files/{name}"))
        take = lambda *kinds: next(kept(f"{name}-{k}.jpg", files[k]["2k"]["jpg"]["url"]) for k in kinds if k in files)
        colour, normal, arm = take("Diffuse", "diffuse"), take("nor_gl"), take("arm", "ARM")
        return pixels(colour), pixels(normal), pixels(arm), hashlib.sha256(colour + normal + arm).hexdigest()
    data = kept(f"{name}.zip", f"https://ambientcg.com/get?file={name}_1K-JPG.zip")
    archive, maps = zipfile.ZipFile(io.BytesIO(data)), {}
    for entry in archive.namelist():
        for kind in ("Color", "NormalGL", "Roughness", "Metalness", "AmbientOcclusion"):
            if entry.endswith(f"_{kind}.jpg"):
                maps[kind] = pixels(archive.read(entry))
    one = np.ones((SIZE, SIZE), np.float32)
    pick = lambda kind, other: maps[kind][..., 0] if kind in maps else one * other
    return maps["Color"], maps["NormalGL"], np.stack([pick("AmbientOcclusion", 1), pick("Roughness", .8), pick("Metalness", 0)], -1), hashlib.sha256(data).hexdigest()

def bake(source, options):
    colour, normal, orm, digest = photograph(source)
    if options.get("turn"):
        colour, normal, orm = (np.rot90(m).copy() for m in (colour, normal, orm))
        # The picture turned a quarter to the left, and so do the slopes in it.
        x, y = normal[..., 0].copy(), normal[..., 1].copy()
        normal[..., 0], normal[..., 1] = 1 - y, x
    colour = colour ** 2.2
    if options.get("flat"):
        # Only how light the paint is, not its colour. Scratches have been painted over and show as faint dull lines.
        colour = np.repeat(np.clip(colour.max(-1, keepdims=True), .02, None), 3, -1)
    mean = colour.mean((0, 1))
    tone = np.array(options["tone"], np.float32)
    colour = tone * (np.clip(colour / mean, 1e-4, None) ** options.get("calm", 1))
    colour *= tone / colour.mean((0, 1))
    if options.get("flat"):
        # Where the photograph shows bare metal, the kit shows a dull primer: a tint may not colour steel.
        orm[..., 2] = 0
    orm[..., 2] *= options.get("metal", 1)
    orm[..., 1] = np.clip(orm[..., 1] * options.get("rough", 1), .04, 1)
    return np.clip(colour, 0, 1) ** (1 / 2.2), normal, orm, digest

def save(values, path, quality):
    Image.fromarray((np.clip(values, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=quality, subsampling=0, optimize=True)

out = pathlib.Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
only = set(sys.argv[2:])
index = []
def make(item):
    name, (source, options) = item
    slug = name.lower().replace(" ", "-")
    if not only or slug in only or not (out / f"{slug}-orm.jpg").exists():
        colour, normal, orm, digest = bake(source, options)
        save(colour, out / f"{slug}-color.jpg", 84)
        save(normal, out / f"{slug}-normal.jpg", 86)
        save(orm, out / f"{slug}-orm.jpg", 80)
        (out / f"{slug}.sha").write_text(digest)
    return {"name": name, "slug": slug, "photograph": source.replace("ph:", ""), "by": "Poly Haven" if source.startswith("ph:") else "ambientCG", "sha256": (out / f"{slug}.sha").read_text()}
# Two finishes can share a photograph, so fetch each once before the work is shared out.
for source, _ in F.values():
    if not list(cache.glob(source.replace("ph:", "") + "*")):
        photograph(source)
with ThreadPoolExecutor(3) as pool:
    index = list(pool.map(make, F.items()))
(out / "finishes.json").write_text(json.dumps(index, indent=1))
print(len(index), "finishes")
