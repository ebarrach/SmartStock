import http from 'node:http';
import https from 'node:https';
import { readFile, stat, mkdir, writeFile, rename } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateScan } from './public/gs1.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
// Catalogue de noms partagé par tous les clients web, indépendant du stock Scala.
const NAMES_FILE = path.resolve(process.env.SMARTSTOCK_NAMES_FILE || path.join(ROOT,'data','medication-names.json'));
let names = Object.create(null);
try { const stored=JSON.parse(await readFile(NAMES_FILE,'utf8')); for(const [gtin,name] of Object.entries(stored)) if(/^\d{14}$/.test(gtin)&&typeof name==='string') names[gtin]=name; }
catch(e) { if(e.code!=='ENOENT') throw e; }
let nameWrites=Promise.resolve();
/**
 * Serializes and persists a product name before publishing it to Web clients.
 * @param {string} gtin - Product GTIN.
 * @param {string} name - Validated display name.
 * @returns {Promise<void>} Resolves after the catalogue file is replaced.
 */
function saveName(gtin,name) {
  const task=nameWrites.catch(()=>{}).then(async()=>{
    const next={...names,[gtin]:name};
    await mkdir(path.dirname(NAMES_FILE),{recursive:true});
    await writeFile(NAMES_FILE+'.tmp',JSON.stringify(next,null,2),'utf8');
    await rename(NAMES_FILE+'.tmp',NAMES_FILE);
    names=next;
  });
  nameWrites=task; return task;
}

const API_TOKEN = (process.env.SMARTSTOCK_API_TOKEN || '').trim();
const TARGET = new URL(process.env.SMARTSTOCK_API_TARGET || 'http://127.0.0.1:18119');
const HOST = process.env.SMARTSTOCK_WEB_HOST || '0.0.0.0';
const PORT = Number(process.env.SMARTSTOCK_WEB_PORT || 5173);
const SECURE = Boolean(process.env.SMARTSTOCK_TLS_CERT && process.env.SMARTSTOCK_TLS_KEY);
if ((process.env.SMARTSTOCK_TLS_CERT || process.env.SMARTSTOCK_TLS_KEY) && !SECURE) throw Error('Renseigner SMARTSTOCK_TLS_CERT et SMARTSTOCK_TLS_KEY ensemble.');
if (!['http:', 'https:'].includes(TARGET.protocol)) throw Error('SMARTSTOCK_API_TARGET doit etre une URL HTTP(S).');
const GET_ROUTES = new Set(['/api/sensors','/api/health','/api/inventory','/api/history','/api/expirations','/api/alerts','/api/alerts/temperature','/api/alerts/humidity','/api/alerts/door']);
const TYPES = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.json':'application/json; charset=utf-8'};
/**
 * Writes a JSON response with caching disabled.
 * @param {import("node:http").ServerResponse} res - Response to complete.
 * @param {number} code - HTTP status code.
 * @param {unknown} body - JSON-serializable payload.
 */
function json(res, code, body) { res.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify(body)); }
/**
 * Reads a request body up to the scan payload limit.
 * @param {import("node:http").IncomingMessage} req - Incoming scan request.
 * @returns {Promise<string>} UTF-8 request body.
 * @throws {Error} If the payload is larger than 4096 bytes.
 */
async function readBody(req) {
  const chunks=[]; let n=0;
  for await (const chunk of req) { n += chunk.length; if(n>4096) { const e=Error('JSON trop volumineux'); e.status=413; throw e; } chunks.push(chunk); }
  return Buffer.concat(chunks).toString('utf8');
}
/**
 * Checks that the input carries the Web scan fields and passes GS1 validation.
 * @param {unknown} x - Decoded request payload.
 * @returns {boolean} Whether the scan can be forwarded.
 */
function validScan(x) {
  if(!x || typeof x!=='object' || ['raw','gtin','serial','lot','expiration'].some(k=>typeof x[k]!=='string')) return false;
  try { validateScan(x); return true; } catch { return false; }
}
/**
 * Handles the name catalogue locally and forwards supported requests to Scala.
 * @param {import("node:http").IncomingMessage} req - Browser API request.
 * @param {import("node:http").ServerResponse} res - Response to complete.
 * @param {URL} url - Parsed request URL.
 * @returns {Promise<void>} Resolves after sending the response.
 */
async function api(req,res,url) {
  if(req.method==='GET' && url.pathname==='/api/medication-names') return json(res,200,{names});
  const isScan = req.method==='POST' && ['/api/scans','/api/qrbot/scan'].includes(url.pathname);
  if (!(req.method==='GET' && GET_ROUTES.has(url.pathname)) && !isScan) return json(res,404,{error:'Route web inconnue'});
  const headers={Accept:'application/json'};
  let body, nameEntry;
  if (isScan) {
    // Le token reste exclusivement sur le serveur; jamais dans le navigateur.
    if (req.headers.origin !== `${SECURE?'https':'http'}://${req.headers.host}`) return json(res,403,{error:'Origine non autorisée'});
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) return json(res,415,{error:'JSON requis'});
    if (!API_TOKEN) return json(res,503,{error:'Configuration du serveur web manquante. Relancer avec lancer-smartstock.ps1.'});
    headers.Authorization=`Bearer ${API_TOKEN}`;
    headers['Content-Type']='application/json';
    let payload;
    try { payload=JSON.parse(await readBody(req)); } catch(e) { return json(res,e.status||400,{error:e.status?e.message:'JSON invalide'}); }
    if (!validScan(payload)) return json(res,400,{error:'Scan incomplet ou format invalide'});
    // Adaptateur unique : modifier ici si ScannedBox.fromJson attend un autre nom de champ.
    const {raw,gtin,serial,lot,expiration}=payload;
    if(payload.name!==undefined){
      if(typeof payload.name!=='string'||!payload.name.trim()||payload.name.trim().length>120||/[\x00-\x1f]/.test(payload.name)) return json(res,400,{error:'Nom du médicament invalide (1 à 120 caractères)'});
      nameEntry={gtin,name:payload.name.trim()};
    }
    const expiryField=process.env.SMARTSTOCK_SCAN_EXPIRATION_FIELD || 'expiration';
    body=JSON.stringify({raw,gtin,serial,lot,[expiryField]:expiration});
  }
  const dest=new URL(isScan?'/api/scans':url.pathname,TARGET);
  if (!isScan && url.pathname==='/api/expirations') dest.search=url.search;
  try {
    const upstream=await fetch(dest,{method:req.method,headers,body,signal:AbortSignal.timeout(10000),redirect:'error'});
    const text=await upstream.text();
    if(isScan && upstream.status===202 && nameEntry){
      let accepted=false; try{accepted=JSON.parse(text).accepted===true;}catch{}
      if(accepted){
        try{await saveName(nameEntry.gtin,nameEntry.name);}
        catch(e){console.error('Catalogue de noms :',e.message);return json(res,202,{accepted:true,nameSaved:false,warning:'Scan accepté, mais nom non enregistré. Ne pas rescanner sans vérifier le stock.'});}
        return json(res,202,{accepted:true,nameSaved:true});
      }
    }
    res.writeHead(upstream.status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(text);
  } catch(e) { json(res,502,{error:`Backend Scala inaccessible (${TARGET.origin}). Vérifier sbt et SMARTSTOCK_API_PORT.`,detail:e.cause?.code||e.name}); }
}
/**
 * Routes API requests and streams browser assets with security headers.
 * @param {import("node:http").IncomingMessage} req - Incoming Web request.
 * @param {import("node:http").ServerResponse} res - Response to write.
 * @returns {Promise<void>} Resolves after handling the request or starting the file stream.
 */
async function handler(req,res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Permissions-Policy','camera=(self), microphone=()');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/')) return await api(req,res,url);
    if(req.method!=='GET' && req.method!=='HEAD') return json(res,405,{error:'Méthode non autorisée'});
    let filename;
    if(url.pathname==='/vendor/html5-qrcode.min.js') {
      filename=path.join(ROOT,'vendor','html5-qrcode.min.js');
    } else {
      const p=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
      filename=path.resolve(PUBLIC,'.'+p);
      if(!filename.startsWith(PUBLIC+path.sep)) return json(res,404,{error:'Fichier inconnu'});
    }
    const info=await stat(filename);
    if(!info.isFile()) return json(res,404,{error:'Fichier inconnu'});
    res.writeHead(200,{'Content-Type':TYPES[path.extname(filename)]||'application/octet-stream','Cache-Control':'no-cache','Content-Length':info.size});
    if(req.method==='HEAD') return res.end();
    createReadStream(filename).pipe(res);
  } catch(e) { if(!res.headersSent) json(res,e.code==='ENOENT'?404:500,{error:e.code==='ENOENT'?'Fichier introuvable':'Erreur serveur web'}); else res.end(); }
}
const server=SECURE?https.createServer({cert:await readFile(process.env.SMARTSTOCK_TLS_CERT),key:await readFile(process.env.SMARTSTOCK_TLS_KEY)},handler):http.createServer(handler);
server.listen(PORT,HOST,()=>{console.log(`SmartStock Web : ${SECURE?'https':'http'}://localhost:${PORT}`); console.log(`API Scala : ${TARGET.origin} (proxy serveur)`); if(!API_TOKEN) console.warn('Token serveur absent : lecture disponible, scan désactivé. Utiliser lancer-smartstock.ps1.'); console.log('Pour le téléphone : réseau privé de confiance uniquement, utiliser l’adresse IP du PC.');});
