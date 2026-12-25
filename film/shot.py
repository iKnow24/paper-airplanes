"""Take test pictures of the film: python3 shot.py out.jpg samples t1 t2 ..."""
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
from chrome import Page  # noqa: E402

out, samples, times = Path(sys.argv[1]), int(sys.argv[2]), [float(t) for t in sys.argv[3:]]
page = Page(HERE / "film.html")
try:
    for i, t in enumerate(times):
        page.js(f"window.render({t}, {samples})")
        out.with_name(f"{out.stem}-{i}{out.suffix}").write_bytes(page.picture(90))
finally:
    page.close()
