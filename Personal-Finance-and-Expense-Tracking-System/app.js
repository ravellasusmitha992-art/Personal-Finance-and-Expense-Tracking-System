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

function showDashboard(target) {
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
  heading.focus();

  overviewContent.forEach(element => {
    element.hidden = target !== '#overview';
  });

  const oldPage = document.getElementById('dashboard-placeholder');
  if (oldPage) oldPage.remove();

  if (page) {
    const section = document.createElement('section');
    section.id = 'dashboard-placeholder';
const heading = node('h1', page.icon + ' ' + page.title);
heading.setAttribute('tabindex', '-1');

const message = node('p', page.description);
const status = node(
  'p',
  'This dashboard will be available in an upcoming update.',
  'empty'
);

document.title = `${page.title} | Personal Finance Tracker`;
    section.append(heading, message, status);
    dashboardMain.append(section);
  }
}

dashboardLinks.forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    const target = link.getAttribute('href');
    showDashboard(target);
    window.location.hash = target;
  });
});

// Support browser back and forward navigation
function handleDashboardHistory() {
  const target = dashboardPages[window.location.hash]
    ? window.location.hash
    : '#overview';

  showDashboard(target);
}

window.addEventListener('hashchange', handleDashboardHistory);

// Open the dashboard selected in the URL when the page loads
handleDashboardHistory();
