// Runs lab/current.js during the Render build, where exchanges are reachable. Output: RES lines in the build log.
const test = require('node:test'), fs = require('fs'), path = require('path'), f = path.join(__dirname, 'lab', 'current.js');
test('lab', { timeout: 840000, skip: !process.env.RENDER || !fs.existsSync(f) }, async () => { const out = (k, v) => console.log('RES ' + k + ' ' + JSON.stringify(v)); try { await require(f)(out); } catch (e) { out('ERROR', e.stack); } });
