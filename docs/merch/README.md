# Long-sleeve run tee

Print artwork for the Race Against Heart Disease long-sleeve tee. The shirt is a letter in the site's postal language: a postage stamp on the left chest, a postmark on the back whose cancellation bars break into a heartbeat, and the three race distances down the left sleeve.

![Mockup](dist/mockup.png)

## Print files

| Placement | Size | Files |
| --- | --- | --- |
| Left chest | 3.2 × 3.9 in | `dist/<colorway>-front.pdf`, `.png` |
| Upper back | 11 × 13 in | `dist/<colorway>-back.pdf`, `.png` |
| Left sleeve (optional) | 2.2 × 15 in | `dist/<colorway>-sleeve.pdf`, `.png` |

PDFs are vector at actual size with fonts embedded. PNGs are 300 dpi with a transparent background, which is what most DTG and screen printers ask for.

## Colorways

- **Paper:** white tee, one ink, red `#d8121f`.
- **Night:** black tee, two inks: off-white `#f2eee5` and red `#e3242f`.

The garment carries no IRONMAN wordmark or M-Dot logo; both are registered marks. If the shirts will be sold or handed out as official Team IMF merch, check the foundation's brand guidelines first.

## Rebuild

```bash
python3 docs/merch/build.py
```

The prints are drawn in `build.py` as SVG in units of 1/100 inch, so every coordinate is a real print dimension.
