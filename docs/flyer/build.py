#!/usr/bin/env python3
"""
Build the campus flyers.

Each src/*.html template references assets as {{name}} placeholders. This
script inlines them as data URIs (so the photo and QR always load, in any
viewer), writes self-contained HTML to dist/, then renders a PDF and a PNG
for each with headless Chrome.

    python3 docs/flyer/build.py
"""
import base64
import pathlib
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
SRC, DIST, ASSETS = HERE / "src", HERE / "dist", HERE / "assets"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

MIME = {".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml"}


def data_uri(path: pathlib.Path) -> str:
    return f"data:{MIME[path.suffix]};base64,{base64.b64encode(path.read_bytes()).decode()}"


def chrome(*args: str) -> None:
    subprocess.run(
        [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
         "--virtual-time-budget=10000", *args],
        check=True, stderr=subprocess.DEVNULL,
    )


def main() -> None:
    assets = {p.stem: data_uri(p) for p in ASSETS.iterdir() if p.suffix in MIME}
    DIST.mkdir(exist_ok=True)
    for src in sorted(SRC.glob("*.html")):
        html = src.read_text()
        for name, uri in assets.items():
            html = html.replace("{{" + name + "}}", uri)
        assert "{{" not in html, f"unfilled placeholder in {src.name}"
        out = DIST / src.name
        out.write_text(html)
        url = out.as_uri()
        chrome("--no-pdf-header-footer", f"--print-to-pdf={out.with_suffix('.pdf')}", url)
        chrome("--force-device-scale-factor=2", "--window-size=816,1056",
               f"--screenshot={out.with_suffix('.png')}", url)
        print("built", out.with_suffix(".pdf").relative_to(HERE))


if __name__ == "__main__":
    main()
