export const emptyCounters = () => ({ entries: [], selected: null });
export const MAX_GOAL = 1000000;
export const validGoal = value => value === null || (Number.isSafeInteger(value) && value > 0 && value <= MAX_GOAL);
export function parseGoal(text) {
  const clean = text.trim().replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
  if (!clean) return null;
  const value = /^\d+$/.test(clean) ? Number(clean) : NaN;
  if (!validGoal(value)) throw new Error('أدخل هدفًا من 1 إلى 1000000، أو اتركه فارغًا للعدّ الحر.');
  return value;
}
const preferences = item => ({ goal: validGoal(item?.goal) ? item.goal : null, favorite: item?.favorite === true });
export const orderedCounters = counters => [...counters.entries.filter(item => item.favorite), ...counters.entries.filter(item => !item.favorite)];
export function restoreCounters(saved) {
  const entries = [], seen = new Set();
  for (const item of Array.isArray(saved?.entries) ? saved.entries : []) {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id) || typeof item.text !== 'string' || !item.text.trim()) continue;
    seen.add(item.id);
    entries.push({ id: item.id, text: item.text.trim().slice(0, 1000), count: Number.isSafeInteger(item.count) && item.count >= 0 ? item.count : 0, ...preferences(item) });
  }
  return { entries, selected: entries.some(item => item.id === saved?.selected) ? saved.selected : entries[0]?.id ?? null };
}
export function addCounter(counters, id, text, options = {}) {
  const clean = text.trim().slice(0, 1000);
  if (!clean || !id || counters.entries.some(item => item.id === id)) return counters;
  return { entries: [...counters.entries, { id, text: clean, count: 0, ...preferences(options) }], selected: id };
}
export function changeCounter(counters, id, action) {
  if (!['increment', 'reset'].includes(action)) return counters;
  return { ...counters, entries: counters.entries.map(item => item.id !== id ? item : {
    ...item, count: action === 'reset' ? 0 : Math.min(Number.MAX_SAFE_INTEGER, item.count + 1),
  }) };
}
export function editCounter(counters, id, text, options = {}) {
  const clean = text.trim().slice(0, 1000);
  if (!clean) return counters;
  return { ...counters, entries: counters.entries.map(item => item.id === id ? { ...item, text: clean, ...preferences({ ...item, ...options }) } : item) };
}

export function toggleFavorite(counters, id) {
  return { ...counters, entries: counters.entries.map(item => item.id === id ? { ...item, favorite: !item.favorite } : item) };
}

// Reorder within the favorite or regular group, keeping favorites pinned first.
export function moveCounter(counters, id, step) {
  const current = counters.entries.find(item => item.id === id);
  if (!current || ![-1, 1].includes(step)) return counters;
  const group = counters.entries.filter(item => !!item.favorite === !!current.favorite);
  const target = group[group.findIndex(item => item.id === id) + step];
  if (!target) return counters;
  const entries = [...counters.entries], from = entries.indexOf(current), to = entries.indexOf(target);
  [entries[from], entries[to]] = [entries[to], entries[from]];
  return { ...counters, entries };
}

export function browseCounter(counters, step) {
  if (!step || counters.entries.length < 2) return counters;
  const entries = orderedCounters(counters);
  const index = Math.max(0, entries.findIndex(entry => entry.id === counters.selected));
  const next = (index + step + entries.length) % entries.length;
  return { ...counters, selected: entries[next].id };
}
