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

  // Public API
  return {monthRows, monthlyActivity, };
})();
if(typeof module!=='undefined'&&module.exports) module.exports=SpendingInsights;
