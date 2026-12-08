// Testes da lógica do Oli. Abra tests/index.html pelo servidor local.
import * as U from '../js/util.js';
import * as L from '../js/logic.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, msg: e.message }); }
}
function eq(a, b, msg = '') {
  const A = JSON.stringify(a); const B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg} esperado ${B}, veio ${A}`);
}

const HOJE = new Date(2026, 11, 8, 12); // 08/12/2026

// ---------- Utilitários ----------
test('addMonths e monthDiff', () => {
  eq(U.addMonths('2026-12', 1), '2027-01');
  eq(U.addMonths('2026-12', -11), '2026-01');
  eq(U.addMonths('2027-01', -1), '2026-12');
  eq(U.monthDiff('2026-12', '2027-09'), 9);
});
test('monthLabel', () => { eq(U.monthLabel('2026-12'), 'dez/26'); eq(U.monthLabel('2027-03'), 'mar/27'); });
test('formatBRL', () => {
  eq(U.formatBRL(123456), 'R$ 1.234,56');
  eq(U.formatBRL(5), 'R$ 0,05');
  eq(U.formatBRL(-115141), '−R$ 1.151,41');
  eq(U.formatBRL(44250, { sign: true }), '+ R$ 442,50');
});
test('parseBRL', () => {
  eq(U.parseBRL('1.234,56'), 123456);
  eq(U.parseBRL('99,9'), 9990);
  eq(U.parseBRL('250'), 25000);
  eq(U.parseBRL('R$ 2.731,26'), 273126);
  eq(U.parseBRL('12.5'), 1250);
  eq(U.parseBRL('1.000'), 100000);
  eq(U.parseBRL('abc'), null);
  eq(U.parseBRL(''), null);
});
test('quinzena pelo dia', () => {
  eq(U.quinzenaFromDay(null), 1); eq(U.quinzenaFromDay(15), 1); eq(U.quinzenaFromDay(16), 2); eq(U.quinzenaFromDay(20), 2);
});

// ---------- Parcelas ----------
function mini() {
  const s = L.newEmptyState();
  s.people.push({ id: 'p1', name: 'Thais' });
  s.cards.push({ id: 'c1', personId: 'p1', name: 'Thais', day: null }, { id: 'c2', personId: 'p1', name: 'Thais · dia 20', day: 20 });
  return s;
}
function parc(over = {}) {
  return { id: 'x', type: 'parcelado', name: 'Teste', amount: 25000, categoryId: null, payment: 'c1', day: null, note: '', quinzena: null, startMonth: '2026-12', endMonth: null, installments: 10, changes: [], overrides: {}, ...over };
}
test('parcelado: mês final e meses em que aparece', () => {
  const e = parc();
  eq(L.entryEnd(e), '2027-09');
  eq(L.occurs(e, '2026-11'), false);
  eq(L.occurs(e, '2026-12'), true);
  eq(L.occurs(e, '2027-09'), true);
  eq(L.occurs(e, '2027-10'), false);
});
test('parcelado: "4 de 10" e valor restante', () => {
  const s = mini(); const e = parc({ startMonth: '2026-09' }); s.entries.push(e);
  const it = L.resolve(s, e, '2026-12', HOJE);
  eq([it.k, it.n], [4, 10]);
  const info = L.parcelInfo(s, e, '2026-12');
  eq(info.remaining, 7 * 25000);
  L.setPaid(s, 'x', '2026-12', true);
  eq(L.parcelInfo(s, e, '2026-12').remaining, 6 * 25000);
});
test('quitar parcelamento antecipado', () => {
  const s = mini(); const e = parc({ startMonth: '2026-09' }); s.entries.push(e);
  const total = L.payoffParcelado(s, e, '2027-01');
  eq(total, 6 * 25000);
  eq(L.entryEnd(e), '2027-01');
  eq(L.occurs(e, '2027-02'), false);
  eq(L.resolve(s, e, '2027-01', HOJE).amount, 150000);
});
test('quinzena: cartão sem dia = 1ª, dia 20 = 2ª, Pix pelo dia', () => {
  const s = mini();
  eq(L.itemQuinzena(s, { payment: 'c1' }), 1);
  eq(L.itemQuinzena(s, { payment: 'c2' }), 2);
  eq(L.itemQuinzena(s, { payment: 'pix', day: 10 }), 1);
  eq(L.itemQuinzena(s, { payment: 'pix', day: 20 }), 2);
  eq(L.itemQuinzena(s, { payment: 'pix', day: null }), 1);
});
test('status atrasado', () => {
  const s = mini();
  const e = { ...parc(), type: 'fixo', payment: 'pix', day: 5, installments: undefined };
  s.entries.push(e);
  eq(L.resolve(s, e, '2026-12', HOJE).status, 'atrasado');
  eq(L.resolve(s, e, '2027-01', HOJE).status, 'apagar');
  L.setPaid(s, 'x', '2026-12', true);
  eq(L.resolve(s, e, '2026-12', HOJE).status, 'pago');
});

// ---------- Edição: só este mês / deste mês em diante / todos ----------
function fixo() { return { id: 'f', type: 'fixo', name: 'Luz', amount: 12000, categoryId: null, payment: 'pix', day: 20, note: '', quinzena: null, startMonth: '2026-12', endMonth: null, changes: [], overrides: {} }; }
test('editar só este mês', () => {
  const e = fixo(); L.applyEdit(e, '2027-01', { amount: 15000 }, 'mes');
  eq(L.fieldsAt(e, '2026-12').amount, 12000);
  eq(L.fieldsAt(e, '2027-01').amount, 15000);
  eq(L.fieldsAt(e, '2027-02').amount, 12000);
});
test('editar deste mês em diante', () => {
  const e = fixo(); L.applyEdit(e, '2027-03', { amount: 13000 }, 'diante');
  eq(L.fieldsAt(e, '2027-02').amount, 12000);
  eq(L.fieldsAt(e, '2027-03').amount, 13000);
  eq(L.fieldsAt(e, '2028-01').amount, 13000);
  L.applyEdit(e, '2027-06', { amount: 14000 }, 'diante');
  eq(L.fieldsAt(e, '2027-05').amount, 13000);
  eq(L.fieldsAt(e, '2027-06').amount, 14000);
  L.applyEdit(e, '2027-04', { amount: 11000 }, 'diante');
  eq(L.fieldsAt(e, '2027-03').amount, 13000);
  eq(L.fieldsAt(e, '2027-09').amount, 11000, 'mudança posterior some');
});
test('editar todos', () => {
  const e = fixo();
  L.applyEdit(e, '2027-03', { amount: 13000 }, 'diante');
  L.applyEdit(e, '2027-01', { amount: 9000 }, 'mes');
  L.applyEdit(e, '2027-02', { amount: 10000 }, 'todos');
  eq(['2026-12', '2027-01', '2027-05'].map((m) => L.fieldsAt(e, m).amount), [10000, 10000, 10000]);
  eq(e.changes.length, 0);
});
test('pular um mês e encerrar', () => {
  const e = fixo(); L.skipMonth(e, '2027-01');
  eq(L.occurs(e, '2027-01'), false); eq(L.occurs(e, '2027-02'), true);
  L.skipMonth(e, '2027-01', false); eq(L.occurs(e, '2027-01'), true);
  e.endMonth = '2027-04'; eq(L.occurs(e, '2027-05'), false);
});
test('texto para WhatsApp', () => {
  const s = mini(); s.entries.push(parc({ payment: 'c2', name: 'Caução', amount: 44250, startMonth: '2026-07' }));
  eq(L.cardSummaryText(s, s.cards[1], '2026-12', HOJE), 'Oi Thais! Dezembro (cartão dia 20):\nCaução 6/10: R$ 442,50\nTotal: R$ 442,50');
});

// ---------- Conferência com os dados iniciais ----------
async function conferencia() {
  let dados;
  try {
    const r = await fetch('../dados-iniciais.json', { cache: 'no-store' });
    if (!r.ok) throw new Error();
    dados = await r.json();
  } catch {
    results.push({ name: 'Conferência (dados-iniciais.json não encontrado, pulado)', ok: true });
    return;
  }
  const s = L.normalizeState(dados);
  const esperado = {
    '2026-12': { entradas: 860000, fixos: 480100, cartoes: 264759, sobra: 115141 },
    '2027-01': { entradas: 860000, fixos: 480100, cartoes: 248684, sobra: 131216 },
    '2027-02': { entradas: 860000, fixos: 480100, cartoes: 219929, sobra: 159971 },
  };
  for (const [m, exp] of Object.entries(esperado)) {
    test(`Conferência ${U.monthLabel(m)}`, () => {
      const t = L.monthTotals(s, m, HOJE);
      eq({ entradas: t.entradas, fixos: t.fixos, cartoes: t.cartoes, sobra: t.sobra }, exp);
    });
  }
  test('Conferência: Móveis somam 117,70 em dez e 94,70 em mai/27', () => {
    const tot = (m) => L.monthItems(s, m, HOJE).filter((i) => i.name.startsWith('Móveis')).reduce((a, i) => a + i.amount, 0);
    eq([tot('2026-12'), tot('2027-04'), tot('2027-05'), tot('2027-06'), tot('2027-07')], [11770, 11770, 9470, 9470, 0]);
  });
  test('Conferência: resumo Dani dia 20 em dez/26', () => {
    const card = s.cards.find((c) => c.id === 'card-dani-20');
    const txt = L.cardSummaryText(s, card, '2026-12', HOJE);
    eq(txt.split('\n')[0], 'Oi Dani! Dezembro (cartão dia 20):');
    eq(txt.includes('Caução 6/10: R$ 442,50') && txt.includes('Buenos Aires 4/10: R$ 291,92'), true);
  });
  test('Conferência: quinzenas de dez/26 somam o mês', () => {
    const t = L.monthTotals(s, '2026-12', HOJE);
    eq(t.q[1].sobra + t.q[2].sobra, t.sobra);
  });
}

await conferencia();

const ok = results.filter((r) => r.ok).length;
const out = document.getElementById('out');
out.innerHTML = `<h2>${ok} de ${results.length} testes passaram</h2>` + results.map((r) =>
  `<div class="${r.ok ? 'ok' : 'fail'}">${r.ok ? '✔' : '✘'} ${r.name}${r.msg ? ` — ${r.msg}` : ''}</div>`).join('');
window.__testResults = { ok, total: results.length, fails: results.filter((r) => !r.ok) };
console.log(`${ok}/${results.length} testes passaram`);
