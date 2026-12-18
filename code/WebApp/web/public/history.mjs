// Contrat HTTP de SmartStockApi GET /api/history.
/**
 * Checks the Web API history envelope and every movement.
 * @param {unknown} data - Decoded history response.
 * @returns {{total: number, items: object[]}} The validated response.
 * @throws {Error} If the envelope or a movement violates the Web contract.
 */
export function validateHistory(data) {
  if (!data || !Array.isArray(data.items) || !Number.isInteger(data.total) || data.total !== data.items.length || data.items.some(m => !m || typeof m.medicationId !== 'string' || !Number.isSafeInteger(m.quantity) || m.quantity <= 0 || !['ADD','REMOVE'].includes(m.movementType) || typeof m.timestamp !== 'string' || !Number.isFinite(Date.parse(m.timestamp)) || !(m.batchId == null || typeof m.batchId === 'string'))) {
    throw Error('Format historique inattendu');
  }
  return data;
}
/**
 * Totals the number of units added and removed separately from the movement count.
 * @param {{movementType: string, quantity: number}[]} items - Validated history items.
 * @returns {{entries: number, exits: number, movements: number}} Unit totals and item count.
 */
export function historySummary(items) {
  return items.reduce((s,m) => {
    if(m.movementType === 'ADD') s.entries += m.quantity;
    if(m.movementType === 'REMOVE') s.exits += m.quantity;
    s.movements++;
    return s;
  }, {entries:0, exits:0, movements:0});
}
