/* =========================================================
   SmartSpend — AI-powered personal finance (HTML/CSS/JS)
   All data is stored in this browser (localStorage).
   ========================================================= */

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const CATS = {
  income:  { Salary: '💼', Freelance: '🧑‍💻', Investments: '📈', Gifts: '🎁', Other: '💰' },
  expense: { Food: '🍔', Groceries: '🛒', Transport: '🚕', Shopping: '🛍️', Bills: '💡', Rent: '🏠',
             Entertainment: '🎬', Health: '💊', Education: '📚', Travel: '✈️', Other: '📦' }
};
// Keyword model used for AI auto-categorisation and for understanding questions
const KEYWORDS = {
  Food: ['swiggy', 'zomato', 'restaurant', 'cafe', 'coffee', 'pizza', 'burger', 'lunch', 'dinner', 'breakfast', 'food', 'tea', 'snack'],
  Groceries: ['grocery', 'groceries', 'bigbasket', 'blinkit', 'zepto', 'vegetable', 'fruit', 'milk', 'mart', 'supermarket'],
  Transport: ['uber', 'ola', 'rapido', 'fuel', 'petrol', 'diesel', 'metro', 'bus', 'cab', 'auto', 'parking', 'toll'],
  Shopping: ['amazon', 'flipkart', 'myntra', 'meesho', 'clothes', 'shoes', 'shopping', 'mall', 'gadget'],
  Bills: ['electricity', 'wifi', 'internet', 'broadband', 'phone', 'mobile', 'recharge', 'bill', 'gas', 'water', 'insurance'],
  Rent: ['rent', 'landlord', 'maintenance'],
  Entertainment: ['netflix', 'movie', 'spotify', 'game', 'prime', 'hotstar', 'concert', 'party', 'subscription'],
  Health: ['doctor', 'medicine', 'pharmacy', 'gym', 'hospital', 'clinic', 'dental', 'apollo'],
  Education: ['course', 'book', 'udemy', 'tuition', 'college', 'school', 'exam', 'fees'],
  Travel: ['flight', 'hotel', 'trip', 'irctc', 'train', 'airbnb', 'holiday', 'vacation'],
  Salary: ['salary', 'payroll', 'paycheck', 'stipend'],
  Freelance: ['freelance', 'client', 'project', 'invoice', 'gig'],
  Investments: ['dividend', 'interest', 'stock', 'mutual', 'sip', 'returns'],
  Gifts: ['gift', 'birthday', 'bonus']
};
const COLORS = ['#5b5bf0', '#ec4899', '#f59e0b', '#12a150', '#06b6d4', '#8b5cf6', '#ef4444', '#84cc16', '#64748b', '#f97316', '#14b8a6'];

/* ---------------- State & helpers ---------------- */
let user = null;           // email of logged in user
let data = null;           // { tx: [], budgets: [], goal: null }
let period = 'month';      // dashboard period
let editingTx = null;      // id of transaction being edited
let editingBudget = null;  // {period, cat} being edited
const notified = new Set();
// Stay logged in across app launches on Android; per-tab session in the browser
const sessionStore = window.AndroidBridge ? localStorage : sessionStorage;
const charts = {};

const users = () => JSON.parse(localStorage.getItem('ss_users') || '{}');
const saveUsers = u => localStorage.setItem('ss_users', JSON.stringify(u));
const cur = () => users()[user]?.currency || '₹';
const fmt = n => (n < 0 ? '-' : '') + cur() + Math.round(Math.abs(n)).toLocaleString('en-IN');
const iso = d => d.toLocaleDateString('en-CA'); // local YYYY-MM-DD
const today = () => iso(new Date());
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = t => CATS[t.type]?.[t.cat] || '📦';
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const sum = (arr, type) => arr.filter(t => t.type === type).reduce((s, t) => s + t.amount, 0);
const byCat = arr => arr.filter(t => t.type === 'expense').reduce((m, t) => ((m[t.cat] = (m[t.cat] || 0) + t.amount), m), {});
const persist = () => localStorage.setItem('ss_data_' + user, JSON.stringify(data));

/** Date range for a period. offset = 0 current, 1 previous… returns [startISO, endISO] */
function range(p, offset = 0) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (p === 'week') {
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * offset); // Monday
    const e = new Date(d); e.setDate(d.getDate() + 6);
    return [iso(d), iso(e)];
  }
  if (p === 'month') {
    const s = new Date(d.getFullYear(), d.getMonth() - offset, 1);
    const e = new Date(d.getFullYear(), d.getMonth() - offset + 1, 0);
    return [iso(s), iso(e)];
  }
  if (p === 'today') return [today(), today()];
  if (p === 'year') return [d.getFullYear() + '-01-01', d.getFullYear() + '-12-31'];
  return ['0000-00-00', '9999-99-99'];
}
const inRange = (arr, [s, e]) => arr.filter(t => t.date >= s && t.date <= e);
const txIn = (p, off = 0) => inRange(data.tx, range(p, off));

async function hash(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function toast(msg, cls = '', action) {
  const el = document.createElement('div');
  el.className = 'toast ' + cls;
  el.innerHTML = `<span>${msg}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { action.fn(); el.remove(); };
    el.appendChild(b);
  }
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), action ? 6000 : 4500);
}

/* ---------------- Auth ---------------- */
$$('[data-auth]').forEach(tab => tab.onclick = () => {
  $$('[data-auth]').forEach(t => t.classList.toggle('active', t === tab));
  $('#loginForm').classList.toggle('hidden', tab.dataset.auth !== 'login');
  $('#signupForm').classList.toggle('hidden', tab.dataset.auth !== 'signup');
  $('#authError').textContent = '';
});

$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const f = new FormData(e.target), email = f.get('email').trim().toLowerCase(), u = users()[email];
  if (!u || u.pass !== await hash(f.get('password'))) return ($('#authError').textContent = 'Incorrect email or password.');
  login(email);
};

$('#signupForm').onsubmit = async e => {
  e.preventDefault();
  const f = new FormData(e.target), email = f.get('email').trim().toLowerCase(), all = users();
  if (all[email]) return ($('#authError').textContent = 'An account with this email already exists. Please log in.');
  all[email] = { name: f.get('name').trim(), pass: await hash(f.get('password')), currency: f.get('currency') };
  saveUsers(all);
  localStorage.setItem('ss_data_' + email, JSON.stringify({ tx: [], budgets: [], goal: null }));
  login(email);
  toast('🎉 Account created! Add your first transaction or load demo data.', 'good');
};

$('#demoBtn').onclick = async () => {
  const email = 'demo@smartspend.app', all = users();
  if (!all[email]) {
    all[email] = { name: 'Demo User', pass: await hash('demo123'), currency: '₹' };
    saveUsers(all);
    localStorage.setItem('ss_data_' + email, JSON.stringify(demoData()));
  }
  login(email);
};

function login(email) {
  user = email;
  sessionStore.setItem('ss_session', email);
  data = JSON.parse(localStorage.getItem('ss_data_' + email) || '{"tx":[],"budgets":[],"goal":null}');
  data.budgets ||= []; data.tx ||= [];
  const name = users()[email].name;
  $('#userName').textContent = name;
  $('#avatar').textContent = name[0]?.toUpperCase() || 'U';
  const h = new Date().getHours();
  $('#greeting').textContent = `${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, ${name.split(' ')[0]} 👋`;
  $('#auth').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $$('.auth-form').forEach(f => f.reset());
  notified.clear();
  showView('dashboard');
  render();
  setTimeout(checkAlerts, 400);
}

$('#logoutBtn').onclick = () => {
  sessionStore.removeItem('ss_session');
  user = data = null;
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
};

/* ---------------- Theme ---------------- */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem('ss_theme', t);
  if (window.AndroidBridge) AndroidBridge.setTheme(t);   // match Android status/nav bar colours
  if (window.Chart) {
    Chart.defaults.color = t === 'dark' ? '#8d97ab' : '#6b7489';
    Chart.defaults.borderColor = t === 'dark' ? '#283044' : '#e3e8f0';
  }
  if (user) renderCharts();
}
const toggleTheme = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
$('#themeBtn').onclick = $('#themeBtn2').onclick = toggleTheme;

/* ---------------- Navigation ---------------- */
const TITLES = { dashboard: 'Dashboard', transactions: 'Transactions', budgets: 'Budgets', insights: 'AI Insights' };
function showView(v) {
  $$('.view').forEach(s => s.classList.toggle('hidden', s.id !== 'view-' + v));
  $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.view === v));
  $('#viewTitle').textContent = TITLES[v];
  $('#alertPanel').classList.add('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
$$('[data-view]').forEach(b => b.onclick = () => showView(b.dataset.view));
$$('[data-goto]').forEach(b => b.onclick = () => showView(b.dataset.goto));

$$('[data-period]').forEach(c => c.onclick = () => {
  period = c.dataset.period;
  $$('[data-period]').forEach(x => x.classList.toggle('active', x === c));
  renderDashboard();
});

$('#seedBtn').onclick = () => {
  if (data.tx.length && !confirm('Replace your current data with demo data?')) return;
  data = demoData(); persist(); notified.clear(); render(); checkAlerts();
  toast('✨ Demo data loaded', 'good');
};

/* ---------------- Transaction modal ---------------- */
const txForm = $('#txForm');
function fillTxCats(type, selected) {
  $('#txCategory').innerHTML = Object.entries(CATS[type]).map(([c, i]) => `<option value="${c}">${i} ${c}</option>`).join('');
  if (selected) $('#txCategory').value = selected;
}
function guessCategory(text, type) {
  const t = text.toLowerCase();
  for (const [cat, words] of Object.entries(KEYWORDS))
    if (CATS[type][cat] && words.some(w => t.includes(w))) return cat;
  return null;
}
function openTx(id = null) {
  editingTx = id;
  txForm.reset();
  const t = id ? data.tx.find(x => x.id === id) : null;
  const type = t?.type || 'expense';
  txForm.type.value = type;
  fillTxCats(type, t?.cat);
  txForm.amount.value = t?.amount || '';
  txForm.desc.value = t?.desc || '';
  txForm.date.value = t?.date || today();
  $('#txModalTitle').textContent = id ? 'Edit transaction' : 'Add transaction';
  $('#aiCatHint').textContent = '';
  $('#txModal').classList.remove('hidden');
  setTimeout(() => txForm.amount.focus(), 50);
}
$('#addBtn').onclick = $('#fabBtn').onclick = () => openTx();

$$('#txForm input[name=type]').forEach(r => r.onchange = () => {
  fillTxCats(r.value);
  txForm.desc.dispatchEvent(new Event('input'));
});
txForm.desc.oninput = () => {
  const g = guessCategory(txForm.desc.value, txForm.type.value);
  if (g) { $('#txCategory').value = g; $('#aiCatHint').textContent = `🧠 AI categorised this as ${CATS[txForm.type.value][g]} ${g}`; }
  else $('#aiCatHint').textContent = '';
};
txForm.onsubmit = e => {
  e.preventDefault();
  const t = { type: txForm.type.value, amount: +txForm.amount.value, desc: txForm.desc.value.trim(), cat: txForm.category.value, date: txForm.date.value };
  if (editingTx) Object.assign(data.tx.find(x => x.id === editingTx), t);
  else data.tx.push({ id: Date.now(), ...t });
  persist();
  closeModals();
  render();
  toast(editingTx ? '✏️ Transaction updated' : `✅ ${t.type === 'income' ? 'Income' : 'Expense'} of ${fmt(t.amount)} added`, 'good');
  checkAlerts();
};

function deleteTx(id) {
  const idx = data.tx.findIndex(t => t.id === id);
  const [removed] = data.tx.splice(idx, 1);
  persist(); render();
  toast(`🗑️ Deleted "${esc(removed.desc)}"`, '', { label: 'Undo', fn: () => { data.tx.push(removed); persist(); render(); } });
}
// Event delegation for edit/delete buttons in any list
document.addEventListener('click', e => {
  const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  if (ed) openTx(+ed.dataset.edit);
  if (del) deleteTx(+del.dataset.del);
  const be = e.target.closest('[data-bedit]'), bd = e.target.closest('[data-bdel]');
  if (be) { const [p, c] = be.dataset.bedit.split('|'); openBudget(p, c); }
  if (bd) {
    const [p, c] = bd.dataset.bdel.split('|');
    const old = data.budgets.find(b => b.period === p && b.cat === c);
    data.budgets = data.budgets.filter(b => b !== old); persist(); render();
    toast('🗑️ Budget removed', '', { label: 'Undo', fn: () => { data.budgets.push(old); persist(); render(); } });
  }
});

function closeModals() { $$('.modal').forEach(m => m.classList.add('hidden')); editingTx = editingBudget = null; }
$$('[data-close]').forEach(b => b.onclick = closeModals);
$$('.modal').forEach(m => m.onclick = e => { if (e.target === m) closeModals(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModals();
  if (e.key?.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && user && !e.target.closest('input,select,textarea') && $('#txModal').classList.contains('hidden')) { e.preventDefault(); openTx(); }
});

/* ---------------- Budget modal ---------------- */
const bForm = $('#budgetForm');
$('#budgetCategory').innerHTML = '<option value="ALL">🧾 All spending</option>' +
  Object.entries(CATS.expense).map(([c, i]) => `<option value="${c}">${i} ${c}</option>`).join('');
bForm.threshold.oninput = () => ($('#thrVal').textContent = bForm.threshold.value);
function openBudget(p, cat) {
  bForm.reset();
  const b = cat ? data.budgets.find(x => x.period === p && x.cat === cat) : null;
  editingBudget = b;
  bForm.period.value = p;
  bForm.category.value = b?.cat || 'ALL';
  bForm.limit.value = b?.limit || '';
  bForm.threshold.value = b?.threshold || 80;
  $('#thrVal').textContent = bForm.threshold.value;
  $('#budgetModalTitle').textContent = `${b ? 'Edit' : 'Add'} ${p === 'week' ? 'weekly' : 'monthly'} budget`;
  $('#budgetModal').classList.remove('hidden');
}
$$('[data-addbudget]').forEach(b => b.onclick = () => openBudget(b.dataset.addbudget));
bForm.onsubmit = e => {
  e.preventDefault();
  const nb = { period: bForm.period.value, cat: bForm.category.value, limit: +bForm.limit.value, threshold: +bForm.threshold.value };
  data.budgets = data.budgets.filter(b => b !== editingBudget && !(b.period === nb.period && b.cat === nb.cat));
  data.budgets.push(nb);
  persist(); closeModals(); render();
  toast('🎯 Budget saved', 'good');
  checkAlerts();
};

function budgetStatus(b) {
  const r = range(b.period);
  const spent = inRange(data.tx, r).filter(t => t.type === 'expense' && (b.cat === 'ALL' || t.cat === b.cat)).reduce((s, t) => s + t.amount, 0);
  const p = (spent / b.limit) * 100;
  return { ...b, spent, pct: p, level: p >= 100 ? 'over' : p >= (b.threshold || 80) ? 'warn' : 'ok', start: r[0] };
}
const bName = b => (b.cat === 'ALL' ? 'total spending' : b.cat);
const pName = p => (p === 'week' ? 'weekly' : 'monthly');

function activeAlerts() {
  return data.budgets.map(budgetStatus).filter(b => b.level !== 'ok').sort((a, b) => b.pct - a.pct);
}
function checkAlerts() {
  activeAlerts().forEach(b => {
    const key = `${b.period}|${b.cat}|${b.level}|${b.start}`;
    if (notified.has(key)) return;
    notified.add(key);
    b.level === 'over'
      ? toast(`🚨 ${pName(b.period)[0].toUpperCase() + pName(b.period).slice(1)} ${bName(b)} budget exceeded: ${fmt(b.spent)} of ${fmt(b.limit)}`, 'bad')
      : toast(`⚠️ You've used ${Math.round(b.pct)}% of your ${pName(b.period)} ${bName(b)} budget`, 'warn');
  });
}
$('#bellBtn').onclick = () => {
  const panel = $('#alertPanel'), alerts = activeAlerts();
  panel.innerHTML = alerts.length
    ? alerts.map(b => insightHTML({ type: b.level === 'over' ? 'bad' : 'warn', icon: b.level === 'over' ? '🚨' : '⚠️',
        title: `${pName(b.period)[0].toUpperCase() + pName(b.period).slice(1)} · ${bName(b)}`,
        text: `${fmt(b.spent)} of ${fmt(b.limit)} used (${Math.round(b.pct)}%).` })).join('')
    : insightHTML({ type: 'good', icon: '✅', title: 'All clear', text: 'All your budgets are on track.' });
  panel.classList.toggle('hidden');
};

/* ---------------- Goal ---------------- */
$('#goalForm').onsubmit = e => {
  e.preventDefault();
  const f = new FormData(e.target);
  data.goal = { name: f.get('name').trim(), target: +f.get('target') };
  persist(); e.target.reset(); renderBudgets();
  toast('🏆 Savings goal saved', 'good');
};

/* ---------------- Filters & export ---------------- */
$('#fCat').innerHTML = '<option value="">All categories</option>' +
  [...new Set([...Object.keys(CATS.expense), ...Object.keys(CATS.income)])].map(c => `<option>${c}</option>`).join('');
['#fSearch', '#fType', '#fCat', '#fMonth'].forEach(s => ($(s).oninput = renderTransactions));
$('#fReset').onclick = () => { ['#fSearch', '#fType', '#fCat', '#fMonth'].forEach(s => ($(s).value = '')); renderTransactions(); };
function filteredTx() {
  const q = $('#fSearch').value.toLowerCase(), ty = $('#fType').value, c = $('#fCat').value, m = $('#fMonth').value;
  return data.tx.filter(t => (!q || t.desc.toLowerCase().includes(q)) && (!ty || t.type === ty) && (!c || t.cat === c) && (!m || t.date.startsWith(m)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}
$('#exportBtn').onclick = () => {
  const rows = [['Date', 'Type', 'Category', 'Description', 'Amount'], ...filteredTx().map(t => [t.date, t.type, t.cat, `"${t.desc.replace(/"/g, '""')}"`, t.amount])];
  const csv = rows.map(r => r.join(',')).join('\n');
  if (window.AndroidBridge) {            // Android app: let the user pick where to save
    AndroidBridge.saveCsv('smartspend-transactions.csv', csv);
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'smartspend-transactions.csv';
  a.click();
  toast('⬇ CSV exported', 'good');
};
// Called by the Android app after the CSV file has been written (or failed)
window.ssCsvSaved = ok => toast(ok ? '⬇ CSV exported' : 'Export cancelled', ok ? 'good' : '');

// Android back button: close modal/panel → go to dashboard → let the app exit
window.ssBack = () => {
  const openModal = $$('.modal').some(m => !m.classList.contains('hidden'));
  if (openModal) { closeModals(); return true; }
  if (!$('#alertPanel').classList.contains('hidden')) { $('#alertPanel').classList.add('hidden'); return true; }
  if (user && $('#view-dashboard').classList.contains('hidden')) { showView('dashboard'); return true; }
  return false;
};

/* ---------------- Rendering ---------------- */
function txRow(t) {
  return `<div class="tx">
    <div class="tx-icon">${icon(t)}</div>
    <div class="tx-main"><strong>${esc(t.desc)}</strong><span>${t.cat} · ${new Date(t.date + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
    <div class="tx-amt ${t.type === 'income' ? 'pos' : 'neg'}">${t.type === 'income' ? '+' : '−'}${fmt(t.amount)}</div>
    <div class="tx-actions"><button data-edit="${t.id}" title="Edit">✏️</button><button data-del="${t.id}" title="Delete">🗑️</button></div>
  </div>`;
}
const insightHTML = i => `<div class="insight ${i.type || ''}"><span class="ico">${i.icon}</span><div><strong>${i.title}</strong>${i.text}</div></div>`;

function render() {
  renderDashboard();
  renderTransactions();
  renderBudgets();
  renderInsights();
  const n = activeAlerts().length;
  $('#bellCount').textContent = n;
  $('#bellCount').classList.toggle('hidden', !n);
}

function change(curr, prev, invert) {
  if (!prev) return '';
  const p = Math.round(((curr - prev) / prev) * 100);
  const good = invert ? p <= 0 : p >= 0;
  return `<span class="${good ? 'pos' : 'neg'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}%</span> vs last ${period}`;
}
function renderDashboard() {
  const cur = period === 'all' ? data.tx : txIn(period), prev = period === 'all' ? [] : txIn(period, 1);
  const inc = sum(cur, 'income'), exp = sum(cur, 'expense'), net = inc - exp;
  const rate = inc ? Math.max(0, Math.round((net / inc) * 100)) : 0;
  $('#kIncome').textContent = fmt(inc);
  $('#kExpense').textContent = fmt(exp);
  $('#kNet').textContent = fmt(net);
  $('#kNet').className = net >= 0 ? 'pos' : 'neg';
  $('#kRate').textContent = inc ? Math.round((net / inc) * 100) + '%' : '—';
  $('#kRateBar').style.width = rate + '%';
  $('#kIncomeSub').innerHTML = change(inc, sum(prev, 'income'));
  $('#kExpenseSub').innerHTML = change(exp, sum(prev, 'expense'), true);
  $('#kNetSub').innerHTML = period === 'all' ? `${data.tx.length} transactions` : change(net, sum(prev, 'income') - sum(prev, 'expense'));

  const recent = [...data.tx].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, 5);
  $('#recentList').innerHTML = recent.length ? recent.map(txRow).join('') : '<p class="empty">No transactions yet — click <b>+ Add transaction</b> or <b>Load demo data</b>.</p>';
  $('#quickInsights').innerHTML = data.tx.length ? generateInsights().slice(0, 3).map(insightHTML).join('') : '<p class="empty">Insights appear once you add transactions.</p>';
  renderCharts();
}

function renderCharts() {
  if (!window.Chart) return;
  // 6-month trend
  const months = [...Array(6)].map((_, i) => range('month', 5 - i));
  const mk = (id, cfg) => { charts[id]?.destroy(); charts[id] = new Chart($('#' + id), cfg); };
  mk('trendChart', {
    type: 'bar',
    data: {
      labels: months.map(([s]) => new Date(s + 'T00:00').toLocaleString('en', { month: 'short' })),
      datasets: [
        { label: 'Income', data: months.map(r => sum(inRange(data.tx, r), 'income')), backgroundColor: '#12a150', borderRadius: 6 },
        { label: 'Expenses', data: months.map(r => sum(inRange(data.tx, r), 'expense')), backgroundColor: '#e5484d', borderRadius: 6 }
      ]
    },
    options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${fmt(c.raw)}` } } },
      scales: { y: { ticks: { callback: v => cur() + (v >= 1000 ? v / 1000 + 'k' : v) } } } }
  });
  // Category doughnut (click → filter transactions)
  const cats = Object.entries(byCat(period === 'all' ? data.tx : txIn(period))).sort((a, b) => b[1] - a[1]);
  mk('catChart', {
    type: 'doughnut',
    data: { labels: cats.map(c => c[0]), datasets: [{ data: cats.map(c => c[1]), backgroundColor: COLORS, borderWidth: 0, hoverOffset: 10 }] },
    options: {
      maintainAspectRatio: false, cutout: '62%',
      plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: c => `${c.label}: ${fmt(c.raw)}` } } },
      onClick: (_, els) => {
        if (!els.length) return;
        ['#fSearch', '#fMonth'].forEach(s => ($(s).value = ''));
        $('#fType').value = 'expense'; $('#fCat').value = cats[els[0].index][0];
        renderTransactions(); showView('transactions');
      },
      onHover: (e, els) => (e.native.target.style.cursor = els.length ? 'pointer' : 'default')
    }
  });
  // Daily spending last 30 days
  const days = [...Array(30)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 29 + i); return iso(d); });
  mk('dailyChart', {
    type: 'line',
    data: {
      labels: days.map(d => +d.slice(8)),
      datasets: [{ label: 'Spent', data: days.map(d => sum(data.tx.filter(t => t.date === d), 'expense')),
        borderColor: '#5b5bf0', backgroundColor: 'rgba(91,91,240,.15)', fill: true, tension: .35, pointRadius: 2, pointHoverRadius: 6 }]
    },
    options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { title: c => days[c[0].dataIndex], label: c => fmt(c.raw) } } },
      scales: { y: { beginAtZero: true, ticks: { callback: v => cur() + (v >= 1000 ? v / 1000 + 'k' : v) } } } }
  });
}

function renderTransactions() {
  const list = filteredTx();
  $('#txCount').textContent = `${list.length} transaction${list.length === 1 ? '' : 's'}`;
  $('#txTotals').innerHTML = `<span class="pos">+${fmt(sum(list, 'income'))}</span> · <span class="neg">−${fmt(sum(list, 'expense'))}</span>`;
  $('#txList').innerHTML = list.length ? list.map(txRow).join('') : '<p class="empty">No matching transactions.</p>';
}

function renderBudgets() {
  const opt = { day: 'numeric', month: 'short' }, [ws, we] = range('week');
  $('#weekRange').textContent = `This week: ${new Date(ws + 'T00:00').toLocaleDateString('en-IN', opt)} – ${new Date(we + 'T00:00').toLocaleDateString('en-IN', opt)}`;
  const [, me] = range('month'), daysLeft = new Date(me + 'T00:00').getDate() - new Date().getDate();
  $('#monthRange').textContent = `${new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })} · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left`;
  ['week', 'month'].forEach(p => {
    const list = data.budgets.filter(b => b.period === p).map(budgetStatus);
    $(p === 'week' ? '#weeklyBudgets' : '#monthlyBudgets').innerHTML = list.length ? list.map(b => {
      const left = b.limit - b.spent;
      return `<div class="budget ${b.level === 'ok' ? '' : b.level}">
        <div class="budget-head"><strong>${b.cat === 'ALL' ? '🧾 All spending' : CATS.expense[b.cat] + ' ' + b.cat}</strong>
          <div class="tx-actions"><button data-bedit="${b.period}|${b.cat}" title="Edit">✏️</button><button data-bdel="${b.period}|${b.cat}" title="Delete">🗑️</button></div></div>
        <div class="bar"><div style="width:${Math.min(b.pct, 100)}%"></div></div>
        <div class="budget-foot"><span>${fmt(b.spent)} of ${fmt(b.limit)} · ${Math.round(b.pct)}%</span>
          <span>${left >= 0 ? fmt(left) + ' left' : '<b class="neg">Over by ' + fmt(-left) + '</b>'}</span></div>
      </div>`;
    }).join('') : `<p class="empty">No ${pName(p)} budgets yet. Click <b>+ Add</b>.</p>`;
  });
  $('#savingsRecs').innerHTML = data.tx.length ? generateRecs().map(insightHTML).join('') : '<p class="empty">Add transactions to get recommendations.</p>';

  // Goal
  const g = data.goal;
  if (!g) { $('#goalView').innerHTML = '<p class="muted">Set a goal to track your progress automatically from your net savings.</p>'; return; }
  const saved = Math.max(0, sum(data.tx, 'income') - sum(data.tx, 'expense'));
  const monthly = [1, 2, 3].map(o => { const t = txIn('month', o); return sum(t, 'income') - sum(t, 'expense'); }).reduce((a, b) => a + b, 0) / 3;
  const remaining = Math.max(0, g.target - saved), p = Math.min(100, pct(saved, g.target));
  $('#goalView').innerHTML = `<div class="goal-box"><h3>${esc(g.name)}</h3>
    <div class="bar"><div style="width:${p}%"></div></div>
    <div class="budget-foot"><span>${fmt(saved)} of ${fmt(g.target)} · ${p}%</span>
    <span>${remaining === 0 ? '🎉 Goal reached!' : monthly > 0 ? `≈ ${Math.ceil(remaining / monthly)} month(s) to go at ${fmt(monthly)}/mo` : 'Increase your monthly savings to reach this goal'}</span></div></div>`;
}

/* ---------------- AI engine (rule-based, local) ---------------- */
function generateInsights() {
  const out = [], m = txIn('month'), pm = txIn('month', 1), w = txIn('week'), pw = txIn('week', 1);
  const inc = sum(m, 'income'), exp = sum(m, 'expense'), cats = byCat(m), prevCats = byCat(pm);
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1]);

  if (inc) {
    const r = (inc - exp) / inc;
    if (r >= 0.3) out.push({ type: 'good', icon: '🎉', title: 'Excellent saver', text: `You're saving ${Math.round(r * 100)}% of your income this month. Keep it up!` });
    else if (r >= 0.1) out.push({ type: 'warn', icon: '💡', title: 'Room to save more', text: `You're saving ${Math.round(r * 100)}% of your income. A healthy target is 20–30%.` });
    else if (r >= 0) out.push({ type: 'warn', icon: '⚠️', title: 'Low savings', text: `Only ${Math.round(r * 100)}% of your income is left over this month.` });
    else out.push({ type: 'bad', icon: '🚨', title: 'Spending more than you earn', text: `You've spent ${fmt(exp - inc)} more than your income this month.` });
  } else if (exp) out.push({ type: 'warn', icon: 'ℹ️', title: 'No income recorded', text: 'Add this month\'s income to get savings-rate insights.' });

  if (top.length) out.push({ icon: '📌', title: `Top category: ${top[0][0]}`, text: `${fmt(top[0][1])} — ${pct(top[0][1], exp)}% of this month's spending.` });

  const now = new Date(), dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const projected = (exp / now.getDate()) * dim;
  if (exp) out.push({ icon: '🔮', title: 'Month-end forecast', text: `At your current pace you'll spend about <b>${fmt(projected)}</b> this month${sum(pm, 'expense') ? ` (last month: ${fmt(sum(pm, 'expense'))})` : ''}.` });

  const we = sum(w, 'expense'), pwe = sum(pw, 'expense');
  if (we && pwe) {
    const ch = Math.round(((we - pwe) / pwe) * 100);
    out.push({ type: ch > 15 ? 'warn' : 'good', icon: ch > 0 ? '📈' : '📉', title: 'Week over week', text: `You've spent ${fmt(we)} this week, ${Math.abs(ch)}% ${ch > 0 ? 'more' : 'less'} than all of last week.` });
  }

  Object.entries(cats).forEach(([c, v]) => {
    if (prevCats[c] && v > prevCats[c] * 1.25 && v - prevCats[c] > 500)
      out.push({ type: 'warn', icon: '📈', title: `${c} is rising`, text: `Up ${Math.round((v / prevCats[c] - 1) * 100)}% vs last month (${fmt(prevCats[c])} → ${fmt(v)}).` });
  });

  // Anomaly detection: an expense more than 2.5× the category average
  const exps = data.tx.filter(t => t.type === 'expense');
  m.filter(t => t.type === 'expense').forEach(t => {
    const same = exps.filter(x => x.cat === t.cat);
    const avg = same.reduce((s, x) => s + x.amount, 0) / same.length;
    if (same.length >= 4 && t.amount > avg * 2.5) out.push({ type: 'warn', icon: '🔍', title: 'Unusual expense', text: `"${esc(t.desc)}" (${fmt(t.amount)}) is ${(t.amount / avg).toFixed(1)}× your usual ${t.cat} spend.` });
  });

  // Weekend vs weekday
  const last30 = data.tx.filter(t => t.type === 'expense' && t.date >= iso(new Date(Date.now() - 30 * 864e5)));
  const isWknd = t => [0, 6].includes(new Date(t.date + 'T00:00').getDay());
  const wk = last30.filter(isWknd).reduce((s, t) => s + t.amount, 0) / 8, wd = last30.filter(t => !isWknd(t)).reduce((s, t) => s + t.amount, 0) / 22;
  if (wk && wd && wk > wd * 1.4) out.push({ type: 'warn', icon: '🗓️', title: 'Weekend spender', text: `You spend ${(wk / wd).toFixed(1)}× more per day on weekends (${fmt(wk)}/day vs ${fmt(wd)}/day).` });

  activeAlerts().forEach(b => out.push({ type: b.level === 'over' ? 'bad' : 'warn', icon: b.level === 'over' ? '🚨' : '⚠️',
    title: `${pName(b.period)[0].toUpperCase() + pName(b.period).slice(1)} budget: ${bName(b)}`, text: `${Math.round(b.pct)}% used (${fmt(b.spent)} of ${fmt(b.limit)}).` }));

  const small = m.filter(t => t.type === 'expense' && t.amount < 300);
  if (small.length >= 6) out.push({ icon: '☕', title: 'Small purchases add up', text: `${small.length} purchases under ${cur()}300 this month total ${fmt(small.reduce((s, t) => s + t.amount, 0))}.` });

  // Priority: bad > warn > others > good
  const order = { bad: 0, warn: 1, undefined: 2, good: 3 };
  return out.sort((a, b) => order[a.type] - order[b.type]);
}

function generateRecs() {
  const recs = [], m = txIn('month'), inc = sum(m, 'income'), exp = sum(m, 'expense'), cats = byCat(m);
  const top = Object.entries(cats).filter(([c]) => c !== 'Rent').sort((a, b) => b[1] - a[1]);
  if (top[0]) recs.push({ type: 'good', icon: '✂️', title: `Trim ${top[0][0]} by 15%`, text: `Saves ~${fmt(top[0][1] * 0.15)} a month, or ${fmt(top[0][1] * 1.8)} a year.` });
  const wants = ['Food', 'Shopping', 'Entertainment', 'Travel'].reduce((s, c) => s + (cats[c] || 0), 0);
  if (inc && wants > inc * 0.3) recs.push({ type: 'warn', icon: '⚖️', title: 'Follow the 50/30/20 rule', text: `"Wants" are ${pct(wants, inc)}% of income. Bringing them to 30% frees up ${fmt(wants - inc * 0.3)}/month.` });
  if (inc && inc > exp) recs.push({ type: 'good', icon: '🏦', title: 'Pay yourself first', text: `Auto-transfer ${fmt((inc - exp) * 0.5)} (half of this month's surplus) to savings or a SIP on payday.` });
  // Suggest weekly budgets from the last 4 weeks of data
  const weekCat = top[0]?.[0];
  if (weekCat && !data.budgets.some(b => b.period === 'week' && b.cat === weekCat)) {
    const avg = [1, 2, 3, 4].map(o => txIn('week', o).filter(t => t.type === 'expense' && t.cat === weekCat).reduce((s, t) => s + t.amount, 0)).reduce((a, b) => a + b) / 4;
    if (avg) recs.push({ icon: '📅', title: `Set a weekly ${weekCat} budget`, text: `You average ${fmt(avg)}/week. A limit of ${fmt(Math.round(avg * 0.9 / 100) * 100)} is realistic and saves ~${fmt(avg * 0.1 * 4)}/month.` });
  }
  if ((cats.Entertainment || 0) > 0) recs.push({ icon: '📺', title: 'Review subscriptions', text: `You spent ${fmt(cats.Entertainment)} on entertainment. Cancel services you haven't used in 30 days.` });
  const small = m.filter(t => t.type === 'expense' && t.amount < 300);
  if (small.length >= 6) recs.push({ icon: '☕', title: 'Cap impulse buys', text: `Set a weekly "fun money" limit. Small purchases cost you ${fmt(small.reduce((s, t) => s + t.amount, 0))} this month.` });
  if (exp) recs.push({ icon: '🛟', title: 'Emergency fund', text: `Aim for 3–6 months of expenses: ${fmt(exp * 3)} – ${fmt(exp * 6)}.` });
  return recs;
}

function healthScore() {
  const m = txIn('month'), inc = sum(m, 'income'), exp = sum(m, 'expense');
  let s = 50;
  if (inc) { const r = (inc - exp) / inc; s += r >= 0.3 ? 30 : r >= 0.2 ? 20 : r >= 0.1 ? 10 : r >= 0 ? 0 : -25; }
  const bs = data.budgets.map(budgetStatus);
  if (bs.length) s += 10;
  s -= bs.filter(b => b.level === 'over').length * 10 + bs.filter(b => b.level === 'warn').length * 4;
  if (data.goal) s += 10;
  return Math.max(0, Math.min(100, Math.round(s)));
}

function renderInsights() {
  const score = data.tx.length ? healthScore() : 0;
  $('#scoreVal').textContent = score;
  $('#scoreArc').setAttribute('stroke-dasharray', `${score},100`);
  $('#scoreArc').style.stroke = score >= 70 ? 'var(--pos)' : score >= 45 ? 'var(--warn)' : 'var(--neg)';
  $('#scoreLabel').textContent = !data.tx.length ? '' : score >= 70 ? '💪 Your finances look healthy.' : score >= 45 ? '🙂 Doing okay. A few tweaks will help.' : '⚠️ Your finances need attention.';
  $('#allInsights').innerHTML = data.tx.length
    ? [...generateInsights(), ...generateRecs()].map(insightHTML).join('')
    : '<div class="card empty">Add some transactions (or load demo data) to unlock AI insights.</div>';
}

/* ---------------- Ask SmartSpend (natural-language Q&A) ---------------- */
function answer(q) {
  q = q.toLowerCase();
  if (!data.tx.length) return 'I don\'t have any data yet. Add a few transactions first!';
  const p = /today/.test(q) ? 'today' : /last week/.test(q) ? 'lastweek' : /week/.test(q) ? 'week' : /last month/.test(q) ? 'lastmonth' : /year/.test(q) ? 'year' : /all time|ever|total/.test(q) ? 'all' : 'month';
  const rng = p === 'lastweek' ? range('week', 1) : p === 'lastmonth' ? range('month', 1) : range(p);
  const label = { today: 'today', week: 'this week', lastweek: 'last week', month: 'this month', lastmonth: 'last month', year: 'this year', all: 'in total' }[p];
  const tx = inRange(data.tx, rng), exp = sum(tx, 'expense'), inc = sum(tx, 'income');
  const allCats = [...Object.keys(CATS.expense), ...Object.keys(CATS.income)];
  const cat = allCats.find(c => q.includes(c.toLowerCase())) || Object.entries(KEYWORDS).find(([, ws]) => ws.some(w => q.split(/\W+/).includes(w)))?.[0];

  if (/save|saving|cut|reduce|tips?|advice/.test(q))
    return '💡 Here\'s how you can save:\n' + generateRecs().slice(0, 4).map(r => `• ${r.title}: ${r.text.replace(/<[^>]+>/g, '')}`).join('\n');
  if (/budget|limit|on track/.test(q)) {
    const bs = data.budgets.map(budgetStatus);
    if (!bs.length) return 'You haven\'t set any budgets yet. Go to Budgets and add weekly or monthly limits.';
    return bs.map(b => `${b.level === 'over' ? '🚨' : b.level === 'warn' ? '⚠️' : '✅'} ${pName(b.period)} ${bName(b)}: ${fmt(b.spent)} of ${fmt(b.limit)} (${Math.round(b.pct)}%)`).join('\n');
  }
  if (cat) {
    const isInc = CATS.income[cat] && !CATS.expense[cat];
    const ct = tx.filter(t => t.cat === cat && t.type === (isInc ? 'income' : 'expense')), total = ct.reduce((s, t) => s + t.amount, 0);
    if (!ct.length) return `You have no ${cat} transactions ${label}.`;
    const biggest = ct.reduce((a, b) => (b.amount > a.amount ? b : a));
    return `${isInc ? '💰 You earned' : '💸 You spent'} ${fmt(total)} on ${cat} ${label} across ${ct.length} transaction${ct.length > 1 ? 's' : ''}` +
      (!isInc && exp ? ` (${pct(total, exp)}% of your spending)` : '') + `.\nThe largest was "${biggest.desc}" for ${fmt(biggest.amount)} on ${biggest.date}.`;
  }
  if (/biggest|largest|most|highest|top/.test(q)) {
    const e = tx.filter(t => t.type === 'expense');
    if (!e.length) return `No expenses ${label}.`;
    const big = e.reduce((a, b) => (b.amount > a.amount ? b : a)), top = Object.entries(byCat(e)).sort((a, b) => b[1] - a[1])[0];
    return `🏷️ Your biggest single expense ${label} was "${big.desc}" for ${fmt(big.amount)} (${big.cat}).\n📌 Your top category is ${top[0]} at ${fmt(top[1])}.`;
  }
  if (/income|earn|salary/.test(q)) return `💰 Your income ${label} is ${fmt(inc)}.`;
  if (/balance|net|left|saved/.test(q)) return `🏦 ${label[0].toUpperCase() + label.slice(1)}: income ${fmt(inc)} − expenses ${fmt(exp)} = ${fmt(inc - exp)}.`;
  if (/spend|spent|expense|cost/.test(q)) return `💸 You spent ${fmt(exp)} ${label} across ${tx.filter(t => t.type === 'expense').length} transactions.`;
  return 'I can answer questions about spending, income, categories, budgets and savings.\nTry: "How much did I spend on transport this week?" or "Where can I save money?"';
}
function ask(q) {
  if (!q.trim()) return;
  const box = $('#askAnswer'), text = answer(q);
  box.classList.remove('hidden');
  box.textContent = '🧠 Thinking…';
  setTimeout(() => {
    let i = 0; box.textContent = '';
    const tick = setInterval(() => { box.textContent = text.slice(0, (i += 3)); if (i >= text.length) clearInterval(tick); }, 12);
  }, 350);
}
$('#askForm').onsubmit = e => { e.preventDefault(); ask($('#askInput').value); };
$$('[data-q]').forEach(c => c.onclick = () => { $('#askInput').value = c.dataset.q; ask(c.dataset.q); });

/* ---------------- Demo data ---------------- */
function demoData() {
  const items = [
    ['Food', 'Swiggy order', 250, 700], ['Food', 'Coffee at cafe', 120, 260], ['Groceries', 'BigBasket groceries', 800, 2500],
    ['Transport', 'Uber ride', 150, 450], ['Transport', 'Petrol', 800, 1500], ['Shopping', 'Amazon purchase', 500, 3500],
    ['Entertainment', 'Movie tickets', 300, 800], ['Health', 'Pharmacy', 200, 900], ['Food', 'Zomato dinner', 300, 900]
  ];
  const tx = []; let id = Date.now();
  for (let m = 5; m >= 0; m--) {
    const base = new Date(); base.setDate(1); base.setMonth(base.getMonth() - m);
    const maxDay = m === 0 ? new Date().getDate() : 28;
    const date = dd => { const x = new Date(base); x.setDate(Math.min(dd, maxDay)); return iso(x); };
    tx.push({ id: id++, type: 'income', cat: 'Salary', desc: 'Monthly salary', amount: 65000, date: date(1) });
    if (m % 2 === 0) tx.push({ id: id++, type: 'income', cat: 'Freelance', desc: 'Freelance project', amount: 8000 + m * 1500, date: date(15) });
    tx.push({ id: id++, type: 'expense', cat: 'Rent', desc: 'House rent', amount: 18000, date: date(2) });
    tx.push({ id: id++, type: 'expense', cat: 'Bills', desc: 'Electricity & wifi bill', amount: 2600 + Math.round(Math.random() * 600), date: date(5) });
    tx.push({ id: id++, type: 'expense', cat: 'Entertainment', desc: 'Netflix subscription', amount: 649, date: date(7) });
    const n = m === 0 ? Math.max(4, Math.round(maxDay * 0.9)) : 24;
    for (let i = 0; i < n; i++) {
      const [cat, desc, lo, hi] = items[Math.floor(Math.random() * items.length)];
      tx.push({ id: id++, type: 'expense', cat, desc, amount: Math.round(lo + Math.random() * (hi - lo)), date: date(1 + Math.floor(Math.random() * 28)) });
    }
  }
  tx.push({ id: id++, type: 'expense', cat: 'Shopping', desc: 'New headphones', amount: 7999, date: today() });
  return {
    tx,
    budgets: [
      { period: 'week', cat: 'Food', limit: 2500, threshold: 80 },
      { period: 'week', cat: 'ALL', limit: 9000, threshold: 80 },
      { period: 'month', cat: 'ALL', limit: 45000, threshold: 85 },
      { period: 'month', cat: 'Shopping', limit: 6000, threshold: 80 }
    ],
    goal: { name: 'Emergency fund', target: 200000 }
  };
}

/* ---------------- Init ---------------- */
setTheme(localStorage.getItem('ss_theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
const session = sessionStore.getItem('ss_session');
if (session && users()[session]) login(session);
