import { Chess } from 'chess.js';

export const ERROR_CLASSES = new Set(['Blunder', 'Mistake', 'Inaccuracy']);

export function findLegalMove(fen, uci) {
  if (!fen || !uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    return chess.moves({ verbose: true }).find(m =>
      m.from === uci.slice(0, 2) && m.to === uci.slice(2, 4) &&
      (m.promotion || '') === (uci[4] || '')
    ) || null;
  } catch { return null; }
}

export function isEligibleOwnMistake(move, playerColor) {
  const ownColor = playerColor === 'white' ? 'w' : 'b';
  if (!move || !ERROR_CLASSES.has(move.classification)) return false;
  if (move.color !== ownColor || !move.beforeFen || !move.bestMove || move.bestMove === move.uci) return false;
  try { return new Chess(move.beforeFen).turn() === ownColor && Boolean(findLegalMove(move.beforeFen, move.bestMove)); }
  catch { return false; }
}

export function principalVariationToSan(fen, pv) {
  if (!Array.isArray(pv) || !fen) return [];
  try {
    const chess = new Chess(fen), san = [];
    for (const uci of pv.slice(0, 8)) {
      const move = findLegalMove(chess.fen(), uci);
      if (!move) break;
      const applied = chess.move({ from: move.from, to: move.to, promotion: move.promotion || 'q' });
      san.push(applied.san);
    }
    return san;
  } catch { return []; }
}
