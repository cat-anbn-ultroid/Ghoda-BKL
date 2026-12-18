# Import your original Chess 360° data

The cloud archive and the old browser's engine scans are two separate data sources.

## 1. Import the 850 games

1. Deploy/run this app and create your account.
2. Open **Overview → Import my 850 games**.
3. The backend fetches `public/data/games.json` from `cat-anbn-ultroid/GhodaBkl` and copies the 850 game records into your own MongoDB account.
4. The source game records are idempotently keyed by their original game IDs. Re-running the import updates those records instead of creating duplicate IDs.

The game archive contains PGNs and move lists, but does not contain Stockfish evaluations.

## 2. Export your old Stockfish analysis backup

Do this in the **same browser profile and exact origin** where the old Chess 360° app was used and analysed. IndexedDB is isolated by website origin. Open the old Chess 360° site, open Developer Tools → Console, and paste this snippet:

```js
(async () => {
  const archive = await fetch('/data/games.json').then(r => {
    if (!r.ok) throw new Error('Could not load /data/games.json on this origin.');
    return r.json();
  });
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('chess360-local', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (!db.objectStoreNames.contains('analyses')) throw new Error('No chess360-local analysis store exists on this origin.');
  const analyses = await new Promise((resolve, reject) => {
    const request = db.transaction('analyses', 'readonly').objectStore('analyses').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  const payload = { summary: archive.summary, games: archive.games, analyses };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'chess360-legacy-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  console.log(`Exported ${archive.games.length} games and ${analyses.length} saved analysis records.`);
})();
```

If the browser reports that the `analyses` store is missing or exports zero analysis records, there are no saved Stockfish results on that website origin. This app will not fabricate puzzle positions from PGNs alone.

## 3. Upload the backup

In the new Chess 360° AI app, use **Overview → Import Stockfish backup** and select `chess360-legacy-backup.json`. The importer matches the analysis `gameId` to the original archive game IDs. The import is safe to retry.

## 4. Build the mistake puzzle bank

1. Open **Your mistake puzzles**.
2. Select **Build puzzle bank**.
3. The backend examines completed analysis records and the player's own moves only.
4. A puzzle is kept only when the saved Stockfish `bestMove` is legal in that move's `beforeFen`, is different from the played move, and the FEN side-to-move matches the player's colour.

Every puzzle stores its source game, ply, FEN, original move, classification, centipawn loss, engine best move and saved principal variation. It is not a generic/random puzzle feed.
