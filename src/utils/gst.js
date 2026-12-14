export function isGstEnabled(settings) {
  if (!settings) return true;
  if (settings.gst_enabled === false || settings.gst_enabled === 'false') return false;
  return true;
}

export function getGstRate(settings) {
  const rate = Number(settings?.gst_rate ?? 18);
  return Number.isFinite(rate) && rate >= 0 ? rate : 18;
}

export function calcWithGst(baseAmount, gstEnabled = true, gstRate = 18) {
  const base = Number(baseAmount || 0);
  if (!gstEnabled) return Math.round(base);
  return Math.round(base * (1 + Number(gstRate) / 100));
}
