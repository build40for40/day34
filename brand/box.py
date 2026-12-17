"""Makes Pundora's box: one OpenAI photo, then cut along the bite so the lid can open and the key can turn.

Needs OPENAI_API_KEY and `pip install pillow numpy`.
    python3 brand/box.py          cut up the photo in brand/box.webp again
    python3 brand/box.py --new    take a new photo first. Every one comes out different, so check the cut by eye
The wording matches Pundora's other cut-outs, in brand/pundora/imagery/ in build40for40/pundora.
"""
import base64, io, json, os, sys, urllib.request
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
PHOTO = os.path.join(HERE, "box.webp")
OUT = os.path.join(HERE, "..", "apps", "landing", "public", "day34", "img")
PROMPT = (
    "Full colour studio photograph, hard direct light, deadpan product shot, of a Pandora's box that is half antique casket and half giant "
    "wind-up chattering teeth toy: a glossy cobalt blue casket lid on top and cobalt blue base below, a wide grin of enormous white plastic "
    "teeth and pink gums clamped shut between them, a big brass wind-up key sticking out of the right side, two big yellow plastic novelty "
    "feet. No eyes. Seen straight on from the front at a slight high angle, perfectly level. Cleanly cut out with scissors along its "
    "silhouette with crisp edges, no white border. Fully transparent background, no shadow. Single object, centred, filling the frame. "
    "No text, no logos, no people."
)


def photograph():
    body = {"model": "gpt-image-2.6-flare", "prompt": PROMPT, "size": "1024x1024", "quality": "medium", "background": "transparent", "output_format": "png"}
    request = urllib.request.Request(
        "https://api.openai.com/v1/images/generations",
        json.dumps(body).encode(),
        {"Content-Type": "application/json", "Authorization": "Bearer " + os.environ["OPENAI_API_KEY"]},
    )
    data = json.load(urllib.request.urlopen(request, timeout=400))["data"][0]["b64_json"]
    image = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGBA")
    image.crop(image.getbbox()).save(PHOTO, quality=92, method=6)


def bite(light, w, h):
    """The darkest unbroken line between the two rows of teeth, as one y for every x."""
    y0, y1, x0, x1 = int(h * 0.44), int(h * 0.54), int(w * 0.04), int(w * 0.84)
    cost = light[y0:y1, x0:x1].copy()
    n, m = cost.shape
    back = np.zeros((n, m), int)
    for x in range(1, m):
        for y in range(n):
            lo, hi = max(0, y - 2), min(n, y + 3)
            steps = cost[lo:hi, x - 1] + abs(np.arange(lo, hi) - y) * 3
            back[y, x] = lo + int(np.argmin(steps))
            cost[y, x] += steps.min()
    path = [int(np.argmin(cost[:, -1]))]
    for x in range(m - 1, 0, -1):
        path.append(back[path[-1], x])
    path = np.array(path[::-1]) + y0
    return np.r_[np.full(x0, path[0]), path, np.full(w - x1, path[-1])]


def smooth(mask):
    return np.array(Image.fromarray((mask * 255).astype("uint8")).filter(ImageFilter.MedianFilter(7))) > 127


def cut():
    image = Image.open(PHOTO).convert("RGBA")
    w, h = image.size
    pixels = np.array(image)
    r, _, b = (pixels[..., i].astype(int) for i in range(3))
    light = pixels[..., :3].mean(2)
    ys, xs = np.mgrid[0:h, 0:w]
    seam = bite(light, w, h)[None, :]
    key = ((xs >= w * 0.838) & (ys >= h * 0.43) & (ys <= h * 0.7)) | ((xs >= w * 0.896) & (ys >= h * 0.3) & (ys <= h * 0.7))
    # The dark gaps between the teeth, and the blue behind them, belong to the inside of the box. The page draws that itself.
    blue = smooth(b > r + 40)
    gap = (light < 110) & ~blue & (abs(ys - seam) < h * 0.035)
    side = blue & (ys > h * 0.36) & (ys < seam)
    lid = (ys < seam) & ~key & ~gap & ~side
    base = ((ys >= seam) | side) & ~key & ~gap
    # Blue spikes sticking up past the bottom teeth would give the cut away once the lid is open.
    base &= ys > h * 0.468
    lid, base = smooth(lid), smooth(base)
    for name, mask in (("lid", lid), ("base", base), ("key", key)):
        part = pixels.copy()
        part[..., 3] = part[..., 3] * mask
        Image.fromarray(part).save(os.path.join(OUT, "box-" + name + ".webp"), quality=86, method=6)
    print("cut", w, h)


if __name__ == "__main__":
    if "--new" in sys.argv:
        photograph()
    cut()
