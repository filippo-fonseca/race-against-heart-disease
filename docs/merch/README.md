# Long-sleeve run tee

Print artwork for the Race Against Heart Disease long-sleeve tee. The campaign side of the shirt is a letter in the site's postal language: a postage stamp over the heart, and a postmark on the back whose cancellation bars break into a heartbeat. The race side carries the IRONMAN wordmark and IRONMAN 70.3 Texas.

![Mockup](dist/mockup.png)

## Print files

| Placement | Size (W × H) | Files |
| --- | --- | --- |
| Left chest: stamp and "Race Against Heart Disease" | 3.8 × 4.9 in | `dist/<colorway>-chest-left.*` |
| Right chest: IRONMAN wordmark | 4 × 1 in | `dist/<colorway>-chest-right.*` |
| Upper back | 11 × 14.4 in | `dist/<colorway>-back.*` |
| Left sleeve: againstheartdisease.xyz | 2.2 × 14.2 in | `dist/<colorway>-sleeve-left.*` |
| Right sleeve: IRONMAN 70.3 TEXAS | 2.2 × 9.6 in | `dist/<colorway>-sleeve-right.*` |

Left and right are the wearer's. Sleeve prints run down the outside of the arm, starting about 2.5 in below the shoulder seam. The back print starts about 3 in below the collar.

PNGs are 300 dpi (tagged in the file) with a transparent background, which is what most DTG and screen printers ask for. PDFs are vector at actual size with fonts embedded.

## Colorways

- **Paper:** white tee, two inks: red `#d8121f` and black `#141414` (the IRONMAN letters).
- **Night:** black tee, two inks: off-white `#f2eee5` and red `#e3242f`.

The IRONMAN wordmark in `assets/ironman.svg` is traced to vector from `public/ironman-logo.png` so it stays sharp at back-print size. It and "70.3" are registered marks of The IRONMAN Group; if these shirts are sold or given out as official Team IMF merch, check The IRONMAN Foundation's brand guidelines first.

## Rebuild

```bash
python3 docs/merch/build.py
```

The prints are drawn in `build.py` as SVG in units of 1/100 inch, so every coordinate is a real print dimension.
