# Seen-tracks Local Cache + Makefile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persist seen Spotify track IDs to a local file so the bot starts instantly instead of paging the entire 8000+ song playlist, while preserving durable long-term dedup.

**Architecture:** A small focused module (`lib/seen-tracks.js`) owns all cache-file I/O: load a `Set` of IDs, append one ID, bulk-write. `index.js` loads that `Set` at startup and appends after each successful add. The existing `utils/get-playlist.js` util is adapted to bulk-write the cache as a one-off seeding step.

**Tech Stack:** Node.js (CommonJS), `fs`, existing `pino` logging via `lib/log`, existing `lib/spotify` for the seed util.

## Global Constraints

- No test framework exists in this project and none is being added — verification is by real runnable checks (`node -e` scripts, `node --check`, live util runs), not a test harness.
- Config is read via `require('./lib/config')()` which returns `process.env`; defaults are applied at each destructure site (there is no schema in `config.js` to edit).
- Cache file default path: `data/seen-track-ids.txt` (config var `SEEN_TRACKS_TXT_FN`).
- Cache format: newline-delimited track IDs, one per line, appendable.
- Follow the existing code style (`prettier`: single quotes, ES5 trailing commas).

---

## File Structure

- **Create** `lib/seen-tracks.js` — all seen-tracks cache file I/O (load / append / bulk-write). One responsibility.
- **Modify** `index.js` — load cache at startup into a `Set`; append after successful playlist add; remove full-playlist load and unused imports.
- **Modify** `utils/get-playlist.js` — bulk-write the cache from the live playlist; fix its broken require path.
- **Create** `Makefile` — self-documenting task wrappers.

---

### Task 1: Cache I/O module (`lib/seen-tracks.js`)

**Files:**
- Create: `lib/seen-tracks.js`

**Interfaces:**
- Consumes: nothing (only `fs`).
- Produces:
  - `loadSeenTrackIds(filename: string) => Set<string>` — returns a `Set` of trimmed non-empty IDs; empty `Set` if the file is missing.
  - `appendSeenTrackId(filename: string, id: string) => void` — appends `${id}\n`.
  - `writeSeenTrackIds(filename: string, ids: string[]) => void` — overwrites the file with one ID per line.

- [ ] **Step 1: Write the module**

Create `lib/seen-tracks.js`:

```js
const fs = require('fs');

function loadSeenTrackIds(filename) {
  if (!fs.existsSync(filename)) {
    return new Set();
  }
  const ids = fs
    .readFileSync(filename, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return new Set(ids);
}

function appendSeenTrackId(filename, id) {
  fs.appendFileSync(filename, `${id}\n`);
}

function writeSeenTrackIds(filename, ids) {
  fs.writeFileSync(filename, ids.map((id) => `${id}\n`).join(''));
}

module.exports = {
  loadSeenTrackIds,
  appendSeenTrackId,
  writeSeenTrackIds,
};
```

- [ ] **Step 2: Verify behavior against a temp file**

Run:

```bash
node -e '
const os = require("os");
const path = require("path");
const fs = require("fs");
const { loadSeenTrackIds, appendSeenTrackId, writeSeenTrackIds } = require("./lib/seen-tracks");
const fn = path.join(os.tmpdir(), "seen-test-" + process.pid + ".txt");
try {
  const empty = loadSeenTrackIds(fn);
  if (empty.size !== 0) throw new Error("missing file should yield empty Set");
  writeSeenTrackIds(fn, ["aaa", "bbb", "ccc"]);
  const loaded = loadSeenTrackIds(fn);
  if (loaded.size !== 3 || !loaded.has("bbb")) throw new Error("bulk write/load failed");
  appendSeenTrackId(fn, "ddd");
  const after = loadSeenTrackIds(fn);
  if (after.size !== 4 || !after.has("ddd")) throw new Error("append failed");
  console.log("OK: load/append/write all pass");
} finally {
  fs.rmSync(fn, { force: true });
}
'
```

Expected: prints `OK: load/append/write all pass` and exits 0.

- [ ] **Step 3: Commit**

```bash
git add lib/seen-tracks.js
git commit -m "feat: add seen-tracks local cache I/O module"
```

---

### Task 2: Wire cache into the bot (`index.js`)

**Files:**
- Modify: `index.js` (imports/config lines 5-23, `main` 25-32, `loadSeenTrackIdsFromPlaylist` 34-39, `addSong` 117-146)

**Interfaces:**
- Consumes: `loadSeenTrackIds`, `appendSeenTrackId` from `lib/seen-tracks` (Task 1); `SEEN_TRACKS_TXT_FN` config default.
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Update imports and config destructure**

In `index.js`, change the config destructure (lines 5-11) to remove the unused `SONGS_TXT_FN` and add `SEEN_TRACKS_TXT_FN`:

```js
const {
  SPOTIFY_PLAYLIST_ID,
  MYSTERY_SONGS_TXT_FN = 'data/mystery-songs.txt',
  SEEN_TRACKS_TXT_FN = 'data/seen-track-ids.txt',
  STREEMLION_JSON_URL = 'https://radio.streemlion.com:2405/status-json.xsl',
  INTERVAL = 60 * 1000,
} = require('./lib/config')();
```

Change the `lib/spotify` import (lines 17-21) to drop the now-unused `fetchSpotifyAllPages`:

```js
const { clearAccessToken, fetchSpotify } = require('./lib/spotify');
```

Add the seen-tracks import directly below it:

```js
const {
  loadSeenTrackIds,
  appendSeenTrackId,
} = require('./lib/seen-tracks');
```

- [ ] **Step 2: Switch `seenTrackIds` to a Set**

Change line 23:

```js
let seenTrackIds = new Set();
```

- [ ] **Step 3: Replace startup load in `main`**

Replace the body of `main` (lines 25-32) so it loads from the cache instead of paging the playlist:

```js
async function main() {
  clearAccessToken();
  seenTrackIds = loadSeenTrackIds(SEEN_TRACKS_TXT_FN);
  if (seenTrackIds.size === 0) {
    log.warn({
      msg: 'Seen-tracks cache empty or missing — run `make seed` to build it from the playlist',
      file: SEEN_TRACKS_TXT_FN,
    });
  }
  log.info({ msg: 'Loaded seen tracks from cache', count: seenTrackIds.size });

  update();
  setInterval(update, INTERVAL);
}
```

- [ ] **Step 4: Delete `loadSeenTrackIdsFromPlaylist`**

Remove the entire function (lines 34-39) — it is no longer called.

- [ ] **Step 5: Reorder `addSong` to persist only after a successful add**

Replace the dedup/add block inside `addSong` (lines 131-146) with:

```js
  if (result && result.tracks && result.tracks.items.length) {
    const tracksToAdd = result.tracks.items
      .slice(0, 1)
      .filter((track) => !seenTrackIds.has(track.id));
    newTracksCount = tracksToAdd.length;

    const uris = tracksToAdd.map((track) => track.uri);
    if (uris.length) {
      await fetchSpotify(`playlists/${SPOTIFY_PLAYLIST_ID}/tracks`, {
        method: 'POST',
        body: JSON.stringify({
          uris: uris,
        }),
      });
      for (const track of tracksToAdd) {
        seenTrackIds.add(track.id);
        appendSeenTrackId(SEEN_TRACKS_TXT_FN, track.id);
      }
    }
  } else {
```

Note: the membership check changes from `.includes(track.id)` to `.has(track.id)` (Set), and the ID is added to the Set + appended to the file only *after* the POST resolves.

- [ ] **Step 6: Verify the module parses and imports cleanly**

Run:

```bash
node --check index.js && echo "syntax OK"
```

Expected: prints `syntax OK`.

Then verify there are no dangling references to the removed symbols:

```bash
grep -n "fetchSpotifyAllPages\|loadSeenTrackIdsFromPlaylist\|SONGS_TXT_FN\|seenTrackIds.includes\|seenTrackIds.push" index.js || echo "clean: no stale references"
```

Expected: prints `clean: no stale references`.

> Full end-to-end verification (`make start`) requires live Spotify credentials and hits the real playlist, so it is left to the operator as a smoke test after Task 4, not an automated gate here.

- [ ] **Step 7: Commit**

```bash
git add index.js
git commit -m "feat: load seen tracks from local cache instead of full playlist"
```

---

### Task 3: Seed util writes the cache (`utils/get-playlist.js`)

**Files:**
- Modify: `utils/get-playlist.js` (all 13 lines)

**Interfaces:**
- Consumes: `writeSeenTrackIds` from `lib/seen-tracks` (Task 1); `fetchPlaylistItems` from `lib/spotify`; `SEEN_TRACKS_TXT_FN` config default.
- Produces: writes the cache file consumed by Task 2's startup load.

- [ ] **Step 1: Rewrite the util**

Replace the entire contents of `utils/get-playlist.js`:

```js
const log = require('../lib/log')().child({ module: 'get-playlist' });
const { fetchPlaylistItems } = require('../lib/spotify');
const { writeSeenTrackIds } = require('../lib/seen-tracks');

const {
  SPOTIFY_PLAYLIST_ID,
  SEEN_TRACKS_TXT_FN = 'data/seen-track-ids.txt',
} = require('../lib/config')();

async function main() {
  const items = await fetchPlaylistItems(SPOTIFY_PLAYLIST_ID);
  const ids = items.map((item) => item.track.id).filter(Boolean);
  writeSeenTrackIds(SEEN_TRACKS_TXT_FN, ids);
  log.info({
    msg: 'wrote seen-tracks cache',
    file: SEEN_TRACKS_TXT_FN,
    count: ids.length,
  });
}

main().catch((err) => log.error(err));
```

This fixes the broken `require('./lib/log')` → `require('../lib/log')` path (line 1), drops the unused `fetchSpotify` import, and replaces the debug-log-only behavior with a real cache write. `.filter(Boolean)` guards against null track IDs (e.g. removed/local tracks).

- [ ] **Step 2: Verify syntax**

Run:

```bash
node --check utils/get-playlist.js && echo "syntax OK"
```

Expected: prints `syntax OK`.

> Running the util for real (`make seed` / `node utils/get-playlist.js`) requires live Spotify credentials and pages the whole playlist; that is the operator's one-time seeding step, verified in Task 4's smoke test.

- [ ] **Step 3: Commit**

```bash
git add utils/get-playlist.js
git commit -m "feat: seed util writes seen-tracks cache; fix require path"
```

---

### Task 4: Makefile

**Files:**
- Create: `Makefile`

**Interfaces:**
- Consumes: nothing.
- Produces: developer task shortcuts.

- [ ] **Step 1: Write the Makefile**

Create `Makefile` (recipes MUST be tab-indented, not spaces):

```makefile
.PHONY: help install start seed auth whoami playlists docker

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

install: ## Install npm dependencies
	npm install

start: ## Run the now-playing scraper bot
	npm start

seed: ## Build/rebuild the seen-tracks cache from the current playlist
	node utils/get-playlist.js

auth: ## Run the Spotify OAuth flow to obtain tokens
	node utils/auth.js

whoami: ## Print the authenticated Spotify user
	node utils/whoami.js

playlists: ## List the authenticated user's playlists
	node utils/list-playlists.js

docker: ## Build and (re)start the Docker container
	./start-docker.sh
```

- [ ] **Step 2: Verify targets resolve**

Run:

```bash
make -n seed && make -n start && make help
```

Expected: `make -n` prints the underlying commands (`node utils/get-playlist.js`, `npm start`) without running them; `make help` prints the target list with descriptions.

- [ ] **Step 3: Commit**

```bash
git add Makefile
git commit -m "chore: add self-documenting Makefile for common tasks"
```

- [ ] **Step 4 (operator smoke test — requires live credentials): seed then run**

This is the real end-to-end verification of Tasks 2 & 3. Requires a populated `.env`.

```bash
make seed     # pages the live playlist once, writes data/seen-track-ids.txt
wc -l data/seen-track-ids.txt   # expect ~8000+ lines
make start    # bot should log "Loaded seen tracks from cache" with a matching count and NOT page the playlist
```

Expected: startup is near-instant, the log shows the loaded count matching the seed file, and newly-played songs get appended to `data/seen-track-ids.txt` as they are added.

---

## Self-Review

**Spec coverage:**
- Cache file + config var → Task 1 (module) + Tasks 2/3 (default path `data/seen-track-ids.txt`). ✓
- Startup loads cache into a Set, warns if missing, no auto full-load → Task 2 Steps 2-3. ✓
- Remove unused `SONGS_TXT_FN` import → Task 2 Step 1. ✓
- `addSong` reorder (POST before mark-seen) + append → Task 2 Step 5. ✓
- Seed via adapted `utils/get-playlist.js` + fix require path → Task 3. ✓
- Makefile with the seven listed targets, `.PHONY`, self-documenting → Task 4. ✓
- Not doing: no re-sync, no auto-seed, no lint/test targets → honored (no such tasks). ✓

**Placeholder scan:** No TBD/TODO/"handle edge cases"; every code step shows complete code. ✓

**Type consistency:** `loadSeenTrackIds`/`appendSeenTrackId`/`writeSeenTrackIds` names and signatures are identical across Tasks 1, 2, and 3. `seenTrackIds` is a `Set` everywhere it is used (`.has`, `.add`, `.size`). ✓
