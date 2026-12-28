'use strict';
const insightPanels=[];
let insightMonth=null;

function insightTable(model){
  const section=node('section','','insight-panel');
  section.id=model.id;
  section.append(node('h2',model.title));
  if(model.detail) section.append(node('p',model.detail,'insight-detail'));
  if(!model.rows.length){
    section.append(node('p',model.emptyMessage||'No matching transactions this month.','empty'));
    return section;
  }
  const wrap=node('div','','insight-table-wrap');
  const table=document.createElement('table');
  table.setAttribute('aria-label',model.title);
  const head=document.createElement('thead');
  const headings=document.createElement('tr');
  for(const title of model.columns){
    const cell=node('th',title);
    cell.scope='col';
    headings.append(cell);
  }
  head.append(headings);
  const body=document.createElement('tbody');
  for(const row of model.rows){
    const tr=document.createElement('tr');
    row.forEach((value,index)=>{
      const cell=node(index?'td':'th',String(value));
      if(!index) cell.scope='row';
      tr.append(cell);
    });
    body.append(tr);
  }
  table.append(head,body);wrap.append(table);section.append(wrap);
  return section;
}
function renderSpendingInsights(){
  insightMonth=FinanceUtils.isMonth(insightMonth)?insightMonth:$('month').value;
  if(!FinanceUtils.isMonth(insightMonth)) insightMonth=localIsoDate().slice(0,7);
  const section=node('section','','insights-dashboard');
  section.id='dashboard-placeholder';
  const heading=node('h1','Spending Insights');
  heading.tabIndex=-1;
  const controls=node('nav','','insights-nav');
  const month=document.createElement('input');
  month.type='month';month.id='insights-month';month.min='1900-01';month.max='9999-12';
  month.value=insightMonth;month.setAttribute('aria-label','Insights month');
  month.onchange=()=>{
    if(FinanceUtils.isMonth(month.value)){insightMonth=month.value;showDashboard('#insights');}
    else month.value=insightMonth;
  };
  controls.append(heading,month);
  const rows=SpendingInsights.monthRows(data.rows,insightMonth);
  const activity=SpendingInsights.monthlyActivity(rows);
  const cards=node('div','','insights-metrics');
  for(const [label,value,id] of [
    ['Recorded income',money(activity.income),'insight-income'],
    ['Recorded expenses',money(activity.expenses),'insight-expenses'],
    ['Net cash flow',money(activity.net),'insight-net'],
    ['Transactions',activity.transactions,'insight-count']
  ]){
    const card=node('div','','insights-metric');card.append(node('span',label));
    const amount=node('b',String(value));amount.id=id;card.append(amount);cards.append(card);
  }
  const source=node('p',data===personal?'Based on this account’s recorded transactions.':'Demo transactions only.','insight-detail');
  const grid=node('div','','insights-grid');
  const models=insightPanels.map(factory=>factory(rows,insightMonth,data));
  const exportButton=node('button','Export insights CSV','primary');exportButton.type='button';exportButton.id='insights-export';
  exportButton.onclick=()=>downloadCSV(SpendingInsights.insightExportRows(insightMonth,activity,models),'spending-insights-'+insightMonth+'.csv');
  controls.append(exportButton);
  models.forEach(model=>grid.append(insightTable(model)));
  section.append(controls,source,cards,grid);
  return section;
}

insightPanels.push(rows=>{
  const days=SpendingInsights.dailyExpenses(rows);
  const max=days.reduce((best,day)=>!best||day.total>best.total?day:best,null);
  return {id:'insight-daily-expenses',title:'Daily expense activity',
    detail:max?'Recorded spending on '+days.length+' days. Highest day: '+max.date+' ('+money(max.total)+').':'No expenses recorded.',
    columns:['Date','Transactions','Expenses'],
    rows:days.map(day=>[day.date,day.count,money(day.total)])};
});

insightPanels.push(rows=>{
  const days=SpendingInsights.weekdayExpenses(rows);
  return {id:'insight-weekdays',title:'Spending by weekday',
    detail:'Recorded amounts grouped by calendar weekday; not normalized by number of weekdays.',
    columns:['Weekday','Transactions','Expenses'],rows:days.map(day=>[day.name,day.count,money(day.total)])};
});

insightPanels.push(rows=>{
  const repeated=SpendingInsights.repeatExpenses(rows);
  return {id:'insight-repeated',title:'Repeated expenses',
    detail:'Matches descriptions ignoring case and extra spaces within the same category. Showing up to ten groups.',
    columns:['Description','Category','Count','Total'],rows:repeated.slice(0,10).map(group=>[group.note,group.category,group.count,money(group.total)])};
});

insightPanels.push(rows=>{
  const bands=SpendingInsights.expenseBands(rows);
  return {id:'insight-bands',title:'Expense size ranges',detail:'Each expense is counted exactly once in its amount range.',
    columns:['Amount range','Count','Total'],rows:bands.map(band=>[band.label,band.count,money(band.total)])};
});

insightPanels.push(rows=>{
  const categories=SpendingInsights.categoryConcentration(rows);
  return {id:'insight-concentration',title:'Category concentration',detail:'Share of total recorded expenses by category.',
    columns:['Category','Expense count','Share','Total'],
    rows:categories.map(group=>[group.category,group.count,(group.share*100).toFixed(1)+'%',money(group.total)])};
});

insightPanels.push(rows=>{
  const groups=SpendingInsights.expenseOrigins(rows);
  return {id:'insight-origins',title:'Scheduled vs other expenses',
    detail:'Scheduled occurrences are entries created by the recurring-transactions system; other entries are not assumed to be discretionary.',
    columns:['Origin','Count','Total'],rows:groups.map(group=>[group.label,group.count,money(group.total)])};
});

insightPanels.push(rows=>{
  const sources=SpendingInsights.incomeSources(rows);
  return {id:'insight-income-sources',title:'Income sources',detail:'Income share by category; based only on recorded amounts.',
    columns:['Category','Count','Share','Income'],rows:sources.map(source=>[source.category,source.count,(source.share*100).toFixed(1)+'%',money(source.total)])};
});

insightPanels.push(rows=>{
  const timeline=SpendingInsights.cashFlowTimeline(rows);
  return {id:'insight-cash-flow',title:'Monthly cash flow timeline',
    detail:'Cumulative income less expenses from the month’s recorded entries, starting at zero; not a bank balance.',
    columns:['Date','Income','Expenses','Net','Cumulative'],
    rows:timeline.map(day=>[day.date,money(day.income),money(day.expenses),money(day.net),money(day.cumulative)])};
});

insightPanels.push((rows,month,finance)=>{
  const usage=SpendingInsights.categoryBudgetUsage(rows,finance.categoryLimits?.[month]);
  return {id:'insight-category-budget',title:'Category budget usage',emptyMessage:'No category budgets to compare.',
    detail:usage.length?'Recorded spending compared with the configured category limits.':'No category limits set for this month. Set them on the Notifications page.',
    columns:['Category','Budget','Spent','Remaining','Used'],
    rows:usage.map(item=>[item.category,money(item.limit),money(item.spent),money(item.remaining),(item.ratio*100).toFixed(1)+'%'])};
});

insightPanels.push((rows,month,finance)=>{
  const previousMonth=FinanceUtils.shiftMonth(month,-1);
  const labels={income:'Income',expenses:'Expenses',net:'Net cash flow',transactions:'Transactions'};
  if(!previousMonth) return {id:'insight-period-comparison',title:'Previous month comparison',
    detail:'No earlier month is available within the supported calendar range.',emptyMessage:'Choose a later month.',columns:[],rows:[]};
  const previous=SpendingInsights.monthRows(finance.rows,previousMonth);
  const comparison=SpendingInsights.compareMonthActivity(rows,previous);
  return {id:'insight-period-comparison',title:'Previous month comparison',
    detail:'Recorded totals in '+month+' versus '+previousMonth+'. A dash means the previous total was zero or negative.',
    columns:['Measure',month,previousMonth,'Change','Change %'],
    rows:comparison.map(item=>[labels[item.metric],
      item.metric==='transactions'?item.current:money(item.current),
      item.metric==='transactions'?item.previous:money(item.previous),
      item.metric==='transactions'?item.difference:money(item.difference),
      item.percentage===null?'—':item.percentage.toFixed(1)+'%'])};
});
