import { GoogleGenAI } from '@google/genai';
import { Game, Analysis, Puzzle } from '../models/index.js';

let client;
function getClient() {
  if (!process.env.GEMINI_API_KEY) throw new Error('Gemini is not configured yet. Add GEMINI_API_KEY to the server environment.');
  client ||= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

export async function coachReply(userId, question, puzzleId) {
  const [games, analyses, puzzlesCount, selectedPuzzle] = await Promise.all([
    Game.find({ userId }).select('externalId playerColor').lean(),
    Analysis.find({ userId, complete: true }).select('externalGameId moves').lean(),
    Puzzle.countDocuments({ userId }),
    puzzleId ? Puzzle.findOne({ _id: puzzleId, userId }).lean() : null
  ]);
  const gameColors = new Map(games.map(g => [Number(g.externalId), g.playerColor === 'white' ? 'w' : 'b']));
  const gamesCount = games.length;
  const byClass = { Blunder: 0, Mistake: 0, Inaccuracy: 0 };
  const byPhase = {};
  const ownErrorExamples = [];
  for (const analysis of analyses) for (const move of analysis.moves || []) {
    if (move.color !== gameColors.get(Number(analysis.externalGameId))) continue;
    if (!Object.hasOwn(byClass, move.classification)) continue;
    byClass[move.classification]++;
    const phase = move.phase || 'Unknown';
    byPhase[phase] = (byPhase[phase] || 0) + 1;
    if (ownErrorExamples.length < 18) ownErrorExamples.push({
      gameId: analysis.externalGameId, ply: move.ply, san: move.san,
      bestSan: move.bestSan, cpl: move.cpl, phase, classification: move.classification,
      fen: move.beforeFen, bestMoveUci: move.bestMove
    });
  }
  const context = {
    player: 'the account holder', targetRating: 1500, currentRapidRating: 600,
    archiveGames: gamesCount, completeEngineScans: analyses.length, generatedMistakePuzzles: puzzlesCount,
    ownMoveErrors: byClass, errorsByPhase: byPhase,
    examples: ownErrorExamples,
    selectedPuzzle: selectedPuzzle ? {
      gameId: selectedPuzzle.externalGameId, ply: selectedPuzzle.ply,
      fen: selectedPuzzle.fen, originalMove: selectedPuzzle.playedSan,
      bestMove: selectedPuzzle.solutionSan, bestMoveUci: selectedPuzzle.solutionUci,
      centipawnLoss: selectedPuzzle.cpl, phase: selectedPuzzle.phase,
      classification: selectedPuzzle.classification, enginePv: selectedPuzzle.pv
    } : null
  };
  const prompt = `You are Chess 360°, a rigorous but encouraging chess improvement coach for a 600 rapid player aiming for 1500. The user's evidence comes from their own Chess.com games. Never invent moves, positions, statistics, or causes not supported by the context. Stockfish fields are authoritative for engine choices; you explain them rather than replacing analysis. If a provided position has no evaluation or continuation, say so. Be concrete, explain threats and candidate moves in accessible language, and avoid generic motivational filler. When asked about a puzzle, use the supplied FEN, played move, best move and PV. Do not claim the application has engine-evaluated anything beyond the supplied evidence.

PLAYER EVIDENCE (JSON):
${JSON.stringify(context)}

USER QUESTION:
${question}`;
  const response = await getClient().models.generateContent({
    model: process.env.GEMINI_MODEL || 'gemini-4-hydrogen',
    contents: prompt,
    config: { temperature: 0.35, maxOutputTokens: 900 }
  });
  return response.text || 'I could not generate a coaching response. Please try again.';
}

export async function explainPuzzle(userId, puzzleId) {
  const puzzle = await Puzzle.findOne({ _id: puzzleId, userId });
  if (!puzzle) throw new Error('Puzzle not found.');
  if (!puzzle.solved) throw new Error('Solve this position first, then ask Gemini to explain the engine move.');
  if (puzzle.geminiExplanation) return puzzle.geminiExplanation;
  const answer = await coachReply(userId,
    `Explain this exact puzzle position. The player's original move was ${puzzle.playedSan} (${puzzle.classification}, ${puzzle.cpl} cp loss). The engine-preferred move is ${puzzle.solutionSan} (${puzzle.solutionUci}). Engine principal variation: ${(puzzle.pv || []).join(' ')}. FEN: ${puzzle.fen}. Explain why the engine move is stronger and what practical pattern to notice. Do not invent a continuation beyond the supplied PV.`,
    String(puzzle._id));
  puzzle.geminiExplanation = answer;
  await puzzle.save();
  return answer;
}
