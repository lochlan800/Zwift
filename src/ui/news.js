// Good news while riding: a badge that was just reached, a new best lap. One at a time, six seconds each, in the place where a burnt
// chocolate bar is told as well: at the top of the picture, where it covers neither the road nor a number. With a soft chime.
const MOST = 6, SECS = 6, GAP = 0.6;   // (SECS: as long as the animation burnPop in style.css)

/** el: the box in the ride's display; sound(): a small chime; busy(): something else stands in that place just now */
export function createNews(el, sound = () => {}, busy = () => false) {
  const line = []; let t = 0, gap = 0;
  return {
    /** html: made by the game, never by somebody else; quiet: without the chime */
    tell(html, { quiet = false } = {}) { if (line.length < MOST) line.push({ html, quiet }); },
    /** once a frame while riding */
    update(dt) {
      if (t > 0) { t -= dt; if (t <= 0) { el.classList.add('hidden'); el.innerHTML = ''; gap = GAP; } return; }
      if (gap > 0) { gap -= dt; return; }
      if (!line.length || busy()) return; const n = line.shift(); el.innerHTML = n.html; el.classList.remove('hidden'); t = SECS; if (!n.quiet) sound();
    },
    clear() { line.length = 0; t = gap = 0; el.classList.add('hidden'); el.innerHTML = ''; },
    get waiting() { return line.length + (t > 0 ? 1 : 0); },
  };
}
