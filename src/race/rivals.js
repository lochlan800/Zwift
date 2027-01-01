// Who you ride against in the levels. They are all made up. Every world has five teams of its own and one rider everybody there wants to beat; from level to level
// they are stronger (race.js) and look more and more like professionals. They are always the same people in the same world, so that you get to know them.
import { BIKES, HATS } from '../ride/club.js';

// a team: what is written on its back, three colours and the cut of its jersey (see KITS in ride/club.js)
const T = (name, a, b, c, cut) => ({ name, a, b, c, cut });
// for each world: its teams (the last one is only worn by the best rider there), the best rider, and what they say
const WORLDS = [
  { teams: [T('KOI', 0xf4f1ea, 0xd2391f, 0x17181c, 3), T('PETAL', 0xf0a9bf, 0xffffff, 0x8d2f52, 6), T('LANTERN', 0xf2b33d, 0x7a1f1a, 0xfff4dc, 2), T('RED BRIDGE', 0xb92c1c, 0x1d1d22, 0xf1e8da, 1), T('SNOW PEAK', 0x8fc3ea, 0xf3f6fa, 0x2d5fa8, 0), T('QUEEN', 0x1a2550, 0xf3c86a, 0xf7dbe4, 5)], best: ['Hana Mori', 'f', 54, 0], title: 'the Queen of the Valley', says: ['You again? Good. I like company.', 'The gate is mine today.', 'Catch me if you can!'] },
  { teams: [T('LAVENDER', 0x8f72cf, 0xf1ecfa, 0x3a2a66, 1), T('SUNFLOWER', 0xf3bd2a, 0x3a2412, 0xfff6da, 2), T('OLIVE', 0x7f9152, 0xf4f0df, 0x2f3a1e, 6), T('CICADA', 0xdb6b4d, 0xf6e7cf, 0x5b2a22, 4), T('STONE MILL', 0xe7dcc4, 0x6c5a45, 0x2a241d, 3), T('NUMBER ONE', 0xf7f3ea, 0x7a4fc0, 0xf3b23a, 5)], best: ['Luc Fontaine', 'm', 66, 0], title: 'the Count of the Fields', says: ['The evening is long. My legs too.', 'Bonsoir! And goodbye!', 'You ride well. Not well enough yet.'] },
  { teams: [T('HARBOUR', 0x1f5fa8, 0xf4f6f8, 0x0d2748, 1), T('GULL', 0xf2f4f5, 0x8fa3b3, 0xf0b32a, 6), T('CORAL', 0xee7a66, 0xfff1e6, 0x8c2f2a, 2), T('LIGHTHOUSE', 0xc7282c, 0xf6f4ef, 0x1b1d22, 4), T('ANCHOR', 0x17283f, 0x52c3cc, 0xf1f5f7, 3), T('CAPTAIN', 0x0f3b57, 0xf6d27a, 0xf4f8fa, 5)], best: ['Nia Costas', 'f', 57, 1], title: 'the Captain of the Coast', says: ['The wind is on my side.', 'Hold on to your hat!', 'Nobody passes the lighthouse before me.'] },
  { teams: [T('FERN', 0x4c8a4f, 0xe9f0d8, 0x1c3a22, 1), T('REDWOOD', 0x8c3d2a, 0xe8d6bd, 0x2c1712, 3), T('OWL', 0x6f5c49, 0xf1e6d2, 0x221a14, 6), T('GLOW-WORM', 0x1b2a24, 0xc8ef5a, 0xf0f6e0, 2), T('RIVER', 0x3d8ea6, 0xf0f5f4, 0x123a48, 0), T('GREEN HEART', 0x12351f, 0xe7c75a, 0xf3f4e8, 5)], best: ['Bram Oakes', 'm', 74, 0], title: 'the Keeper of the Forest', says: ['Listen. The trees are cheering. For me.', 'Slow and steady? Not today.', 'You have good roots.'] },
  { teams: [T('CANYON', 0xd0603a, 0xf7e3c6, 0x54231a, 1), T('CACTUS', 0x4f8f5c, 0xf2d27a, 0x1d3a26, 2), T('EAGLE', 0x3b2b22, 0xf1ece2, 0xe0a63a, 6), T('EXPRESS', 0x1a1c20, 0xd8482c, 0xf4f1ea, 4), T('SUNSET', 0xf08a3c, 0x5c2f6e, 0xfde6c8, 3), T('GOLD RUSH', 0x20160f, 0xf0b93a, 0xfff3d6, 5)], best: ['Dusty Ray', 'm', 72, 1], title: 'the Hawk of the Canyon', says: ['This road is not big enough for two.', 'Eat my dust!', 'I race trains for breakfast.'] },
  { teams: [T('FJORD', 0x1f4f7a, 0xe9f2f6, 0x0c2336, 1), T('SALMON', 0xf1907a, 0xf5f3ee, 0x8a3a33, 3), T('GOAT', 0xe8e4da, 0x5f6f5a, 0x23291f, 2), T('RAINBOW', 0x3fa7b8, 0xf4d35a, 0xd9485a, 0), T('PINE', 0x2b5a3c, 0xeaf0e2, 0x12261a, 6), T('THUNDER', 0x16222e, 0x7fd0e6, 0xf1f7fa, 5)], best: ['Solveig Dahl', 'f', 59, 0], title: 'the Voice of the Waterfalls', says: ['Water always wins. So do I.', 'Cold legs? Push harder.', 'A hundred falls, and I have not had one.'] },
  { teams: [T('EMBER', 0xe0522c, 0x1c1a1e, 0xf7d9a8, 2), T('PALM', 0x2f8a62, 0xf3ecd6, 0x12382a, 1), T('OBSIDIAN', 0x1b1b21, 0xa6aab6, 0xe0522c, 3), T('REEF', 0x25a3b0, 0xf9e9cf, 0xe86a50, 6), T('ASH', 0x8b8a8e, 0xf1f1ef, 0x2a2a2f, 4), T('FIRE', 0x141016, 0xff7a2a, 0xffe0a8, 5)], best: ['Kai Kalani', 'm', 70, 3], title: 'the Son of the Volcano', says: ['Feel the heat?', 'The mountain is awake. Are you?', 'Too hot for you up here!'] },
  { teams: [T('GLACIER', 0x8cc6e6, 0xf6fafc, 0x1f4f80, 1), T('HUSKY', 0x8f99a5, 0xf5f6f7, 0x2a3038, 6), T('SUMMIT', 0xd03a34, 0xf7f7f5, 0x1c2c4a, 2), T('EDELWEISS', 0xf3f5f2, 0x6f9a5a, 0xe5b93a, 0), T('ICE CAVE', 0x1b4f9a, 0x9be1f2, 0xf4f9fb, 3), T('WHITE CROWN', 0xf7f9fb, 0x1d2f57, 0xf0c04a, 5)], best: ['Lena Frey', 'f', 56, 0], title: 'the Queen of the Pass', says: ['The air is thin. So is your chance.', 'I was born on this climb.', 'Breathe. And then chase me.'] },
  { teams: [T('AURORA', 0x2fbf92, 0x2b2160, 0xe4fff4, 3), T('REINDEER', 0x7b5a46, 0xf1e9df, 0xc2342e, 1), T('POLAR STAR', 0x141a33, 0xf1f4fb, 0x6fd6ff, 6), T('NIGHT TRAIN', 0x23202c, 0xf0b23c, 0xe9e6f0, 2), T('FROST', 0xbfd9ea, 0x3b5f8a, 0xf7fafc, 4), T('MIDNIGHT', 0x0d1024, 0x53e0a8, 0xb48cff, 5)], best: ['Aksel Strand', 'm', 69, 0], title: 'the Rider of the Night', says: ['I do my best work in the dark.', 'Follow the lights. If you can.', 'The night is mine.'] },
  { teams: [T('CLOUD', 0xf3f6fa, 0x9db7d9, 0x38527a, 6), T('SUNRISE', 0xf6a45a, 0xfff0dc, 0x8a3f5a, 1), T('FEATHER', 0xe9dff0, 0x8a6fb0, 0x3a2d52, 0), T('COMPASS', 0x1f3f66, 0xf0c869, 0xf4f6f8, 2), T('STORM', 0x3b4454, 0xe8ecf2, 0xf2c744, 3), T('WORLD NO 1', 0xffffff, 0xd8a93a, 0x1a2550, 5)], best: ['Zola Adeyemi', 'f', 58, 4], title: 'the best rider in the world', says: ['So you are the one they talk about.', 'I have waited for somebody like you.', 'Above the clouds there is only one first.'] },
];
// first names, whether they have a beard or not (f: a smooth face and hair in a tail, m: a beard, s: a smooth face), and how dark their skin is (0 to 4)
const NAMES = 'Ada f0,Aiko f0,Alba f1,Amir m2,Ana f1,Anders m0,Asha f3,Bea f0,Bo s0,Carla f1,Chidi m4,Cora f0,Daan m0,Dana f0,Dev m3,Diego m1,Ebba f0,Eko s2,Elif f1,Emil s0,Esra f1,Eva f0,Farah f2,Felix m0,Finn m0,Gita f3,Greta f0,Hugo m0,Ida f0,Imani f4,Ines f1,Ivo m0,Jana f0,Jari m0,Jin s0,Jonah m0,Kenji m0,Kira f0,Lars m0,Leah f0,Leo s1,Lin f0,Lola f1,Maja f0,Malik m4,Marco m1,Mei f0,Mila f0,Milo s0,Mina f1,Nadir m2,Naoki s0,Nils m0,Nora f0,Noor f2,Olga f0,Omar m2,Otto m0,Paco m1,Petra f0,Pia f0,Rafa m1,Remy m0,Rosa f1,Rui m1,Sami m2,Sana f2,Sela f4,Sven m0,Taro m0,Tess f0,Theo m0,Tia f4,Tomas m0,Uma f3,Vera f0,Wren f0,Yara f2,Yuki f0,Yusra f2,Zane m0,Zeno m1'.split(',').map((t) => { const [name, k] = t.split(' '); return { name, face: k[0], skin: +k[1] }; });

const mix = (n) => { const x = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return x - Math.floor(x); };
/** the nineteen of level n, the weakest first and the best one last, with everything that fieldview.js and field.js need to know; kits: their teams */
export function rivals(n) {
  const W = WORLDS[Math.min(WORLDS.length, Math.max(1, n)) - 1], who = [], start = (n * 23) % NAMES.length;
  for (let i = 0; i < 19; i++) {
    const h = (k) => mix(n * 131 + i * 17 + k * 7.7), boss = i === 18, P = boss ? null : NAMES[(start + i * 11) % NAMES.length], [name, sex, kgB, skinB] = boss ? W.best : [`${P.name} ${'ABCDEFGHIKLMNOPRSTVWZ'[Math.floor(h(1) * 21)]}`, P.face, 0, P.skin], f = sex === 'f', strong = i / 18;
    const kg = boss ? kgB : Math.round(f ? 52 + 14 * h(2) : 63 + 22 * h(2) - 6 * strong), kit = boss ? 5 : i % 5, w = Math.round(90 + 20 * n + 90 * strong);
    who.push({ id: 1000 + n * 100 + i, row: i, name, w, kg, cda: 0.318 + (kg - 72) * 0.0016 - 0.0012 * n + (h(3) - 0.5) * 0.010, kit, dress: W.teams[kit], build: f ? -0.3 - 0.5 * h(4) : Math.max(-0.6, Math.min(1, (kg - 72) / 14)), tail: f ? 1 : 0, smooth: sex === 'm' ? 0 : 1, bike: BIKES[(i * 4 + n) % BIKES.length], hat: boss ? W.teams[5].a : HATS[(i * 3 + n * 2 + kit) % HATS.length], skin: skinB,
      size: (f ? 0.965 : 1.0) + (h(5) - 0.5) * 0.045, legs: 0.94 + 0.10 * h(6) + 0.008 * n, boss, style: [(h(7) - 0.45) * 0.16, (h(8) - 0.5) * 0.14 + (kg < 62 ? 0.03 : 0), 0.04 + 0.16 * h(9)] });
  }
  return { who, kits: W.teams, boss: who[18], title: W.title, says: W.says };
}

// What they call out as you go past each other. Short, friendly, never the same twice in a row
export const SAYS = {
  start: ['Good luck!', 'Have fun!', 'See you at the gate!', 'What a place!', 'Ready? I am!'],
  past: ['Nice legs!', 'Go on, go!', 'Wow, strong!', 'Who was that?', 'Wait for me!', 'I will get you on the hill!', 'Well ridden!', 'Save some for the end!', 'Impressive!', 'After you!'],
  back: ['Coming through!', 'Hello again!', 'Come on, stay with me!', 'Not today!', 'Catch me!', 'You can do it, keep going!', 'Found my legs!', 'On your right!'],
  wake: ['Look at that!', 'You did this?', 'Beautiful!', 'It is waking up!'],
  last: ['Nearly there!', 'One last push!', 'The gate! I can see it!', 'All or nothing now!'],
};
