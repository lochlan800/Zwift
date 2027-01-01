// The other riders. They are all made up: their names, their strength, their weight and their kit. They are the same people on every ride, so that
// you get to know them: whoever is just ahead of you today can be caught another day.
//
// A kit: the name on the back is a town round here, the colours and the cut of each are our own (no real club wears them).
// cut: 0 plain with other sleeves, 1 hoops, 2 one broad band, 3 a sash, 4 two halves, 5 arrows, 6 a yoke over the shoulders
export const KITS = [
  { name: 'OSSETT', a: 0x1d7a4c, b: 0xf1f3ee, c: 0x0f3d28, cut: 1 },
  { name: 'WAKEFIELD', a: 0x74bfe6, b: 0x6b1c33, c: 0xf3f5f7, cut: 3 },
  { name: 'LEEDS', a: 0xf2f3f0, b: 0x2355b4, c: 0xf0c02c, cut: 2 },
  { name: 'DEWSBURY', a: 0xc1222a, b: 0x17181c, c: 0xf2f2f0, cut: 4 },
  { name: 'BATLEY', a: 0xd93b7e, b: 0x4a1537, c: 0xf6dbe6, cut: 6 },
  { name: 'MORLEY', a: 0x7b1e30, b: 0xefe4c8, c: 0x3c0f18, cut: 5 },
  { name: 'ROTHWELL', a: 0xe8d21f, b: 0x1b1d22, c: 0xffffff, cut: 6 },
  { name: 'HALIFAX', a: 0x1f4fa3, b: 0xeef2f7, c: 0x10264f, cut: 0 },
  { name: 'CASTLEFORD', a: 0x20222a, b: 0xf2a71b, c: 0xf4f1e8, cut: 1 },
  { name: 'PONTEFRACT', a: 0x5a3892, b: 0x93e2c2, c: 0x2a1a47, cut: 3 },
  { name: 'NORMANTON', a: 0x12808a, b: 0xf4f5f2, c: 0x0b3d45, cut: 2 },
  { name: 'MIRFIELD', a: 0xb7d63a, b: 0x2b3440, c: 0xf3f6ea, cut: 5 },
];
// name, usual power (W), weight (kg), kit, build (-1 slight .. 1 broad), 0 = with a beard, 1 = a smooth face and hair in a tail, 2 = a smooth face
const PEOPLE = [
  ['Elsie P', 78, 52, 0, -1, 1], ['Derek M', 88, 84, 3, 1, 0], ['Priya S', 96, 57, 2, -0.7, 1], ['Colin F', 104, 90, 8, 1, 0], ['Maureen T', 110, 63, 9, -0.3, 2], ['Nadia B', 116, 60, 6, -0.6, 1],
  ['Barry N', 121, 95, 11, 1, 0], ['Zainab K', 126, 58, 1, -0.7, 2], ['Tom B', 131, 72, 7, 0, 0], ['Hannah W', 136, 61, 4, -0.6, 1], ['Stuart G', 140, 88, 10, 0.9, 0], ['Aisha R', 144, 56, 5, -0.8, 2],
  ['Owen T', 148, 70, 0, 0, 0], ['Grace L', 152, 59, 2, -0.7, 1], ['Pete C', 156, 82, 6, 0.6, 0], ['Beth O', 160, 62, 9, -0.5, 1], ['Raj P', 164, 74, 3, 0.2, 0], ['Megan H', 167, 57, 7, -0.8, 1],
  ['Callum D', 170, 68, 11, -0.2, 0], ['Chloe A', 173, 60, 8, -0.6, 1], ['Keith V', 176, 86, 1, 0.8, 0], ['Fatima Y', 179, 55, 10, -0.9, 2], ['Liam S', 182, 71, 5, 0, 0], ['Ines V', 185, 58, 0, -0.7, 1],
  ['Harry J', 188, 77, 4, 0.3, 0], ['Rosie E', 191, 61, 3, -0.5, 1], ['Kwame A', 194, 80, 2, 0.5, 0], ['Lucy T', 197, 59, 6, -0.7, 1], ['Ben H', 200, 73, 9, 0.1, 0], ['Sanjay M', 203, 69, 7, -0.1, 0],
  ['Freya N', 206, 62, 1, -0.5, 1], ['Marcus O', 209, 84, 8, 0.7, 0], ['Ellie C', 212, 57, 11, -0.8, 1], ['Tariq H', 215, 75, 10, 0.2, 0], ['Joe K', 218, 70, 0, 0, 0], ['Maya R', 221, 60, 5, -0.6, 1],
  ['Dan L', 225, 79, 3, 0.4, 0], ['Sophie D', 229, 63, 2, -0.4, 1], ['Femi A', 233, 76, 4, 0.2, 0], ['Jack W', 237, 67, 6, -0.3, 0], ['Niamh G', 241, 59, 9, -0.7, 1], ['Luca M', 245, 72, 1, 0, 0],
  ['Holly B', 249, 61, 7, -0.5, 1], ['Adam Z', 254, 81, 11, 0.5, 0], ['Yusuf I', 259, 70, 8, -0.1, 0], ['Katie F', 264, 62, 0, -0.5, 1], ['George P', 270, 78, 10, 0.3, 0], ['Imran Q', 276, 74, 5, 0.1, 0],
  ['Tilly S', 282, 64, 3, -0.4, 1], ['Nathan E', 289, 83, 2, 0.6, 0], ['Erin J', 296, 63, 4, -0.4, 1], ['Ryan C', 304, 73, 6, 0, 0], ['Mateo G', 312, 68, 9, -0.3, 0], ['Oscar L', 321, 77, 1, 0.2, 0],
  ['Jonas B', 331, 71, 7, -0.1, 0], ['Dylan W', 342, 75, 11, 0.1, 0], ['Ruben V', 354, 72, 8, 0, 0], ['Kofi N', 367, 79, 0, 0.3, 0], ['Sam T', 381, 74, 10, 0, 0], ['Viktor H', 396, 78, 5, 0.2, 0],
];
// the paint of their bikes, and of their helmets
export const BIKES = [[0x15171b, 0xc9ced6, 0xf4f6fa], [0xc4222b, 0x17181c, 0xf4f6fa], [0xf0f2f4, 0x2355b4, 0x17181c], [0x1f6b57, 0xe9d9a6, 0xf4f6fa], [0x2c57c2, 0xf0f2f4, 0x9fd0ff], [0x6d7681, 0xe8d21f, 0x17181c], [0x20232b, 0xe04a8a, 0xf4f6fa], [0x74bfe6, 0x17325c, 0xffffff], [0xe8e2d2, 0x7b1e30, 0x17181c]];
export const HATS = [0xf2f3f0, 0x1b1d22, 0xc1222a, 0x1f4fa3, 0xe8d21f, 0x74bfe6, 0x1d7a4c, 0xe0e3e6];

const SKINS = { 'Priya S': 2, 'Nadia B': 1, 'Zainab K': 2, 'Aisha R': 3, 'Raj P': 2, 'Fatima Y': 2, 'Ines V': 1, 'Kwame A': 4, 'Sanjay M': 3, 'Marcus O': 3, 'Tariq H': 2, 'Maya R': 3, 'Femi A': 4, 'Luca M': 1, 'Yusuf I': 2, 'Imran Q': 2, 'Mateo G': 1, 'Kofi N': 4 };

/** Everybody, the weakest first: { id, name, w, kg, cda, kit, build, tail, smooth, bike, hat, skin 0..4, size, legs (how fast they like to pedal, 1 = as most do) } */
export const CLUB = PEOPLE.map(([name, w, kg, kit, build, face], id) => {
  const h = (k) => { const x = Math.sin((id + 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };       // the same for each of them for ever
  return { id, name, w, kg, cda: 0.318 + (kg - 72) * 0.0016 - (w - 200) * 0.00006 + (h(1) - 0.5) * 0.012, kit, build, tail: face === 1 ? 1 : 0, smooth: face > 0 ? 1 : 0, bike: BIKES[id * 4 % BIKES.length], hat: HATS[(id * 3 + kit) % HATS.length], skin: SKINS[name] ?? (h(2) < 0.7 ? 0 : 1), size: 0.985 + (kg - 70) * 0.0012 + (h(3) - 0.5) * 0.02, legs: 0.93 + 0.14 * h(4) };
});
