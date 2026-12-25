'use strict';
const $ = id => document.getElementById(id);
const key = 'personal-finance-v1';
const money = cents => (cents/100).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:cents%100?2:0});
const paise = input => Math.round(input.valueAsNumber*100);
const now = new Date();
const today = new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
$('month').value = today.slice(0,7);
const groups = {
  Expense:['Food','Housing','Transport','Shopping','Bills','Health','Education','Entertainment','Other'],
  Income:['Salary','Freelance','Interest','Gift','Other']
};
const colors=['#5749db','#1ab79d','#ffaf53','#ee7090','#699cea','#b27acf','#577b83','#bb723a','#83919b'];
let personal={rows:[],limits:{}};
let writable=true;
try {
  personal=JSON.parse(localStorage.getItem(key)) || personal;
} catch {
  writable=false;
  alert('Browser storage unavailable. Try demo mode or enable local storage.');
}
let data=personal, editing=null, visible=[];
function save(next){
  if(data===personal){
    try {
      if(!writable) throw Error();
      localStorage.setItem(key,JSON.stringify(next));
      personal=next;
    } catch {
      alert('Unable to save. Check browser storage settings and available space.');
      return false;
    }
  }
  data=next;
  return true;
}
function node(tag,text,cls=''){
  const element=document.createElement(tag);
  element.textContent=text;
  element.className=cls;
  return element;
}
function render(){
  const month=$('month').value || today.slice(0,7);
  $('month').value=month;
  const rows=data.rows.filter(r=>r.date.startsWith(month));
  const totals={Income:0,Expense:0}, categories={};
  for(const r of rows){
    totals[r.type]+=r.value;
    if(r.type==='Expense') categories[r.group]=(categories[r.group]||0)+r.value;
  }
  const spent=totals.Expense, budget=data.limits[month]||0;
  $('income').textContent=money(totals.Income);
  $('expenses').textContent=money(spent);
  $('net').textContent=money(totals.Income-spent);
  $('available').textContent=budget?money(Math.abs(budget-spent))+(spent>budget?' over budget':' left'):'No limit set';
  $('available').className=budget && spent>budget?'red':'';
  $('meter').value=budget?Math.min(1,spent/budget):0;
  $('usage').textContent=money(spent)+' spent'+(budget?' of '+money(budget):' this month');
  $('legend').replaceChildren();
  let angle=0;
  const slices=Object.entries(categories).sort((a,b)=>b[1]-a[1]).map(([name,value],i)=>{
    const row=node('div','','row'), dot=node('span','','dot');
    dot.style.background=colors[i];
    row.append(dot,node('div',name),node('b',money(value)));
    $('legend').append(row);
    const start=angle;
    angle+=360*value/spent;
    return colors[i]+' '+start+'deg '+angle+'deg';
  });
  $('ring').style.background=spent?'conic-gradient('+slices.join(',')+')':'';
  $('count').textContent=spent?slices.length+' '+(slices.length===1?'category':'categories'):'No expenses';
  const term=$('query').value.trim().toLowerCase(), type=$('filter').value;
  visible=rows.filter(r=>(!$('filter').selectedIndex||r.type===type) &&
      (r.note+' '+r.group).toLowerCase().includes(term)).sort((a,b)=>b.date.localeCompare(a.date));
  $('list').replaceChildren();
  $('csv').disabled=!visible.length;
  if(!visible.length) $('list').append(node('p',rows.length?'No matching transactions.':'Add a transaction or try the demo.','empty'));
  for(const r of visible){
    const row=node('div','','row'), info=node('div',r.note), edit=node('button','Edit');
    info.append(node('small',r.group+' · '+r.date));
    edit.onclick=()=>openEntry(r);
    const credit=r.type==='Income';
    row.append(info,node('b',(credit?'+':'−')+money(r.value),credit?'green':''),edit);
    $('list').append(row);
  }
}
function resetFilters(){
  $('query').value='';
  $('filter').selectedIndex=0;
  render();
}
$('demo').onclick=()=>{
  if(data===personal){
    const month=$('month').value;
    const rows=[['Salary','Monthly salary',55000],['Housing','Rent',12500],['Food','Groceries',3650],['Transport','Metro pass',1200],['Bills','Electricity',1850]];
    data={limits:{[month]:3000000},rows:rows.map(([group,note,value],i)=>({
      group,note,value:value*100,date:month+'-0'+(i+1),type:i?'Expense':'Income'
    }))};
  }else data=personal;
  $('demo').textContent=data===personal?'Try demo':'Exit demo';
  document.querySelector('footer').textContent=data===personal?'Personal Finance and Expense Tracking System · Saved in this browser':'Demo mode · Changes disappear when you exit';
  resetFilters();
};
function setGroups(){
  $('category').replaceChildren(...groups[$('kind').value].map(g=>new Option(g,g)));
}
function openEntry(r){
  editing=r;
  $('entry').reset();
  $('heading').textContent=r?'Edit transaction':'Add transaction';
  $('remove').hidden=!r;
  $('kind').value=r?.type||'Expense';
  setGroups();
  const month=$('month').value;
  $('day').value=r?.date||(today.startsWith(month)?today:month+'-01');
  if(r){
    $('category').value=r.group;
    $('note').value=r.note;
    $('amount').value=r.value/100;
  }
  $('editor').showModal();
}
$('add').onclick=()=>openEntry(null);
$('kind').onchange=setGroups;
$('entry').onsubmit=e=>{
  e.preventDefault();
  const record={note:$('note').value.trim(),value:paise($('amount')),type:$('kind').value,
    date:$('day').value,group:$('category').value};
  if(save({...data,rows:[record,...data.rows.filter(r=>r!==editing)]})){
    $('month').value=record.date.slice(0,7);
    $('editor').close();
    resetFilters();
  }
};
$('remove').onclick=()=>{
  if(confirm('Delete this transaction?')&&save({...data,rows:data.rows.filter(r=>r!==editing)})){
    $('editor').close();
    render();
  }
};
$('limit').onclick=()=>{
  $('cap').value=(data.limits[$('month').value]||0)/100;
  $('planner').showModal();
};
$('plan').onsubmit=e=>{
  e.preventDefault();
  if(save({...data,limits:{...data.limits,[$('month').value]:paise($('cap'))}})){
    $('planner').close();
    render();
  }
};
$('csv').onclick=()=>{
  const table=[['Date','Description','Category','Type','Amount (INR)'],
    ...visible.map(r=>[r.date,r.note,r.group,r.type,(r.value/100).toFixed(2)])];
  const quote=s=>'"'+(/^[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';
  const csv=table.map(row=>row.map(quote).join(',')).join('\r\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  link.download='transactions-'+$('month').value+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
$('month').onchange=resetFilters;
$('filter').onchange=$('query').oninput=render;
render();

/* Dashboard navigation */
const dashboardMain = document.querySelector('.app-layout main');
const dashboardLinks = document.querySelectorAll('.side-link');
const overviewContent = [...dashboardMain.children];

const dashboardPages = {
  '#savings': {
    title: 'Savings Goals',
    description: 'Track your savings targets and monitor your progress.',
    icon: '◎'
  },
  '#bills': {
    title: 'Bills & Subscriptions',
    description: 'Manage recurring bills, payment due dates and pending payments.',
    icon: '▣'
  },
  '#health': {
    title: 'Financial Health',
    description: 'Understand your income, expenses and overall financial progress.',
    icon: '◈'
  }
};

const savingsGoalsStoragePrefix = 'personal-finance-savings-goals-v1:';
const maxGoalAmountRupees = 999999999;
let editingGoalId = null;
let contributionGoalId = null;

function savingsGoalsKey(user) {
  return savingsGoalsStoragePrefix + encodeURIComponent(user.email);
}

function readSavingsGoals(user) {
  const saved = localStorage.getItem(savingsGoalsKey(user));
  if (!saved) return [];
  const goals = JSON.parse(saved);
  const valid = Array.isArray(goals) && goals.every(goal =>
    goal &&
    typeof goal.id === 'string' &&
    typeof goal.name === 'string' &&
    Number.isSafeInteger(goal.targetPaise) &&
    goal.targetPaise > 0 &&
    Number.isSafeInteger(goal.savedPaise) &&
    goal.savedPaise >= 0 &&
    goal.savedPaise <= goal.targetPaise &&
    typeof goal.targetDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(goal.targetDate) &&
    !Number.isNaN(Date.parse(goal.targetDate + 'T00:00:00')) &&
    typeof goal.description === 'string'
  );
  if (!valid) throw new Error('Saved savings goal data is invalid.');
  return goals;
}

function saveSavingsGoals(user, goals) {
  try {
    localStorage.setItem(savingsGoalsKey(user), JSON.stringify(goals));
    return true;
  } catch {
    const feedback = $('goals-feedback');
    if (feedback) {
      feedback.textContent = 'Unable to save goals. Check browser storage settings and available space.';
      feedback.classList.remove('success');
    }
    return false;
  }
}

function setGoalsFeedback(message, success = false) {
  const feedback = $('goals-feedback');
  if (!feedback) return;
  feedback.textContent = message;
  feedback.classList.toggle('success', success);
  feedback.hidden = !message;
}

function clearGoalFormError(form) {
  const message = form.querySelector('.form-message');
  message.textContent = '';
  form.querySelectorAll('[aria-invalid="true"]').forEach(input => {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  });
}

function showGoalFormError(form, input, message) {
  const messageElement = form.querySelector('.form-message');
  messageElement.textContent = message;
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', messageElement.id);
    input.focus();
  }
}

function amountInPaise(input) {
  return Math.round(input.valueAsNumber * 100);
}

function formatGoalDate(value) {
  return new Date(value + 'T00:00:00').toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function appendGoalSummary(container, label, value) {
  const card = node('div', '', 'goal-summary-card');
  card.append(node('span', label), node('strong', value));
  container.append(card);
}

function appendGoalAmount(container, label, value) {
  const item = node('div');
  item.append(node('span', label), node('strong', money(value)));
  container.append(item);
}

function renderSavingsGoal(goal) {
  const complete = goal.savedPaise >= goal.targetPaise;
  const remaining = Math.max(0, goal.targetPaise - goal.savedPaise);
  const percent = Math.min(100, Math.round(goal.savedPaise / goal.targetPaise * 100));
  const card = node('article', '', 'goal-card');
  const titleId = 'goal-title-' + goal.id;
  const top = node('div', '', 'goal-card-heading');
  const title = node('h2', goal.name);
  title.id = titleId;
  top.append(title, node('span', complete ? 'Completed' : 'In progress',
    complete ? 'goal-state completed' : 'goal-state'));
  card.setAttribute('aria-labelledby', titleId);
  card.append(top, node('p', 'Target date: ' + formatGoalDate(goal.targetDate), 'goal-date'));
  if (goal.description) card.append(node('p', goal.description, 'goal-description'));

  const amounts = node('div', '', 'goal-amounts');
  appendGoalAmount(amounts, 'Target', goal.targetPaise);
  appendGoalAmount(amounts, 'Saved', goal.savedPaise);
  appendGoalAmount(amounts, 'Remaining', remaining);
  card.append(amounts);

  const progress = node('progress', '', 'goal-progress');
  progress.max = 100;
  progress.value = percent;
  progress.setAttribute('aria-label', goal.name + ' progress');
  const progressLabel = node('div', '', 'goal-progress-label');
  progressLabel.append(node('span', percent + '% complete'), node('span', money(goal.savedPaise) + ' saved'));
  card.append(progress, progressLabel);

  const actions = node('div', '', 'goal-actions');
  const contribute = node('button', 'Add money');
  contribute.type = 'button';
  contribute.dataset.action = 'contribute';
  contribute.dataset.goalId = goal.id;
  contribute.setAttribute('aria-label', 'Add money to ' + goal.name);
  contribute.disabled = complete;
  const edit = node('button', 'Edit');
  edit.type = 'button';
  edit.dataset.action = 'edit';
  edit.dataset.goalId = goal.id;
  edit.setAttribute('aria-label', 'Edit ' + goal.name);
  const remove = node('button', 'Delete', 'delete-goal');
  remove.type = 'button';
  remove.dataset.action = 'delete';
  remove.dataset.goalId = goal.id;
  remove.setAttribute('aria-label', 'Delete ' + goal.name);
  actions.append(contribute, edit, remove);
  card.append(actions);
  return card;
}

function renderSavingsDashboard(user) {
  const section = node('section', '', 'savings-dashboard');
  section.id = 'dashboard-placeholder';
  const heading = node('div', '', 'savings-heading');
  const title = node('h1', 'Savings Goals');
  title.tabIndex = -1;
  const addButton = node('button', '+ Create savings goal', 'primary');
  addButton.type = 'button';
  addButton.id = 'add-goal';
  heading.append(title, addButton);

  let goals = [];
  let loadError = '';
  try {
    goals = readSavingsGoals(user);
  } catch {
    loadError = 'Unable to read saved goals. The stored goal data may be unavailable or invalid.';
  }

  const totalTarget = goals.reduce((sum, goal) => sum + goal.targetPaise, 0);
  const totalSaved = goals.reduce((sum, goal) => sum + goal.savedPaise, 0);
  const totalRemaining = goals.reduce((sum, goal) => sum + goal.targetPaise - goal.savedPaise, 0);
  const completed = goals.filter(goal => goal.savedPaise >= goal.targetPaise).length;
  const summary = node('div', '', 'goal-summary');
  appendGoalSummary(summary, 'Savings goals', String(goals.length));
  appendGoalSummary(summary, 'Total targets', money(totalTarget));
  appendGoalSummary(summary, 'Total saved', money(totalSaved));
  appendGoalSummary(summary, 'Total remaining', money(totalRemaining));
  appendGoalSummary(summary, 'Completed goals', String(completed));

  const feedback = node('p', loadError, 'goal-feedback');
  feedback.id = 'goals-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = !loadError;
  const list = node('div', '', 'goal-list');
  list.id = 'goal-list';
  if (!goals.length && !loadError) {
    const empty = node('div', '', 'goal-empty');
    empty.append(node('h2', 'No savings goals yet'), node('p', 'Create a goal to start tracking your progress.'));
    list.append(empty);
  } else {
    goals.forEach(goal => list.append(renderSavingsGoal(goal)));
  }
  section.append(heading, summary, feedback, list);

  addButton.addEventListener('click', () => openGoalEditor());
  list.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const activeUser = checkSession();
    if (!activeUser) {
      routeApplication();
      return;
    }
    let activeGoals;
    try {
      activeGoals = readSavingsGoals(activeUser);
    } catch {
      setGoalsFeedback('Unable to read saved goals. The stored goal data may be unavailable or invalid.');
      return;
    }
    const goal = activeGoals.find(item => item.id === button.dataset.goalId);
    if (!goal) return;
    if (button.dataset.action === 'contribute') {
      openContributionDialog(goal);
    } else if (button.dataset.action === 'edit') {
      openGoalEditor(goal);
    } else if (button.dataset.action === 'delete' &&
      confirm('Delete the savings goal "' + goal.name + '"?')) {
      const remainingGoals = activeGoals.filter(item => item.id !== goal.id);
      if (saveSavingsGoals(activeUser, remainingGoals)) showDashboard('#savings');
    }
  });

  return section;
}

function openGoalEditor(goal = null) {
  const form = $('goal-form');
  form.reset();
  clearGoalFormError(form);
  editingGoalId = goal ? goal.id : null;
  $('goal-form-heading').textContent = goal ? 'Edit savings goal' : 'Create savings goal';
  $('goal-saved-label').textContent = goal ? 'Current saved amount (₹)' : 'Initial saved amount (₹)';
  $('goal-name').value = goal ? goal.name : '';
  $('goal-target').value = goal ? (goal.targetPaise / 100).toFixed(2) : '';
  $('goal-saved').value = goal ? (goal.savedPaise / 100).toFixed(2) : '0';
  $('goal-date').value = goal ? goal.targetDate : '';
  $('goal-description').value = goal ? goal.description : '';
  $('goal-editor').showModal();
  $('goal-name').focus();
}

function openContributionDialog(goal) {
  const form = $('contribution-form');
  form.reset();
  clearGoalFormError(form);
  contributionGoalId = goal.id;
  $('contribution-goal-name').textContent = goal.name + ' · ' +
    money(goal.targetPaise - goal.savedPaise) + ' remaining';
  $('contribution-dialog').showModal();
  $('contribution-amount').focus();
}

function showDashboard(target) {
  const user = checkSession();
  if (!user) {
    showAuth('login');
    return;
  }

  const page = dashboardPages[target];
  if (target === '#overview') {
    document.title = 'Personal Finance Tracker';
  }

  dashboardLinks.forEach(link => {
    const active = link.getAttribute('href') === target;
    link.classList.toggle('active', active);
    if (active) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
  overviewContent.forEach(element => {
    element.hidden = target !== '#overview';
  });

  const oldPage = document.getElementById('dashboard-placeholder');
  if (oldPage) oldPage.remove();

  if (target === '#savings') {
    dashboardMain.append(renderSavingsDashboard(user));
  } else if (page) {
    const section = document.createElement('section');
    section.id = 'dashboard-placeholder';
    const pageHeading = node('h1', page.icon + ' ' + page.title);
    pageHeading.setAttribute('tabindex', '-1');
    const message = node('p', page.description);
    const status = node(
      'p',
      'This dashboard will be available in an upcoming update.',
      'empty'
    );

    document.title = `${page.title} | Personal Finance Tracker`;
    section.append(pageHeading, message, status);
    dashboardMain.append(section);
  }

  const activeHeading = page
    ? document.querySelector('#dashboard-placeholder h1')
    : dashboardMain.querySelector('h1');
  if (activeHeading) activeHeading.focus();
}

dashboardLinks.forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    const target = link.getAttribute('href');
    showDashboard(target);
    window.location.hash = target;
  });
});

const accountsKey = 'personal-finance-accounts-v1';
const activeSessionKey = 'personal-finance-session-v1';
const passwordIterations = 210000;
let pendingLoginMessage = '';
let pendingLoginSuccess = false;
let sessionError = '';

function readAccounts() {
  const saved = localStorage.getItem(accountsKey);
  if (!saved) return [];
  const accounts = JSON.parse(saved);
  if (!Array.isArray(accounts)) throw new Error('Stored account data is invalid.');
  return accounts;
}

function checkSession() {
  sessionError = '';
  try {
    const email = sessionStorage.getItem(activeSessionKey);
    if (!email) return null;
    return readAccounts().find(account => account.email === email) || null;
  } catch {
    sessionError = 'Unable to read this browser session or account data.';
    return null;
  }
}

function showAuth(panel, message = '', success = false) {
  $('app-shell').hidden = true;
  $('auth-view').hidden = false;
  $('login-panel').hidden = panel !== 'login';
  $('register-panel').hidden = panel !== 'register';
  document.title = panel === 'register'
    ? 'Create Account | Personal Finance Tracker'
    : 'Login | Personal Finance Tracker';
  if (panel === 'login') setFormMessage('login-message', message, success);
}

function showApp(user) {
  $('auth-view').hidden = true;
  $('app-shell').hidden = false;
  $('user-name').textContent = user.fullName;
}

function setFormMessage(id, message, success = false) {
  const element = $(id);
  element.textContent = message;
  element.classList.toggle('success', success);
}

function markInvalid(input, messageId) {
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', messageId);
  input.focus();
}

function clearInvalid(form) {
  form.querySelectorAll('[aria-invalid="true"]').forEach(input => {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  });
}

function bytesToHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) throw new Error('Stored password hash is invalid.');
  return new Uint8Array(hex.match(/.{2}/g).map(byte => parseInt(byte, 16)));
}

async function derivePasswordHash(password, salt) {
  if (!window.crypto || !window.crypto.subtle || !window.crypto.getRandomValues) {
    throw new Error('Password hashing is unavailable in this browser. Open the app in a modern browser over localhost or HTTPS.');
  }
  const saltBytes = salt || window.crypto.getRandomValues(new Uint8Array(16));
  const passwordKey = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await window.crypto.subtle.deriveBits({
    name: 'PBKDF2',
    salt: saltBytes,
    iterations: passwordIterations,
    hash: 'SHA-256'
  }, passwordKey, 256);
  return { salt: bytesToHex(saltBytes), hash: bytesToHex(new Uint8Array(bits)) };
}

function hashesMatch(first, second) {
  if (first.length !== second.length) return false;
  let difference = 0;
  for (let index = 0; index < first.length; index += 1) {
    difference |= first.charCodeAt(index) ^ second.charCodeAt(index);
  }
  return difference === 0;
}

function routeApplication() {
  const user = checkSession();
  const hash = window.location.hash;
  if (user) {
    showApp(user);
    if (hash === '#login' || hash === '#register' || hash === '#forgot' || !hash) {
      window.location.hash = '#overview';
      showDashboard('#overview');
    } else {
      showDashboard(dashboardPages[hash] ? hash : '#overview');
    }
    return;
  }

  if (hash === '#register') {
    showAuth('register');
    return;
  }
  const message = hash === '#forgot'
    ? 'Password reset is not available in this frontend demo. Create a new account if you cannot access your existing one.'
    : pendingLoginMessage || sessionError;
  const success = pendingLoginSuccess;
  pendingLoginMessage = '';
  pendingLoginSuccess = false;
  showAuth('login', message, success);
  if (hash !== '#login') window.location.hash = '#login';
}

function handleDashboardHistory() {
  routeApplication();
}

async function login(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const emailInput = $('login-email');
  const passwordInput = $('login-password');
  clearInvalid(form);
  setFormMessage('login-message', '');

  const email = emailInput.value.trim().toLowerCase();
  if (!emailInput.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setFormMessage('login-message', 'Enter a valid email address.');
    markInvalid(emailInput, 'login-message');
    return;
  }
  if (!passwordInput.value) {
    setFormMessage('login-message', 'Enter your password.');
    markInvalid(passwordInput, 'login-message');
    return;
  }

  try {
    const account = readAccounts().find(saved => saved.email === email);
    if (!account || !account.salt || !account.passwordHash) {
      setFormMessage('login-message', 'Email or password is incorrect.');
      return;
    }
    const derived = await derivePasswordHash(passwordInput.value, hexToBytes(account.salt));
    if (!hashesMatch(derived.hash, account.passwordHash)) {
      setFormMessage('login-message', 'Email or password is incorrect.');
      return;
    }
    sessionStorage.setItem(activeSessionKey, account.email);
    form.reset();
    window.location.hash = '#overview';
    showApp(account);
    showDashboard('#overview');
  } catch (error) {
    setFormMessage('login-message', error.message || 'Unable to sign in. Try again.');
  }
}
$('login-form').addEventListener('submit', login);

async function register(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const nameInput = $('register-name');
  const emailInput = $('register-email');
  const passwordInput = $('register-password');
  const confirmInput = $('register-confirm');
  clearInvalid(form);
  setFormMessage('register-message', '');

  const fullName = nameInput.value.trim();
  const email = emailInput.value.trim().toLowerCase();
  if (!fullName) {
    setFormMessage('register-message', 'Enter your full name.');
    markInvalid(nameInput, 'register-message');
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setFormMessage('register-message', 'Enter a valid email address.');
    markInvalid(emailInput, 'register-message');
    return;
  }
  if (passwordInput.value.length < 8) {
    setFormMessage('register-message', 'Password must be at least 8 characters.');
    markInvalid(passwordInput, 'register-message');
    return;
  }
  if (passwordInput.value !== confirmInput.value) {
    setFormMessage('register-message', 'Passwords do not match.');
    markInvalid(confirmInput, 'register-message');
    return;
  }

  const submitButton = form.querySelector('[type="submit"]');
  submitButton.disabled = true;
  try {
    const accounts = readAccounts();
    if (accounts.some(account => account.email === email)) {
      setFormMessage('register-message', 'An account with this email already exists.');
      markInvalid(emailInput, 'register-message');
      return;
    }
    const derived = await derivePasswordHash(passwordInput.value);
    accounts.push({
      fullName,
      email,
      salt: derived.salt,
      passwordHash: derived.hash
    });
    localStorage.setItem(accountsKey, JSON.stringify(accounts));
    form.reset();
    pendingLoginMessage = 'Registration successful. Please log in.';
    pendingLoginSuccess = true;
    const alreadyOnLogin = window.location.hash === '#login';
    if (!alreadyOnLogin) window.location.hash = '#login';
    else routeApplication();
  } catch (error) {
    setFormMessage('register-message', error.message || 'Unable to create your account. Try again.');
  } finally {
    submitButton.disabled = false;
  }
}
$('register-form').addEventListener('submit', register);

function logout() {
  try {
    sessionStorage.removeItem(activeSessionKey);
  } catch {
    showAuth('login', 'Unable to clear the browser session. Close this tab and reopen the app.');
    return;
  }
  $('user-name').textContent = '';
  pendingLoginMessage = 'You have been logged out.';
  pendingLoginSuccess = true;
  const alreadyOnLogin = window.location.hash === '#login';
  if (!alreadyOnLogin) window.location.hash = '#login';
  else routeApplication();
}
$('logout').addEventListener('click', logout);

$('forgot-password').addEventListener('click', event => {
  event.preventDefault();
  window.location.hash = '#forgot';
  routeApplication();
});

document.querySelectorAll('.password-toggle').forEach(button => {
  button.addEventListener('click', () => {
    const input = $(button.dataset.passwordTarget);
    const showing = input.type === 'password';
    input.type = showing ? 'text' : 'password';
    button.textContent = showing ? 'Hide' : 'Show';
    button.setAttribute('aria-label', showing ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(showing));
  });
});

function newGoalId(goals) {
  let id;
  do {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  } while (goals.some(goal => goal.id === id));
  return id;
}

$('goal-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  clearGoalFormError(form);
  const nameInput = $('goal-name');
  const targetInput = $('goal-target');
  const savedInput = $('goal-saved');
  const dateInput = $('goal-date');
  const name = nameInput.value.trim();
  const targetAmount = targetInput.valueAsNumber;
  const savedAmount = savedInput.valueAsNumber;
  const targetDate = dateInput.value;

  if (!name) {
    showGoalFormError(form, nameInput, 'Goal name is required.');
    return;
  }
  if (!Number.isFinite(targetAmount) || targetAmount < 0.01 ||
      targetInput.validity.stepMismatch || targetAmount > maxGoalAmountRupees) {
    showGoalFormError(form, targetInput, 'Enter a positive target amount up to ₹999,999,999.');
    return;
  }
  if (!Number.isFinite(savedAmount) || savedAmount < 0 ||
      savedInput.validity.stepMismatch || savedAmount > maxGoalAmountRupees) {
    showGoalFormError(form, savedInput, 'Enter a saved amount of zero or more.');
    return;
  }
  if (savedAmount > targetAmount) {
    showGoalFormError(form, savedInput, 'Saved amount cannot exceed the target amount.');
    return;
  }
  if (!targetDate || Number.isNaN(Date.parse(targetDate + 'T00:00:00'))) {
    showGoalFormError(form, dateInput, 'Choose a valid target completion date.');
    return;
  }

  const user = checkSession();
  if (!user) {
    $('goal-editor').close();
    routeApplication();
    return;
  }
  let goals;
  try {
    goals = readSavingsGoals(user);
  } catch {
    showGoalFormError(form, null, 'Unable to read saved goals. The stored goal data may be unavailable or invalid.');
    return;
  }
  const goal = {
    id: editingGoalId || newGoalId(goals),
    name,
    targetPaise: Math.round(targetAmount * 100),
    savedPaise: Math.round(savedAmount * 100),
    targetDate,
    description: $('goal-description').value.trim()
  };
  const goalIndex = goals.findIndex(item => item.id === editingGoalId);
  if (editingGoalId && goalIndex === -1) {
    showGoalFormError(form, null, 'This savings goal no longer exists. Close the form and try again.');
    return;
  }
  if (editingGoalId) goals[goalIndex] = goal;
  else goals.unshift(goal);

  if (!saveSavingsGoals(user, goals)) {
    showGoalFormError(form, null, 'Unable to save goals. Check browser storage settings and available space.');
    return;
  }
  $('goal-editor').close();
  showDashboard('#savings');
});

$('contribution-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  clearGoalFormError(form);
  const amountInput = $('contribution-amount');
  const amount = amountInput.valueAsNumber;
  if (!Number.isFinite(amount) || amount < 0.01 ||
      amountInput.validity.stepMismatch || amount > maxGoalAmountRupees) {
    showGoalFormError(form, amountInput, 'Contribution must be a positive amount.');
    return;
  }

  const user = checkSession();
  if (!user) {
    $('contribution-dialog').close();
    routeApplication();
    return;
  }
  let goals;
  try {
    goals = readSavingsGoals(user);
  } catch {
    showGoalFormError(form, null, 'Unable to read saved goals. The stored goal data may be unavailable or invalid.');
    return;
  }
  const goal = goals.find(item => item.id === contributionGoalId);
  if (!goal) {
    showGoalFormError(form, null, 'This savings goal no longer exists. Close the form and try again.');
    return;
  }
  const contributionPaise = Math.round(amount * 100);
  const remainingPaise = goal.targetPaise - goal.savedPaise;
  if (contributionPaise > remainingPaise) {
    showGoalFormError(form, amountInput,
      'Contribution cannot exceed the remaining amount of ' + money(remainingPaise) + '.');
    return;
  }
  goal.savedPaise += contributionPaise;
  if (!saveSavingsGoals(user, goals)) {
    showGoalFormError(form, null, 'Unable to save goals. Check browser storage settings and available space.');
    return;
  }
  $('contribution-dialog').close();
  showDashboard('#savings');
});

document.querySelectorAll('[data-close-dialog]').forEach(button => {
  button.addEventListener('click', () => {
    const dialog = $(button.dataset.closeDialog);
    if (dialog.open) dialog.close();
  });
});

window.addEventListener('hashchange', handleDashboardHistory);
routeApplication();
