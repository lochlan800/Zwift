// Course registry: one small JSON spec per course (src/courses/<id>.json). The course list, the home-page picker,
// storage keys, physics surface and per-course behaviour all come from the specs, so a new course is a new spec plus
// its line in an area's world data (see docs/course-pipeline.md). Pure functions only, so Node tests can use it too.

export const ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const KINDS = new Set(['road', 'xc', 'mtb', 'gravel']);

// a spec with every field filled in (defaults for anything optional); throws on a spec that can't work
export function normalize(s) {
  if (!s || typeof s !== 'object' || !ID_RE.test(s.id || '')) throw new Error('course spec: bad id ' + JSON.stringify(s && s.id));
  const p = s.picker || {}, sf = s.surface || {}, w = s.world || {}, d = s.dressing || {}, h = s.hud || {}, st = s.stats || {};
  const topology = s.topology === 'p2p' ? 'p2p' : 'loop';
  const layout = Math.max(1, Math.floor(Number(s.layout) || 1));
  const level = Math.max(0, Math.floor(Number(s.level) || 0));
  const c = {
    id: s.id,
    name: String(s.name || s.id),
    region: String(s.region || ''),
    kind: KINDS.has(s.kind) ? s.kind : 'road',
    topology,
    laps: topology === 'p2p' ? 1 : Math.max(0, Math.floor(Number(s.laps) || 0)),   // 0 = the lap repeats for as long as you ride
    made: !!s.made,   // its land is made up by the game: no map file, no ghost, and it is not one of the real rides in the list
    level,            // one of the levels (src/worlds/): a race through a made-up world; 0 = no level
    heart: !!s.made && !level,   // the heart rate ride (src/made/): its road makes itself as you ride, no laps
    surface: { crr: Number(sf.crr) > 0 ? Number(sf.crr) : 0.004, cornerMu: Number(sf.cornerMu) > 0 ? Number(sf.cornerMu) : null },
    // line = the course's line in the area's world data; from/to (metres along it) ride only part of that line
    world: { bundle: String(w.bundle || 'wakefield'), line: String(w.line || s.id),
      from: Number(w.from) > 0 ? Number(w.from) : 0, to: Number(w.to) > 0 ? Number(w.to) : null },
    layout,
    // storage keys: the default template, or a legacy override for a course whose keys predate the registry
    ghostKey: own(s.storage, 'ghostKey') ? String(s.storage.ghostKey) : `hb.ghost.${s.id}.v${layout}`,
    ghostDoc: own(s.storage, 'ghostDoc') ? String(s.storage.ghostDoc) : `ghost-${s.id}-${layout}`,
    dressing: { riderAvoidsTraffic: !!d.riderAvoidsTraffic, xcCourse: !!d.xcCourse, crowd: !!d.crowd, tape: d.tape === 'start' ? 'start' : 'all', banner: String(d.banner || s.name || s.id) },
    hud: { lapCounter: topology === 'loop' && (!!h.lapCounter || Number(s.laps) > 0) },
    picker: {
      label: String(p.label || s.name || s.id), blurb: String(p.blurb || ''), sub: String(p.sub || ''), badge: String(p.badge || ''), icon: String(p.icon || s.kind || 'road'),
      desc: String(p.desc || ''), order: Number(p.order) || 99, hidden: !!p.hidden,
    },
    stats: { lengthM: Math.max(0, Number(st.lengthM) || 0), climbM: Math.max(0, Number(st.climbM) || 0) },
    source: s.source && typeof s.source === 'object' ? s.source : {},
  };
  if (c.ghostKey === c.ghostDoc) throw new Error('course spec ' + c.id + ': ghost key and doc must differ');
  return c;
}

// specs -> registry. Duplicate ids or storage keys are errors: two courses must never share a ghost.
export function buildRegistry(specs) {
  const list = specs.map(normalize).sort((a, b) => a.picker.order - b.picker.order || a.id.localeCompare(b.id));
  const byId = new Map(), keys = new Set();
  for (const c of list) {
    if (byId.has(c.id)) throw new Error('course spec: duplicate id ' + c.id);
    for (const k of [c.ghostKey, 'doc:' + c.ghostDoc]) { if (keys.has(k)) throw new Error('course spec ' + c.id + ': storage key in use: ' + k); keys.add(k); }
    byId.set(c.id, c);
  }
  return {
    list,
    get: (id) => (typeof id === 'string' && byId.has(id) ? byId.get(id) : null),   // own-key lookup: '__proto__' etc. are just unknown
    there: (id, dev = false) => byId.has(id) && (dev || !byId.get(id).picker.hidden),   // whether it is finished: a hidden one is still being built
    layout: (id) => (byId.has(id) ? byId.get(id).layout : null),
    visible: (dev = false) => list.filter((c) => !c.made && (dev || !c.picker.hidden)),
    made: () => list.filter((c) => c.heart && !c.picker.hidden),
    levels: (dev = false) => list.filter((c) => c.level && (dev || !c.picker.hidden)).sort((a, b) => a.level - b.level),
  };
}

// the picker's small grey line under a course name, e.g. "Road · 8.8 km" or "Grass · 2.0 km lap"
export function pickerSub(c) {
  const km = c.stats.lengthM ? `${(c.stats.lengthM / 1000).toFixed(1)} km` : '';
  const what = c.topology === 'p2p' ? '' : c.laps > 0 ? ` · ${c.laps} laps` : c.kind === 'road' ? '' : ' lap';
  return [c.picker.sub, km && km + what].filter(Boolean).join(' · ');
}
