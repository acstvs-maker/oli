// Oli · interface
import {
  monthKey, addMonths, monthDiff, monthLabel, monthLong, monthLongCap, formatBRL, formatNumber,
  parseBRL, uid, esc, quinzenaFromDay, todayISO, deepClone,
} from './util.js';
import {
  PIX, TIPOS, FIELDS, CORES, newEmptyState, normalizeState, cardById, personById, categoryById,
  paymentLabel, entryEnd, inRange, occurs, fieldsAt, monthItems, skippedEntries, salaryFor,
  contributionsFor, monthTotals, categoryTotals, parcelInfo, activeParcelados, applyEdit, skipMonth,
  payoffParcelado, deleteEntry, setPaid, isPaid, projection, tips, alerts, daysSince,
  cardSummaryText, goalStats, csvFor, dataMonthRange, cardQuinzena, slug,
} from './logic.js';
import { storage } from './storage.js';
import { icon } from './icons.js';

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------

let state = null;
try {
  const saved = storage.load();
  state = saved ? normalizeState(saved) : null;
} catch (e) {
  console.error(e);
  state = null;
}

const ui = {
  tab: 'inicio',
  month: monthKey(),
  view: 'mes',
  filters: { status: 'todos', cat: '', person: '', type: '' },
  mais: null,
};

const $ = (sel, root = document) => root.querySelector(sel);
const main = $('#main');
const topbar = $('#topbar');
const tabbar = $('#tabbar');
const fab = $('#fab');

function save() {
  storage.save(state);
}

const hidden = () => state?.settings.hideValues;
/** Valor em reais para a tela (respeita "ocultar valores"). */
const money = (c, opts) => (hidden() ? '<span class="hidden-val">•••••</span>' : formatBRL(c, opts));
const catColor = (id) => categoryById(state, id)?.color || '#C9C6BF';
const catName = (id) => categoryById(state, id)?.name || 'Sem categoria';
const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

// ---------------------------------------------------------------------------
// Toast e folhas (bottom sheets)
// ---------------------------------------------------------------------------

let toastTimer = null;
function toast(msg, undo) {
  const el = $('#toast');
  el.innerHTML = `${esc(msg)}${undo ? '<button type="button" data-toast-undo>Desfazer</button>' : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  if (undo) {
    el.querySelector('[data-toast-undo]').onclick = () => { undo(); el.classList.remove('show'); };
  }
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 5000 : 2600);
}

const sheets = [];

function openSheet({ title = '', body = '', foot = '', cls = '', onClose } = {}) {
  const root = $('#sheet-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';
  const el = document.createElement('section');
  el.className = `sheet ${cls}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `
    <div class="sheet-grab"></div>
    <div class="sheet-head"><h2>${title}</h2>
      <button class="icon-btn" type="button" data-sheet-close aria-label="Fechar">${icon('close')}</button></div>
    <div class="sheet-body">${body}</div>
    ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
  const z = 50 + sheets.length * 2;
  backdrop.style.zIndex = z;
  el.style.zIndex = z + 1;
  root.append(backdrop, el);
  const handle = {
    el,
    body: el.querySelector('.sheet-body'),
    setTitle: (t) => { el.querySelector('.sheet-head h2').innerHTML = t; },
    setFoot: (html) => {
      let f = el.querySelector('.sheet-foot');
      if (!f) { f = document.createElement('div'); f.className = 'sheet-foot'; el.append(f); }
      f.innerHTML = html;
    },
    close: () => {
      const i = sheets.indexOf(handle);
      if (i >= 0) sheets.splice(i, 1);
      el.classList.remove('show');
      backdrop.classList.remove('show');
      setTimeout(() => { el.remove(); backdrop.remove(); }, 280);
      onClose?.();
    },
  };
  backdrop.addEventListener('click', handle.close);
  el.querySelector('[data-sheet-close]').addEventListener('click', handle.close);
  sheets.push(handle);
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => { el.classList.add('show'); backdrop.classList.add('show'); });
  return handle;
}

function closeAllSheets() {
  [...sheets].reverse().forEach((s) => s.close());
}

// Libera a rolagem da página quando não há folha aberta
setInterval(() => { if (!sheets.length) document.body.style.overflow = ''; }, 500);

/** Pergunta com botões. Devolve o value escolhido ou null. */
function choose(title, message, options) {
  return new Promise((resolve) => {
    let done = false;
    const h = openSheet({
      title,
      cls: 'dialog',
      body: `${message ? `<p class="dialog-msg">${message}</p>` : ''}
        <div class="dialog-actions">
          ${options.map((o, i) => `<button type="button" class="btn block ${o.cls || ''}" data-choice="${i}">${o.label}</button>`).join('')}
          <button type="button" class="btn block ghost" data-choice="-1">Cancelar</button>
        </div>`,
      onClose: () => { if (!done) resolve(null); },
    });
    h.body.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-choice]');
      if (!b) return;
      done = true;
      const i = Number(b.dataset.choice);
      h.close();
      resolve(i >= 0 ? options[i].value : null);
    });
  });
}

async function confirmBox(title, message, okLabel = 'Confirmar', cls = 'primary') {
  return (await choose(title, message, [{ label: okLabel, value: true, cls }])) === true;
}

// ---------------------------------------------------------------------------
// Componentes
// ---------------------------------------------------------------------------

function monthPicker(month = ui.month, prefix = 'month') {
  const cur = month === monthKey();
  return `<div class="month-picker">
    <button class="icon-btn" type="button" data-action="${prefix}-prev" aria-label="Mês anterior">${icon('chevL')}</button>
    <button type="button" class="label ${cur ? '' : 'not-current'}" data-action="${prefix}-today" aria-label="Voltar para o mês atual">${monthLabel(month)}</button>
    <button class="icon-btn" type="button" data-action="${prefix}-next" aria-label="Próximo mês">${icon('chevR')}</button>
  </div>`;
}

function stepper(month, prefix) {
  return `<div class="step">
    <button class="icon-btn" type="button" data-action="${prefix}-prev" aria-label="Mês anterior">${icon('chevL', 20)}</button>
    <span class="label">${monthLabel(month)}</span>
    <button class="icon-btn" type="button" data-action="${prefix}-next" aria-label="Próximo mês">${icon('chevR', 20)}</button>
  </div>`;
}

function subParts(i) {
  const parts = [];
  if (i.n) parts.push(i.payoff ? 'quitação' : `${i.k} de ${i.n}`);
  if (!i.isCard && i.day) parts.push(`dia ${i.day}`);
  parts.push(esc(catName(i.categoryId)));
  return parts.join(' · ');
}

function itemRow(i) {
  let badge = '';
  if (i.status === 'atrasado') badge = '<span class="badge atrasado">Atrasado</span>';
  else if (i.status === 'pago') badge = '<span class="badge pago">Pago</span>';
  else if (i.payoff) badge = '<span class="badge fim">Quitação</span>';
  else if (i.isLast && i.n > 1) badge = '<span class="badge fim">Última</span>';
  return `<div class="row ${i.status}">
    <button type="button" class="check" data-action="toggle" data-id="${i.entryId}" aria-label="${i.status === 'pago' ? 'Desmarcar pago' : 'Marcar como pago'}: ${esc(i.name)}">
      <span class="circle">${icon('check', 16, 'stroke-width="3"')}</span></button>
    <button type="button" class="body" data-action="edit" data-id="${i.entryId}">
      <div class="txt"><div class="title">${esc(i.name)}</div>
        <div class="sub"><span class="dot" style="background:${catColor(i.categoryId)}"></span>${subParts(i)}</div></div>
      <div class="amt">${money(i.amount)}${badge ? `<br>${badge}` : ''}</div>
    </button>
  </div>`;
}

function emptyBox(text) {
  return `<div class="empty"><div class="avatar">Oli</div>${text}</div>`;
}

function installBanner() {
  if (isStandalone() || sessionStorage.getItem('oli:install-ok')) return '';
  return `<div class="install">
    <h3>Instale a Oli no seu iPhone</h3>
    <p>No Safari, toque em <span class="share">${icon('share', 20)}</span> <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>.</p>
    <p>Importante: os dados do app instalado ficam separados dos dados do Safari. Use sempre a Oli pelo ícone na tela de início.</p>
    <button type="button" class="btn small" data-action="install-ok">Entendi</button>
  </div>`;
}

// ---------------------------------------------------------------------------
// Topo e barra inferior
// ---------------------------------------------------------------------------

const TABS = [
  ['inicio', 'Início', 'home'],
  ['lancamentos', 'Lançamentos', 'list'],
  ['pessoas', 'Pessoas', 'users'],
  ['metas', 'Metas', 'target'],
  ['mais', 'Mais', 'more'],
];

const MAIS_TITLES = { parcelas: 'Parcelas', projecao: 'Projeção', ajustes: 'Ajustes', backup: 'Backup' };

function renderTop() {
  const eye = `<button class="icon-btn" type="button" data-action="toggle-hide" aria-label="${hidden() ? 'Mostrar valores' : 'Ocultar valores'}">${icon(hidden() ? 'eyeOff' : 'eye')}</button>`;
  let left = '<div class="logo"><span class="logo-dot"></span>Oli</div>';
  let center = monthPicker();
  if (ui.tab === 'mais') {
    if (ui.mais) {
      left = `<button class="icon-btn" type="button" data-action="mais-back" aria-label="Voltar">${icon('chevL')}</button>`;
      center = ['parcelas', 'projecao'].includes(ui.mais) ? monthPicker() : `<div class="page-title">${MAIS_TITLES[ui.mais]}</div>`;
    } else {
      center = '<div class="page-title">Mais</div>';
    }
  }
  topbar.innerHTML = `<div class="top-left">${left}</div>${center}<div class="top-right">${eye}</div>`;
}

function renderNav() {
  tabbar.innerHTML = `<div class="inner">${TABS.map(([id, label, ic]) => `
    <button type="button" class="${ui.tab === id ? 'on' : ''}" data-action="tab" data-tab="${id}" aria-label="${label}">
      ${icon(ic, 24)}<span>${label}</span></button>`).join('')}</div>`;
}

function render({ keepScroll = true } = {}) {
  const y = window.scrollY;
  if (!state) {
    renderWelcome();
    return;
  }
  renderTop();
  renderNav();
  fab.hidden = false;
  const pages = { inicio: pageInicio, lancamentos: pageLancamentos, pessoas: pagePessoas, metas: pageMetas, mais: pageMais };
  main.innerHTML = pages[ui.tab]();
  if (keepScroll) window.scrollTo(0, y);
  else window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Boas-vindas (sem dados)
// ---------------------------------------------------------------------------

function renderWelcome() {
  topbar.innerHTML = '';
  tabbar.innerHTML = '';
  fab.hidden = true;
  main.innerHTML = `<div class="welcome">
    <img class="logo-big" src="icons/icon-192.png" alt="">
    <h1>Oi! Eu sou a Oli.</h1>
    <p>Vou te ajudar a ver quanto entra, quanto sai e quanto sobra em cada mês.</p>
    <div class="stack">
      ${installBanner()}
      <button type="button" class="btn primary block" data-action="import-file">${icon('upload')} Importar arquivo de dados</button>
      <button type="button" class="btn block" data-action="import-paste">Colar dados (texto)</button>
      <button type="button" class="btn ghost block" data-action="start-empty">Começar do zero</button>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------

function pageInicio() {
  const m = ui.month;
  const t = monthTotals(state, m);
  const name = state.settings.userName ? `, ${esc(state.settings.userName)}` : '';
  const sobraTxt = hidden() ? '•••••' : formatBRL(Math.abs(t.sobra));
  const greet = t.sobra >= 0
    ? `Oi${name}! Em ${monthLong(m)} sobram <strong class="pos">${sobraTxt}</strong> depois de tudo.`
    : `Oi${name}! Em ${monthLong(m)} faltam <strong class="neg">${sobraTxt}</strong> para fechar as contas.`;

  const pct = (v) => (t.entradas ? Math.min(100, (v / t.entradas) * 100) : 0);
  const heroMes = `
    <div class="card hero">
      <div class="big-label">Sobra de ${monthLong(m)}</div>
      <div class="big num ${t.sobra >= 0 ? 'pos' : 'neg'}">${money(t.sobra)}</div>
      <div class="meter" aria-hidden="true">
        <span style="width:${pct(t.fixos)}%;background:#7DBFB7"></span>
        <span style="width:${pct(t.cartoes)}%;background:#B9A6DA"></span>
        <span style="width:${pct(t.reserva)}%;background:#F1C27D"></span>
      </div>
      <div class="meter-legend"><span>${Math.round(t.comprometidoPct * 100)}% da renda comprometida</span><span>${money(t.pago)} pagos</span></div>
      <div class="hero-rows">
        <button type="button" class="hero-row" data-action="edit-salary"><span class="k">${icon('wallet', 18)} Entradas</span><span class="v">${money(t.entradas)}</span></button>
        <button type="button" class="hero-row" data-action="tab" data-tab="lancamentos"><span class="k"><span class="dot" style="background:#7DBFB7"></span> Fixos</span><span class="v">${money(-t.fixos)}</span></button>
        <button type="button" class="hero-row" data-action="tab" data-tab="pessoas"><span class="k"><span class="dot" style="background:#B9A6DA"></span> Cartões</span><span class="v">${money(-t.cartoes)}</span></button>
        <button type="button" class="hero-row" data-action="tab" data-tab="metas"><span class="k"><span class="dot" style="background:#F1C27D"></span> Reserva</span><span class="v">${money(-t.reserva)}</span></button>
      </div>
    </div>`;

  const quinzCard = (n) => {
    const q = t.q[n];
    const lines = [];
    for (const i of q.items.filter((x) => !x.isCard)) {
      lines.push(`<li><span>${esc(i.name)}${i.day ? ` · dia ${i.day}` : ''}</span><span class="num">${money(i.amount)}</span></li>`);
    }
    const byCard = new Map();
    for (const i of q.items.filter((x) => x.isCard)) byCard.set(i.payment, (byCard.get(i.payment) || 0) + i.amount);
    for (const [cid, v] of byCard) lines.push(`<li><span>Cartão ${esc(paymentLabel(state, cid))}</span><span class="num">${money(v)}</span></li>`);
    if (q.reserva) lines.push(`<li><span>Reserva</span><span class="num">${money(q.reserva)}</span></li>`);
    return `<div class="card">
      <div class="quinz-head"><h3>${n}ª quinzena</h3><span class="muted small">salário dia ${n === 1 ? '01' : '16'}</span></div>
      <div class="quinz-total" style="margin-top:6px;font-weight:600"><span class="muted">Salário</span><span class="num">${money(q.entrada)}</span></div>
      <ul class="quinz-lines">${lines.join('') || '<li><span>Nada vence nesta quinzena</span><span></span></li>'}</ul>
      <div class="quinz-total"><span>Sobra</span><span class="num ${q.sobra >= 0 ? 'pos' : 'neg'}">${money(q.sobra)}</span></div>
    </div>`;
  };

  const al = alerts(state, m);
  const days = daysSince(state.settings.lastBackup);
  if (state.entries.length && (days === null || days > 30)) {
    al.push({ kind: 'backup', text: days === null ? 'Você ainda não fez nenhum backup.' : `Seu último backup foi há ${days} dias.`, action: 'backup' });
  }
  const alertIcon = { atrasado: 'alert', proximo: 'bell', fim: 'flag', backup: 'cloud' };
  const safe = (s) => (hidden() ? esc(s).replace(/R\$ [\d.,]+/g, '•••••') : esc(s));
  const alertsHtml = al.length ? `
    <div class="section-title">Avisos</div>
    <div class="alerts">${al.map((a) => `<div class="alert ${a.kind}"><span class="ic">${icon(alertIcon[a.kind], 15)}</span>
      <div style="flex:1">${a.lines ? `<b>${safe(a.text)}</b><ul class="alert-lines">${a.lines.map((l) => `<li>${safe(l)}</li>`).join('')}</ul>` : safe(a.text)}${a.action ? ' <button type="button" class="link" data-action="go-backup">Fazer agora</button>' : ''}</div></div>`).join('')}</div>` : '';

  const cats = categoryTotals(state, m);
  const maxCat = Math.max(1, ...cats.map((c) => Math.max(c.total, c.budget || 0)));
  const catsHtml = cats.length ? `
    <div class="section-title">Por categoria</div>
    <div class="card">${cats.map((c) => {
      const base = c.budget || maxCat;
      const over = c.budget && c.total > c.budget;
      return `<div class="cat-row">
        <div class="cat-top"><span class="name"><span class="dot" style="background:${c.color}"></span><span>${esc(c.name)}</span></span>
          <span class="v">${money(c.total)}${c.budget ? ` <span class="muted small">/ ${money(c.budget)}</span>` : ''}</span></div>
        <div class="bar ${over ? 'over' : ''}"><span style="width:${Math.min(100, (c.total / base) * 100)}%;background:${c.color}"></span></div>
      </div>`;
    }).join('')}</div>` : '';

  const tp = hidden() ? [] : tips(state, m);
  const tipsHtml = tp.length ? `
    <div class="section-title">Dicas da Oli</div>
    <div class="card">${tp.map((x) => `<div class="tip"><span class="avatar">Oli</span><p>${esc(x)}</p></div>`).join('')}</div>` : '';

  return `<div class="stack">
    ${installBanner()}
    <div class="greeting"><span class="avatar">Oli</span><p>${greet}</p></div>
    <div class="seg" role="tablist">
      <button type="button" class="${ui.view === 'mes' ? 'on' : ''}" data-action="view" data-view="mes">Mês</button>
      <button type="button" class="${ui.view === 'quinzenas' ? 'on' : ''}" data-action="view" data-view="quinzenas">Quinzenas</button>
    </div>
    ${ui.view === 'mes' ? heroMes : quinzCard(1) + quinzCard(2)}
  </div>
  ${alertsHtml}${catsHtml}${tipsHtml}`;
}

// ---------------------------------------------------------------------------
// Lançamentos
// ---------------------------------------------------------------------------

function pageLancamentos() {
  const m = ui.month;
  const f = ui.filters;
  let items = monthItems(state, m);
  const all = items;
  if (f.status === 'apagar') items = items.filter((i) => i.status !== 'pago');
  if (f.status === 'pagos') items = items.filter((i) => i.status === 'pago');
  if (f.cat) items = items.filter((i) => (i.categoryId || '') === f.cat);
  if (f.type) items = items.filter((i) => i.type === f.type);
  if (f.person) {
    items = items.filter((i) => (f.person === PIX ? !i.isCard : cardById(state, i.payment)?.personId === f.person));
  }

  const sel = (key, label, opts) => `<label class="pill-select ${f[key] ? 'active' : ''}">
    <select data-filter="${key}" aria-label="${label}">
      <option value="">${label}</option>
      ${opts.map(([v, l]) => `<option value="${esc(v)}" ${f[key] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
    </select></label>`;

  const filters = `<div class="filters">
    <div class="seg">
      ${[['todos', 'Todos'], ['apagar', 'A pagar'], ['pagos', 'Pagos']].map(([v, l]) => `<button type="button" class="${f.status === v ? 'on' : ''}" data-action="filter-status" data-v="${v}">${l}</button>`).join('')}
    </div>
    <div class="filter-selects">
      ${sel('cat', 'Categoria', state.categories.map((c) => [c.id, c.name]))}
      ${sel('person', 'Pessoa', [...state.people.map((p) => [p.id, p.name]), [PIX, 'Pix (eu)']])}
      ${sel('type', 'Tipo', Object.entries(TIPOS))}
      ${f.cat || f.person || f.type ? '<button type="button" class="btn small ghost" data-action="filter-clear">Limpar</button>' : ''}
    </div>
  </div>`;

  const sumOf = (arr) => arr.reduce((a, i) => a + i.amount, 0);
  const totalAll = sumOf(all);
  const paidAll = sumOf(all.filter((i) => i.status === 'pago'));
  const header = `<p class="summary-line">${all.length} lançamentos · <b>${money(paidAll)}</b> pagos de ${money(totalAll)}</p>`;

  const fixos = items.filter((i) => !i.isCard);
  const cartoes = items.filter((i) => i.isCard);
  let html = '';
  if (fixos.length) {
    html += `<div class="section-title"><span>Fixos · Pix</span><span class="right">${money(sumOf(fixos))}</span></div>
      <div class="card flush">${fixos.map(itemRow).join('')}</div>`;
  }
  if (cartoes.length) {
    html += `<div class="section-title"><span>Cartões</span><span class="right">${money(sumOf(cartoes))}</span></div>`;
    const order = [...state.cards].sort((a, b) => cardQuinzena(a) - cardQuinzena(b) || (a.day || 0) - (b.day || 0));
    const ids = [...order.map((c) => c.id), ...new Set(cartoes.map((i) => i.payment))];
    const seen = new Set();
    for (const cid of ids) {
      if (seen.has(cid)) continue;
      seen.add(cid);
      const its = cartoes.filter((i) => i.payment === cid);
      if (!its.length) continue;
      html += `<div class="card flush" style="margin-top:10px">
        <div class="group-head"><span>${icon('card', 16, 'style="vertical-align:-3px;margin-right:6px"')}${esc(paymentLabel(state, cid))}</span><span class="v">${money(sumOf(its))}</span></div>
        ${its.map(itemRow).join('')}</div>`;
    }
  }
  if (!items.length) {
    html += `<div class="card" style="margin-top:14px">${emptyBox(all.length ? 'Nada com esses filtros.' : `Nenhum lançamento em ${monthLabel(m)}.<br>Toque no + para adicionar.`)}</div>`;
  }
  const skipped = skippedEntries(state, m);
  if (skipped.length && f.status === 'todos') {
    html += `<div class="section-title">Pulados neste mês</div>
      <div class="card flush">${skipped.map((e) => `<div class="row static skipped">
        <div class="body"><div class="txt"><div class="title">${esc(fieldsAt(e, m).name)}</div><div class="sub">não entra em ${monthLabel(m)}</div></div>
        <button type="button" class="btn small soft" data-action="unskip" data-id="${e.id}">Voltar</button></div></div>`).join('')}</div>`;
  }
  return filters + header + html;
}

// ---------------------------------------------------------------------------
// Pessoas
// ---------------------------------------------------------------------------

function pagePessoas() {
  const m = ui.month;
  const items = monthItems(state, m).filter((i) => i.isCard);
  const total = items.reduce((a, i) => a + i.amount, 0);
  const paid = items.filter((i) => i.status === 'pago').reduce((a, i) => a + i.amount, 0);
  if (!state.cards.length) {
    return `<div class="card" style="margin-top:8px">${emptyBox('Nenhum cartão cadastrado.<br>Adicione em Mais › Ajustes.')}</div>`;
  }
  const order = [...state.cards].sort((a, b) => cardQuinzena(a) - cardQuinzena(b) || (a.day || 0) - (b.day || 0) || a.name.localeCompare(b.name));
  const cardsHtml = order.map((c) => {
    const its = items.filter((i) => i.payment === c.id);
    const person = personById(state, c.personId);
    const sub = `${c.day ? `Paga dia ${c.day}` : 'Sem dia fixo'} · ${cardQuinzena(c)}ª quinzena${person && person.name !== c.name ? ` · ${esc(person.name)}` : ''}`;
    if (!its.length) {
      return `<div class="card"><div class="person-head"><div><h3>${esc(c.name)}</h3><div class="muted small">${sub}</div></div>
        <div class="muted small" style="padding-top:4px">Nada em ${monthLabel(m)}</div></div></div>`;
    }
    const t = its.reduce((a, i) => a + i.amount, 0);
    const allPaid = its.every((i) => i.status === 'pago');
    const late = its.some((i) => i.status === 'atrasado');
    const nPaid = its.filter((i) => i.status === 'pago').length;
    const statusTxt = allPaid ? `<span class="pos">${icon('check', 14, 'style="vertical-align:-2px"')} Tudo pago</span>`
      : late ? '<span class="neg">Atrasado</span>' : `${nPaid} de ${its.length} pagos`;
    return `<div class="card">
      <div class="person-head">
        <div><h3>${esc(c.name)}</h3><div class="muted small">${sub}</div></div>
        <div><div class="total num">${money(t)}</div><div class="small muted" style="text-align:right">${statusTxt}</div></div>
      </div>
      <ul class="mini-list">${its.map((i) => `<li class="${i.status}">
        <span class="n"><span class="dot" style="background:${catColor(i.categoryId)}"></span><span>${esc(i.name)}${i.n ? ` <span class="muted">${i.payoff ? 'quitação' : `${i.k}/${i.n}`}</span>` : ''}</span></span>
        <span class="num">${money(i.amount)}</span></li>`).join('')}</ul>
      <div class="btn-row">
        <button type="button" class="btn ${allPaid ? '' : 'soft'}" data-action="card-paid" data-id="${c.id}">${allPaid ? 'Desmarcar' : `${icon('check', 18)} Paguei`}</button>
        <button type="button" class="btn" data-action="card-copy" data-id="${c.id}">${icon('copy', 18)} Copiar resumo</button>
      </div>
    </div>`;
  }).join('');
  return `<p class="summary-line" style="margin-bottom:12px">Cartões em ${monthLabel(m)} · <b>${money(paid)}</b> pagos de ${money(total)}</p>
    <div class="stack">${cardsHtml}</div>`;
}

// ---------------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------------

function pageMetas() {
  const m = ui.month;
  const totalSaved = state.contributions.filter((c) => c.month <= m).reduce((a, c) => a + c.amount, 0);
  const thisMonth = contributionsFor(state, m);
  const thisTotal = thisMonth.reduce((a, c) => a + c.amount, 0);
  const goalsHtml = state.goals.map((g) => {
    const s = goalStats(state, g, m);
    return `<button type="button" class="card" style="width:100%;text-align:left;display:block" data-action="edit-goal" data-id="${g.id}">
      <div class="goal-top"><h3><span class="dot" style="background:${g.color}"></span>${esc(g.name)}</h3><span class="num" style="font-weight:700">${money(s.saved)}</span></div>
      ${s.target ? `<div class="bar" style="margin-top:10px;height:10px"><span style="width:${s.progress * 100}%;background:${g.color}"></span></div>` : ''}
      <div class="goal-meta">
        ${s.target ? `<span>${Math.round(s.progress * 100)}% de ${money(s.target)}</span>` : '<span>Sem meta definida · toque para editar</span>'}
        ${s.target && s.falta > 0 ? `<span>Faltam ${money(s.falta)}</span>` : s.target ? '<span class="pos">Meta alcançada!</span>' : ''}
      </div>
      ${s.perMonth ? `<div class="goal-meta"><span>Guardar ${money(s.perMonth)}/mês até ${monthLabel(g.deadline)}</span></div>` : ''}
    </button>`;
  }).join('');
  const aportes = thisMonth.length ? `
    <div class="section-title"><span>Aportes de ${monthLabel(m)}</span><span class="right">${money(thisTotal)}</span></div>
    <div class="card flush">${thisMonth.map((c) => {
      const g = state.goals.find((x) => x.id === c.goalId);
      return `<button type="button" class="row static" style="width:100%" data-action="del-aporte" data-id="${c.id}"><div class="body">
        <span class="dot" style="background:${g?.color || '#ccc'}"></span>
        <div class="txt"><div class="title">${esc(g?.name || 'Objetivo')}</div><div class="sub">${c.quinzena || 2}ª quinzena</div></div>
        <div class="amt">${money(c.amount)}</div></div></button>`;
    }).join('')}</div>` : '';
  return `<div class="stack" style="margin-top:8px">
    <div class="card hero">
      <div class="big-label">Total guardado até ${monthLabel(m)}</div>
      <div class="big num">${money(totalSaved)}</div>
      <div class="muted small">${thisTotal ? `${money(thisTotal)} planejados em ${monthLabel(m)} (já descontados da sobra)` : `Nenhum aporte em ${monthLabel(m)} ainda`}</div>
      <div class="btn-row"><button type="button" class="btn primary" data-action="add-aporte">${icon('plus', 18)} Adicionar aporte</button></div>
    </div>
  </div>
  <div class="section-title"><span>Objetivos</span><button type="button" class="right" style="color:var(--accent-ink)" data-action="new-goal">+ Novo</button></div>
  <div class="stack">${goalsHtml}</div>
  ${aportes}`;
}

// ---------------------------------------------------------------------------
// Mais: menu, Parcelas, Projeção, Ajustes, Backup
// ---------------------------------------------------------------------------

function pageMais() {
  if (ui.mais === 'parcelas') return pageParcelas();
  if (ui.mais === 'projecao') return pageProjecao();
  if (ui.mais === 'ajustes') return pageAjustes();
  if (ui.mais === 'backup') return pageBackup();
  const item = (id, ic, t, s) => `<button type="button" class="menu-item" data-action="mais" data-id="${id}">
    <span class="mi-ic">${icon(ic, 20)}</span><span class="mi-t"><div>${t}</div><div class="muted small">${s}</div></span><span class="chev">${icon('chevR', 20)}</span></button>`;
  const days = daysSince(state.settings.lastBackup);
  return `<div class="card flush" style="margin-top:8px">
    ${item('parcelas', 'layers', 'Parcelas', 'Parcelamentos ativos e quando terminam')}
    ${item('projecao', 'chart', 'Projeção', 'Sobra prevista nos próximos 12 meses')}
    ${item('ajustes', 'sliders', 'Ajustes', 'Salário, cartões, categorias')}
    ${item('backup', 'cloud', 'Backup', days === null ? 'Nenhum backup ainda' : `Último há ${days === 0 ? 'menos de 1 dia' : `${days} ${days === 1 ? 'dia' : 'dias'}`}`)}
  </div>
  <p class="muted small" style="text-align:center;margin-top:24px">Oli · seus dados ficam só neste aparelho.</p>`;
}

function pageParcelas() {
  const m = ui.month;
  const list = activeParcelados(state, m);
  if (!list.length) return `<div class="card" style="margin-top:8px">${emptyBox('Nenhum parcelamento ativo.')}</div>`;
  const perMonth = list.filter((x) => occurs(x.entry, m)).reduce((a, x) => a + fieldsAt(x.entry, m).amount, 0);
  const remaining = list.reduce((a, x) => a + x.info.remaining, 0);
  const soon = list.filter((x) => monthDiff(m, x.info.endMonth) <= 2);
  const rest = list.filter((x) => monthDiff(m, x.info.endMonth) > 2);
  const card = ({ entry: e, info, name }) => {
    const f = fieldsAt(e, m < e.startMonth ? e.startMonth : m);
    const future = m < e.startMonth;
    return `<button type="button" class="card" style="width:100%;text-align:left;display:block" data-action="edit" data-id="${e.id}">
      <div class="goal-top"><h3 style="font-size:16px"><span class="dot" style="background:${catColor(f.categoryId)}"></span>${esc(name)}</h3><span class="num" style="font-weight:700">${money(info.amount)}<span class="muted small" style="font-weight:500">/mês</span></span></div>
      <div class="bar" style="margin-top:10px"><span style="width:${info.progress * 100}%;background:${catColor(f.categoryId)}"></span></div>
      <div class="goal-meta"><span>${future ? `começa em ${monthLabel(e.startMonth)}` : `${info.k} de ${info.n}`} · termina ${monthLabel(info.endMonth)}</span><span>restam ${money(info.remaining)}</span></div>
      <div class="goal-meta" style="margin-top:2px"><span>${esc(paymentLabel(state, f.payment))}</span></div>
    </button>`;
  };
  return `<div class="card hero" style="margin-top:8px">
      <div class="big-label">Parcelas em ${monthLabel(m)} · ${list.length} parcelamentos ativos</div>
      <div class="big num">${money(perMonth)}</div>
      <div class="muted small">Falta pagar ${money(remaining)} no total</div>
    </div>
    ${soon.length ? `<div class="section-title">Terminam nos próximos 3 meses</div><div class="stack">${soon.map(card).join('')}</div>` : ''}
    ${rest.length ? `<div class="section-title">Demais</div><div class="stack">${rest.map(card).join('')}</div>` : ''}`;
}

function shortMoney(c) {
  const v = c / 100;
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1).replace('.', ',')}k`;
  return String(Math.round(v));
}

function pageProjecao() {
  const rows = projection(state, ui.month, 12);
  const W = 360; const H = 210; const top = 24; const bottom = 24; const pad = 6;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.entradas, r.comprometido + r.reserva)));
  const bw = (W - pad * 2) / rows.length;
  const barW = bw * 0.64;
  const scale = (v) => (v / max) * (H - top - bottom);
  const base = H - bottom;
  let bars = '';
  rows.forEach((r, i) => {
    const x = pad + i * bw + (bw - barW) / 2;
    const used = r.comprometido + r.reserva;
    const hUsed = scale(Math.min(used, r.entradas));
    const hSobra = scale(Math.max(0, r.sobra));
    const hOver = scale(Math.max(0, -r.sobra));
    bars += `<rect x="${x}" y="${base - hUsed}" width="${barW}" height="${hUsed}" rx="3" fill="#E1DCD2"/>`;
    if (hSobra > 0) bars += `<rect x="${x}" y="${base - hUsed - hSobra}" width="${barW}" height="${hSobra}" rx="3" fill="#23A094"/>`;
    if (hOver > 0) bars += `<rect x="${x}" y="${base - hUsed - hOver}" width="${barW}" height="${hOver}" rx="3" fill="#D2584D"/>`;
    const labelY = base - hUsed - Math.max(hSobra, hOver) - 5;
    if (!hidden()) bars += `<text x="${x + barW / 2}" y="${labelY}" text-anchor="middle" font-size="9.5" font-weight="650" fill="${r.sobra >= 0 ? '#157A70' : '#D2584D'}">${shortMoney(r.sobra)}</text>`;
    bars += `<text x="${x + barW / 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#8A8F8A">${monthLabel(r.month).split('/')[0]}</text>`;
  });
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Sobra prevista nos próximos 12 meses">${bars}</svg>`;
  const table = `<table class="table"><thead><tr><th>Mês</th><th>Comprometido</th><th>Sobra</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${monthLabel(r.month)}</td><td>${money(r.comprometido + r.reserva)}</td><td class="${r.sobra >= 0 ? 'pos' : 'neg'}" style="font-weight:650">${money(r.sobra)}</td></tr>`).join('')}
  </tbody></table>`;
  return `<div class="card chart" style="margin-top:8px">
      <div class="big-label muted small" style="font-weight:600">Próximos 12 meses a partir de ${monthLabel(ui.month)}</div>
      ${svg}
      <div class="legend"><span><span class="dot" style="background:#23A094"></span>Sobra</span><span><span class="dot" style="background:#E1DCD2"></span>Comprometido</span><span><span class="dot" style="background:#D2584D"></span>Falta</span></div>
    </div>
    <div class="card" style="margin-top:14px">${table}</div>`;
}

function pageAjustes() {
  const s = state.settings;
  const cardsByPerson = state.people.map((p) => ({ p, cards: state.cards.filter((c) => c.personId === p.id) }));
  return `
  <div class="section-title">Você</div>
  <div class="card flush">
    <button type="button" class="set-row" data-action="set-name"><span class="l">Seu nome</span><span class="r">${esc(s.userName || 'não informado')} ${icon('chevR', 18)}</span></button>
    <button type="button" class="set-row" data-action="toggle-hide"><span class="l">Ocultar valores</span><span class="switch ${s.hideValues ? 'on' : ''}"></span></button>
  </div>

  <div class="section-title">Salário</div>
  <div class="card flush">
    <button type="button" class="set-row" data-action="set-salary-default"><span class="l">Padrão por quinzena</span><span class="r">${money(s.salaryDefault)} ${icon('chevR', 18)}</span></button>
    <button type="button" class="set-row" data-action="edit-salary"><span class="l">Salário de ${monthLabel(ui.month)}</span><span class="r">${money(salaryFor(state, ui.month).q1 + salaryFor(state, ui.month).q2)} ${icon('chevR', 18)}</span></button>
  </div>
  <p class="hint">Dá para informar o valor em dólar e a cotação para calcular em reais.</p>

  <div class="section-title"><span>Pessoas e cartões</span><button type="button" class="right" style="color:var(--accent-ink)" data-action="new-card">+ Cartão</button></div>
  <div class="card flush">
    ${cardsByPerson.map(({ p, cards }) => `
      <button type="button" class="set-row" data-action="edit-person" data-id="${p.id}"><span class="l" style="font-weight:650">${icon('users', 18)} ${esc(p.name)}</span><span class="r">${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'} ${icon('chevR', 18)}</span></button>
      ${cards.map((c) => `<button type="button" class="set-row" data-action="edit-card" data-id="${c.id}" style="padding-left:44px"><span class="l">${icon('card', 18)} <div>${esc(c.name)}</div></span><span class="r">${c.day ? `dia ${c.day}` : 'sem dia'} · ${cardQuinzena(c)}ª ${icon('chevR', 18)}</span></button>`).join('')}
    `).join('') || '<div class="empty">Nenhuma pessoa ainda.</div>'}
  </div>

  <div class="section-title"><span>Categorias</span><button type="button" class="right" style="color:var(--accent-ink)" data-action="new-cat">+ Categoria</button></div>
  <div class="card flush">
    ${state.categories.map((c) => `<button type="button" class="set-row" data-action="edit-cat" data-id="${c.id}"><span class="l"><span class="dot" style="background:${c.color}"></span><div>${esc(c.name)}</div></span><span class="r">${c.budget ? money(c.budget) : ''} ${icon('chevR', 18)}</span></button>`).join('')}
  </div>

  <div class="section-title">Dados</div>
  <div class="card flush">
    <button type="button" class="set-row" data-action="mais" data-id="backup"><span class="l">${icon('cloud', 18)} Backup</span><span class="r">${icon('chevR', 18)}</span></button>
    <button type="button" class="set-row" data-action="wipe"><span class="l neg">${icon('trash', 18)} Apagar todos os dados</span></button>
  </div>`;
}

function pageBackup() {
  const days = daysSince(state.settings.lastBackup);
  const last = days === null ? 'Você ainda não fez nenhum backup.'
    : `Último backup há ${days === 0 ? 'menos de 1 dia' : `${days} ${days === 1 ? 'dia' : 'dias'}`}.`;
  return `
  <div class="card" style="margin-top:8px">
    <div class="tip"><span class="avatar">Oli</span><p>${last} Seus dados ficam só neste iPhone. Guarde o arquivo de backup no iCloud Drive ou mande para você mesma.</p></div>
    <div class="btn-row"><button type="button" class="btn primary" data-action="export-json">${icon('share', 18)} Exportar backup</button></div>
  </div>
  <div class="section-title">Importar</div>
  <div class="card">
    <p class="muted small" style="margin:0 0 10px">Substitui todos os dados atuais pelos do arquivo.</p>
    <button type="button" class="btn block" data-action="import-file">${icon('upload', 18)} Escolher arquivo</button>
    <button type="button" class="btn block ghost" style="margin-top:8px" data-action="import-paste">Colar o texto do backup</button>
  </div>
  <div class="section-title">Planilha (CSV para Excel)</div>
  <div class="card">
    <div class="btn-row" style="margin-top:0">
      <button type="button" class="btn" data-action="export-csv-month">${monthLabel(ui.month)}</button>
      <button type="button" class="btn" data-action="export-csv-all">Todos os meses</button>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Adicionar / editar lançamento
// ---------------------------------------------------------------------------

let form = null;
let formSheet = null;

function defaultCard() {
  const last = state.settings.lastCardId;
  if (last && cardById(state, last)) return last;
  return state.cards[0]?.id || PIX;
}

function blankForm(type = 'parcelado', keep = {}) {
  return {
    mode: 'add',
    type,
    name: '',
    amount: '',
    n: '',
    total: '',
    parcela: '',
    lastEdited: [],
    parcelMode: 'first',
    firstMonth: ui.month,
    currentK: '',
    payment: type === 'fixo' ? PIX : defaultCard(),
    categoryId: null,
    day: '',
    quinzena: 1,
    note: '',
    startMonth: ui.month,
    ...keep,
  };
}

function formFromEntry(e, mode) {
  const m = inRange(e, ui.month) ? ui.month : (ui.month < e.startMonth ? e.startMonth : entryEnd(e) || e.startMonth);
  const f = fieldsAt(e, m);
  const n = e.installments || '';
  const fm = {
    mode,
    entryId: mode === 'edit' ? e.id : null,
    editMonth: m,
    original: f,
    type: e.type,
    name: f.name,
    amount: formatNumber(f.amount),
    n: String(n),
    parcela: formatNumber(f.amount),
    total: n ? formatNumber(f.amount * n) : '',
    lastEdited: ['n', 'parcela'],
    parcelMode: 'first',
    firstMonth: e.startMonth,
    currentK: '',
    payment: f.payment,
    categoryId: f.categoryId,
    day: f.day ? String(f.day) : '',
    quinzena: f.quinzena || 1,
    note: f.note || '',
    startMonth: e.startMonth,
  };
  if (mode === 'add') {
    fm.firstMonth = ui.month;
    fm.startMonth = ui.month;
  }
  return fm;
}

function openEntryForm(opts = {}) {
  if (opts.entryId) {
    const e = state.entries.find((x) => x.id === opts.entryId);
    if (!e) return;
    form = formFromEntry(e, opts.mode || 'edit');
  } else {
    form = blankForm();
  }
  const title = form.mode === 'edit' ? `Editar${form.type !== 'unica' ? ` · ${monthLabel(form.editMonth)}` : ''}` : 'Nova despesa';
  formSheet = openSheet({ title, cls: 'entry', onClose: () => { form = null; formSheet = null; } });
  renderForm();
  if (form.mode === 'add' && !opts.entryId) setTimeout(() => formSheet?.el.querySelector('[data-f="name"]')?.focus(), 320);
}

function formValues() {
  const errors = [];
  const name = form.name.trim();
  if (!name) errors.push('nome');
  let amount;
  let installments = null;
  let startMonth = form.startMonth;
  if (form.type === 'parcelado') {
    installments = parseInt(form.n, 10);
    amount = parseBRL(form.parcela);
    if (!(installments >= 1 && installments <= 240)) { errors.push('parcelas'); installments = null; }
    if (form.parcelMode === 'first') startMonth = form.firstMonth;
    else {
      const k = parseInt(form.currentK, 10);
      if (!(k >= 1) || (installments && k > installments)) errors.push('parcela atual');
      else startMonth = addMonths(ui.month, -(k - 1));
    }
  } else {
    amount = parseBRL(form.amount);
  }
  if (!(amount > 0)) errors.push('valor');
  const isPix = form.payment === PIX;
  let day = isPix ? parseInt(form.day, 10) : NaN;
  day = day >= 1 && day <= 31 ? day : null;
  return {
    errors,
    data: {
      type: form.type,
      name,
      amount,
      installments,
      startMonth,
      categoryId: form.categoryId || null,
      payment: form.payment,
      day,
      quinzena: isPix && !day ? form.quinzena : null,
      note: form.note.trim(),
    },
  };
}

function previewText() {
  const { errors, data: d } = formValues();
  if (errors.length) {
    const map = { nome: 'o nome', valor: 'o valor', parcelas: 'o número de parcelas', 'parcela atual': 'a parcela atual' };
    return { warn: true, text: `Falta preencher ${errors.map((e) => map[e]).join(', ')}.` };
  }
  const pay = d.payment === PIX ? 'Pix' : paymentLabel(state, d.payment);
  const dayTxt = d.day ? `dia ${d.day}` : '';
  let parts;
  if (d.type === 'parcelado') {
    const end = addMonths(d.startMonth, d.installments - 1);
    parts = [`${d.installments}x de ${formatBRL(d.amount)}`, `${monthLabel(d.startMonth)} a ${monthLabel(end)}`, pay];
  } else if (d.type === 'unica') {
    parts = [formatBRL(d.amount), monthLabel(d.startMonth), pay];
  } else {
    parts = [`${formatBRL(d.amount)} por mês`, dayTxt, pay, `desde ${monthLabel(d.startMonth)}`];
  }
  return { warn: false, text: parts.filter(Boolean).join(' · ') };
}

function updatePreview() {
  const el = formSheet?.el.querySelector('#preview');
  if (!el) return;
  const p = previewText();
  el.className = `preview ${p.warn ? 'warn' : ''}`;
  el.innerHTML = `${icon(p.warn ? 'alert' : 'check', 18)}<span>${esc(p.text)}</span>`;
  const saveBtns = formSheet.el.querySelectorAll('[data-action="form-save"], [data-action="form-save-more"]');
  saveBtns.forEach((b) => { b.disabled = p.warn; });
}

function renderForm() {
  if (!form || !formSheet) return;
  const scroll = formSheet.body.scrollTop;
  const edit = form.mode === 'edit';
  const t = form.type;
  const isPix = form.payment === PIX;
  const chip = (f, v, label, on, extra = '') => `<button type="button" class="chip ${extra} ${on ? 'on' : ''}" data-action="f-set" data-f="${f}" data-v="${esc(v)}" ${edit && f === 'type' ? 'disabled' : ''}>${label}</button>`;

  const cardsOrder = [...state.cards].sort((a, b) => cardQuinzena(a) - cardQuinzena(b) || (a.day || 0) - (b.day || 0));
  const payChips = [
    ...(t === 'fixo' ? [chip('payment', PIX, 'Pix (eu)', isPix)] : []),
    ...cardsOrder.map((c) => chip('payment', c.id, esc(c.name), form.payment === c.id)),
    ...(t !== 'fixo' ? [chip('payment', PIX, 'Pix (eu)', isPix)] : []),
  ].join('');

  let valueBlock;
  if (t === 'parcelado') {
    valueBlock = `
      <div class="field"><div class="grid-3">
        <div><span class="mini-label">Parcelas</span><input class="input" data-f="n" inputmode="numeric" pattern="[0-9]*" placeholder="10" value="${esc(form.n)}" aria-label="Número de parcelas"></div>
        <div><span class="mini-label">Valor total</span><input class="input" data-f="total" inputmode="decimal" placeholder="0,00" value="${esc(form.total)}" aria-label="Valor total"></div>
        <div><span class="mini-label">Parcela</span><input class="input" data-f="parcela" inputmode="decimal" placeholder="0,00" value="${esc(form.parcela)}" aria-label="Valor da parcela"></div>
      </div><p class="hint">Preencha dois e eu calculo o terceiro.</p></div>
      <div class="field"><span class="label">Parcelas</span>
        <div class="seg" style="margin-bottom:8px">
          <button type="button" class="${form.parcelMode === 'first' ? 'on' : ''}" data-action="f-set" data-f="parcelMode" data-v="first">Mês da 1ª parcela</button>
          <button type="button" class="${form.parcelMode === 'current' ? 'on' : ''}" data-action="f-set" data-f="parcelMode" data-v="current">Já estou na parcela…</button>
        </div>
        ${form.parcelMode === 'first' ? stepper(form.firstMonth, 'fm')
          : `<div class="input-wrap"><input class="input" data-f="currentK" inputmode="numeric" pattern="[0-9]*" placeholder="Ex.: 4" value="${esc(form.currentK)}" aria-label="Parcela atual"></div>
             <p class="hint">Número da parcela que cai em ${monthLabel(ui.month)}.</p>`}
      </div>`;
  } else {
    valueBlock = `<div class="field"><label>Valor${t === 'fixo' || t === 'assinatura' ? ' por mês' : ''}</label>
      <div class="input-wrap"><span class="prefix">R$</span><input class="input money" data-f="amount" inputmode="decimal" placeholder="0,00" value="${esc(form.amount)}" aria-label="Valor"></div></div>`;
  }

  const monthBlock = t === 'parcelado' ? '' : `<div class="field"><span class="label">${t === 'unica' ? 'Mês' : 'Começa em'}</span>${stepper(form.startMonth, 'sm')}</div>`;

  const dayBlock = isPix ? `<div class="field"><div class="grid-2">
      <div><span class="mini-label">Dia de vencimento (opcional)</span><input class="input" data-f="day" inputmode="numeric" pattern="[0-9]*" placeholder="—" value="${esc(form.day)}" aria-label="Dia de vencimento"></div>
      <div><span class="mini-label">Quinzena</span><div class="chips" id="quinz-chips">${parseInt(form.day, 10) ? `<span class="chip on">${quinzenaFromDay(parseInt(form.day, 10))}ª (pelo dia)</span>`
        : `${chip('quinzena', 1, '1ª', form.quinzena !== 2)}${chip('quinzena', 2, '2ª', form.quinzena === 2)}`}</div></div>
    </div></div>` : '';

  const e = edit ? state.entries.find((x) => x.id === form.entryId) : null;
  let actions = '';
  if (edit && e) {
    const m = form.editMonth;
    const list = [`<button type="button" class="btn block" data-action="form-dup">${icon('dup', 18)} Duplicar</button>`];
    if (e.type === 'fixo' || e.type === 'assinatura') {
      list.push(`<button type="button" class="btn block" data-action="form-skip">${icon('skip', 18)} Pular ${monthLabel(m)}</button>`);
      list.push(`<button type="button" class="btn block" data-action="form-end">${icon('stop', 18)} Encerrar ${e.type === 'assinatura' ? 'assinatura' : 'gasto fixo'}</button>`);
    }
    if (e.type === 'parcelado' && m < entryEnd(e)) {
      list.push(`<button type="button" class="btn block" data-action="form-payoff">${icon('bolt', 18)} Quitar antecipado</button>`);
    }
    list.push(`<button type="button" class="btn block danger" data-action="form-delete">${icon('trash', 18)} Excluir</button>`);
    const endTxt = e.type === 'parcelado' ? `Termina em ${monthLabel(entryEnd(e))}.` : e.endMonth ? `Último mês: ${monthLabel(e.endMonth)}.` : '';
    actions = `<div class="actions-list">${endTxt ? `<p class="hint" style="margin-top:0">${endTxt}</p>` : ''}${list.join('')}</div>`;
  }

  formSheet.body.innerHTML = `
    <div class="type-grid">${Object.entries(TIPOS).map(([k, l]) => chip('type', k, l, t === k, 'type')).join('')}</div>
    <div class="field"><label for="f-name">Nome</label><input id="f-name" class="input" data-f="name" placeholder="Ex.: Tênis, Netflix, Luz" value="${esc(form.name)}" autocomplete="off" enterkeyhint="next"></div>
    ${valueBlock}
    <div class="field"><span class="label">${t === 'fixo' ? 'Pagamento' : 'Cartão'}</span><div class="chips scroll">${payChips}</div>
      ${!state.cards.length && t !== 'fixo' ? '<p class="hint">Cadastre cartões em Mais › Ajustes.</p>' : ''}</div>
    ${dayBlock}
    <div class="field"><span class="label">Categoria</span><div class="chips">
      ${state.categories.map((c) => chip('categoryId', c.id, `<span class="dot" style="background:${c.color}"></span>${esc(c.name)}`, form.categoryId === c.id)).join('')}
    </div></div>
    ${monthBlock}
    <div class="field"><label for="f-note">Observação</label><input id="f-note" class="input" data-f="note" placeholder="Opcional" value="${esc(form.note)}" autocomplete="off"></div>
    <div id="preview" class="preview"></div>
    ${actions}`;
  formSheet.setFoot(edit
    ? '<div class="btn-row"><button type="button" class="btn primary" data-action="form-save">Salvar</button></div>'
    : '<div class="btn-row"><button type="button" class="btn soft" data-action="form-save-more">Salvar e outra</button><button type="button" class="btn primary" data-action="form-save">Salvar</button></div>');
  formSheet.body.scrollTop = scroll;
  updatePreview();
}

function onFormInput(el) {
  const f = el.dataset.f;
  form[f] = el.value;
  if (['n', 'total', 'parcela'].includes(f)) {
    form.lastEdited = [...form.lastEdited.filter((x) => x !== f), f].slice(-2);
    const target = ['n', 'total', 'parcela'].find((x) => !form.lastEdited.includes(x));
    const n = parseInt(form.n, 10);
    const total = parseBRL(form.total);
    const parc = parseBRL(form.parcela);
    let val = null;
    if (target === 'parcela' && n > 0 && total > 0) val = formatNumber(Math.round(total / n));
    if (target === 'total' && n > 0 && parc > 0) val = formatNumber(parc * n);
    if (target === 'n' && total > 0 && parc > 0) val = String(Math.max(1, Math.round(total / parc)));
    if (val !== null) {
      form[target] = val;
      const inp = formSheet.el.querySelector(`[data-f="${target}"]`);
      if (inp) inp.value = val;
    }
  }
  if (f === 'day') {
    const box = formSheet.el.querySelector('#quinz-chips');
    const d = parseInt(form.day, 10);
    if (box) {
      box.innerHTML = d >= 1 && d <= 31 ? `<span class="chip on">${quinzenaFromDay(d)}ª (pelo dia)</span>`
        : `<button type="button" class="chip ${form.quinzena !== 2 ? 'on' : ''}" data-action="f-set" data-f="quinzena" data-v="1">1ª</button><button type="button" class="chip ${form.quinzena === 2 ? 'on' : ''}" data-action="f-set" data-f="quinzena" data-v="2">2ª</button>`;
    }
  }
  updatePreview();
}

function onFormSet(f, v) {
  if (f === 'type') {
    const old = form.type;
    form.type = v;
    if (v === 'fixo' && old !== 'fixo') form.payment = PIX;
    if (old === 'fixo' && v !== 'fixo' && form.payment === PIX && state.cards.length) form.payment = defaultCard();
    if (v === 'parcelado' && form.amount && !form.parcela) form.parcela = form.amount;
    if (old === 'parcelado' && form.parcela && !form.amount) form.amount = form.parcela;
  } else if (f === 'quinzena') {
    form.quinzena = Number(v);
  } else if (f === 'categoryId') {
    form.categoryId = form.categoryId === v ? null : v;
  } else {
    form[f] = v;
  }
  renderForm();
}

async function saveForm(more = false) {
  const { errors, data } = formValues();
  if (errors.length) return;
  if (data.payment !== PIX) state.settings.lastCardId = data.payment;

  if (form.mode !== 'edit') {
    const e = {
      id: uid('e'),
      type: data.type,
      name: data.name,
      amount: data.amount,
      categoryId: data.categoryId,
      payment: data.payment,
      day: data.day,
      note: data.note,
      quinzena: data.quinzena,
      startMonth: data.startMonth,
      endMonth: null,
      changes: [],
      overrides: {},
      createdAt: new Date().toISOString(),
    };
    if (data.type === 'parcelado') e.installments = data.installments;
    state.entries.push(e);
    save();
    const where = occurs(e, ui.month) ? '' : ` · aparece a partir de ${monthLabel(e.startMonth)}`;
    toast(`${data.name} salvo${where}`);
    if (more) {
      form = blankForm(form.type, { payment: form.payment, categoryId: null });
      renderForm();
      formSheet.el.querySelector('[data-f="name"]')?.focus();
    } else {
      formSheet.close();
    }
    render();
    return;
  }

  // Edição
  const e = state.entries.find((x) => x.id === form.entryId);
  if (!e) return;
  const m = form.editMonth;
  const orig = form.original;
  const changed = {};
  for (const k of FIELDS) {
    const a = data[k] ?? null;
    const b = orig[k] ?? null;
    if (k === 'note' ? (a || '') !== (b || '') : a !== b) changed[k] = data[k];
  }
  const before = deepClone(e);
  let structural = false;
  if (e.type === 'parcelado') {
    if (data.installments !== e.installments || data.startMonth !== e.startMonth) {
      e.installments = data.installments;
      e.startMonth = data.startMonth;
      if (e.endMonth && e.endMonth > entryEnd({ ...e, endMonth: null })) e.endMonth = null;
      structural = true;
    }
  } else if (data.startMonth !== e.startMonth) {
    e.startMonth = data.startMonth;
    if (e.endMonth && e.endMonth < e.startMonth) e.endMonth = null;
    structural = true;
  }

  if (Object.keys(changed).length) {
    if (e.type === 'unica') {
      applyEdit(e, m, changed, 'todos');
    } else {
      const scope = await choose('Aplicar a mudança em…', '', [
        { label: `Só ${monthLabel(m)}`, value: 'mes' },
        { label: `De ${monthLabel(m)} em diante`, value: 'diante', cls: 'primary' },
        { label: 'Todos os meses', value: 'todos' },
      ]);
      if (!scope) {
        Object.assign(e, before);
        return;
      }
      applyEdit(e, m, changed, scope);
    }
  } else if (!structural) {
    formSheet.close();
    return;
  }
  save();
  formSheet?.close();
  toast('Alterações salvas');
  render();
}

async function formAction(action) {
  const e = state.entries.find((x) => x.id === form?.entryId);
  if (!e) return;
  const m = form.editMonth;
  const name = fieldsAt(e, m).name;
  if (action === 'dup') {
    formSheet.close();
    setTimeout(() => openEntryForm({ entryId: e.id, mode: 'add' }), 300);
    return;
  }
  if (action === 'skip') {
    skipMonth(e, m, true);
    save();
    formSheet.close();
    render();
    toast(`${name} não entra em ${monthLabel(m)}`, () => { skipMonth(e, m, false); save(); render(); });
    return;
  }
  if (action === 'end') {
    const opts = [{ label: `Último mês: ${monthLabel(m)}`, value: m, cls: 'primary' }];
    if (m > e.startMonth) opts.push({ label: `Último mês: ${monthLabel(addMonths(m, -1))}`, value: addMonths(m, -1) });
    const last = await choose(`Encerrar ${esc(name)}`, 'Depois do último mês ele some dos próximos meses. O histórico fica.', opts);
    if (!last) return;
    const prev = e.endMonth;
    e.endMonth = last;
    save();
    formSheet.close();
    render();
    toast(`${name} encerrado em ${monthLabel(last)}`, () => { e.endMonth = prev; save(); render(); });
    return;
  }
  if (action === 'payoff') {
    const info = parcelInfo(state, e, m);
    let total = 0;
    for (let mm = m; mm <= info.endMonth; mm = addMonths(mm, 1)) total += fieldsAt(e, mm).amount;
    const ok = await confirmBox(`Quitar ${esc(name)}?`,
      `As parcelas de ${monthLabel(m)} a ${monthLabel(info.endMonth)} (${formatBRL(total)}) entram todas em ${monthLabel(m)} e o parcelamento termina.`, 'Quitar');
    if (!ok) return;
    const before = deepClone(e);
    payoffParcelado(state, e, m);
    save();
    formSheet.close();
    render();
    toast(`${name} quitado`, () => { Object.assign(e, before); save(); render(); });
    return;
  }
  if (action === 'delete') {
    const ok = await confirmBox(`Excluir ${esc(name)}?`,
      e.type === 'unica' ? 'Ele sai da lista.' : 'Ele sai de todos os meses, inclusive os anteriores. Para tirar só de um mês, use "Pular".', 'Excluir', 'danger');
    if (!ok) return;
    const backup = deepClone(e);
    const statusBackup = { ...state.status };
    deleteEntry(state, e.id);
    save();
    formSheet.close();
    render();
    toast(`${name} excluído`, () => { state.entries.push(backup); state.status = statusBackup; save(); render(); });
  }
}

// ---------------------------------------------------------------------------
// Outras folhas: salário, metas, aportes, cartões, categorias, textos
// ---------------------------------------------------------------------------

function valueSheet({ title, label, value = '', kind = 'text', hint = '', placeholder = '', extraButtons = '', onSave, onExtra }) {
  const isMoney = kind === 'money';
  const h = openSheet({
    title,
    body: `<div class="field" style="margin-top:4px"><label>${label}</label>
      <div class="input-wrap">${isMoney ? '<span class="prefix">R$</span>' : ''}<input class="input ${isMoney ? 'money' : ''}" id="vs-input" value="${esc(value)}" placeholder="${esc(placeholder)}"
        ${isMoney ? 'inputmode="decimal"' : kind === 'number' ? 'inputmode="numeric" pattern="[0-9]*"' : ''} autocomplete="off"></div>
      ${hint ? `<p class="hint">${hint}</p>` : ''}</div>${extraButtons ? `<div class="actions-list">${extraButtons}</div>` : ''}`,
    foot: '<div class="btn-row"><button type="button" class="btn primary" data-vs-save>Salvar</button></div>',
  });
  const inp = h.el.querySelector('#vs-input');
  setTimeout(() => inp.focus(), 320);
  h.el.querySelector('[data-vs-save]').onclick = () => { if (onSave(inp.value) !== false) { h.close(); render(); } };
  if (onExtra) h.body.addEventListener('click', (ev) => { const b = ev.target.closest('[data-extra]'); if (b) onExtra(b.dataset.extra, h); });
  return h;
}

function openSalarySheet() {
  const m = ui.month;
  const s = salaryFor(state, m);
  const d = state.settings.salaryDefault;
  const h = openSheet({
    title: `Salário de ${monthLabel(m)}`,
    body: `
      <div class="field" style="margin-top:4px"><div class="grid-2">
        <div><span class="mini-label">1ª quinzena (dia 01)</span><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="s-q1" inputmode="decimal" value="${formatNumber(s.q1)}"></div></div>
        <div><span class="mini-label">2ª quinzena (dia 16)</span><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="s-q2" inputmode="decimal" value="${formatNumber(s.q2)}"></div></div>
      </div><p class="hint">Padrão: ${formatBRL(d)} por quinzena. Mudar aqui vale só para ${monthLabel(m)}.</p></div>
      ${usdBlock()}`,
    foot: `<div class="btn-row"><button type="button" class="btn" data-sal="reset">Usar padrão</button><button type="button" class="btn primary" data-sal="save">Salvar</button></div>`,
  });
  wireUsd(h, (cents) => {
    h.el.querySelector('#s-q1').value = formatNumber(cents);
    h.el.querySelector('#s-q2').value = formatNumber(cents);
  });
  h.el.querySelector('.sheet-foot').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-sal]');
    if (!b) return;
    if (b.dataset.sal === 'reset') delete state.salaries[m];
    else {
      const q1 = parseBRL(h.el.querySelector('#s-q1').value);
      const q2 = parseBRL(h.el.querySelector('#s-q2').value);
      if (q1 === null || q2 === null) { toast('Confira os valores'); return; }
      if (q1 === d && q2 === d) delete state.salaries[m];
      else state.salaries[m] = { q1, q2 };
    }
    save();
    h.close();
    render();
    toast('Salário atualizado');
  });
}

function usdBlock() {
  const s = state.settings;
  return `<div class="card" style="margin-top:16px;padding:14px">
    <div style="font-weight:650;margin-bottom:8px">Calcular pelo dólar</div>
    <div class="grid-2">
      <div><span class="mini-label">US$ por quinzena</span><input class="input" id="usd-amt" inputmode="decimal" value="${formatNumber(s.usdAmount || 90000)}"></div>
      <div><span class="mini-label">Cotação (R$)</span><input class="input" id="usd-rate" inputmode="decimal" placeholder="Ex.: 4,78" value="${s.usdRate ? String(s.usdRate).replace('.', ',') : ''}"></div>
    </div>
    <div class="btn-row"><button type="button" class="btn soft" data-usd>Calcular <span id="usd-out"></span></button></div>
  </div>`;
}

function wireUsd(h, apply) {
  const calc = () => {
    const usd = parseBRL(h.el.querySelector('#usd-amt').value);
    const rate = parseFloat(String(h.el.querySelector('#usd-rate').value).replace(',', '.'));
    if (!(usd > 0) || !(rate > 0)) return null;
    return { usd, rate, cents: Math.round(usd * rate) };
  };
  const out = h.el.querySelector('#usd-out');
  const upd = () => { const c = calc(); out.textContent = c ? `= ${formatBRL(c.cents)}` : ''; };
  h.el.querySelector('#usd-amt').addEventListener('input', upd);
  h.el.querySelector('#usd-rate').addEventListener('input', upd);
  upd();
  h.el.querySelector('[data-usd]').addEventListener('click', () => {
    const c = calc();
    if (!c) { toast('Informe o valor em dólar e a cotação'); return; }
    state.settings.usdAmount = c.usd;
    state.settings.usdRate = c.rate;
    save();
    apply(c.cents);
  });
}

function openSalaryDefaultSheet() {
  const h = openSheet({
    title: 'Salário padrão',
    body: `<div class="field" style="margin-top:4px"><label>Por quinzena</label>
      <div class="input-wrap"><span class="prefix">R$</span><input class="input money" id="sd" inputmode="decimal" value="${formatNumber(state.settings.salaryDefault)}"></div>
      <p class="hint">Vale para todos os meses que você não editou à mão.</p></div>${usdBlock()}`,
    foot: '<div class="btn-row"><button type="button" class="btn primary" data-sd-save>Salvar</button></div>',
  });
  wireUsd(h, (cents) => { h.el.querySelector('#sd').value = formatNumber(cents); });
  h.el.querySelector('[data-sd-save]').onclick = () => {
    const v = parseBRL(h.el.querySelector('#sd').value);
    if (!(v > 0)) { toast('Confira o valor'); return; }
    state.settings.salaryDefault = v;
    save();
    h.close();
    render();
    toast('Salário padrão atualizado');
  };
}

function openGoalSheet(goalId) {
  const g = goalId ? state.goals.find((x) => x.id === goalId) : { id: null, name: '', target: null, deadline: null, color: CORES[6] };
  let color = g.color;
  const h = openSheet({
    title: goalId ? 'Editar objetivo' : 'Novo objetivo',
    body: `
      <div class="field" style="margin-top:4px"><label>Nome</label><input class="input" id="g-name" value="${esc(g.name)}" placeholder="Ex.: Viagem, Reserva"></div>
      <div class="field"><label>Meta (opcional)</label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="g-target" inputmode="decimal" value="${g.target ? formatNumber(g.target) : ''}" placeholder="0,00"></div></div>
      <div class="field"><label>Prazo (opcional)</label><input class="input" id="g-deadline" type="month" value="${g.deadline || ''}"></div>
      <div class="field"><span class="label">Cor</span><div class="swatches">${CORES.slice(0, 12).concat('#23A094').map((c) => `<button type="button" class="swatch ${c === color ? 'on' : ''}" style="background:${c}" data-color="${c}" aria-label="Cor"></button>`).join('')}</div></div>
      ${goalId && state.goals.length > 1 ? '<div class="actions-list"><button type="button" class="btn block danger" data-g-del>Excluir objetivo</button></div>' : ''}`,
    foot: '<div class="btn-row"><button type="button" class="btn primary" data-g-save>Salvar</button></div>',
  });
  h.body.addEventListener('click', async (ev) => {
    const sw = ev.target.closest('[data-color]');
    if (sw) {
      color = sw.dataset.color;
      h.body.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('on', s.dataset.color === color));
    }
    if (ev.target.closest('[data-g-del]')) {
      const n = state.contributions.filter((c) => c.goalId === goalId).length;
      if (!(await confirmBox('Excluir objetivo?', n ? `Os ${n} aportes dele também serão apagados.` : '', 'Excluir', 'danger'))) return;
      state.goals = state.goals.filter((x) => x.id !== goalId);
      state.contributions = state.contributions.filter((c) => c.goalId !== goalId);
      save(); h.close(); render();
    }
  });
  h.el.querySelector('[data-g-save]').onclick = () => {
    const name = h.el.querySelector('#g-name').value.trim();
    if (!name) { toast('Dê um nome ao objetivo'); return; }
    const target = parseBRL(h.el.querySelector('#g-target').value);
    const deadline = h.el.querySelector('#g-deadline').value || null;
    const data = { name, target: target > 0 ? target : null, deadline: /^\d{4}-\d{2}$/.test(deadline || '') ? deadline : null, color };
    if (goalId) Object.assign(g, data);
    else state.goals.push({ id: uid('goal'), ...data });
    save(); h.close(); render();
  };
}

function openAporteSheet() {
  if (!state.goals.length) { openGoalSheet(); return; }
  let goalId = state.goals[0].id;
  let month = ui.month;
  let q = 2;
  const h = openSheet({ title: 'Adicionar aporte', foot: '<div class="btn-row"><button type="button" class="btn primary" data-a-save>Salvar</button></div>' });
  const draw = () => {
    const val = h.body.querySelector('#a-val')?.value || '';
    h.body.innerHTML = `
      <div class="field" style="margin-top:4px"><span class="label">Objetivo</span><div class="chips">${state.goals.map((g) => `<button type="button" class="chip ${g.id === goalId ? 'on' : ''}" data-goal="${g.id}"><span class="dot" style="background:${g.color}"></span>${esc(g.name)}</button>`).join('')}</div></div>
      <div class="field"><label>Valor</label><div class="input-wrap"><span class="prefix">R$</span><input class="input money" id="a-val" inputmode="decimal" placeholder="0,00" value="${esc(val)}"></div></div>
      <div class="field"><div class="grid-2">
        <div><span class="mini-label">Mês</span>${stepper(month, 'am')}</div>
        <div><span class="mini-label">Quinzena</span><div class="chips"><button type="button" class="chip ${q === 1 ? 'on' : ''}" data-q="1">1ª</button><button type="button" class="chip ${q === 2 ? 'on' : ''}" data-q="2">2ª</button></div></div>
      </div><p class="hint">O aporte entra como saída planejada e reduz a sobra do mês.</p></div>`;
  };
  draw();
  setTimeout(() => h.body.querySelector('#a-val')?.focus(), 320);
  h.body.addEventListener('click', (ev) => {
    const g = ev.target.closest('[data-goal]');
    const qq = ev.target.closest('[data-q]');
    const a = ev.target.closest('[data-action]');
    if (g) goalId = g.dataset.goal;
    else if (qq) q = Number(qq.dataset.q);
    else if (a?.dataset.action === 'am-prev') month = addMonths(month, -1);
    else if (a?.dataset.action === 'am-next') month = addMonths(month, 1);
    else return;
    ev.stopPropagation();
    draw();
  });
  h.el.querySelector('[data-a-save]').onclick = () => {
    const v = parseBRL(h.body.querySelector('#a-val').value);
    if (!(v > 0)) { toast('Informe o valor'); return; }
    state.contributions.push({ id: uid('ap'), month, goalId, amount: v, quinzena: q });
    save(); h.close(); render();
    toast(`Aporte de ${formatBRL(v)} em ${monthLabel(month)}`);
  };
}

function openCardSheet(cardId) {
  const c = cardId ? cardById(state, cardId) : { id: null, personId: state.people[0]?.id || null, name: '', day: null };
  let personId = c.personId;
  let newPerson = !state.people.length;
  const h = openSheet({ title: cardId ? 'Editar cartão' : 'Novo cartão', foot: '<div class="btn-row"><button type="button" class="btn primary" data-c-save>Salvar</button></div>' });
  const draw = () => {
    const keep = (id) => h.body.querySelector(id)?.value;
    const name = keep('#c-name') ?? c.name;
    const day = keep('#c-day') ?? (c.day || '');
    const np = keep('#c-person') ?? '';
    h.body.innerHTML = `
      <div class="field" style="margin-top:4px"><span class="label">Pessoa</span><div class="chips">
        ${state.people.map((p) => `<button type="button" class="chip ${!newPerson && p.id === personId ? 'on' : ''}" data-person="${p.id}">${esc(p.name)}</button>`).join('')}
        <button type="button" class="chip ${newPerson ? 'on' : ''}" data-person="__new">+ Nova pessoa</button></div>
        ${newPerson ? `<input class="input" id="c-person" style="margin-top:8px" placeholder="Nome da pessoa" value="${esc(np)}">` : ''}</div>
      <div class="field"><label>Dia de pagamento (opcional)</label><input class="input" id="c-day" inputmode="numeric" pattern="[0-9]*" placeholder="Sem dia = 1ª quinzena" value="${esc(day)}"></div>
      <div class="field"><label>Apelido do cartão</label><input class="input" id="c-name" placeholder="Ex.: Dani · dia 20" value="${esc(name)}"><p class="hint">Se deixar vazio, uso "pessoa · dia".</p></div>
      ${cardId ? '<div class="actions-list"><button type="button" class="btn block danger" data-c-del>Excluir cartão</button></div>' : ''}`;
  };
  draw();
  h.body.addEventListener('click', async (ev) => {
    const p = ev.target.closest('[data-person]');
    if (p) {
      newPerson = p.dataset.person === '__new';
      if (!newPerson) personId = p.dataset.person;
      draw();
      return;
    }
    if (ev.target.closest('[data-c-del]')) {
      const used = state.entries.filter((e) => e.payment === cardId || (e.changes || []).some((ch) => ch.fields.payment === cardId)).length;
      if (used) { await choose('Não dá para excluir ainda', `Este cartão tem ${used} lançamento(s). Mude o cartão deles ou exclua-os antes.`, []); return; }
      if (!(await confirmBox('Excluir cartão?', '', 'Excluir', 'danger'))) return;
      state.cards = state.cards.filter((x) => x.id !== cardId);
      save(); h.close(); render();
    }
  });
  h.el.querySelector('[data-c-save]').onclick = () => {
    let pid = personId;
    let pname;
    if (newPerson) {
      pname = h.body.querySelector('#c-person').value.trim();
      if (!pname) { toast('Informe o nome da pessoa'); return; }
      const existing = state.people.find((x) => x.name.toLowerCase() === pname.toLowerCase());
      if (existing) pid = existing.id;
      else { pid = uid('p'); state.people.push({ id: pid, name: pname }); }
    }
    pname = personById(state, pid)?.name;
    if (!pid) { toast('Escolha a pessoa'); return; }
    const d = parseInt(h.body.querySelector('#c-day').value, 10);
    const day = d >= 1 && d <= 31 ? d : null;
    const name = h.body.querySelector('#c-name').value.trim() || (day ? `${pname} · dia ${day}` : pname);
    if (cardId) Object.assign(c, { personId: pid, name, day });
    else state.cards.push({ id: uid('card'), personId: pid, name, day });
    save(); h.close(); render();
  };
}

function openPersonSheet(personId) {
  const p = personById(state, personId);
  const hasCards = state.cards.some((c) => c.personId === personId);
  valueSheet({
    title: 'Pessoa',
    label: 'Nome',
    value: p.name,
    extraButtons: hasCards ? '' : '<button type="button" class="btn block danger" data-extra="del">Excluir pessoa</button>',
    onSave: (v) => { if (!v.trim()) return false; p.name = v.trim(); save(); return true; },
    onExtra: (x, h) => {
      if (x === 'del') { state.people = state.people.filter((q) => q.id !== personId); save(); h.close(); render(); }
    },
  });
}

function openCategorySheet(catId) {
  const c = catId ? categoryById(state, catId) : { id: null, name: '', color: CORES[state.categories.length % CORES.length], budget: null };
  let color = c.color;
  const h = openSheet({
    title: catId ? 'Editar categoria' : 'Nova categoria',
    body: `
      <div class="field" style="margin-top:4px"><label>Nome</label><input class="input" id="k-name" value="${esc(c.name)}"></div>
      <div class="field"><span class="label">Cor</span><div class="swatches">${CORES.map((x) => `<button type="button" class="swatch ${x === color ? 'on' : ''}" style="background:${x}" data-color="${x}" aria-label="Cor"></button>`).join('')}</div></div>
      <div class="field"><label>Orçamento mensal (opcional)</label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="k-budget" inputmode="decimal" placeholder="Sem limite" value="${c.budget ? formatNumber(c.budget) : ''}"></div></div>
      ${catId ? '<div class="actions-list"><button type="button" class="btn block danger" data-k-del>Excluir categoria</button></div>' : ''}`,
    foot: '<div class="btn-row"><button type="button" class="btn primary" data-k-save>Salvar</button></div>',
  });
  h.body.addEventListener('click', async (ev) => {
    const sw = ev.target.closest('[data-color]');
    if (sw) {
      color = sw.dataset.color;
      h.body.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('on', s.dataset.color === color));
    }
    if (ev.target.closest('[data-k-del]')) {
      const used = state.entries.filter((e) => e.categoryId === catId).length;
      if (!(await confirmBox('Excluir categoria?', used ? `${used} lançamento(s) vão ficar sem categoria.` : '', 'Excluir', 'danger'))) return;
      state.categories = state.categories.filter((x) => x.id !== catId);
      for (const e of state.entries) {
        if (e.categoryId === catId) e.categoryId = null;
        for (const ch of e.changes || []) if (ch.fields.categoryId === catId) ch.fields.categoryId = null;
        for (const ov of Object.values(e.overrides || {})) if (ov.categoryId === catId) ov.categoryId = null;
      }
      save(); h.close(); render();
    }
  });
  h.el.querySelector('[data-k-save]').onclick = () => {
    const name = h.el.querySelector('#k-name').value.trim();
    if (!name) { toast('Dê um nome à categoria'); return; }
    const b = parseBRL(h.el.querySelector('#k-budget').value);
    const data = { name, color, budget: b > 0 ? b : null };
    if (catId) Object.assign(c, data);
    else state.categories.push({ id: `cat-${slug(name)}-${Date.now().toString(36)}`, ...data });
    save(); h.close(); render();
  };
}

// ---------------------------------------------------------------------------
// Backup: exportar e importar
// ---------------------------------------------------------------------------

async function shareOrDownload(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return true;
    }
  } catch (e) {
    if (e.name === 'AbortError') return false;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

async function exportJSON() {
  const now = new Date();
  state.settings.lastBackup = now.toISOString();
  const payload = { app: 'oli', version: 1, exportedAt: now.toISOString(), data: state };
  const ok = await shareOrDownload(`oli-backup-${todayISO(now)}.json`, JSON.stringify(payload, null, 1), 'application/json');
  if (ok) { save(); toast('Backup exportado'); } else { state.settings.lastBackup = storage.load()?.settings?.lastBackup || null; }
  render();
}

async function exportCSV(all) {
  const months = all ? dataMonthRange(state, monthKey()) : [ui.month];
  const csv = `﻿${csvFor(state, months)}`;
  const name = all ? 'oli-todos-os-meses.csv' : `oli-${ui.month}.csv`;
  await shareOrDownload(name, csv, 'text/csv');
}

async function importText(text) {
  let next;
  try {
    next = normalizeState(text);
  } catch (e) {
    await choose('Não consegui importar', esc(e.message || 'O texto não é um JSON válido.'), []);
    return false;
  }
  if (state && state.entries.length) {
    const ok = await confirmBox('Substituir os dados?', `O arquivo tem ${next.entries.length} lançamentos. Tudo o que está no app agora será substituído.`, 'Substituir', 'danger');
    if (!ok) return false;
  }
  state = next;
  save();
  storage.persist();
  closeAllSheets();
  ui.tab = 'inicio';
  ui.mais = null;
  render({ keepScroll: false });
  toast(`Pronto! ${next.entries.length} lançamentos importados.`);
  return true;
}

function pickFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json,text/plain';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    importText(await f.text());
  };
  input.click();
}

function pasteSheet() {
  const h = openSheet({
    title: 'Colar dados',
    body: `<div class="field" style="margin-top:4px"><label>Texto do backup (JSON)</label>
      <textarea class="input" id="paste" style="height:220px;font-size:13px;font-family:ui-monospace,monospace" placeholder='{"app":"oli", ...}'></textarea></div>`,
    foot: '<div class="btn-row"><button type="button" class="btn primary" data-p-ok>Importar</button></div>',
  });
  h.el.querySelector('[data-p-ok]').onclick = async () => {
    const t = h.el.querySelector('#paste').value.trim();
    if (!t) return;
    await importText(t);
  };
}

async function wipeAll() {
  const ok = await confirmBox('Apagar todos os dados?', 'Todos os lançamentos, cartões, metas e ajustes deste aparelho serão apagados. Faça um backup antes.', 'Continuar', 'danger');
  if (!ok) return;
  const h = openSheet({
    title: 'Confirmação final',
    body: `<p class="dialog-msg">Para apagar, digite <b>APAGAR</b> abaixo. Isso não tem volta.</p>
      <input class="input" id="wipe" autocomplete="off" autocapitalize="characters">`,
    foot: '<div class="btn-row"><button type="button" class="btn danger" data-w-ok>Apagar tudo</button></div>',
  });
  h.el.querySelector('[data-w-ok]').onclick = () => {
    if (h.el.querySelector('#wipe').value.trim().toUpperCase() !== 'APAGAR') { toast('Digite APAGAR para confirmar'); return; }
    storage.clear();
    state = null;
    closeAllSheets();
    render();
  };
}

// ---------------------------------------------------------------------------
// Ações (cliques)
// ---------------------------------------------------------------------------

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

const ACTIONS = {
  tab: (el) => { ui.tab = el.dataset.tab; ui.mais = null; render({ keepScroll: false }); },
  'month-prev': () => { ui.month = addMonths(ui.month, -1); render(); },
  'month-next': () => { ui.month = addMonths(ui.month, 1); render(); },
  'month-today': () => { ui.month = monthKey(); render(); },
  'toggle-hide': () => { state.settings.hideValues = !state.settings.hideValues; save(); render(); },
  view: (el) => { ui.view = el.dataset.view; render(); },
  add: () => openEntryForm(),
  edit: (el) => openEntryForm({ entryId: el.dataset.id, mode: 'edit' }),
  toggle: (el) => {
    const id = el.dataset.id;
    setPaid(state, id, ui.month, !isPaid(state, id, ui.month));
    save();
    render();
  },
  unskip: (el) => {
    const e = state.entries.find((x) => x.id === el.dataset.id);
    if (e) { skipMonth(e, ui.month, false); save(); render(); }
  },
  'filter-status': (el) => { ui.filters.status = el.dataset.v; render(); },
  'filter-clear': () => { Object.assign(ui.filters, { cat: '', person: '', type: '' }); render(); },
  'card-paid': (el) => {
    const its = monthItems(state, ui.month).filter((i) => i.payment === el.dataset.id);
    const allPaid = its.every((i) => i.status === 'pago');
    for (const i of its) setPaid(state, i.entryId, ui.month, !allPaid);
    save();
    render();
    if (!allPaid) toast(`${paymentLabel(state, el.dataset.id)}: tudo pago em ${monthLabel(ui.month)}`);
  },
  'card-copy': async (el) => {
    const c = cardById(state, el.dataset.id);
    const ok = await copyText(cardSummaryText(state, c, ui.month));
    toast(ok ? 'Resumo copiado. É só colar no WhatsApp.' : 'Não consegui copiar');
  },
  'edit-salary': () => openSalarySheet(),
  'set-salary-default': () => openSalaryDefaultSheet(),
  'set-name': () => valueSheet({
    title: 'Seu nome', label: 'Como a Oli te chama', value: state.settings.userName, placeholder: 'Ex.: Ana',
    onSave: (v) => { state.settings.userName = v.trim(); save(); },
  }),
  'add-aporte': () => openAporteSheet(),
  'del-aporte': async (el) => {
    const c = state.contributions.find((x) => x.id === el.dataset.id);
    if (!c) return;
    if (!(await confirmBox('Remover aporte?', `${formatBRL(c.amount)} em ${monthLabel(c.month)}.`, 'Remover', 'danger'))) return;
    state.contributions = state.contributions.filter((x) => x.id !== c.id);
    save(); render();
  },
  'new-goal': () => openGoalSheet(),
  'edit-goal': (el) => openGoalSheet(el.dataset.id),
  mais: (el) => { ui.tab = 'mais'; ui.mais = el.dataset.id; render({ keepScroll: false }); },
  'mais-back': () => { ui.mais = null; render({ keepScroll: false }); },
  'go-backup': () => { ui.tab = 'mais'; ui.mais = 'backup'; render({ keepScroll: false }); },
  'new-card': () => openCardSheet(),
  'edit-card': (el) => openCardSheet(el.dataset.id),
  'edit-person': (el) => openPersonSheet(el.dataset.id),
  'new-cat': () => openCategorySheet(),
  'edit-cat': (el) => openCategorySheet(el.dataset.id),
  wipe: () => wipeAll(),
  'export-json': () => exportJSON(),
  'export-csv-month': () => exportCSV(false),
  'export-csv-all': () => exportCSV(true),
  'import-file': () => pickFile(),
  'import-paste': () => pasteSheet(),
  'install-ok': () => { sessionStorage.setItem('oli:install-ok', '1'); render(); },
  'start-empty': () => { state = newEmptyState(); save(); storage.persist(); render({ keepScroll: false }); toast('Tudo pronto. Cadastre seus cartões em Mais › Ajustes.'); },
  // Formulário de lançamento
  'f-set': (el) => onFormSet(el.dataset.f, el.dataset.v),
  'fm-prev': () => { form.firstMonth = addMonths(form.firstMonth, -1); renderForm(); },
  'fm-next': () => { form.firstMonth = addMonths(form.firstMonth, 1); renderForm(); },
  'sm-prev': () => { form.startMonth = addMonths(form.startMonth, -1); renderForm(); },
  'sm-next': () => { form.startMonth = addMonths(form.startMonth, 1); renderForm(); },
  'form-save': () => saveForm(false),
  'form-save-more': () => saveForm(true),
  'form-dup': () => formAction('dup'),
  'form-skip': () => formAction('skip'),
  'form-end': () => formAction('end'),
  'form-payoff': () => formAction('payoff'),
  'form-delete': () => formAction('delete'),
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.action];
  if (!fn) return;
  if (el.dataset.action.startsWith('f') && el.closest('.sheet') && !form) return;
  fn(el, ev);
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.f && form && el.closest('.sheet')) onFormInput(el);
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.filter) {
    ui.filters[el.dataset.filter] = el.value;
    render();
  }
});

// Enter no nome pula para o valor
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.dataset?.f === 'name') {
    ev.preventDefault();
    formSheet?.el.querySelector('[data-f="amount"], [data-f="n"]')?.focus();
  }
});

// Volta ao mês atual quando o app é reaberto em outro mês
let lastSeenMonth = monthKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && monthKey() !== lastSeenMonth) {
    lastSeenMonth = monthKey();
    ui.month = lastSeenMonth;
    render();
  }
});

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------

render({ keepScroll: false });
if (state) storage.persist();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker não registrado', e));
  });
}
