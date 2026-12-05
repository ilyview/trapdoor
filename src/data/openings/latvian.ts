import type { Arrow, Opening, Ply } from '../types';

const m = (san: string, idea: string, arrows?: Arrow[]): Ply =>
  arrows ? { san, idea, arrows } : { san, idea };

export const latvian: Opening = {
  id: 'latvian',
  name: 'Latvian Gambit',
  eco: 'C40',
  lichessName: 'Latvian Gambit Accepted: Bilguer Variation',
  side: 'black',
  summary:
    'A reckless counterattack against 2.Nf3: push your f-pawn at once, open lines toward the White king and hope your opponent grabs the wrong pawn.',
  honesty:
    'This gambit is objectively unsound: a careful White who knows the right replies keeps a clear advantage. Play it for surprise and quick traps against opponents who do not know it, not because it is correct.',
  main: {
    id: 'main',
    name: 'Main line',
    branchPly: 0,
    moves: [
      m('e4', 'White takes the center and opens lines for the bishop and queen.'),
      m('e5', 'Take your share of the center and free your bishop.'),
      m('Nf3', 'White develops a knight and attacks your e5 pawn.'),
      { ...m('f5', 'Ignore the attack and hit the e4 pawn at once: this is the Latvian Gambit.', [
        { from: 'f5', to: 'e4', tone: 'threat' },
      ]), glyph: '!?' },
      m('Nxe5', 'White grabs your e5 pawn, which is the most common reply.'),
      m('Qf6', 'Bring your queen out to attack the knight and back up your f-pawn.', [
        { from: 'f6', to: 'e5', tone: 'threat' },
      ]),
      m('d4', 'White defends the knight with a pawn and grabs more of the center.'),
      m('d6', 'Kick the knight off its strong central square.', [
        { from: 'd6', to: 'e5', tone: 'threat' },
      ]),
      m('Nc4', 'The knight steps back to c4, a safe square for now.'),
      m('fxe4', 'Take the e4 pawn, so the material is level again.'),
      m('Nc3', 'White develops and attacks your new pawn on e4.'),
      m('Qg6', 'Guard the e4 pawn with your queen and aim it at the White kingside.'),
      m('Ne3', 'White puts the knight on e3, where it controls the d5 and g4 squares.'),
      m('Nf6', 'Develop the knight and guard your e4 pawn a second time.'),
      m('Bc4', 'White aims the bishop at g8, so you cannot castle short while it stays there.', [
        { from: 'c4', to: 'g8', tone: 'threat' },
      ]),
      m('c6', 'Guard the d5 square so White knights cannot settle there.'),
      m('d5', 'White pushes to d5 to grab space and attack your c6 pawn.'),
      m('Nbd7', 'Develop the last knight, heading for the great central square e5.'),
      m('Bd2', 'White develops the last bishop and prepares to castle on the queenside.'),
      m('Be7', 'Develop the bishop, so no piece is left between your king and rook.'),
      m('Qe2', 'White brings out the queen and is now ready to castle queenside.'),
      m('Ne5', 'Jump to e5, where the knight is strong and attacks the bishop on c4.', [
        { from: 'e5', to: 'c4', tone: 'threat' },
      ]),
      m('O-O-O', 'White castles queenside and lets you trade for the bishop.'),
      m('Nxc4', 'Trade your knight for the bishop that kept your king from castling.', [
        { from: 'e5', to: 'c4', tone: 'move' },
      ]),
    ],
  },
  sidelines: [
    {
      id: 'no-nf3',
      name: 'White avoids Nf3: 2.Bc4',
      branchPly: 2,
      deviation: true,
      moves: [
        m('Bc4', 'White brings the bishop out instead of the knight, and now pushing your f-pawn would only open lines to your own king.'),
        m('Nf6', 'Develop the knight and hit the e4 pawn, so White has to spend a move guarding it.', [
          { from: 'f6', to: 'e4', tone: 'threat' },
        ]),
        m('d3', 'White guards e4 with a pawn.'),
        m('c6', 'Get ready to push your d-pawn, so two of your pawns hold the center.'),
        m('Nf3', 'White develops the knight and attacks your e5 pawn.'),
        m('d5', 'Push your pawn to d5, which hits the bishop and grabs the center.', [
          { from: 'd5', to: 'c4', tone: 'threat' },
        ]),
        m('Bb3', 'White pulls the bishop back to safety.'),
        m('Bd6', 'Develop the bishop where it guards your e5 pawn.'),
        m('Nc3', 'White develops and adds pressure on your d5 pawn.'),
        m('O-O', 'Castle your king to safety before the center opens.'),
        m('O-O', 'White castles too.'),
        m('dxe4', 'Trade pawns on e4 to open lines for your pieces, and the game is level.'),
      ],
    },
    {
      id: 'best-defence',
      name: 'Best defence: 4.Nc4 (White is better)',
      branchPly: 6,
      bestDefence: true,
      moves: [
        m('Nc4', 'The line many opening books recommend for White: the knight steps back before you can kick it.'),
        m('fxe4', 'Take the e4 pawn, so the material is level again.'),
        m('Nc3', 'White develops and attacks your e4 pawn.'),
        m('Qf7', 'Attack the knight on c4 with your queen.', [{ from: 'f7', to: 'c4', tone: 'threat' }]),
        m('Ne3', 'The knight moves to e3, where it controls the d5 and g4 squares.'),
        m('c6', 'Guard d5 so you can push your d-pawn there next.'),
        m('d3', 'White attacks your e4 pawn again to open lines while your king is in the middle.'),
        m('exd3', 'Trade the pawn off, because it could not be held for long.'),
        m('Bxd3', 'White develops with a capture and points the bishop at your kingside.'),
        m('d5', 'Grab space in the center and open the way for your light bishop.'),
        m('O-O', 'White castles, and with better development and a safer king White is clearly better.'),
        m('Nf6', 'Develop and try to castle soon, but be honest: this is the line where the Latvian struggles.'),
      ],
    },
    {
      id: 'takes-f5',
      name: 'White takes on f5: 3.exf5',
      branchPly: 4,
      moves: [
        m('exf5', 'White takes your f-pawn instead of the e5 pawn.'),
        m('e4', 'Push past and kick the knight instead of defending e5.', [
          { from: 'e4', to: 'f3', tone: 'threat' },
        ]),
        m('Ne5', 'The knight jumps to e5, a strong central square.'),
        m('Nf6', 'Develop the knight, guard e4 and cover h5 so the White queen cannot check you there.'),
        m('d4', 'White builds a strong pawn center that supports the knight.'),
        m('d6', 'Kick the knight away from its central square.', [{ from: 'd6', to: 'e5', tone: 'threat' }]),
        m('Ng4', 'The knight hops to g4 and attacks your knight on f6.'),
        m('Bxf5', 'Win your pawn back and attack the knight on g4.'),
        m('Nxf6+', 'White trades knights with check.'),
        m('Qxf6', 'Take back with the queen, which now puts pressure on the d4 pawn.'),
        m('Nc3', 'White develops and attacks your e4 pawn.'),
        m('Nc6', 'Develop and add pressure on d4, while your bishop keeps guarding e4.'),
      ],
    },
  ],
  traps: [
    {
      id: 'early-queen-check',
      name: 'Early queen check backfires',
      side: 'for',
      punchlinePly: 11,
      caption:
        'If White gives the early queen check and takes your g-pawn, capture the knight: grabbing your rook then loses the White queen.',
      moves: [
        m('e4', 'White takes the center.'),
        m('e5', 'Take your share of the center.'),
        m('Nf3', 'White attacks your e5 pawn.'),
        m('f5', 'Play the Latvian and hit e4.'),
        m('Nxe5', 'White grabs the e5 pawn.'),
        m('Qf6', 'Attack the knight with your queen.'),
        m('Qh5+', 'White gives a scary-looking check with the queen.'),
        m('g6', 'Block the check with your g-pawn.'),
        m('Nxg6', 'White takes the pawn and hopes to win your rook on h8.'),
        m('hxg6', 'Take the knight, and now your rook on h8 attacks the White queen.', [
          { from: 'h8', to: 'h5', tone: 'threat' },
        ]),
        { ...m('Qxh8', 'White greedily grabs your rook.'), glyph: '??' },
        m('Qxh8', 'Your queen takes back from f6, and you have won the White queen.', [
          { from: 'f6', to: 'h8', tone: 'move' },
        ]),
      ],
    },
  ],
  plans: [
    'Use your f-pawn and queen to open lines quickly while White is busy grabbing pawns.',
    'Put your queen on g6 to guard e4 and eye the White kingside.',
    'Bring your knights to f6 and e5, the best squares for them in this opening.',
    'Watch out for a White bishop on c4: it aims at g8 and stops you from castling short.',
    'Against a careful defender, aim for a playable game rather than a quick knockout.',
  ],
};
