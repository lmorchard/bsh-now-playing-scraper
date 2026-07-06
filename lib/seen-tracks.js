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
