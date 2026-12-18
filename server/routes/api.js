import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { User, Game, Analysis, Puzzle } from '../models/index.js';
import { importLegacyArchive, importAnalysisBackup, importLegacyArchive as importArchive } from '../services/archive.js';
import { generateMistakePuzzles, submitPuzzleMove } from '../services/puzzles.js';
import { coachReply, explainPuzzle } from '../services/gemini.js';

const router = Router();
const cookieName = process.env.COOKIE_NAME || 'chess360_session';
const SESSION_DAYS = 7;
const LEGACY_URL = 'https://raw.githubusercontent.com/cat-anbn-ultroid/GhodaBkl/main/public/data/games.json';
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false });
const aiLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 25, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'AI hourly limit reached. Try again later.' } });

function createSession(res, user) {
  const token = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: `${SESSION_DAYS}d` });
  res.cookie(cookieName, token, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000, path: '/'
  });
}

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[cookieName];
    if (!token) return res.status(401).json({ error: 'Please sign in.' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub).select('_id username email chessComUsername');
    if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    req.user = user;
    next();
  } catch { res.status(401).json({ error: 'Session expired. Please sign in again.' }); }
}

router.get('/health', (req, res) => res.json({ ok: true, database: 'connected', geminiConfigured: Boolean(process.env.GEMINI_API_KEY) }));

router.post('/auth/register', authLimiter, async (req, res, next) => {
  try {
    if (process.env.ALLOW_SIGNUP === 'false') return res.status(403).json({ error: 'Registration is disabled.' });
    const schema = z.object({ username: z.string().trim().min(2).max(40), email: z.string().email().max(160), password: z.string().min(10).max(128) });
    const data = schema.parse(req.body);
    const email = data.email.toLowerCase();
    if (await User.exists({ email })) return res.status(409).json({ error: 'An account with this email already exists.' });
    const user = await User.create({ username: data.username, email, passwordHash: await bcrypt.hash(data.password, 12), chessComUsername: 'v_weasleyy' });
    createSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  } catch (err) { next(err); }
});

router.post('/auth/login', authLimiter, async (req, res, next) => {
  try {
    const data = z.object({ email: z.string().email(), password: z.string().min(1).max(128) }).parse(req.body);
    const user = await User.findOne({ email: data.email.toLowerCase() });
    if (!user || !(await bcrypt.compare(data.password, user.passwordHash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
    createSession(res, user);
    res.json({ user: publicUser(user) });
  } catch (err) { next(err); }
});

router.post('/auth/logout', (req, res) => {
  res.clearCookie(cookieName, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
  res.json({ ok: true });
});
router.get('/auth/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.get('/archive/summary', requireAuth, async (req, res, next) => {
  try {
    const [games, analyses, puzzleCount, solvedCount, analysisRows] = await Promise.all([
      Game.find({ userId: req.user._id }).select('externalId outcome playerColor playerRating date').lean(),
      Analysis.countDocuments({ userId: req.user._id, complete: true }),
      Puzzle.countDocuments({ userId: req.user._id }),
      Puzzle.countDocuments({ userId: req.user._id, solved: true }),
      Analysis.find({ userId: req.user._id, complete: true }).select('externalGameId moves').lean()
    ]);
    const results = { win: 0, loss: 0, draw: 0, unknown: 0 };
    const colors = { white: 0, black: 0 };
    for (const g of games) { results[g.outcome] = (results[g.outcome] || 0) + 1; colors[g.playerColor]++; }
    const gameColor = new Map(games.map(g => [Number(g.externalId), g.playerColor === 'white' ? 'w' : 'b']));
    let scoredMoves = 0, userErrors = 0;
    const errorCounts = { Blunder: 0, Mistake: 0, Inaccuracy: 0 };
    for (const a of analysisRows) for (const m of a.moves || []) {
      if (m.color !== gameColor.get(Number(a.externalGameId))) continue;
      scoredMoves++;
      if (Object.hasOwn(errorCounts, m.classification)) { errorCounts[m.classification]++; userErrors++; }
    }
    res.json({ games: games.length, analyses, puzzles: puzzleCount, solved: solvedCount, results, colors, scoredMoves, userErrors, errorCounts,
      ratingAverage: games.filter(g => Number.isFinite(g.playerRating)).length ? Math.round(games.reduce((n,g)=>n+(Number(g.playerRating)||0),0)/games.filter(g=>Number.isFinite(g.playerRating)).length) : null });
  } catch (err) { next(err); }
});

router.get('/archive/games', requireAuth, async (req, res, next) => {
  try {
    const page = Math.max(1, Math.min(10000, Number(req.query.page || 1)));
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 30)));
    const [items, total] = await Promise.all([
      Game.find({ userId: req.user._id }).sort({ date: -1, externalId: -1 }).skip((page - 1) * limit).limit(limit)
        .select('externalId opponent outcome playerColor playerRating opponentRating date plies').lean(),
      Game.countDocuments({ userId: req.user._id })
    ]);
    res.json({ items, total, page, pages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
});

router.post('/archive/import-legacy', requireAuth, async (req, res, next) => {
  try {
    const response = await fetch(LEGACY_URL, { headers: { 'user-agent': 'Chess360-AI-Archive-Importer' }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Could not fetch the original game archive (${response.status}).`);
    const archive = await response.json();
    const result = await importLegacyArchive(req.user._id, archive);
    res.json({ ...result, message: 'Legacy game archive imported into your cloud account.' });
  } catch (err) { next(err); }
});

router.post('/archive/import-backup', requireAuth, async (req, res, next) => {
  try {
    const backup = req.body;
    if (Array.isArray(backup?.games) && backup.games.length) {
      const gamesResult = await importArchive(req.user._id, backup);
      let analysisResult = null;
      if (Array.isArray(backup.analyses) && backup.analyses.length) analysisResult = await importAnalysisBackup(req.user._id, backup);
      return res.json({ games: gamesResult, analyses: analysisResult });
    }
    const analysisResult = await importAnalysisBackup(req.user._id, backup);
    res.json({ analyses: analysisResult });
  } catch (err) { next(err); }
});

router.post('/archive/import-analyses', requireAuth, async (req, res, next) => {
  try { res.json(await importAnalysisBackup(req.user._id, req.body)); }
  catch (err) { next(err); }
});

router.post('/puzzles/generate', requireAuth, async (req, res, next) => {
  try {
    const result = await generateMistakePuzzles(req.user._id);
    res.json({ ...result, message: 'Puzzle bank rebuilt from your own completed Stockfish mistakes.' });
  } catch (err) { next(err); }
});

router.get('/puzzles', requireAuth, async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.classification && ['Blunder','Mistake','Inaccuracy'].includes(req.query.classification)) filter.classification = req.query.classification;
    if (req.query.solved === 'true') filter.solved = true;
    if (req.query.solved === 'false') filter.solved = false;
    const items = await Puzzle.find({ userId: req.user._id, ...filter })
      .sort({ solved: 1, cpl: -1 }).limit(100)
      .select('externalGameId ply classification cpl phase moveType opponent gameDate attempts solved tags createdAt').lean();
    res.json({ items, total: await Puzzle.countDocuments({ userId: req.user._id, ...filter }) });
  } catch (err) { next(err); }
});

router.get('/puzzles/:id', requireAuth, async (req, res, next) => {
  try {
    const puzzle = await Puzzle.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!puzzle) return res.status(404).json({ error: 'Puzzle not found.' });
    if (!puzzle.solved) {
      delete puzzle.solutionUci; delete puzzle.solutionSan; delete puzzle.pv; delete puzzle.geminiExplanation;
    }
    res.json({ puzzle });
  } catch (err) { next(err); }
});

router.post('/puzzles/:id/attempt', requireAuth, async (req, res, next) => {
  try {
    const data = z.object({ uci: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/) }).parse(req.body);
    const puzzle = await Puzzle.findOne({ _id: req.params.id, userId: req.user._id });
    if (!puzzle) return res.status(404).json({ error: 'Puzzle not found.' });
    const result = await submitPuzzleMove(puzzle, data.uci);
    res.json({ ...result, ...(result.correct ? { solutionSan: puzzle.solutionSan, pv: puzzle.pv } : {}) });
  } catch (err) { next(err); }
});

router.post('/puzzles/:id/explain', requireAuth, aiLimiter, async (req, res, next) => {
  try { res.json({ explanation: await explainPuzzle(req.user._id, req.params.id) }); }
  catch (err) { next(err); }
});

router.post('/ai/coach', requireAuth, aiLimiter, async (req, res, next) => {
  try {
    const data = z.object({ question: z.string().trim().min(3).max(1200), puzzleId: z.string().optional() }).parse(req.body);
    res.json({ answer: await coachReply(req.user._id, data.question, data.puzzleId) });
  } catch (err) { next(err); }
});

router.get('/export', requireAuth, async (req, res, next) => {
  try {
    const [games, analyses] = await Promise.all([
      Game.find({ userId: req.user._id }).lean(),
      Analysis.find({ userId: req.user._id }).lean()
    ]);
    const gamePayload = games.map(g => ({ id: g.externalId, headers: g.headers, pgn: g.pgn, moves: g.moves, playerColor: g.playerColor, outcome: g.outcome,
      playerRating: g.playerRating, opponentRating: g.opponentRating, opponent: g.opponent, date: g.date, timeControl: g.timeControl, plies: g.plies }));
    const analysisPayload = analyses.map(a => ({ gameId: a.externalGameId, depth: a.depth, complete: a.complete, averageCpl: a.averageCpl, moves: a.moves, analysedAt: a.analysedAt }));
    res.json({ games: gamePayload, analyses: analysisPayload, exportedAt: new Date().toISOString() });
  } catch (err) { next(err); }
});

function publicUser(user) { return { id: String(user._id), username: user.username, email: user.email, chessComUsername: user.chessComUsername }; }
export default router;
