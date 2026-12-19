const BED_TYPE_KEYS = { SINGLE: 'single', 'SINGLE BED': 'single', DOUBLE: 'double', 'DOUBLE BED': 'double', QUEEN: 'queen', 'QUEEN BED': 'queen', KING: 'king', 'KING BED': 'king', TWIN: 'twin', 'TWIN BEDS': 'twin' };
export function bedTypeLabel(value, t) {
  const raw = String(value?.code || value?.name || value || '').trim();
  const key = BED_TYPE_KEYS[raw.toUpperCase()];
  if (!t) {
    const am = { single: 'ነጠላ አልጋ', double: 'ድርብ አልጋ', queen: 'ኩዊን አልጋ', king: 'ኪንግ አልጋ', twin: 'መንታ አልጋዎች' };
    return localStorage.getItem('getheva.language') === 'am' ? (am[key] || value?.name || value?.code || raw || 'የአልጋ አይነት') : ({ single: 'Single Bed', double: 'Double Bed', queen: 'Queen Bed', king: 'King Bed', twin: 'Twin Beds' }[key] || value?.name || value?.code || raw || 'Bed type');
  }
  return key ? t(`bedLabels.${key}`) : (value?.name || value?.code || raw || t('bedLabels.unknown'));
}
