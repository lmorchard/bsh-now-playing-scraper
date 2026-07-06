const fs = require('fs');
const path = require('path');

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

function ensureDir(filename) {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
}

function appendSeenTrackId(filename, id) {
  ensureDir(filename);
  fs.appendFileSync(filename, `${id}\n`);
}

function writeSeenTrackIds(filename, ids) {
  ensureDir(filename);
  fs.writeFileSync(filename, ids.map((id) => `${id}\n`).join(''));
}

module.exports = {
  loadSeenTrackIds,
  appendSeenTrackId,
  writeSeenTrackIds,
};
