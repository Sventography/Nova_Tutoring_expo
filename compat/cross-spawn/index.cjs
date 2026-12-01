// Expo SDK 54 and older command runners call cross-spawn directly.
const { spawn, spawnSync } = require("cross-spawn-upstream");

module.exports = spawn;
module.exports.spawn = spawn;
module.exports.sync = spawnSync;
