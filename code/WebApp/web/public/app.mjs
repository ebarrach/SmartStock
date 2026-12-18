import {inventoryRows} from './inventory.mjs';
import {parseGS1,validateScan} from './gs1.mjs';
import {validateHistory,historySummary} from './history.mjs';
/**
 * Finds the first element matching a CSS selector.
 * @param {string} s - CSS selector to resolve.
 * @param {ParentNode} root - Scope for the lookup.
 * @returns {Element | null} The first match, or null.
 */
const $=(s,root=document)=>root.querySelector(s);
/**
 * Escapes a value for insertion into HTML markup.
 * @param {unknown} v - Value to convert to plain display text.
 * @returns {string} Text with HTML-sensitive characters escaped.
 */
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={shield:'<path d="m12 2 9 4v6c0 5-4 8-9 10-5-2-9-5-9-10V6l9-4Z"/><path d="M12 7v10M7 12h10"/>',dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',box:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v9l9 5 9-5V8M12 13v9"/>',scan:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M3 12h18"/><rect x="7" y="6" width="3" height="3"/><rect x="14" y="15" width="3" height="3"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',layers:'<path d="m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/>',thermo:'<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0ZM12 10v7"/><circle cx="12" cy="18" r="1"/>',drop:'<path d="M12 3c3 5 8 9 8 13a8 8 0 0 1-16 0c0-4 5-8 8-13Z"/>',scale:'<path d="M12 3v18M6 21h12M3 7h18M5 7l-4 8h8L5 7Zm14 0-4 8h8l-4-8Z"/>',door:'<path d="M4 21h16M6 21V3h12v18M15 12h.01"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',chart:'<path d="M3 3v18h18M7 16v-4m5 4V8m5 8V5"/>',warn:'<path d="M12 3 2 21h20L12 3ZM12 9v5m0 3h.01"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5M6 9a7 7 0 0 1 12-2l2 5M4 12l2 5a7 7 0 0 0 12-2"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',check:'<path d="m5 12 4 4L19 6"/>',cart:'<path d="M2 3h3l3 13h11l3-9H6M10 21h.01m7 0h.01"/>',camera:'<rect x="3" y="6" width="18" height="14" rx="2"/><path d="m8 6 2-3h4l2 3"/><circle cx="12" cy="13" r="4"/>',upload:'<path d="M12 16V3m-5 5 5-5 5 5M3 16v5h18v-5"/>',close:'<path d="m5 5 14 14M19 5 5 19"/>',link:'<path d="M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2"/>'};
/**
 * Renders a decorative icon from the built-in catalog.
 * @param {string} n - Catalog key, with the box icon as fallback.
 * @returns {string} Accessible-hidden SVG markup.
 */
const icon=n=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${icons[n]||icons.box}</svg>`;
const pages=[['dashboard','Dashboard','dashboard'],['inventory','Inventaire','box'],['scan','Scan DataMatrix','scan'],['alerts','Alertes','bell'],['expirations','Expirations','calendar'],['history','Historique','clock'],['settings','Infrastructure','layers']];
const labels={temperature:'Température',humidity:'Humidité',door:'Porte',weight:'Poids'};
const sub={dashboard:'Vue d’ensemble de votre armoire médicale intelligente',inventory:'Quantités réelles par lot',scan:'Scanner, vérifier et transmettre une boîte à SmartStock',alerts:'Surveillance des anomalies signalées par Scala/Akka',expirations:'Lots signalés à l’approche de leur date limite',history:'Entrées et sorties de médicaments confirmées par Scala',settings:'Connexion à votre backend et configuration du scanner'};
const routes=['/api/sensors','/api/health','/api/inventory','/api/history','/api/alerts','/api/expirations?days=30','/api/alerts/temperature','/api/alerts/humidity','/api/alerts/door'];
const S={page:'dashboard',online:null,health:null,stock:null,readings:null,alerts:null,exp:null,allExp:null,names:{},errors:{},last:null,busy:false,days:30,filter:'all',search:'',product:'',appointments:25,units:1,plan:[],movements:null,submittedScans:[],scan:{raw:'',gtin:'',serial:'',lot:'',expiration:'',name:''},scanMessage:'',scanKind:'',submitting:false,scanner:null,camera:false,decoder:null};
let pollTimer,toastTimer,loadPromise,scannerTransition=Promise.resolve(),scanEpoch=0;
const app=$('#app');
app.innerHTML=`<div class="app-shell"><aside class="sidebar" id="sidebar"><div class="brand"><div class="brand-icon">${icon('shield')}</div><div><b>SmartStock</b><small>ARMOIRE MÉDICALE<br>INTELLIGENTE</small></div></div><nav class="nav" aria-label="Navigation principale">${pages.map(([id,label,i])=>`<button data-nav="${id}" title="${label}">${icon(i)}<span class="nav-label">${label}</span>${id==='alerts'?'<span class="badge-num" id="nav-count">—</span>':''}</button>`).join('')}</nav><div class="side-bottom"><div class="cabinet" aria-hidden="true"></div><div class="cabinet-status"><span class="dot" id="side-dot"></span><div><b>Armoire A-01</b><small id="side-status">Connexion…</small></div></div><div class="side-caption">SMARTSTOCK / INTERFACE WEB</div></div></aside><div class="mobile-overlay" id="overlay"></div><main class="main"><header class="header"><button class="icon-btn menu-toggle" id="menu" aria-label="Ouvrir le menu">${icon('menu')}</button><div class="header-title"><h1 id="page-title">Dashboard</h1><p id="page-sub"></p></div><div class="header-actions"><span class="cabinet-select">${icon('door')} Armoire A-01</span><span class="connection" id="connection"><span class="dot"></span><span id="conn-text">Connexion…</span></span><button class="icon-btn" data-nav="alerts" aria-label="Voir les alertes">${icon('bell')}</button><div class="avatar">SS</div></div></header><div class="content"><div class="status-line"><span id="updated">En attente de l’API</span><button class="link-button" id="refresh">${icon('refresh')} Actualiser</button></div><div id="global-error" class="notice error" role="status" hidden></div><div id="view"></div><footer class="footer"><span>SmartStock • Prototype connecté</span><span>Actualisation automatique · 5 s</span></footer></div></main></div><div id="toast" class="toast" role="status" hidden></div>`;
const view=$('#view');
/**
 * Shows a temporary message and restarts its dismissal timer.
 * @param {string} msg - Text to display in the toast.
 */
function toast(msg){const el=$('#toast');el.textContent=msg;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4500);}
/**
 * Renders a card heading with an optional action and alert style.
 * @param {string} title - Header text.
 * @param {string} subtitle - Optional secondary text.
 * @param {string} i - Icon catalog key.
 * @param {string} action - Trusted HTML for the adjacent action.
 * @param {boolean} red - Whether to use the alert style.
 * @returns {string} Card heading markup.
 */
function head(title,subtitle,i='box',action='',red=false){return `<div class="card-heading ${red?'red':''}"><div class="heading-main">${icon(i)}<div><h2>${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div></div>${action}</div>`;}
/**
 * Renders a compact status label.
 * @param {string} t - Label to display.
 * @param {string} cls - Trusted style class.
 * @returns {string} Status label markup.
 */
function pill(t,cls=''){return `<span class="pill ${cls}">${esc(t)}</span>`;}
/**
 * Renders the empty or unavailable state for a card.
 * @param {string} t - Message describing the state.
 * @param {string} i - Icon catalog key.
 * @returns {string} Empty-state markup.
 */
function empty(t,i='box'){return `<div class="empty">${icon(i)}${esc(t)}</div>`;}
/**
 * Formats a numeric value for the French Belgian locale.
 * @param {number | string} n - Value to format.
 * @returns {string} Number text with at most two fractional digits.
 */
function fmt(n){return Number(n).toLocaleString('fr-BE',{maximumFractionDigits:2});}
// Conversion du poids RAW en kg
const CALIBRATION_FACTOR = 121130 /1.85;

let poidsInitialRaw = null;
let dernierPoidsKg = 0;

/**
 * Updates the displayed weight using the first valid reading as the zero reference.
 * @param {unknown} raw - Raw reading supplied by the backend.
 * @returns {number} Display weight in kilograms, or the last value when the reading is invalid.
 */
function convertirPoidsKg(raw) {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        return dernierPoidsKg;
    }

    if (poidsInitialRaw === null) {
        poidsInitialRaw = raw;
        console.log("Référence zéro :", poidsInitialRaw);
        return 0;
    }

    dernierPoidsKg = Math.max(0, (raw - poidsInitialRaw) / CALIBRATION_FACTOR);

    return dernierPoidsKg;
}
/**
 * Formats an ISO calendar date without a local time-zone shift.
 * @param {string | null} s - ISO date from the API.
 * @returns {string} Localized date, original invalid value or an em dash.
 */
function displayDate(s){if(!s)return '—';const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.valueOf())?d.toLocaleDateString('fr-BE',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}):s;}
/**
 * Computes the signed number of calendar days until expiry.
 * @param {string | null} d - ISO expiration date.
 * @returns {number | null} Days remaining, or null when the date is unavailable or invalid.
 */
function daysLeft(d){if(!d)return null;const t=new Date(d+'T00:00:00Z');if(!Number.isFinite(t.valueOf()))return null;const now=new Date();return Math.round((t-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000);}
/**
 * Renders the expiration status for a lot.
 * @param {string | null} d - ISO expiration date.
 * @returns {string} Label markup for unknown, expired, near-expiry or later dates.
 */
function expiryStatus(d){const n=daysLeft(d);return n===null?pill('Non disponible'):n<0?pill('Périmé','red'):n<=30?pill(`J−${n}`,'amber'):pill('> 30 jours','green');}
/**
 * Fetches JSON from the Web proxy with a twelve-second timeout.
 * @param {string} path - Path relative to the browser's origin.
 * @param {RequestInit} opts - Optional headers, method and body.
 * @returns {Promise<unknown>} Successful JSON response.
 * @throws If the request fails, returns an HTTP error or supplies invalid JSON.
 */
async function request(path,opts={}){const res=await fetch(path,{...opts,headers:{Accept:'application/json',...opts.headers},signal:AbortSignal.timeout(12000)});let j;try{j=await res.json();}catch{throw Error(`Réponse non JSON (HTTP ${res.status})`);}if(!res.ok)throw Error(j.error||`HTTP ${res.status}`);return j;}
/**
 * Refreshes dashboard data, records per-endpoint failures and schedules the next poll.
 * @returns {Promise<void>} The current refresh, shared by overlapping calls.
 */
async function refresh(){if(loadPromise)return loadPromise;S.busy=true;$('#refresh').disabled=true;const wanted=S.days;loadPromise=(async()=>{const jobs=[['health','/api/health'],['stock','/api/inventory'],['alerts','/api/alerts'],['readings','/api/sensors'],['exp',`/api/expirations?days=${wanted}`],['allExp','/api/expirations?days=3650'],['names','/api/medication-names'],['movements','/api/history']];const results=await Promise.allSettled(jobs.map(async([key,url])=>{const x=await request(url);if(key==='health'&&x.status!=='ok')throw Error('Réponse health inattendue');if(key==='stock'&&(!x.stock||typeof x.stock!=='object'||Array.isArray(x.stock)||Object.values(x.stock).some(v=>typeof v!=='number'||!Number.isFinite(v))))throw Error('Format inventaire inattendu');if(['alerts','exp','allExp'].includes(key)&&!Array.isArray(x.items))throw Error('Format items inattendu');if(key==='movements')return validateHistory(x);if(key==='names'){if(!x.names||typeof x.names!=='object'||Array.isArray(x.names))throw Error('Catalogue de noms invalide');return x.names;}return x;}));jobs.forEach(([key],i)=>{if(key==='exp'&&wanted!==S.days)return;const r=results[i];if(r.status==='fulfilled'){S[key]=r.value;if(key==='readings')convertirPoidsKg(r.value?.weight);delete S.errors[key];}else{if(key!=='names')S[key]=null;S.errors[key]=r.reason.message;}});S.online=!!S.health;S.last=new Date();updateHeader();if(S.page!=='scan')render();})().finally(()=>{S.busy=false;loadPromise=null;$('#refresh').disabled=false;clearTimeout(pollTimer);pollTimer=setTimeout(refresh,1000);});return loadPromise;}
/**
 * Updates the connection indicator, alert count, refresh time and error summary.
 */
function updateHeader(){const cls=S.online===null?'':S.online?'online':'offline';$('#connection').className='connection '+cls;$('#connection .dot').className='dot '+cls;$('#side-dot').className='dot '+cls;$('#conn-text').textContent=S.online===null?'Connexion…':S.online?'API en ligne':'API hors ligne';$('#side-status').textContent=S.online===null?'Connexion…':S.online?'API accessible':'API inaccessible';$('#nav-count').textContent=S.alerts?S.alerts.items.length:'—';$('#updated').textContent=S.last?`Dernier contrôle : ${S.last.toLocaleTimeString('fr-BE')}`:'En attente de l’API';const msg=Object.entries(S.errors).filter(([k])=>k!=='allExp').map(([k,v])=>`${({health:'Connexion',stock:'Inventaire',alerts:'Alertes',exp:'Expirations',names:'Noms des médicaments',movements:'Historique'})[k]||k} : ${v}`);const e=$('#global-error');e.hidden=!msg.length;e.textContent=msg.join(' • ');}
/**
 * Combines the latest API stock and lot data with names and scan metadata.
 * @returns {ReturnType<typeof inventoryRows>} Rows for inventory and dashboard views.
 */
function rows(){return inventoryRows(S.stock?.stock,S.allExp?.items||S.exp?.items||[],S.names,S.movements?.items||[],S.submittedScans);}
/**
 * Renders the current inventory table or the corresponding empty state.
 * @param {ReturnType<typeof inventoryRows>} list - Records to display.
 * @param {boolean} mini - Whether this is the compact dashboard table.
 * @returns {string} Inventory markup.
 */
function inventoryTable(list,mini=false){if(!S.stock)return empty('Inventaire non disponible. Vérifiez la connexion à l’API.');if(!list.length)return empty(S.search&&!mini?'Aucun lot correspondant.':'Aucun lot enregistré. Utilisez le scanner DataMatrix.');return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Médicament / GTIN</th><th>Lot</th><th>Quantité</th><th>Expiration</th><th>État</th></tr></thead><tbody>${list.map(r=>`<tr><td><span class="batch-label">${icon('box')}<span>${esc(r.name||r.gtin||r.id)}${r.name?`<small class="medicine-gtin">${esc(r.gtin||r.id)}</small>`:''}</span></span></td><td>${esc(r.lot||(r.multipleLots?'Plusieurs lots':'—'))}</td><td><b>${fmt(r.q)}</b> unités</td><td>${esc(displayDate(r.expiry))}</td><td>${r.q===0?pill('Stock vide','red'):r.expiry?expiryStatus(r.expiry):pill('En stock','green')}</td></tr>`).join('')}</tbody></table></div>`;}
/**
 * Renders filtered sensor alerts with measurement values when available.
 * @param {object[]} list - Alert records returned by Scala.
 * @returns {string} Alert list or empty-state markup.
 */
function alertItems(list){if(!S.alerts)return empty('Alertes non disponibles.','bell');if(!list.length)return empty('Aucune alerte retournée par le backend.','check');return `<div class="alert-list">${list.map(a=>`<div class="alert-item"><div class="alert-icon red">${icon(a.sensor==='temperature'?'thermo':a.sensor==='humidity'?'drop':a.sensor==='door'?'door':'warn')}</div><div><b>${esc(labels[a.sensor]||a.sensor||'Capteur')}</b><p>${esc(a.message||'Alerte signalée')}</p></div>${typeof a.value==='number'?pill(fmt(a.value)+(a.sensor==='temperature'?' °C':a.sensor==='humidity'?' %':''),'red'):pill('Alerte','red')}</div>`).join('')}</div>`;}
/**
 * Renders a dashboard measurement and its associated alert count.
 * @param {string} sensor - Key used to read the sensor value and its alerts.
 * @param {string} title - Visible metric name.
 * @param {string} i - Icon catalog key.
 * @param {string} c - Trusted color class.
 * @param {string} unit - Unit displayed with numeric readings.
 * @returns {string} Metric card markup.
 */
function metric(sensor,title,i,c,unit=''){const a=S.alerts?.items.filter(x=>x.sensor===sensor)||[];const value=S.readings?.[sensor];const known=typeof value==='number'||(sensor==='door'&&['open','closed'].includes(value));const val=sensor==='weight'?`${convertirPoidsKg(value).toLocaleString('fr-BE',{minimumFractionDigits:3,maximumFractionDigits:3})} <small>kg</small>`:typeof value==='number'?`${fmt(value)} <small>${unit}</small>`:sensor==='door'&&known?(value==='open'?'Ouverte':'Fermée'):'—';const label=a.length?'Anomalie signalée par le backend':!known?'En attente de mesure':sensor==='weight'?'Dernier poids reçu (référence zéro)':sensor==='door'?'Dernier état reçu': 'Dernière mesure reçue';return `<article class="card kpi"><div class="kpi-head"><span class="metric-icon ${c}">${icon(i)}</span>${title}</div><div class="metric-value">${val}</div><div class="kpi-meta">${label}</div><div class="kpi-footer">${a.length?pill(`${a.length} alerte(s)`,'red'):!known||!S.alerts?pill('Indisponible'):sensor==='weight'?pill('Poids converti'):pill('Pas d’alerte signalée','green')}</div></article>`;}
/**
 * Renders bars for the five highest stock quantities.
 * @param {ReturnType<typeof inventoryRows>} list - Inventory rows supplying quantities.
 * @returns {string} Chart or empty-state markup.
 */
function chart(list){if(!S.stock)return empty('Données indisponibles.','chart');if(!list.length)return empty('Aucune quantité à afficher.','chart');const top=[...list].sort((a,b)=>b.q-a.q).slice(0,5),max=Math.max(1,...top.map(x=>x.q));return `<div class="chart-bars">${top.map(r=>`<div class="bar-row"><span class="bar-label" title="${esc(r.id)}">${esc(r.name||r.lot||r.id)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(0,Math.min(100,r.q/max*100))}%"></div></div><b>${fmt(r.q)}</b></div>`).join('')}</div><p class="muted">Quantités actuelles · pas un historique de consommation.</p>`;}
/**
 * Renders the dashboard status rows for temperature, humidity and door sensors.
 * @returns {string} Sensor summary markup.
 */
function sensors(){return `<div class="sensor-lines">${[['temperature','Température','thermo',''],['humidity','Humidité','drop','blue'],['door','Porte','door','amber']].map(([key,title,i,c])=>{const a=S.alerts?.items.filter(x=>x.sensor===key);return `<div class="sensor-line"><span class="metric-icon ${c}">${icon(i)}</span><div><b>${title}</b><small>${a?`${a.length} alerte(s) signalée(s)`:'Non disponible'}</small></div>${!a?pill('—'):a.length?pill('Alerte','red'):pill('Aucune alerte','green')}</div>`;}).join('')}</div><p class="muted" style="margin-top:12px">Les mesures instantanées sont disponibles sur le dashboard.</p>`;}
/**
 * Renders the appointment estimate form and sets a default selected lot when available.
 * @param {ReturnType<typeof inventoryRows>} list - Lots offered by the selector.
 * @returns {string} Planning card markup.
 */
function planBox(list){const selected=list.find(x=>x.id===S.product)||list[0];if(selected)S.product=selected.id;return `<article class="card">${head('Sélection de produit – Rendez-vous estimés','Estimez les besoins selon les soins prévus.','calendar')}<div class="field"><label for="product">Lot / produit</label><select id="product" ${!list.length?'disabled':''}>${list.length?list.map(r=>`<option value="${esc(r.id)}" ${r.id===S.product?'selected':''}>${esc(`${r.name||r.gtin||r.id} · Lot : ${r.lot||(r.multipleLots?'plusieurs':'—')} · Exp. : ${displayDate(r.expiry)}`)}</option>`).join(''):'<option>Aucun lot disponible</option>'}</select><div id="selected-product-details" class="muted" style="margin-top:8px;overflow-wrap:anywhere"></div></div><div class="two-cols"><div class="field"><label for="appointments">Rendez-vous estimés</label><input id="appointments" type="number" min="0" max="100000" step="1" value="${S.appointments}"></div><div class="field"><label for="units">Unités / rendez-vous</label><input id="units" type="number" min="1" max="10000" step="1" value="${S.units}"></div></div><div class="estimate">${icon('chart')}<div><span>Besoins estimés</span><b id="need">—</b><small id="need-detail">—</small></div></div><button class="primary full" id="add-plan" ${selected?'':'disabled'}>${icon('cart')} Ajouter à la liste de réapprovisionnement</button><div id="plan-list"></div><p class="muted" style="margin-top:9px">Estimation et liste locales, sans modification du stock.</p></article>`;}
/**
 * Updates the selected lot details and estimated need from appointment and unit counts.
 */
function updatePlan(){if(!$('#need'))return;const r=rows().find(x=>x.id===S.product);const details=$('#selected-product-details');if(details)details.textContent=r?`GTIN : ${r.gtin||r.id} · Lot : ${r.lot||(r.multipleLots?'Plusieurs lots':'Non disponible')} · Expiration : ${displayDate(r.expiry)}`:'';const need=S.appointments*S.units;$('#need').textContent=fmt(need)+' unités';$('#need-detail').textContent=r?`Stock : ${fmt(r.q)} · manque estimé : ${fmt(Math.max(0,need-r.q))} unité(s)`:'Stock indisponible';$('#plan-list').innerHTML=S.plan.length?`<div class="divider"></div><div class="muted"><b>Liste de session</b></div>${S.plan.map((p,i)=>`<div class="history-item"><div><b>${esc(rows().find(r=>r.id===p.id)?.name||p.id)}</b><p>${fmt(p.short)} unité(s) à prévoir</p></div><button class="link-button" data-remove-plan="${i}" aria-label="Retirer">${icon('close')}</button></div>`).join('')}`:'';}
/**
 * Displays sensor, inventory, alert and planning summaries for the current refresh.
 */
function renderDashboard(){const list=rows();view.innerHTML=`<div class="kpis">${metric('temperature','Température','thermo','','°C')}${metric('humidity','Humidité','drop','blue','%')}${metric('weight','Poids','scale','purple','kg')}${metric('door','Porte','door','amber')}</div><div class="main-grid"><article class="card">${head('Inventaire',S.stock?`${list.length} lots référencés · ${fmt(list.reduce((s,r)=>s+r.q,0))} unités`:'Données du backend','box',`<button class="btn-outline" data-nav="inventory">${icon('arrow')} Gérer l’inventaire</button>`)}${inventoryTable(list.slice(0,6),true)}</article>${planBox(list)}</div><div class="lower-grid"><article class="card">${head('Répartition du stock','Les 5 lots les plus fournis','chart')}${chart(list)}</article><article class="card">${head('Surveillance des capteurs','État des alertes disponibles','thermo')}${sensors()}</article><article class="card">${head(`Alertes${S.alerts?' ('+S.alerts.items.length+')':''}`,'Signalements du backend','warn',`<button class="link-button" data-nav="alerts">Tout voir ${icon('arrow')}</button>`,true)}${alertItems(S.alerts?.items.slice(0,4)||[])}</article></div>`;updatePlan();}
/**
 * Displays inventory rows matching the current name, identifier, GTIN or lot search.
 */
function renderInventory(){const q=S.search.toLowerCase();const list=rows().filter(r=>`${r.name} ${r.id} ${r.gtin} ${r.lot}`.toLowerCase().includes(q));view.innerHTML=`<div class="page-title"><div><h2>Stock par lot</h2><p>Inventaire provenant directement de SmartStock.</p></div><button class="primary green" data-nav="scan">${icon('scan')} Scanner</button></div><article class="card"><div class="toolbar"><input class="search-input" id="inventory-search" type="search" placeholder="Rechercher nom, GTIN ou lot…" aria-label="Rechercher nom, GTIN ou lot" value="${esc(S.search)}"><span class="muted">${list.length} lot(s)</span></div><div id="inventory-table">${inventoryTable(list)}</div><p class="muted" style="margin-top:12px">Les dates et GTIN sont rapprochés avec les résultats de l’API expirations. Un tiret indique une donnée non retournée.</p></article>`;}
/**
 * Displays the active alerts and the current sensor filter.
 */
function renderAlerts(){const list=S.alerts?.items.filter(a=>S.filter==='all'||a.sensor===S.filter)||[];view.innerHTML=`<article class="card">${head('Alertes actives',S.alerts?`${S.alerts.items.length} signalement(s)`:'Données non disponibles','warn','',true)}<div class="tabs">${[['all','Toutes'],['temperature','Température'],['humidity','Humidité'],['door','Porte'],['weight','Poids']].map(([k,l])=>`<button class="tab ${S.filter===k?'active':''}" data-filter="${k}">${l}</button>`).join('')}</div>${alertItems(list)}</article>`;}
/**
 * Displays lots approaching expiration for the selected time horizon.
 */
function renderExp(){const items=S.exp?.items||[];view.innerHTML=`<article class="card">${head('Dates d’expiration','Interrogation de /api/expirations','calendar')}<div class="toolbar"><label for="days" class="field-label">Horizon</label><select class="search-input" id="days">${[7,15,30,60,90,365,3650].map(n=>`<option value="${n}" ${S.days===n?'selected':''}>${n===3650?'10 ans':n+' jours'}</option>`).join('')}</select><span class="muted">${S.exp?items.length+' lot(s) signalé(s)':'Non disponible'}</span></div>${!S.exp?empty('Dates d’expiration indisponibles.','calendar'):!items.length?empty('Aucun lot retourné pour cet horizon.','calendar'):`<div class="table-wrap"><table class="data-table"><thead><tr><th>Médicament / GTIN</th><th>Lot</th><th>Quantité</th><th>Expiration</th><th>Délai</th></tr></thead><tbody>${items.map(b=>`<tr><td>${esc(S.names[b.gtin]||b.gtin)}${S.names[b.gtin]?`<small class="medicine-gtin">${esc(b.gtin)}</small>`:''}</td><td>${esc(b.batchId)}</td><td>${esc(b.quantity)}</td><td>${esc(displayDate(b.expiration))}</td><td>${expiryStatus(b.expiration)}</td></tr>`).join('')}</tbody></table></div>`}</article>`;}
/**
 * Displays the live-camera, image and manual scan controls with the current draft.
 */
function renderScan(){view.innerHTML=`<div class="scanner-grid"><article class="card">${head('Scanner DataMatrix / QR','Caméra du téléphone ou du PC, photo ou code brut.','scan')}<div class="camera-box"><div id="camera-placeholder" class="camera-placeholder"><div class="scan-target">${icon('scan')}</div><b>Placez le code dans le cadre</b><small>GS1 DataMatrix · QR</small></div><div id="reader" hidden></div></div><div class="camera-actions"><button class="primary green" id="start-camera">${icon('camera')} Activer la caméra</button><button class="secondary" id="stop-camera" hidden>${icon('close')} Arrêter</button><button class="secondary" id="file-btn">${icon('upload')} Photo / image</button><input id="scan-file" type="file" accept="image/*" capture="environment" hidden></div><div class="notice info" id="camera-tip">${window.isSecureContext?'Caméra : autorisez l’accès lorsque le navigateur le demande.':'Connexion HTTP sur réseau local : utilisez « Photo / image » ou configurez HTTPS pour la caméra en direct.'}</div><div class="field"><label for="raw">Code brut GS1</label><textarea id="raw" placeholder="(01)03661540001407(17)271231(10)LOT123(21)SER456">${esc(S.scan.raw)}</textarea></div><button class="secondary full" id="parse">${icon('scan')} Analyser le code</button></article><article class="card">${head('Vérifier et confirmer','Une seule transmission vers le gestionnaire de stock Scala.','box')}<div class="field"><label for="gtin">GTIN (14 chiffres)</label><input id="gtin" inputmode="numeric" maxlength="14" value="${esc(S.scan.gtin)}" autocomplete="off"></div><div class="field"><label for="name">Nom du médicament *</label><input id="name" maxlength="120" value="${esc(S.scan.name)}" placeholder="Ex. Paracétamol 500 mg" autocomplete="off" required><small class="muted">Mémorisé par GTIN pour les prochains scans.</small></div><div class="two-cols"><div class="field"><label for="serial">Numéro de série</label><input id="serial" maxlength="20" value="${esc(S.scan.serial)}" autocomplete="off"></div><div class="field"><label for="lot">Numéro de lot</label><input id="lot" maxlength="20" value="${esc(S.scan.lot)}" autocomplete="off"></div></div><div class="field"><label for="expiration">Date d’expiration</label><input type="date" id="expiration" value="${esc(S.scan.expiration)}"></div><div class="divider"></div><label class="check-line"><input type="checkbox" id="confirmed"> J’ai vérifié le nom, le GTIN, la série, le lot et l’expiration.</label><div class="scan-state ${esc(S.scanKind)}" id="scan-status" role="status">${esc(S.scanMessage)}</div><div class="row-actions"><button class="primary green" id="send-scan" ${S.submitting?'disabled':''}>${icon('check')} Confirmer le scan</button><button class="secondary" id="reset-scan">${icon('refresh')} Nouveau scan</button></div><div class="notice info" style="margin:14px 0 0">HTTP 202 signifie que Scala a accepté le message. L’inventaire est actualisé ensuite ; l’ajout effectif dépend de la logique métier Akka.</div></article></div>`;}
/**
 * Displays the Web agent's movement history with local dates and available product names.
 */
function renderHistory(){
  const data=S.movements;
  const items=data?.items||[];
  const totals=historySummary(items);
  /**
   * Renders one movement-history summary card.
   * @param {string} label - Summary label.
   * @param {number} value - Count or quantity to show.
   * @param {string} cls - Trusted style class.
   * @returns {string} HTML for the metric card.
   */
  const stat=(label,value,cls)=>`<article class="card kpi history-kpi"><div class="kpi-head">${esc(label)}</div><div class="metric-value ${cls}">${data?fmt(value):'—'}</div></article>`;
  const error=S.errors.movements;
  const content=!data?empty(error?'Historique indisponible : '+error:'Chargement de l’historique…','clock'):!items.length?empty('Aucun mouvement de stock enregistré depuis le démarrage de Scala.','clock'):`<div class="table-wrap"><table class="data-table"><thead><tr><th>Date / heure</th><th>Médicament / GTIN</th><th>Lot</th><th>Mouvement</th><th>Quantité</th></tr></thead><tbody>${items.map(m=>{
    const gtin=m.medicationId;const name=S.names[gtin];const add=m.movementType==='ADD';
    const d=new Date(m.timestamp);
    return `<tr><td>${esc(d.toLocaleString('fr-BE'))}</td><td><b>${esc(name||gtin)}</b>${name?`<small class="medicine-gtin">${esc(gtin)}</small>`:''}</td><td>${esc(m.batchId||'—')}</td><td>${pill(add?'Entrée':'Sortie',add?'green':'red')}</td><td><b class="${add?'movement-add':'movement-remove'}">${add?'+':'−'}${fmt(m.quantity)}</b></td></tr>`;
  }).join('')}</tbody></table></div>`;
  view.innerHTML=`<div class="history-kpis">${stat('Unités entrées',totals.entries,'movement-add')}${stat('Unités sorties',totals.exits,'movement-remove')}${stat('Mouvements',totals.movements,'')}</div><article class="card">${head('Historique des mouvements','Données réelles · GET /api/history · actualisation automatique','clock')}${content}<p class="muted" style="margin-top:12px">Seuls les mouvements de stock acceptés sont affichés. Un scan transmis ne constitue pas nécessairement une entrée. L’historique actuel est conservé en mémoire côté Scala et se réinitialise à son redémarrage.</p></article>`;
}
/**
 * Displays API connectivity, scanner context and the Web hardware route information.
 */
function renderSettings(){view.innerHTML=`<div class="settings-grid"><article class="card">${head('Connexion au système','Même interface sur téléphone et PC','link')}<ul class="settings-list"><li><b>Application web :</b> ${esc(location.origin)}</li><li><b>API Scala :</b> ${S.online?pill('Accessible','green'):pill('Non confirmée','red')}</li><li><b>Scanner :</b> ${window.isSecureContext?pill('Contexte sécurisé','green'):pill('HTTP · photo ou saisie','amber')}</li><li>Les requêtes sont transmises par le serveur web vers l’API Scala configurée (par défaut port 18119). Aucun CORS ni changement de bind Scala nécessaire.</li><li>Le serveur web authentifie automatiquement les scans auprès de Scala. Aucun token à saisir. Réseau privé de confiance uniquement ; HTTPS recommandé sur téléphone.</li></ul></article><article class="card">${head('Routes disponibles','API Scala et adaptateur de scan intégré','layers')}<div class="route-list">${routes.map(r=>`<div class="route-line"><code>${esc(r)}</code><a class="pill blue" href="${esc(r)}" target="_blank" rel="noopener">GET</a></div>`).join('')}<div class="route-line"><code>/api/medication-names</code><a class="pill blue" href="/api/medication-names" target="_blank" rel="noopener">GET</a></div><div class="route-line"><code>/api/qrbot/scan → /api/scans</code>${pill('POST','green')}</div></div></article><article class="card">${head('Matériel','Architecture SmartStock','box')}<p>Phidget (température / humidité) et Arduino (poids / Reed) → Raspberry Pi / Mosquitto → Scala / Akka → SmartStock Web.</p><div class="divider"></div><p>Le navigateur décode le DataMatrix localement et transmet les champs au backend. L’application QRbot séparée n’est plus nécessaire pour ce parcours.</p></article></div>`;}
/**
 * Renders the current page and preserves active editing outside the scanner.
 */
function render(){const active=document.activeElement;const id=active?.id;const editing=active&&view.contains(active)&&['INPUT','TEXTAREA','SELECT'].includes(active.tagName);if(editing&&S.page!=='scan')return;switch(S.page){case'dashboard':renderDashboard();break;case'inventory':renderInventory();break;case'alerts':renderAlerts();break;case'expirations':renderExp();break;case'scan':renderScan();break;case'history':renderHistory();break;case'settings':renderSettings();break;}}
/**
 * Updates the active navigation item and its page heading.
 */
function setNav(){document.querySelectorAll('.nav button').forEach(b=>{b.classList.toggle('active',b.dataset.nav===S.page);b.setAttribute('aria-current',b.dataset.nav===S.page?'page':'false');});$('#page-title').textContent=pages.find(p=>p[0]===S.page)[1];$('#page-sub').textContent=sub[S.page];}
/**
 * Opens or collapses the mobile navigation and updates its expanded state.
 * @param {boolean} open - Whether to show the navigation overlay.
 */
function mobile(open){$('#sidebar').classList.toggle('open',open);$('#overlay').classList.toggle('open',open);$('#menu').setAttribute('aria-expanded',String(open));}
/**
 * Switches to a supported page and releases the camera when leaving the scanner.
 * @param {string} page - Destination key from the navigation catalog.
 */
async function navigate(page){if(!pages.some(p=>p[0]===page))return;if(S.page==='scan'&&page!==S.page)await stopScanner();S.page=page;mobile(false);setNav();document.activeElement?.blur();render();window.scrollTo({top:0});}
/**
 * Updates the stored scan status and its visible message.
 * @param {string} msg - Status text for the operator.
 * @param {string} kind - Trusted style class for the status.
 */
function setScanMessage(msg,kind=''){S.scanMessage=msg;S.scanKind=kind;const el=$('#scan-status');if(el){el.textContent=msg;el.className='scan-state '+kind;}}
/**
 * Copies visible scan form values into the draft before validation.
 * @returns {object} A shallow copy of the current scan draft.
 */
function readScan(){for(const k of ['raw','gtin','serial','lot','expiration','name'])if($('#'+k))S.scan[k]=$('#'+k).value;return {...S.scan};}
/**
 * Updates the scan draft and unchecks its confirmation after decoded values change.
 * @param {object} x - Decoded or manually supplied scan fields.
 */
function populate(x){S.scan={...x,name:x.name??S.names[x.gtin]??''};for(const k of ['raw','gtin','serial','lot','expiration','name'])if($('#'+k))$('#'+k).value=S.scan[k]||'';if($('#confirmed'))$('#confirmed').checked=false;}
/**
 * Decodes a raw GS1 payload and displays the result for manual confirmation.
 * @param {string} raw - Unmodified text produced by the scanner or pasted by the operator.
 */
function decode(raw){readScan();populate({raw,gtin:'',serial:'',lot:'',expiration:''});try{populate(parseGS1(raw));setScanMessage('Code lu. Vérifiez les champs avant de confirmer.','success');}catch(e){setScanMessage(e.message+' Vous pouvez corriger les champs manuellement.','error');}}
/**
 * Loads the decoder script once and allows a later retry after a load failure.
 * @throws If the script fails to load or exposes no decoder.
 */
async function ensureDecoder(){if(window.Html5Qrcode)return;if(!S.decoder)S.decoder=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/vendor/html5-qrcode.min.js';s.onload=()=>window.Html5Qrcode?resolve():reject(Error('Bibliothèque scanner indisponible.'));s.onerror=()=>reject(Error('Scanner non installé. Exécutez npm install.'));document.head.append(s);}).catch(e=>{S.decoder=null;throw e;});await S.decoder;}
/**
 * Stops the current decoder and returns the camera controls to their idle state.
 */
async function clearScanner(){const scanner=S.scanner;S.scanner=null;S.camera=false;if(scanner){try{if(scanner.isScanning)await scanner.stop();}catch{}try{await scanner.clear();}catch{}}if($('#reader'))$('#reader').hidden=true;if($('#camera-placeholder'))$('#camera-placeholder').hidden=false;if($('#start-camera'))$('#start-camera').hidden=false;if($('#stop-camera'))$('#stop-camera').hidden=true;}
/**
 * Invalidates earlier scans and queues camera cleanup behind pending transitions.
 * @returns {Promise<void>} Completion of queued cleanup.
 */
function stopScanner(){scanEpoch++;scannerTransition=scannerTransition.catch(()=>{}).then(clearScanner);return scannerTransition;}
/**
 * Creates a decoder configured for DataMatrix and QR symbols.
 * @returns {object} Decoder attached to the reader element.
 */
function createScanner(){return new window.Html5Qrcode('reader',{formatsToSupport:[window.Html5QrcodeSupportedFormats.DATA_MATRIX,window.Html5QrcodeSupportedFormats.QR_CODE],verbose:false});}
/**
 * Starts the rear-camera reader in a secure context and stops after the first current result.
 */
async function startCamera(){if(!window.isSecureContext){setScanMessage('Caméra en direct : HTTPS obligatoire sur téléphone. Utilisez Photo / image.','error');return;}const epoch=++scanEpoch;$('#start-camera').disabled=true;scannerTransition=scannerTransition.catch(()=>{}).then(async()=>{try{await clearScanner();await ensureDecoder();if(epoch!==scanEpoch||S.page!=='scan')return;$('#reader').hidden=false;$('#camera-placeholder').hidden=true;S.scanner=createScanner();let found=false;await S.scanner.start({facingMode:'environment'},{fps:8,qrbox:(w,h)=>{const side=Math.floor(Math.min(w,h)*.7);return {width:side,height:side};}},raw=>{if(found||epoch!==scanEpoch||S.page!=='scan')return;found=true;decode(raw);void stopScanner();},()=>{});if(epoch!==scanEpoch||S.page!=='scan'||found){await clearScanner();return;}S.camera=true;$('#start-camera').hidden=true;$('#stop-camera').hidden=false;setScanMessage('Caméra active. Cadrez le DataMatrix.');}catch(e){await clearScanner();if(epoch===scanEpoch&&S.page==='scan')setScanMessage(`Caméra indisponible : ${e.message||e}. Essayez une photo.`, 'error');}finally{if($('#start-camera'))$('#start-camera').disabled=false;}});return scannerTransition;}
/**
 * Decodes an image through the serialized scanner transition queue.
 * @param {File | undefined} file - User-selected image containing the code.
 */
async function scanFile(file){if(!file)return;const epoch=++scanEpoch;scannerTransition=scannerTransition.catch(()=>{}).then(async()=>{try{await clearScanner();await ensureDecoder();if(epoch!==scanEpoch||S.page!=='scan')return;$('#reader').hidden=false;$('#camera-placeholder').hidden=true;S.scanner=createScanner();const raw=await S.scanner.scanFile(file,true);if(epoch===scanEpoch&&S.page==='scan')decode(raw);}catch(e){if(epoch===scanEpoch&&S.page==='scan')setScanMessage(`Image non décodée : ${e.message||e}. Approchez le code ou saisissez-le.`, 'error');}finally{if($('#scan-file'))$('#scan-file').value='';}});return scannerTransition;}
/**
 * Validates and submits a confirmed scan, then refreshes inventory to show processing results.
 */
async function sendScan(){if(S.submitting)return;let payload;try{payload=validateScan(readScan());payload.name=payload.name.trim();if(!payload.name||payload.name.length>120)throw Error('Saisissez le nom du médicament (120 caractères maximum).');if(!$('#confirmed').checked)throw Error('Vérifiez les champs et cochez la confirmation.');}catch(e){setScanMessage(e.message,'error');return;}S.submitting=true;$('#send-scan').disabled=true;setScanMessage('Transmission en cours…');try{const result=await request('/api/qrbot/scan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(result.accepted!==true)throw Error('Le backend n’a pas confirmé la réception.');S.submittedScans.unshift({...payload,time:new Date().toISOString()});if(result.nameSaved===true)S.names[payload.gtin]=payload.name;setScanMessage(result.nameSaved===false?result.warning:'Scan accepté par Scala (HTTP 202). Consultez l’inventaire pour vérifier le traitement.',result.nameSaved===false?'error':'success');if($('#confirmed'))$('#confirmed').checked=false;toast('Scan transmis au gestionnaire SmartStock.');void refresh();}catch(e){setScanMessage(e.message+' — Si la réponse a été perdue, vérifiez l’inventaire avant de réessayer.','error');}finally{S.submitting=false;if($('#send-scan'))$('#send-scan').disabled=false;}}
app.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.nav){void navigate(b.dataset.nav);return;}if(b.dataset.filter){S.filter=b.dataset.filter;renderAlerts();return;}if(b.dataset.removePlan!==undefined){S.plan.splice(Number(b.dataset.removePlan),1);updatePlan();return;}switch(b.id){case'menu':mobile(!$('#sidebar').classList.contains('open'));break;case'refresh':void refresh();break;case'add-plan':{const r=rows().find(x=>x.id===S.product);if(!r)return;const short=Math.max(0,S.appointments*S.units-r.q);if(!short){toast('Le stock couvre les besoins estimés.');return;}S.plan=S.plan.filter(x=>x.id!==r.id);S.plan.push({id:r.id,short});updatePlan();toast('Besoin ajouté à la liste locale.');break;}case'parse':decode($('#raw').value);break;case'start-camera':void startCamera();break;case'stop-camera':void stopScanner();break;case'file-btn':$('#scan-file').click();break;case'send-scan':void sendScan();break;case'reset-scan':if(!S.submitting){populate({raw:'',gtin:'',serial:'',lot:'',expiration:''});setScanMessage('Prêt pour un nouveau scan.');void stopScanner();}break;}});
app.addEventListener('input',e=>{const el=e.target;if(el.id==='inventory-search'){S.search=el.value;const q=S.search.toLowerCase();$('#inventory-table').innerHTML=inventoryTable(rows().filter(r=>`${r.name} ${r.id} ${r.gtin} ${r.lot}`.toLowerCase().includes(q)));}if(el.id==='appointments'||el.id==='units'){const min=el.id==='units'?1:0;const max=el.id==='units'?10000:100000;S[el.id]=Math.max(min,Math.min(max,Math.floor(Number(el.value)||min)));updatePlan();}if(['raw','gtin','serial','lot','expiration','name'].includes(el.id)){S.scan[el.id]=el.value;if(el.id==='gtin'){S.scan.name=S.names[el.value]||'';if($('#name'))$('#name').value=S.scan.name;}if($('#confirmed'))$('#confirmed').checked=false;}});
app.addEventListener('change',e=>{const el=e.target;if(el.id==='product'){S.product=el.value;updatePlan();}if(el.id==='days'){S.days=Number(el.value);S.exp=null;el.blur();renderExp();void (async()=>{if(loadPromise)await loadPromise;await refresh();})();}if(el.id==='scan-file')void scanFile(el.files?.[0]);});
$('#overlay').addEventListener('click',()=>mobile(false));document.addEventListener('keydown',e=>{if(e.key==='Escape')mobile(false);});window.addEventListener('pagehide',()=>{clearTimeout(pollTimer);void stopScanner();});setNav();render();void refresh();
