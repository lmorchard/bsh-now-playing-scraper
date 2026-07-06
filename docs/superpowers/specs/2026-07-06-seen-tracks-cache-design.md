# Seen-tracks local cache + Makefile

Date: 2026-07-06

## Problem

On startup, the bot rebuilds its list of already-added tracks by paging through
the entire Spotify playlist (`loadSeenTrackIdsFromPlaylist` in `index.js`, via
`fetchSpotifyAllPages`). At 8000+ songs that is 80+ sequential API requests with
a 1s delay between pages — roughly 80+ seconds of startup before the bot does
any work.

That list exists only to support the dedup check in `addSong`
(`!seenTrackIds.includes(track.id)`), which prevents re-adding a song that is
already in the playlist. The station frequently replays older songs, so
**long-term dedup is required** — we cannot simply forget history.

Spotify's Web API offers no way to check membership of a single track in a
playlist, and no way to search within a playlist. The only way to know a
playlist's contents via the API is to page through all of it. So the fix is not
an on-demand API lookup — it is to stop discarding the seen-track list on every
restart and instead persist it locally.

## Goal

Persist seen track IDs to a local file so startup is instant, while preserving
durable long-term dedup across restarts.

## Design

### Cache file

- New config var `SEEN_TRACKS_TXT_FN`, default `data/seen-track-ids.txt`.
- Format: newline-delimited Spotify track IDs, one per line.
- Chosen over JSON so a single added song can be **appended** as one line
  without rewriting the whole file — mirroring the existing
  `mystery-songs.txt` append pattern.

### Startup (`index.js` `main`)

- Replace `loadSeenTrackIdsFromPlaylist()` with `loadSeenTrackIds()`:
  read the cache file, split on newlines, load into a `Set`.
- `seenTrackIds` becomes a `Set` instead of an array: O(1) membership checks
  (vs. O(n) over 8000 entries) and natural dedup.
- If the cache file does not exist: start with an empty `Set` and log a warning
  instructing the operator to run the seed task (`make seed`). The app never
  auto-loads the full playlist.
- Remove the now-unused `SONGS_TXT_FN` import (`index.js:7`).

### Adding a song (`addSong`)

Correctness fix to the mark-as-seen ordering. Today the ID is added to
`seenTrackIds` *before* the POST that adds it to the playlist (`index.js:135`),
so a failed add still marks the song seen forever. With a durable cache that
mistake would become permanent.

New order:

1. POST the track to the playlist.
2. On success, add the ID to the in-memory `Set` **and** append it to the cache
   file.

A failed add leaves the song un-seen, so it is retried the next time it plays.

### Seeding

- Adapt `utils/get-playlist.js` to write the fetched track IDs to the cache file
  (currently it only logs them). It keeps using the existing
  `fetchPlaylistItems` full-load logic.
- Fix the broken require path in `utils/get-playlist.js:1`
  (`./lib/log` → `../lib/log`) — the util cannot run as-is, and it is on the
  critical path for seeding.
- Run once by hand (`make seed`) to seed from the current 8000-song playlist.

### Makefile

Add a self-documenting Makefile wrapping tasks already in the repo:

- `make install` → `npm install`
- `make start`   → `npm start`
- `make seed`    → `node utils/get-playlist.js` (build/rebuild the cache)
- `make auth`    → `node utils/auth.js` (Spotify OAuth flow)
- `make whoami`  → `node utils/whoami.js`
- `make playlists` → `node utils/list-playlists.js`
- `make docker`  → `./start-docker.sh`

Include a `.PHONY` line and a short comment per target.

## Explicitly not doing

- No periodic or background re-sync of the cache against the live playlist.
  The cache is trusted once seeded; re-run `make seed` manually if it ever
  drifts (e.g. after manual playlist edits).
- No auto-seed from the app.
- No lint/test targets — the project has no linter or test setup today, and
  adding one is out of scope.

## Risks / trade-offs

- **Drift**: manual playlist edits or a crash between POST and cache-append can
  desync the cache from reality. Worst case is a rare duplicate or a missed
  dedup. Accepted per the "trust cache, never re-sync" decision; fixable with
  `make seed`.
