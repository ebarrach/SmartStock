// Test local : simule uniquement le protocole MQTT et utilise les vrais JAR
// et le vrai serveur Web. Aucun capteur ni broker reel n'est contacte.
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = await mkdtemp(path.join(tmpdir(), 'smartstock-integration-'));
const sockets = new Set();
let subscriber;
/**
 * Encodes an MQTT packet for the local integration broker.
 * @param {number} header - MQTT packet type and flag byte.
 * @param {Buffer} value - Packet body.
 * @returns {Buffer} Packet including its variable-length size.
 */
function packet(header, value) {
  const size = [];
  let n = value.length;
  do { let b = n % 128; n = Math.floor(n / 128); size.push(b + (n ? 128 : 0)); } while (n);
  return Buffer.concat([Buffer.from([header, ...size]), value]);
}
/**
 * Publishes a fixture event to the subscribed Scala process.
 * @param {object} event - Hardware payload to send over MQTT.
 */
function publish(event) {
  const topic = Buffer.from('smartstock/events');
  const length = Buffer.alloc(2);
  length.writeUInt16BE(topic.length);
  subscriber.write(packet(0x30, Buffer.concat([length, topic, Buffer.from(JSON.stringify(event))])));
}
const broker = net.createServer(socket => {
  sockets.add(socket);
  socket.on('error', () => {});
  socket.on('close', () => sockets.delete(socket));
  let pending = Buffer.alloc(0);
  socket.on('data', chunk => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 2) {
      let len = 0, i = 1, factor = 1;
      while (i < pending.length) {
        const byte = pending[i++];
        len += (byte & 127) * factor;
        if (!(byte & 128)) break;
        factor *= 128;
      }
      if (pending[i - 1] & 128 || pending.length < i + len) return;
      const type = pending[0] >> 4;
      const body = pending.subarray(i, i + len);
      pending = pending.subarray(i + len);
      if (type === 1) socket.write(Buffer.from([0x20, 2, 0, 0]));
      if (type === 8) {
        subscriber = socket;
        socket.write(packet(0x90, Buffer.from([body[0], body[1], 1])));
      }
      if (type === 12) socket.write(Buffer.from([0xd0, 0]));
      if (type === 14) socket.end();
    }
  });
});
broker.listen(0, '127.0.0.1');
await once(broker, 'listening');
const launcherPath = path.join(root, 'scripts', 'launcher.mjs');
const windows = process.platform === 'win32';
// Node's kill(SIGINT) terminates Windows children before their SIGINT handler can run.
const windowsHarness = `
  const { pathToFileURL } = require('node:url');
  process.once('message', () => {
    process.disconnect();
    process.emit('SIGINT');
  });
  import(pathToFileURL(process.argv[1]).href);
`;
const launcherArgs = windows ? ['-e', windowsHarness, '--', launcherPath] : [launcherPath];
const launcher = spawn(process.execPath, [...launcherArgs, '--raspberry=127.0.0.1'], {
  env: {
    ...process.env,
    SMARTSTOCK_MQTT_PORT: String(broker.address().port),
    SMARTSTOCK_MQTT_PASSWORD: 'test-password',
    SMARTSTOCK_NAMES_FILE: path.join(dir, 'names.json'),
  },
  stdio: windows ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'],
});
let logs = '';
launcher.stdout.on('data', b => logs += b.toString());
launcher.stderr.on('data', b => logs += b.toString());
const exited = once(launcher, 'exit');
let launcherExited = false;
launcher.once('exit', () => { launcherExited = true; });
const base = 'http://127.0.0.1:5173';
/**
 * Waits for the requested test delay.
 * @param {number} ms - Delay in milliseconds.
 * @returns {Promise<void>} A promise that resolves after the delay.
 */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
/**
 * Polls the integration service for an expected condition.
 * @param {Function} fn - Predicate to retry until the deadline.
 * @param {string} description - Description included in timeout errors.
 * @param {number} ms - Maximum wait in milliseconds.
 * @returns {Promise<void>} Completion when the condition is satisfied.
 */
async function poll(fn, description, ms = 15000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (launcherExited) throw Error('Launcher arrete.\n' + logs);
    try { if (await fn()) return; } catch {}
    await sleep(200);
  }
  throw Error('Timeout : ' + description + '\n' + logs);
}
try {
  await poll(() => logs.includes('SMARTSTOCK PRET') && subscriber, 'demarrage', 25000);
  assert.deepEqual(await (await fetch(base + '/api/health')).json(), { status: 'ok' });
  assert.equal((await fetch(base)).status, 200);
  assert.equal((await fetch(base + '/vendor/html5-qrcode.min.js')).status, 200);
  assert.deepEqual(await (await fetch(base + '/api/inventory')).json(), {stock: {}});
  const body = {raw:'test', gtin:'03661540001407', serial:'INTEGRATION-TEST', lot:'LOTTEST', expiration:'2027-12-31', name:'Produit de test'};
  const scan = await fetch(base + '/api/qrbot/scan', {
    method:'POST', headers:{ 'content-type':'application/json', origin:base },
    body:JSON.stringify(body),
  });
  assert.equal(scan.status, 202);
  assert.deepEqual(await scan.json(), {accepted:true,nameSaved:true});
  // Le workflow actuel enregistre le stock apres le mouvement de poids.
  await sleep(500);
  publish({sensor:'weight',event:'entry',value:100,delta:100});
  await poll(async () => (await (await fetch(base + '/api/inventory')).json()).stock?.['03661540001407'] === 1, 'stock apres poids');
  const history = await (await fetch(base + '/api/history')).json();
  assert.equal(history.total,1);
  assert.equal(history.items[0].batchId,'03661540001407-LOTTEST');
  assert.equal((await (await fetch(base + '/api/medication-names')).json()).names[body.gtin],body.name);
  publish({sensor:'temperature',value:100});
  await poll(async () => (await (await fetch(base + '/api/alerts/temperature')).json()).total === 1, 'alerte temperature');
  console.log('OK : Java/Scala et Web lances ensemble ; API, scanner statique, scan, MQTT simule, stock, historique, noms et alertes verifies.');
} finally {
  if (!launcherExited && windows && launcher.connected) launcher.send('stop');
  else if (!launcherExited) launcher.kill('SIGINT');
  await Promise.race([exited,sleep(10000)]);
  const stopped = launcherExited;
  if (!stopped) launcher.kill('SIGKILL');
  for (const socket of sockets) socket.destroy();
  await new Promise(resolve => broker.close(resolve));
  await rm(dir,{recursive:true,force:true});
  assert(stopped, 'Launcher non arrete.');
}
for (const port of [18119,5173]) {
  const p = net.createServer();
  p.listen(port,'127.0.0.1');
  await once(p,'listening');
  await new Promise(resolve => p.close(resolve));
}
console.log('OK : les deux ports sont liberes apres arret.');
