// Regras do Oli: em quais meses cada lançamento aparece, parcelas,
// quinzenas, status, totais, dicas e textos. Nada aqui mexe na tela.

import {
  addMonths, monthDiff, monthRange, monthLabel, monthLong, monthLongCap,
  daysInMonth, quinzenaFromDay, formatBRL, formatNumber, todayISO, monthKey,
} from './util.js';

export const PIX = 'pix';

export const TIPOS = {
  parcelado: 'Parcelado',
  unica: 'Compra única',
  assinatura: 'Assinatura',
  fixo: 'Fixo',
};

/** Campos que podem mudar com o tempo (histórico) ou só num mês (exceção). */
export const FIELDS = ['name', 'amount', 'categoryId', 'payment', 'day', 'note', 'quinzena'];

export const CORES = [
  '#7FB77E', '#8FB3D9', '#B79CD6', '#F2B880', '#E8A0B4', '#E6A6A0', '#9CCFC5',
  '#C9B37E', '#A8C686', '#87C0E0', '#E9C46A', '#F4A582', '#B5A4E3', '#D4A373',
  '#A3B9C9', '#C7A27C', '#7EC4CF', '#D8B4E2', '#B8C480', '#E3A587',
];

export const CATEGORIAS_PADRAO = [
  'Mercado', 'Necessidades', 'Eletrônicos', 'Assinaturas', 'Roupa', 'Beleza', 'Presentes',
  'Saúde', 'Despesas eventuais', 'Desenvolvimento', 'Uber/transporte', 'iFood/restaurante',
  'Lazer', 'Aluguel', 'Contas', 'Casa', 'Viagem',
];

export function slug(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function newEmptyState() {
  return {
    app: 'oli',
    version: 1,
    settings: {
      userName: '',
      salaryDefault: 430000,
      usdAmount: 90000,
      usdRate: null,
      hideValues: false,
      lastBackup: null,
      lastCardId: null,
    },
    salaries: {},
    people: [],
    cards: [],
    categories: CATEGORIAS_PADRAO.map((name, i) => ({
      id: `cat-${slug(name)}`, name, color: CORES[i % CORES.length], budget: null,
    })),
    entries: [],
    status: {},
    goals: [{ id: 'goal-reserva', name: 'Reserva de emergência', target: null, deadline: null, color: '#2BA59A' }],
    contributions: [],
  };
}

/** Aceita um backup (com ou sem o "envelope") e devolve um estado completo. */
export function normalizeState(input) {
  let obj = input;
  if (typeof obj === 'string') obj = JSON.parse(obj);
  if (obj && obj.data && !obj.entries) obj = obj.data;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.entries)) {
    throw new Error('Esse arquivo não parece ser um backup do Oli.');
  }
  const base = newEmptyState();
  const st = {
    ...base,
    ...obj,
    settings: { ...base.settings, ...(obj.settings || {}) },
  };
  for (const k of ['people', 'cards', 'categories', 'entries', 'goals', 'contributions']) {
    if (!Array.isArray(st[k])) st[k] = base[k];
  }
  for (const k of ['salaries', 'status']) {
    if (!st[k] || typeof st[k] !== 'object') st[k] = {};
  }
  for (const e of st.entries) {
    if (!TIPOS[e.type]) throw new Error(`Lançamento com tipo desconhecido: ${e.name}`);
    if (!Number.isInteger(e.amount)) throw new Error(`Valor inválido em ${e.name} (use centavos).`);
    if (!/^\d{4}-\d{2}$/.test(e.startMonth)) throw new Error(`Mês inicial inválido em ${e.name}.`);
    e.changes = e.changes || [];
    e.overrides = e.overrides || {};
  }
  st.app = 'oli';
  st.version = 1;
  return st;
}

// ---------- Cartões e pessoas ----------

export function cardById(state, id) {
  return state.cards.find((c) => c.id === id) || null;
}

export function personById(state, id) {
  return state.people.find((p) => p.id === id) || null;
}

export function categoryById(state, id) {
  return state.categories.find((c) => c.id === id) || null;
}

export function cardQuinzena(card) {
  return quinzenaFromDay(card?.day);
}

export function paymentLabel(state, payment) {
  if (payment === PIX) return 'Pix (eu)';
  return cardById(state, payment)?.name || 'Cartão removido';
}

// ---------- Em quais meses cada lançamento aparece ----------

/** Último mês em que o lançamento aparece (null = sem fim). */
export function entryEnd(e) {
  if (e.type === 'unica') return e.startMonth;
  if (e.type === 'parcelado') {
    const last = addMonths(e.startMonth, e.installments - 1);
    return e.endMonth && e.endMonth < last ? e.endMonth : last;
  }
  return e.endMonth || null;
}

export function inRange(e, m) {
  if (m < e.startMonth) return false;
  const end = entryEnd(e);
  return !end || m <= end;
}

export function occurs(e, m) {
  return inRange(e, m) && !e.overrides?.[m]?.skip;
}

/** Valores do lançamento naquele mês: base + histórico + exceção do mês. */
export function fieldsAt(e, m) {
  const f = {};
  for (const k of FIELDS) f[k] = e[k] ?? null;
  const changes = [...(e.changes || [])].sort((a, b) => (a.from < b.from ? -1 : 1));
  for (const c of changes) if (c.from <= m) Object.assign(f, c.fields);
  const ov = e.overrides?.[m];
  if (ov) for (const k of FIELDS) if (k in ov) f[k] = ov[k];
  return f;
}

export function itemQuinzena(state, f) {
  if (f.payment && f.payment !== PIX) return cardQuinzena(cardById(state, f.payment));
  if (f.day) return quinzenaFromDay(f.day);
  return f.quinzena === 2 ? 2 : 1;
}

/** Dia de vencimento usado para saber se está atrasado. */
export function dueDay(state, f, q, m) {
  const dim = daysInMonth(m);
  const day = f.payment && f.payment !== PIX ? cardById(state, f.payment)?.day : f.day;
  if (day) return Math.min(Number(day), dim);
  return q === 1 ? 15 : dim;
}

export function statusKey(entryId, m) {
  return `${entryId}|${m}`;
}

export function isPaid(state, entryId, m) {
  return state.status[statusKey(entryId, m)] === 'pago';
}

export function setPaid(state, entryId, m, paid) {
  const k = statusKey(entryId, m);
  if (paid) state.status[k] = 'pago';
  else delete state.status[k];
}

/** Monta o item do mês (o que aparece na lista). */
export function resolve(state, e, m, today = new Date()) {
  const f = fieldsAt(e, m);
  const q = itemQuinzena(state, f);
  const due = dueDay(state, f, q, m);
  const item = {
    key: statusKey(e.id, m),
    entryId: e.id,
    month: m,
    type: e.type,
    ...f,
    isCard: f.payment !== PIX,
    quinzena: q,
    dueDay: due,
    k: null,
    n: null,
    isLast: false,
    payoff: !!e.overrides?.[m]?.payoff,
  };
  if (e.type === 'parcelado') {
    item.n = e.installments;
    item.k = monthDiff(e.startMonth, m) + 1;
    item.isLast = m === entryEnd(e);
  }
  if (isPaid(state, e.id, m)) item.status = 'pago';
  else {
    const dueISO = `${m}-${String(due).padStart(2, '0')}`;
    item.status = todayISO(today) > dueISO ? 'atrasado' : 'apagar';
  }
  return item;
}

export function monthItems(state, m, today = new Date()) {
  return state.entries
    .filter((e) => occurs(e, m))
    .map((e) => resolve(state, e, m, today))
    .sort((a, b) => a.quinzena - b.quinzena || a.dueDay - b.dueDay || a.name.localeCompare(b.name, 'pt-BR'));
}

export function skippedEntries(state, m) {
  return state.entries.filter((e) => inRange(e, m) && e.overrides?.[m]?.skip);
}

// ---------- Salário, aportes e totais ----------

export function salaryFor(state, m) {
  const s = state.salaries[m] || {};
  const d = state.settings.salaryDefault;
  return { q1: s.q1 ?? d, q2: s.q2 ?? d };
}

export function contributionsFor(state, m) {
  return state.contributions.filter((c) => c.month === m);
}

const sum = (arr, fn = (x) => x.amount) => arr.reduce((acc, x) => acc + fn(x), 0);

export function monthTotals(state, m, today = new Date()) {
  const items = monthItems(state, m, today);
  const sal = salaryFor(state, m);
  const contribs = contributionsFor(state, m);
  const fixos = sum(items.filter((i) => !i.isCard));
  const cartoes = sum(items.filter((i) => i.isCard));
  const reserva = sum(contribs);
  const entradas = sal.q1 + sal.q2;
  const q = {};
  for (const n of [1, 2]) {
    const its = items.filter((i) => i.quinzena === n);
    const qf = sum(its.filter((i) => !i.isCard));
    const qc = sum(its.filter((i) => i.isCard));
    const qr = sum(contribs.filter((c) => (c.quinzena || 2) === n));
    const entrada = n === 1 ? sal.q1 : sal.q2;
    q[n] = { entrada, fixos: qf, cartoes: qc, reserva: qr, sobra: entrada - qf - qc - qr, items: its };
  }
  return {
    month: m,
    items,
    entradas,
    fixos,
    cartoes,
    reserva,
    sobra: entradas - fixos - cartoes - reserva,
    comprometido: fixos + cartoes,
    comprometidoPct: entradas ? (fixos + cartoes) / entradas : 0,
    pago: sum(items.filter((i) => i.status === 'pago')),
    q,
  };
}

export function categoryTotals(state, m, today = new Date()) {
  const items = monthItems(state, m, today);
  const map = new Map();
  for (const i of items) {
    const id = i.categoryId || null;
    map.set(id, (map.get(id) || 0) + i.amount);
  }
  const out = [];
  for (const [id, total] of map) {
    const cat = categoryById(state, id);
    out.push({
      id,
      name: cat?.name || 'Sem categoria',
      color: cat?.color || 'var(--cat-fallback)',

      budget: cat?.budget || null,
      total,
    });
  }
  return out.sort((a, b) => b.total - a.total);
}

// ---------- Parcelados ----------

export function parcelInfo(state, e, m) {
  const end = entryEnd(e);
  const n = e.installments;
  const k = Math.max(0, Math.min(n, monthDiff(e.startMonth, m) + 1));
  let remaining = 0;
  const from = m < e.startMonth ? e.startMonth : m;
  if (from <= end) {
    for (const mm of monthRange(from, end)) {
      if (!occurs(e, mm) || isPaid(state, e.id, mm)) continue;
      remaining += fieldsAt(e, mm).amount;
    }
  }
  return {
    n,
    k,
    endMonth: end,
    amount: fieldsAt(e, m < e.startMonth ? e.startMonth : m > end ? end : m).amount,
    remaining,
    progress: n ? k / n : 0,
    remainingCount: Math.max(0, monthDiff(m, end) + (isPaid(state, e.id, m) ? 0 : 1)),
  };
}

/** Parcelados que ainda têm parcelas no mês escolhido ou depois. */
export function activeParcelados(state, m) {
  return state.entries
    .filter((e) => e.type === 'parcelado' && entryEnd(e) >= m)
    .map((e) => ({ entry: e, info: parcelInfo(state, e, m), name: fieldsAt(e, m).name }))
    .sort((a, b) => (a.info.endMonth < b.info.endMonth ? -1 : a.info.endMonth > b.info.endMonth ? 1 : 0));
}

// ---------- Edição ----------

function omit(obj, keys) {
  const out = { ...obj };
  for (const k of keys) delete out[k];
  return out;
}

function cleanup(e) {
  e.changes = (e.changes || []).filter((c) => Object.keys(c.fields).length)
    .sort((a, b) => (a.from < b.from ? -1 : 1));
  for (const k of Object.keys(e.overrides || {})) {
    if (!Object.keys(e.overrides[k]).length) delete e.overrides[k];
  }
}

/**
 * Aplica mudanças num lançamento.
 * scope: 'mes' (só este mês), 'diante' (deste mês em diante) ou 'todos'.
 */
export function applyEdit(e, m, changed, scope) {
  const keys = Object.keys(changed);
  if (!keys.length) return;
  e.changes = e.changes || [];
  e.overrides = e.overrides || {};
  if (scope === 'mes') {
    e.overrides[m] = { ...(e.overrides[m] || {}), ...changed };
  } else if (scope === 'diante' && m > e.startMonth) {
    e.changes = e.changes.map((c) => (c.from >= m ? { ...c, fields: omit(c.fields, keys) } : c));
    const existing = e.changes.find((c) => c.from === m);
    if (existing) Object.assign(existing.fields, changed);
    else e.changes.push({ from: m, fields: { ...changed } });
    for (const k of Object.keys(e.overrides)) if (k >= m) e.overrides[k] = omit(e.overrides[k], keys);
  } else {
    Object.assign(e, changed);
    e.changes = e.changes.map((c) => ({ ...c, fields: omit(c.fields, keys) }));
    for (const k of Object.keys(e.overrides)) e.overrides[k] = omit(e.overrides[k], keys);
  }
  cleanup(e);
}

export function skipMonth(e, m, skip = true) {
  e.overrides = e.overrides || {};
  if (skip) e.overrides[m] = { ...(e.overrides[m] || {}), skip: true };
  else if (e.overrides[m]) {
    delete e.overrides[m].skip;
  }
  cleanup(e);
}

/** Quitar parcelamento: todas as parcelas restantes entram neste mês. */
export function payoffParcelado(state, e, m) {
  const info = parcelInfo(state, e, m);
  let total = 0;
  for (const mm of monthRange(m, info.endMonth)) if (occurs(e, mm)) total += fieldsAt(e, mm).amount;
  e.overrides = e.overrides || {};
  e.overrides[m] = { ...(e.overrides[m] || {}), amount: total, payoff: true };
  delete e.overrides[m].skip;
  e.endMonth = m;
  cleanup(e);
  return total;
}

export function deleteEntry(state, entryId) {
  state.entries = state.entries.filter((e) => e.id !== entryId);
  for (const k of Object.keys(state.status)) if (k.startsWith(`${entryId}|`)) delete state.status[k];
}

// ---------- Projeção ----------

export function projection(state, from, count = 12, today = new Date()) {
  return Array.from({ length: count }, (_, i) => monthTotals(state, addMonths(from, i), today));
}

// ---------- Textos ----------

export function joinNames(names, max = 3) {
  if (names.length <= 1) return names.join('');
  if (names.length > max) return `${names.slice(0, max - 1).join(', ')} e mais ${names.length - max + 1}`;
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

/** Parcelados cuja última parcela cai no mês m. */
export function endingIn(state, m) {
  return state.entries.filter((e) => e.type === 'parcelado' && entryEnd(e) === m && occurs(e, m));
}

/** Dicas da Oli, por regras simples. Devolve até 3 frases. */
export function tips(state, m, today = new Date()) {
  const out = [];
  const t = monthTotals(state, m, today);
  const money = (c) => formatBRL(c);

  if (t.sobra < 0) {
    out.push(`Em ${monthLong(m)} as saídas passam da renda em ${money(-t.sobra)}. Vale ver o que dá para adiar.`);
  }

  for (const c of categoryTotals(state, m, today)) {
    if (c.budget && c.total > c.budget) {
      out.push(`${c.name} passou do orçamento em ${money(c.total - c.budget)} este mês.`);
      break;
    }
  }

  for (let off = 0; off < 6; off++) {
    const mm = addMonths(m, off);
    const ending = endingIn(state, mm);
    if (!ending.length) continue;
    const names = ending.map((e) => fieldsAt(e, mm).name);
    const freed = ending.reduce((acc, e) => acc + fieldsAt(e, mm).amount, 0);
    const next = monthLong(addMonths(mm, 1));
    if (off === 0) {
      out.push(`${monthLongCap(mm)} é o último mês de ${joinNames(names)}. A partir de ${next} sobram ${money(freed).replace('R$', '+ R$')} por mês.`);
    } else {
      const verbo = names.length > 1 ? 'terminam' : 'termina';
      out.push(`${joinNames(names)} ${verbo} em ${monthLong(mm)}. A partir de ${next} sobram ${money(freed).replace('R$', '+ R$')} por mês.`);
    }
    break;
  }

  if (t.sobra > 0 && t.reserva === 0 && state.goals.length) {
    out.push(`Sobram ${money(t.sobra)} em ${monthLong(m)}. Que tal guardar uma parte na aba Metas?`);
  }

  if (t.comprometidoPct >= 0.85 && t.sobra >= 0) {
    out.push(`${Math.round(t.comprometidoPct * 100)}% da renda já está comprometida neste mês. Melhor segurar compras novas no cartão.`);
  }

  const nextT = monthTotals(state, addMonths(m, 1), today);
  if (out.length < 3 && nextT.sobra - t.sobra >= 5000) {
    out.push(`Em ${monthLong(nextT.month)} a sobra sobe para ${money(nextT.sobra)}.`);
  }

  return out.slice(0, 3);
}

/** Avisos da tela Início. */
export function alerts(state, m, today = new Date()) {
  const out = [];
  const items = monthItems(state, m, today);
  const atrasados = items.filter((i) => i.status === 'atrasado');
  if (atrasados.length) {
    out.push({
      kind: 'atrasado',
      text: `${atrasados.length === 1 ? 'Atrasado' : `${atrasados.length} atrasados`}: ${joinNames(atrasados.map((i) => i.name))} (${formatBRL(sum(atrasados))}).`,
    });
  }
  if (m === monthKey(today)) {
    const d = today.getDate();
    const proximos = items.filter((i) => i.status === 'apagar' && i.dueDay >= d && i.dueDay <= d + 7);
    const groups = new Map();
    for (const i of proximos) {
      const label = i.isCard ? paymentLabel(state, i.payment) : i.name;
      const realDay = i.isCard ? cardById(state, i.payment)?.day : i.day;
      const g = groups.get(label) || { label, total: 0, day: i.dueDay, realDay, isCard: i.isCard };
      g.total += i.amount;
      groups.set(label, g);
    }
    const lines = [...groups.values()].sort((a, b) => a.day - b.day).map((g) => {
      const quando = !g.realDay ? `até dia ${g.day}` : g.day === d ? 'hoje' : `dia ${g.day}`;
      return `${g.isCard ? `Cartão ${g.label}` : g.label}: ${formatBRL(g.total)} · ${quando}`;
    });
    if (lines.length) out.push({ kind: 'proximo', text: 'A pagar nos próximos 7 dias', lines });
  }
  const ending = endingIn(state, m);
  if (ending.length) {
    out.push({
      kind: 'fim',
      text: `${ending.length === 1 ? 'Termina' : 'Terminam'} em ${monthLabel(m)}: ${joinNames(ending.map((e) => fieldsAt(e, m).name), 4)}.`,
    });
  }
  return out;
}

export function daysSince(iso, today = new Date()) {
  if (!iso) return null;
  const then = new Date(iso);
  return Math.floor((today - then) / 86400000);
}

/** Texto pronto para o WhatsApp com o que devo num cartão. */
export function cardSummaryText(state, card, m, today = new Date()) {
  const person = personById(state, card.personId);
  const items = monthItems(state, m, today).filter((i) => i.payment === card.id);
  const sameperson = state.cards.filter((c) => c.personId === card.personId);
  let suffix = '';
  if (card.day) suffix = ` (cartão dia ${card.day})`;
  else if (sameperson.length > 1) suffix = ' (cartão da 1ª quinzena)';
  const lines = [`Oi ${person?.name || card.name}! ${monthLongCap(m)}${suffix}:`];
  for (const i of items) {
    const parc = i.payoff ? ' (quitação)' : i.n ? ` ${i.k}/${i.n}` : '';
    lines.push(`${i.name}${parc}: ${formatBRL(i.amount)}`);
  }
  lines.push(`Total: ${formatBRL(sum(items))}`);
  return lines.join('\n');
}

// ---------- Metas ----------

export function goalStats(state, goal, m) {
  const saved = sum(state.contributions.filter((c) => c.goalId === goal.id && c.month <= m));
  const target = goal.target || null;
  const falta = target ? Math.max(0, target - saved) : null;
  let perMonth = null;
  let monthsLeft = null;
  if (target && goal.deadline && falta > 0) {
    monthsLeft = Math.max(1, monthDiff(m, goal.deadline) + 1);
    perMonth = Math.ceil(falta / monthsLeft);
  }
  return { saved, target, falta, perMonth, monthsLeft, progress: target ? Math.min(1, saved / target) : null };
}

// ---------- CSV ----------

function csvCell(v) {
  const s = String(v ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvFor(state, months, today = new Date()) {
  const rows = [['Mês', 'Tipo', 'Nome', 'Categoria', 'Pagamento', 'Dia', 'Quinzena', 'Parcela', 'Valor', 'Status', 'Observação']];
  const statusTxt = { pago: 'Pago', apagar: 'A pagar', atrasado: 'Atrasado' };
  for (const m of months) {
    for (const i of monthItems(state, m, today)) {
      rows.push([
        monthLabel(m), TIPOS[i.type], i.name, categoryById(state, i.categoryId)?.name || '',
        paymentLabel(state, i.payment), i.day || '', `${i.quinzena}ª`,
        i.n ? `${i.k} de ${i.n}` : '', formatNumber(i.amount), statusTxt[i.status], i.note || '',
      ]);
    }
    for (const c of contributionsFor(state, m)) {
      const g = state.goals.find((x) => x.id === c.goalId);
      rows.push([monthLabel(m), 'Reserva', g?.name || 'Objetivo', '', '', '', `${c.quinzena || 2}ª`, '', formatNumber(c.amount), '', '']);
    }
  }
  return rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}

/** Primeiro e último mês com dados (para o CSV de todos os meses). */
export function dataMonthRange(state, current) {
  let first = current;
  let last = addMonths(current, 11);
  for (const e of state.entries) {
    if (e.startMonth < first) first = e.startMonth;
    const end = entryEnd(e);
    if (end && end > last) last = end;
  }
  for (const c of state.contributions) {
    if (c.month < first) first = c.month;
    if (c.month > last) last = c.month;
  }
  return monthRange(first, last);
}
