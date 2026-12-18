import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const jsonPath = resolve('public/data/games.json');
const pgnPath = resolve('public/data/850-games.pgn');

const archive = JSON.parse(await readFile(jsonPath, 'utf8'));
const pgn = await readFile(pgnPath, 'utf8');
const games = archive.games;

if (!Array.isArray(games)) throw new Error('games.json must contain a games array.');
if (games.length !== 850) throw new Error(`Expected 850 games, found ${games.length}.`);

const missing = games.filter((game) => !game.pgn || !Array.isArray(game.moves) || !game.moves.length);
if (missing.length) throw new Error(`${missing.length} games are missing PGN or SAN moves.`);

const pgnCount = (pgn.match(/\[Event "/g) || []).length;
if (pgnCount !== games.length) {
  throw new Error(`PGN count mismatch: JSON has ${games.length}, PGN has ${pgnCount}.`);
}

const ids = new Set(games.map((game) => Number(game.id)));
if (ids.size !== games.length) throw new Error('Duplicate game IDs detected.');

console.log('Chess 360 archive validation passed.');
console.log(JSON.stringify({
  games: games.length,
  plies: archive.summary?.plies ?? games.reduce((sum, game) => sum + game.moves.length, 0),
  pgnGames: pgnCount,
  player: archive.summary?.player ?? 'unknown',
  dateStart: archive.summary?.dateStart ?? null,
  dateEnd: archive.summary?.dateEnd ?? null
}, null, 2));
