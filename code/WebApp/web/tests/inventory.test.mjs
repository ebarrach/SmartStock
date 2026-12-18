import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inventoryRows} from '../public/inventory.mjs';
const g='05400886014538';
test('GTIN nu et catalogue',()=>assert.equal(inventoryRows({[g]:1},[],{[g]:'Silodyx'})[0].name,'Silodyx'));
test('rapprochement par GTIN',()=>{const r=inventoryRows({[g]:1},[{gtin:g,batchId:'A',expiration:'2027-01-01'}])[0];assert.equal(r.lot,'A');assert.equal(r.expiry,'2027-01-01');});
test('lots multiples non attribués arbitrairement',()=>{const r=inventoryRows({[g]:2},[{gtin:g,batchId:'A'},{gtin:g,batchId:'B'}])[0];assert.equal(r.multipleLots,true);assert.equal(r.expiry,'');});
