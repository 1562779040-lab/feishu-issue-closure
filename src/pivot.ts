const EMPTY_MARKS = new Set(['', '/', '／', '-', '—', '无', 'N/A', 'NULL', 'NONE']);

/** 飞书 stringValue 会给出字符串，但多选/数组字段仍可能是数组或对象，这里统一成文本。 */
export function normalizeText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (Array.isArray(raw)) {
    return raw.map(item => normalizeText(item)).filter(Boolean).join(' / ');
  }
  if (typeof raw === 'object') {
    const record = raw as { text?: unknown; name?: unknown; value?: unknown };
    return normalizeText(record.text ?? record.name ?? record.value ?? '');
  }
  return String(raw).trim();
}

export function normalizeStatus(raw: unknown): string {
  const value = normalizeText(raw);
  return EMPTY_MARKS.has(value.toUpperCase()) || EMPTY_MARKS.has(value) ? '' : value;
}

export function formatRate(rate: number | null, decimals: 0 | 1 | 2): string {
  if (rate === null) return '—';
  return `${(rate * 100).toFixed(decimals)}%`;
}

export function formatCount(value: number): string {
  return String(value);
}
