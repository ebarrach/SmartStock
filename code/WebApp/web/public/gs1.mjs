// Analyse les identifiants GS1 01 (GTIN), 17 (expiration), 10 (lot), 21 (série).
// Respecte FNC1/GS. Sans séparateur, ne devine jamais silencieusement les champs variables.
/**
 * Converts a GS1 expiration date to an ISO calendar date.
 * @param {string} s - Date in YYMMDD format; day zero means month end.
 * @returns {string} ISO date in YYYY-MM-DD format.
 * @throws {Error} If the month or day is invalid.
 */
export function expiryDate(s) {
  if(!/^\d{6}$/.test(s)) throw Error('Date GS1 attendue au format AAMMJJ.');
  const y=2000+Number(s.slice(0,2)), m=Number(s.slice(2,4)), d=Number(s.slice(4,6));
  if(m<1||m>12) throw Error('Mois GS1 invalide.');
  // GS1 autorise JJ=00 : dernier jour du mois, selon application.
  const last=new Date(Date.UTC(y,m,0)).getUTCDate();
  if(d>last) throw Error('Jour GS1 invalide.');
  return `${y}-${String(m).padStart(2,'0')}-${String(d||last).padStart(2,'0')}`;
}
/**
 * Extracts and validates the GTIN, lot, serial and expiration from a scan.
 * @param {string} input - Raw GS1 scan, with optional symbology prefix and separators.
 * @returns {{raw: string, gtin: string, serial: string, lot: string, expiration: string}} Decoded scan.
 * @throws {Error} If a required field is missing, invalid or ambiguous.
 */
export function parseGS1(input) {
  const raw=String(input||'').trim();
  let code=raw.replace(/^\](?:d2|Q3|C1)/i,'').replace(/<GS>|\[GS\]|\\u001[dD]/g,'\x1d').replace(/^\x1d+/,'');
  if(!code) throw Error('Code vide.');
  const fields={};
  /**
   * Adds a parsed GS1 value and rejects duplicate application identifiers.
   * @param {string} ai - Application identifier to store.
   * @param {string} v - Decoded GS1 field value.
   */
  function put(ai,v){ if(fields[ai]!==undefined) throw Error(`AI ${ai} en double.`); fields[ai]=v; }
  if(code.startsWith('(')) {
    const matches=[...code.matchAll(/\((\d{2,4})\)([^()]*)/g)];
    if(matches.map(m=>m[0]).join('')!==code) throw Error('Format GS1 entre parenthèses invalide.');
    for(const m of matches) {if(!['01','17','10','21'].includes(m[1])) throw Error(`AI ${m[1]} non pris en charge.`); put(m[1],m[2].replace(/\x1d$/,''));}
  } else {
    // Compatibilité avec l'ancien format de test 01-21-10-17 sans GS.
    // Si plusieurs frontières possibles existent, on exige une saisie manuelle.
    if(!code.includes('\x1d')) {
      const legacy=code.match(/^01(\d{14})21(.{3,42})17(\d{6})$/);
      if(legacy){
        const candidates=[];
        for(let i=1;i<=legacy[2].length-3;i++){
          if(legacy[2].slice(i,i+2)==='10'){
            const serial=legacy[2].slice(0,i),lot=legacy[2].slice(i+2);
            if(serial.length<=20&&lot.length<=20&&lot.length)candidates.push([serial,lot]);
          }
        }
        if(candidates.length===1){put('01',legacy[1]);put('21',candidates[0][0]);put('10',candidates[0][1]);put('17',legacy[3]);code='';}
        else if(candidates.length>1)throw Error('Code sans séparateurs ambigu : vérifier GTIN, série, lot et date manuellement.');
      }
    }
    while(code.length){
      if(code[0]==='\x1d'){code=code.slice(1);continue;}
      const ai=code.slice(0,2); code=code.slice(2);
      if(ai==='01'||ai==='17'){const n=ai==='01'?14:6;const v=code.slice(0,n);if(v.length!==n||!/^\d+$/.test(v))throw Error(`AI ${ai} invalide.`);put(ai,v);code=code.slice(n);}
      else if(ai==='10'||ai==='21'){const i=code.indexOf('\x1d');const v=i<0?code:code.slice(0,i);if(!v||v.length>20)throw Error(`AI ${ai} invalide ou séparateur FNC1 manquant.`);put(ai,v);code=i<0?'':code.slice(i+1);}
      else throw Error(`AI ${ai} non pris en charge.`);
    }
  }
  if(!/^\d{14}$/.test(fields['01']||'')||!fields['10']||!fields['21']||!fields['17']) throw Error('GTIN, série, lot et expiration requis. Vérifier les séparateurs GS1.');
  const result={raw,gtin:fields['01'],serial:fields['21'],lot:fields['10'],expiration:expiryDate(fields['17'])};
  validateScan(result); return result;
}
/**
 * Checks the required fields of a decoded or manually entered scan.
 * @param {{raw: string, gtin: string, serial: string, lot: string, expiration: string}} x - Scan fields to validate.
 * @returns {typeof x} The original validated scan.
 * @throws {Error} If identifiers or the ISO expiration date are invalid.
 */
export function validateScan(x) {
  if(!x.raw || !/^\d{14}$/.test(x.gtin)) throw Error('Le GTIN doit contenir 14 chiffres et le code brut doit être renseigné.');
  if(!x.serial||x.serial.length>20||!x.lot||x.lot.length>20||/[\x00-\x1f]/.test(x.serial+x.lot))throw Error('Série et lot requis (1 à 20 caractères).');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(x.expiration)) throw Error('Date d’expiration invalide.');
  const date=new Date(x.expiration+'T00:00:00Z');
  if(!Number.isFinite(date.valueOf())||date.toISOString().slice(0,10)!==x.expiration)throw Error('Date d’expiration invalide.');
  return x;
}
