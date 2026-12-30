// Offline, fail-closed commercial readiness gate. No network or payment calls.
export function readiness(record) {
  const reasons = [];
  if (!record || typeof record !== 'object') return {ready:false,reasons:['missing record']};
  for (const key of ['rightsVerified','providerApproved','fiscalApproved','manualApproval']) {
    if (record[key] !== true) reasons.push(key);
  }
  if (typeof record.id !== 'string' || !record.id.trim()) reasons.push('id');
  return {ready:reasons.length===0,reasons};
}
export function reviewCatalog(records) {
  if (!Array.isArray(records)) throw new TypeError('Expected array');
  const seen = new Set();
  return records.map(record => {
    const result = readiness(record);
    if (seen.has(record?.id)) result.reasons.push('duplicate id');
    seen.add(record?.id);
    return {id:record?.id ?? null, eligibleForManualReview:result.reasons.length===0, publish:false, payments:false, reasons:result.reasons};
  });
}
