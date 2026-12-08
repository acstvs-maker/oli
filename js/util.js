// Funções utilitárias: meses, dinheiro (em centavos) e texto.

export const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const pad = (n) => String(n).padStart(2, '0');

/** Mês no formato "AAAA-MM" a partir de uma data. */
export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function toIndex(key) {
  const [y, m] = key.split('-').map(Number);
  return y * 12 + (m - 1);
}

function fromIndex(i) {
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
}

/** Soma (ou subtrai) meses: addMonths('2026-12', 1) => '2027-01'. */
export function addMonths(key, n) {
  return fromIndex(toIndex(key) + n);
}

/** Quantos meses de a até b: monthDiff('2026-12', '2027-03') => 3. */
export function monthDiff(a, b) {
  return toIndex(b) - toIndex(a);
}

/** Lista de meses de a até b, inclusive. */
export function monthRange(a, b) {
  const out = [];
  for (let k = a; k <= b; k = addMonths(k, 1)) out.push(k);
  return out;
}

/** "dez/26" */
export function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MESES[m - 1]}/${String(y).slice(2)}`;
}

/** "dezembro" */
export function monthLong(key) {
  return MESES_LONGOS[Number(key.split('-')[1]) - 1];
}

/** "Dezembro" */
export function monthLongCap(key) {
  const s = monthLong(key);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function daysInMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** Quinzena pelo dia: até 15 (ou sem dia) = 1ª, de 16 em diante = 2ª. */
export function quinzenaFromDay(day) {
  return day && Number(day) >= 16 ? 2 : 1;
}

/** Formata centavos como "R$ 1.234,56". */
export function formatBRL(cents, { sign = false } = {}) {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const reais = Math.floor(abs / 100);
  const cent = abs % 100;
  const inteiro = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const txt = `R$ ${inteiro},${pad(cent)}`;
  if (neg) return `−${txt}`;
  if (sign && cents > 0) return `+ ${txt}`;
  return txt;
}

/** Só o número, sem "R$": 1.234,56 (para campos de formulário e CSV). */
export function formatNumber(cents) {
  return formatBRL(cents).replace('R$ ', '').replace('−', '-');
}

/**
 * Lê um valor digitado ("1.234,56", "1234,56", "250", "R$ 99,90", "12.5")
 * e devolve centavos. Devolve null se não for um número válido.
 */
export function parseBRL(input) {
  if (input === null || input === undefined) return null;
  let s = String(input).replace(/R\$|\s/g, '').replace('−', '-');
  if (!s) return null;
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    const dots = (s.match(/\./g) || []).length;
    if (dots > 1 || /^-?\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  }
  if (!/^-?\d*\.?\d*$/.test(s) || s === '.' || s === '-') return null;
  const n = parseFloat(s);
  if (!isFinite(n)) return null;
  return Math.round(n * 100);
}

export function uid(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Escapa texto para colocar dentro de HTML. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function todayISO(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function deepClone(o) {
  return JSON.parse(JSON.stringify(o));
}
