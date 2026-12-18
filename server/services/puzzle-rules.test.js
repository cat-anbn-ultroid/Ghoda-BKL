import test from 'node:test';
import assert from 'node:assert/strict';
import { findLegalMove, isEligibleOwnMistake, principalVariationToSan } from './puzzle-rules.js';

const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test("only the player’s own classified move can become a puzzle", () => {
  const candidate = { classification: 'Blunder', color: 'w', beforeFen: startFen, bestMove: 'e2e4', uci: 'd2d4' };
  assert.equal(isEligibleOwnMistake(candidate, 'white'), true);
  assert.equal(isEligibleOwnMistake(candidate, 'black'), false);
  assert.equal(isEligibleOwnMistake({ ...candidate, classification: 'Good' }, 'white'), false);
  assert.equal(isEligibleOwnMistake({ ...candidate, color: 'b' }, 'white'), false);
});

test('best move must be legal in the exact saved FEN', () => {
  assert.equal(findLegalMove(startFen, 'e2e4')?.san, 'e4');
  assert.equal(findLegalMove(startFen, 'e2e5'), null);
  assert.equal(isEligibleOwnMistake({ classification:'Mistake', color:'b', beforeFen:startFen, bestMove:'e7e5', uci:'e7e6' }, 'black'), false);
});

test('principal variation is converted to SAN from the exact starting position', () => {
  assert.deepEqual(principalVariationToSan(startFen, ['e2e4','e7e5','g1f3']), ['e4','e5','Nf3']);
});
