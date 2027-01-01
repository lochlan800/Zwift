// Turquoise Coast, what happens there: the little film before the start, what is still asleep, and what there is to do along the road (race/moments.js). Places are metres
// of the ride, from the start.
import { spot } from './tube.js';

export function story(G) {
  const { way, S } = G, ride = (s) => Math.round(s - S.start), end = ride(S.finish), beach = ride(S.beach), prom = ride(S.prom), climb = ride(S.climb), via0 = ride(S.via0), via1 = ride(S.via1), top = ride(S.top), down = ride(S.down), mouth = ride(S.mouth), deep = (u) => ride(S.arc0 + u);
  const P = (d, left, up) => { const q = way.at(S.start + d, left); return [q.x, way.at(S.start + d, 0).y + up, q.z]; };
  return {
    scale: [261.63, [0, 2, 4, 7, 9]],   // (a bright five-note scale, on C)
    words: { part: 'parts of the coast', all: 'You woke the whole coast', catch: 'Pelican caught', again: 'It comes back if you ride here again' }, chase: 'pelican', company: 'gull',
    // which stretches sleep until you wake them (reach: how far to both sides). Every thing here asks only its own part: sunshades the first, sails the second, the garden in the deep the third
    asleep: [{ s: beach - 20, to: prom - 250, reach: 130 }, { s: climb + 26, to: via0 - 26, reach: 460 }, { s: deep(270), to: deep(474), reach: 120 }],
    film: [
      { secs: 4.6, fov: 46, from: [[1268, 34, 214], [1000, 16, -250]], to: [[1196, 19, 150], [985, 17, -270]], title: ['Level 3', 'Turquoise Coast', 'A bright morning by the sea'] },
      { secs: 5.4, fov: 60, from: [spot(286, 1.6, 2.1), spot(330, 0.4, 3.6)], to: [spot(308, 1.0, 1.9), spot(352, -0.6, 4.4)], wave: [2, 20, 190], title: ['Under the sea', '', 'Your legs light up the deep. <b>Push hard, and it glows in front of you</b>'] },
      { secs: 3.8, fov: 48, from: [P(end - 96, 0.6, 3.0), P(end + 8, -1.2, 4.4)], to: [P(end - 64, -0.4, 2.7), P(end + 8, -1.2, 4.8)], gate: true, title: ['The gate', '', 'It opens for the <b>first 10</b> of 20 riders'] },
    ],
    moments: [
      { kind: 'view', s: 90, secs: 7, title: 'Good morning!', text: 'Over the hill, up to the lighthouse, and down to the fish' },
      { kind: 'steady', s: 150, to: ride(S.rocks) + 2, name: 'gulls', title: 'Ride evenly, and the gulls come', won: 'All the gulls fly with you!' },
      { kind: 'climb', s: ride(S.rocks) + 8, to: ride(S.head) - 8, name: 'Chapel hill', title: 'Chapel hill' },
      { kind: 'crane', s: 640, title: 'Catch the pelican!', won: 'You caught the pelican!', lost: 'The pelican got away' },
      { kind: 'view', s: ride(S.head) + 2, secs: 8, title: 'The chapel!', text: 'The whole bay is yours. The lighthouse over there is next', out: { turn: 0.44, up: 3.6, back: 4.6, secs: 9 } },
      { kind: 'wake', part: 0, s: beach - 32, to: prom - 256, name: 'The beach', title: 'Good morning, beach!', how: 'the sunshades open in front of you', sign: 'shade', won: 'The whole beach is awake!' },
      { kind: 'sprint', s: prom - 236, to: prom - 36, title: 'Sprint! 200 metres', name: 'Promenade sprint' },
      { kind: 'rest', s: prom - 6, secs: 7, title: 'Easy now', text: 'Have a drink. The climb to the lighthouse starts round the corner' },
      { kind: 'wake', part: 1, s: climb + 14, to: via0 - 30, name: 'The boats', title: 'Hoist the sails!', how: 'the boats below you hoist their sails', sign: 'sail', won: 'The whole bay is under sail!', more: 1.13 },
      { kind: 'view', s: via0 + 8, secs: 7, title: 'Over the old bridge', text: 'Boats sail through underneath you' },
      { kind: 'climb', s: via1 + 10, to: top - 6, name: 'Lighthouse climb', title: 'Lighthouse climb' },
      { kind: 'crane', s: via1 + 150, title: 'There is the pelican again!', won: 'You caught the pelican!', lost: 'The pelican got away', more: 1.24 },
      { kind: 'view', s: top + 4, secs: 8, title: 'The lighthouse!', text: 'You did that. Look how far you can see', out: { turn: 0.38, up: 4.2, back: 5.5, secs: 9.5 } },
      { kind: 'view', s: down + 40, secs: 6, title: 'Now let it roll', text: 'All the way down to the sea' },
      { kind: 'view', s: ride(S.arch) - 74, secs: 4, title: 'Through the rock!', text: 'Keep your head down' },
      { kind: 'steady', s: mouth + 6, to: ride(S.slip) - 12, look: 'dolphin', name: 'dolphins', title: 'Ride evenly, and the dolphins come', won: 'All the dolphins swim with you!' },
      { kind: 'last', s: end - 1000, secs: 6, title: 'The last kilometre', text: 'It runs under the sea' },
      { kind: 'wake', part: 2, s: deep(262), to: deep(474), name: 'The deep', title: 'Light up the deep!', how: 'it glows in front of you', sign: 'glow', won: 'The deep is full of light!', more: 1.15 },
      { kind: 'view', s: deep(506), secs: 6, title: 'Up to the sun', text: 'A long pull, and the dolphins are waiting' },
      { kind: 'final', s: end - 150, secs: 30, title: 'Up to the gate!', text: 'The last ramp. Everything you have left' },
    ],
  };
}
