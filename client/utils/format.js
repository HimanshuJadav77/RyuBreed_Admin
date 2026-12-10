export function formatDate(value, includeTimeOrFallback = false) {
  const includeTime = includeTimeOrFallback === true;
  const fallback = typeof includeTimeOrFallback === 'string' ? includeTimeOrFallback : '—';
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  if (includeTime) {
    return date.toLocaleString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(value, fallback = '—') {
  return formatDate(value, true) === '—' ? fallback : formatDate(value, true);
}

export function formatNumber(value) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('en-IN').format(num);
}

export function formatCurrency(value, currency = 'INR') {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '—';
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: String(currency || 'INR').toUpperCase(),
      maximumFractionDigits: num % 1 === 0 ? 0 : 2,
    }).format(num);
  } catch {
    return `${currency} ${formatNumber(num)}`;
  }
}

export function shortId(id, maxLength = 12) {
  if (!id) return '—';
  const str = String(id);
  if (str.length <= maxLength) return str;
  const head = Math.max(4, Math.floor((maxLength - 1) / 2));
  const tail = Math.max(3, maxLength - head - 1);
  return `${str.slice(0, head)}…${str.slice(-tail)}`;
}
