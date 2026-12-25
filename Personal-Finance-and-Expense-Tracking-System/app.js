'use strict';
const $ = id => document.getElementById(id);
const key = 'personal-finance-v1';
const financeMigrationOwnerKey = 'personal-finance-v1-owner';
const money = cents => (cents/100).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:cents%100?2:0});
const paise = input => Math.round(input.valueAsNumber*100);
const now = new Date();
const today = new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
let healthSelectedMonth = today.slice(0,7);
$('month').value = today.slice(0,7);
const groups = {
  Expense:['Food','Housing','Transport','Shopping','Bills','Health','Education','Entertainment','Other'],
  Income:['Salary','Freelance','Interest','Gift','Other']
};
const colors=['#5749db','#1ab79d','#ffaf53','#ee7090','#699cea','#b27acf','#577b83','#bb723a','#83919b'];
let personal={rows:[],limits:{}};
let activeFinanceEmail=null;
let financeStorageKey=key;
let financeDataError='';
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
      localStorage.setItem(financeStorageKey,JSON.stringify(next));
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
function financeKeyForUser(user){
  return key+':'+encodeURIComponent(user.email);
}
function isFinanceData(value){
  return value && Array.isArray(value.rows) && value.limits &&
    typeof value.limits==='object' && !Array.isArray(value.limits);
}
function activateFinanceUser(user){
  if(activeFinanceEmail===user.email) return !financeDataError;
  const accountKey=financeKeyForUser(user);
  try{
    const saved=localStorage.getItem(accountKey);
    let next;
    if(saved!==null){
      next=JSON.parse(saved);
      if(!localStorage.getItem(financeMigrationOwnerKey)){
        localStorage.setItem(financeMigrationOwnerKey,user.email);
      }
    }else{
      const owner=localStorage.getItem(financeMigrationOwnerKey);
      if(!owner || owner===user.email){
        const legacy=localStorage.getItem(key);
        next=legacy===null?{rows:[],limits:{}}:JSON.parse(legacy);
        if(!isFinanceData(next)) throw Error('Finance data is invalid.');
        if(!owner) localStorage.setItem(financeMigrationOwnerKey,user.email);
        localStorage.setItem(accountKey,JSON.stringify(next));
      }else{
        next={rows:[],limits:{}};
      }
    }
    if(!isFinanceData(next)) throw Error('Finance data is invalid.');
    personal=next;
    data=personal;
    financeStorageKey=accountKey;
    activeFinanceEmail=user.email;
    financeDataError='';
    writable=true;
    $('demo').textContent='Try demo';
    document.querySelector('footer').textContent='Personal Finance and Expense Tracking System · Saved in this browser';
    resetFilters();
    return true;
  }catch(error){
    personal={rows:[],limits:{}};
    data=personal;
    financeStorageKey=accountKey;
    activeFinanceEmail=user.email;
    financeDataError='Unable to load this account’s transaction and budget data.';
    writable=false;
    resetFilters();
    alert(financeDataError+' Check browser storage and existing finance data.');
    return false;
  }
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

const billsStoragePrefix = 'personal-finance-bills-v1:';
const billCategories = ['Rent', 'Electricity', 'Internet', 'Water', 'EMI', 'Insurance', 'Other'];
const billFrequencies = ['Monthly', 'Yearly', 'One-time'];
const upcomingDays = 7;
let editingBillId = null;
let paymentBillId = null;

function billsStorageKey(user) {
  return billsStoragePrefix + encodeURIComponent(user.email);
}

function validBillDate(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + 'T00:00:00'));
}

function readBills(user) {
  const saved = localStorage.getItem(billsStorageKey(user));
  if (!saved) return [];
  const bills = JSON.parse(saved);
  const valid = Array.isArray(bills) && bills.every(bill =>
    bill &&
    typeof bill.id === 'string' &&
    typeof bill.name === 'string' &&
    bill.name.trim() &&
    billCategories.includes(bill.category) &&
    Number.isSafeInteger(bill.amountPaise) &&
    bill.amountPaise > 0 &&
    validBillDate(bill.dueDate) &&
    billFrequencies.includes(bill.frequency) &&
    Number.isInteger(bill.anchorMonth) &&
    bill.anchorMonth >= 1 && bill.anchorMonth <= 12 &&
    Number.isInteger(bill.anchorDay) &&
    bill.anchorDay >= 1 && bill.anchorDay <= 31 &&
    Array.isArray(bill.payments) &&
    bill.payments.every(payment =>
      payment &&
      validBillDate(payment.dueDate) &&
      validBillDate(payment.paidDate) &&
      Number.isSafeInteger(payment.amountPaise) &&
      payment.amountPaise > 0
    ) &&
    new Set(bill.payments.map(payment => payment.dueDate)).size === bill.payments.length
  );
  if (!valid) throw new Error('Saved bill data is invalid.');
  return bills;
}

function saveBills(user, bills) {
  try {
    localStorage.setItem(billsStorageKey(user), JSON.stringify(bills));
    return true;
  } catch {
    const feedback = $('bills-feedback');
    if (feedback) {
      feedback.textContent = 'Unable to save bills. Check browser storage settings and available space.';
      feedback.classList.remove('success');
    }
    return false;
  }
}

function billDateParts(value) {
  return value.split('-').map(Number);
}

function asIsoDate(year, month, day) {
  return [String(year).padStart(4, '0'), String(month).padStart(2, '0'),
    String(day).padStart(2, '0')].join('-');
}

function addDaysToIsoDate(value, days) {
  const [year, month, day] = billDateParts(value);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return asIsoDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function nextBillDueDate(bill) {
  const [year, month] = billDateParts(bill.dueDate);
  let nextYear = year;
  let nextMonth = month;
  if (bill.frequency === 'Monthly') {
    nextMonth += 1;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
  } else if (bill.frequency === 'Yearly') {
    nextYear += 1;
    nextMonth = bill.anchorMonth;
  } else {
    return bill.dueDate;
  }
  if (nextYear > 9999) return null;
  const day = Math.min(bill.anchorDay, new Date(nextYear, nextMonth, 0).getDate());
  return asIsoDate(nextYear, nextMonth, day);
}

function billPaymentForCurrentDate(bill) {
  return bill.payments.find(payment => payment.dueDate === bill.dueDate) || null;
}

function billStatus(bill) {
  if (bill.frequency === 'One-time' && bill.payments.length) return 'Paid';
  if (billPaymentForCurrentDate(bill)) return 'Paid';
  return bill.dueDate < today ? 'Overdue' : 'Pending';
}

function formatBillDate(value) {
  return new Date(value + 'T00:00:00').toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function setBillsFeedback(message, success = false) {
  const feedback = $('bills-feedback');
  if (!feedback) return;
  feedback.textContent = message;
  feedback.classList.toggle('success', success);
  feedback.hidden = !message;
}

function appendBillSummary(container, label, value) {
  const card = node('div', '', 'bill-summary-card');
  card.append(node('span', label), node('strong', value));
  container.append(card);
}

function renderBillCard(bill) {
  const status = billStatus(bill);
  const card = node('article', '', 'bill-card');
  const heading = node('div', '', 'bill-card-heading');
  const title = node('h2', bill.name);
  title.id = 'bill-title-' + bill.id;
  heading.append(title, node('span', status, 'bill-status ' + status.toLowerCase()));
  card.setAttribute('aria-labelledby', title.id);
  const info = node('div', '', 'bill-info');
  info.append(
    node('span', bill.category, 'bill-category'),
    node('span', bill.frequency),
    node('span', 'Due ' + formatBillDate(bill.dueDate))
  );
  card.append(heading, info, node('p', money(bill.amountPaise), 'bill-amount'));

  const currentPayment = bill.frequency === 'One-time' && bill.payments.length
    ? bill.payments[0]
    : billPaymentForCurrentDate(bill);
  if (currentPayment) {
    card.append(node('p', 'Paid on ' + formatBillDate(currentPayment.paidDate), 'bill-last-paid'));
  } else if (bill.payments.length) {
    const latestPayment = bill.payments.slice().sort((a, b) => b.paidDate.localeCompare(a.paidDate))[0];
    card.append(node('p', 'Last paid ' + formatBillDate(latestPayment.paidDate), 'bill-last-paid'));
  }

  const actions = node('div', '', 'bill-actions');
  if (status !== 'Paid') {
    const pay = node('button', 'Mark as paid', 'primary');
    pay.type = 'button';
    pay.dataset.action = 'pay';
    pay.dataset.billId = bill.id;
    pay.setAttribute('aria-label', 'Mark ' + bill.name + ' as paid');
    actions.append(pay);
  }
  const edit = node('button', 'Edit');
  edit.type = 'button';
  edit.dataset.action = 'edit';
  edit.dataset.billId = bill.id;
  edit.setAttribute('aria-label', 'Edit ' + bill.name);
  const history = node('button', 'Payment history');
  history.type = 'button';
  history.dataset.action = 'history';
  history.dataset.billId = bill.id;
  history.setAttribute('aria-label', 'View payment history for ' + bill.name);
  const remove = node('button', 'Delete', 'delete-bill');
  remove.type = 'button';
  remove.dataset.action = 'delete';
  remove.dataset.billId = bill.id;
  remove.setAttribute('aria-label', 'Delete ' + bill.name);
  actions.append(edit, history, remove);
  card.append(actions);
  return card;
}

function renderBillsDashboard(user) {
  const section = node('section', '', 'bills-dashboard');
  section.id = 'dashboard-placeholder';
  const heading = node('div', '', 'bills-heading');
  const title = node('h1', 'Bills & Subscriptions');
  title.tabIndex = -1;
  const addButton = node('button', '+ Add bill', 'primary');
  addButton.type = 'button';
  addButton.id = 'add-bill';
  heading.append(title, addButton);

  let bills = [];
  let loadError = '';
  try {
    bills = readBills(user);
  } catch {
    loadError = 'Unable to read saved bills. The stored bill data may be unavailable or invalid.';
  }
  const pending = bills.filter(bill => billStatus(bill) !== 'Paid');
  const totalPending = pending.reduce((sum, bill) => sum + bill.amountPaise, 0);
  const currentMonth = today.slice(0, 7);
  const totalPaidThisMonth = bills.reduce((sum, bill) =>
    sum + bill.payments.reduce((paid, payment) =>
      paid + (payment.paidDate.startsWith(currentMonth) ? payment.amountPaise : 0), 0), 0);
  const upcomingLimit = addDaysToIsoDate(today, upcomingDays);
  const upcoming = pending.filter(bill => billStatus(bill) === 'Pending' &&
    bill.dueDate >= today && bill.dueDate <= upcomingLimit).length;
  const overdue = pending.filter(bill => billStatus(bill) === 'Overdue').length;
  const summary = node('div', '', 'bill-summary');
  appendBillSummary(summary, 'Total bills', String(bills.length));
  appendBillSummary(summary, 'Total pending amount', money(totalPending));
  appendBillSummary(summary, 'Paid this month', money(totalPaidThisMonth));
  appendBillSummary(summary, 'Upcoming (7 days)', String(upcoming));
  appendBillSummary(summary, 'Overdue bills', String(overdue));

  const filters = node('div', '', 'bill-filters');
  const search = document.createElement('input');
  search.type = 'search';
  search.id = 'bill-search';
  search.placeholder = 'Search bills by name';
  search.setAttribute('aria-label', 'Search bills by name');
  const statusFilter = document.createElement('select');
  statusFilter.id = 'bill-status-filter';
  statusFilter.setAttribute('aria-label', 'Filter bills by status');
  [['All statuses', 'All'], ['Paid', 'Paid'], ['Pending', 'Pending'], ['Overdue', 'Overdue']]
    .forEach(([label, value]) => statusFilter.add(new Option(label, value)));
  const categoryFilter = document.createElement('select');
  categoryFilter.id = 'bill-category-filter';
  categoryFilter.setAttribute('aria-label', 'Filter bills by category');
  categoryFilter.add(new Option('All categories', 'All'));
  billCategories.forEach(category => categoryFilter.add(new Option(category, category)));
  const sort = document.createElement('select');
  sort.id = 'bill-sort';
  sort.setAttribute('aria-label', 'Sort bills by due date');
  sort.add(new Option('Earliest due date', 'ascending'));
  sort.add(new Option('Latest due date', 'descending'));
  filters.append(search, statusFilter, categoryFilter, sort);

  const feedback = node('p', loadError, 'bill-feedback');
  feedback.id = 'bills-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = !loadError;
  const list = node('div', '', 'bill-list');
  list.id = 'bill-list';

  function renderList() {
    const query = search.value.trim().toLowerCase();
    const selectedStatus = statusFilter.value;
    const selectedCategory = categoryFilter.value;
    const direction = sort.value === 'descending' ? -1 : 1;
    const filtered = bills
      .filter(bill => bill.name.toLowerCase().includes(query))
      .filter(bill => selectedStatus === 'All' || billStatus(bill) === selectedStatus)
      .filter(bill => selectedCategory === 'All' || bill.category === selectedCategory)
      .sort((a, b) => direction * a.dueDate.localeCompare(b.dueDate) ||
        a.name.localeCompare(b.name));
    list.replaceChildren();
    if (!bills.length && !loadError) {
      const empty = node('div', '', 'bill-empty');
      empty.append(node('h2', 'No bills or subscriptions yet'),
        node('p', 'Add a bill to track upcoming payments and payment history.'));
      list.append(empty);
    } else if (!filtered.length && !loadError) {
      list.append(node('p', 'No bills match your search or filters.', 'empty'));
    } else {
      filtered.forEach(bill => list.append(renderBillCard(bill)));
    }
  }

  section.append(heading, summary, filters, feedback, list);
  addButton.addEventListener('click', () => openBillEditor());
  [search, statusFilter, categoryFilter, sort].forEach(control => {
    control.addEventListener(control === search ? 'input' : 'change', renderList);
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const activeUser = checkSession();
    if (!activeUser) {
      routeApplication();
      return;
    }
    let activeBills;
    try {
      activeBills = readBills(activeUser);
    } catch {
      setBillsFeedback('Unable to read saved bills. The stored bill data may be unavailable or invalid.');
      return;
    }
    const bill = activeBills.find(item => item.id === button.dataset.billId);
    if (!bill) return;
    if (button.dataset.action === 'pay') {
      openBillPayment(bill);
    } else if (button.dataset.action === 'edit') {
      openBillEditor(bill);
    } else if (button.dataset.action === 'history') {
      openBillHistory(bill);
    } else if (button.dataset.action === 'delete' &&
      confirm('Delete the bill "' + bill.name + '" and its payment history?')) {
      if (saveBills(activeUser, activeBills.filter(item => item.id !== bill.id))) {
        showDashboard('#bills');
      }
    }
  });

  renderList();
  return section;
}

function openBillEditor(bill = null) {
  const form = $('bill-form');
  form.reset();
  editingBillId = bill ? bill.id : null;
  $('bill-form-heading').textContent = bill ? 'Edit bill' : 'Add bill';
  $('bill-name').value = bill ? bill.name : '';
  $('bill-category').value = bill ? bill.category : '';
  $('bill-amount').value = bill ? (bill.amountPaise / 100).toFixed(2) : '';
  $('bill-due-date').value = bill ? bill.dueDate : today;
  $('bill-frequency').value = bill ? bill.frequency : 'Monthly';
  $('bill-form-message').textContent = '';
  $('bill-form').querySelectorAll('[aria-invalid="true"]').forEach(input => {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  });
  $('bill-editor').showModal();
  $('bill-name').focus();
}

function openBillPayment(bill) {
  paymentBillId = bill.id;
  $('bill-payment-form').reset();
  $('bill-payment-date').max = today;
  $('bill-payment-date').value = today;
  $('bill-payment-context').textContent =
    bill.name + ' · ' + money(bill.amountPaise) + ' · due ' + formatBillDate(bill.dueDate);
  $('bill-payment-message').textContent = '';
  $('bill-payment-form').querySelectorAll('[aria-invalid="true"]').forEach(input => {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  });
  $('bill-payment-dialog').showModal();
  $('bill-payment-date').focus();
}

function openBillHistory(bill) {
  $('bill-history-heading').textContent = 'Payment history · ' + bill.name;
  const list = $('bill-history-list');
  list.replaceChildren();
  const payments = bill.payments.slice().sort((a, b) =>
    b.paidDate.localeCompare(a.paidDate) || b.dueDate.localeCompare(a.dueDate));
  $('bill-history-empty').hidden = payments.length > 0;
  payments.forEach(payment => {
    const item = node('li');
    item.append(
      node('strong', money(payment.amountPaise) + ' paid on ' + formatBillDate(payment.paidDate)),
      node('span', ' · Bill occurrence due ' + formatBillDate(payment.dueDate))
    );
    list.append(item);
  });
  $('bill-history-dialog').showModal();
}

function monthOffset(value, offset) {
  const [year, month] = value.split('-').map(Number);
  const date = new Date(year, month - 1 + offset, 1);
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}

function healthMonthTotals(rows, month) {
  return rows.reduce((totals, row) => {
    if (!row || typeof row.date !== 'string' || !row.date.startsWith(month)) return totals;
    if (!Number.isFinite(row.value)) return totals;
    if (row.type === 'Income') totals.income += row.value;
    if (row.type === 'Expense') totals.expenses += row.value;
    return totals;
  }, {income: 0, expenses: 0});
}

function appendHealthSummary(container, label, value, id) {
  const card = node('article', '', 'health-summary-card');
  card.dataset.metric = id;
  card.append(node('span', label), node('strong', value));
  container.append(card);
}

function healthPanel(title, className = '') {
  const panel = node('section', '', 'health-panel ' + className);
  panel.append(node('h2', title));
  return panel;
}

function appendHealthMetric(container, label, value) {
  const metric = node('div', '', 'health-mini-metric');
  metric.append(node('span', label), node('strong', value));
  container.append(metric);
}

function healthBar(label, displayValue, percentage, color = '') {
  const row = node('div', '', 'health-bar-row');
  const heading = node('div', '', 'health-bar-heading');
  heading.append(node('span', label), node('strong', displayValue));
  const track = node('div', '', 'health-bar-track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', label);
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-valuenow', String(Math.round(Math.min(100, Math.max(0, percentage)))));
  const fill = node('span', '', 'health-bar-fill' + (color ? ' ' + color : ''));
  fill.style.width = Math.min(100, Math.max(0, percentage)) + '%';
  track.append(fill);
  row.append(heading, track);
  return row;
}

function renderFinancialHealthDashboard(user) {
  const section = node('section', '', 'health-dashboard');
  section.id = 'dashboard-placeholder';
  const heading = node('div', '', 'health-heading');
  const title = node('h1', 'Financial Health');
  title.tabIndex = -1;
  const monthLabel = document.createElement('label');
  monthLabel.htmlFor = 'health-month';
  monthLabel.textContent = 'Report month';
  const monthInput = document.createElement('input');
  monthInput.id = 'health-month';
  monthInput.type = 'month';
  monthInput.value = healthSelectedMonth;
  monthLabel.append(monthInput);
  heading.append(title, monthLabel);

  const month = monthInput.value || today.slice(0, 7);
  const reportData = data;
  const monthRows = reportData.rows.filter(row =>
    row && typeof row.date === 'string' && row.date.startsWith(month));
  const totals = healthMonthTotals(monthRows, month);
  const net = totals.income - totals.expenses;
  const savingsRate = totals.income > 0 ? net / totals.income * 100 : null;
  const budget = financeDataError ? 0 : Number(reportData.limits[month]) || 0;
  const budgetUtilization = budget > 0 ? totals.expenses / budget * 100 : null;

  let bills = [];
  let billsLoaded = true;
  try {
    bills = readBills(user);
  } catch {
    billsLoaded = false;
  }
  const overdueBills = billsLoaded
    ? bills.filter(bill => billStatus(bill) === 'Overdue')
    : [];
  const overdueAmount = overdueBills.reduce((sum, bill) => sum + bill.amountPaise, 0);

  let goals = [];
  let goalsLoaded = true;
  try {
    goals = readSavingsGoals(user);
  } catch {
    goalsLoaded = false;
  }
  const activeGoals = goals.filter(goal => goal.savedPaise < goal.targetPaise);
  const goalsRemaining = activeGoals.reduce((sum, goal) =>
    sum + goal.targetPaise - goal.savedPaise, 0);
  const warning = node('p', '', 'health-data-warning');
  warning.setAttribute('role', 'status');
  warning.setAttribute('aria-live', 'polite');
  if (financeDataError) {
    warning.textContent = financeDataError + ' Health calculations are unavailable until the data can be loaded.';
  } else if (!billsLoaded || !goalsLoaded) {
    warning.textContent = [
      !billsLoaded ? 'Bill data could not be loaded.' : '',
      !goalsLoaded ? 'Savings goal data could not be loaded.' : ''
    ].filter(Boolean).join(' ');
  } else {
    warning.hidden = true;
  }

  const summary = node('div', '', 'health-summary');
  appendHealthSummary(summary, 'Total income', financeDataError ? 'Unavailable' : money(totals.income), 'income');
  appendHealthSummary(summary, 'Total expenses', financeDataError ? 'Unavailable' : money(totals.expenses), 'expenses');
  appendHealthSummary(summary, 'Net savings', financeDataError ? 'Unavailable' : money(net), 'net');
  appendHealthSummary(summary, 'Savings rate',
    savingsRate === null ? 'Not available' : savingsRate.toFixed(1) + '%', 'savings-rate');

  const comparison = healthPanel('Monthly income vs expenses', 'health-comparison');
  const maxCashFlow = Math.max(totals.income, totals.expenses, 1);
  if (financeDataError) {
    comparison.append(node('p', 'Transaction data is unavailable for this account.', 'empty'));
  } else if (totals.income === 0 && totals.expenses === 0) {
    comparison.append(node('p', 'No income or expense transactions are recorded for this month.', 'empty'));
  } else {
    comparison.append(
      healthBar('Income', money(totals.income), totals.income / maxCashFlow * 100, 'income-fill'),
      healthBar('Expenses', money(totals.expenses), totals.expenses / maxCashFlow * 100, 'expense-fill')
    );
  }

  const budgetPanel = healthPanel('Budget health', 'health-budget');
  const budgetMetrics = node('div', '', 'health-budget-metrics');
  appendHealthMetric(budgetMetrics, 'Monthly budget',
    financeDataError ? 'Unavailable' : budget > 0 ? money(budget) : 'Not set');
  appendHealthMetric(budgetMetrics, 'Amount spent', financeDataError ? 'Unavailable' : money(totals.expenses));
  const remainingBudget = budget - totals.expenses;
  appendHealthMetric(budgetMetrics, 'Remaining budget',
    financeDataError ? 'Unavailable' : budget <= 0 ? 'Not available' : remainingBudget >= 0
      ? money(remainingBudget)
      : money(Math.abs(remainingBudget)) + ' over budget');
  appendHealthMetric(budgetMetrics, 'Utilization',
    budgetUtilization === null ? 'Not available' : budgetUtilization.toFixed(1) + '%');
  budgetPanel.append(budgetMetrics);
  if (!financeDataError && budgetUtilization !== null) {
    budgetPanel.append(healthBar('Budget used', budgetUtilization.toFixed(1) + '%',
      budgetUtilization, budgetUtilization > 100 ? 'expense-fill' : ''));
  }
  const budgetWarning = node('p', '', 'health-warning');
  budgetWarning.setAttribute('role', 'status');
  budgetWarning.setAttribute('aria-live', 'polite');
  if (financeDataError) {
    budgetWarning.textContent = 'Budget information is unavailable for this account.';
    budgetWarning.classList.add('neutral');
  } else if (budget <= 0) {
    budgetWarning.textContent = 'No monthly budget is set for this report month.';
    budgetWarning.classList.add('neutral');
  } else if (budgetUtilization > 100) {
    budgetWarning.textContent = 'Spending exceeds this month’s budget by ' +
      money(totals.expenses - budget) + '.';
  } else if (budgetUtilization >= 80) {
    budgetWarning.textContent = 'Budget warning: ' + budgetUtilization.toFixed(1) +
      '% of the monthly budget has been used.';
  } else {
    budgetWarning.textContent = 'Spending is below the 80% budget warning threshold.';
    budgetWarning.classList.add('neutral');
  }
  budgetPanel.append(budgetWarning);

  const categories = {};
  monthRows.forEach(row => {
    if (row.type === 'Expense') categories[row.group] = (categories[row.group] || 0) + row.value;
  });
  const categoryEntries = Object.entries(categories).sort((a, b) => b[1] - a[1]);
  const highestCategory = categoryEntries[0] || null;
  const categoryPanel = healthPanel('Spending by category', 'health-categories');
  if (financeDataError) {
    categoryPanel.append(node('p', 'Spending data is unavailable for this account.', 'empty'));
  } else if (!categoryEntries.length) {
    categoryPanel.append(node('p', 'No expenses are recorded for this month.', 'empty'));
  } else {
    categoryEntries.forEach(([category, amount], index) => {
      categoryPanel.append(healthBar(category, money(amount),
        amount / totals.expenses * 100, 'category-fill'));
      const bar = categoryPanel.lastElementChild.querySelector('.health-bar-fill');
      bar.style.backgroundColor = colors[index % colors.length];
    });
    categoryPanel.append(node('p', 'Highest spending category: ' + highestCategory[0] +
      ' (' + money(highestCategory[1]) + ').', 'health-highlight'));
  }

  const trendPanel = healthPanel('Monthly income and expense trends', 'health-trends');
  const trendMonths = Array.from({length: 6}, (_, index) => monthOffset(month, index - 5));
  const trendValues = trendMonths.map(trendMonth => ({
    month: trendMonth,
    totals: healthMonthTotals(reportData.rows, trendMonth)
  }));
  const trendMax = Math.max(1, ...trendValues.flatMap(item =>
    [item.totals.income, item.totals.expenses]));
  trendValues.forEach(item => {
    const row = node('div', '', 'health-trend-row');
    const dateParts = item.month.split('-').map(Number);
    const label = new Date(dateParts[0], dateParts[1] - 1, 1)
      .toLocaleDateString('en-IN', {month: 'short', year: '2-digit'});
    const monthHeading = node('div', '', 'health-trend-heading');
    monthHeading.append(node('strong', label),
      node('span', 'Income ' + money(item.totals.income) + ' · Expenses ' + money(item.totals.expenses)));
    const bars = node('div', '', 'health-trend-bars');
    [['Income', item.totals.income, 'income-fill'],
      ['Expenses', item.totals.expenses, 'expense-fill']].forEach(([name, amount, fillClass]) => {
      const track = node('div', '', 'health-trend-track');
      track.setAttribute('role', 'img');
      track.setAttribute('aria-label', name + ' ' + money(amount));
      const fill = node('span', '', fillClass);
      fill.style.width = (amount / trendMax * 100) + '%';
      track.append(fill);
      bars.append(track);
    });
    row.append(monthHeading, bars);
    trendPanel.append(row);
  });
  if (financeDataError) {
    trendPanel.append(node('p', 'Transaction history is unavailable for this account.', 'empty'));
  } else if (!reportData.rows.length) {
    trendPanel.append(node('p', 'Trend history will appear after transactions are recorded.', 'empty'));
  }

  const scorePanel = healthPanel('Financial health score', 'health-score-panel');
  const scoreComponents = [];
  let scorePossible = 0;
  let scorePoints = 0;
  if (totals.income > 0) {
    const points = Math.max(0, Math.min(50, savingsRate / 20 * 50));
    scoreComponents.push(['Savings rate', points, 50,
      'Up to 50 points: 0 points at 0% or below; 50 points at 20% or higher.']);
    scorePossible += 50;
    scorePoints += points;
  }
  if (budget > 0) {
    const points = budgetUtilization <= 80 ? 30
      : Math.max(0, Math.min(30, (100 - budgetUtilization) / 20 * 30));
    scoreComponents.push(['Budget usage', points, 30,
      'Up to 30 points: full credit at 80% usage or lower; zero at 100% or higher.']);
    scorePossible += 30;
    scorePoints += points;
  }
  if (billsLoaded && bills.length > 0) {
    const points = Math.max(0, 20 - overdueBills.length * 5);
    scoreComponents.push(['Recorded overdue bills', points, 20,
      'Up to 20 points: 5 points are deducted for each overdue bill, to a minimum of zero.']);
    scorePossible += 20;
    scorePoints += points;
  }
  const scoreAvailable = totals.income > 0 && scoreComponents.length >= 2 && !financeDataError;
  const score = scoreAvailable ? Math.round(scorePoints / scorePossible * 100) : null;
  const scoreTop = node('div', '', 'health-score-top');
  const scoreCircle = node('div', scoreAvailable ? String(score) : '—', 'health-score-circle');
  scoreCircle.setAttribute('role', 'img');
  scoreCircle.setAttribute('aria-label', scoreAvailable
    ? 'Financial health score ' + score + ' out of 100'
    : 'Financial health score unavailable');
  if (scoreAvailable) {
    scoreCircle.style.background = 'conic-gradient(#5146db ' + score + '%, #e9eaf2 ' + score + '%)';
  }
  const scoreSummary = node('p', scoreAvailable
    ? 'Score out of 100 using the available factors below.'
    : 'Insufficient data for a reliable score. Record monthly income and at least a budget or bills to include multiple factors.',
  scoreAvailable ? 'health-score-caption' : 'health-score-caption empty');
  scoreTop.append(scoreCircle, scoreSummary);
  scorePanel.append(scoreTop);
  const scoreBreakdown = node('ul', '', 'health-score-breakdown');
  scoreComponents.forEach(([name, points, maxPoints, explanation]) => {
    const item = node('li');
    item.append(node('strong', name + ': ' + points.toFixed(1) + '/' + maxPoints),
      node('span', explanation));
    scoreBreakdown.append(item);
  });
  if (!scoreComponents.some(([name]) => name === 'Savings rate')) {
    scoreBreakdown.append(node('li', 'Savings rate is not scored because this month has no recorded income.'));
  }
  if (!scoreComponents.some(([name]) => name === 'Budget usage')) {
    scoreBreakdown.append(node('li', financeDataError
      ? 'Budget usage is not scored because budget data is unavailable.'
      : 'Budget usage is not scored because no monthly budget is set.'));
  }
  if (!scoreComponents.some(([name]) => name === 'Recorded overdue bills')) {
    scoreBreakdown.append(node('li', billsLoaded
      ? 'Overdue bills are not scored until bills are recorded.'
      : 'Overdue bills could not be scored because bill data is unavailable.'));
  }
  scorePanel.append(scoreBreakdown,
    node('p', 'Available factor weights are normalized to 100. The score is a demo indicator, not financial advice.',
      'health-score-note'));

  const goalPanel = healthPanel('Savings goal progress', 'health-goals');
  if (!goalsLoaded) {
    goalPanel.append(node('p', 'Savings goal data is unavailable.', 'empty'));
  } else if (!goals.length) {
    goalPanel.append(node('p', 'No savings goals are recorded for this account.', 'empty'));
  } else {
    const goalSummary = node('div', '', 'health-goal-summary');
    appendHealthMetric(goalSummary, 'Goals', String(goals.length));
    appendHealthMetric(goalSummary, 'Completed', String(goals.length - activeGoals.length));
    appendHealthMetric(goalSummary, 'Remaining across active goals', money(goalsRemaining));
    goalPanel.append(goalSummary);
  }

  const recommendationsPanel = healthPanel('Recommendations', 'health-recommendations');
  const recommendations = [];
  if (!financeDataError) {
    if (overdueBills.length) {
      recommendations.push('Prioritize ' + overdueBills.length + ' overdue bill' +
        (overdueBills.length === 1 ? '' : 's') + ' totaling ' + money(overdueAmount) + '.');
    }
    if (budgetUtilization !== null && budgetUtilization >= 80) {
      recommendations.push('Review spending: ' + budgetUtilization.toFixed(1) +
        '% of this month’s budget has been used.');
    }
    if (highestCategory && totals.expenses > 0 &&
        highestCategory[1] / totals.expenses >= 0.3) {
      recommendations.push(highestCategory[0] + ' is the largest expense category at ' +
        money(highestCategory[1]) + '. Review that category for possible savings.');
    }
    if (savingsRate !== null && savingsRate < 10) {
      recommendations.push('Your savings rate is ' + savingsRate.toFixed(1) +
        '%. Consider setting aside a larger portion of monthly income.');
    }
    if (goalsLoaded && activeGoals.length && goalsRemaining > 0) {
      recommendations.push(money(goalsRemaining) + ' remains across ' + activeGoals.length +
        ' active savings goal' + (activeGoals.length === 1 ? '' : 's') + '.');
    }
  }
  if (recommendations.length) {
    const list = node('ul', '', 'health-recommendation-list');
    recommendations.forEach(recommendation => list.append(node('li', recommendation)));
    recommendationsPanel.append(list);
  } else {
    recommendationsPanel.append(node('p',
      financeDataError
        ? 'Recommendations are unavailable because transaction and budget data could not be loaded.'
        : monthRows.length
          ? 'No specific recommendations are indicated by the recorded data for this month.'
          : 'Recommendations will appear when this month has income or expense activity.',
      'empty'));
  }

  const grid = node('div', '', 'health-grid');
  grid.append(comparison, budgetPanel, categoryPanel, trendPanel, scorePanel, goalPanel, recommendationsPanel);
  section.append(heading, warning, summary, grid);
  monthInput.addEventListener('change', () => {
    healthSelectedMonth = monthInput.value || today.slice(0, 7);
    showDashboard('#health');
  });
  return section;
}

function showDashboard(target) {
  const user = checkSession();
  if (!user) {
    showAuth('login');
    return;
  }
  activateFinanceUser(user);

  const page = dashboardPages[target];
  if (target === '#overview') {
    document.title = 'Personal Finance Tracker';
  } else if (page) {
    document.title = `${page.title} | Personal Finance Tracker`;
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
  } else if (target === '#bills') {
    dashboardMain.append(renderBillsDashboard(user));
  } else if (target === '#health') {
    dashboardMain.append(renderFinancialHealthDashboard(user));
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
  activeFinanceEmail=null;
  financeStorageKey=key;
  personal={rows:[],limits:{}};
  data=personal;
  financeDataError='';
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

function clearBillFormError(form) {
  const message = form.querySelector('.form-message');
  message.textContent = '';
  form.querySelectorAll('[aria-invalid="true"]').forEach(input => {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  });
}

function showBillFormError(form, input, message) {
  const messageElement = form.querySelector('.form-message');
  messageElement.textContent = message;
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', messageElement.id);
    input.focus();
  }
}

function newBillId(bills) {
  let id;
  do {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  } while (bills.some(bill => bill.id === id));
  return id;
}

$('bill-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  clearBillFormError(form);
  const nameInput = $('bill-name');
  const categoryInput = $('bill-category');
  const amountInput = $('bill-amount');
  const dueDateInput = $('bill-due-date');
  const frequencyInput = $('bill-frequency');
  const name = nameInput.value.trim();
  const amount = amountInput.valueAsNumber;
  const dueDate = dueDateInput.value;
  const frequency = frequencyInput.value;

  if (!name) {
    showBillFormError(form, nameInput, 'Bill name is required.');
    return;
  }
  if (!billCategories.includes(categoryInput.value)) {
    showBillFormError(form, categoryInput, 'Choose a bill category.');
    return;
  }
  if (!Number.isFinite(amount) || amount < 0.01 ||
      amountInput.validity.stepMismatch || amount > maxGoalAmountRupees) {
    showBillFormError(form, amountInput, 'Enter a positive bill amount.');
    return;
  }
  if (!validBillDate(dueDate) || dueDate < '1900-01-01' || dueDate > '9999-12-31') {
    showBillFormError(form, dueDateInput, 'Choose a valid due date.');
    return;
  }
  if (!billFrequencies.includes(frequency)) {
    showBillFormError(form, frequencyInput, 'Choose a payment frequency.');
    return;
  }

  const user = checkSession();
  if (!user) {
    $('bill-editor').close();
    routeApplication();
    return;
  }
  let bills;
  try {
    bills = readBills(user);
  } catch {
    showBillFormError(form, null, 'Unable to read saved bills. The stored bill data may be unavailable or invalid.');
    return;
  }
  const existingIndex = bills.findIndex(bill => bill.id === editingBillId);
  if (editingBillId && existingIndex === -1) {
    showBillFormError(form, null, 'This bill no longer exists. Close the form and try again.');
    return;
  }
  const existing = editingBillId ? bills[existingIndex] : null;
  const payments = existing ? existing.payments : [];
  if (frequency !== 'One-time' && payments.some(payment => payment.dueDate === dueDate)) {
    showBillFormError(form, dueDateInput,
      'This date is already recorded as paid for this bill. Choose an unpaid due date.');
    return;
  }
  const [, anchorMonth, anchorDay] = billDateParts(dueDate);
  const bill = {
    id: existing ? existing.id : newBillId(bills),
    name,
    category: categoryInput.value,
    amountPaise: Math.round(amount * 100),
    dueDate,
    frequency,
    anchorMonth,
    anchorDay,
    payments
  };
  if (existing) bills[existingIndex] = bill;
  else bills.unshift(bill);

  if (!saveBills(user, bills)) {
    showBillFormError(form, null, 'Unable to save bills. Check browser storage settings and available space.');
    return;
  }
  $('bill-editor').close();
  showDashboard('#bills');
});

$('bill-payment-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  clearBillFormError(form);
  const paidDateInput = $('bill-payment-date');
  const paidDate = paidDateInput.value;
  if (!validBillDate(paidDate) || paidDate > today) {
    showBillFormError(form, paidDateInput, 'Payment date must be today or earlier.');
    return;
  }

  const user = checkSession();
  if (!user) {
    $('bill-payment-dialog').close();
    routeApplication();
    return;
  }
  let bills;
  try {
    bills = readBills(user);
  } catch {
    showBillFormError(form, null, 'Unable to read saved bills. The stored bill data may be unavailable or invalid.');
    return;
  }
  const bill = bills.find(item => item.id === paymentBillId);
  if (!bill) {
    showBillFormError(form, null, 'This bill no longer exists. Close the form and try again.');
    return;
  }
  if (billStatus(bill) === 'Paid' ||
      bill.payments.some(payment => payment.dueDate === bill.dueDate)) {
    showBillFormError(form, null, 'This bill occurrence has already been paid.');
    return;
  }

  bill.payments.push({
    dueDate: bill.dueDate,
    paidDate,
    amountPaise: bill.amountPaise
  });
  if (bill.frequency !== 'One-time') {
    let nextDate = nextBillDueDate(bill);
    let skippedPaidOccurrences = 0;
    while (nextDate && bill.payments.some(payment => payment.dueDate === nextDate) &&
      skippedPaidOccurrences < bill.payments.length) {
      bill.dueDate = nextDate;
      nextDate = nextBillDueDate(bill);
      skippedPaidOccurrences += 1;
    }
    if (nextDate) bill.dueDate = nextDate;
  }
  if (!saveBills(user, bills)) {
    showBillFormError(form, null, 'Unable to save bills. Check browser storage settings and available space.');
    return;
  }
  $('bill-payment-dialog').close();
  showDashboard('#bills');
});

document.querySelectorAll('[data-close-dialog]').forEach(button => {
  button.addEventListener('click', () => {
    const dialog = $(button.dataset.closeDialog);
    if (dialog.open) dialog.close();
  });
});

window.addEventListener('storage', event => {
  if (window.location.hash !== '#health') return;
  const user = checkSession();
  if (!user) {
    routeApplication();
    return;
  }
  const financeKeyForCurrentUser = financeKeyForUser(user);
  const watchedKeys = [financeKeyForCurrentUser, savingsGoalsKey(user), billsStorageKey(user)];
  if (event.key === null || watchedKeys.includes(event.key)) {
    if (event.key === null || event.key === financeKeyForCurrentUser) {
      activeFinanceEmail = null;
      activateFinanceUser(user);
    }
    showDashboard('#health');
  }
});

window.addEventListener('hashchange', handleDashboardHistory);
routeApplication();
