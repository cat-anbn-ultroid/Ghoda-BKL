import { Analysis, Game, Puzzle } from '../models/index.js';
import { findLegalMove, isEligibleOwnMistake, principalVariationToSan } from './puzzle-rules.js';

export async function generateMistakePuzzles(userId) {
  const [analyses, games] = await Promise.all([
    Analysis.find({ userId, complete: true }).lean(),
    Game.find({ userId }).select('_id externalId playerColor opponent date').lean()
  ]);
  const gameById = new Map(games.map(g => [Number(g.externalId), g]));
  const operations = [];
  const diagnostics = {
    analysesFound: analyses.length,
    completeAnalyses: analyses.filter(a => a.complete).length,
    gamesFound: games.length,
    ownClassifiedMistakes: 0,
    skippedSameAsBestMove: 0,
    missingFen: 0,
    missingBestMove: 0,
    invalidOrIllegalBestMove: 0,
    candidates: 0
  };
  for (const analysis of analyses) {
    const game = gameById.get(Number(analysis.externalGameId));
    if (!game) continue;
    for (const move of analysis.moves || []) {
      if (!['Blunder', 'Mistake', 'Inaccuracy'].includes(move.classification)) continue;
      if (move.color !== (game.playerColor === 'white' ? 'w' : 'b')) continue;
      diagnostics.ownClassifiedMistakes++;
      if (!move.beforeFen) { diagnostics.missingFen++; continue; }
      if (!move.bestMove) { diagnostics.missingBestMove++; continue; }
      if (move.bestMove === move.uci) { diagnostics.skippedSameAsBestMove++; continue; }
      if (!isEligibleOwnMistake(move, game.playerColor)) { diagnostics.invalidOrIllegalBestMove++; continue; }
      const solution = findLegalMove(move.beforeFen, move.bestMove);
      if (!solution) { diagnostics.invalidOrIllegalBestMove++; continue; }
      const pv = principalVariationToSan(move.beforeFen, move.pv);
      const tags = [move.classification, move.phase, move.moveType].filter(Boolean);
      const doc = {
        userId, gameId: game._id, externalGameId: game.externalId, ply: Number(move.ply),
        fen: move.beforeFen, sideToMove: move.color, solutionUci: move.bestMove,
        solutionSan: solution.san, pv, playedUci: move.uci, playedSan: move.san,
        classification: move.classification, cpl: Number(move.cpl || 0),
        phase: move.phase || 'Unknown', moveType: move.moveType || 'Unknown',
        opponent: game.opponent, gameDate: game.date, tags
      };
      operations.push({ updateOne: {
        filter: { userId, externalGameId: game.externalId, ply: Number(move.ply) },
        update: { $setOnInsert: { ...doc, attempts: 0, solved: false } }, upsert: true
      } });
    }
  }
  diagnostics.candidates = operations.length;
  let created = 0;
  for (let i = 0; i < operations.length; i += 250) {
    const r = await Puzzle.bulkWrite(operations.slice(i, i + 250), { ordered: false });
    created += r.upsertedCount || 0;
  }
  return { ...diagnostics, created, existingPreserved: operations.length - created };
}

export async function submitPuzzleMove(puzzle, uci) {
  const move = findLegalMove(puzzle.fen, uci);
  if (!move) return { legal: false, correct: false };
  if (puzzle.solved) return { legal: true, correct: false, alreadySolved: true, attempts: puzzle.attempts, solved: true };
  const correct = uci === puzzle.solutionUci;
  puzzle.attempts += 1;
  puzzle.lastAttemptAt = new Date();
  if (correct) { puzzle.solved = true; puzzle.solvedAt = new Date(); }
  await puzzle.save();
  return { legal: true, correct, playedSan: move.san, attempts: puzzle.attempts, solved: puzzle.solved };
}
