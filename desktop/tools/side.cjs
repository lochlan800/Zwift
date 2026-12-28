// The picture beside the installer's text: node desktop/tools/side.cjs <portrait picture from the game> <out.bmp>
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path');
(async () => {
  const [, , pic, out] = process.argv, W = 328, H = 628, svg = fs.readFileSync(path.join(__dirname, '..', 'art', 'icon.svg'), 'utf8'), data = 'data:image/png;base64,' + fs.readFileSync(pic).toString('base64');
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: W, height: H } });
  await p.setContent(`<style>body{margin:0;font-family:Inter,'Segoe UI',sans-serif}div.a{position:relative;width:${W}px;height:${H}px;background:url(${data}) 46% 55%/auto 106%}div.s{position:absolute;inset:0;background:linear-gradient(#0a0f18cc,#0a0f1800 38%)}svg{position:absolute;left:26px;top:28px;width:66px;height:66px}b{position:absolute;left:106px;top:34px;color:#fff;font-size:28px;line-height:1.02;font-weight:800;letter-spacing:-.01em}i{color:#ffb45c;font-style:normal}</style><div class="a"><div class="s"></div>${svg}<b>Horbury<br><i>Ride</i></b></div>`);
  await p.waitForTimeout(200); const rgb = await p.evaluate(async ([src, W, H]) => { const i = new Image(); i.src = src; await i.decode(); const c = new OffscreenCanvas(W, H), x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(0, 0, W, H).data]; }, ['data:image/png;base64,' + (await p.screenshot()).toString('base64'), W, H]); await b.close();
  const row = (W * 3 + 3) & ~3, f = Buffer.alloc(54 + row * H); f.write('BM'); f.writeUInt32LE(f.length, 2); f.writeUInt32LE(54, 10); f.writeUInt32LE(40, 14); f.writeInt32LE(W, 18); f.writeInt32LE(H, 22); f.writeUInt16LE(1, 26); f.writeUInt16LE(24, 28); f.writeUInt32LE(row * H, 34);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = 4 * (y * W + x), d = 54 + (H - 1 - y) * row + 3 * x; f[d] = rgb[s + 2]; f[d + 1] = rgb[s + 1]; f[d + 2] = rgb[s]; }
  fs.writeFileSync(out, f); console.log(out, f.length);
})();
