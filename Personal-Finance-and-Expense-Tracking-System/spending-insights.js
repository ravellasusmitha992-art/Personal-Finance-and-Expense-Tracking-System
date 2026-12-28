'use strict';
const SpendingInsights=(()=>{
  function monthRows(rows,month){
    if(typeof month!=='string'||!/^(?:19\d{2}|[2-9]\d{3})-(?:0[1-9]|1[0-2])$/.test(month)) return [];
    return rows.filter(row=>row.date.slice(0,7)===month);
  }
  function monthlyActivity(rows){
    const result={income:0,expenses:0,transactions:rows.length,incomeCount:0,expenseCount:0};
    for(const row of rows){
      if(row.type==='Income'){result.income+=row.value;result.incomeCount++;}
      if(row.type==='Expense'){result.expenses+=row.value;result.expenseCount++;}
    }
    return {...result,net:result.income-result.expenses};
  }

  function dailyExpenses(rows){
    const days=new Map();
    for(const row of rows){
      if(row.type!=='Expense') continue;
      const day=days.get(row.date)||{date:row.date,total:0,count:0};
      day.total+=row.value;day.count++;days.set(row.date,day);
    }
    return [...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
  }

  function weekdayExpenses(rows){
    const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(name=>({name,total:0,count:0}));
    for(const row of rows){
      if(row.type!=='Expense') continue;
      const [year,month,day]=row.date.split('-').map(Number);
      const index=(new Date(Date.UTC(year,month-1,day)).getUTCDay()+6)%7;
      days[index].total+=row.value;days[index].count++;
    }
    return days;
  }

  function repeatExpenses(rows){
    const groups=new Map();
    for(const row of rows){
      if(row.type!=='Expense') continue;
      const key=row.group+'\u0000'+row.note.trim().replace(/\s+/g,' ').toLocaleLowerCase();
      const group=groups.get(key)||{note:row.note.trim(),category:row.group,count:0,total:0};
      group.count++;group.total+=row.value;groups.set(key,group);
    }
    return [...groups.values()].filter(group=>group.count>1).sort((a,b)=>b.count-a.count||b.total-a.total||a.note.localeCompare(b.note));
  }

  function expenseBands(rows){
    const bands=[
      {label:'Below ₹100',max:10000,count:0,total:0},
      {label:'₹100–₹499.99',max:50000,count:0,total:0},
      {label:'₹500–₹999.99',max:100000,count:0,total:0},
      {label:'₹1,000–₹4,999.99',max:500000,count:0,total:0},
      {label:'₹5,000 and above',max:Infinity,count:0,total:0}
    ];
    for(const row of rows){
      if(row.type!=='Expense') continue;
      const band=bands.find(entry=>row.value<entry.max);
      if(band){band.count++;band.total+=row.value;}
    }
    return bands.map(({label,count,total})=>({label,count,total}));
  }

  function categoryConcentration(rows){
    const groups=new Map();
    let total=0;
    for(const row of rows){
      if(row.type!=='Expense') continue;
      const group=groups.get(row.group)||{category:row.group,total:0,count:0};
      group.total+=row.value;group.count++;groups.set(row.group,group);total+=row.value;
    }
    return [...groups.values()].sort((a,b)=>b.total-a.total||a.category.localeCompare(b.category))
      .map(group=>({...group,share:total?group.total/total:0}));
  }

  function expenseOrigins(rows){
    const result=[{label:'Scheduled occurrences',count:0,total:0},{label:'Other transactions',count:0,total:0}];
    for(const row of rows){
      if(row.type!=='Expense') continue;
      const group=result[typeof row.occurrenceId==='string'&&row.occurrenceId&&typeof row.recurringTransactionId==='string'&&row.recurringTransactionId?0:1];
      group.count++;group.total+=row.value;
    }
    return result;
  }

  function incomeSources(rows){
    const sources=new Map();
    let total=0;
    for(const row of rows){
      if(row.type!=='Income') continue;
      const source=sources.get(row.group)||{category:row.group,total:0,count:0};
      source.total+=row.value;source.count++;total+=row.value;sources.set(row.group,source);
    }
    return [...sources.values()].sort((a,b)=>b.total-a.total||a.category.localeCompare(b.category))
      .map(source=>({...source,share:total?source.total/total:0}));
  }

  function cashFlowTimeline(rows){
    const days=new Map();
    for(const row of rows){
      const day=days.get(row.date)||{date:row.date,income:0,expenses:0};
      if(row.type==='Income') day.income+=row.value;
      if(row.type==='Expense') day.expenses+=row.value;
      days.set(row.date,day);
    }
    let cumulative=0;
    return [...days.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(day=>{
      const net=day.income-day.expenses;cumulative+=net;
      return {...day,net,cumulative};
    });
  }

  function insightExportRows(month,activity,models){
    const rows=[['Spending Insights'],['Month',month],['Recorded income (paise)',activity.income],['Recorded expenses (paise)',activity.expenses],
      ['Net cash flow (paise)',activity.net],['Transaction count',activity.transactions]];
    for(const model of models){
      rows.push([], [model.title]);
      if(model.detail) rows.push([model.detail]);
      rows.push([...model.columns]);
      for(const row of model.rows) rows.push([...row]);
    }
    return rows;
  }

  function categoryBudgetUsage(rows,limits={}){
    const expenses=new Map();
    for(const row of rows){
      if(row.type==='Expense') expenses.set(row.group,(expenses.get(row.group)||0)+row.value);
    }
    return Object.entries(limits).filter(([,limit])=>Number.isSafeInteger(limit)&&limit>0)
      .map(([category,limit])=>{
        const spent=expenses.get(category)||0;
        return {category,limit,spent,remaining:limit-spent,ratio:spent/limit};
      }).sort((a,b)=>b.ratio-a.ratio||a.category.localeCompare(b.category));
  }

  function compareMonthActivity(current,previous){
    const now=monthlyActivity(current),before=monthlyActivity(previous);
    return ['income','expenses','net','transactions'].map(metric=>({
      metric,current:now[metric],previous:before[metric],difference:now[metric]-before[metric],
      percentage:before[metric]>0?(now[metric]-before[metric])/before[metric]*100:null
    }));
  }

  // Public API
  return {compareMonthActivity, categoryBudgetUsage, insightExportRows, cashFlowTimeline, incomeSources, expenseOrigins, categoryConcentration, expenseBands, repeatExpenses, weekdayExpenses, dailyExpenses, monthRows, monthlyActivity, };
})();
if(typeof module!=='undefined'&&module.exports) module.exports=SpendingInsights;
