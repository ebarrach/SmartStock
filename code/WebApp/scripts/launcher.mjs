import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const scala = path.join(root, 'scala');
const web = path.join(root, 'web');
const runtime = path.join(scala, 'runtime');
const host = process.argv.find(arg => arg.startsWith('--raspberry='))?.slice(12).trim() || 'raspberrypi.local';
const lan = process.argv.includes('--lan');
const apiPort = 18119;
const webPort = 5173;
const mqttPort = Number(process.env.SMARTSTOCK_MQTT_PORT || 1883);
const mqttUser = process.env.SMARTSTOCK_MQTT_USER || 'smartstock_mqtt';
const password = process.env.SMARTSTOCK_MQTT_PASSWORD;
const token = randomBytes(32).toString('hex');
const children = [];
/**
 * Waits for the requested delay.
 * @param {number} ms - Delay in milliseconds.
 * @returns {Promise<void>} A promise that resolves after the delay.
 */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let interrupted = false;
let signalResolve;
const signalPromise = new Promise(resolve => { signalResolve = resolve; });

/**
 * Records a shutdown request and releases the launcher shutdown wait.
 */
function signal() {
  if (!interrupted) {
    interrupted = true;
    signalResolve({ stopped: true });
    console.log('\nArret de SmartStock...');
  }
}
process.on('SIGINT', signal);
process.on('SIGTERM', signal);

/**
 * Checks whether setup was interrupted.
 * @throws {Error} If shutdown was requested.
 */
function checkCancelled() {
  if (interrupted) throw new Error('Demarrage annule.');
}
/**
 * Checks whether a local address and port can be bound.
 * @param {number} port - TCP port to probe.
 * @param {string} bindHost - Local address to bind.
 * @returns {Promise<void>} Resolves after releasing the temporary listener.
 */
function checkPort(port, bindHost) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () => reject(new Error(`Port ${port} deja utilise. Arrete les anciens serveurs SmartStock puis relance.`)));
    server.listen(port, bindHost, () => server.close(error => error ? reject(error) : resolve()));
  });
}
/**
 * Opens an IPv4 probe to determine broker reachability and the PC address used.
 * @returns {Promise<{raspberryIP: string, pcIP: string}>} Remote and local addresses of the broker connection.
 */
function connectToBroker() {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port: mqttPort, family: 4 });
    socket.setTimeout(5000);
    socket.once('connect', () => {
      const result = { raspberryIP: socket.remoteAddress, pcIP: socket.localAddress };
      socket.destroy();
      resolve(result);
    });
    /**
     * Closes the broker probe and reports that the configured endpoint is unreachable.
     */
    const fail = () => {
      socket.destroy();
      reject(new Error(`Mosquitto inaccessible sur ${host}:${mqttPort}. Sur le Raspberry Pi, tape hostname -I, puis relance avec l'IPv4 correcte. Verifie aussi le Wi-Fi et Mosquitto.`));
    };
    socket.once('error', fail);
    socket.once('timeout', fail);
  });
}
/**
 * Starts and tracks a child service for readiness and shutdown.
 * @param {string} name - Display name used in launcher messages.
 * @param {string} command - Executable to start.
 * @param {string[]} args - Arguments passed to that executable.
 * @param {string} cwd - Child working directory.
 * @param {NodeJS.ProcessEnv} env - Child environment.
 * @returns {object} The tracked process state and its completion promise.
 */
function start(name, command, args, cwd, env) {
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
  const state = { name, child, ended: false, error: null, code: null };
  state.done = new Promise(resolve => {
    child.once('error', error => {
      state.ended = true;
      state.error = error;
      resolve(state);
    });
    child.once('exit', (code, sig) => {
      state.ended = true;
      state.code = code;
      state.signal = sig;
      resolve(state);
    });
  });
  children.push(state);
  return state;
}
/**
 * Waits for a service health endpoint while checking tracked child processes.
 * @param {{name: string, ended: boolean}} state - Service state used for diagnostics.
 * @param {string} url - Health endpoint to poll.
 * @param {number} seconds - Overall readiness timeout.
 * @returns {Promise<void>} Resolves after the endpoint returns a healthy response.
 * @throws {Error} If setup is interrupted, a service exits or readiness times out.
 */
async function waitReady(state, url, seconds) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    checkCancelled();
    const failed = children.find(item => item.ended);
    if (failed) throw new Error(`${failed.name} s'est arrete : ${failed.error?.message || 'code ' + failed.code}. Consulte les messages ci-dessus.`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok && (await response.json()).status === 'ok') return;
    } catch { /* Le service est encore en cours de demarrage. */ }
    if (state.ended) continue;
    await sleep(350);
  }
  throw new Error(`${state.name} ne repond pas sur ${url}. Consulte les messages ci-dessus.`);
}
/**
 * Waits for or terminates the child services started by this launcher.
 * @returns {Promise<void>} Resolves after the bounded shutdown waits.
 */
async function stopChildren() {
  if (interrupted) {
    // Ctrl+C atteint normalement les enfants qui partagent la console.
    await Promise.race([Promise.all(children.map(s => s.done)), sleep(1200)]);
  }
  for (const s of children) if (!s.ended) s.child.kill('SIGTERM');
  await Promise.race([Promise.all(children.map(s => s.done)), sleep(3500)]);
  for (const s of children) if (!s.ended) s.child.kill('SIGKILL');
  await Promise.race([Promise.all(children.map(s => s.done)), sleep(1500)]);
}

try {
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Node.js 20 ou plus recent est necessaire.');
  if (!password) throw new Error('Mot de passe MQTT absent. Utilise lancer-smartstock.ps1.');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9.\-]*$/.test(host)) throw new Error('Saisis une IPv4 ou un nom d\'hote, sans http:// ni port.');
  if (!Number.isInteger(mqttPort) || mqttPort < 1 || mqttPort > 65535) throw new Error('Port MQTT invalide.');
  for (const required of [
    path.join(runtime, 'smartstock_2.13-0.1.0.jar'),
    path.join(web, 'server.mjs'),
    path.join(web, 'vendor', 'html5-qrcode.min.js')
  ]) {
    if (!existsSync(required)) throw new Error(`Fichier absent : ${required}. Extrais tout le ZIP.`);
  }

  console.log('\n=== SmartStock | Demarrage ===');
  await checkPort(apiPort, '127.0.0.1');
  await checkPort(webPort, lan ? '0.0.0.0' : '127.0.0.1');
  console.log(`Verification du Raspberry Pi : ${host}:${mqttPort}...`);
  const { raspberryIP, pcIP } = await connectToBroker();
  checkCancelled();
  console.log(`IP Raspberry Pi : ${raspberryIP}`);
  console.log(`IP du PC vers Raspberry : ${pcIP}`);

  // Les deux services utilisent une adresse interne fixe et un token commun.
  const commonEnv = { ...process.env, SMARTSTOCK_API_TOKEN: token, SMARTSTOCK_API_PORT: String(apiPort) };
  const scalaEnv = { ...commonEnv, SMARTSTOCK_MQTT_HOST: raspberryIP, SMARTSTOCK_MQTT_PORT: String(mqttPort), SMARTSTOCK_MQTT_USER: mqttUser, SMARTSTOCK_MQTT_PASSWORD: password };
  const webEnv = {
    ...commonEnv,
    SMARTSTOCK_API_TARGET: `http://127.0.0.1:${apiPort}`,
    SMARTSTOCK_WEB_HOST: lan ? '0.0.0.0' : '127.0.0.1',
    SMARTSTOCK_WEB_PORT: String(webPort),
    SMARTSTOCK_SCAN_EXPIRATION_FIELD: 'expiration',
  };
  delete webEnv.SMARTSTOCK_MQTT_PASSWORD;
  // Le lanceur standard utilise HTTP local, sans TLS configure au hasard.
  delete webEnv.SMARTSTOCK_TLS_CERT;
  delete webEnv.SMARTSTOCK_TLS_KEY;

  console.log('\n[1/2] Lancement de Scala / Akka...');
  // Les JAR fournis sont ceux du build de l'archive smart.zip.
  const backend = start('Scala', 'java', ['-cp', path.join(runtime, '*'), 'smartstock.SmartStockMqttMain'], scala, scalaEnv);
  await waitReady(backend, `http://127.0.0.1:${apiPort}/api/health`, 45);

  console.log('\n[2/2] Lancement du serveur Web...');
  const frontend = start('Web', process.execPath, [path.join(web, 'server.mjs')], web, webEnv);
  await waitReady(frontend, `http://127.0.0.1:${webPort}/api/health`, 20);

  console.log('\n=== SMARTSTOCK PRET ===');
  console.log(`PC : http://localhost:${webPort}`);
  if (lan) {
    console.log(`Telephone (meme reseau de confiance) : http://${pcIP}:${webPort}`);
    console.log('Mode LAN : pas d\'authentification web, ne pas exposer a Internet. La camera directe peut exiger HTTPS.');
  }
  else console.log('Mode PC uniquement. Utilise -Lan pour le telephone.');
  console.log('Ctrl+C pour arreter les deux serveurs.');

  const first = await Promise.race([signalPromise, ...children.map(s => s.done)]);
  if (!first.stopped && !interrupted) {
    throw new Error(`${first.name} s'est arrete : ${first.error?.message || 'code ' + first.code}. Les deux services vont etre arretes.`);
  }
} catch (error) {
  if (!interrupted) {
    console.error('\nERREUR :', error.message);
    process.exitCode = 1;
  }
} finally {
  await stopChildren();
}
