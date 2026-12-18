import { Chess } from 'chess.js';
import { Game, Analysis } from '../models/index.js';

export async function importLegacyArchive(userId, archive) {
  const games = Array.isArray(archive?.games) ? archive.games : [];
  if (!games.length) throw new Error('The archive contains no games.');
  if (games.length > 5000) throw new Error('Import limit is 5,000 games per request.');
  const ops = games.map((g, i) => ({
    updateOne: {
      filter: { userId, externalId: Number(g.id ?? i + 1) },
      update: { $set: {
        userId, externalId: Number(g.id ?? i + 1), headers: g.headers || {},
        pgn: g.pgn || '', moves: Array.isArray(g.moves) ? g.moves : [],
        playerColor: g.playerColor === 'black' ? 'black' : 'white',
        outcome: g.outcome || 'unknown', playerRating: numberOrUndefined(g.playerRating),
        opponentRating: numberOrUndefined(g.opponentRating), opponent: g.opponent || 'Unknown opponent',
        date: g.date || '', timeControl: g.timeControl || '', plies: Number(g.plies || g.moves?.length || 0)
      } }, upsert: true
    }
  }));
  let imported = 0;
  for (let i = 0; i < ops.length; i += 400) {
    const result = await Game.bulkWrite(ops.slice(i, i + 400), { ordered: false });
    imported += (result.upsertedCount || 0) + (result.modifiedCount || 0);
  }
  return { received: games.length, imported, summary: archive.summary || null };
}

export async function importAnalysisBackup(userId, backup) {
  const rows = Array.isArray(backup) ? backup : Array.isArray(backup?.analyses) ? backup.analyses : [];
  if (!rows.length) throw new Error('No Stockfish analyses found in this backup.');
  if (rows.length > 5000) throw new Error('Import limit is 5,000 analyses per request.');
  const gameRows = await Game.find({ userId }).select('_id externalId').lean();
  const gameByExternalId = new Map(gameRows.map(g => [Number(g.externalId), g._id]));
  const ops = [];
  let skipped = 0;
  for (const a of rows) {
    const externalGameId = Number(a.gameId ?? a.externalGameId);
    const gameId = gameByExternalId.get(externalGameId);
    if (!gameId || !Array.isArray(a.moves)) { skipped++; continue; }
    ops.push({ updateOne: {
      filter: { userId, externalGameId },
      update: { $set: {
        userId, gameId, externalGameId, depth: Number(a.depth || 0),
        complete: Boolean(a.complete), averageCpl: Number(a.averageCpl || 0),
        moves: a.moves, analysedAt: a.analysedAt ? new Date(a.analysedAt) : new Date()
      } }, upsert: true
    } });
  }
  let imported = 0;
  for (let i = 0; i < ops.length; i += 100) {
    const result = await Analysis.bulkWrite(ops.slice(i, i + 100), { ordered: false });
    imported += (result.upsertedCount || 0) + (result.modifiedCount || 0);
  }
  return { received: rows.length, imported, skipped };
}

export function pgnToGame(pgn, id, username) {
  const chess = new Chess();
  chess.loadPgn(pgn, { strict: false });
  const headers = chess.getHeaders();
  const moves = chess.history();
  if (!moves.length) throw new Error('PGN has no moves.');
  const white = headers.White || 'White';
  const black = headers.Black || 'Black';
  const needle = String(username || '').toLowerCase();
  let playerColor = String(white).toLowerCase() === needle ? 'white'
    : String(black).toLowerCase() === needle ? 'black' : null;
  if (!playerColor) throw new Error(`Could not find ${username} in the PGN player headers.`);
  const result = headers.Result || '*';
  const outcome = result === '1/2-1/2' ? 'draw' : result === '*' ? 'unknown'
    : ((result === '1-0' && playerColor === 'white') || (result === '0-1' && playerColor === 'black')) ? 'win' : 'loss';
  const ownElo = headers[playerColor === 'white' ? 'WhiteElo' : 'BlackElo'];
  const oppElo = headers[playerColor === 'white' ? 'BlackElo' : 'WhiteElo'];
  return {
    id, headers, pgn, moves, playerColor, outcome,
    playerRating: numericHeader(ownElo), opponentRating: numericHeader(oppElo),
    opponent: playerColor === 'white' ? black : white,
    date: (headers.Date || '').replaceAll('.', '-'),
    timeControl: headers.TimeControl || '', plies: moves.length
  };
}

function numericHeader(value) { return value && /^\d+$/.test(value) ? Number(value) : undefined; }
function numberOrUndefined(value) { return Number.isFinite(Number(value)) ? Number(value) : undefined; }
