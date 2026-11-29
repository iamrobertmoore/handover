# Renders public/sample/report-2024.html (made by scripts/sample-report.ts) to a print-ready A4 PDF and to one JPG per
# page made to look like a phone photo of the printed page (slight tilt, uneven light, paper behind, JPEG ~0.7).
# Usage: python scripts/sample-report-pages.py <pdf-out> [jpg-dir]
import base64, pathlib, sys
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'public/sample/report-2024.html').as_uri()
pdf_out = pathlib.Path(sys.argv[1])
jpg_dir = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else root / 'public/sample'
TILTS = [-1.6, 1.2, -0.9, 1.8]

DEGRADE = """async ([src, tilt]) => {
  const img = new Image(); img.src = src; await img.decode();
  const W = 1240, H = Math.round(W * img.height / img.width), pad = 70;
  const c = document.createElement('canvas'); c.width = W + pad * 2; c.height = H + pad * 2;
  const x = c.getContext('2d');
  const bg = x.createLinearGradient(0, 0, c.width, c.height); bg.addColorStop(0, '#8a7f70'); bg.addColorStop(1, '#5d564c');
  x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  x.save(); x.translate(c.width / 2, c.height / 2); x.rotate(tilt * Math.PI / 180);
  x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = 18; x.shadowOffsetY = 6;
  x.filter = 'blur(0.5px) contrast(0.92) brightness(1.02) sepia(0.12)';
  x.drawImage(img, -W / 2, -H / 2, W, H); x.restore(); x.filter = 'none';
  const light = x.createRadialGradient(c.width * 0.3, c.height * 0.2, 50, c.width * 0.5, c.height * 0.6, c.height);
  light.addColorStop(0, 'rgba(255,250,235,0.10)'); light.addColorStop(1, 'rgba(0,0,0,0.16)');
  x.fillStyle = light; x.fillRect(0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 900, 'height': 1200}, device_scale_factor=2)
    pg.goto(html)
    pg.emulate_media(media='print')
    pdf_out.parent.mkdir(parents=True, exist_ok=True)
    pg.pdf(path=str(pdf_out), format='A4', print_background=True, margin={'top': '0', 'bottom': '0', 'left': '0', 'right': '0'})
    pages = pg.query_selector_all('.page')
    for i, el in enumerate(pages):
        png = el.screenshot(type='png')
        src = 'data:image/png;base64,' + base64.b64encode(png).decode()
        out = pg.evaluate(DEGRADE, [src, TILTS[i % len(TILTS)]])
        (jpg_dir / f'report-2024-p{i + 1}.jpg').write_bytes(base64.b64decode(out.split(',')[1]))
    print(f'{len(pages)} pages -> {pdf_out}, JPGs in {jpg_dir}')
    b.close()
