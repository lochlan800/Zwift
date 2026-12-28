// desktop/art/icon.svg → the page's icons: node page/icons.cjs
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path');
(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'art', 'icon.svg'), 'utf8'), b = await chromium.launch(), p = await b.newPage();
  const draw = async (n, art, name) => { await p.setViewportSize({ width: n, height: n }); await p.setContent(`<style>body{margin:0;background:transparent}svg{display:block;width:${n}px;height:${n}px}</style>${art}`); fs.writeFileSync(path.join(__dirname, name), await p.screenshot({ omitBackground: true })); };
  await draw(192, svg, 'icon-192.png'); await draw(512, svg, 'icon-512.png');
  // for phones, which cut their own shape out of it: the picture fills the square, and the bike keeps clear of the edge
  const full = svg.replace('<g clip-path="url(#tile)">', '<g>').replace('<g fill="none" stroke="#fff"', '<g transform="translate(128 146) scale(.8) translate(-128 -146)" fill="none" stroke="#fff"'); if (full === svg) throw new Error('the picture has changed');
  await draw(512, full, 'icon-full-512.png'); await b.close(); console.log('icons');
})();
