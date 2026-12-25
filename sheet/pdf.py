"""Make the print-and-fold PDF: python3 pdf.py out.pdf"""
import base64
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
from chrome import Page  # noqa: E402

page = Page(HERE / "sheet.html", 9640, 816, 1056)
try:
    page.js("document.fonts.ready.then(() => 1)")
    pdf = page("Page.printToPDF", preferCSSPageSize=True, printBackground=True)
    Path(sys.argv[1]).write_bytes(base64.b64decode(pdf["data"]))
    print("pages:", page.js("document.querySelectorAll('.page').length"))
finally:
    page.close()
