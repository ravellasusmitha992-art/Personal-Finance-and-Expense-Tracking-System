'use strict';
const FinanceUtils = (() => {
  function isMonth(value) {
    return typeof value === 'string' && /^(?:19\d{2}|[2-9]\d{3})-(?:0[1-9]|1[0-2])$/.test(value);
  }
  function isDate(value) {
    if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !isMonth(value.slice(0,7))) return false;
    const [year,month,day]=value.split('-').map(Number);
    return day>0 && day<=new Date(Date.UTC(year,month,0)).getUTCDate();
  }
  function parsePaise(value,allowZero=false) {
    const text=String(value).trim();
    if(!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(text)) return null;
    const [whole,fraction='']=text.split('.');
    const paise=Number(whole||0)*100+Number(fraction.padEnd(2,'0'));
    return Number.isSafeInteger(paise)&&paise<=99999999900&&(allowZero?paise>=0:paise>0)?paise:null;
  }
  function validateTransaction(record,categories) {
    if(!record||typeof record.note!=='string'||!record.note.trim()||record.note.length>80) return 'Enter a description of 1–80 characters.';
    if(!Object.hasOwn(categories,record.type)||!categories[record.type].includes(record.group)) return 'Select a valid type and category.';
    if(!isDate(record.date)) return 'Select a valid transaction date.';
    if(!Number.isSafeInteger(record.value)||record.value<=0||record.value>99999999900) return 'Enter a positive amount with up to two decimal places.';
    return '';
  }

  function csvCell(value) {
    const text=value==null?'':String(value);
    const safe=typeof value==='string'&&/^[\s\u0000-\u001f]*[=+@-]/u.test(text)?"'"+text:text;
    return '"'+safe.replaceAll('"','""')+'"';
  }
  function csvText(rows) {return rows.map(row=>row.map(csvCell).join(',')).join('\r\n');}

  function validFinanceData(value,categories){
    const isRecord=obj=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj);
    const budget=amount=>Number.isSafeInteger(amount)&&amount>=0&&amount<=99999999900;
    if(!isRecord(value)||!Array.isArray(value.rows)||!isRecord(value.limits)||
      !value.rows.every(row=>row&&!validateTransaction(row,categories))) return false;
    if(!Object.entries(value.limits).every(([month,amount])=>isMonth(month)&&budget(amount))) return false;
    if(value.categoryLimits===undefined) return true;
    return isRecord(value.categoryLimits)&&Object.entries(value.categoryLimits).every(([month,entries])=>
      isMonth(month)&&isRecord(entries)&&Object.entries(entries).every(([category,amount])=>categories.Expense.includes(category)&&budget(amount)));
  }

  function filterTransactions(rows,{query='',type='All types',category='All categories',sort='date-desc'}={}){
    const term=query.trim().toLocaleLowerCase();
    const compare={
      'date-desc':(a,b)=>b.date.localeCompare(a.date),
      'date-asc':(a,b)=>a.date.localeCompare(b.date),
      'amount-desc':(a,b)=>b.value-a.value||b.date.localeCompare(a.date),
      'amount-asc':(a,b)=>a.value-b.value||b.date.localeCompare(a.date)
    };
    return rows.filter(row=>(type==='All types'||row.type===type)&&(category==='All categories'||row.group===category)&&
      (row.note+' '+row.group).toLocaleLowerCase().includes(term)).sort(Object.hasOwn(compare,sort)?compare[sort]:compare['date-desc']);
  }

  function paginate(items,page=1,size=25){
    const pageSize=Number.isSafeInteger(size)&&size>0&&size<=100?size:25;
    const total=items.length,pages=Math.max(1,Math.ceil(total/pageSize));
    const current=Math.min(pages,Math.max(1,Number.isSafeInteger(page)?page:1));
    const start=(current-1)*pageSize;
    return {items:items.slice(start,start+pageSize),page:current,pages,total,start:total?start+1:0,end:Math.min(start+pageSize,total)};
  }

  function transactionTotals(rows){
    let income=0,expenses=0;
    for(const row of rows){
      if(row.type==='Income') income+=row.value;
      else if(row.type==='Expense') expenses+=row.value;
    }
    return {income,expenses,net:income-expenses,count:rows.length};
  }

  function shiftMonth(month,offset){
    if(!isMonth(month)||!Number.isSafeInteger(offset)) return null;
    const [year,number]=month.split('-').map(Number);
    const index=year*12+number-1+offset;
    const nextYear=Math.floor(index/12),nextMonth=index%12+1;
    if(nextYear<1900||nextYear>9999) return null;
    return String(nextYear).padStart(4,'0')+'-'+String(nextMonth).padStart(2,'0');
  }

  function transactionDraft(row,date){
    if(!isDate(date)) throw new RangeError('Invalid draft date');
    return {note:row.note,value:row.value,type:row.type,group:row.group,date};
  }

  function snapshotMatches(previous,current){
    return (previous===null||typeof previous==='string')&&previous===current;
  }

  function amountRange(minimum,maximum){
    const min=String(minimum).trim()===''?0:parsePaise(minimum,true);
    const max=String(maximum).trim()===''?99999999900:parsePaise(maximum,true);
    if(min===null||max===null) return {error:'Enter valid amounts with up to two decimal places.'};
    if(min>max) return {error:'Minimum amount cannot exceed maximum amount.'};
    return {min,max,error:''};
  }
  function withinAmount(rows,range){
    if(range.error) return [];
    return rows.filter(row=>row.value>=range.min&&row.value<=range.max);
  }

  function parseCsvRows(text,maxRows=5001){
    if(typeof text!=='string'||text.length>1000000) throw Error('CSV must be smaller than 1 MB.');
    text=text.replace(/^\ufeff/,'');
    const rows=[];let row=[],field='',quoted=false,closed=false;
    function pushField(){row.push(field);field='';closed=false;}
    function pushRow(){
      pushField();
      if(row.some(cell=>cell.trim()!=='')) rows.push(row);
      if(rows.length>maxRows) throw Error('CSV exceeds the supported row limit.');
      row=[];
    }
    for(let index=0;index<text.length;index++){
      const character=text[index];
      if(quoted){
        if(character==='"'){
          if(text[index+1]==='"'){field+='"';index++;}
          else{quoted=false;closed=true;}
        }else field+=character;
        continue;
      }
      if(character===','){pushField();continue;}
      if(character==='\r'||character==='\n'){
        if(character==='\r'&&text[index+1]==='\n') index++;
        pushRow();continue;
      }
      if(closed) throw Error('Unexpected text after a quoted CSV field.');
      if(character==='"'){
        if(field!=='') throw Error('Unexpected quote in CSV field.');
        quoted=true;continue;
      }
      field+=character;
    }
    if(quoted) throw Error('CSV contains an unclosed quoted field.');
    if(field||row.length||closed) pushRow();
    return rows;
  }

  function parseTransactionCsv(text,categories){
    const rows=parseCsvRows(text);
    const expected=['date','description','category','type','amount (inr)'];
    if(!rows.length||rows[0].length!==expected.length||
      !rows[0].every((cell,index)=>cell.trim().toLowerCase()===expected[index])){
      throw Error('Use Date, Description, Category, Type, Amount (INR) as the CSV header.');
    }
    if(rows.length===1) throw Error('CSV contains no transactions.');
    return rows.slice(1).map((cells,index)=>{
      if(cells.length!==5) throw Error('CSV row '+(index+2)+' must contain five columns.');
      const [date,note,group,type,amount]=cells.map(cell=>cell.trim());
      const record={date,note,group,type,value:parsePaise(amount)};
      const error=validateTransaction(record,categories);
      if(error||/[\u0000-\u001f\u007f]/.test(note)) throw Error('CSV row '+(index+2)+': '+(error||'Description contains control characters.'));
      return record;
    });
  }

  function planTransactionImport(existing,incoming,skipExact=true){
    const identity=row=>JSON.stringify([row.date,row.note,row.group,row.type,row.value]);
    const known=new Set(existing.map(identity));
    const added=[];
    let skipped=0;
    for(const row of incoming){
      const fingerprint=identity(row);
      if(skipExact&&known.has(fingerprint)){skipped++;continue;}
      added.push({date:row.date,note:row.note,group:row.group,type:row.type,value:row.value});
      known.add(fingerprint);
    }
    return {added,skipped,rows:[...added,...existing],months:[...new Set(added.map(row=>row.date.slice(0,7)))]};
  }

  function financeExport(finance,exportedAt){
    const rows=finance.rows.map(row=>{
      const output={date:row.date,note:row.note,group:row.group,type:row.type,value:row.value};
      for(const name of ['occurrenceId','recurringTransactionId','description']){
        if(typeof row[name]==='string') output[name]=row[name];
      }
      return output;
    });
    const limits=Object.fromEntries(Object.entries(finance.limits));
    const categoryLimits=Object.fromEntries(Object.entries(finance.categoryLimits||{}).map(([month,entries])=>
      [month,Object.fromEntries(Object.entries(entries))]));
    return {format:'personal-finance-transactions-budgets',version:1,currency:'INR',amountUnit:'paise',
      exportedAt,rows,limits,categoryLimits};
  }

  function previousBudgetOffer(limits,month){
    const previousMonth=shiftMonth(month,-1);
    if(!previousMonth||limits[month]>0) return null;
    const amount=limits[previousMonth];
    if(!Number.isSafeInteger(amount)||amount<=0||amount>99999999900) return null;
    return {fromMonth:previousMonth,toMonth:month,amount};
  }

  // Public API
  return {previousBudgetOffer, financeExport, planTransactionImport, parseTransactionCsv, parseCsvRows, amountRange, withinAmount, snapshotMatches, transactionDraft, shiftMonth, transactionTotals, paginate, filterTransactions, validFinanceData, csvCell, csvText, isDate, isMonth, parsePaise, validateTransaction, };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FinanceUtils;
