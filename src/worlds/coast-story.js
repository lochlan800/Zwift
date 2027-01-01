import { awakeNow } from './wake.js';
export function story(G) {
  const { S } = G;
  return { scale: [293.66, [0, 2, 4, 7, 9]], asleep: [{ s: S.beach, to: S.climb, reach: 600 }, { s: S.climb, to: S.via1, reach: 900 }, { s: S.slip, to: S.finish, reach: 900 }],
    film: [{ secs: 4, fov: 50, from: [[1200, 14, 60], [1000, 10, -60]], to: [[1120, 12, 40], [960, 8, -80]], title: ['Level 3', 'Turquoise Coast', ''] }],
    moments: [{ kind: 'sprint', s: S.prom - 300, to: S.prom - 40, name: 'Promenade sprint', title: 'Promenade sprint', text: '' }, { kind: 'climb', s: S.via1, to: S.top, name: 'Lighthouse climb', title: 'Lighthouse climb', text: '' }, { kind: 'final', s: S.slip + 60, to: S.finish, part: 2, title: 'The sea opens', text: '' }] };
}
