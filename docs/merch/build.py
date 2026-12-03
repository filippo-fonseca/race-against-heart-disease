#!/usr/bin/env python3
"""
Build the long-sleeve run tee artwork.

The shirt is a letter in the site's postal language: a postage stamp on the
left chest, a postmark on the back whose cancellation bars break into a
heartbeat, and the race distances down the left sleeve.

Every print is generated here as SVG in units of 1/100 inch, so the numbers
below are real print dimensions. For each colorway the script writes:

    dist/<colorway>-<print>.pdf   vector print file at actual size
    dist/<colorway>-<print>.png   300 dpi, transparent background
    dist/mockup.png               every print placed on a tech-flat shirt

    python3 docs/merch/build.py
"""
import importlib.util
import math
import pathlib
import re
import struct
import zlib

HERE = pathlib.Path(__file__).resolve().parent
DIST = HERE / "dist"

# Same headless Chrome and embedded-font handling as the flyers.
_spec = importlib.util.spec_from_file_location("flyer_build", HERE.parent / "flyer" / "build.py")
flyer = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(flyer)

# Campaign mark from src/components/marks.tsx: a heart with a Y knocked out.
MARK = ("M32 58C32 58 6 41.5 6 24.5C6 15 13.2 8 21.5 8C26.2 8 30 10.8 32 14.6C34 10.8 37.8 8 42.5 8"
        "C50.8 8 58 15 58 24.5C58 41.5 32 58 32 58Z M19 17H26.5L32 25.5L37.5 17H45L35.5 31V48H28.5V31Z")

FONTS = ('<link href="https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400..800;1,400..800'
         '&family=Courier+Prime:wght@400;700&family=Caveat:wght@600&display=block" rel="stylesheet" />')
SERIF = "font-family=\"'EB Garamond', serif\""
MONO = "font-family=\"'Courier Prime', monospace\""
HAND = "font-family=\"Caveat, cursive\""

# ink: type and lines. accent: the heart and highlights. logo: the IRONMAN
# letters (its M-Dot always prints in accent).
COLORWAYS = {
    "paper": dict(name="Paper", note="White tee<br>2 inks", inks="red, black", shirt="#f5f3ee",
                  ink="#d8121f", accent="#d8121f", logo="#141414", line="#b9b4aa", shade="#e4e0d7"),
    "night": dict(name="Night", note="Black tee<br>2 inks", inks="white, red", shirt="#1d1d1f",
                  ink="#f2eee5", accent="#e3242f", logo="#f2eee5", line="#000000", shade="#121213"),
}

# IRONMAN wordmark, traced to vector from public/ironman-logo.png so it stays
# sharp at back-print size. Letters and M-Dot are separate groups for recoloring.
_LOGO = (HERE / "assets" / "ironman.svg").read_text()
LOGO_W, LOGO_H = map(float, re.search(r'viewBox="0 0 (\S+) (\S+)"', _LOGO).groups())
LOGO_BODY = re.search(r"<svg[^>]*>(.*)</svg>", _LOGO, re.S).group(1)
LOGO_LETTER_TOP = 0.36  # the letters start 36% down; the M-Dot head fills the rest


def ironman(c, x, y, w):
    """The IRONMAN wordmark, w wide, top-left at (x, y)."""
    body = LOGO_BODY.replace('fill="#111"', f'fill="{c["logo"]}"').replace('fill="#c8102e"', f'fill="{c["accent"]}"')
    return f'<svg x="{x}" y="{y}" width="{w}" height="{w * LOGO_H / LOGO_W:.2f}" viewBox="0 0 {LOGO_W:g} {LOGO_H:g}">{body}</svg>'


def mark(cx, cy, size, fill, rot=0):
    """The mark centred on (cx, cy); size is the heart's width."""
    s = size / 52  # the heart spans x 6..58, y 8..58 of its 64 box
    return (f'<path transform="rotate({rot} {cx} {cy}) translate({cx - 32 * s:.2f} {cy - 33 * s:.2f}) scale({s:.4f})" '
            f'd="{MARK}" fill="{fill}" fill-rule="evenodd"/>')


# ---------------------------------------------------------------- prints

def stamp(c, uid):
    """A postage stamp, 280 x 340. Solid ink with the shirt showing through."""
    W, H = 280, 340
    holes, r, pitch = set(), 9.5, 26
    for x0, y0, x1, y1 in [(0, 0, W, 0), (W, 0, W, H), (0, H, W, H), (0, 0, 0, H)]:
        n = round(math.hypot(x1 - x0, y1 - y0) / pitch)
        for i in range(n + 1):
            holes.add((round(x0 + (x1 - x0) * i / n, 2), round(y0 + (y1 - y0) * i / n, 2)))
    perf = "".join(f'<circle cx="{x}" cy="{y}" r="{r}"/>' for x, y in sorted(holes))
    one_ink = c["accent"] == c["ink"]
    knock = f"""
      <rect x="25" y="25" width="{W - 50}" height="{H - 50}" fill="none" stroke="#000" stroke-width="3.5"/>
      <g {MONO} font-weight="700" font-size="22" letter-spacing="2">
        <text x="39" y="63">USA</text><text x="{W - 37}" y="63" text-anchor="end">TX</text>
      </g>
      {mark(W / 2, 130, 116, "#000") if one_ink else ""}
      <text x="{W / 2}" y="241" text-anchor="middle" {SERIF} font-weight="500" font-size="72" letter-spacing="-1">70.3</text>
      <g {MONO} font-weight="700" font-size="20" letter-spacing="1.5" text-anchor="middle">
        <text x="{W / 2 + 1}" y="275">GALVESTON</text><text x="{W / 2 + 1}" y="298">04 APR 2027</text>
      </g>"""
    return f"""
    <defs><mask id="{uid}k" maskUnits="userSpaceOnUse" x="-20" y="-20" width="{W + 40}" height="{H + 40}">
      <rect x="0" y="0" width="{W}" height="{H}" fill="#fff"/><g fill="#000">{perf}</g><g fill="#000">{knock}</g>
    </mask></defs>
    <rect x="0" y="0" width="{W}" height="{H}" fill="{c['ink']}" mask="url(#{uid}k)"/>
    {"" if one_ink else mark(W / 2, 130, 116, c["accent"])}"""


def chest_left(c, uid):
    """Left chest, over the heart: the stamp above the campaign name."""
    W, H, s = 380, 490, 0.93
    return W, H, f"""
    <g transform="translate({(W - 280 * s) / 2:.2f} 0) scale({s})">{stamp(c, uid)}</g>
    <g {SERIF} font-weight="500" font-size="68" text-anchor="middle" letter-spacing="-0.5">
      <text x="{W / 2}" y="396" fill="{c['ink']}">Race Against</text>
      <text x="{W / 2}" y="462" fill="{c['accent']}" font-style="italic">Heart Disease</text>
    </g>"""


def chest_right(c, uid):
    """Right chest: the IRONMAN wordmark."""
    W = 400
    H = round(W * LOGO_H / LOGO_W)
    return W, H, ironman(c, 0, 0, W)


def ecg(x, y):
    """One heartbeat starting at (x, y), relative moves; returns (path, width)."""
    d = (f"l 26 0 c 10 0, 14 -20, 26 -20 s 16 20, 26 20 l 16 0 l 9 20 l 21 -168 l 25 222 l 13 -74 l 26 0 "
         f"c 18 0, 22 -38, 40 -38 s 22 38, 40 38")
    return d, 268


def back(c, uid):
    """Back: postmark, cancellation bars that break into a heartbeat, the race."""
    W, H = 1100, 1440
    ink, acc = c["ink"], c["accent"]
    cx, cy, R1, R2 = 262, 258, 230, 156
    rt = (R1 + R2) / 2

    # Ring text, one glyph at a time: Courier is monospaced, so even spacing is honest.
    # The place reads clockwise over the top; the date reads upright along the bottom.
    top, bottom, step = "GALVESTON, TEXAS", "04 APR 2027", 10.0
    ring = []
    for j, ch in enumerate(top):
        a = (j - (len(top) - 1) / 2) * step
        ring.append(f'<text x="{cx}" y="{cy - rt + 15}" text-anchor="middle" transform="rotate({a:.2f} {cx} {cy})">{ch}</text>')
    for j, ch in enumerate(bottom):
        a = ((len(bottom) - 1) / 2 - j) * step
        ring.append(f'<text x="{cx}" y="{cy + rt + 15}" text-anchor="middle" transform="rotate({a:.2f} {cx} {cy})">{ch}</text>')
    ring += [mark(cx - rt, cy, 30, acc), mark(cx + rt, cy, 30, acc)]  # upright hearts between the two lines

    # Killer bars, scaled from the site's postmark. The middle bar is a heartbeat.
    x0, seg = cx + R1 + 30, 141
    bars = []
    for k in (-2, -1, 1, 2):
        y = cy + k * 47
        bars.append(f'<path d="M{x0} {y} c 47 -19, 94 19, {seg} 0 s 94 19, {seg} 0 s 94 19, {seg} 0 s 94 19, {seg} 0"/>')
    beat, bw = ecg(0, 0)
    tail = W - 10 - (x0 + seg + bw)
    bars.append(f'<path stroke="{acc}" stroke-linejoin="round" d="M{x0} {cy} c 47 -19, 94 19, {seg} 0 {beat} l {tail:.1f} 0"/>')

    # Race lockup: the wordmark, with 70.3 set to the height of its letters.
    lw, ltop = 640, 950
    lh = lw * LOGO_H / LOGO_W
    base = ltop + lh * 0.99
    svg = f"""
    <g fill="none" stroke="{ink}">
      <circle cx="{cx}" cy="{cy}" r="{R1}" stroke-width="11"/>
      <circle cx="{cx}" cy="{cy}" r="{R2}" stroke-width="6"/>
      <g stroke-width="10" stroke-linecap="round">{''.join(bars)}</g>
    </g>
    <g fill="{ink}" {MONO} font-weight="700" font-size="46">{''.join(ring)}</g>
    {mark(cx, cy + 2, 186, acc)}

    <g {SERIF} font-weight="500" font-size="172" letter-spacing="-3">
      <text x="22" y="688" fill="{ink}">Race Against</text>
      <text x="26" y="850" fill="{acc}" font-style="italic">Heart Disease</text>
    </g>

    <g stroke="{ink}" stroke-width="5"><line x1="30" y1="915" x2="{W - 30}" y2="915"/><line x1="30" y1="1222" x2="{W - 30}" y2="1222"/></g>
    {ironman(c, 30, ltop, lw)}
    <text x="{W - 30}" y="{base:.1f}" text-anchor="end" fill="{ink}" {SERIF} font-weight="500" font-size="172" letter-spacing="-2">70.3</text>
    <text x="{W - 30 + 20}" y="{base + 80:.1f}" text-anchor="end" fill="{ink}" {MONO} font-weight="700" font-size="64" letter-spacing="20">TEXAS</text>

    <text x="32" y="1300" fill="{ink}" {MONO} font-weight="700" font-size="54" letter-spacing="1">againstheartdisease.xyz</text>
    <text x="{W - 34}" y="1378" text-anchor="end" transform="rotate(-4 {W - 34} 1378)" fill="{acc}" {HAND} font-weight="600" font-size="124">keep moving.</text>"""
    return W, H, svg


SLEEVE_TYPE = f'{MONO} font-weight="700" font-size="76" letter-spacing="5"'


def sleeve_left(c, uid):
    """Left sleeve: the URL, read from shoulder to cuff, ending in the heart."""
    W, H = 220, 1420
    return W, H, f"""
    <text transform="translate(94 30) rotate(90)" fill="{c['ink']}" {SLEEVE_TYPE}>againstheartdisease.xyz</text>
    {mark(W / 2, H - 70, 124, c['accent'])}"""


def sleeve_right(c, uid):
    """Right sleeve: the race, mirrored so its letters face the same way as the left."""
    W, H = 220, 960
    return W, H, f"""
    <text transform="translate({W - 88} {H - 30}) rotate(-90)" fill="{c['ink']}" {SLEEVE_TYPE}>IRONMAN 70.3 TEXAS</text>"""


PRINTS = {"chest-left": chest_left, "chest-right": chest_right, "back": back,
          "sleeve-left": sleeve_left, "sleeve-right": sleeve_right}
PLACEMENT = {"chest-left": "Left chest", "chest-right": "Right chest", "back": "Upper back",
             "sleeve-left": "Left sleeve", "sleeve-right": "Right sleeve"}


# ---------------------------------------------------------------- shirt

def place(fn, c, uid, x, y, w, rot=0):
    W, H, svg = fn(c, uid)
    h = w * H / W
    inner = f'<svg x="{-w / 2:.2f}" y="{-h / 2:.2f}" width="{w}" height="{h:.2f}" viewBox="0 0 {W} {H}" overflow="visible">{svg}</svg>'
    return f'<g transform="translate({x} {y}) rotate({rot})">{inner}</g>'


def sleeve_on(fn, c, uid, side):
    """Run a sleeve print down the sleeve's centre line, starting 2.5 in below the shoulder seam.
    side +1 is the wearer's left sleeve (the viewer's right on the front view)."""
    W, H, _ = fn(c, uid)
    w, h = W / 5, H / 5  # 20 units to the inch
    ux, uy = 0.443 * side, 0.897
    x, y = 500 + 192 * side + ux * (50 + h / 2), 145 + uy * (50 + h / 2)
    return place(fn, c, uid, round(x, 1), round(y, 1), w, rot=-26.3 * side)


def shirt(view, c, uid):
    """A long-sleeve tee as a tech flat, about 20 units to the inch (size M)."""
    front_neck = "C 445 125, 555 125, 575 40"
    neck = front_neck if view == "front" else "C 452 60, 548 60, 575 40"
    body = (f"M 425 40 {neck} L 680 70 L 910 503 L 844 538 L 705 220 L 700 610 "
            f"Q 500 618 300 610 L 295 220 L 156 538 L 90 503 L 320 70 Z")
    ln, sh = c["line"], c["shade"]
    seams = f"""
      <path d="M 320 70 Q 318 150 295 220 M 680 70 Q 682 150 705 220" stroke="{ln}" stroke-width="1.4"/>
      <path d="M 327 74 Q 326 152 303 222 M 673 74 Q 674 152 697 222" stroke="{ln}" stroke-width="1" stroke-dasharray="4 3"/>
      <path d="M 113 459 L 179 494 M 887 459 L 821 494" stroke="{ln}" stroke-width="1.4"/>
      <path d="M 300.5 594 Q 500 602 699.5 594" stroke="{ln}" stroke-width="1" stroke-dasharray="4 3"/>
      <path d="M 300.5 599 Q 500 607 699.5 599" stroke="{ln}" stroke-width="1" stroke-dasharray="4 3"/>"""
    rib = "".join(
        f'<path d="M {113 + 66 * t / 6:.1f} {459 + 35 * t / 6:.1f} l -23 44 M {887 - 66 * t / 6:.1f} {459 + 35 * t / 6:.1f} l 23 44" '
        f'stroke="{ln}" stroke-width="0.6" opacity="0.7"/>' for t in range(1, 6))
    if view == "front":
        collar = f"""
      <path d="M 425 40 {front_neck} C 550 54, 450 54, 425 40 Z" fill="{sh}"/>
      <path d="M 425 40 {front_neck}" stroke="{ln}" stroke-width="1.4"/>
      <path d="M 411 41 C 432 144, 568 144, 589 41" stroke="{ln}" stroke-width="1.4"/>
      <path d="M 405 42 C 427 152, 573 152, 595 42" stroke="{ln}" stroke-width="1" stroke-dasharray="4 3"/>"""
        art = (place(chest_left, c, uid + "l", 616, 218, 72)
               + place(chest_right, c, uid + "r", 384, 186, 80)
               + sleeve_on(sleeve_left, c, uid + "sl", +1)
               + sleeve_on(sleeve_right, c, uid + "sr", -1))
    else:
        collar = f"""
      <path d="M 425 40 C 452 60, 548 60, 575 40" stroke="{ln}" stroke-width="1.4"/>
      <path d="M 412 41 C 444 76, 556 76, 588 41" stroke="{ln}" stroke-width="1.4"/>
      <path d="M 320 70 L 425 40 M 575 40 L 680 70" stroke="{ln}" stroke-width="1" stroke-dasharray="4 3"/>"""
        art = place(back, c, uid + "b", 500, 262, 220)
    return f"""
    <svg viewBox="50 0 900 660" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <clipPath id="{uid}clip"><path d="{body}"/></clipPath>
        <filter id="{uid}sh" x="-10%" y="-10%" width="120%" height="130%"><feGaussianBlur stdDeviation="9"/></filter>
        <filter id="{uid}grain"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" stitchTiles="stitch"/>
          <feColorMatrix values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.9 0"/></filter>
        <linearGradient id="{uid}lift" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff" stop-opacity="0.06"/><stop offset="1" stop-color="#000" stop-opacity="0.07"/></linearGradient>
      </defs>
      <path d="{body}" transform="translate(0 10)" fill="#000" opacity="0.16" filter="url(#{uid}sh)"/>
      <path d="{body}" fill="{c['shirt']}"/>
      <g clip-path="url(#{uid}clip)">
        {art}
        <rect x="0" y="0" width="1000" height="660" fill="url(#{uid}lift)"/>
        <rect x="0" y="0" width="1000" height="660" filter="url(#{uid}grain)" opacity="0.10" style="mix-blend-mode:soft-light"/>
      </g>
      <g fill="none">{collar}{seams}{rib}</g>
      <path d="{body}" fill="none" stroke="{ln}" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>"""


# ---------------------------------------------------------------- pages

_font_css = None


def page(body, w_in, h_in, extra_css=""):
    global _font_css
    if _font_css is None:  # fetch and embed the fonts once, not once per print
        _font_css = flyer.inline_fonts(FONTS)
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
{_font_css}
<style>
  @page {{ size: {w_in}in {h_in}in; margin: 0; }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  html, body {{ width: {w_in}in; height: {h_in}in; background: transparent; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
  svg {{ display: block; }}
  {extra_css}
</style></head><body>{body}</body></html>"""


def mockup():
    rows = []
    for key, c in COLORWAYS.items():
        rows.append(f"""
      <section class="row">
        <div class="cap"><b>{c['name']}</b><span>{c['note']}: {c['inks']}</span></div>
        <figure>{shirt('front', c, key + 'F')}<figcaption>Front</figcaption></figure>
        <figure>{shirt('back', c, key + 'B')}<figcaption>Back</figcaption></figure>
      </section>""")
    sizes = " &nbsp;·&nbsp; ".join(
        f"{PLACEMENT[k]} {round(fn(COLORWAYS['paper'], 'x')[0] / 100, 1):g} × {round(fn(COLORWAYS['paper'], 'x')[1] / 100, 1):g} in"
        for k, fn in PRINTS.items())
    css = """
  body { background: #ebe9e4; color: #141414; font-family: 'Courier Prime', monospace; padding: 0.42in 0.5in 0.3in; }
  header { display: flex; align-items: center; gap: 0.12in; font-family: 'EB Garamond', serif; font-size: 22pt; letter-spacing: -0.01em; }
  header svg { width: 0.36in; height: 0.36in; }
  header small { margin-left: auto; font-family: 'Courier Prime', monospace; font-size: 10.5pt; letter-spacing: 0.12em; text-transform: uppercase; color: #555; }
  .row { display: grid; grid-template-columns: 1.25in 1fr 1fr; align-items: center; gap: 0.1in; margin-top: 0.14in; }
  .cap b { display: block; font-family: 'EB Garamond', serif; font-weight: 500; font-size: 24pt; }
  .cap span { display: block; margin-top: 0.04in; font-size: 9.5pt; line-height: 1.35; color: #555; }
  figure { position: relative; }
  figcaption { position: absolute; left: 0; right: 0; bottom: -0.02in; text-align: center; font-size: 9pt; letter-spacing: 0.18em; text-transform: uppercase; color: #777; }
  footer { margin-top: 0.12in; padding-top: 0.1in; border-top: 1px solid #cfccc4; font-size: 9.5pt; letter-spacing: 0.04em; color: #555; }"""
    head = f"""<header><svg viewBox="0 0 64 64"><path d="{MARK}" fill="#d8121f" fill-rule="evenodd"/></svg>
      Race Against Heart Disease<small>Long-sleeve run tee &middot; print artwork</small></header>"""
    foot = f"<footer>Print sizes: {sizes}.</footer>"
    return page(head + "".join(rows) + foot, 16, 11.7, css)


def set_dpi(png: pathlib.Path, dpi: int) -> None:
    """Write a pHYs chunk so upload tools read the PNG at its print resolution, not 72 dpi."""
    data = png.read_bytes()
    ppm = round(dpi / 0.0254)
    body = b"pHYs" + struct.pack(">IIB", ppm, ppm, 1)
    chunk = struct.pack(">I", 9) + body + struct.pack(">I", zlib.crc32(body))
    ihdr_end = 8 + 4 + 4 + 13 + 4  # signature, then the IHDR chunk
    png.write_bytes(data[:ihdr_end] + chunk + data[ihdr_end:])


def main() -> None:
    DIST.mkdir(exist_ok=True)
    jobs = []
    for key, c in COLORWAYS.items():
        for name, fn in PRINTS.items():
            W, H, svg = fn(c, "a")
            w_in, h_in = W / 100, H / 100
            body = f'<svg width="{w_in}in" height="{h_in}in" viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">{svg}</svg>'
            jobs.append((f"{key}-{name}", page(body, w_in, h_in), w_in, h_in, 300))
    jobs.append(("mockup", mockup(), 16, 11.7, 150))

    for stem, html, w_in, h_in, dpi in jobs:
        out = DIST / f"{stem}.html"
        out.write_text(html)
        url = out.as_uri()
        if stem != "mockup":
            flyer.chrome("--no-pdf-header-footer", f"--print-to-pdf={out.with_suffix('.pdf')}", url)
        scale = dpi / 96
        flyer.chrome(f"--force-device-scale-factor={scale}", f"--window-size={round(w_in * 96)},{round(h_in * 96)}",
                     "--default-background-color=00000000", f"--screenshot={out.with_suffix('.png')}", url)
        set_dpi(out.with_suffix(".png"), dpi)
        out.unlink()  # the html is a build intermediate; the PDF and PNG are the deliverables
        print("built", stem)


if __name__ == "__main__":
    main()
