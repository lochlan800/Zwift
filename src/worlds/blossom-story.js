// Blossom Valley, what happens there: the little film before the start, the parts of the valley that are still asleep, and what there is to do along the road
// (race/moments.js). Places are metres of the ride, from the start.
export function story(G) {
  const { way, S, things } = G, ride = (s) => s - S.start, pier = ride(S.pier), isle = ride(S.isle), end = ride(S.finish), climb = ride(S.climb), top = ride(S.top);
  // a place beside the road: metres of the ride, metres to the left, metres up from the road
  const P = (d, left, up) => { const q = way.at(S.start + d, left); return [q.x, way.at(S.start + d, 0).y + up, q.z]; }, ring = things.ring, moon = things.arch;
  return {
    company: 'swan', scale: [293.66, [0, 2, 5, 7, 9]],   // (the five notes of a folk song, on D)
    // which stretches sleep until you wake them: reach = how far to both sides
    asleep: [{ s: 130, to: 430, reach: 46 }, { s: climb - 34, to: top + 14, reach: 120 }, { s: pier, to: isle, reach: 60 }],
    film: [
      { secs: 4.2, fov: 52, from: [P(600, -26, 7.5), [moon.x + 6, moon.y + 6 || 66, moon.z - 30]], to: [P(662, -30, 4.2), [moon.x + 2, 65, moon.z - 14]], title: ['Level 1', 'Blossom Valley', 'A spring morning by the lake'] },
      { secs: 5, fov: 50, from: [[768, 117, -374], [850, 98, -222]], to: [[789, 111, -332], [850, 99, -222]], wave: [1, 380, 800], title: ['Wake it up', '', 'Parts of the valley are still asleep. <b>Push hard, and the blossom opens in front of you</b>'] },
      { secs: 3.8, fov: 48, from: [P(end - 104, 0, 3.4), P(end + 8, -1.2, 4.4)], to: [P(end - 70, -0.6, 2.9), P(end + 8, -1.2, 4.8)], gate: true, title: ['The gate', '', 'It opens for the <b>first 10</b> of 20 riders'] },
    ],
    moments: [
      { kind: 'wake', part: 0, s: 96, to: 430, name: 'The avenue', title: 'Wake up the cherry trees!', won: 'The avenue is in flower!' },
      { kind: 'view', s: 468, secs: 7, title: 'Look to your right', text: 'A snow mountain, and once more in the lake' },
      { kind: 'crane', s: 566, title: 'Catch the paper crane!', won: 'You caught the crane!', lost: 'It got away' },
      { kind: 'steady', s: 836, to: 1146, name: 'swans', title: 'Ride evenly, and the swans come', won: 'All the swans fly with you!' },
      { kind: 'sprint', s: 1180, to: 1380, title: 'Sprint! 200 metres', name: 'Lake sprint' },
      { kind: 'rest', s: 1410, secs: 8, title: 'Easy road through the wood', text: 'Have a drink. The hill comes after the bridge' },
      { kind: 'view', s: 1790, secs: 7, title: 'Hear that?', text: 'The waterfall is on your left' },
      { kind: 'crane', s: 2010, title: 'There is another crane!', won: 'You caught the crane!', lost: 'It got away' },
      { kind: 'wake', part: 1, s: climb - 64, to: top - 14, name: 'Tower Hill', title: 'Wake up Tower Hill!', won: 'The whole hill is in flower!', more: 1.15 },
      { kind: 'climb', s: climb, to: top, name: 'Tower Hill', title: 'Tower Hill' },
      { kind: 'view', s: top + 46, secs: 7, title: 'The top!', text: 'You did that. Now let it roll' },
      { kind: 'last', s: end - 1000, secs: 6, title: 'The last kilometre', text: 'The long bridge, and then the gate' },
      { kind: 'wake', part: 2, s: pier - 34, to: isle, name: 'The long bridge', title: 'Wake up the lake!', won: 'Every lotus is open!', more: 1.18 },
      { kind: 'final', s: end - 190, secs: 30, title: 'The gate!', text: 'Everything you have left' },
    ],
  };
}
