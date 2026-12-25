"""Draw every frame of the film into frames/, with several Chromes at once.

python3 render.py [copies] [samples] [first frame] [last frame]
"""
import itertools
import json
import threading
import time
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
from chrome import Page  # noqa: E402

FPS = 30
SMALLEST = 90_000  # bytes. A real frame is about 250 KB, a blank one is under 30 KB
LOST = "document.querySelector('canvas').getContext('webgl2').isContextLost()"
copies, samples, first, last = [int(a) for a in sys.argv[1:]] + [3, 40, 0, 10**9][len(sys.argv) - 1:]
frames, ports, lock, start = HERE / "frames", itertools.count(9650), threading.Lock(), time.time()
frames.mkdir(exist_ok=True)


def open_film():
    with lock:
        port = next(ports)
    return Page(HERE / "film.html", port)


def draw(page, frame):
    """Draw one frame. Chrome's graphics sometimes crash and leave a blank picture, so check and try again."""
    for _ in range(4):
        page.js(f"window.render({frame / FPS:.6f}, {samples})")
        picture = page.picture(96)
        if len(picture) > SMALLEST and not page.js(LOST):
            (frames / f"{frame:05d}_0.jpg").write_bytes(picture)
            return page
        print("Chrome crashed at frame", frame, "so it was restarted", flush=True)
        page.close()
        page = open_film()
    raise RuntimeError(f"frame {frame} kept failing")


def work(page):
    try:
        while True:
            with lock:
                batch, todo[:] = todo[:8], todo[8:]
            if not batch:
                return
            for frame in batch:
                page = draw(page, frame)
    finally:
        page.close()


page = open_film()
count = round(json.loads(page.js("JSON.stringify(CUES)"))["END"] * FPS)
todo = list(range(first, min(count, last + 1)))
threads = [threading.Thread(target=work, args=(page,))]
threads += [threading.Thread(target=lambda: work(open_film())) for _ in range(copies - 1)]
for t in threads:
    t.start()
for t in threads:
    t.join()
(HERE / "blur.json").write_text("{}")
missing = [f for f in range(first, min(count, last + 1)) if not (frames / f"{f:05d}_0.jpg").exists()]
print("missing frames:", missing or "none", "|", round(time.time() - start), "s")
sys.exit(bool(missing))
