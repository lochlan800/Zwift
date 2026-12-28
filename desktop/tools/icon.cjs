// desktop/art/icon.svg → icon.ico (all sizes Windows asks for) and icon.png: node desktop/tools/icon.cjs <folder>
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path');
(async () => {
  const out = process.argv[2], svg = fs.readFileSync(path.join(__dirname, '..', 'art', 'icon.svg'), 'utf8'), b = await chromium.launch(), p = await b.newPage(); const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256], pics = [];
  for (const n of [...sizes, 512]) { await p.setViewportSize({ width: n, height: n }); await p.setContent(`<style>body{margin:0;background:transparent}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`); pics.push(await p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: n, height: n } })); }
  await b.close(); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'icon.png'), pics.pop());
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
  sizes.forEach((n, i) => { const o = 6 + 16 * i; head[o] = n & 255; head[o + 1] = n & 255; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(pics[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += pics[i].length; });
  fs.writeFileSync(path.join(out, 'icon.ico'), Buffer.concat([head, ...pics])); console.log('icon', sizes.join(' '));
})();
