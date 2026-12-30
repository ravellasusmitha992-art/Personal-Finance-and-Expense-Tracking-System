'use strict';
const $ = id => document.getElementById(id);
const key = 'personal-finance-v1';
const financeMigrationOwnerKey = 'personal-finance-v1-owner';
const money = cents => (cents/100).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:cents%100?2:0});
const paise = input => Math.round(input.valueAsNumber*100);
const now = new Date();
const today = new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
let healthSelectedMonth = today.slice(0,7);
let notificationBudgetMonth = today.slice(0,7);
let notificationViewFilter = 'All';
let savingsGoalSort = 'default';
let savingsGoalSummaryYear = today.slice(0,4);
let recurringSort = 'default';
let dismissedDuplicateGroups = new Set();
let calendarSelectedDate = null;
let reportState = {
  period: 'Monthly',
  year: Number(today.slice(0,4)),
  month: today.slice(5,7),
  startDate: today.slice(0,7) + '-01',
  endDate: today,
  category: 'All',
  type: 'All',
  sort: 'date-desc'
};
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
let financeSavedSnapshot=null;
let writable=true;
try {
  const saved=JSON.parse(localStorage.getItem(key));
  if(saved!==null&&!isFinanceData(saved)) throw Error('Invalid legacy data.');
  personal=saved||personal;
} catch {
  writable=false;
  console.warn('Legacy finance data unavailable or invalid. Account data will be checked on login.');
}
let data=personal, editing=null, visible=[];
let transactionPage=1;
function save(next, alertMonths=[]){
  if(!isFinanceData(next)){
    alert('Unable to save invalid finance data. Check the values.');
    return false;
  }
  const isPersonalData=data===personal;
  if(isPersonalData){
    try {
      if(!writable) throw Error();
      if(!FinanceUtils.snapshotMatches(financeSavedSnapshot,localStorage.getItem(financeStorageKey))){
        alert('Finance data changed in another tab. Refresh before saving to avoid overwriting it.');
        return false;
      }
      const serialized=JSON.stringify(next);
      localStorage.setItem(financeStorageKey,serialized);
      financeSavedSnapshot=serialized;
      personal=next;
    } catch {
      alert('Unable to save. Check browser storage settings and available space.');
      return false;
    }
  }
  data=next;
  if(isPersonalData && alertMonths.length && activeFinanceEmail){
    const user=checkSession();
    if(user && user.email===activeFinanceEmail) syncBudgetAlerts(user,alertMonths);
  }
  return true;
}
function node(tag,text,cls=''){
  const element=document.createElement(tag);
  element.textContent=text;
  element.className=cls;
  return element;
}
function render(){
  const month=FinanceUtils.isMonth($('month').value)?$('month').value:localIsoDate().slice(0,7);
  $('month').value=month;
  $('previous-month').disabled=!FinanceUtils.shiftMonth(month,-1);
  $('next-month').disabled=!FinanceUtils.shiftMonth(month,1);
  $('current-month').disabled=month===localIsoDate().slice(0,7);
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
  updateOverviewBudgetAlerts(month,rows);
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
  const amountRange=FinanceUtils.amountRange($('transaction-min').value,$('transaction-max').value);
  $('amount-filter-error').textContent=amountRange.error;
  $('amount-filter-error').hidden=!amountRange.error;
  $('transaction-min').setAttribute('aria-invalid',String(Boolean(amountRange.error)));
  $('transaction-max').setAttribute('aria-invalid',String(Boolean(amountRange.error)));
  visible=FinanceUtils.filterTransactions(FinanceUtils.withinAmount(rows,amountRange),{
    query:$('query').value,type:$('filter').value,category:$('transaction-category').value,sort:$('transaction-sort').value
  });
  const filteredTotals=FinanceUtils.transactionTotals(visible);
  $('filtered-income').textContent=money(filteredTotals.income);
  $('filtered-expenses').textContent=money(filteredTotals.expenses);
  $('filtered-net').textContent=money(filteredTotals.net);
  $('filtered-net').className=filteredTotals.net<0?'red':'';
  $('list').replaceChildren();
  $('csv').disabled=!visible.length;
  $('import-preview').disabled=data!==personal||!activeFinanceEmail||!writable;
  $('export-finance-json').disabled=data!==personal||!activeFinanceEmail||!writable;
  $('import-finance-json').disabled=data!==personal||!activeFinanceEmail||!writable;
  $('copy-budget-open').disabled=data!==personal||!activeFinanceEmail||!writable;
  $('csv').setAttribute('aria-label','Export CSV ('+filteredTotals.count+' matching transactions)');
  if(!visible.length) $('list').append(node('p',rows.length?'No matching transactions.':'Add a transaction or try the demo.','empty'));
  const page=FinanceUtils.paginate(visible,transactionPage);
  transactionPage=page.page;
  $('transaction-previous').disabled=page.page===1;
  $('transaction-next').disabled=page.page===page.pages;
  $('transaction-page').textContent=page.total?page.start+'–'+page.end+' of '+page.total:'0 transactions';
  for(const r of page.items){
    const row=node('div','','row'), info=node('div',r.note), edit=node('button','Edit');
    info.append(node('small',r.group+' · '+r.date));
    edit.onclick=()=>openEntry(r);
    const credit=r.type==='Income';
    const duplicate=node('button','Copy');
    duplicate.type='button';
    duplicate.setAttribute('aria-label','Copy transaction '+r.note);
    duplicate.onclick=()=>{
      const currentDate=localIsoDate();
      const draftDate=currentDate.startsWith(month)?currentDate:month+'-01';
      openEntry(null,FinanceUtils.transactionDraft(r,draftDate));
    };
    row.append(info,node('b',(credit?'+':'−')+money(r.value),credit?'green':''),edit,duplicate);
    $('list').append(row);
  }
  renderDuplicateTransactions();
  renderCashFlowCalendar(month);
}
function clearCalendarSelection(){
  calendarSelectedDate=null;
  const details=$('calendar-day-details');
  if(details) details.hidden=true;
}
function formatCalendarMonthLabel(month){
  const [year,number]=month.split('-').map(Number);
  return new Date(Date.UTC(year,number-1,1)).toLocaleDateString('en-IN',{
    month:'long',
    year:'numeric',
    timeZone:'UTC'
  });
}
function renderCashFlowCalendar(month){
  const grid=$('calendar-grid');
  const label=$('calendar-month-label');
  const incomeEl=$('calendar-income');
  const expensesEl=$('calendar-expenses');
  const netEl=$('calendar-net');
  const emptyEl=$('calendar-empty');
  const details=$('calendar-day-details');
  const dayHeading=$('calendar-day-heading');
  const dayTotals=$('calendar-day-totals');
  const dayList=$('calendar-day-transactions');
  if(!grid||!label||!incomeEl||!expensesEl||!netEl||!emptyEl||!details) return;
  const calendar=FinanceUtils.monthlyCashFlowCalendar(data.rows,month);
  if(!calendar.month){
    grid.replaceChildren();
    details.hidden=true;
    return;
  }
  if(calendarSelectedDate&&!calendarSelectedDate.startsWith(calendar.month+'-')){
    calendarSelectedDate=null;
  }
  label.textContent=formatCalendarMonthLabel(calendar.month);
  const prevButton=$('calendar-prev-month');
  const nextButton=$('calendar-next-month');
  if(prevButton) prevButton.disabled=!FinanceUtils.shiftMonth(calendar.month,-1);
  if(nextButton) nextButton.disabled=!FinanceUtils.shiftMonth(calendar.month,1);

  incomeEl.textContent=money(calendar.totals.income);
  expensesEl.textContent=money(calendar.totals.expenses);
  netEl.textContent=(calendar.totals.net>0?'+':calendar.totals.net<0?'−':'')+money(Math.abs(calendar.totals.net));
  netEl.className=calendar.totals.net<0?'red':calendar.totals.net>0?'green':'';

  grid.replaceChildren();
  for(let i=0;i<calendar.firstWeekday;i++){
    const spacer=node('div','','calendar-cell empty');
    spacer.setAttribute('aria-hidden','true');
    grid.append(spacer);
  }
  for(const entry of calendar.days){
    const selected=calendarSelectedDate===entry.date;
    const cell=node('button','','calendar-cell day kind-'+entry.kind+(selected?' is-selected':''));
    cell.type='button';
    cell.dataset.date=entry.date;
    cell.setAttribute('aria-pressed',String(selected));
    cell.setAttribute(
      'aria-label',
      entry.date+': income '+money(entry.income)+', expenses '+money(entry.expenses)+
        (entry.count?', '+entry.count+(entry.count===1?' transaction':' transactions'):', no transactions')
    );
    cell.append(node('strong',String(entry.day),'calendar-day-number'));
    if(entry.income>0) cell.append(node('span','+'+money(entry.income),'calendar-amount income'));
    if(entry.expenses>0) cell.append(node('span','−'+money(entry.expenses),'calendar-amount expense'));
    cell.onclick=()=>{
      calendarSelectedDate=entry.date;
      renderCashFlowCalendar(calendar.month);
    };
    grid.append(cell);
  }
  for(let i=0;i<calendar.trailingEmptyCells;i++){
    const spacer=node('div','','calendar-cell empty');
    spacer.setAttribute('aria-hidden','true');
    grid.append(spacer);
  }
  emptyEl.hidden=calendar.hasTransactions;

  const selectedEntry=calendarSelectedDate
    ? calendar.days.find(entry=>entry.date===calendarSelectedDate)
    : null;
  if(!selectedEntry){
    details.hidden=true;
    return;
  }
  details.hidden=false;
  if(dayHeading) dayHeading.textContent=selectedEntry.date;
  if(dayTotals){
    dayTotals.replaceChildren(
      node('span','Income: '+money(selectedEntry.income),'green'),
      node('span','Expenses: '+money(selectedEntry.expenses),'red'),
      node('span','Net: '+(selectedEntry.net>0?'+':selectedEntry.net<0?'−':'')+money(Math.abs(selectedEntry.net)))
    );
  }
  if(dayList){
    dayList.replaceChildren();
    if(!selectedEntry.transactions.length){
      dayList.append(node('li','No transactions on this date.','empty'));
    }else{
      for(const row of selectedEntry.transactions){
        const item=node('li');
        const info=node('div');
        info.append(node('strong',row.note),node('small',row.group+' · '+row.type));
        const credit=row.type==='Income';
        item.append(info,node('b',(credit?'+':'−')+money(row.value),credit?'green':'red'));
        dayList.append(item);
      }
    }
  }
}
function clearDuplicateFeedback(){
  const feedback=$('duplicate-feedback');
  if(!feedback) return;
  feedback.textContent='';
  feedback.hidden=true;
}
function setDuplicateFeedback(message){
  const feedback=$('duplicate-feedback');
  if(!feedback) return;
  feedback.textContent=message;
  feedback.hidden=!message;
}
function renderDuplicateTransactions(){
  const container=$('duplicate-groups');
  const countEl=$('duplicate-count');
  if(!container||!countEl) return;
  const groupsFound=FinanceUtils.findDuplicateTransactions(data.rows,dismissedDuplicateGroups);
  countEl.textContent=groupsFound.length+' '+(groupsFound.length===1?'group':'groups');
  container.replaceChildren();
  if(!groupsFound.length){
    container.append(node('p','No potential duplicate transactions found.','empty'));
    return;
  }
  for(const group of groupsFound){
    const article=node('article','','duplicate-group');
    article.dataset.duplicateKey=group.key;
    const header=node('div','','duplicate-group-header');
    const title=node('div','','duplicate-group-title');
    title.append(
      node('strong','Potential duplicate · '+group.date+' · '+group.group+' · '+money(group.value)),
      node('small',group.items.length+' matching transactions · review before making changes')
    );
    const keepButton=node('button','Keep both');
    keepButton.type='button';
    keepButton.dataset.action='keep-both';
    keepButton.setAttribute('aria-label','Keep all potential duplicate transactions for '+group.items[0].row.note+' on '+group.date);
    keepButton.onclick=()=>{
      dismissedDuplicateGroups.add(group.key);
      setDuplicateFeedback('Kept both transactions. This group was dismissed from review.');
      renderDuplicateTransactions();
    };
    header.append(title,keepButton);

    const compare=node('div','','duplicate-compare');
    group.items.forEach(({row},pos)=>{
      const card=node('div','','duplicate-card');
      const cardHeading=node('div','','duplicate-card-heading');
      cardHeading.append(node('span','Transaction '+(pos+1),'duplicate-item-label'));
      if(row.recurringTransactionId||row.occurrenceId){
        cardHeading.append(node('span','Recurring','duplicate-badge'));
      }
      const credit=row.type==='Income';
      const details=node('dl','','duplicate-details');
      [
        ['Description',row.note],
        ['Date',row.date],
        ['Category',row.group],
        ['Type',row.type==='Income'||row.type==='Expense'?row.type:'Unknown'],
        ['Amount',(credit?'+':'−')+money(row.value)]
      ].forEach(([label,value])=>{
        const pair=node('div');
        pair.append(node('dt',label),node('dd',String(value)));
        details.append(pair);
      });
      if(typeof row.description==='string'&&row.description.trim()){
        const extra=node('div');
        extra.append(node('dt','Notes'),node('dd',row.description.trim()));
        details.append(extra);
      }
      const deleteButton=node('button','Delete','delete-duplicate');
      deleteButton.type='button';
      deleteButton.dataset.action='delete-duplicate';
      deleteButton.setAttribute('aria-label','Delete potential duplicate '+row.note+' on '+row.date+' (Transaction '+(pos+1)+')');
      deleteButton.onclick=()=>{
        const confirmed=confirm(
          'Delete this potential duplicate transaction ("'+row.note+'" on '+row.date+' for '+money(row.value)+')? The other transaction will be kept.'
        );
        if(!confirmed) return;
        const nextRows=data.rows.filter(item=>item!==row);
        if(save({...data,rows:nextRows},[row.date.slice(0,7)])){
          setDuplicateFeedback('Selected duplicate deleted.');
          render();
        }
      };
      card.append(cardHeading,details,deleteButton);
      compare.append(card);
    });
    article.append(header,compare);
    container.append(article);
  }
}
function resetFilters(){
  transactionPage=1;
  $('query').value='';
  $('filter').selectedIndex=0;
  $('transaction-category').selectedIndex=0;
  $('transaction-sort').selectedIndex=0;
  $('transaction-min').value='';
  $('transaction-max').value='';
  render();
}
function walletStorageKey(user) {return 'personal-finance-wallet-v1:'+encodeURIComponent(user.email);}
function financeKeyForUser(user){
  return key+':'+encodeURIComponent(user.email);
}
function isFinanceData(value){
  return FinanceUtils.validFinanceData(value,groups);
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
    financeSavedSnapshot=localStorage.getItem(accountKey);
    personal=next;
    data=personal;
    financeStorageKey=accountKey;
    activeFinanceEmail=user.email;
    financeDataError='';
    writable=true;
    $('demo').textContent='Try demo';
    document.querySelector('footer').textContent='Personal Finance and Expense Tracking System · Saved in this browser';
    clearFinanceImportStatus();
    clearBudgetCopyFeedback();
    clearDuplicateFeedback();
    dismissedDuplicateGroups = new Set();
    clearCalendarSelection();
    savingsGoalSort = 'default';
    savingsGoalSummaryYear = localIsoDate().slice(0,4);
    recurringSort = 'default';
    resetFilters();
    return true;
  }catch(error){
    personal={rows:[],limits:{}};
    data=personal;
    financeStorageKey=accountKey;
    activeFinanceEmail=user.email;
    financeDataError='Unable to load this account’s transaction and budget data.';
    writable=false;
    clearFinanceImportStatus();
    clearBudgetCopyFeedback();
    clearDuplicateFeedback();
    dismissedDuplicateGroups = new Set();
    clearCalendarSelection();
    savingsGoalSort = 'default';
    savingsGoalSummaryYear = localIsoDate().slice(0,4);
    recurringSort = 'default';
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
  if(Object.hasOwn(dashboardPages,window.location.hash)) {
    showDashboard(window.location.hash);
  }
};
function setGroups(){
  $('category').replaceChildren(...groups[$('kind').value].map(g=>new Option(g,g)));
}
function openEntry(r,draft=null){
  editing=r;
  const details=r||draft;
  $('entry').reset();
  $('heading').textContent=r?'Edit transaction':draft?'Duplicate transaction':'Add transaction';
  $('remove').hidden=!r;
  $('kind').value=details?.type||'Expense';
  setGroups();
  const month=$('month').value;
  const currentDate=localIsoDate();
  $('day').value=details?.date||(currentDate.startsWith(month)?currentDate:month+'-01');
  if(details){
    $('category').value=details.group;
    $('note').value=details.note;
    $('amount').value=details.value/100;
  }
  $('editor').showModal();
}
$('add').onclick=()=>openEntry(null);
$('kind').onchange=setGroups;
$('entry').onsubmit=e=>{
  e.preventDefault();
  const record={...(editing?.occurrenceId?{
      occurrenceId:editing.occurrenceId,
      recurringTransactionId:editing.recurringTransactionId,
      description:editing.description
    }:{}),
    note:$('note').value.trim(),value:FinanceUtils.parsePaise($('amount').value),type:$('kind').value,
    date:$('day').value,group:$('category').value};
  const error=FinanceUtils.validateTransaction(record,groups);
  if(error){ alert(error); return; }
  const alertMonths=[...new Set([record.date.slice(0,7),
    ...(editing?[editing.date.slice(0,7)]:[])])];
  if(save({...data,rows:[record,...data.rows.filter(r=>r!==editing)]},alertMonths)){
    $('month').value=record.date.slice(0,7);
    $('editor').close();
    resetFilters();
  }
};
$('remove').onclick=()=>{
  if(confirm('Delete this transaction?')&&save(
    {...data,rows:data.rows.filter(r=>r!==editing)},[editing.date.slice(0,7)])){
    $('editor').close();
    render();
  }
};
function offerPreviousBudget(){
  const offer=FinanceUtils.previousBudgetOffer(data.limits,$('month').value);
  $('copy-previous-budget').hidden=!offer;
  $('previous-budget-summary').hidden=!offer;
  $('previous-budget-summary').textContent=offer?'Previous budget ('+offer.fromMonth+'): '+money(offer.amount):'';
  return offer;
}
$('limit').onclick=()=>{
  $('cap').value=(data.limits[$('month').value]||0)/100;
  offerPreviousBudget();
  $('planner').showModal();
};
$('copy-previous-budget').onclick=()=>{
  const offer=offerPreviousBudget();
  if(offer) $('cap').value=(offer.amount/100).toFixed(2);
};
$('plan').onsubmit=e=>{
  e.preventDefault();
  const value=FinanceUtils.parsePaise($('cap').value,true);
  if(value===null || !FinanceUtils.isMonth($('month').value)){
    alert('Enter a valid budget amount and month.');
    return;
  }
  if(save({...data,limits:{...data.limits,[$('month').value]:value}},
    [$('month').value])){
    $('planner').close();
    render();
  }
};
let budgetCopyAccount=null;
function clearBudgetCopyFeedback(){
  const status=$('budget-copy-feedback');
  if(!status) return;
  status.textContent='';
  status.hidden=true;
}
function setBudgetCopyStatus(message,isError=false){
  const status=$('budget-copy-status');
  status.textContent=message;
  status.className=isError?'form-message':'';
}
function clearBudgetCopyPreview(){
  budgetCopyAccount=null;
  setBudgetCopyStatus('');
  $('budget-copy-preview').replaceChildren();
  $('budget-copy-confirm').disabled=true;
}
function renderBudgetCopyPreview(plan){
  const container=$('budget-copy-preview');
  container.replaceChildren();
  if(plan.copied.length){
    container.append(node('p','Will be copied from '+plan.sourceMonth+' to '+plan.destinationMonth+':'));
    const list=node('ol','');
    for(const item of plan.copied){
      list.append(node('li',item.label+' · '+money(item.amount)));
    }
    container.append(list);
  }
  if(plan.skipped.length){
    container.append(node('p','Skipped (existing '+plan.destinationMonth+' value preserved):'));
    const list=node('ol','');
    for(const item of plan.skipped){
      list.append(node('li',item.label+' · keeps '+money(item.existingAmount)+' (skips '+money(item.sourceAmount)+' from '+plan.sourceMonth+')'));
    }
    container.append(list);
  }
  if(plan.preserved.length){
    container.append(node('p','Existing '+plan.destinationMonth+' budgets preserved (not in '+plan.sourceMonth+'):'));
    const list=node('ol','');
    for(const item of plan.preserved){
      list.append(node('li',item.label+' · keeps '+money(item.amount)));
    }
    container.append(list);
  }
}
function updateBudgetCopyPlan(){
  const confirmButton=$('budget-copy-confirm');
  if(budgetCopyAccount!==activeFinanceEmail||!csvAccountAvailable()){
    setBudgetCopyStatus('Active account changed. Reopen the dialog and try again.',true);
    $('budget-copy-preview').replaceChildren();
    confirmButton.disabled=true;
    return null;
  }
  const destinationMonth=$('budget-copy-month').value;
  const plan=FinanceUtils.planPreviousBudgetCopy(data,destinationMonth,groups);
  if(plan.error){
    setBudgetCopyStatus(plan.error,true);
    $('budget-copy-preview').replaceChildren();
    confirmButton.disabled=true;
    return plan;
  }
  renderBudgetCopyPreview(plan);
  if(!plan.hasSource){
    setBudgetCopyStatus('No budgets found in '+plan.sourceMonth+' to copy into '+plan.destinationMonth+'.'+
      (plan.preserved.length?' Existing '+plan.destinationMonth+' budgets will be preserved.':''));
    confirmButton.disabled=true;
    return plan;
  }
  if(!plan.hasChanges){
    setBudgetCopyStatus('All budgets from '+plan.sourceMonth+' already exist in '+plan.destinationMonth+'. No values will be overwritten.');
    confirmButton.disabled=true;
    return plan;
  }
  setBudgetCopyStatus('Ready to copy '+plan.copied.length+' budget'+(plan.copied.length===1?'':'s')+
    ' from '+plan.sourceMonth+' to '+plan.destinationMonth+
    (plan.skipped.length?' ('+plan.skipped.length+' skipped, existing values preserved)':'')+'.');
  confirmButton.disabled=false;
  return plan;
}
$('copy-budget-open').onclick=()=>{
  if(!csvAccountAvailable()) return;
  clearBudgetCopyFeedback();
  clearBudgetCopyPreview();
  budgetCopyAccount=activeFinanceEmail;
  $('budget-copy-month').value=FinanceUtils.isMonth($('month').value)?$('month').value:localIsoDate().slice(0,7);
  updateBudgetCopyPlan();
  $('budget-copy-dialog').showModal();
};
$('budget-copy-dialog').addEventListener('close',clearBudgetCopyPreview);
$('budget-copy-month').onchange=$('budget-copy-month').oninput=()=>{
  if($('budget-copy-dialog').open) updateBudgetCopyPlan();
};
$('budget-copy-confirm').onclick=()=>{
  if(!$('budget-copy-dialog').open) return;
  const user=checkSession();
  if(!user||user.email!==activeFinanceEmail||financeStorageKey!==financeKeyForUser(user)||data!==personal||!writable){
    setBudgetCopyStatus('Active account changed. Reopen the dialog and try again.',true);
    return;
  }
  const plan=updateBudgetCopyPlan();
  if(!plan||plan.error||!plan.hasChanges) return;
  const summary=plan.copied.length+' budget'+(plan.copied.length===1?'':'s');
  if(!confirm('Copy '+summary+' from '+plan.sourceMonth+' to '+plan.destinationMonth+'? Existing destination budgets will be preserved.')) return;
  if(!save(plan.data,[plan.destinationMonth])){
    setBudgetCopyStatus('Unable to save copied budgets. Your existing data has not been changed.',true);
    return;
  }
  $('month').value=plan.destinationMonth;
  $('budget-copy-dialog').close();
  resetFilters();
  const feedback=$('budget-copy-feedback');
  feedback.textContent='Copied '+summary+' from '+plan.sourceMonth+' to '+plan.destinationMonth+'.'+
    (plan.skipped.length?' '+plan.skipped.length+' existing budget'+(plan.skipped.length===1?' was':'s were')+' preserved.':'');
  feedback.hidden=false;
};
function downloadBlob(blob,filename){
  const link=document.createElement('a');
  const url=URL.createObjectURL(blob);
  link.href=url;
  link.download=filename;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function downloadCSV(rows,filename){
  downloadBlob(new Blob(['\ufeff',FinanceUtils.csvText(rows)],{type:'text/csv;charset=utf-8'}),filename);
}
$('export-finance-json').onclick=()=>{
  if(!csvAccountAvailable()) return;
  const exported=FinanceUtils.financeExport(data,new Date().toISOString());
  downloadBlob(new Blob([JSON.stringify(exported,null,2)],{type:'application/json;charset=utf-8'}),
    'finance-transactions-budgets-'+localIsoDate()+'.json');
};
$('csv').onclick=()=>{
  const table=[['Date','Description','Category','Type','Amount (INR)'],
    ...visible.map(r=>[r.date,r.note,r.group,r.type,(r.value/100).toFixed(2)])];
  downloadCSV(table,'transactions-'+$('month').value+'.csv');
};

let csvPreviewVersion=0;
let csvPreview=null;
function clearCsvPreview(){
  csvPreviewVersion++;
  csvPreview=null;
  $('csv-import-file').value='';
  $('csv-import-status').textContent='';
  $('csv-import-rows').replaceChildren();
  $('csv-import-confirm').disabled=true;
  $('csv-skip-duplicates').checked=true;
}
function csvAccountAvailable(){
  const user=checkSession();
  return Boolean(user&&user.email===activeFinanceEmail&&data===personal&&writable);
}
$('import-preview').onclick=()=>{
  if(!csvAccountAvailable()) return;
  clearCsvPreview();
  $('csv-import-dialog').showModal();
};
$('csv-import-dialog').addEventListener('close',clearCsvPreview);
$('csv-import-file').onchange=async()=>{
  const version=++csvPreviewVersion;
  const account=activeFinanceEmail;
  csvPreview=null;
  $('csv-import-confirm').disabled=true;
  $('csv-import-rows').replaceChildren();
  const file=$('csv-import-file').files[0];
  if(!file){$('csv-import-status').textContent='Choose a CSV file.';return;}
  $('csv-import-status').textContent='Checking CSV…';
  try{
    if(file.size>1000000) throw Error('CSV must be smaller than 1 MB.');
    const content=await file.text();
    if(version!==csvPreviewVersion||!$('csv-import-dialog').open||account!==activeFinanceEmail||!csvAccountAvailable()) return;
    const rows=FinanceUtils.parseTransactionCsv(content,groups);
    csvPreview={account,rows};
    updateCsvImportPlan();
    const preview=node('ol','');
    for(const record of rows.slice(0,10)){
      preview.append(node('li',record.date+' · '+record.note+' · '+record.type+' · '+money(record.value)));
    }
    $('csv-import-rows').append(preview);
  }catch(error){
    if(version===csvPreviewVersion&&$('csv-import-dialog').open) $('csv-import-status').textContent=error.message;
  }
};

function updateCsvImportPlan(){
  if(!csvPreview||csvPreview.account!==activeFinanceEmail||!csvAccountAvailable()){
    $('csv-import-confirm').disabled=true;return null;
  }
  const plan=FinanceUtils.planTransactionImport(data.rows,csvPreview.rows,$('csv-skip-duplicates').checked);
  $('csv-import-status').textContent=csvPreview.rows.length+' valid rows: '+plan.added.length+' new, '+plan.skipped+' skipped. Showing up to 10 file rows.';
  $('csv-import-confirm').disabled=!plan.added.length;
  return plan;
}
$('csv-skip-duplicates').onchange=updateCsvImportPlan;
$('csv-import-confirm').onclick=()=>{
  if(!$('csv-import-dialog').open) return;
  const plan=updateCsvImportPlan();
  if(!plan||!plan.added.length) return;
  if(!confirm('Import '+plan.added.length+' new transactions into this account?')) return;
  if(!save({...data,rows:plan.rows},plan.months)) return;
  $('month').value=plan.added[0].date.slice(0,7);
  $('csv-import-dialog').close();
  resetFilters();
};
function clearFinanceImportStatus(){
  const status=$('finance-import-status');
  if(!status) return;
  status.textContent='';
  status.hidden=true;
}
let jsonPreviewVersion=0;
let jsonPreview=null;
function setJsonImportStatus(message,isError=false){
  const status=$('json-import-status');
  status.textContent=message;
  status.className=isError?'form-message':'';
}
function clearJsonPreview(){
  jsonPreviewVersion++;
  jsonPreview=null;
  $('json-import-file').value='';
  setJsonImportStatus('');
  $('json-import-preview').replaceChildren();
  $('json-import-confirm').disabled=true;
}
function updateJsonImportPlan(){
  if(!jsonPreview||jsonPreview.account!==activeFinanceEmail||!csvAccountAvailable()){
    $('json-import-confirm').disabled=true;
    return null;
  }
  const plan=FinanceUtils.planFinanceJsonImport(data,jsonPreview.backup);
  const summaryParts=[
    plan.addedRows.length+' new transaction'+(plan.addedRows.length===1?'':'s')+
      (plan.skippedRows?' ('+plan.skippedRows+' skipped)':''),
    plan.addedLimits.length+' new monthly budget'+(plan.addedLimits.length===1?'':'s')+
      (plan.skippedLimits?' ('+plan.skippedLimits+' skipped)':''),
    plan.addedCategoryLimits.length+' new category budget'+(plan.addedCategoryLimits.length===1?'':'s')+
      (plan.skippedCategoryLimits?' ('+plan.skippedCategoryLimits+' skipped)':'')
  ];
  const exportedNote=jsonPreview.backup.exportedAt?'Exported: '+jsonPreview.backup.exportedAt+'. ':'';
  setJsonImportStatus(plan.hasChanges
    ? exportedNote+'Ready to import: '+summaryParts.join(', ')+'.'
    : exportedNote+'Nothing new to import: '+summaryParts.join(', ')+'.');
  $('json-import-confirm').disabled=!plan.hasChanges;
  return plan;
}
function renderJsonImportPreview(plan){
  const container=$('json-import-preview');
  container.replaceChildren();
  if(plan.addedRows.length){
    container.append(node('p','Transactions to import (showing up to 10):'));
    const list=node('ol','');
    for(const record of plan.addedRows.slice(0,10)){
      list.append(node('li',record.date+' · '+record.note+' · '+record.group+' · '+record.type+' · '+money(record.value)));
    }
    container.append(list);
  }
  if(plan.addedLimits.length||plan.addedCategoryLimits.length){
    container.append(node('p','Budgets to import (showing up to 10):'));
    const list=node('ol','');
    const budgetItems=[
      ...plan.addedLimits.map(item=>item.month+' · Monthly budget · '+money(item.amount)),
      ...plan.addedCategoryLimits.map(item=>item.month+' · '+item.category+' · '+money(item.amount))
    ];
    for(const text of budgetItems.slice(0,10)){
      list.append(node('li',text));
    }
    container.append(list);
  }
}
$('import-finance-json').onclick=()=>{
  if(!csvAccountAvailable()) return;
  clearFinanceImportStatus();
  clearJsonPreview();
  $('json-import-dialog').showModal();
};
$('json-import-dialog').addEventListener('close',clearJsonPreview);
$('json-import-file').onchange=async()=>{
  const version=++jsonPreviewVersion;
  const account=activeFinanceEmail;
  jsonPreview=null;
  $('json-import-confirm').disabled=true;
  $('json-import-preview').replaceChildren();
  const file=$('json-import-file').files[0];
  if(!file){setJsonImportStatus('Choose a JSON backup file.',true);return;}
  setJsonImportStatus('Checking JSON backup…');
  try{
    if(file.size>5000000) throw Error('JSON backup must be smaller than 5 MB.');
    const content=await file.text();
    if(version!==jsonPreviewVersion||!$('json-import-dialog').open||account!==activeFinanceEmail||!csvAccountAvailable()) return;
    const backup=FinanceUtils.parseFinanceJson(content,groups);
    jsonPreview={account,backup};
    const plan=updateJsonImportPlan();
    if(plan) renderJsonImportPreview(plan);
  }catch(error){
    if(version===jsonPreviewVersion&&$('json-import-dialog').open){
      setJsonImportStatus(error&&error.message?error.message:'Unable to read the selected JSON backup file.',true);
    }
  }
};
$('json-import-confirm').onclick=()=>{
  if(!$('json-import-dialog').open) return;
  const user=checkSession();
  if(!user||user.email!==activeFinanceEmail||financeStorageKey!==financeKeyForUser(user)){
    setJsonImportStatus('Active account changed. Reopen the import dialog and try again.',true);
    return;
  }
  const plan=updateJsonImportPlan();
  if(!plan||!plan.hasChanges) return;
  const summary=
    plan.addedRows.length+' transaction'+(plan.addedRows.length===1?'':'s')+', '+
    plan.addedLimits.length+' monthly budget'+(plan.addedLimits.length===1?'':'s')+', and '+
    plan.addedCategoryLimits.length+' category budget'+(plan.addedCategoryLimits.length===1?'':'s');
  if(!confirm('Import '+summary+' into this account?')) return;
  if(!save(plan.data,plan.months)){
    setJsonImportStatus('Import failed. Your existing data has not been changed.',true);
    return;
  }
  const targetMonth=plan.addedRows.length
    ? plan.addedRows[0].date.slice(0,7)
    : plan.months[0];
  if(targetMonth&&FinanceUtils.isMonth(targetMonth)) $('month').value=targetMonth;
  $('json-import-dialog').close();
  resetFilters();
  const status=$('finance-import-status');
  status.textContent='Imported '+summary+' successfully.'+
    ((plan.skippedRows||plan.skippedLimits||plan.skippedCategoryLimits)
      ? ' Existing and duplicate records were skipped.'
      : '');
  status.hidden=false;
};
function selectOverviewMonth(month){
  if(!FinanceUtils.isMonth(month)) return;
  $('month').value=month;
  $('month').onchange();
}
$('previous-month').onclick=()=>selectOverviewMonth(FinanceUtils.shiftMonth($('month').value,-1));
$('next-month').onclick=()=>selectOverviewMonth(FinanceUtils.shiftMonth($('month').value,1));
if($('calendar-prev-month')) $('calendar-prev-month').onclick=()=>selectOverviewMonth(FinanceUtils.shiftMonth($('month').value,-1));
if($('calendar-next-month')) $('calendar-next-month').onclick=()=>selectOverviewMonth(FinanceUtils.shiftMonth($('month').value,1));
$('current-month').onclick=()=>selectOverviewMonth(localIsoDate().slice(0,7));
$('month').onchange=()=>{
  if(!FinanceUtils.isMonth($('month').value)) $('month').value=localIsoDate().slice(0,7);
  const user=checkSession();
  if(user) syncBudgetAlerts(user,[$('month').value]);
  resetFilters();
};
for(const category of [...new Set([...groups.Expense,...groups.Income])].sort()){
  $('transaction-category').add(new Option(category,category));
}
function resetTransactionPage(){transactionPage=1;render();}
$('filter').onchange=$('query').oninput=resetTransactionPage;
$('transaction-category').onchange=$('transaction-sort').onchange=resetTransactionPage;
$('transaction-min').oninput=$('transaction-max').oninput=resetTransactionPage;
$('clear-filters').onclick=resetFilters;
$('transaction-previous').onclick=()=>{transactionPage--;render();};
$('transaction-next').onclick=()=>{transactionPage++;render();};
render();

/* Dashboard navigation */
const dashboardMain = document.querySelector('.app-layout main');
const dashboardLinks = document.querySelectorAll('.side-link');
const overviewContent = [...dashboardMain.children];

const dashboardPages = {
  '#budget': {title:'Budget Planner',description:'Plan monthly expenses and track category limits.',icon:'◫'},
  '#accounts': {title:'Accounts & Balances',description:'Track manual balances and transfers.',icon:'▥'},
  '#profile': {title:'Profile & Settings',description:'Manage your local account.',icon:'⚙'},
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
  },
  '#reports': {
    title: 'Reports & Analytics',
    description: 'Review financial activity across selected dates.',
    icon: '▤'
  },
  '#insights': {
    title: 'Spending Insights',
    description: 'Explore transaction patterns in a selected month.',
    icon: '◉'
  },
  '#recurring': {
    title: 'Recurring Transactions',
    description: 'Manage scheduled income and expenses.',
    icon: '⟳'
  },
  '#notifications': {
    title: 'Notifications',
    description: 'Review budget alerts and manage notification preferences.',
    icon: '♢'
  }
};

const savingsGoalsStoragePrefix = 'personal-finance-savings-goals-v1:';
const maxGoalAmountRupees = 999999999;
let editingGoalId = null;
let contributionGoalId = null;

function isValidGoalDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}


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
    isValidGoalDate(goal.targetDate) &&
    typeof goal.description === 'string' &&
    (goal.completedDate === undefined ||
      (typeof goal.completedDate === 'string' && isValidGoalDate(goal.completedDate)))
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

function appendGoalSummary(container, label, value, metric) {
  const card = node('div', '', 'goal-summary-card');
  if (metric) card.dataset.metric = metric;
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
  if (complete) {
    card.append(node('p', 'Completed on: ' +
      (isValidGoalDate(goal.completedDate) ? formatGoalDate(goal.completedDate) : 'Not recorded'),
      'goal-date'));
  }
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

  const currentYear = localIsoDate().slice(0, 4);
  const availableYears = FinanceUtils.savingsGoalYears(goals, currentYear);
  if (!availableYears.includes(savingsGoalSummaryYear)) {
    savingsGoalSummaryYear = availableYears[0] || currentYear;
  }
  const yearlySection = node('section', '', 'goal-yearly-summary');
  yearlySection.id = 'goal-yearly-summary';
  const yearlyHeading = node('div', '', 'goal-yearly-heading');
  yearlyHeading.append(node('h2', 'Yearly summary'));
  const yearLabel = document.createElement('label');
  yearLabel.htmlFor = 'goal-summary-year';
  yearLabel.textContent = 'Year';
  const yearSelect = document.createElement('select');
  yearSelect.id = 'goal-summary-year';
  yearSelect.setAttribute('aria-label', 'Select calendar year for savings goal summary');
  availableYears.forEach(year => yearSelect.add(new Option(year, year)));
  yearSelect.value = savingsGoalSummaryYear;
  yearSelect.disabled = Boolean(loadError);
  yearLabel.append(yearSelect);
  yearlyHeading.append(yearLabel);
  const yearlyBody = node('div', '', 'goal-yearly-body');
  yearlyBody.id = 'goal-yearly-body';
  yearlySection.append(yearlyHeading, yearlyBody);

  function renderYearlySummary() {
    yearlyBody.replaceChildren();
    if (loadError) return;
    const yearly = FinanceUtils.yearlySavingsGoalSummary(goals, savingsGoalSummaryYear);
    const metrics = node('div', '', 'goal-summary');
    metrics.id = 'goal-yearly-metrics';
    appendGoalSummary(metrics, 'Contributions recorded', money(yearly.totalContributionsPaise), 'contributions');
    appendGoalSummary(metrics, 'Completed in ' + yearly.year, String(yearly.completedInYearCount), 'completed-in-year');
    appendGoalSummary(metrics, 'Active goals', String(yearly.activeGoalsCount), 'active-goals');
    appendGoalSummary(metrics, 'Completed goals', String(yearly.completedGoalsCount), 'completed-goals');
    yearlyBody.append(metrics);
    if (!yearly.hasActivity) {
      const empty = node('div', '', 'goal-empty');
      empty.id = 'goal-yearly-empty';
      empty.append(
        node('p', 'No savings contributions or completed goals were recorded in ' + yearly.year + '.'),
        node('p', 'Only recorded dated contributions and completion dates are included in yearly totals.')
      );
      yearlyBody.append(empty);
      return;
    }
    if (yearly.goalTotals.length) {
      const breakdown = node('ul', '', 'goal-yearly-breakdown');
      breakdown.id = 'goal-yearly-breakdown';
      yearly.goalTotals.forEach(entry => {
        const item = node('li');
        item.append(
          node('strong', entry.name || 'Savings goal'),
          node('span', money(entry.amountPaise) + ' · ' + entry.contributionCount +
            (entry.contributionCount === 1 ? ' contribution' : ' contributions'))
        );
        breakdown.append(item);
      });
      yearlyBody.append(breakdown);
    }
  }
  renderYearlySummary();

  const sortBar = node('div', '', 'goal-sort-bar');
  const sortLabel = document.createElement('label');
  sortLabel.htmlFor = 'goal-sort';
  sortLabel.textContent = 'Sort goals';
  const sortSelect = document.createElement('select');
  sortSelect.id = 'goal-sort';
  [
    ['Default order', 'default'],
    ['Progress: Highest First', 'progress-desc'],
    ['Progress: Lowest First', 'progress-asc'],
    ['Target Amount: Highest First', 'target-desc'],
    ['Target Amount: Lowest First', 'target-asc'],
    ['Remaining Amount: Lowest First', 'remaining-asc'],
    ['Target Date: Earliest First', 'date-asc'],
    ['Target Date: Latest First', 'date-desc']
  ].forEach(([label, value]) => sortSelect.add(new Option(label, value)));
  sortSelect.value = savingsGoalSort;
  sortSelect.disabled = !goals.length || Boolean(loadError);
  sortLabel.append(sortSelect);
  sortBar.append(sortLabel);

  const feedback = node('p', loadError, 'goal-feedback');
  feedback.id = 'goals-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = !loadError;
  const activeHeading = node('h2', 'Active goals', 'goal-section-heading');
  const list = node('div', '', 'goal-list');
  list.id = 'goal-list';
  const completedSection = node('section', '', 'completed-goals-section');
  completedSection.id = 'completed-goals-section';
  completedSection.append(node('h2', 'Completed goals', 'goal-section-heading'));
  const completedList = node('div', '', 'goal-list');
  completedList.id = 'completed-goal-list';
  completedSection.append(completedList);
  function renderGoalList() {
    list.replaceChildren();
    completedList.replaceChildren();
    if (!goals.length && !loadError) {
      const empty = node('div', '', 'goal-empty');
      empty.append(node('h2', 'No savings goals yet'), node('p', 'Create a goal to start tracking your progress.'));
      list.append(empty);
      const completedEmpty = node('div', '', 'goal-empty');
      completedEmpty.append(node('p', 'No completed goals yet.'));
      completedList.append(completedEmpty);
      return;
    }
    const sorted = FinanceUtils.sortSavingsGoals(goals, savingsGoalSort);
    const activeGoals = sorted.filter(goal => goal.savedPaise < goal.targetPaise);
    const completedGoals = sorted.filter(goal => goal.savedPaise >= goal.targetPaise);
    if (!activeGoals.length && !loadError) {
      const empty = node('div', '', 'goal-empty');
      empty.append(node('p', 'No active savings goals.'));
      list.append(empty);
    } else {
      activeGoals.forEach(goal => list.append(renderSavingsGoal(goal)));
    }
    if (!completedGoals.length && !loadError) {
      const completedEmpty = node('div', '', 'goal-empty');
      completedEmpty.append(node('p', 'No completed goals yet.'));
      completedList.append(completedEmpty);
    } else {
      completedGoals.forEach(goal => completedList.append(renderSavingsGoal(goal)));
    }
  }
  renderGoalList();
  section.append(heading, summary, yearlySection, sortBar, feedback, activeHeading, list, completedSection);

  yearSelect.addEventListener('change', () => {
    savingsGoalSummaryYear = yearSelect.value;
    renderYearlySummary();
  });
  sortSelect.addEventListener('change', () => {
    savingsGoalSort = sortSelect.value;
    renderGoalList();
  });
  addButton.addEventListener('click', () => openGoalEditor());
  function handleGoalAction(event) {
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
  }
  list.addEventListener('click', handleGoalAction);
  completedList.addEventListener('click', handleGoalAction);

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
const recurringStoragePrefix = 'personal-finance-recurring-v1:';
const recurringFrequencies = ['Daily', 'Weekly', 'Monthly', 'Yearly'];
const notificationsStoragePrefix = 'personal-finance-notifications-v1:';
let editingRecurringId = null;
let recurringSystemError = '';
let notificationSystemError = '';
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

function recurringStorageKey(user) {
  return recurringStoragePrefix + encodeURIComponent(user.email);
}

function validRecurringDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 9999) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function recurringOccurrenceDate(schedule, index) {
  const [startYear, startMonth, startDay] = schedule.startDate.split('-').map(Number);
  let year = startYear;
  let month = startMonth;
  let day = startDay;
  if (schedule.frequency === 'Daily' || schedule.frequency === 'Weekly') {
    const date = new Date(Date.UTC(startYear, startMonth - 1, startDay));
    date.setUTCDate(date.getUTCDate() + index *
      (schedule.frequency === 'Daily' ? 1 : 7));
    year = date.getUTCFullYear();
    month = date.getUTCMonth() + 1;
    day = date.getUTCDate();
    if (year > 9999) return null;
    return [String(year).padStart(4, '0'), String(month).padStart(2, '0'),
      String(day).padStart(2, '0')].join('-');
  } else if (schedule.frequency === 'Monthly') {
    const monthIndex = startYear * 12 + startMonth - 1 + index;
    year = Math.floor(monthIndex / 12);
    month = monthIndex % 12 + 1;
  } else {
    year = startYear + index;
  }
  if (year > 9999) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  day = Math.min(startDay, lastDay);
  return [String(year).padStart(4, '0'), String(month).padStart(2, '0'),
    String(day).padStart(2, '0')].join('-');
}

function validRecurringSchedule(schedule) {
  if (!schedule || typeof schedule.id !== 'string' || !schedule.id ||
      typeof schedule.title !== 'string' || !schedule.title.trim() ||
      !Number.isSafeInteger(schedule.amountPaise) || schedule.amountPaise <= 0 ||
      !['Income', 'Expense'].includes(schedule.type) ||
      !groups[schedule.type].includes(schedule.category) ||
      !recurringFrequencies.includes(schedule.frequency) ||
      !validRecurringDate(schedule.startDate) ||
      !Number.isSafeInteger(schedule.nextOccurrenceIndex) ||
      schedule.nextOccurrenceIndex < 0 ||
      !(schedule.nextDueDate === null || validRecurringDate(schedule.nextDueDate)) ||
      !(schedule.endDate === null || validRecurringDate(schedule.endDate)) ||
      (schedule.endDate && schedule.endDate < schedule.startDate) ||
      !['Active', 'Paused'].includes(schedule.status) ||
      typeof schedule.description !== 'string') return false;
  const expectedDate = recurringOccurrenceDate(schedule, schedule.nextOccurrenceIndex);
  return schedule.nextDueDate === expectedDate ||
    (schedule.nextDueDate === null && schedule.endDate &&
      expectedDate && expectedDate > schedule.endDate) ||
    (schedule.nextDueDate === null && !expectedDate);
}

function readRecurringTransactions(user) {
  const saved = localStorage.getItem(recurringStorageKey(user));
  if (saved === null) return [];
  const schedules = JSON.parse(saved);
  if (!Array.isArray(schedules) || !schedules.every(validRecurringSchedule) ||
      new Set(schedules.map(schedule => schedule.id)).size !== schedules.length) {
    throw new Error('Stored recurring transaction data is invalid.');
  }
  return schedules;
}

function saveRecurringTransactions(user, schedules) {
  try {
    localStorage.setItem(recurringStorageKey(user), JSON.stringify(schedules));
    recurringSystemError = '';
    return true;
  } catch {
    recurringSystemError = 'Unable to save recurring transactions. Check browser storage settings and available space.';
    return false;
  }
}

function localIsoDate() {
  const date = new Date();
  return new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function processRecurringTransactions(user, currentDate = localIsoDate()) {
  if (data !== personal || !writable) return 0;
  let schedules;
  try {
    schedules = readRecurringTransactions(user);
  } catch {
    recurringSystemError = 'Unable to read recurring transactions. The stored schedule data may be unavailable or invalid.';
    return 0;
  }

  const occurrenceIds = new Set(data.rows
    .map(row => row && row.occurrenceId)
    .filter(id => typeof id === 'string'));
  const generatedRows = [];
  let schedulesChanged = false;
  const updatedSchedules = schedules.map(schedule => {
    if (schedule.status !== 'Active') return schedule;
    let index = schedule.nextOccurrenceIndex;
    let nextDueDate = schedule.nextDueDate || recurringOccurrenceDate(schedule, index);
    if (nextDueDate && schedule.endDate && nextDueDate > schedule.endDate) {
      nextDueDate = null;
    }
    while (nextDueDate && nextDueDate <= currentDate &&
        (!schedule.endDate || nextDueDate <= schedule.endDate)) {
      const occurrenceId = schedule.id + ':' + nextDueDate;
      if (!occurrenceIds.has(occurrenceId)) {
        generatedRows.push({
          note: schedule.title,
          value: schedule.amountPaise,
          type: schedule.type,
          date: nextDueDate,
          group: schedule.category,
          description: schedule.description,
          recurringTransactionId: schedule.id,
          occurrenceId
        });
        occurrenceIds.add(occurrenceId);
      }
      index += 1;
      nextDueDate = recurringOccurrenceDate(schedule, index);
      schedulesChanged = true;
    }
    if (nextDueDate && schedule.endDate && nextDueDate > schedule.endDate) {
      nextDueDate = null;
      schedulesChanged = true;
    }
    if (index !== schedule.nextOccurrenceIndex || nextDueDate !== schedule.nextDueDate) {
      schedulesChanged = true;
      return {...schedule, nextOccurrenceIndex: index, nextDueDate};
    }
    return schedule;
  });

  const generatedMonths = [...new Set(generatedRows.map(row => row.date.slice(0, 7)))];
  if (generatedRows.length && !save(
    {...data, rows: [...generatedRows, ...data.rows]}, generatedMonths)) {
    recurringSystemError = 'Unable to add scheduled transactions to your finance data.';
    return 0;
  }
  if (schedulesChanged && !saveRecurringTransactions(user, updatedSchedules)) return generatedRows.length;
  return generatedRows.length;
}

function resumeRecurringSchedule(schedule, currentDate = localIsoDate()) {
  let index = schedule.nextOccurrenceIndex;
  let nextDueDate = schedule.nextDueDate || recurringOccurrenceDate(schedule, index);
  while (nextDueDate && nextDueDate <= currentDate &&
      (!schedule.endDate || nextDueDate <= schedule.endDate)) {
    index += 1;
    nextDueDate = recurringOccurrenceDate(schedule, index);
  }
  if (nextDueDate && schedule.endDate && nextDueDate > schedule.endDate) {
    nextDueDate = null;
  }
  return {...schedule, status: 'Active', nextOccurrenceIndex: index, nextDueDate};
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
  const headerActions = node('div', '', 'bill-header-actions');
  const exportPaymentsButton = node('button', '↓ Export payment history CSV');
  exportPaymentsButton.type = 'button';
  exportPaymentsButton.id = 'export-bill-payments-csv';
  exportPaymentsButton.title = 'Export all recorded bill payments for this account as CSV';
  const addButton = node('button', '+ Add bill', 'primary');
  addButton.type = 'button';
  addButton.id = 'add-bill';
  headerActions.append(exportPaymentsButton, addButton);
  heading.append(title, headerActions);

  let bills = [];
  let loadError = '';
  try {
    bills = readBills(user);
  } catch {
    loadError = 'Unable to read saved bills. The stored bill data may be unavailable or invalid.';
  }
  const totalPayments = bills.reduce((sum, bill) =>
    sum + (Array.isArray(bill.payments) ? bill.payments.length : 0), 0);
  exportPaymentsButton.disabled = Boolean(loadError) || totalPayments === 0;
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
  const upcomingFilter = document.createElement('select');
  upcomingFilter.id = 'bill-upcoming-filter';
  upcomingFilter.setAttribute('aria-label', 'Filter upcoming bills');
  [
    ['All bills', 'all'],
    ['Due within 7 days', '7'],
    ['Due within 15 days', '15'],
    ['Due within 30 days', '30'],
    ['All upcoming bills', 'upcoming']
  ].forEach(([label, value]) => upcomingFilter.add(new Option(label, value)));
  const sort = document.createElement('select');
  sort.id = 'bill-sort';
  sort.setAttribute('aria-label', 'Sort bills by due date');
  sort.add(new Option('Earliest due date', 'ascending'));
  sort.add(new Option('Latest due date', 'descending'));
  const clearFilters = node('button', 'Clear filters');
  clearFilters.type = 'button';
  clearFilters.id = 'bill-clear-filters';
  filters.append(search, statusFilter, categoryFilter, upcomingFilter, sort, clearFilters);

  const feedback = node('p', loadError, 'bill-feedback');
  feedback.id = 'bills-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = !loadError;
  const list = node('div', '', 'bill-list');
  list.id = 'bill-list';

  function renderList() {
    const filtered = FinanceUtils.filterBills(bills, {
      query: search.value,
      status: statusFilter.value,
      category: categoryFilter.value,
      upcoming: upcomingFilter.value,
      sort: sort.value,
      today,
      addDays: addDaysToIsoDate,
      getStatus: billStatus
    });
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
  exportPaymentsButton.addEventListener('click', () => {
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
    const rows = FinanceUtils.billPaymentsCsvRows(activeBills);
    if (rows.length <= 1) {
      setBillsFeedback('No bill payment history to export yet.');
      return;
    }
    setBillsFeedback('');
    downloadCSV(rows, 'bill-payments-' + localIsoDate() + '.csv');
  });
  clearFilters.addEventListener('click', () => {
    search.value = '';
    statusFilter.value = 'All';
    categoryFilter.value = 'All';
    upcomingFilter.value = 'all';
    sort.value = 'ascending';
    renderList();
  });
  [search, statusFilter, categoryFilter, upcomingFilter, sort].forEach(control => {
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

function recurringStatus(schedule) {
  if (schedule.status === 'Paused') return 'Paused';
  return schedule.nextDueDate ? 'Active' : 'Ended';
}

function expectedMonthlyRecurringAmount(schedule) {
  const multiplier = {
    Daily: 365 / 12,
    Weekly: 52 / 12,
    Monthly: 1,
    Yearly: 1 / 12
  }[schedule.frequency];
  return Math.round(schedule.amountPaise * multiplier);
}

function appendRecurringSummary(container, label, value, id) {
  const card = node('article', '', 'recurring-summary-card');
  if (id) card.dataset.metric = id;
  card.append(node('span', label), node('strong', value));
  container.append(card);
}

function renderRecurringCard(schedule) {
  const status = recurringStatus(schedule);
  const card = node('article', '', 'recurring-card');
  const titleId = 'recurring-title-' + schedule.id;
  const heading = node('div', '', 'recurring-card-heading');
  const title = node('h2', schedule.title);
  title.id = titleId;
  heading.append(title, node('span', status, 'recurring-status ' + status.toLowerCase()));
  card.setAttribute('aria-labelledby', titleId);
  const details = node('div', '', 'recurring-card-details');
  details.append(
    node('span', schedule.type, 'recurring-type ' + schedule.type.toLowerCase()),
    node('span', schedule.category),
    node('span', schedule.frequency),
    node('span', schedule.nextDueDate
      ? 'Next due ' + formatBillDate(schedule.nextDueDate)
      : 'No future due date')
  );
  card.append(heading, details, node('p', money(schedule.amountPaise), 'recurring-amount'));
  card.append(node('p', 'Starts ' + formatBillDate(schedule.startDate) +
    (schedule.endDate ? ' · Ends ' + formatBillDate(schedule.endDate) : ''),
    'recurring-date-range'));
  if (schedule.description) card.append(node('p', schedule.description, 'recurring-description'));

  const actions = node('div', '', 'recurring-actions');
  const edit = node('button', 'Edit');
  edit.type = 'button';
  edit.dataset.action = 'edit';
  edit.dataset.scheduleId = schedule.id;
  edit.setAttribute('aria-label', 'Edit ' + schedule.title);
  const toggle = node('button', status === 'Paused' ? 'Resume' : 'Pause');
  toggle.type = 'button';
  toggle.dataset.action = 'toggle';
  toggle.dataset.scheduleId = schedule.id;
  toggle.setAttribute('aria-label',
    (status === 'Paused' ? 'Resume ' : 'Pause ') + schedule.title);
  toggle.disabled = status === 'Ended';
  const remove = node('button', 'Delete', 'delete-recurring');
  remove.type = 'button';
  remove.dataset.action = 'delete';
  remove.dataset.scheduleId = schedule.id;
  remove.setAttribute('aria-label', 'Delete ' + schedule.title);
  actions.append(edit, toggle, remove);
  card.append(actions);
  return card;
}

function renderRecurringDashboard(user) {
  const section = node('section', '', 'recurring-dashboard');
  section.id = 'dashboard-placeholder';
  const heading = node('div', '', 'recurring-heading');
  const title = node('h1', 'Recurring Transactions');
  title.tabIndex = -1;
  const addButton = node('button', '+ Add recurring transaction', 'primary');
  addButton.type = 'button';
  addButton.id = 'add-recurring';
  addButton.disabled = data !== personal || !writable;
  heading.append(title, addButton);

  let schedules = [];
  let loadError = recurringSystemError;
  try {
    schedules = readRecurringTransactions(user);
  } catch {
    loadError = 'Unable to read recurring transactions. The stored schedule data may be unavailable or invalid.';
  }
  if (data !== personal) {
    loadError = 'Exit demo mode to manage schedules or generate recurring transactions for your account.';
  } else if (!writable) {
    loadError = loadError || 'Recurring transaction storage is unavailable in this browser session.';
  }
  const active = schedules.filter(schedule => recurringStatus(schedule) === 'Active');
  const paused = schedules.filter(schedule => recurringStatus(schedule) === 'Paused');
  const expectedIncome = active.reduce((sum, schedule) =>
    sum + (schedule.type === 'Income' ? expectedMonthlyRecurringAmount(schedule) : 0), 0);
  const expectedExpenses = active.reduce((sum, schedule) =>
    sum + (schedule.type === 'Expense' ? expectedMonthlyRecurringAmount(schedule) : 0), 0);
  const upcomingLimit = addDaysToIsoDate(localIsoDate(), 30);
  const upcoming = active.filter(schedule =>
    schedule.nextDueDate >= localIsoDate() && schedule.nextDueDate <= upcomingLimit)
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

  const summary = node('div', '', 'recurring-summary');
  appendRecurringSummary(summary, 'Active recurring transactions', String(active.length), 'active');
  appendRecurringSummary(summary, 'Expected monthly income', money(expectedIncome), 'income');
  appendRecurringSummary(summary, 'Expected monthly expenses', money(expectedExpenses), 'expenses');
  appendRecurringSummary(summary, 'Upcoming (30 days)', String(upcoming.length), 'upcoming');
  appendRecurringSummary(summary, 'Paused recurring transactions', String(paused.length), 'paused');

  const upcomingPanel = node('section', '', 'recurring-upcoming');
  upcomingPanel.append(node('h2', 'Upcoming recurring transactions'));
  if (upcoming.length) {
    const upcomingList = node('ul');
    upcoming.forEach(schedule => {
      const item = node('li');
      item.append(node('strong', schedule.title),
        node('span', formatBillDate(schedule.nextDueDate) + ' · ' +
          schedule.frequency + ' · ' + money(schedule.amountPaise)));
      upcomingList.append(item);
    });
    upcomingPanel.append(upcomingList);
  } else {
    upcomingPanel.append(node('p', 'No active transactions are due in the next 30 days.', 'empty'));
  }

  const filters = node('div', '', 'recurring-filters');
  const search = document.createElement('input');
  search.type = 'search';
  search.id = 'recurring-search';
  search.placeholder = 'Search title, category, or details';
  search.setAttribute('aria-label', 'Search recurring transactions by title, category, description, type, or frequency');
  const categoryFilter = document.createElement('select');
  categoryFilter.id = 'recurring-category-filter';
  categoryFilter.setAttribute('aria-label', 'Filter recurring transactions by category');
  categoryFilter.add(new Option('All categories', 'All'));
  Array.from(new Set([...groups.Income, ...groups.Expense]))
    .forEach(category => categoryFilter.add(new Option(category, category)));
  const statusFilter = document.createElement('select');
  statusFilter.id = 'recurring-status-filter';
  statusFilter.setAttribute('aria-label', 'Filter recurring transactions by status');
  [['All statuses', 'All'], ['Active', 'Active'], ['Paused', 'Paused'], ['Ended', 'Ended']]
    .forEach(([label, value]) => statusFilter.add(new Option(label, value)));
  const sortSelect = document.createElement('select');
  sortSelect.id = 'recurring-sort';
  sortSelect.setAttribute('aria-label', 'Sort recurring transactions by next due date');
  [
    ['Default', 'default'],
    ['Next Due: Earliest First', 'next-due-asc'],
    ['Next Due: Latest First', 'next-due-desc']
  ].forEach(([label, value]) => sortSelect.add(new Option(label, value)));
  sortSelect.value = recurringSort;
  const clearFilters = node('button', 'Clear filters');
  clearFilters.type = 'button';
  clearFilters.id = 'recurring-clear-filters';
  filters.append(search, categoryFilter, statusFilter, sortSelect, clearFilters);

  const feedback = node('p', loadError, 'recurring-feedback');
  feedback.id = 'recurring-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = !loadError;
  const list = node('div', '', 'recurring-list');
  list.id = 'recurring-list';

  function renderList() {
    const trimmed = search.value.trim();
    const selectedCategory = categoryFilter.value;
    const selectedStatus = statusFilter.value;
    const filtered = FinanceUtils.filterRecurringTransactions(schedules, {
      query: search.value,
      category: selectedCategory,
      status: selectedStatus,
      sort: recurringSort,
      getStatus: recurringStatus
    });
    list.replaceChildren();
    if (!schedules.length && !loadError) {
      const empty = node('div', '', 'recurring-empty');
      empty.append(node('h2', 'No recurring transactions yet'),
        node('p', 'Add a schedule to automatically record recurring income or expenses when they are due.'));
      list.append(empty);
    } else if (!filtered.length && !loadError) {
      const empty = node('div', '', 'recurring-empty');
      empty.append(node('h2', 'No matching recurring transactions'));
      const hasFilters = selectedCategory !== 'All' || selectedStatus !== 'All';
      const detail = trimmed && hasFilters
        ? 'No recurring transactions match "' + trimmed + '" with the selected filters. Try a different search term or clear filters.'
        : trimmed
          ? 'No recurring transactions match "' + trimmed + '". Try a different search term or clear filters.'
          : 'No recurring transactions match the selected filters. Try adjusting or clearing filters.';
      empty.append(node('p', detail));
      list.append(empty);
    } else {
      filtered.forEach(schedule => list.append(renderRecurringCard(schedule)));
    }
  }

  section.append(heading, summary, upcomingPanel, filters, feedback, list);
  addButton.addEventListener('click', () => openRecurringEditor());
  clearFilters.addEventListener('click', () => {
    search.value = '';
    categoryFilter.value = 'All';
    statusFilter.value = 'All';
    recurringSort = 'default';
    sortSelect.value = 'default';
    renderList();
  });
  search.addEventListener('input', renderList);
  categoryFilter.addEventListener('change', renderList);
  statusFilter.addEventListener('change', renderList);
  sortSelect.addEventListener('change', () => {
    recurringSort = sortSelect.value;
    renderList();
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button || data !== personal || !writable) return;
    const activeUser = checkSession();
    if (!activeUser) {
      routeApplication();
      return;
    }
    let activeSchedules;
    try {
      activeSchedules = readRecurringTransactions(activeUser);
    } catch {
      setRecurringFeedback('Unable to read recurring transactions. The stored schedule data may be unavailable or invalid.');
      return;
    }
    const schedule = activeSchedules.find(item => item.id === button.dataset.scheduleId);
    if (!schedule) return;
    if (button.dataset.action === 'edit') {
      openRecurringEditor(schedule);
    } else if (button.dataset.action === 'toggle') {
      const updated = activeSchedules.map(item => item.id !== schedule.id ? item :
        item.status === 'Paused'
          ? resumeRecurringSchedule(item)
          : {...item, status: 'Paused'});
      if (saveRecurringTransactions(activeUser, updated)) showDashboard('#recurring');
      else setRecurringFeedback(recurringSystemError);
    } else if (button.dataset.action === 'delete' &&
      confirm('Delete "' + schedule.title + '"? Transactions already generated will remain in your records.')) {
      if (saveRecurringTransactions(activeUser,
        activeSchedules.filter(item => item.id !== schedule.id))) {
        showDashboard('#recurring');
      } else {
        setRecurringFeedback(recurringSystemError);
      }
    }
  });
  renderList();
  return section;
}

function setRecurringFeedback(message, success = false) {
  const feedback = $('recurring-feedback');
  if (!feedback) return;
  feedback.textContent = message;
  feedback.classList.toggle('success', success);
  feedback.hidden = !message;
}

function setRecurringCategories(selectedCategory = '') {
  const type = $('recurring-type').value;
  const categories = groups[type];
  $('recurring-category').replaceChildren(
    ...categories.map(category => new Option(category, category))
  );
  if (categories.includes(selectedCategory)) $('recurring-category').value = selectedCategory;
}

function updateRecurringPreview() {
  const startDate = $('recurring-start-date').value;
  const frequency = $('recurring-frequency').value;
  if (!validRecurringDate(startDate) || !recurringFrequencies.includes(frequency)) {
    $('recurring-next-preview').textContent = 'Choose a start date and frequency to preview the first due date.';
    return;
  }
  const firstDue = recurringOccurrenceDate({startDate, frequency}, 0);
  $('recurring-next-preview').textContent =
    'First scheduled date: ' + formatBillDate(firstDue);
}

function openRecurringEditor(schedule = null) {
  if (data !== personal || !writable) {
    setRecurringFeedback('Exit demo mode and check browser storage before changing recurring transactions.');
    return;
  }
  const form = $('recurring-form');
  form.reset();
  editingRecurringId = schedule ? schedule.id : null;
  $('recurring-form-heading').textContent =
    schedule ? 'Edit recurring transaction' : 'Add recurring transaction';
  $('recurring-title').value = schedule ? schedule.title : '';
  $('recurring-amount').value = schedule ? (schedule.amountPaise / 100).toFixed(2) : '';
  $('recurring-type').value = schedule ? schedule.type : 'Expense';
  setRecurringCategories(schedule ? schedule.category : groups.Expense[0]);
  $('recurring-frequency').value = schedule ? schedule.frequency : 'Monthly';
  $('recurring-start-date').value = schedule ? schedule.startDate : localIsoDate();
  $('recurring-end-date').value = schedule && schedule.endDate ? schedule.endDate : '';
  $('recurring-description').value = schedule ? schedule.description : '';
  $('recurring-form-message').textContent = '';
  form.querySelectorAll('[aria-invalid="true"]').forEach(input => {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  });
  updateRecurringPreview();
  $('recurring-editor').showModal();
  $('recurring-title').focus();
}

function recurringId(schedules) {
  let id;
  do {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  } while (schedules.some(schedule => schedule.id === id));
  return id;
}

$('recurring-type').addEventListener('change', () => setRecurringCategories());
$('recurring-start-date').addEventListener('change', updateRecurringPreview);
$('recurring-frequency').addEventListener('change', updateRecurringPreview);
$('recurring-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = $('recurring-form');
  const message = $('recurring-form-message');
  const fail = (input, text) => {
    message.textContent = text;
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', message.id);
      input.focus();
    }
  };
  form.querySelectorAll('[aria-invalid="true"]').forEach(input => {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
  });
  message.textContent = '';
  const title = $('recurring-title').value.trim();
  const amount = amountInPaise($('recurring-amount'));
  const type = $('recurring-type').value;
  const category = $('recurring-category').value;
  const frequency = $('recurring-frequency').value;
  const startDate = $('recurring-start-date').value;
  const endDate = $('recurring-end-date').value || null;
  const description = $('recurring-description').value.trim();
  if (!title) return fail($('recurring-title'), 'Transaction title is required.');
  if (!Number.isSafeInteger(amount) || amount <= 0 ||
      amount > 99999999900) return fail($('recurring-amount'), 'Enter an amount greater than zero.');
  if (!['Income', 'Expense'].includes(type)) return fail($('recurring-type'), 'Choose a valid transaction type.');
  if (!groups[type].includes(category)) return fail($('recurring-category'), 'Choose a category for this transaction type.');
  if (!recurringFrequencies.includes(frequency)) return fail($('recurring-frequency'), 'Choose a valid frequency.');
  if (!validRecurringDate(startDate)) return fail($('recurring-start-date'), 'Choose a valid start date.');
  if (endDate && !validRecurringDate(endDate)) return fail($('recurring-end-date'), 'Choose a valid end date.');
  if (endDate && endDate < startDate) {
    return fail($('recurring-end-date'), 'End date cannot be before the start date.');
  }
  const user = checkSession();
  if (!user || data !== personal || !writable) {
    return fail(null, 'Sign in and exit demo mode before saving recurring transactions.');
  }
  let schedules;
  try {
    schedules = readRecurringTransactions(user);
  } catch {
    return fail(null, 'Unable to read saved recurring transactions. The stored schedule data may be invalid.');
  }
  const existing = editingRecurringId
    ? schedules.find(item => item.id === editingRecurringId)
    : null;
  if (editingRecurringId && !existing) {
    return fail(null, 'This recurring transaction is no longer available. Reload the dashboard and try again.');
  }
  const scheduleChanged = existing &&
    (existing.startDate !== startDate || existing.frequency !== frequency);
  const nextOccurrenceIndex = !existing || scheduleChanged
    ? 0
    : existing.nextOccurrenceIndex;
  const draft = {
    id: existing ? existing.id : recurringId(schedules),
    title,
    amountPaise: amount,
    type,
    category,
    frequency,
    startDate,
    nextOccurrenceIndex,
    nextDueDate: !existing || scheduleChanged
      ? startDate
      : existing.nextDueDate || recurringOccurrenceDate({startDate, frequency}, nextOccurrenceIndex),
    endDate,
    status: existing ? existing.status : 'Active',
    description
  };
  if (draft.nextDueDate && endDate && draft.nextDueDate > endDate) {
    draft.nextDueDate = null;
  }
  if (!validRecurringSchedule(draft)) {
    return fail(null, 'The recurring schedule could not be validated. Check the dates and frequency.');
  }
  const updated = existing
    ? schedules.map(item => item.id === existing.id ? draft : item)
    : [draft, ...schedules];
  if (!saveRecurringTransactions(user, updated)) {
    return fail(null, recurringSystemError);
  }
  $('recurring-editor').close();
  showDashboard('#recurring');
});

const budgetSeverityNames = ['reminder', 'warning', 'critical', 'exceeded'];

function notificationsKey(user) {
  return notificationsStoragePrefix + encodeURIComponent(user.email);
}

function defaultNotificationState() {
  return {
    preferences: {
      enabled: true,
      categoryEnabled: true,
      thresholds: {reminder: 50, warning: 75, critical: 90},
      severities: {reminder: true, warning: true, critical: true, exceeded: true}
    },
    notifications: []
  };
}

function validNotificationState(state) {
  const preferences = state && state.preferences;
  const thresholds = preferences && preferences.thresholds;
  const severities = preferences && preferences.severities;
  if (!state || !Array.isArray(state.notifications) || !preferences ||
      typeof preferences.enabled !== 'boolean' ||
      typeof preferences.categoryEnabled !== 'boolean' ||
      !thresholds || !Number.isInteger(thresholds.reminder) ||
      !Number.isInteger(thresholds.warning) || !Number.isInteger(thresholds.critical) ||
      thresholds.reminder < 1 || thresholds.reminder >= thresholds.warning ||
      thresholds.warning >= thresholds.critical || thresholds.critical >= 100 ||
      !severities || budgetSeverityNames.some(name => typeof severities[name] !== 'boolean')) {
    return false;
  }
  const ids = new Set();
  const keys = new Set();
  return state.notifications.every(notification => {
    if (!notification || typeof notification.id !== 'string' || !notification.id ||
        typeof notification.uniqueKey !== 'string' || !notification.uniqueKey ||
        typeof notification.title !== 'string' || typeof notification.message !== 'string' ||
        !budgetSeverityNames.includes(notification.severity) ||
        typeof notification.createdAt !== 'string' ||
        Number.isNaN(Date.parse(notification.createdAt)) ||
        typeof notification.period !== 'string' || typeof notification.scope !== 'string' ||
        !Number.isInteger(notification.threshold) || notification.threshold < 1 ||
        notification.threshold > 100 ||
        typeof notification.read !== 'boolean' || ids.has(notification.id) ||
        keys.has(notification.uniqueKey)) return false;
    ids.add(notification.id);
    keys.add(notification.uniqueKey);
    return true;
  });
}

function readNotificationState(user) {
  const saved = localStorage.getItem(notificationsKey(user));
  if (saved === null) return defaultNotificationState();
  const state = JSON.parse(saved);
  if (!validNotificationState(state)) {
    throw new Error('Stored notification data is invalid.');
  }
  return state;
}

function updateNotificationBadge(user = null) {
  const badge = $('notification-count');
  if (!badge) return;
  if (!user) {
    badge.hidden = true;
    badge.textContent = '';
    return;
  }
  try {
    const state = readNotificationState(user);
    const unread = state.notifications.filter(item => !item.read).length;
    badge.textContent = unread > 99 ? '99+' : String(unread);
    badge.setAttribute('aria-label', unread + ' unread notifications');
    badge.hidden = unread === 0;
    notificationSystemError = '';
  } catch {
    badge.hidden = true;
    badge.textContent = '';
    notificationSystemError = 'Unable to read notifications for this account.';
  }
}

function saveNotificationState(user, state) {
  try {
    if (!validNotificationState(state)) throw new Error('Notification data is invalid.');
    localStorage.setItem(notificationsKey(user), JSON.stringify(state));
    notificationSystemError = '';
    updateNotificationBadge(user);
    return true;
  } catch {
    notificationSystemError = 'Unable to save notifications. Check browser storage settings and available space.';
    return false;
  }
}

function categoryBudgetsForMonth(month) {
  const byMonth = data.categoryLimits && data.categoryLimits[month];
  if (!byMonth || typeof byMonth !== 'object' || Array.isArray(byMonth)) return [];
  return Object.entries(byMonth).filter(([category, amount]) =>
    groups.Expense.includes(category) && Number.isSafeInteger(amount) && amount > 0);
}

function budgetScopesForMonth(month, rows, preferences) {
  const monthRows = rows.filter(row => row && typeof row.date === 'string' &&
    row.date.startsWith(month) &&
    row.type === 'Expense' && Number.isSafeInteger(row.value) && row.value > 0);
  const scopes = [];
  const monthlyBudget = data.limits[month];
  if (Number.isSafeInteger(monthlyBudget) && monthlyBudget > 0) {
    scopes.push({
      key: 'monthly',
      name: 'Monthly budget',
      budget: monthlyBudget,
      spent: monthRows.reduce((sum, row) => sum + row.value, 0)
    });
  }
  if (preferences.categoryEnabled) {
    const categoryTotals = new Map();
    monthRows.forEach(row => {
      categoryTotals.set(row.group, (categoryTotals.get(row.group) || 0) + row.value);
    });
    categoryBudgetsForMonth(month).forEach(([category, budget]) => {
      scopes.push({
        key: 'category:' + category,
        name: category + ' budget',
        budget,
        spent: categoryTotals.get(category) || 0,
        category
      });
    });
  }
  return scopes;
}

function budgetThresholds(preferences) {
  return [
    {severity: 'reminder', threshold: preferences.thresholds.reminder, title: 'Spending reminder'},
    {severity: 'warning', threshold: preferences.thresholds.warning, title: 'Budget warning'},
    {severity: 'critical', threshold: preferences.thresholds.critical, title: 'Critical warning'},
    {severity: 'exceeded', threshold: 100, title: 'Budget exceeded'}
  ];
}

function reachedBudgetAlerts(month, rows, preferences) {
  const alerts = [];
  budgetScopesForMonth(month, rows, preferences).forEach(scope => {
    budgetThresholds(preferences).forEach(level => {
      if (!preferences.severities[level.severity] ||
          scope.spent * 100 < scope.budget * level.threshold) return;
      const percent = scope.spent / scope.budget * 100;
      alerts.push({
        month,
        scope,
        level,
        percent,
        message: scope.name + ' is at ' + percent.toFixed(1) + '% (' +
          money(scope.spent) + ' of ' + money(scope.budget) + ').'
      });
    });
  });
  return alerts;
}

function syncBudgetAlerts(user, months) {
  if (data !== personal || !Array.isArray(months)) return 0;
  let state;
  try {
    state = readNotificationState(user);
  } catch {
    notificationSystemError = 'Unable to read notifications for this account.';
    updateNotificationBadge(null);
    return 0;
  }
  if (!state.preferences.enabled) {
    updateNotificationBadge(user);
    return 0;
  }
  const existingKeys = new Set(state.notifications.map(item => item.uniqueKey));
  let added = 0;
  [...new Set(months)].filter(month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    .forEach(month => {
      reachedBudgetAlerts(month, data.rows, state.preferences).forEach(alert => {
        const uniqueKey = month + '|' + alert.scope.key + '|' +
          alert.level.severity + '|' + alert.level.threshold;
        if (existingKeys.has(uniqueKey)) return;
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
        const scopeTitle = alert.scope.category
          ? alert.scope.category + ' · ' + alert.level.title
          : alert.level.title;
        state.notifications.unshift({
          id,
          uniqueKey,
          title: scopeTitle,
          message: alert.message,
          severity: alert.level.severity,
          createdAt: new Date().toISOString(),
          period: month,
          scope: alert.scope.key,
          threshold: alert.level.threshold,
          read: false
        });
        existingKeys.add(uniqueKey);
        added += 1;
      });
    });
  if (added && !saveNotificationState(user, state)) return 0;
  updateNotificationBadge(user);
  return added;
}

function budgetWarningDetails(month, rows) {
  const user = activeFinanceEmail ? {email: activeFinanceEmail} : null;
  if (!user || data !== personal) return [];
  let preferences;
  try {
    preferences = readNotificationState(user).preferences;
  } catch {
    return [];
  }
  if (!preferences.enabled) return [];
  const warnings = [];
  budgetScopesForMonth(month, rows, preferences).forEach(scope => {
    const reached = budgetThresholds(preferences).filter(level =>
      preferences.severities[level.severity] &&
      scope.spent * 100 >= scope.budget * level.threshold);
    const level = reached[reached.length - 1];
    if (!level) return;
    warnings.push({
      severity: level.severity,
      text: scope.name + ' ' + level.title.toLowerCase() + ': ' +
        (scope.spent / scope.budget * 100).toFixed(1) + '% used.'
    });
  });
  return warnings;
}

function appendBudgetWarnings(container, month, rows, className = '') {
  const warnings = budgetWarningDetails(month, rows);
  if (!warnings.length) return;
  const list = node('div', '', 'budget-alert-list ' + className);
  warnings.forEach(warning => {
    const item = node('p', warning.text, 'budget-alert-item severity-' + warning.severity);
    list.append(item);
  });
  container.append(list);
}

function updateOverviewBudgetAlerts(month, rows) {
  const container = $('budget-alerts-overview');
  if (!container) return;
  container.replaceChildren();
  if (!activeFinanceEmail) {
    container.hidden = true;
    return;
  }
  appendBudgetWarnings(container, month, rows);
  container.hidden = !container.childElementCount;
}

function notificationId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function renderNotificationsDashboard(user) {
  const section = node('section', '', 'notifications-dashboard');
  section.id = 'dashboard-placeholder';
  const heading = node('div', '', 'notifications-heading');
  const title = node('h1', 'Notifications');
  title.tabIndex = -1;
  const markAll = node('button', 'Mark all as read');
  markAll.type = 'button';
  markAll.id = 'mark-all-notifications';
  heading.append(title, markAll);

  let state;
  let loadError = notificationSystemError;
  try {
    state = readNotificationState(user);
    notificationSystemError = '';
  } catch {
    state = defaultNotificationState();
    loadError = 'Unable to read notifications or preferences. The saved notification data may be invalid.';
  }
  const unreadCount = state.notifications.filter(item => !item.read).length;
  markAll.disabled = unreadCount === 0 || Boolean(loadError);

  const feedback = node('p', loadError, 'notification-feedback');
  feedback.id = 'notifications-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = !loadError;

  const preferencesPanel = node('section', '', 'notification-panel');
  preferencesPanel.append(node('h2', 'Budget alert preferences'));
  const preferencesForm = document.createElement('form');
  preferencesForm.id = 'notification-preferences-form';
  preferencesForm.noValidate = true;
  const globalEnabled = document.createElement('input');
  globalEnabled.type = 'checkbox';
  globalEnabled.id = 'budget-alerts-enabled';
  globalEnabled.checked = state.preferences.enabled;
  const globalLabel = document.createElement('label');
  globalLabel.className = 'notification-check';
  globalLabel.append(globalEnabled, node('span', 'Enable budget alerts'));
  const categoryEnabled = document.createElement('input');
  categoryEnabled.type = 'checkbox';
  categoryEnabled.id = 'category-alerts-enabled';
  categoryEnabled.checked = state.preferences.categoryEnabled;
  const categoryLabel = document.createElement('label');
  categoryLabel.className = 'notification-check';
  categoryLabel.append(categoryEnabled, node('span', 'Include category budgets in alerts'));

  const thresholdFields = node('div', '', 'notification-thresholds');
  const thresholdInputs = {};
  [
    ['reminder', 'Spending reminder threshold (%)'],
    ['warning', 'Budget warning threshold (%)'],
    ['critical', 'Critical warning threshold (%)']
  ].forEach(([name, labelText]) => {
    const label = document.createElement('label');
    label.textContent = labelText;
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = '99';
    input.step = '1';
    input.required = true;
    input.id = 'budget-threshold-' + name;
    input.value = String(state.preferences.thresholds[name]);
    label.append(input);
    thresholdInputs[name] = input;
    thresholdFields.append(label);
  });
  thresholdFields.append(node('p', 'Budget exceeded alerts are generated at 100% or above.',
    'notification-hint'));

  const severityFieldset = document.createElement('fieldset');
  severityFieldset.className = 'notification-severities';
  severityFieldset.append(node('legend', 'Severity levels to receive'));
  const severityInputs = {};
  [
    ['reminder', 'Spending reminder'],
    ['warning', 'Budget warning'],
    ['critical', 'Critical warning'],
    ['exceeded', 'Budget exceeded']
  ].forEach(([name, labelText]) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = 'severity-' + name;
    input.checked = state.preferences.severities[name];
    severityInputs[name] = input;
    label.append(input, node('span', labelText));
    severityFieldset.append(label);
  });
  const preferencesMessage = node('p', '', 'form-message');
  preferencesMessage.id = 'notification-preferences-message';
  preferencesMessage.setAttribute('role', 'alert');
  preferencesMessage.setAttribute('aria-live', 'polite');
  const savePreferences = node('button', 'Save alert preferences', 'primary');
  savePreferences.type = 'submit';
  preferencesForm.append(globalLabel, categoryLabel, thresholdFields, severityFieldset,
    preferencesMessage, savePreferences);
  preferencesPanel.append(preferencesForm);

  const categoryBudgetPanel = node('section', '', 'notification-panel');
  categoryBudgetPanel.append(node('h2', 'Category monthly budgets'));
  const categoryBudgetForm = document.createElement('form');
  categoryBudgetForm.id = 'category-budget-form';
  categoryBudgetForm.noValidate = true;
  const categoryMonthLabel = document.createElement('label');
  categoryMonthLabel.htmlFor = 'category-budget-month';
  categoryMonthLabel.textContent = 'Budget month';
  const categoryMonth = document.createElement('input');
  categoryMonth.type = 'month';
  categoryMonth.id = 'category-budget-month';
  categoryMonth.value = notificationBudgetMonth;
  categoryMonth.required = true;
  categoryMonthLabel.append(categoryMonth);
  const categoryChoiceLabel = document.createElement('label');
  categoryChoiceLabel.htmlFor = 'category-budget-category';
  categoryChoiceLabel.textContent = 'Expense category';
  const categoryChoice = document.createElement('select');
  categoryChoice.id = 'category-budget-category';
  groups.Expense.forEach(category => categoryChoice.add(new Option(category, category)));
  categoryChoiceLabel.append(categoryChoice);
  const categoryAmountLabel = document.createElement('label');
  categoryAmountLabel.htmlFor = 'category-budget-amount';
  categoryAmountLabel.textContent = 'Monthly limit (₹)';
  const categoryAmount = document.createElement('input');
  categoryAmount.type = 'number';
  categoryAmount.id = 'category-budget-amount';
  categoryAmount.min = '.01';
  categoryAmount.max = '999999999';
  categoryAmount.step = '.01';
  categoryAmount.required = true;
  categoryAmountLabel.append(categoryAmount);
  const categoryBudgetMessage = node('p', '', 'form-message');
  categoryBudgetMessage.id = 'category-budget-message';
  categoryBudgetMessage.setAttribute('role', 'alert');
  categoryBudgetMessage.setAttribute('aria-live', 'polite');
  const saveCategoryBudget = node('button', 'Save category budget', 'primary');
  saveCategoryBudget.type = 'submit';
  categoryBudgetForm.append(categoryMonthLabel, categoryChoiceLabel,
    categoryAmountLabel, categoryBudgetMessage, saveCategoryBudget);
  const categoryBudgetsList = node('ul', '', 'category-budget-list');
  categoryBudgetsList.id = 'category-budget-list';
  const monthCategoryBudgets = categoryBudgetsForMonth(notificationBudgetMonth);
  if (!monthCategoryBudgets.length) {
    categoryBudgetsList.append(node('li', 'No category budgets for this month.', 'empty'));
  } else {
    monthCategoryBudgets.forEach(([category, amount]) => {
      const item = node('li');
      item.append(node('strong', category), node('span', money(amount)));
      const remove = node('button', 'Remove');
      remove.type = 'button';
      remove.dataset.category = category;
      remove.setAttribute('aria-label', 'Remove ' + category + ' budget');
      item.append(remove);
      categoryBudgetsList.append(item);
    });
  }
  categoryBudgetPanel.append(categoryBudgetForm, categoryBudgetsList);
  if (data !== personal || !writable) {
    const demoNote = node('p', 'Exit demo mode to manage category budgets.',
      'notification-hint');
    categoryBudgetPanel.append(demoNote);
    categoryBudgetForm.querySelectorAll('input,select,button').forEach(control => {
      control.disabled = true;
    });
    categoryBudgetsList.querySelectorAll('button').forEach(button => {
      button.disabled = true;
    });
  }

  const listHeading = node('div', '', 'notification-list-heading');
  listHeading.append(node('h2', 'Your notifications'));
  const notificationFilterLabel = document.createElement('label');
  notificationFilterLabel.htmlFor = 'notification-filter';
  notificationFilterLabel.textContent = 'Show';
  const notificationFilter = document.createElement('select');
  notificationFilter.id = 'notification-filter';
  [['All', 'All notifications'], ['Unread', 'Unread'], ['Read', 'Read']]
    .forEach(([value, label]) => notificationFilter.add(new Option(label, value)));
  notificationFilter.value = notificationViewFilter;
  notificationFilterLabel.append(notificationFilter);
  listHeading.append(notificationFilterLabel);
  const notificationsList = node('div', '', 'notification-list');
  notificationsList.id = 'notification-list';

  function renderNotificationList() {
    const filtered = state.notifications
      .filter(item => notificationViewFilter === 'All' ||
        (notificationViewFilter === 'Unread' ? !item.read : item.read))
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    notificationsList.replaceChildren();
    if (!filtered.length) {
      const message = notificationViewFilter === 'Unread'
        ? 'No unread notifications.'
        : notificationViewFilter === 'Read'
          ? 'No read notifications.'
          : 'No budget notifications yet.';
      notificationsList.append(node('p', message, 'notification-empty'));
      return;
    }
    filtered.forEach(item => {
      const card = node('article', '', 'notification-card' +
        (item.read ? ' is-read' : ' is-unread'));
      const top = node('div', '', 'notification-card-heading');
      top.append(node('h3', item.title),
        node('span', item.severity, 'notification-severity severity-' + item.severity));
      card.append(top, node('p', item.message),
        node('time', new Date(item.createdAt).toLocaleString('en-IN')));
      const actions = node('div', '', 'notification-actions');
      if (!item.read) {
        const markRead = node('button', 'Mark as read');
        markRead.type = 'button';
        markRead.dataset.action = 'read';
        markRead.dataset.notificationId = item.id;
        markRead.setAttribute('aria-label', 'Mark notification as read: ' + item.title);
        actions.append(markRead);
      } else {
        actions.append(node('span', 'Read', 'notification-read-label'));
      }
      const remove = node('button', 'Delete');
      remove.type = 'button';
      remove.dataset.action = 'delete';
      remove.dataset.notificationId = item.id;
      remove.setAttribute('aria-label', 'Delete notification: ' + item.title);
      actions.append(remove);
      card.append(actions);
      notificationsList.append(card);
    });
  }

  if (loadError) {
    preferencesForm.querySelectorAll('input,button').forEach(control => {
      control.disabled = true;
    });
    notificationsList.append(node('p', loadError, 'notification-empty'));
  } else {
    renderNotificationList();
  }
  section.append(heading, feedback, preferencesPanel, categoryBudgetPanel,
    listHeading, notificationsList);

  preferencesForm.addEventListener('submit', event => {
    event.preventDefault();
    preferencesMessage.textContent = '';
    preferencesForm.querySelectorAll('[aria-invalid="true"]').forEach(input => {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    });
    const reminder = Number(thresholdInputs.reminder.value);
    const warning = Number(thresholdInputs.warning.value);
    const critical = Number(thresholdInputs.critical.value);
    if (![reminder, warning, critical].every(value =>
      Number.isInteger(value) && value >= 1 && value < 100) ||
      reminder >= warning || warning >= critical) {
      preferencesMessage.textContent = 'Use whole-number thresholds from 1 to 99 in increasing order.';
      thresholdInputs.reminder.setAttribute('aria-invalid', 'true');
      thresholdInputs.reminder.setAttribute('aria-describedby', preferencesMessage.id);
      thresholdInputs.reminder.focus();
      return;
    }
    const nextState = {
      ...state,
      preferences: {
        enabled: globalEnabled.checked,
        categoryEnabled: categoryEnabled.checked,
        thresholds: {reminder, warning, critical},
        severities: Object.fromEntries(budgetSeverityNames.map(name =>
          [name, severityInputs[name].checked]))
      }
    };
    if (!saveNotificationState(user, nextState)) {
      preferencesMessage.textContent = notificationSystemError;
      return;
    }
    syncBudgetAlerts(user, [notificationBudgetMonth]);
    showDashboard('#notifications');
  });

  categoryMonth.addEventListener('change', () => {
    notificationBudgetMonth = categoryMonth.value || today.slice(0, 7);
    showDashboard('#notifications');
  });
  categoryChoice.addEventListener('change', () => {
    const existing = categoryBudgetsForMonth(notificationBudgetMonth)
      .find(([category]) => category === categoryChoice.value);
    categoryAmount.value = existing ? (existing[1] / 100).toFixed(2) : '';
  });
  categoryBudgetForm.addEventListener('submit', event => {
    event.preventDefault();
    categoryBudgetMessage.textContent = '';
    const month = categoryMonth.value;
    const amount = categoryAmount.valueAsNumber;
    const category = categoryChoice.value;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      categoryBudgetMessage.textContent = 'Choose a valid budget month.';
      categoryMonth.focus();
      return;
    }
    if (!groups.Expense.includes(category)) {
      categoryBudgetMessage.textContent = 'Choose a valid expense category.';
      categoryChoice.focus();
      return;
    }
    if (!Number.isFinite(amount) || amount < 0.01 || amount > 999999999) {
      categoryBudgetMessage.textContent = 'Enter a category limit greater than zero.';
      categoryAmount.focus();
      return;
    }
    if (data !== personal || !writable) {
      categoryBudgetMessage.textContent = 'Exit demo mode before saving category budgets.';
      return;
    }
    const categoryLimits = {...(data.categoryLimits || {})};
    categoryLimits[month] = {...(categoryLimits[month] || {}),
      [category]: Math.round(amount * 100)};
    if (!save({...data, categoryLimits}, [month])) {
      categoryBudgetMessage.textContent = 'Unable to save the category budget.';
      return;
    }
    notificationBudgetMonth = month;
    showDashboard('#notifications');
  });
  categoryBudgetsList.addEventListener('click', event => {
    const button = event.target.closest('button[data-category]');
    if (!button || data !== personal || !writable) return;
    const month = notificationBudgetMonth;
    const categoryLimits = {...(data.categoryLimits || {})};
    const monthLimits = {...(categoryLimits[month] || {})};
    delete monthLimits[button.dataset.category];
    if (Object.keys(monthLimits).length) categoryLimits[month] = monthLimits;
    else delete categoryLimits[month];
    if (save({...data, categoryLimits}, [month])) showDashboard('#notifications');
  });

  notificationFilter.addEventListener('change', () => {
    notificationViewFilter = notificationFilter.value;
    renderNotificationList();
  });
  markAll.addEventListener('click', () => {
    const updated = {...state, notifications: state.notifications.map(item =>
      ({...item, read: true}))};
    if (saveNotificationState(user, updated)) showDashboard('#notifications');
  });
  notificationsList.addEventListener('click', event => {
    const button = event.target.closest('button[data-action][data-notification-id]');
    if (!button) return;
    let activeState;
    try {
      activeState = readNotificationState(user);
    } catch {
      setNotificationFeedback('Unable to read notifications for this account.');
      return;
    }
    const selectedId = button.dataset.notificationId;
    const updated = {...activeState,
      notifications: button.dataset.action === 'read'
        ? activeState.notifications.map(item => item.id === selectedId
          ? {...item, read: true}
          : item)
        : activeState.notifications.filter(item => item.id !== selectedId)};
    if (saveNotificationState(user, updated)) showDashboard('#notifications');
    else setNotificationFeedback(notificationSystemError);
  });
  return section;
}

function setNotificationFeedback(message) {
  const feedback = $('notifications-feedback');
  if (!feedback) return;
  feedback.textContent = message;
  feedback.hidden = !message;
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
  appendBudgetWarnings(budgetPanel, month, monthRows, 'health-budget-alerts');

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

function reportDateRange() {
  if (reportState.period === 'Monthly') {
    const month = String(reportState.month).padStart(2, '0');
    const start = reportState.year + '-' + month + '-01';
    const end = reportState.year + '-' + month + '-' +
      String(new Date(reportState.year, Number(month), 0).getDate()).padStart(2, '0');
    return {start, end, label: new Date(reportState.year, Number(month) - 1, 1)
      .toLocaleDateString('en-IN', {month: 'long', year: 'numeric'})};
  }
  if (reportState.period === 'Yearly') {
    return {
      start: reportState.year + '-01-01',
      end: reportState.year + '-12-31',
      label: String(reportState.year)
    };
  }
  const start = reportState.startDate;
  const end = reportState.endDate;
  return {
    start,
    end,
    label: validBillDate(start) && validBillDate(end) && start <= end
      ? formatBillDate(start) + ' – ' + formatBillDate(end)
      : 'Custom date range'
  };
}

function reportMonthList(start, end) {
  const [startYear, startMonth] = start.slice(0, 7).split('-').map(Number);
  const [endYear, endMonth] = end.slice(0, 7).split('-').map(Number);
  const count = (endYear - startYear) * 12 + endMonth - startMonth + 1;
  const shown = Math.min(count, 24);
  const first = monthOffset(start.slice(0, 7), Math.max(0, count - shown));
  return Array.from({length: shown}, (_, index) => monthOffset(first, index));
}

function appendReportMetric(container, label, value, id, detail = '') {
  const card = node('article', '', 'report-metric');
  card.dataset.metric = id;
  card.append(node('span', label), node('strong', value));
  if (detail) card.append(node('small', detail));
  container.append(card);
}

function reportChartBar(label, amount, percent, colorClass) {
  const row = node('div', '', 'report-chart-row');
  const heading = node('div', '', 'report-chart-heading');
  heading.append(node('span', label), node('strong', money(amount)));
  const track = node('div', '', 'report-chart-track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', label + ' ' + money(amount));
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-valuenow', String(Math.round(Math.min(100, Math.max(0, percent)))));
  const fill = node('span', '', 'report-chart-fill ' + colorClass);
  fill.style.width = Math.min(100, Math.max(0, percent)) + '%';
  track.append(fill);
  row.append(heading, track);
  return row;
}

function renderReportsDashboard(user) {
  const section = node('section', '', 'reports-dashboard');
  section.id = 'dashboard-placeholder';
  const titleRow = node('div', '', 'reports-heading');
  const title = node('h1', 'Reports & Analytics');
  title.tabIndex = -1;
  const exportButton = node('button', 'Export report CSV', 'primary');
  exportButton.type = 'button';
  exportButton.id = 'report-export';
  titleRow.append(title, exportButton);

  const controls = node('div', '', 'report-controls');
  const periodLabel = document.createElement('label');
  periodLabel.htmlFor = 'report-period';
  periodLabel.textContent = 'Report view';
  const period = document.createElement('select');
  period.id = 'report-period';
  ['Monthly', 'Yearly', 'Custom range'].forEach(value => period.add(new Option(value, value)));
  period.value = reportState.period;
  periodLabel.append(period);

  const yearLabel = document.createElement('label');
  yearLabel.htmlFor = 'report-year';
  yearLabel.textContent = 'Year';
  const yearSelect = document.createElement('select');
  yearSelect.id = 'report-year';
  const currentYear = Number(today.slice(0, 4));
  const years = new Set([currentYear, reportState.year]);
  for (let offset = -5; offset <= 1; offset += 1) years.add(currentYear + offset);
  data.rows.forEach(row => {
    if (row && typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date)) {
      years.add(Number(row.date.slice(0, 4)));
    }
  });
  Array.from(years).sort((a, b) => b - a)
    .forEach(value => yearSelect.add(new Option(String(value), String(value))));
  yearSelect.value = String(reportState.year);
  yearLabel.append(yearSelect);

  const monthLabel = document.createElement('label');
  monthLabel.htmlFor = 'report-month';
  monthLabel.textContent = 'Month';
  const monthSelect = document.createElement('select');
  monthSelect.id = 'report-month';
  for (let month = 1; month <= 12; month += 1) {
    const value = String(month).padStart(2, '0');
    const label = new Date(2000, month - 1, 1).toLocaleDateString('en-IN', {month: 'long'});
    monthSelect.add(new Option(label, value));
  }
  monthSelect.value = reportState.month;
  monthLabel.append(monthSelect);

  const startLabel = document.createElement('label');
  startLabel.htmlFor = 'report-start';
  startLabel.textContent = 'Start date';
  const startInput = document.createElement('input');
  startInput.type = 'date';
  startInput.id = 'report-start';
  startInput.value = reportState.startDate;
  startInput.required = true;
  startLabel.append(startInput);
  const endLabel = document.createElement('label');
  endLabel.htmlFor = 'report-end';
  endLabel.textContent = 'End date';
  const endInput = document.createElement('input');
  endInput.type = 'date';
  endInput.id = 'report-end';
  endInput.value = reportState.endDate;
  endInput.required = true;
  endLabel.append(endInput);

  const categoryLabel = document.createElement('label');
  categoryLabel.htmlFor = 'report-category';
  categoryLabel.textContent = 'Category';
  const categorySelect = document.createElement('select');
  categorySelect.id = 'report-category';
  categorySelect.add(new Option('All categories', 'All'));
  Array.from(new Set([...groups.Income, ...groups.Expense]))
    .forEach(value => categorySelect.add(new Option(value, value)));
  categorySelect.value = reportState.category;
  categoryLabel.append(categorySelect);

  const typeLabel = document.createElement('label');
  typeLabel.htmlFor = 'report-type';
  typeLabel.textContent = 'Transaction type';
  const typeSelect = document.createElement('select');
  typeSelect.id = 'report-type';
  [['All types', 'All'], ['Income', 'Income'], ['Expense', 'Expense']]
    .forEach(([label, value]) => typeSelect.add(new Option(label, value)));
  typeSelect.value = reportState.type;
  typeLabel.append(typeSelect);

  const sortLabel = document.createElement('label');
  sortLabel.htmlFor = 'report-sort';
  sortLabel.textContent = 'Sort transactions';
  const sortSelect = document.createElement('select');
  sortSelect.id = 'report-sort';
  [
    ['Newest date first', 'date-desc'],
    ['Oldest date first', 'date-asc'],
    ['Highest amount first', 'amount-desc'],
    ['Lowest amount first', 'amount-asc']
  ].forEach(([label, value]) => sortSelect.add(new Option(label, value)));
  sortSelect.value = reportState.sort;
  sortLabel.append(sortSelect);

  const customRange = reportState.period === 'Custom range';
  monthLabel.hidden = customRange || reportState.period === 'Yearly';
  yearLabel.hidden = customRange;
  startLabel.hidden = !customRange;
  endLabel.hidden = !customRange;
  controls.append(periodLabel, yearLabel, monthLabel, startLabel, endLabel,
    categoryLabel, typeLabel, sortLabel);

  const range = reportDateRange();
  const validRange = validBillDate(range.start) && validBillDate(range.end) &&
    range.start <= range.end;
  const error = node('p', validRange ? '' : 'Choose a valid start and end date; the start date must not be after the end date.',
    'report-error');
  error.id = 'report-error';
  error.setAttribute('role', 'alert');
  error.setAttribute('aria-live', 'polite');
  error.hidden = validRange;
  const inRange = validRange
    ? data.rows.filter(row => row && typeof row.date === 'string' &&
      row.date >= range.start && row.date <= range.end)
    : [];
  const transactions = inRange
    .filter(row => reportState.category === 'All' || row.group === reportState.category)
    .filter(row => reportState.type === 'All' || row.type === reportState.type);
  const income = transactions.reduce((sum, row) =>
    sum + (row.type === 'Income' ? row.value : 0), 0);
  const expenses = transactions.reduce((sum, row) =>
    sum + (row.type === 'Expense' ? row.value : 0), 0);
  const netSavings = income - expenses;
  const savingsRate = income > 0 ? netSavings / income * 100 : null;
  const monthsInRange = validRange
    ? (Number(range.end.slice(0, 4)) - Number(range.start.slice(0, 4))) * 12 +
      Number(range.end.slice(5, 7)) - Number(range.start.slice(5, 7)) + 1
    : 0;
  const averageMonthlyExpenses = monthsInRange > 0 ? Math.round(expenses / monthsInRange) : 0;
  const expenseTransactions = transactions.filter(row => row.type === 'Expense');
  const highestExpense = expenseTransactions.reduce((highest, row) =>
    !highest || row.value > highest.value ? row : highest, null);
  const categoryTotals = new Map();
  expenseTransactions.forEach(row => {
    categoryTotals.set(row.group, (categoryTotals.get(row.group) || 0) + row.value);
  });
  const categoryEntries = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1]);
  const highestCategory = categoryEntries[0] || null;

  const summary = node('div', '', 'report-summary');
  appendReportMetric(summary, 'Total income', money(income), 'income');
  appendReportMetric(summary, 'Total expenses', money(expenses), 'expenses');
  appendReportMetric(summary, 'Net savings', money(netSavings), 'net');
  appendReportMetric(summary, 'Savings rate',
    savingsRate === null ? 'Not available' : savingsRate.toFixed(1) + '%', 'savings-rate');
  appendReportMetric(summary, 'Average monthly expenses', money(averageMonthlyExpenses), 'average-expenses');
  appendReportMetric(summary, 'Highest expense transaction',
    highestExpense ? highestExpense.note : 'No expenses',
    'highest-expense',
    highestExpense ? money(highestExpense.value) + ' · ' + formatBillDate(highestExpense.date) : '');
  appendReportMetric(summary, 'Highest spending category',
    highestCategory ? highestCategory[0] : 'No expenses',
    'highest-category',
    highestCategory ? money(highestCategory[1]) : '');

  const chartGrid = node('div', '', 'report-chart-grid');
  const comparison = healthPanel('Monthly income vs expense', 'report-chart-panel');
  const categoriesByMonth = validRange
    ? reportMonthList(range.start, range.end)
    : [];
  const monthlyData = categoriesByMonth.map(month => {
    const rows = transactions.filter(row => row.date.startsWith(month));
    return {
      month,
      income: rows.reduce((sum, row) => sum + (row.type === 'Income' ? row.value : 0), 0),
      expenses: rows.reduce((sum, row) => sum + (row.type === 'Expense' ? row.value : 0), 0)
    };
  });
  const comparisonMax = Math.max(1, ...monthlyData.flatMap(item => [item.income, item.expenses]));
  if (!transactions.length) {
    comparison.append(node('p', 'No transactions match this report selection.', 'empty'));
  } else {
    monthlyData.forEach(item => {
      const monthRow = node('div', '', 'report-month-chart');
      const monthTitle = new Date(Number(item.month.slice(0, 4)),
        Number(item.month.slice(5, 7)) - 1, 1)
        .toLocaleDateString('en-IN', {month: 'short', year: 'numeric'});
      monthRow.append(node('h3', monthTitle),
        reportChartBar('Income', item.income, item.income / comparisonMax * 100, 'report-income'),
        reportChartBar('Expenses', item.expenses, item.expenses / comparisonMax * 100, 'report-expense'));
      comparison.append(monthRow);
    });
    if (monthsInRange > 24) {
      comparison.append(node('p', 'Charts show the latest 24 months in this range.', 'report-chart-note'));
    }
  }

  const categoryPanel = healthPanel('Category-wise expenses', 'report-chart-panel');
  if (!categoryEntries.length) {
    categoryPanel.append(node('p', 'No expense categories in this selection.', 'empty'));
  } else {
    categoryEntries.forEach(([category, amount], index) => {
      const bar = reportChartBar(category, amount, amount / expenses * 100, 'report-category');
      bar.querySelector('.report-chart-fill').style.backgroundColor = colors[index % colors.length];
      categoryPanel.append(bar);
    });
  }

  const savingsTrend = healthPanel('Monthly savings trend', 'report-chart-panel');
  const trendMax = Math.max(1, ...monthlyData.map(item => Math.abs(item.income - item.expenses)));
  if (!transactions.length) {
    savingsTrend.append(node('p', 'Savings trend will appear when transactions are recorded.', 'empty'));
  } else {
    monthlyData.forEach(item => {
      const net = item.income - item.expenses;
      const row = node('div', '', 'report-savings-row');
      const label = new Date(Number(item.month.slice(0, 4)),
        Number(item.month.slice(5, 7)) - 1, 1)
        .toLocaleDateString('en-IN', {month: 'short', year: 'numeric'});
      row.append(node('span', label), node('strong', money(net)));
      const track = node('div', '', 'report-chart-track report-savings-track');
      track.setAttribute('role', 'img');
      track.setAttribute('aria-label', label + ' net savings ' + money(net));
      const fill = node('span', '', 'report-chart-fill ' +
        (net < 0 ? 'report-negative' : 'report-income'));
      fill.style.width = Math.abs(net) / trendMax * 100 + '%';
      track.append(fill);
      row.append(track);
      savingsTrend.append(row);
    });
  }
  chartGrid.append(comparison, categoryPanel, savingsTrend);

  const detailsPanel = healthPanel('Transactions in report range', 'report-details');
  const detailsMeta = node('p', transactions.length + ' matching transaction' +
    (transactions.length === 1 ? '' : 's') + ' · ' + range.label +
    ' · ' + (reportState.category === 'All' ? 'all categories' : reportState.category) +
    ' · ' + (reportState.type === 'All' ? 'all types' : reportState.type), 'report-details-meta');
  const tableWrap = node('div', '', 'report-table-wrap');
  const table = document.createElement('table');
  table.className = 'report-table';
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  ['Date', 'Description', 'Category', 'Type', 'Amount (INR)'].forEach(label =>
    headerRow.append(node('th', label)));
  thead.append(headerRow);
  const tbody = document.createElement('tbody');
  const sortDirection = reportState.sort.endsWith('asc') ? 1 : -1;
  const sortedTransactions = transactions.slice().sort((a, b) => {
    if (reportState.sort.startsWith('amount')) {
      return sortDirection * (a.value - b.value) || a.date.localeCompare(b.date);
    }
    return sortDirection * a.date.localeCompare(b.date) || a.value - b.value;
  });
  sortedTransactions.forEach(row => {
    const tr = document.createElement('tr');
    tr.append(node('td', formatBillDate(row.date)), node('td', row.note),
      node('td', row.group), node('td', row.type),
      node('td', (row.value / 100).toFixed(2)));
    tbody.append(tr);
  });
  table.append(thead, tbody);
  tableWrap.append(table);
  if (!sortedTransactions.length) {
    detailsPanel.append(detailsMeta,
      node('p', validRange ? 'No transactions match the selected report filters.' :
        'Correct the date range to view transactions.', 'empty'));
  } else {
    detailsPanel.append(detailsMeta, tableWrap);
  }

  const periodSummary = {
    income: money(income),
    expenses: money(expenses),
    net: money(netSavings),
    savingsRate: savingsRate === null ? 'Not available' : savingsRate.toFixed(1) + '%',
    averageExpenses: money(averageMonthlyExpenses),
    highestExpense: highestExpense
      ? highestExpense.note + ' (' + money(highestExpense.value) + ')'
      : 'No expenses',
    highestCategory: highestCategory
      ? highestCategory[0] + ' (' + money(highestCategory[1]) + ')'
      : 'No expenses'
  };
  exportButton.disabled = !validRange;
  exportButton.addEventListener('click', () => {
    const rows = [
      ['Personal Finance Tracker - Reports & Analytics'],
      ['Report view', reportState.period],
      ['Date range', range.start, range.end],
      ['Category filter', reportState.category],
      ['Transaction type filter', reportState.type],
      [],
      ['Report summary', 'Value'],
      ['Total income', periodSummary.income],
      ['Total expenses', periodSummary.expenses],
      ['Net savings', periodSummary.net],
      ['Savings rate', periodSummary.savingsRate],
      ['Average monthly expenses', periodSummary.averageExpenses],
      ['Highest expense transaction', periodSummary.highestExpense],
      ['Highest spending category', periodSummary.highestCategory],
      [],
      ['Date', 'Description', 'Category', 'Type', 'Amount (INR)'],
      ...sortedTransactions.map(row => [
        row.date, row.note, row.group, row.type, (row.value / 100).toFixed(2)
      ])
    ];
    const filename = reportState.period === 'Monthly'
      ? 'finance-report-' + range.start.slice(0, 7) + '.csv'
      : reportState.period === 'Yearly'
        ? 'finance-report-' + reportState.year + '.csv'
        : 'finance-report-' + range.start + '-to-' + range.end + '.csv';
    downloadCSV(rows,filename);
  });

  section.append(titleRow, controls, error, summary, chartGrid, detailsPanel);
  const updateReports = () => showDashboard('#reports');
  period.addEventListener('change', () => {
    reportState.period = period.value;
    updateReports();
  });
  yearSelect.addEventListener('change', () => {
    reportState.year = Number(yearSelect.value);
    updateReports();
  });
  monthSelect.addEventListener('change', () => {
    reportState.month = monthSelect.value;
    updateReports();
  });
  startInput.addEventListener('change', () => {
    reportState.startDate = startInput.value;
    updateReports();
  });
  endInput.addEventListener('change', () => {
    reportState.endDate = endInput.value;
    updateReports();
  });
  categorySelect.addEventListener('change', () => {
    reportState.category = categorySelect.value;
    updateReports();
  });
  typeSelect.addEventListener('change', () => {
    reportState.type = typeSelect.value;
    updateReports();
  });
  sortSelect.addEventListener('change', () => {
    reportState.sort = sortSelect.value;
    updateReports();
  });
  return section;
}

function clearStorageUsage() {
  const total = $('storage-usage-total');
  const status = $('storage-usage-status');
  const breakdown = $('storage-usage-breakdown');
  if (total) total.textContent = '0 KB';
  if (status) {
    status.textContent = '';
    status.hidden = true;
  }
  if (breakdown) breakdown.replaceChildren();
}

function renderStorageUsage(user) {
  const total = $('storage-usage-total');
  const status = $('storage-usage-status');
  const breakdown = $('storage-usage-breakdown');
  if (!total || !status || !breakdown) return;
  if (!user || typeof user.email !== 'string' || !user.email) {
    clearStorageUsage();
    return;
  }
  let storage = null;
  try {
    storage = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    storage = null;
  }
  const usage = FinanceUtils.estimateAccountStorage(storage, {
    finance: financeKeyForUser(user),
    savingsGoals: savingsGoalsKey(user),
    bills: billsStorageKey(user),
    recurring: recurringStorageKey(user),
    notifications: notificationsKey(user),
    wallet: walletStorageKey(user)
  });
  total.textContent = usage.totalFormatted;
  breakdown.replaceChildren();
  if (!usage.available) {
    status.textContent = usage.error;
    status.hidden = false;
    return;
  }
  if (usage.empty) {
    status.textContent = 'No financial data is currently stored for this account.';
    status.hidden = false;
  } else {
    status.textContent = '';
    status.hidden = true;
  }
  usage.categories.forEach(entry => {
    const item = node('li');
    item.dataset.category = entry.id;
    item.append(
      node('strong', entry.label),
      node('span', entry.present ? entry.formatted : '0 KB (not stored)')
    );
    breakdown.append(item);
  });
}

const refreshStorageButton = $('refresh-storage-usage');
if (refreshStorageButton) {
  refreshStorageButton.addEventListener('click', () => {
    const user = checkSession();
    if (!user) {
      clearStorageUsage();
      routeApplication();
      return;
    }
    renderStorageUsage(user);
  });
}

function showDashboard(target) {
  const user = checkSession();
  if (!user) {
    showAuth('login');
    return;
  }
  activateFinanceUser(user);
  if (processRecurringTransactions(user)) render();
  const alertMonth = target === '#health'
    ? healthSelectedMonth
    : target === '#notifications'
      ? notificationBudgetMonth
      : $('month').value || today.slice(0, 7);
  syncBudgetAlerts(user, [alertMonth]);
  updateNotificationBadge(user);
  if (target === '#overview') renderStorageUsage(user);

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
  } else if (target === '#reports') {
    dashboardMain.append(renderReportsDashboard(user));
  } else if (target === '#insights') {
    dashboardMain.append(renderSpendingInsights());
  } else if (target === '#recurring') {
    dashboardMain.append(renderRecurringDashboard(user));
  } else if (target === '#notifications') {
    dashboardMain.append(renderNotificationsDashboard(user));
  } else if (target === '#budget') {
    dashboardMain.append(renderBudgetWorkspace(user));
  } else if (target === '#accounts') {
    dashboardMain.append(renderAccountsWorkspace(user));
  } else if (target === '#profile') {
    dashboardMain.append(renderProfileWorkspace(user));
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
  if($('csv-import-dialog').open) $('csv-import-dialog').close();
  if($('json-import-dialog').open) $('json-import-dialog').close();
  clearFinanceImportStatus();
  $('app-shell').hidden = true;
  $('landing-view').hidden = true;
  $('auth-view').hidden = false;
  $('login-panel').hidden = panel !== 'login';
  $('register-panel').hidden = panel !== 'register';
  document.title = panel === 'register'
    ? 'Create Account | Personal Finance Tracker'
    : 'Login | Personal Finance Tracker';
  if (panel === 'login') setFormMessage('login-message', message, success);
}

function showApp(user) {
  $('landing-view').hidden = true;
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
    if (hash === '#login' || hash === '#register' || hash === '#forgot' || hash === '#home' || !hash) {
      window.location.hash = '#overview';
      showDashboard('#overview');
    } else {
      showDashboard(dashboardPages[hash] ? hash : '#overview');
    }
    return;
  }

  if (!hash || hash === '#home') {
    $('landing-view').hidden = false;
    $('auth-view').hidden = true;
    $('app-shell').hidden = true;
    document.title = 'Finora | Personal Finance Tracker';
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
  if (hash !== '#login') history.replaceState(null, '', '#login');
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

  const submitButton = form.querySelector('[type=submit]');
  if(submitButton.disabled) return;
  submitButton.disabled = true;
  try {
    const account = readAccounts().find(saved => saved.email === email);
    if (!account || !account.salt || !account.passwordHash) {
      setFormMessage('login-message', 'Email or password is incorrect.');
      markInvalid(passwordInput, 'login-message');
      return;
    }
    const derived = await derivePasswordHash(passwordInput.value, hexToBytes(account.salt));
    if (!hashesMatch(derived.hash, account.passwordHash)) {
      setFormMessage('login-message', 'Email or password is incorrect.');
      markInvalid(passwordInput, 'login-message');
      return;
    }
    if(location.hash !== '#login') return;
    sessionStorage.setItem(activeSessionKey, account.email);
    form.reset();
    window.location.hash = '#overview';
    showApp(account);
    showDashboard('#overview');
  } catch (error) {
    setFormMessage('login-message', error.message || 'Unable to sign in. Try again.');
  } finally { submitButton.disabled = false; }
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
  if (fullName.length < 2 || fullName.length > 100) {
    setFormMessage('register-message', 'Enter your full name (2–100 characters).');
    markInvalid(nameInput, 'register-message');
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setFormMessage('register-message', 'Enter a valid email address.');
    markInvalid(emailInput, 'register-message');
    return;
  }
  if (passwordInput.value.length < 8 || passwordInput.value.length > 128) {
    setFormMessage('register-message', 'Password must contain 8–128 characters.');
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
    let accounts = readAccounts();
    if (accounts.some(account => account.email === email)) {
      setFormMessage('register-message', 'An account with this email already exists.');
      markInvalid(emailInput, 'register-message');
      return;
    }
    const derived = await derivePasswordHash(passwordInput.value);
    if (location.hash !== '#register') return;
    // Re-read after asynchronous hashing so another tab's registration is not overwritten.
    accounts = readAccounts();
    if (accounts.some(account => account.email === email)) {
      setFormMessage('register-message', 'An account with this email already exists.');
      return;
    }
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
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
  $('user-name').textContent = '';
  editing = null;
  activeFinanceEmail=null;
  financeStorageKey=key;
  financeSavedSnapshot=null;
  personal={rows:[],limits:{}};
  data=personal;
  financeDataError='';
  clearFinanceImportStatus();
  clearBudgetCopyFeedback();
  clearDuplicateFeedback();
  dismissedDuplicateGroups = new Set();
  clearCalendarSelection();
  clearStorageUsage();
  savingsGoalSort = 'default';
  savingsGoalSummaryYear = localIsoDate().slice(0,4);
  recurringSort = 'default';
  if($('budget-copy-dialog').open) $('budget-copy-dialog').close();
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
  if (!isValidGoalDate(targetDate)) {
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
  const goalIndex = goals.findIndex(item => item.id === editingGoalId);
  if (editingGoalId && goalIndex === -1) {
    showGoalFormError(form, null, 'This savings goal no longer exists. Close the form and try again.');
    return;
  }
  const existingGoal = editingGoalId ? goals[goalIndex] : null;
  const wasComplete = Boolean(existingGoal && existingGoal.savedPaise >= existingGoal.targetPaise);
  const goal = FinanceUtils.applyGoalCompletionDate({
    ...(existingGoal || {}),
    id: editingGoalId || newGoalId(goals),
    name,
    targetPaise: Math.round(targetAmount * 100),
    savedPaise: Math.round(savedAmount * 100),
    targetDate,
    description: $('goal-description').value.trim()
  }, wasComplete, localIsoDate());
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
  const wasComplete = goal.savedPaise >= goal.targetPaise;
  goal.savedPaise += contributionPaise;
  goals[goals.indexOf(goal)] = FinanceUtils.applyGoalCompletionDate(goal, wasComplete, localIsoDate());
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
  const hash = window.location.hash;
  if (hash !== '#overview' && !Object.hasOwn(dashboardPages,hash)) return;
  const user = checkSession();
  if (!user) {
    document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    routeApplication();
    return;
  }
  const financeKeyForCurrentUser = financeKeyForUser(user);
  const recurringKeyForCurrentUser = recurringStorageKey(user);
  const notificationKeyForCurrentUser = notificationsKey(user);
  const watchedKeys = [financeKeyForCurrentUser, savingsGoalsKey(user), billsStorageKey(user),
    recurringKeyForCurrentUser, notificationKeyForCurrentUser, walletStorageKey(user)];
  if (event.key === null || watchedKeys.includes(event.key)) {
    if (event.key === null || event.key === financeKeyForCurrentUser) {
      if ($('csv-import-dialog').open) $('csv-import-dialog').close();
      if ($('json-import-dialog').open) $('json-import-dialog').close();
      if ($('budget-copy-dialog').open) $('budget-copy-dialog').close();
      if ($('editor').open || $('planner').open) {
        $('editor').close();
        $('planner').close();
        editing=null;
        alert('Transactions or budgets changed in another tab. Reopen the editor to make changes.');
      }
      activeFinanceEmail = null;
      activateFinanceUser(user);
    }
    showDashboard(hash);
  }
});

window.addEventListener('storage', event => {
  const user = checkSession();
  if (!user || (event.key !== notificationsKey(user) && event.key !== null)) return;
  updateNotificationBadge(user);
  if (window.location.hash === '#notifications') showDashboard('#notifications');
});

let lastRecurringCheckDate = localIsoDate();
setInterval(() => {
  const currentDate = localIsoDate();
  if (currentDate === lastRecurringCheckDate) return;
  lastRecurringCheckDate = currentDate;
  const user = checkSession();
  if (!user || data !== personal) return;
  if (processRecurringTransactions(user, currentDate)) {
    showDashboard(window.location.hash || '#overview');
  }
}, 60000);

for (const id of ['landing-register','hero-register','footer-register']) $(id).onclick=()=>{location.hash='#register';};
for (const id of ['landing-login','hero-login']) $(id).onclick=()=>{location.hash='#login';};
$('auth-home').onclick=()=>{location.hash='#home';};
$('landing-features').onclick=()=>$('public-features').scrollIntoView({behavior:'smooth'});
window.addEventListener('hashchange', handleDashboardHistory);
routeApplication();
