import type { Arrow, Opening, Ply } from '../types';

const m = (san: string, idea: string, arrows?: Arrow[]): Ply =>
  arrows ? { san, idea, arrows } : { san, idea };

export const albin: Opening = {
  id: 'albin',
  name: 'Albin Countergambit',
  eco: 'D09',
  lichessName: "Queen's Gambit Declined: Albin Countergambit, Fianchetto Variation, Be6 Line",
  side: 'black',
  summary:
    "A punchy answer to the Queen's Gambit: give a pawn, plant a pawn on d4 that cramps White, castle queenside and attack the White king.",
  main: {
    id: 'main',
    name: 'Main line',
    branchPly: 0,
    moves: [
      m('d4', 'White takes the center with the queen pawn.'),
      m('d5', 'Take your share of the center.'),
      m('c4', "White offers a pawn to pull your d-pawn away: this is the Queen's Gambit."),
      { ...m('e5', 'Hit back with a pawn offer of your own: this is the Albin Countergambit.'), glyph: '!?' },
      m('dxe5', 'White takes the pawn, which is the most common reply.'),
      m('d4', 'Push past to grab space, and your pawn on d4 makes it hard for White to develop.'),
      m('Nf3', 'White develops and attacks your d4 pawn.'),
      m('Nc6', 'Defend d4 and attack the e5 pawn.'),
      m('g3', 'White prepares to put the bishop on g2.'),
      m('Be6', 'Develop the bishop and attack the c4 pawn.', [{ from: 'e6', to: 'c4', tone: 'threat' }]),
      m('Nbd2', 'White defends c4 with the knight.'),
      m('Qd7', 'Clear the way to castle queenside and get ready to trade bishops on h3.'),
      m('Bg2', 'White puts the bishop on g2, where it guards the king.'),
      m('O-O-O', 'Castle queenside: your king is safe and your rook joins the center.'),
      m('O-O', 'White castles kingside, so the kings are on opposite sides.'),
      m('Bh3', 'Offer to trade off the bishop that guards the White king.', [
        { from: 'h3', to: 'g2', tone: 'threat' },
      ]),
      m('Bxh3', 'White trades bishops.'),
      m('Qxh3', 'Take back with the queen, which now sits close to the White king.'),
      m('b4', 'White gives up a pawn to open lines toward your king.'),
      m('Bxb4', 'Take the pawn and develop your bishop at the same time.'),
      m('Rb1', 'White brings a rook to b1 and attacks your bishop.', [
        { from: 'b1', to: 'b4', tone: 'threat' },
      ]),
      m('Nge7', 'Develop your last piece and get ready to push your h-pawn at the White king.', [
        { from: 'h7', to: 'h4', tone: 'plan' },
      ]),
    ],
  },
  sidelines: [
    {
      id: 'no-c4',
      name: 'White avoids c4: 2.Nf3',
      branchPly: 2,
      deviation: true,
      moves: [
        m('Nf3', 'White develops the knight instead of playing c4, and the knight guards e5, so your pawn offer is off.'),
        m('Nf6', 'Develop your knight and keep a firm hold on the center.'),
        m('Bf4', 'White brings the bishop out: this is the London setup, very common at club level.'),
        m('c5', 'Hit the d4 pawn from the side, the most active answer to this setup.', [
          { from: 'c5', to: 'd4', tone: 'threat' },
        ]),
        m('e3', 'White supports d4 with another pawn.'),
        m('Nc6', 'Develop the knight and add a second attacker on d4.'),
        m('c3', 'White props up d4 again to keep the center solid.'),
        m('Qb6', 'Bring the queen to b6, where it hits the b2 pawn that the White bishop no longer guards.', [
          { from: 'b6', to: 'b2', tone: 'threat' },
        ]),
        m('Qb3', 'White offers a queen trade to protect b2.'),
        m('c4', 'Push your pawn to c4 to kick the queen and grab space on the queenside.', [
          { from: 'c4', to: 'b3', tone: 'threat' },
        ]),
        m('Qc2', 'The White queen steps back to c2.'),
        m('Bf5', 'Develop the bishop with a hit on the queen; if Qxf5, then Qxb2 hits the rook in the corner and wins it back with interest.', [
          { from: 'f5', to: 'c2', tone: 'threat' },
          { from: 'b6', to: 'b2', tone: 'threat' },
        ]),
      ],
    },
    {
      id: 'takes-d5',
      name: 'White takes on d5: 3.cxd5',
      branchPly: 4,
      moves: [
        m('cxd5', 'White takes your d-pawn instead of the e-pawn.'),
        m('Qxd5', 'Take back with the queen, which is safe in the center for now.'),
        m('Nf3', 'White develops and attacks your e5 pawn.'),
        m('e4', 'Push the pawn forward and kick the knight.', [{ from: 'e4', to: 'f3', tone: 'threat' }]),
        m('Nc3', 'White develops with an attack on your queen.'),
        m('Bb4', 'Put your bishop on b4, so the knight on c3 cannot move because it shields its king.', [
          { from: 'b4', to: 'c3', tone: 'threat' },
        ]),
        m('Qa4+', 'White checks your king with the queen.'),
        m('Nc6', 'Block the check with your knight.'),
        m('Nd2', 'White moves the knight to attack your e4 pawn.'),
        m('Qxd4', 'Grab the d4 pawn, which nothing guards any more.'),
        m('e3', 'White kicks your queen and opens a path for the bishop.'),
        m('Qd6', 'Step back to d6, where the queen is safe and guards your bishop on b4.'),
      ],
    },
    {
      id: 'knight-d2',
      name: 'Knight to d2: 5.Nbd2',
      branchPly: 8,
      moves: [
        m('Nbd2', 'White develops the knight, which can go to b3 to attack your d4 pawn.'),
        m('Bg4', 'Attack the knight that guards e5.', [{ from: 'g4', to: 'f3', tone: 'threat' }]),
        m('h3', 'White asks your bishop to decide.'),
        m('Bxf3', 'Trade your bishop for the knight, the usual plan in this line.'),
        m('Nxf3', 'White takes back with the other knight.'),
        m('Bb4+', 'Develop the bishop with check.'),
        m('Bd2', 'White blocks the check with the bishop.'),
        m('Qe7', 'Attack the e5 pawn again and get ready to castle queenside.'),
      ],
    },
  ],
  traps: [
    {
      id: 'lasker',
      name: 'Lasker Trap',
      side: 'for',
      punchlinePly: 13,
      caption:
        'If White attacks your d4 pawn with e3, check on b4, take on e3 and f2, and promote to a knight with check to win.',
      moves: [
        m('d4', 'White takes the center.'),
        m('d5', 'Take your share of the center.'),
        m('c4', "White plays the Queen's Gambit."),
        m('e5', 'Hit back with the Albin.'),
        m('dxe5', 'White takes the pawn.'),
        m('d4', 'Push past and cramp White.'),
        m('e3', 'White attacks your d4 pawn with a pawn, a natural but bad idea.'),
        m('Bb4+', 'Give a check with the bishop first.'),
        m('Bd2', 'White blocks the check with the bishop.'),
        m('dxe3', 'Take on e3, and your pawn now attacks both d2 and f2.', [
          { from: 'e3', to: 'd2', tone: 'threat' },
          { from: 'e3', to: 'f2', tone: 'threat' },
        ]),
        { ...m('Bxb4', 'White grabs your bishop and walks into the trap.'), glyph: '??' },
        m('exf2+', 'Take on f2 with check, one step away from a new piece.'),
        m('Ke2', 'The king steps forward, because taking on f2 would let your queen capture the White queen.'),
        m('fxg1=N+', 'Promote to a knight with check: a new queen gives no check, so White would trade queens and take it.', [
          { from: 'f2', to: 'g1', tone: 'move' },
        ]),
        m('Ke1', 'The best try, since taking the knight with the rook lets your bishop check and win the queen.'),
        m('Qh4+', 'Bring your queen out of danger with check and keep hunting the king.'),
        m('Kd2', 'The king runs toward the queenside.'),
        m('Nc6', 'Bring another piece into the attack: White is lost.'),
      ],
    },
  ],
  plans: [
    'Keep your pawn on d4: it controls c3 and e3 and cramps the White position.',
    'Win back the e5 pawn later with your knights and queen.',
    'Castle queenside and trade off the White bishop on g2 with your bishop on h3.',
    'Push your h-pawn toward the White king once your pieces are developed.',
  ],
};
