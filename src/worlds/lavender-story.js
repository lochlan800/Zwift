// Lavender Evening, what happens there: the little film before the start, what is still asleep, and what there is to do along the road (race/moments.js). Places are metres
// of the ride, from the start.
export function story(G) {
  const { way, S, things } = G, ride = (s) => Math.round(s - S.start), end = ride(S.finish), climb = ride(S.climb), top = ride(S.square) + 40, rows = ride(S.rows), turn = ride(S.turn), sun = ride(S.sun), meadow = ride(S.balloons), plain = ride(S.plain);
  const P = (d, left, up) => { const q = way.at(S.start + d, left); return [q.x, way.at(S.start + d, 0).y + up, q.z]; }, mid = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), b = things.balloons, near = b[4], B = (q, up) => [q.x, way.at(S.balloons + 150, 0).y + up, q.z], church = [things.church.x, things.church.y + 14, things.church.z];
  return {
    scale: [220, [0, 2, 4, 7, 9]],   // (a warm five-note scale, on A)
    words: { part: 'parts of the evening', all: 'You woke everything that slept', catch: 'Glass butterflies caught', again: 'They come back if you ride here again' }, chase: 'butterfly', company: 'swallow',
    // which stretches sleep until you wake them: reach = how far to both sides
    asleep: [{ s: rows + 30, to: turn - 30, reach: 90 }, { s: meadow - 112, to: meadow + 290, reach: 80 }, { s: plain + 60, to: end - 20, reach: 150 }],
    film: [
      { secs: 4.4, fov: 50, from: [P(plain + 250, 26, 9), P(plain + 470, -6, 5)], to: [P(plain + 300, 20, 5.5), P(plain + 540, -4, 6)], title: ['Level 2', 'Lavender Evening', 'The last hour of a hot summer day'] },
      { secs: 5.2, fov: 54, from: [P(meadow + 40, 9, 3.0), B(near, 7)], to: [P(meadow + 74, 12, 4.2), B(near, 12)], wave: [1, 110, 470], title: ['Fire up the balloons', '', 'Your legs light their fires. <b>Push hard, and they rise in front of you</b>'] },
      { secs: 3.8, fov: 48, from: [P(end - 110, 0.4, 3.2), P(end + 8, -1.2, 4.4)], to: [P(end - 74, -0.4, 2.8), P(end + 8, -1.2, 4.8)], gate: true, title: ['The gate', '', 'It opens for the <b>first 10</b> of 20 riders'] },
    ],
    moments: [
      { kind: 'view', s: 96, secs: 7, title: 'Over the old bridge', text: 'And then nothing but purple' },
      { kind: 'wake', part: 0, s: rows, to: turn - 30, name: 'The lavender road', title: 'Wake up the lavender!', won: 'The whole field is in flower!' },
      { kind: 'crane', s: turn + 70, title: 'Catch the glass butterfly!', won: 'You caught the butterfly!', lost: 'It got away' },
      { kind: 'sprint', s: sun + 90, to: sun + 290, title: 'Sprint! 200 metres', name: 'Sunflower sprint' },
      { kind: 'rest', s: sun + 330, secs: 8, title: 'Easy road under the cypresses', text: 'Have a drink. The village on the hill is where you are going' },
      { kind: 'view', s: ride(S.abbey) - 60, secs: 7, title: 'Look to your left', text: 'An old abbey behind its lavender. Can you hear its bell?' },
      { kind: 'steady', s: ride(S.abbey) + 74, to: meadow - 142, name: 'swallows', title: 'Ride evenly, and the swallows come', won: 'All the swallows fly with you!' },
      { kind: 'wake', part: 1, s: meadow - 122, to: meadow + 278, name: 'The balloons', title: 'Fire up the balloons!', how: 'they rise in front of you', sign: 'balloon', won: 'Every balloon is in the sky!', more: 1.13 },
      { kind: 'climb', s: climb, to: top, name: 'Village climb', title: 'Village climb' },
      { kind: 'crane', s: climb + 120, title: 'There is another butterfly!', won: 'You caught the butterfly!', lost: 'It got away', more: 1.24 },
      { kind: 'view', s: ride(S.gate) - 46, secs: 7, title: 'Into the village', text: 'The whole street has been waiting for you' },
      { kind: 'view', s: top + 70, secs: 7, title: 'The top!', text: 'Look at the balloons: they are where you are' },
      { kind: 'last', s: end - 1000, secs: 6, title: 'The last kilometre', text: 'Straight on, into the sun' },
      { kind: 'wake', part: 2, s: plain + 40, to: end - 60, name: 'Into the sun', title: 'Wake up the last field!', won: 'The evening is all yours!', more: 1.16 },
      { kind: 'final', s: end - 190, secs: 30, title: 'The gate!', text: 'Everything you have left' },
    ],
  };
}
