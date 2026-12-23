import type { CardDef, CheatsheetDef, SheetCard } from '$lib/cheatsheet';
import type { ArenaDiagramData, ArenaElement } from '$lib/arena';
import {
  aoeCircle,
  aoeRect,
  arrow,
  boss,
  curvedArrow,
  diagram,
  player,
  polygon,
  tether,
  text,
  waymark
} from '$lib/arena';

// Diagrams are drawn on a 100x100 field with the arena centered at (50, 50). Positions
// follow the NAUR raidplans. Keep copy in `notes`, not in the diagram, so it stays
// readable when a card is resized.

const NEUROLINK = '#22d3ee';
const DANGER = '#ef4444';
const HATCH = '#22c55e';
const THUNDER = '#facc15';
const BLEED = '#a855f7';
const TETHER = '#4ade80';

const arena = (elements: ArenaElement[]): ArenaDiagramData =>
  diagram('circle', elements, { bgColor: '#242731' });

const neurolink = (x: number, y: number) => aoeCircle(x, y, 5.5, { color: NEUROLINK });
const label = (name: string, x: number, y: number, fontSize = 5) => text(name, x, y, { fontSize });
const enemy = (name: string, x: number, y: number, rotation: number, size = 8) => [
  boss(x, y, { rotation, size }),
  label(name, x, y, name.length > 5 ? 4 : 4.5)
];
const party = (x: number, y: number, r = 7) => [
  aoeCircle(x, y, r, { color: '#e2e8f0' }),
  label('Party', x, y, 4.5)
];
const tower = (x: number, y: number, r = 5) => aoeCircle(x, y, r, { opacity: 0.45 });
const thunder = (x: number, y: number) => [
  aoeCircle(x, y, 7.5, { color: THUNDER }),
  label('⚡', x, y, 6)
];

const FELLRUIN_ARENA = [
  ...enemy('Bahamut', 50, 18, 180, 11),
  ...enemy('Nael', 26, 60, 180, 7),
  ...enemy('Twin', 74, 60, 180, 7),
  neurolink(27, 38),
  neurolink(73, 38),
  neurolink(50, 74)
];

const TRUE_NORTH_NEUROLINKS = [
  neurolink(50, 26),
  neurolink(27, 62),
  neurolink(73, 62),
  waymark('1', 50, 26),
  waymark('2', 27, 62),
  waymark('3', 73, 62)
];

const ADDS_MARKERS = [waymark('1', 29, 35), waymark('3', 71, 35), waymark('2', 50, 70)];

const image = (name: string) => `/ultimates/ucob/${name}.webp`;

const cards: CardDef[] = [
  {
    id: 1,
    title: 'Quickmarch Spots',
    phase: 'all',
    diagram: diagram(
      'square',
      [
        player('MT', 38, 14, { size: 9 }),
        player('H1', 38, 38, { size: 9 }),
        player('M1', 38, 62, { size: 9 }),
        player('R1', 38, 86, { size: 9 }),
        player('OT', 62, 14, { size: 9 }),
        player('H2', 62, 38, { size: 9 }),
        player('M2', 62, 62, { size: 9 }),
        player('R2', 62, 86, { size: 9 }),
        ...[14, 38, 62, 86].flatMap((y, i) => [
          label(`L${i + 1}`, 17, y, 11),
          label(`R${i + 1}`, 83, y, 11)
        ])
      ],
      { bgColor: 'transparent' }
    ),
    notes: ['1 is northmost, 4 is southmost'],
    roles: {
      MT: 'L1',
      OT: 'R1',
      H1: 'L2',
      H2: 'R2',
      M1: 'L3',
      M2: 'R3',
      R1: 'L4',
      R2: 'R4'
    }
  },
  {
    id: 2,
    title: 'Opening Twisters + Stack',
    phase: 'p1',
    diagram: arena([
      ...enemy('Twin', 50, 27, 0),
      aoeCircle(50, 44, 8),
      label('Stack', 50, 44),
      player('MT', 44, 11),
      player('OT', 60, 14),
      player('M1', 35, 36),
      player('M2', 65, 36),
      player('H1', 29, 50),
      player('H2', 71, 50),
      player('R1', 39, 64),
      player('R2', 61, 64)
    ]),
    image: image('twin-0'),
    notes: [
      'Rough spread to bait twisters, then run in for the stack',
      { warn: 'Both tanks and one healer stay out of the stack for LB' }
    ],
    roles: { TANK: 'Stay out of stack', HEALER: 'One healer stays out of stack' }
  },
  {
    id: 3,
    title: 'Liquid Hells 1',
    phase: 'p1',
    diagram: arena([
      ...enemy('Twin', 27, 60, 225),
      player('MT', 12, 58),
      player('OT', 17, 73),
      player('M1', 30, 44),
      player('M2', 43, 57),
      player('H1', 43, 70),
      player('H2', 29, 80),
      player('RANGED', 43, 84),
      ...[
        [83, 75],
        [89, 63],
        [91, 51],
        [89, 39]
      ].map(([x, y]) => aoeCircle(x, y, 8, { color: DANGER })),
      player('RANGED', 84, 27),
      curvedArrow(82, 78, 89, 38, { curvature: 7, width: 1.2 }),
      waymark('3', 73, 62),
      waymark('1', 50, 26)
    ]),
    image: image('twin-2'),
    notes: ['**74%** to first Hatch', 'Phys ranged baits puddles edge to edge'],
    roles: {
      TANK: 'Boss can sit between 1 and 2 for first Hatch',
      RANGED: 'Phys ranged baits all puddles'
    }
  },
  {
    id: 4,
    title: 'Hatch + Liquid Hells 2',
    phase: 'p1',
    diagram: arena([
      ...enemy('Twin', 36, 47, 45),
      player('MT', 26, 57),
      ...[
        [91, 63],
        [92, 51],
        [90, 39]
      ].map(([x, y]) => aoeCircle(x, y, 8, { color: DANGER, opacity: 0.15 })),
      aoeCircle(62, 11, 9, { color: DANGER }),
      player('RANGED', 62, 11),
      arrow(71, 15, 79, 21, { width: 1 }),
      aoeCircle(50, 29, 10, { color: HATCH }),
      player('RANGED', 50, 29),
      label('Caster', 50, 42)
    ]),
    image: image('baits-6'),
    notes: [
      'Caster intercepts Hatch if it targets the phys ranged',
      { warn: 'Next is Hatch + Twister: drop twisters outside the Neurolink' }
    ],
    roles: { RANGED: 'Phys: puddles. Caster: take their Hatch' }
  },
  {
    id: 5,
    title: 'Twintania 44%',
    phase: 'p1',
    diagram: arena([
      ...enemy('Twin', 72, 60, 110),
      player('MT', 88, 57),
      player('OT', 85, 71),
      player('M1', 61, 47),
      player('M2', 56, 62),
      player('H1', 53, 78),
      player('H2', 67, 82),
      player('RANGED', 54, 91),
      player('RANGED', 76, 18),
      waymark('1', 50, 26),
      waymark('2', 27, 62)
    ]),
    image: image('twin-5'),
    notes: [
      { row: ['1', 'Liquid Hells 3, then double Hatches'] },
      { row: ['2', 'Fireball stack + random puddles'] },
      { row: ['3', 'Hatches + Liquid Hells 4'] },
      { warn: "Don't drop puddles on the stack" }
    ],
    roles: {
      TANK: 'Boss can sit mid until the stack',
      RANGED: 'Phys ranged keeps baiting puddles'
    }
  },
  {
    id: 6,
    title: 'Nael Order',
    phase: 'p2',
    notes: [
      { head: 'Quotes' },
      { row: ['1', '**In**, then out or stack'] },
      { row: ['2', '**Stack**, then in or out'] },
      { row: ['3', '**Spread**, then in or out'] },
      { head: 'Fire tethers' },
      { row: ['1', 'In'] },
      { row: ['2', '**Out**'] },
      { row: ['3', 'In (2nd stays out)'] },
      { row: ['4', 'In'] },
      { head: 'After divebombs' },
      'Tank > stack, or spread > tank'
    ]
  },
  {
    id: 7,
    title: 'Nael Transition',
    phase: 'p2',
    diagram: arena([
      aoeRect(50, 48, 22, 14, { color: DANGER }),
      waymark('1', 50, 26),
      player('TANK', 50, 65),
      label('Aggro, on D', 50, 75),
      player('TANK', 31, 50),
      player('R1', 15, 57),
      player('M1', 23, 77),
      player('H1', 39, 89),
      player('H2', 61, 89),
      player('M2', 70, 52),
      player('R2', 85, 65)
    ]),
    image: image('nael-1'),
    notes: [
      'Stack on **D** for the knockback, then spread roughly into Quickmarch spots',
      'Tank with aggro takes the dive on D'
    ],
    roles: { TANK: 'If you have aggro, take the dive on D' }
  },
  {
    id: 8,
    title: 'Quote 1 + Thunders',
    phase: 'p2',
    diagram: arena([
      aoeCircle(50, 62, 35, { color: DANGER, opacity: 0.25 }),
      aoeCircle(50, 62, 20, { color: '#242731', opacity: 1 }),
      ...enemy('Nael', 50, 62, 0),
      ...party(50, 48, 6),
      ...thunder(40, 73),
      ...thunder(60, 73)
    ]),
    image: image('nael-7'),
    notes: [
      'Quote is **in**, then out or stack',
      'Thunders make a Mickey Mouse shape opposite the party, inside the first Chariot'
    ]
  },
  {
    id: 9,
    title: 'Cleanses + Tethers',
    phase: 'p2',
    diagram: arena([
      ...enemy('Nael', 50, 62, 0),
      aoeCircle(50, 42, 9, { color: '#f8fafc', opacity: 0.2 }),
      ...party(50, 42),
      tether(94, 42, 58, 42, { color: '#f97316', width: 1.2 }),
      label('Fire', 82, 37),
      curvedArrow(58, 48, 66, 66, { curvature: -5, width: 1.2 }),
      label('CW', 71, 57)
    ]),
    image: image('nael-9'),
    notes: [
      'Party rotates **CW** around the boss to drop puddles',
      'Dooms take their own cleanse puddle',
      { warn: '2nd tether goes OUT, the rest go in' }
    ]
  },
  {
    id: 10,
    title: 'Thunder Timing',
    phase: 'p2',
    diagram: arena([
      ...enemy('Nael', 50, 62, 0),
      ...party(50, 44),
      ...thunder(70, 38),
      ...thunder(35, 78),
      arrow(63, 40, 58, 42, { width: 1 }),
      curvedArrow(28, 73, 42, 45, { curvature: -8, width: 1 })
    ]),
    image: image('nael-13'),
    notes: [
      { row: ['2nd', '**Before** the quote. Drop it, then join the stack'] },
      { row: ['3rd', '**Before** tether 3. Join the tether stack after the fireball'] },
      { row: ['4th', '**After** tether 4. Take fire, then move CCW or away from boss'] }
    ]
  },
  {
    id: 11,
    title: 'Divebombs',
    phase: 'p2',
    diagram: arena([
      ...enemy('Nael', 50, 45, 0),
      ...(
        [
          [50, 8],
          [73, 13],
          [50, 92],
          [8, 50],
          [18, 20]
        ] as [number, number][]
      ).flatMap(([x, y], i) => [
        aoeCircle(x, y, 5.5, { color: HATCH, opacity: 0.45 }),
        label(`${i + 1}`, x, y, 7)
      ]),
      arrow(56, 13, 79, 25, { color: DANGER, width: 1 }),
      arrow(78, 17, 82, 21, { color: DANGER, width: 1 }),
      arrow(57, 92, 64, 90, { color: DANGER, width: 1 }),
      arrow(9, 57, 13, 69, { color: DANGER, width: 1 }),
      arrow(18, 27, 16, 68, { color: DANGER, width: 1 }),
      waymark('A', 86, 25, { size: 6 }),
      waymark('B', 70, 87, { size: 6 }),
      waymark('C', 15, 75, { size: 6 })
    ]),
    image: image('divebombs-2'),
    notes: [
      'Count dragons CW from N. Baits are on markers unless cursed',
      { row: ['A', 'Dragons 1 + 2. Snapshots on **1st** puddle'] },
      { row: ['B', 'Dragon 3. Snapshots on **3rd** puddle'] },
      { row: ['C', 'Dragons 4 + 5. Move in when marker disappears'] }
    ]
  },
  {
    id: 12,
    title: 'Final Quote: Stack',
    phase: 'p2',
    diagram: arena([
      aoeCircle(50, 24, 9, { color: DANGER }),
      player('TANK', 50, 24),
      label('Nael dive', 50, 11),
      aoeCircle(50, 56, 17),
      ...(
        [
          ['TANK', 50, 46],
          ['H1', 40, 52],
          ['H2', 60, 52],
          ['M1', 40, 63],
          ['M2', 60, 63],
          ['R1', 50, 57],
          ['R2', 50, 68]
        ] as const
      ).map(([job, x, y]) => player(job, x, y, { size: 4.6 }))
    ]),
    image: image('divebombs-13'),
    notes: [
      { row: ['1', 'Nael dives the tank'] },
      { row: ['2', 'Stack mid'] },
      'Healer can rescue the last bait in'
    ],
    roles: { TANK: 'With aggro: away from the party until the dive' }
  },
  {
    id: 13,
    title: 'Final Quote: Spread',
    phase: 'p2',
    diagram: arena([
      player('H1', 29, 22),
      player('M1', 23, 36),
      player('R1', 38, 37),
      player('R2', 24, 50),
      player('H2', 43, 52),
      player('M2', 61, 52),
      player('MT', 62, 24),
      player('OT', 62, 38),
      waymark('1', 50, 26),
      waymark('2', 27, 62),
      waymark('3', 73, 62)
    ]),
    image: image('divebombs-9'),
    notes: [
      { row: ['1', 'Spread west-ish'] },
      { row: ['2', 'Nael dives the tank'] },
      'Save room mid for the last dive baits'
    ],
    roles: { TANK: 'With aggro: away from the party after the spread' }
  },
  {
    id: 15,
    title: 'Quickmarch: Dive',
    phase: 'p3',
    diagram: arena([
      aoeRect(50, 50, 44, 94, { color: DANGER, opacity: 0.25 }),
      arrow(37, 10, 37, 26, { width: 1.4 }),
      arrow(50, 10, 50, 26, { width: 1.4 }),
      arrow(63, 10, 63, 26, { width: 1.4 }),
      player('MT', 18, 23),
      player('H1', 11, 40),
      player('M1', 11, 59),
      player('R1', 18, 76),
      player('OT', 82, 23),
      player('H2', 89, 40),
      player('M2', 89, 59),
      player('R2', 82, 76)
    ]),
    image: image('quickmarch-0'),
    notes: ['Dragon spawn is **new North**', { warn: 'Twisters when the dive goes off' }],
    roles: {
      MT: 'L1 - left, northmost',
      OT: 'R1 - right, northmost',
      H1: 'L2 - left, 2nd from north',
      H2: 'R2 - right, 2nd from north',
      M1: 'L3 - left, 3rd from north',
      M2: 'R3 - right, 3rd from north',
      R1: 'L4 - left, southmost',
      R2: 'R4 - right, southmost'
    }
  },
  {
    id: 16,
    title: 'Quickmarch: Shakers',
    phase: 'p3',
    diagram: arena([
      ...enemy('Bahamut', 50, 52, 0, 11),
      tether(47, 41, 40, 34, { color: TETHER, width: 1 }),
      tether(53, 41, 60, 34, { color: TETHER, width: 1 }),
      player('MT', 38, 32),
      player('OT', 62, 32),
      player('H1', 21, 26, { marker: 'green' }),
      player('H2', 79, 26, { marker: 'green' }),
      aoeCircle(28, 73, 14),
      player('DPS', 21, 69),
      player('DPS', 35, 69),
      player('DPS', 28, 80),
      player('DPS', 72, 73, { marker: 'green' })
    ]),
    image: image('quickmarch-3'),
    notes: [
      'Shakers on both healers and one DPS',
      'Other DPS stack SW',
      'Tethers hit anyone nearby'
    ],
    roles: {
      MT: 'Take tether, go NW-ish',
      OT: 'Take tether, go NE-ish',
      H1: 'Earthshaker NW',
      H2: 'Earthshaker NE',
      DPS: 'Stack SW. If you get Earthshaker, take it SE'
    }
  },
  {
    id: 17,
    title: 'Blackfire',
    phase: 'p3',
    diagram: arena([
      ...enemy('Nael', 50, 8, 180),
      ...[24, 35, 45, 54].map((y) => aoeCircle(50, y, 9, { color: DANGER })),
      tower(22, 34, 10),
      tower(22, 66, 10),
      tower(78, 34, 10),
      tower(78, 66, 10),
      player('DPS', 22, 34),
      player('DPS', 22, 66),
      player('TANK', 78, 34),
      player('HEALER', 78, 66),
      player('DPS', 44, 71, { size: 5 }),
      player('SUP', 56, 71, { size: 5 }),
      player('DPS', 44, 82, { size: 5 }),
      player('SUP', 56, 82, { size: 5 }),
      label('Stack', 50, 92)
    ]),
    image: image('blackfire-4'),
    notes: [
      'Run towards Nael. **Supports CW, DPS CCW**',
      { warn: 'Wait for 2 puddles before taking a tower' },
      'Stack near the first Liquid Hell'
    ],
    roles: {
      TANK: 'CW. Tower closer to Nael',
      HEALER: 'CW. Tower closer to the stack',
      DPS: 'CCW. Use eyes for towers'
    }
  },
  {
    id: 18,
    title: 'Fellruin: In > Spread',
    phase: 'p3',
    diagram: arena([
      aoeCircle(27, 60, 34, { color: '#fde68a', opacity: 0.2 }),
      aoeCircle(27, 60, 21, { color: '#242731', opacity: 1 }),
      ...enemy('Bahamut', 50, 16, 180, 11),
      ...enemy('Twin', 74, 60, 180, 7),
      tether(45, 26, 24, 44, { color: TETHER, width: 1 }),
      tether(49, 28, 37, 46, { color: TETHER, width: 1 }),
      player('MT', 21, 47, { size: 5 }),
      player('OT', 35, 47, { size: 5 }),
      player('H1', 16, 60, { size: 5 }),
      player('H2', 38, 60, { size: 5 }),
      player('M1', 27, 60, { size: 5 }),
      player('M2', 27, 71, { size: 5 }),
      player('R1', 16, 71, { size: 5 }),
      player('R2', 38, 71, { size: 5 }),
      label('Nael', 27, 85)
    ]),
    image: image('fellruin-2'),
    notes: ['Stack center for the quote', 'Party in on **Nael**, then spread'],
    roles: { TANK: 'Stay in front of the party to grab tethers' }
  },
  {
    id: 19,
    title: 'Fellruin: Spread > In',
    phase: 'p3',
    diagram: arena([
      ...FELLRUIN_ARENA,
      tether(47, 29, 43, 36, { color: TETHER, width: 1 }),
      tether(53, 29, 57, 36, { color: TETHER, width: 1 }),
      player('MT', 42, 40, { size: 5 }),
      player('OT', 58, 40, { size: 5 }),
      player('H1', 39, 51, { size: 5 }),
      player('H2', 61, 51, { size: 5 }),
      player('M1', 39, 62, { size: 5 }),
      player('M2', 61, 62, { size: 5 }),
      player('R1', 39, 74, { size: 5 }),
      player('R2', 61, 74, { size: 5 })
    ]),
    image: image('fellruin-6'),
    notes: ['Loose Quickmarch spread around mid, **facing Bahamut**'],
    roles: { TANK: 'Grab tether' }
  },
  {
    id: 20,
    title: 'Fellruin: Tethers',
    phase: 'p3',
    diagram: arena([
      ...FELLRUIN_ARENA,
      tether(43, 25, 31, 34, { color: TETHER, width: 1 }),
      tether(57, 25, 69, 34, { color: TETHER, width: 1 }),
      player('MT', 27, 38, { size: 4.2 }),
      player('OT', 73, 38, { size: 4.2 }),
      ...(
        [
          ['H1', 41, 70],
          ['M1', 50, 70],
          ['H2', 59, 70],
          ['R1', 41, 79],
          ['M2', 50, 79],
          ['R2', 59, 79]
        ] as const
      ).map(([job, x, y]) => player(job, x, y, { size: 4.2 }))
    ]),
    image: image('fellruin-9'),
    notes: [
      'Party in the Neurolink **opposite Bahamut**',
      { warn: 'Spread right after Aetheric Profusion' }
    ],
    roles: {
      MT: 'Take tether to the left Neurolink, facing Bahamut',
      OT: 'Take tether to the right Neurolink, facing Bahamut'
    }
  },
  {
    id: 21,
    title: 'Heavensfall: Dives',
    phase: 'p3',
    diagram: arena([
      ...[45, 135].map((rotation) =>
        aoeRect(50, 50, 26, 94, { rotation, color: DANGER, opacity: 0.25 })
      ),
      label('Nael', 50, 3),
      ...enemy('Bahamut', 17, 17, 135, 9),
      ...enemy('Twin', 83, 17, 225),
      player('MT', 43, 11),
      player('OT', 57, 11),
      player('H1', 11, 43),
      player('M1', 11, 57),
      player('H2', 89, 43),
      player('M2', 89, 57),
      player('R1', 43, 89),
      player('R2', 57, 89)
    ]),
    image: image('heavensfall-1'),
    notes: [
      'Nael is **new North**, under Nael is safe',
      'Stack center, move as soon as markers appear',
      { warn: 'Twisters when the dive goes off' }
    ],
    roles: {
      TANK: 'Towards Nael',
      H1: 'Left of bosses',
      M1: 'Left of bosses',
      H2: 'Right of bosses',
      M2: 'Right of bosses',
      RANGED: 'Opposite Nael'
    }
  },
  {
    id: 22,
    title: 'Heavensfall: Towers',
    phase: 'p3',
    diagram: arena([
      ...(
        [
          ['OT', 50, 22, 50, 10],
          ['H2', 61.4, 24.4, 66.3, 13.5],
          ['M2', 75.6, 38.6, 86.5, 33.7],
          ['R2', 78, 50, 90, 50],
          ['R1', 50, 78, 50, 90],
          ['M1', 38.2, 75.4, 33.1, 86.3],
          ['H1', 24, 60.5, 12.9, 65],
          ['MT', 24, 39.5, 12.9, 35]
        ] as const
      ).flatMap(([job, x, y, tx, ty]) => [
        tower(tx, ty),
        tether(x, y, tx, ty, { color: '#94a3b8', width: 0.6 }),
        player(job, x, y, { size: 5.5 })
      ]),
      label('Nael', 50, 3),
      label('CCW', 39, 50),
      label('CW', 61, 50)
    ]),
    image: image('heavensfall-6'),
    notes: [
      { row: ['R1-R4', 'Under Nael, then CW'] },
      { row: ['L1-L4', 'CCW from Nael'] },
      'Bait pepperonis near the outside',
      'Safe distance is near the Neurolinks'
    ],
    roles: {
      OT: 'Tower under Nael',
      H2: '1st tower CW from Nael',
      M2: '2nd tower CW from Nael',
      R2: '3rd tower CW from Nael',
      MT: '1st tower CCW from Nael',
      H1: '2nd tower CCW from Nael',
      M1: '3rd tower CCW from Nael',
      R1: '4th tower CCW from Nael'
    }
  },
  {
    id: 23,
    title: 'Heavensfall: Toilet',
    phase: 'p3',
    diagram: arena([
      polygon(
        [
          [50, 50],
          [59, 5],
          [77, 12],
          [91, 28],
          [96, 49],
          [93, 68]
        ],
        { color: '#f97316' }
      ),
      polygon(
        [
          [50, 50],
          [41, 95],
          [23, 88],
          [9, 72],
          [4, 51],
          [7, 32]
        ],
        { color: '#f97316' }
      ),
      ...[
        [12, 48],
        [30, 78],
        [54, 18],
        [70, 72]
      ].map(([x, y]) => aoeCircle(x, y, 7, { color: BLEED, opacity: 0.5 })),
      aoeCircle(50, 50, 14, { color: '#fb7185' }),
      label('Stack', 50, 50),
      curvedArrow(45, 27, 28, 43, { curvature: 4, width: 1.2 }),
      curvedArrow(52, 72, 70, 58, { curvature: 1, width: 1.2 })
    ]),
    image: image('heavensfall-12'),
    notes: [
      '4 bleed puddles on random people',
      'Spiral inwards to the center for the stack',
      { warn: "Don't drop bleeds in the center" }
    ]
  },
  {
    id: 24,
    title: 'Tenstrike: Spread',
    phase: 'p3',
    diagram: arena([
      ...TRUE_NORTH_NEUROLINKS,
      ...enemy('Bahamut', 50, 50, 180, 11),
      player('MT', 36, 26),
      player('OT', 64, 26),
      player('H1', 24, 36),
      player('H2', 76, 36),
      player('M1', 22, 50),
      player('M2', 78, 50),
      player('R1', 40, 74),
      player('R2', 60, 74)
    ]),
    image: image('tenstrike-0'),
    notes: [{ warn: '1 is always North' }, 'Loose Quickmarch spread, facing North']
  },
  {
    id: 25,
    title: 'Tenstrike: Hatches',
    phase: 'p3',
    diagram: arena([
      ...TRUE_NORTH_NEUROLINKS,
      ...enemy('Bahamut', 50, 51, 180, 8),
      ...[
        [50, 39],
        [39, 57],
        [61, 57]
      ].map(([x, y]) => aoeCircle(x, y, 3, { color: HATCH, opacity: 0.8 })),
      player('ANY', 28, 18),
      arrow(35, 20, 43, 24, { width: 1.2 }),
      player('ANY', 82, 42),
      arrow(80, 49, 77, 55, { width: 1.2 }),
      player('ANY', 42, 82),
      arrow(38, 76, 32, 69, { width: 1.2 })
    ]),
    image: image('tenstrike-6'),
    notes: [
      'Use your eyes, one Hatch per Neurolink',
      '**No marker:** stay away from the explosions, spread for Nael dives',
      '**After soaking:** straight back to the wall',
      'Jump to signal for the 2nd Hatch, approach from the side'
    ]
  },
  {
    id: 26,
    title: 'Tenstrike: Shakers',
    phase: 'p3',
    diagram: arena([
      neurolink(50, 27),
      waymark('1', 50, 27),
      ...enemy('Bahamut', 50, 55, 180, 9),
      player('ANY', 42, 19),
      player('ANY', 58, 19),
      player('ANY', 42, 35),
      player('ANY', 58, 35),
      player('ANY', 17, 38, { marker: 'green' }),
      player('ANY', 83, 38, { marker: 'green' }),
      player('ANY', 25, 76, { marker: 'green' }),
      player('ANY', 75, 76, { marker: 'green' })
    ]),
    image: image('tenstrike-9'),
    notes: [
      { warn: '1 marker is safe' },
      'Use eyes, take shakers away from 1',
      'Stand on the corners of 1 to signal 2nd shakers'
    ]
  },
  {
    id: 27,
    title: 'Grand Octet: Run',
    phase: 'p3',
    diagram: arena([
      ...enemy('Bahamut', 50, 85, 0, 10),
      ...party(50, 50),
      arrow(50, 42, 50, 13, { width: 1.6 }),
      curvedArrow(41.7, 10.9, 10.6, 43.1, { curvature: 15, width: 1.6 }),
      curvedArrow(10, 51.4, 28.8, 83.9, { curvature: 10, width: 1.6 }),
      label('CCW', 32, 36, 6)
    ]),
    image: image('octet-5'),
    notes: [
      'Go **opposite Bahamut**, then run',
      { row: ['Cardinal', 'CCW (shown)'] },
      { row: ['Intercard', 'CW'] },
      'Nael opposite? Start one dragon over in the run direction',
      { warn: 'Sprint after 2nd dive' }
    ]
  },
  {
    id: 28,
    title: 'Grand Octet: Towers',
    phase: 'p3',
    diagram: arena([
      ...[
        [32, 31],
        [52, 22],
        [74, 40],
        [37, 74]
      ].map(([x, y]) => tower(x, y, 8)),
      player('TANK', 50, 52),
      label('LB3', 50, 62, 6),
      label('Twin', 21, 13),
      label('Bahamut', 50, 91),
      player('ANY', 13, 28),
      label('Twin bait', 15, 39)
    ]),
    image: image('octet-9'),
    notes: [
      'Move mid after the Bahamut (orange) marker',
      '**No marker:** bait Twin CCW against the wall',
      { warn: 'Twisters spawn when towers go off' },
      "Arm's Length / Surecast just in case"
    ],
    roles: { TANK: 'LB3 when Bahamut dives' }
  },
  {
    id: 30,
    title: 'Adds Order',
    phase: 'p4',
    notes: [
      { seq: ['Mini Busters', 'Liquid Hells'] },
      { seq: ['Hatch', 'Twister'] },
      { seq: ['Quote', 'Twister'] },
      'Megaflare',
      { warn: 'Swap' },
      { seq: ['Mini Busters', 'Liquid Hells'] },
      { seq: ['Hatch', 'Twister'] },
      { seq: ['Quote', 'Twister'] },
      { warn: 'Swap' },
      'Megaflare',
      'Enrage'
    ]
  },
  {
    id: 31,
    title: 'Adds: Liquid Hells',
    phase: 'p4',
    diagram: arena([
      ...ADDS_MARKERS,
      boss(50, 25, { rotation: 0, size: 9 }),
      label('Adds', 50, 25, 4.5),
      player('MT', 36, 15),
      player('OT', 64, 15),
      player('M1', 41, 40),
      player('M2', 59, 40),
      player('H1', 14, 45),
      player('H2', 86, 38),
      ...[
        [87, 54],
        [82, 64],
        [75, 73],
        [67, 81]
      ].map(([x, y]) => aoeCircle(x, y, 7.5, { color: DANGER })),
      player('RANGED', 50, 54),
      player('RANGED', 53, 87)
    ]),
    image: image('adds-4'),
    notes: ['**New North** is between 1 and 3', 'Phys ranged baits, ending near 2'],
    roles: {
      TANK: 'Tank adds between 1 and 3',
      HEALER: "Don't go too far from bosses",
      MELEE: "Don't go too far from bosses",
      RANGED: 'Phys ranged baits, ending near 2'
    }
  },
  {
    id: 32,
    title: 'Adds: Hatch + Twister',
    phase: 'p4',
    diagram: arena([
      aoeCircle(29, 38, 9, { color: NEUROLINK }),
      aoeCircle(71, 38, 9, { color: NEUROLINK }),
      neurolink(50, 72),
      waymark('2', 50, 72),
      boss(50, 24, { rotation: 0, size: 9 }),
      label('Adds', 50, 24, 4.5),
      player('MT', 40, 10),
      player('OT', 60, 10),
      player('M1', 29, 38),
      label('at 1', 29, 51),
      player('M2', 71, 38),
      label('at 3', 71, 51),
      player('RANGED', 27, 72),
      arrow(35, 72, 43, 72, { width: 1.2 }),
      label('Phys', 27, 82),
      player('H1', 11, 47),
      player('H2', 89, 47),
      aoeCircle(50, 50, 3.5, { color: HATCH, opacity: 0.8 }),
      label('Hatch', 50, 58)
    ]),
    image: image('adds-6'),
    notes: [
      { row: ['1 + 3', 'Hatch, **then** Twister'] },
      { row: ['2', 'Twister, **then** Hatch'] },
      'Caster flexes for whoever is missing'
    ],
    roles: {
      M1: 'Always 1 if Hatch',
      M2: 'Always 3 if Hatch',
      RANGED: 'Phys always 2, caster flexes'
    }
  },
  {
    id: 33,
    title: 'Adds: Quote + Twister',
    phase: 'p4',
    diagram: arena([
      ...ADDS_MARKERS,
      boss(50, 35, { rotation: 0, size: 6 }),
      label('Adds', 50, 35, 4),
      player('MT', 42, 16),
      player('OT', 58, 16),
      player('M1', 38.5, 35, { size: 5 }),
      player('M2', 61.5, 35, { size: 5 }),
      player('H1', 19, 50),
      player('H2', 81, 50),
      player('R1', 36, 67),
      player('R2', 64, 67)
    ]),
    image: image('adds-11'),
    notes: [{ warn: 'Stack is always mid' }, 'Try to use these spots for every spread'],
    roles: {
      MT: 'Spread far north, left side',
      OT: 'Spread far north, right side',
      H1: 'Spread West',
      H2: 'Spread East',
      M1: 'Spread by the 1 marker Neurolink',
      M2: 'Spread by the 3 marker Neurolink',
      R1: 'Spread far, left side',
      R2: 'Spread far, right side'
    }
  },
  {
    id: 34,
    title: 'Adds: Swap',
    phase: 'p4',
    diagram: arena([
      ...ADDS_MARKERS,
      boss(50, 28, { rotation: 0, size: 9 }),
      label('Adds', 50, 28, 4.5),
      player('MT', 38, 15),
      player('OT', 62, 15),
      arrow(38, 6, 62, 6, { width: 1, heads: 'both' }),
      player('M1', 40, 43),
      player('M2', 60, 43),
      player('H1', 24, 51),
      player('H2', 75, 51),
      player('RANGED', 36, 65),
      player('RANGED', 89, 51)
    ]),
    image: image('adds-15'),
    notes: ['Everyone resets positions', 'Then loop again from the busters'],
    roles: { TANK: 'Provoke only, normally no Shirk' }
  },
  {
    id: 35,
    title: 'Golden Order',
    phase: 'p5',
    notes: [
      { row: ['1', 'Morn Afah > Akh Morn > Exaflares'] },
      { row: ['2', '**Akh Morn** > Morn Afah > Exaflares'] },
      { row: ['3', 'Morn Afah > Akh Morn > Exaflares'] },
      { row: ['4', 'Morn Afah > Akh Morn > Exaflares'] },
      { row: ['5', 'Morn Afah > Enrage'] },
      { warn: 'Set 2 starts with Akh Morn' }
    ]
  },
  {
    id: 36,
    title: 'Golden Cooldowns',
    phase: 'p5',
    notes: [
      { head: 'Akh Morn' },
      { row: ['Tanks', 'Share > MT invuln > OT invuln > Share'] },
      { head: 'Morn Afah' },
      { row: ['Regen', 'Mit on 1/3/5'] },
      { row: ['Shield', '1/4, late Soil/Kera to catch Akh Morns'] },
      { row: ['60s/90s', '1/3/5 or 2/4'] },
      { row: ['2m', '1/4 or 2/5'] }
    ],
    roles: {
      TANK: 'Share > MT invuln > OT invuln > Share',
      HEALER: 'Regen 1/3/5. Shield 1/4, late to catch Akh Morns',
      DPS: '60s/90s on 1/3/5 or 2/4. 2m on 1/4 or 2/5'
    }
  },
  {
    id: 37,
    title: 'Golden Positions',
    phase: 'p5',
    diagram: arena([
      boss(50, 46, { rotation: 180, size: 17 }),
      ...party(50, 46, 8),
      player('MT', 43, 73),
      player('OT', 57, 73),
      label('Akh Morn', 50, 84),
      label('Morn Afah', 50, 22)
    ]),
    image: image('golden-1'),
    notes: [
      { row: ['Morn Afah', 'Stack in the center of the hitbox'] },
      { row: ['Akh Morn', 'Take it where the boss is already facing'] },
      { row: ['Exaflares', 'Can spawn on any card/intercard'] }
    ]
  }
];

/** Lay out rows of `[cardId, width]` top to bottom. */
function rows(spec: { h: number; cards: [id: number, w: number][] }[], extra = {}): SheetCard[] {
  let y = 0;
  return spec.flatMap((row) => {
    let x = 0;
    const placed = row.cards.map(([id, w]) => {
      const card = { id, x, y, w, h: row.h, ...extra };
      x += w;
      return card;
    });
    y += row.h;
    return placed;
  });
}

const even = (w: number, ids: number[]) => ids.map((id): [number, number] => [id, w]);

export const ucobCheatsheet: CheatsheetDef = {
  fightKey: 'ucob',
  title: 'UCOB Cheatsheet',
  subtitle: 'NAUR Strats',
  guideUrl: '/ultimates/ucob',
  phases: {
    all: { label: 'ALL', name: 'Whole fight', color: '#a9b6cc' },
    p1: { label: 'P1', name: 'Twintania', color: '#5cc4b8' },
    p2: { label: 'P2', name: 'Nael', color: '#f2777a' },
    p3: { label: 'P3', name: 'Bahamut Prime', color: '#8fa5ff' },
    p4: { label: 'P4', name: 'Adds', color: '#eb9d5c' },
    p5: { label: 'P5', name: 'Golden Bahamut', color: '#f3d35e' }
  },
  cards,
  presets: [
    {
      key: 'full',
      name: 'Full fight',
      description: 'Every phase on one screen',
      cards: rows([
        {
          h: 4,
          cards: [
            [1, 3],
            [6, 3],
            [16, 6],
            [17, 6],
            [20, 6]
          ]
        },
        { h: 4, cards: even(6, [21, 22, 24, 26]) },
        {
          h: 4,
          cards: [
            [27, 6],
            [32, 6],
            [30, 3],
            [35, 4],
            [36, 5]
          ]
        }
      ])
    },
    {
      key: 'twin-nael',
      name: 'Twin + Nael',
      description: 'P1 and P2 in detail',
      cards: rows([
        { h: 4, cards: even(6, [2, 3, 4, 5]) },
        {
          h: 4,
          cards: [
            [7, 7],
            [6, 4],
            [8, 7],
            [9, 6]
          ]
        },
        { h: 4, cards: even(6, [10, 11, 12, 13]) }
      ])
    },
    {
      key: 'trios',
      name: 'Bahamut trios',
      description: 'Every P3 step from Quickmarch to Octet',
      cards: rows([
        {
          h: 4,
          cards: [
            [15, 5],
            [16, 5],
            [17, 5],
            [18, 5],
            [19, 4]
          ]
        },
        {
          h: 4,
          cards: [
            [20, 5],
            [21, 5],
            [22, 5],
            [23, 5],
            [24, 4]
          ]
        },
        { h: 4, cards: even(6, [25, 26, 27, 28]) }
      ])
    },
    {
      key: 'adds-golden',
      name: 'Adds + Golden',
      description: 'P4 and P5 with cooldown plan',
      cards: rows([
        {
          h: 6,
          cards: [
            [30, 4],
            [31, 7],
            [32, 7],
            [33, 6]
          ]
        },
        {
          h: 6,
          cards: [
            [34, 6],
            [37, 7],
            [35, 5],
            [36, 6]
          ]
        }
      ])
    },
    {
      key: 'pictures',
      name: 'Pictures only',
      description: 'Large positions, no text',
      cards: rows(
        [
          { h: 4, cards: even(4, [3, 11, 13, 15, 16, 17]) },
          { h: 4, cards: even(4, [18, 19, 20, 21, 22, 23]) },
          { h: 4, cards: even(4, [24, 25, 26, 27, 28, 32]) }
        ],
        { split: 15 }
      )
    }
  ]
};
