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
import re
import subprocess
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
SRC, DIST, ASSETS = HERE / "src", HERE / "dist", HERE / "assets"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

MIME = {".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml"}


def data_uri(path: pathlib.Path) -> str:
    return f"data:{MIME[path.suffix]};base64,{base64.b64encode(path.read_bytes()).decode()}"


UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def inline_fonts(html: str) -> str:
    """
    Replace the Google Fonts <link> with a <style> whose woff2 files are data
    URIs. Headless Chrome's virtual clock can outrun a network font fetch and
    print in the fallback face; embedded fonts are already there.
    """
    m = re.search(r'<link href="(https://fonts\.googleapis\.com/css2[^"]+)" rel="stylesheet" />', html)
    if not m:
        return html
    css = fetch(m.group(1).replace("&amp;", "&")).decode()
    for font_url in sorted(set(re.findall(r"url\((https://[^)]+)\)", css))):
        b64 = base64.b64encode(fetch(font_url)).decode()
        css = css.replace(font_url, f"data:font/woff2;base64,{b64}")
    return html.replace(m.group(0), f"<style>\n{css}</style>")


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
        families = [f.split(":")[0].replace("+", "")
                    for f in re.findall(r"family=([^&\"]+)", html)]
        html = inline_fonts(html)
        out = DIST / src.name
        out.write_text(html)
        url = out.as_uri()
        pdf = out.with_suffix(".pdf")
        # Guard: every family the page asks for must be embedded in the PDF,
        # never a silent fallback to Georgia.
        for attempt in range(3):
            chrome("--no-pdf-header-footer", f"--print-to-pdf={pdf}", url)
            missing = [f for f in families if f.encode() not in pdf.read_bytes()]
            if not missing:
                break
            print(f"  fonts missing ({', '.join(missing)}), retrying")
        else:
            raise SystemExit(f"{src.name}: fonts never loaded: {missing}")
        chrome("--force-device-scale-factor=2", "--window-size=816,1056",
               f"--screenshot={out.with_suffix('.png')}", url)
        print("built", pdf.relative_to(HERE))


if __name__ == "__main__":
    main()
