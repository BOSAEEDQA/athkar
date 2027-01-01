"""Generate the app's SVG outlines from its existing MIT-licensed icon dependency.

Run with Python + fonttools after adding icon names. No runtime/build dependency on
Python: src/icon-paths.json is checked in. Existing shapes and colors are preserved.
"""
import json
import re
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parent.parent
vendor = root / 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons'
glyphs = json.loads((vendor / 'glyphmaps/Ionicons.json').read_text())
source = '\n'.join((root / name).read_text() for name in ['App.js', 'src/core.mjs'])
# Include literal icon names, including both branches of conditional expressions.
names = sorted(set(re.findall(r'''["']([a-z][a-z-]*)["']''', source)) & glyphs.keys())
font = TTFont(vendor / 'Fonts/Ionicons.ttf')
cmap, glyph_set = font.getBestCmap(), font.getGlyphSet()
paths = {}
for name in names:
    pen = SVGPathPen(glyph_set)
    glyph_set[cmap[glyphs[name]]].draw(pen)
    paths[name] = pen.getCommands()
ascent, descent = font['hhea'].ascent, font['hhea'].descent
license_text = (root / 'node_modules/@expo/vector-icons/LICENSE').read_text()
result = {'viewBox': f"0 {-ascent} {font['head'].unitsPerEm} {ascent - descent}", 'paths': paths, 'license': license_text}
(root / 'src/icon-paths.json').write_text(json.dumps(result, separators=(',', ':')) + '\n')
(root / 'assets/Icons-LICENSE.txt').write_text(license_text)
print(f"Generated {len(paths)} inline icons; no icon font download is required.")
