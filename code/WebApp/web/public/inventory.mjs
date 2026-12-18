// Enrichit le stock sans modifier les quantités ni inventer de métadonnées.
export function inventoryRows(stock={}, batches=[], names={}, movements=[], scans=[]) {
  return Object.entries(stock).map(([id,q])=>{
    const gtinFromId=id.match(/^(\d{14})(?:-|$)/)?.[1];
    const exact=batches.filter(b=>String(b.batchId)===id || `${b.gtin}-${b.batchId}`===id);
    const gtin=gtinFromId || (exact.length===1 ? exact[0].gtin : '') || '';
    const matching=exact.length?exact:batches.filter(b=>b.gtin===gtin);
    const lotFromId=gtin && id.startsWith(gtin+'-')?id.slice(gtin.length+1):'';
    const relevant=lotFromId?matching.filter(b=>String(b.batchId)===lotFromId || String(b.batchId)===id):matching;
    const lotLabel=b=>String(b.batchId||'').replace(new RegExp('^'+gtin+'-'),'');
    const historyLots=[...new Set(movements.filter(m=>m.medicationId===gtin && m.batchId).map(m=>lotLabel(m)))];
    const scanLots=[...new Set(scans.filter(s=>s.gtin===gtin && s.lot).map(s=>s.lot))];
    const candidates=[...new Set([...relevant.map(lotLabel),...historyLots,...scanLots].filter(Boolean))];
    const lot=lotFromId || (candidates.length===1?candidates[0]:'');
    const dates=[...new Set([...relevant.filter(b=>lot && lotLabel(b)===lot).map(b=>b.expiration),...scans.filter(s=>s.gtin===gtin && s.lot===lot).map(s=>s.expiration)].filter(Boolean))];
    return {id,q,gtin,name:names[gtin]||'',lot,expiry:dates.length===1?dates[0]:'',multipleLots:!lot&&candidates.length>1};
  });
}
