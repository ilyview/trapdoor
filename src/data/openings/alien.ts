import type { Arrow, Opening, Ply } from '../types';

const m = (san: string, idea: string, arrows?: Arrow[]): Ply =>
  arrows ? { san, idea, arrows } : { san, idea };

/** Shared start of the Alien Gambit lines: 1.e4 c6 2.d4 d5 3.Nc3 dxe4 4.Nxe4 Nf6 5.Ng5 h6 6.Nxf7 Kxf7 7.Nf3. */
const start: Ply[] = [
  m('e4', 'Take the center.'),
  m('c6', 'Black plays the Caro-Kann.'),
  m('d4', 'Build a big center.'),
  m('d5', 'Black hits your e4 pawn.'),
  m('Nc3', 'Defend e4 with the knight.'),
  m('dxe4', 'Black takes on e4.'),
  m('Nxe4', 'Take back with the knight.'),
  m('Nf6', 'Black attacks your knight.'),
  m('Ng5', 'Jump to g5 and eye f7.'),
  m('h6', 'Black kicks the knight.'),
  m('Nxf7', 'Sacrifice the knight on f7 to drag the king out.'),
  m('Kxf7', 'Black takes the knight.'),
  m('Nf3', 'Bring the other knight out, ready to jump to e5 with check.'),
];

export const alien: Opening = {
  id: 'alien',
  name: 'Alien Gambit',
  eco: 'B15',
  lichessName: 'Caro-Kann Defense: Alien Gambit',
  side: 'white',
  summary:
    'A cheeky knight sacrifice against the Caro-Kann: give a knight on f7, pull the Black king into the open and hunt it with checks while Black is still undeveloped.',
  honesty:
    'This gambit is objectively unsound: a careful defender keeps the extra knight and is clearly better. Play it in fast games for surprise and quick traps, not because it is correct.',
  main: {
    id: 'main',
    name: 'Main line',
    branchPly: 0,
    moves: [
      m('e4', 'Take the center and open lines for your pieces.'),
      m('c6', 'Black prepares d5: this is the Caro-Kann.'),
      m('d4', 'Grab the whole center with a second pawn.'),
      m('d5', 'Black hits your e4 pawn, backed up by the c6 pawn.'),
      m('Nc3', 'Defend e4 with the knight.'),
      m('dxe4', 'Black trades off the e4 pawn.'),
      m('Nxe4', 'Take back with the knight, which now sits in the center.'),
      m('Nf6', 'Black attacks your knight and offers a trade.'),
      m('Ng5', 'Dodge the trade and jump to g5, where the knight eyes the f7 pawn.', [
        { from: 'g5', to: 'f7', tone: 'threat' },
      ]),
      m('h6', 'Black kicks the knight away with a pawn.'),
      { ...m('Nxf7', 'Instead of retreating, give the knight for the f7 pawn to drag the Black king out.', [
        { from: 'g5', to: 'f7', tone: 'move' },
      ]), glyph: '!?' },
      m('Kxf7', 'Black takes the knight, and the king now stands in the open.'),
      m('Nf3', 'Bring the other knight out, ready to jump to e5 with check.', [
        { from: 'f3', to: 'e5', tone: 'plan' },
      ]),
      m('e6', 'Black opens a path for the dark bishop and covers the d5 and f5 squares.'),
      m('Bd3', 'Aim your bishop at g6 and h7, right next to the Black king.', [
        { from: 'd3', to: 'g6', tone: 'plan' },
      ]),
      m('Bd6', 'Black develops the bishop, which also guards e5 against your knight.'),
      m('Qe2', 'Line up the queen behind the e-file, where it backs up Ne5 and hits the e6 pawn.', [
        { from: 'e2', to: 'e6', tone: 'threat' },
      ]),
      m('Nbd7', 'Black brings out the last knight and guards e5 once more.'),
      m('O-O', 'Castle so your own king is safe and your rook can join the attack.'),
      m('Qc7', 'Black adds the queen as a third guard of e5.'),
      m('Bd2', 'Develop your last minor piece and clear the back rank for the rook.'),
      m('c5', 'Black strikes at your d4 pawn to open lines.', [{ from: 'c5', to: 'd4', tone: 'threat' }]),
      m('Rae1', 'Put the rook behind your queen on the e-file, so every piece points at the Black king.', [
        { from: 'e2', to: 'e6', tone: 'threat' },
      ]),
    ],
  },
  sidelines: [
    {
      id: 'classical',
      name: 'Black skips Nf6: 4...Bf5',
      branchPly: 7,
      deviation: true,
      moves: [
        m('Bf5', 'Black attacks your knight with the bishop instead of the knight, so there is no gambit.'),
        m('Ng3', 'Step back and hit the bishop: this is the Classical Caro-Kann.', [
          { from: 'g3', to: 'f5', tone: 'threat' },
        ]),
        m('Bg6', 'The bishop retreats to g6.'),
        m('h4', 'Push the h-pawn to chase the bishop and grab space on the kingside.', [
          { from: 'h4', to: 'h5', tone: 'plan' },
        ]),
        m('h6', 'Black makes a safe square on h7 for the bishop.'),
        m('Nf3', 'Develop the knight and get ready to push h5.'),
        m('Nd7', 'Black develops the knight to d7, where it guards e5.'),
        m('h5', 'Kick the bishop and fix a pawn on h5 that cramps the Black kingside.', [
          { from: 'h5', to: 'g6', tone: 'threat' },
        ]),
        m('Bh7', 'The bishop steps back to h7.'),
        m('Bd3', 'Offer a trade of bishops to get rid of Black’s best piece.', [{ from: 'd3', to: 'h7', tone: 'threat' }]),
        m('Bxd3', 'Black trades bishops.'),
        m('Qxd3', 'Take back with the queen, then castle queenside and push for space.'),
      ],
    },
    {
      id: 'best-defence',
      name: 'Best defence: 7...c5 (Black is better)',
      branchPly: 13,
      bestDefence: true,
      moves: [
        m('c5', 'The strongest reply: Black hits d4 at once instead of waiting for your attack.', [
          { from: 'c5', to: 'd4', tone: 'threat' },
        ]),
        m('Bc4+', 'Check with the bishop to keep the king busy.'),
        m('e6', 'Black blocks the check with a pawn, which also guards d5 and f5.'),
        m('Qe2', 'Line up the queen on the e-file against the e6 pawn.', [{ from: 'e2', to: 'e6', tone: 'threat' }]),
        m('cxd4', 'Black grabs your d4 pawn.'),
        m('Bd2', 'Develop the bishop and get ready to castle queenside.'),
        m('Nc6', 'Black develops and guards the extra pawn on d4.'),
        m('O-O-O', 'Castle queenside and bring the rook to the d-file.'),
        m('Nd5', 'Black puts a knight on d5, where it blocks your bishop and guards e3.'),
        m('g4', 'Throw your g-pawn forward and be honest: Black is better here with the extra knight.'),
      ],
    },
    {
      id: 'bishop-f5',
      name: 'Bishop out: 7...Bf5',
      branchPly: 13,
      moves: [
        m('Bf5', 'Black develops the bishop to a good square.'),
        m('Ne5+', 'Jump in with check, the knight move this gambit is built around.', [
          { from: 'f3', to: 'e5', tone: 'move' },
        ]),
        m('Kg8', 'The king hides on g8, the best square.'),
        m('Bc4+', 'Check again from c4, along the diagonal toward the Black king.', [
          { from: 'c4', to: 'g8', tone: 'threat' },
        ]),
        m('Nd5', 'Black blocks the check with the knight.'),
        m('Qf3', 'Bring the queen in to hit the bishop on f5 and the knight on d5.', [
          { from: 'f3', to: 'f5', tone: 'threat' },
          { from: 'f3', to: 'd5', tone: 'threat' },
        ]),
        m('Be6', 'Black saves the bishop and guards the knight.'),
        m('Ng6', 'Attack the rook in the corner, which has almost no room to escape.', [
          { from: 'g6', to: 'h8', tone: 'threat' },
        ]),
        m('Qe8', 'Black brings the queen over to take your knight later.'),
        m('Nxh8', 'Take the rook, so you have won back most of the material.'),
        m('Kxh8', 'Black takes the knight.'),
        m('O-O', 'Castle and bring your rooks in: Black is only a little better now.'),
      ],
    },
  ],
  traps: [
    {
      id: 'bg4-mate',
      name: 'Pin gone wrong',
      side: 'for',
      punchlinePly: 24,
      caption: 'The pin Bg4 runs into Ne5+ and a mate on g6.',
      moves: [
        ...start,
        { ...m('Bg4', 'Black pins your knight, the most popular reply but a mistake.'), glyph: '?' },
        m('Ne5+', 'Jump out of the pin with check, and your knight attacks the bishop too.', [
          { from: 'f3', to: 'e5', tone: 'move' },
          { from: 'e5', to: 'g4', tone: 'threat' },
        ]),
        m('Kg8', 'The king runs to g8.'),
        m('Bc4+', 'Check again before taking the bishop.'),
        { ...m('Be6', 'Black blocks the check with the bishop, which looks natural but loses.'), glyph: '??' },
        m('Bxe6+', 'Take the bishop with check.'),
        m('Kh7', 'The king has to walk to h7.'),
        m('Qd3+', 'Bring the queen in with check along the diagonal to h7.', [{ from: 'd3', to: 'h7', tone: 'threat' }]),
        m('Ne4', 'Black blocks with the knight.'),
        m('Qxe4+', 'Take the knight, still with check.'),
        m('g6', 'Black blocks with the g-pawn, the only move.'),
        m('Qxg6#', 'Checkmate, because your knight guards g6 and your bishop covers g8.', [
          { from: 'e5', to: 'g6', tone: 'threat' },
          { from: 'e6', to: 'g8', tone: 'threat' },
        ]),
      ],
    },
    {
      id: 'ke7-fork',
      name: 'Rook fork on g6',
      side: 'for',
      punchlinePly: 16,
      caption: 'After Ne5+, Ke7 walks into Ng6+, a fork that wins the rook in the corner.',
      moves: [
        ...start,
        m('e6', 'Black opens a path for the dark bishop.'),
        m('Ne5+', 'Jump in with check.'),
        { ...m('Ke7', 'The king steps toward the center, a big mistake.'), glyph: '??' },
        m('Ng6+', 'Fork: your knight checks the king and attacks the rook at the same time.', [
          { from: 'g6', to: 'e7', tone: 'threat' },
          { from: 'g6', to: 'h8', tone: 'threat' },
        ]),
        m('Ke8', 'The king has to move.'),
        m('Nxh8', 'Take the rook, and you are ahead in material now.'),
      ],
    },
  ],
  plans: [
    'Give the knight on f7 to pull the Black king into the open.',
    'Jump to e5 with check and look for knight forks on g6 and f7.',
    'Aim your bishops and queen at g6 and h7, right next to the Black king.',
    'Castle quickly and bring your rooks to the e-file behind your queen.',
    'A careful opponent hits back with c5 and gives back nothing, so expect a tough game against them.',
  ],
};
