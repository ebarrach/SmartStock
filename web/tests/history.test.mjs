import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateHistory,historySummary} from '../public/history.mjs';
const base={medicationId:'03661540001407',timestamp:'2026-12-14T12:00:00Z',batchId:'LOT123'};
test('Historique valide : quantités réelles distinctes du nombre de mouvements',()=>{
 const data={total:2,items:[{...base,quantity:3,movementType:'ADD'},{...base,quantity:2,movementType:'REMOVE'}]};
 assert.equal(validateHistory(data),data);
 assert.deepEqual(historySummary(data.items),{entries:3,exits:2,movements:2});
 assert.deepEqual(historySummary(validateHistory({total:0,items:[]}).items),{entries:0,exits:0,movements:0});
});
test('Refus des données invalides au lieu de présenter un faux historique',()=>{
 for(const data of [{}, {total:1,items:[]},{total:1,items:[{...base,quantity:1,movementType:'SCAN'}]},{total:1,items:[{...base,quantity:-1,movementType:'ADD'}]},{total:1,items:[{...base,quantity:1,movementType:'ADD',timestamp:'invalid'}]}]) assert.throws(()=>validateHistory(data));
});
