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
