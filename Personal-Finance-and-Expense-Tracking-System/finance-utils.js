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

  function parseFinanceJson(text,categories){
    const isRecord=obj=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj);
    const budget=amount=>Number.isSafeInteger(amount)&&amount>=0&&amount<=99999999900;
    if(typeof text!=='string'||text.length>5000000) throw Error('JSON backup must be smaller than 5 MB.');
    const cleaned=text.replace(/^\ufeff/,'');
    if(!cleaned.trim()) throw Error('JSON backup file is empty.');
    let parsed;
    try{
      parsed=JSON.parse(cleaned);
    }catch{
      throw Error('Invalid JSON syntax. Choose a valid JSON backup file.');
    }
    if(!isRecord(parsed)) throw Error('Incompatible backup file: expected a JSON object.');
    for(const field of ['format','version','currency','amountUnit','exportedAt','rows','limits','categoryLimits']){
      if(!Object.hasOwn(parsed,field)) throw Error('Missing required backup field: '+field+'.');
    }
    if(parsed.format!=='personal-finance-transactions-budgets') throw Error('Incompatible backup format. Expected a Personal Finance JSON backup.');
    if(parsed.version!==1) throw Error('Unsupported backup version. Expected version 1.');
    if(parsed.currency!=='INR') throw Error('Incompatible backup currency. Expected INR.');
    if(parsed.amountUnit!=='paise') throw Error('Incompatible backup amount unit. Expected paise.');
    if(typeof parsed.exportedAt!=='string'||!parsed.exportedAt.trim()) throw Error('Invalid backup metadata: exportedAt must be a non-empty string.');
    if(!Array.isArray(parsed.rows)) throw Error('Invalid backup structure: rows must be an array.');
    if(!isRecord(parsed.limits)) throw Error('Invalid backup structure: limits must be an object.');
    if(!isRecord(parsed.categoryLimits)) throw Error('Invalid backup structure: categoryLimits must be an object.');

    const rows=parsed.rows.map((row,index)=>{
      if(!isRecord(row)) throw Error('Transaction '+(index+1)+' must be an object.');
      const error=validateTransaction(row,categories);
      if(error||/[\u0000-\u001f\u007f]/.test(row.note)){
        throw Error('Transaction '+(index+1)+': '+(error||'Description contains control characters.'));
      }
      const output={date:row.date,note:row.note,group:row.group,type:row.type,value:row.value};
      for(const name of ['occurrenceId','recurringTransactionId','description']){
        if(Object.hasOwn(row,name)&&row[name]!==undefined){
          if(typeof row[name]!=='string') throw Error('Transaction '+(index+1)+': '+name+' must be a string.');
          output[name]=row[name];
        }
      }
      return output;
    });

    const limits={};
    for(const [month,amount] of Object.entries(parsed.limits)){
      if(!isMonth(month)||!budget(amount)) throw Error('Invalid monthly budget for "'+month+'".');
      limits[month]=amount;
    }

    const categoryLimits={};
    for(const [month,entries] of Object.entries(parsed.categoryLimits)){
      if(!isMonth(month)||!isRecord(entries)) throw Error('Invalid category budgets for "'+month+'".');
      const monthEntries={};
      for(const [category,amount] of Object.entries(entries)){
        if(!categories.Expense.includes(category)||!budget(amount)){
          throw Error('Invalid category budget for "'+month+'" / "'+category+'".');
        }
        monthEntries[category]=amount;
      }
      categoryLimits[month]=monthEntries;
    }

    const normalized={rows,limits,categoryLimits};
    if(!validFinanceData(normalized,categories)) throw Error('Backup data failed validation.');
    return {format:parsed.format,version:parsed.version,currency:parsed.currency,amountUnit:parsed.amountUnit,
      exportedAt:parsed.exportedAt,rows,limits,categoryLimits};
  }

  function planFinanceJsonImport(existing,incoming){
    const identity=row=>JSON.stringify([row.date,row.note,row.group,row.type,row.value]);
    const knownRows=new Set(existing.rows.map(identity));
    const knownOccurrences=new Set(existing.rows
      .map(row=>row.occurrenceId)
      .filter(id=>typeof id==='string'&&id));
    const addedRows=[];
    let skippedRows=0;

    for(const row of incoming.rows){
      const hasOccurrence=typeof row.occurrenceId==='string'&&row.occurrenceId;
      const fingerprint=identity(row);
      if((hasOccurrence&&knownOccurrences.has(row.occurrenceId))||knownRows.has(fingerprint)){
        skippedRows++;
        continue;
      }
      const copy={date:row.date,note:row.note,group:row.group,type:row.type,value:row.value};
      for(const name of ['occurrenceId','recurringTransactionId','description']){
        if(typeof row[name]==='string') copy[name]=row[name];
      }
      addedRows.push(copy);
      if(hasOccurrence) knownOccurrences.add(row.occurrenceId);
      knownRows.add(fingerprint);
    }

    const nextLimits=Object.fromEntries(Object.entries(existing.limits||{}));
    const addedLimits=[];
    let skippedLimits=0;
    for(const [month,amount] of Object.entries(incoming.limits||{})){
      if(amount<=0) continue;
      if(Object.hasOwn(nextLimits,month)&&nextLimits[month]>0){
        skippedLimits++;
        continue;
      }
      nextLimits[month]=amount;
      addedLimits.push({month,amount});
    }

    const nextCategoryLimits=Object.fromEntries(Object.entries(existing.categoryLimits||{}).map(([month,entries])=>
      [month,Object.fromEntries(Object.entries(entries))]));
    const addedCategoryLimits=[];
    let skippedCategoryLimits=0;
    for(const [month,entries] of Object.entries(incoming.categoryLimits||{})){
      for(const [category,amount] of Object.entries(entries)){
        if(amount<=0) continue;
        if(nextCategoryLimits[month]&&Object.hasOwn(nextCategoryLimits[month],category)&&nextCategoryLimits[month][category]>0){
          skippedCategoryLimits++;
          continue;
        }
        if(!nextCategoryLimits[month]) nextCategoryLimits[month]={};
        nextCategoryLimits[month][category]=amount;
        addedCategoryLimits.push({month,category,amount});
      }
    }

    const months=[...new Set([
      ...addedRows.map(row=>row.date.slice(0,7)),
      ...addedLimits.map(item=>item.month),
      ...addedCategoryLimits.map(item=>item.month)
    ])];
    const hasChanges=addedRows.length>0||addedLimits.length>0||addedCategoryLimits.length>0;
    return {
      data:{...existing,rows:[...addedRows,...existing.rows],limits:nextLimits,categoryLimits:nextCategoryLimits},
      addedRows,
      skippedRows,
      addedLimits,
      skippedLimits,
      addedCategoryLimits,
      skippedCategoryLimits,
      months,
      hasChanges
    };
  }

  function previousBudgetOffer(limits,month){
    const previousMonth=shiftMonth(month,-1);
    if(!previousMonth||limits[month]>0) return null;
    const amount=limits[previousMonth];
    if(!Number.isSafeInteger(amount)||amount<=0||amount>99999999900) return null;
    return {fromMonth:previousMonth,toMonth:month,amount};
  }

  function planPreviousBudgetCopy(finance,destinationMonth,categories){
    const isRecord=obj=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj);
    const isPositiveBudget=amount=>Number.isSafeInteger(amount)&&amount>0&&amount<=99999999900;
    const empty=(error,sourceMonth=null)=>({
      error,sourceMonth,destinationMonth:typeof destinationMonth==='string'?destinationMonth:'',
      hasSource:false,hasChanges:false,data:null,copied:[],skipped:[],preserved:[]
    });
    if(!isMonth(destinationMonth)) return empty('Select a valid destination month.');
    const sourceMonth=shiftMonth(destinationMonth,-1);
    if(!sourceMonth) return empty('No previous month is available for the selected month.');
    const base=isRecord(finance)?finance:{rows:[],limits:{}};
    const existingLimits=isRecord(base.limits)?base.limits:{};
    const existingCategoryLimits=isRecord(base.categoryLimits)?base.categoryLimits:{};
    const sourceCategories=isRecord(existingCategoryLimits[sourceMonth])?existingCategoryLimits[sourceMonth]:{};
    const destCategories=isRecord(existingCategoryLimits[destinationMonth])?existingCategoryLimits[destinationMonth]:{};
    const allowedExpenseCategories=categories&&Array.isArray(categories.Expense)?categories.Expense:null;

    const copied=[];
    const skipped=[];
    const preserved=[];
    const nextLimits={...existingLimits};
    let copyOverall=false;

    const offer=previousBudgetOffer(existingLimits,destinationMonth);
    const sourceOverall=existingLimits[sourceMonth];
    const destOverall=existingLimits[destinationMonth];
    if(offer){
      nextLimits[destinationMonth]=offer.amount;
      copied.push({scope:'overall',label:'Monthly budget',category:null,amount:offer.amount});
      copyOverall=true;
    }else if(isPositiveBudget(sourceOverall)&&destOverall>0){
      skipped.push({scope:'overall',label:'Monthly budget',category:null,sourceAmount:sourceOverall,existingAmount:destOverall});
    }else if(destOverall>0){
      preserved.push({scope:'overall',label:'Monthly budget',category:null,amount:destOverall});
    }

    const nextDestCategories={...destCategories};
    let copyCategoryCount=0;
    const handledCategories=new Set();
    for(const [category,amount] of Object.entries(sourceCategories)){
      if(allowedExpenseCategories&&!allowedExpenseCategories.includes(category)) continue;
      if(!isPositiveBudget(amount)) continue;
      handledCategories.add(category);
      const existing=destCategories[category];
      if(Object.hasOwn(destCategories,category)&&existing>0){
        skipped.push({scope:'category',label:category,category,sourceAmount:amount,existingAmount:existing});
      }else{
        nextDestCategories[category]=amount;
        copied.push({scope:'category',label:category,category,amount});
        copyCategoryCount++;
      }
    }
    for(const [category,amount] of Object.entries(destCategories)){
      if(handledCategories.has(category)) continue;
      if(allowedExpenseCategories&&!allowedExpenseCategories.includes(category)) continue;
      if(!isPositiveBudget(amount)) continue;
      preserved.push({scope:'category',label:category,category,amount});
    }

    const hasSource=copied.length>0||skipped.length>0;
    const hasChanges=copyOverall||copyCategoryCount>0;
    let nextData=null;
    if(hasChanges){
      nextData={...base,limits:nextLimits};
      if(copyCategoryCount>0){
        const nextCategoryLimits=Object.fromEntries(
          Object.entries(existingCategoryLimits).map(([month,entries])=>
            [month,isRecord(entries)?{...entries}:entries])
        );
        nextCategoryLimits[destinationMonth]=nextDestCategories;
        nextData.categoryLimits=nextCategoryLimits;
      }else if(Object.hasOwn(base,'categoryLimits')&&base.categoryLimits!==undefined){
        nextData.categoryLimits=Object.fromEntries(
          Object.entries(existingCategoryLimits).map(([month,entries])=>
            [month,isRecord(entries)?{...entries}:entries])
        );
      }
    }
    return {error:'',sourceMonth,destinationMonth,hasSource,hasChanges,data:nextData,copied,skipped,preserved};
  }

  function sortSavingsGoals(goals,sort='default'){
    if(!Array.isArray(goals)) return [];
    const copy=goals.slice();
    const compareNullable=(a,b,direction)=>{
      if(a===null&&b===null) return 0;
      if(a===null) return 1;
      if(b===null) return -1;
      if(typeof a==='string'&&typeof b==='string') return direction*(a<b?-1:a>b?1:0);
      return direction*(a-b);
    };
    const comparators={
      'progress-desc':(a,b)=>compareNullable(a.progress,b.progress,-1),
      'progress-asc':(a,b)=>compareNullable(a.progress,b.progress,1),
      'target-desc':(a,b)=>compareNullable(a.target,b.target,-1),
      'target-asc':(a,b)=>compareNullable(a.target,b.target,1),
      'remaining-asc':(a,b)=>compareNullable(a.remaining,b.remaining,1),
      'date-asc':(a,b)=>compareNullable(a.date,b.date,1),
      'date-desc':(a,b)=>compareNullable(a.date,b.date,-1)
    };
    if(!Object.hasOwn(comparators,sort)) return copy;
    const compare=comparators[sort];
    return copy.map((goal,index)=>{
      const isObj=goal!==null&&typeof goal==='object';
      const target=isObj&&Number.isFinite(goal.targetPaise)&&goal.targetPaise>0?goal.targetPaise:null;
      const saved=isObj&&Number.isFinite(goal.savedPaise)&&goal.savedPaise>=0?goal.savedPaise:null;
      const validAmounts=target!==null&&saved!==null;
      const complete=validAmounts&&saved>=target;
      const progress=validAmounts?(complete?1:Math.min(1,saved/target)):null;
      const remaining=validAmounts?Math.max(0,target-saved):null;
      const date=isObj&&isDate(goal.targetDate)?goal.targetDate:null;
      return {goal,index,target,progress,remaining,date,complete};
    }).sort((a,b)=>compare(a,b)||a.index-b.index).map(entry=>entry.goal);
  }

  function applyGoalCompletionDate(goal,wasComplete,currentDate){
    if(!goal||typeof goal!=='object') return goal;
    const isComplete=Number.isFinite(goal.targetPaise)&&goal.targetPaise>0&&
      Number.isFinite(goal.savedPaise)&&goal.savedPaise>=goal.targetPaise;
    if(isComplete){
      if(isDate(goal.completedDate)) return goal;
      if(!wasComplete&&isDate(currentDate)) return {...goal,completedDate:currentDate};
      return goal;
    }
    if(!Object.hasOwn(goal,'completedDate')) return goal;
    const next={...goal};
    delete next.completedDate;
    return next;
  }

  function filterBills(bills,{query='',status='All',category='All',upcoming='all',sort='ascending',today='',addDays,getStatus}={}){
    if(!Array.isArray(bills)) return [];
    const term=String(query||'').trim().toLowerCase();
    const direction=sort==='descending'?-1:1;
    const statusOf=bill=>typeof getStatus==='function'?getStatus(bill):bill.status;
    const upcomingWindows={'7':7,'15':15,'30':30};
    const hasWindow=Object.hasOwn(upcomingWindows,upcoming);
    const checkUpcoming=upcoming==='upcoming'||hasWindow;
    const addDaysFallback=(iso,days)=>{
      const [y,m,d]=iso.split('-').map(Number);
      const next=new Date(Date.UTC(y,m-1,d+days));
      if(next.getUTCFullYear()>9999) return '9999-12-31';
      return [String(next.getUTCFullYear()).padStart(4,'0'),
        String(next.getUTCMonth()+1).padStart(2,'0'),
        String(next.getUTCDate()).padStart(2,'0')].join('-');
    };
    const upcomingLimit=hasWindow&&isDate(today)
      ? (typeof addDays==='function'?addDays(today,upcomingWindows[upcoming]):addDaysFallback(today,upcomingWindows[upcoming]))
      : null;
    return bills.filter(bill=>{
      if(!bill||typeof bill!=='object') return false;
      const name=typeof bill.name==='string'?bill.name:'';
      if(!name.toLowerCase().includes(term)) return false;
      const billStatusValue=statusOf(bill);
      if(status!=='All'&&billStatusValue!==status) return false;
      const billCategory=typeof bill.category==='string'?bill.category:'';
      if(category!=='All'&&billCategory!==category) return false;
      if(checkUpcoming){
        if(!isDate(today)||!isDate(bill.dueDate)) return false;
        if(billStatusValue==='Paid'||billStatusValue==='Overdue') return false;
        if(bill.dueDate<today) return false;
        if(hasWindow&&(!isDate(upcomingLimit)||bill.dueDate>upcomingLimit)) return false;
      }
      return true;
    }).sort((a,b)=>{
      const aDate=typeof a.dueDate==='string'?a.dueDate:'';
      const bDate=typeof b.dueDate==='string'?b.dueDate:'';
      const aName=typeof a.name==='string'?a.name:'';
      const bName=typeof b.name==='string'?b.name:'';
      return direction*aDate.localeCompare(bDate)||aName.localeCompare(bName);
    });
  }

  function billPaymentsCsvRows(bills){
    const header=['Payment Date','Bill Name','Category','Frequency','Bill Due Date','Payment Amount (INR)'];
    if(!Array.isArray(bills)) return [header];
    const records=[];
    for(const bill of bills){
      if(!bill||typeof bill!=='object'||!Array.isArray(bill.payments)) continue;
      const name=typeof bill.name==='string'?bill.name:'';
      const category=typeof bill.category==='string'?bill.category:'';
      const frequency=typeof bill.frequency==='string'?bill.frequency:'';
      for(const payment of bill.payments){
        if(!payment||typeof payment!=='object') continue;
        const paidDate=typeof payment.paidDate==='string'?payment.paidDate:'';
        const dueDate=typeof payment.dueDate==='string'?payment.dueDate:'';
        const amount=Number.isFinite(payment.amountPaise)?(payment.amountPaise/100).toFixed(2):'';
        records.push([paidDate,name,category,frequency,dueDate,amount]);
      }
    }
    records.sort((a,b)=>b[0].localeCompare(a[0])||b[4].localeCompare(a[4])||a[1].localeCompare(b[1]));
    return [header,...records];
  }

  function sortRecurringTransactions(schedules,sort='default'){
    if(!Array.isArray(schedules)) return [];
    const compareNullable=(a,b,direction)=>{
      if(a===null&&b===null) return 0;
      if(a===null) return 1;
      if(b===null) return -1;
      return direction*(a<b?-1:a>b?1:0);
    };
    const comparators={
      'default':(a,b)=>compareNullable(a.dueDate,b.dueDate,1)||a.title.localeCompare(b.title),
      'next-due-asc':(a,b)=>compareNullable(a.dueDate,b.dueDate,1),
      'next-due-desc':(a,b)=>compareNullable(a.dueDate,b.dueDate,-1)
    };
    const compare=Object.hasOwn(comparators,sort)?comparators[sort]:comparators.default;
    return schedules.map((schedule,index)=>{
      const isObj=schedule!==null&&typeof schedule==='object';
      const dueDate=isObj&&isDate(schedule.nextDueDate)?schedule.nextDueDate:null;
      const title=isObj&&typeof schedule.title==='string'?schedule.title:'';
      return {schedule,index,dueDate,title};
    }).sort((a,b)=>compare(a,b)||a.index-b.index).map(entry=>entry.schedule);
  }

  function filterRecurringTransactions(schedules,{query='',category='All',status='All',sort='default',getStatus}={}){
    if(!Array.isArray(schedules)) return [];
    const term=typeof query==='string'?query.trim().toLowerCase():String(query??'').trim().toLowerCase();
    const statusOf=schedule=>typeof getStatus==='function'?getStatus(schedule):(schedule.status==='Paused'?'Paused':schedule.nextDueDate?'Active':'Ended');
    const textOf=value=>typeof value==='string'?value:'';
    const filtered=schedules.filter(schedule=>{
      if(!schedule||typeof schedule!=='object') return false;
      const categoryValue=textOf(schedule.category);
      const statusValue=statusOf(schedule);
      if(category!=='All'&&categoryValue!==category) return false;
      if(status!=='All'&&statusValue!==status) return false;
      if(!term) return true;
      const haystack=[
        textOf(schedule.title),
        categoryValue,
        textOf(schedule.description),
        textOf(schedule.type),
        textOf(schedule.frequency)
      ].join(' ').toLowerCase();
      return haystack.includes(term);
    });
    return sortRecurringTransactions(filtered,sort);
  }

  function savingsGoalYears(goals,currentYear=''){
    const isYear=value=>/^(?:19\d{2}|[2-9]\d{3})$/.test(String(value??'').trim());
    const years=new Set();
    if(isYear(currentYear)) years.add(String(currentYear).trim());
    if(Array.isArray(goals)){
      for(const goal of goals){
        if(!goal||typeof goal!=='object') continue;
        if(isDate(goal.targetDate)) years.add(goal.targetDate.slice(0,4));
        if(isDate(goal.completedDate)) years.add(goal.completedDate.slice(0,4));
        if(Array.isArray(goal.contributions)){
          for(const entry of goal.contributions){
            if(entry&&typeof entry==='object'&&isDate(entry.date)){
              years.add(entry.date.slice(0,4));
            }
          }
        }
      }
    }
    return [...years].sort((a,b)=>b.localeCompare(a));
  }

  function yearlySavingsGoalSummary(goals,year){
    const yearText=String(year??'').trim();
    const validYear=/^(?:19\d{2}|[2-9]\d{3})$/.test(yearText);
    const empty={
      year:validYear?yearText:'',
      totalContributionsPaise:0,
      contributionCount:0,
      completedInYearCount:0,
      activeGoalsCount:0,
      completedGoalsCount:0,
      goalTotals:[],
      completedGoals:[],
      hasActivity:false
    };
    if(!validYear||!Array.isArray(goals)) return empty;
    let totalContributionsPaise=0;
    let contributionCount=0;
    let completedInYearCount=0;
    let activeGoalsCount=0;
    let completedGoalsCount=0;
    const goalTotals=[];
    const completedGoals=[];
    for(const goal of goals){
      if(!goal||typeof goal!=='object') continue;
      const validAmounts=Number.isSafeInteger(goal.targetPaise)&&goal.targetPaise>0&&
        Number.isSafeInteger(goal.savedPaise)&&goal.savedPaise>=0;
      const isComplete=validAmounts&&goal.savedPaise>=goal.targetPaise;
      const completedYear=isDate(goal.completedDate)?goal.completedDate.slice(0,4):null;
      const targetYear=isDate(goal.targetDate)?goal.targetDate.slice(0,4):null;
      let goalContributionPaise=0;
      let goalContributionCount=0;
      if(Array.isArray(goal.contributions)){
        for(const entry of goal.contributions){
          if(!entry||typeof entry!=='object') continue;
          if(!isDate(entry.date)||entry.date.slice(0,4)!==yearText) continue;
          if(!Number.isSafeInteger(entry.amountPaise)||entry.amountPaise<=0) continue;
          goalContributionPaise+=entry.amountPaise;
          goalContributionCount+=1;
        }
      }
      if(goalContributionCount>0){
        totalContributionsPaise+=goalContributionPaise;
        contributionCount+=goalContributionCount;
        goalTotals.push({
          id:typeof goal.id==='string'?goal.id:'',
          name:typeof goal.name==='string'?goal.name:'',
          amountPaise:goalContributionPaise,
          contributionCount:goalContributionCount
        });
      }
      if(isComplete&&completedYear===yearText){
        completedInYearCount+=1;
        completedGoals.push({
          id:typeof goal.id==='string'?goal.id:'',
          name:typeof goal.name==='string'?goal.name:'',
          completedDate:goal.completedDate
        });
      }
      if(!isComplete&&(goalContributionCount>0||targetYear===yearText)){
        activeGoalsCount+=1;
      }else if(isComplete&&(completedYear===yearText||goalContributionCount>0||(!completedYear&&targetYear===yearText))){
        completedGoalsCount+=1;
      }
    }
    return {
      year:yearText,
      totalContributionsPaise,
      contributionCount,
      completedInYearCount,
      activeGoalsCount,
      completedGoalsCount,
      goalTotals,
      completedGoals,
      hasActivity:contributionCount>0||completedInYearCount>0
    };
  }

  function formatStorageSize(bytes){
    if(!Number.isFinite(bytes)||bytes<=0) return '0 KB';
    const kb=bytes/1024;
    if(kb>=1024) return (kb/1024).toFixed(2)+' MB';
    return kb.toFixed(kb<10?2:1)+' KB';
  }

  function estimateAccountStorage(storage,keys={}){
    const byteSize=text=>{
      if(typeof text!=='string'||!text.length) return 0;
      if(typeof TextEncoder!=='undefined') return new TextEncoder().encode(text).byteLength;
      return unescape(encodeURIComponent(text)).length;
    };
    const coreSpecs=[
      ['transactions','Transactions'],
      ['budgets','Budgets'],
      ['savingsGoals','Savings goals'],
      ['bills','Bills & subscriptions'],
      ['recurring','Recurring schedules'],
      ['notifications','Notifications & preferences']
    ];
    let available=Boolean(storage&&typeof storage.getItem==='function');
    const readRaw=keyName=>{
      if(!available||typeof keyName!=='string'||!keyName) return null;
      try{
        const value=storage.getItem(keyName);
        return typeof value==='string'?value:null;
      }catch{
        available=false;
        return null;
      }
    };
    const keyMap=keys&&typeof keys==='object'?keys:{};
    const rawFinance=readRaw(keyMap.finance);
    const rawSavingsGoals=readRaw(keyMap.savingsGoals);
    const rawBills=readRaw(keyMap.bills);
    const rawRecurring=readRaw(keyMap.recurring);
    const rawNotifications=readRaw(keyMap.notifications);
    const rawWallet=readRaw(keyMap.wallet);
    if(keyMap.wallet) coreSpecs.push(['wallet','Accounts & balances']);
    if(!available){
      return {
        available:false,
        empty:true,
        totalBytes:0,
        totalFormatted:formatStorageSize(0),
        storedKeyCount:0,
        categories:coreSpecs.map(([id,label])=>({id,label,bytes:0,formatted:formatStorageSize(0),present:false})),
        error:'Browser storage is unavailable in this session.'
      };
    }

    const raws=[rawFinance,rawSavingsGoals,rawBills,rawRecurring,rawNotifications,rawWallet];
    const storedKeyCount=raws.filter(value=>value!==null).length;
    const totalBytes=raws.reduce((sum,value)=>sum+byteSize(value),0);

    let transactionsBytes=0;
    let transactionsPresent=false;
    let budgetsBytes=0;
    let budgetsPresent=false;
    let otherBytes=0;
    let otherPresent=false;
    if(rawFinance!==null){
      try{
        const parsed=JSON.parse(rawFinance);
        if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
          if(Object.hasOwn(parsed,'rows')){
            transactionsBytes=byteSize(JSON.stringify(parsed.rows));
            transactionsPresent=true;
          }
          const budgetsPayload={};
          if(Object.hasOwn(parsed,'limits')){
            budgetsPayload.limits=parsed.limits;
            budgetsPresent=true;
          }
          if(Object.hasOwn(parsed,'categoryLimits')){
            budgetsPayload.categoryLimits=parsed.categoryLimits;
            budgetsPresent=true;
          }
          if(budgetsPresent){
            budgetsBytes=byteSize(JSON.stringify(budgetsPayload));
          }
          const extraPayload={};
          for(const prop of Object.keys(parsed)){
            if(prop!=='rows'&&prop!=='limits'&&prop!=='categoryLimits'){
              extraPayload[prop]=parsed[prop];
              otherPresent=true;
            }
          }
          if(otherPresent){
            otherBytes=byteSize(JSON.stringify(extraPayload));
          }
        }else{
          otherBytes=byteSize(rawFinance);
          otherPresent=true;
        }
      }catch{
        otherBytes=byteSize(rawFinance);
        otherPresent=true;
      }
    }

    const categories=[
      {id:'transactions',label:'Transactions',bytes:transactionsBytes,present:transactionsPresent},
      {id:'budgets',label:'Budgets',bytes:budgetsBytes,present:budgetsPresent},
      {id:'savingsGoals',label:'Savings goals',bytes:byteSize(rawSavingsGoals),present:rawSavingsGoals!==null},
      {id:'bills',label:'Bills & subscriptions',bytes:byteSize(rawBills),present:rawBills!==null},
      {id:'recurring',label:'Recurring schedules',bytes:byteSize(rawRecurring),present:rawRecurring!==null},
      {id:'notifications',label:'Notifications & preferences',bytes:byteSize(rawNotifications),present:rawNotifications!==null}
    ];
    if(keyMap.wallet) categories.push({id:'wallet',label:'Accounts & balances',bytes:byteSize(rawWallet),present:rawWallet!==null});
    if(otherPresent&&otherBytes>0){
      categories.push({id:'other',label:'Other financial data',bytes:otherBytes,present:true});
    }
    return {
      available:true,
      empty:storedKeyCount===0||totalBytes===0,
      totalBytes,
      totalFormatted:formatStorageSize(totalBytes),
      storedKeyCount,
      categories:categories.map(entry=>({...entry,formatted:formatStorageSize(entry.bytes)})),
      error:''
    };
  }

  function findDuplicateTransactions(rows,dismissedKeys){
    if(!Array.isArray(rows)) return [];
    const dismissed=dismissedKeys instanceof Set
      ? dismissedKeys
      : new Set(Array.isArray(dismissedKeys)?dismissedKeys:[]);
    const normalizeText=value=>typeof value==='string'?value.trim().replace(/\s+/g,' ').toLocaleLowerCase():'';
    const buckets=new Map();
    for(let index=0;index<rows.length;index++){
      const row=rows[index];
      if(!row||typeof row!=='object'||Array.isArray(row)) continue;
      if(!isDate(row.date)) continue;
      if(!Number.isSafeInteger(row.value)||row.value<=0) continue;
      const groupNormalized=normalizeText(row.group);
      const noteNormalized=normalizeText(row.note);
      if(!groupNormalized||!noteNormalized) continue;
      const key=JSON.stringify([row.date,row.value,groupNormalized,noteNormalized]);
      if(dismissed.has(key)) continue;
      if(!buckets.has(key)){
        buckets.set(key,{
          key,
          date:row.date,
          value:row.value,
          group:row.group.trim(),
          normalizedNote:noteNormalized,
          items:[]
        });
      }
      buckets.get(key).items.push({row,index});
    }
    return [...buckets.values()]
      .filter(entry=>entry.items.length>=2)
      .sort((a,b)=>b.date.localeCompare(a.date)||b.value-a.value||a.normalizedNote.localeCompare(b.normalizedNote));
  }

  function monthlyCashFlowCalendar(rows,month){
    if(!isMonth(month)){
      return {
        month:'',
        firstWeekday:0,
        daysInMonth:0,
        trailingEmptyCells:0,
        totals:{income:0,expenses:0,net:0,count:0},
        days:[],
        hasTransactions:false
      };
    }
    const [year,monthNumber]=month.split('-').map(Number);
    const firstWeekday=new Date(Date.UTC(year,monthNumber-1,1)).getUTCDay();
    const daysInMonth=new Date(Date.UTC(year,monthNumber,0)).getUTCDate();
    const trailingEmptyCells=(7-((firstWeekday+daysInMonth)%7))%7;
    const prefix=month+'-';
    const monthRows=[];
    const byDate=new Map();
    if(Array.isArray(rows)){
      for(const row of rows){
        if(!row||typeof row!=='object'||Array.isArray(row)) continue;
        if(!isDate(row.date)||!row.date.startsWith(prefix)) continue;
        if(row.type!=='Income'&&row.type!=='Expense') continue;
        if(!Number.isSafeInteger(row.value)||row.value<0) continue;
        monthRows.push(row);
        if(!byDate.has(row.date)) byDate.set(row.date,[]);
        byDate.get(row.date).push(row);
      }
    }
    const totals=transactionTotals(monthRows);
    const days=[];
    for(let day=1;day<=daysInMonth;day++){
      const date=prefix+String(day).padStart(2,'0');
      const transactions=byDate.get(date)||[];
      const dayTotals=transactionTotals(transactions);
      const kind=dayTotals.income>0&&dayTotals.expenses>0
        ? 'both'
        : dayTotals.income>0
          ? 'income'
          : dayTotals.expenses>0
            ? 'expense'
            : 'none';
      days.push({
        day,
        date,
        weekday:(firstWeekday+day-1)%7,
        income:dayTotals.income,
        expenses:dayTotals.expenses,
        net:dayTotals.net,
        count:dayTotals.count,
        kind,
        transactions
      });
    }
    return {
      month,
      firstWeekday,
      daysInMonth,
      trailingEmptyCells,
      totals,
      days,
      hasTransactions:monthRows.length>0
    };
  }

  // Public API
  return {billPaymentsCsvRows, filterBills, applyGoalCompletionDate, monthlyCashFlowCalendar, findDuplicateTransactions, formatStorageSize, estimateAccountStorage, savingsGoalYears, yearlySavingsGoalSummary, filterRecurringTransactions, sortRecurringTransactions, sortSavingsGoals, planPreviousBudgetCopy, previousBudgetOffer, financeExport, parseFinanceJson, planFinanceJsonImport, planTransactionImport, parseTransactionCsv, parseCsvRows, amountRange, withinAmount, snapshotMatches, transactionDraft, shiftMonth, transactionTotals, paginate, filterTransactions, validFinanceData, csvCell, csvText, isDate, isMonth, parsePaise, validateTransaction, };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FinanceUtils;
