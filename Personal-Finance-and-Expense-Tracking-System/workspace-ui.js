'use strict';
function workspaceSection(title, description) {
  const section = node('section','','workspace-page');
  section.id='dashboard-placeholder';
  const h=node('h1',title); h.tabIndex=-1;
  section.append(h,node('p',description,'workspace-description'));
  return section;
}
function workspaceField(title, input) {
  const label=node('label',title); label.append(input); return label;
}
function workspaceInput(id,type='text',value='') {
  const input=document.createElement('input'); input.id=id; input.type=type; input.value=value; input.required=true; return input;
}
function workspaceAmount(id,value='') {
  const input=workspaceInput(id,'number',value); input.min='0'; input.max='999999999'; input.step='0.01'; return input;
}
function workspaceSelect(id,options) {
  const select=document.createElement('select'); select.id=id;
  options.forEach(([value,label])=>select.add(new Option(label,value)));
  return select;
}
function workspaceButton(text, primary=false) {
  const button=node('button',text,primary?'primary':''); button.type='button'; return button;
}
function workspaceStatus(id) {
  const status=node('p','','form-message'); status.id=id; status.setAttribute('role','status'); return status;
}
function workspaceMessage(status,message,success=false) {
  status.textContent=message; status.classList.toggle('success',success);
}
function workspaceMetrics(items) {
  const grid=node('div','','workspace-metrics');
  for(const [label,value] of items) {
    const card=node('div','','workspace-metric');card.append(node('span',label),node('strong',value));grid.append(card);
  }
  return grid;
}
function workspacePanel(title) {
  const panel=node('div','','workspace-panel'); panel.append(node('h2',title));return panel;
}
function renderBudgetWorkspace() {
  const page=workspaceSection('Budget Planner','Allocate your monthly budget and see exactly how much remains in each category.');
  const month=workspaceInput('workspace-budget-month','month',$('month').value);
  month.min='1900-01';month.max='9999-12';
  const controls=node('div','','workspace-controls');controls.append(workspaceField('Budget month',month));
  const status=workspaceStatus('workspace-budget-status');
  const body=node('div','');
  page.append(controls,status,body);
  function display() {
    body.replaceChildren();
    const selected=month.value;
    if(!FinanceUtils.isMonth(selected)) {workspaceMessage(status,'Choose a valid month.');return;}
    const total=data.limits[selected]||0;
    const limits=data.categoryLimits?.[selected]||{};
    const rows=WorkspaceModel.budgetSummary(data.rows,selected,groups.Expense,limits);
    const allocated=rows.reduce((sum,r)=>sum+r.limit,0), spent=rows.reduce((sum,r)=>sum+r.spent,0);
    body.append(workspaceMetrics([['Monthly limit',total?money(total):'Not set'],['Total spent',money(spent)],['Unallocated',total?money(total-allocated):'—'],['Remaining',total?money(total-spent):'—']]));
    const panel=workspacePanel('Monthly and category limits');
    const form=document.createElement('form');form.id='workspace-budget-form';
    const overall=workspaceAmount('workspace-budget-total',total/100);
    form.append(workspaceField('Overall monthly budget (₹)',overall));
    const list=node('div','','budget-workspace-grid');
    const entries=[];
    rows.forEach((row,i)=>{
      const card=node('div','','budget-workspace-card');
      const bar=document.createElement('progress');bar.max=1;bar.value=row.limit?Math.min(1,row.spent/row.limit):0;bar.setAttribute('aria-label',row.name+' budget used');
      const input=workspaceAmount('workspace-category-'+i,row.limit/100);
      entries.push([row.name,input]);
      card.append(node('h3',row.name),node('p',money(row.spent)+' spent'+(row.limit?' · '+money(row.remaining)+' remaining':'')),bar,workspaceField('Limit (₹)',input));
      list.append(card);
    });
    const submit=workspaceButton('Save budget plan',true);submit.type='submit';
    form.append(list,node('p','Set a limit to 0 to remove that category budget. Category allocations can exceed the overall limit; the difference is shown above.','workspace-description'),submit);
    form.onsubmit=e=>{
      e.preventDefault();
      const value=FinanceUtils.parsePaise(overall.value,true);
      const category=Object.fromEntries(entries.map(([name,input])=>[name,FinanceUtils.parsePaise(input.value,true)]));
      if(value===null||Object.values(category).some(v=>v===null)){workspaceMessage(status,'Enter valid amounts with at most two decimal places.');return;}
      if(save({...data,limits:{...data.limits,[selected]:value},categoryLimits:{...data.categoryLimits,[selected]:category}},[selected])){
        $('month').value=selected;render();display();workspaceMessage(status,'Budget plan saved.',true);
      }else workspaceMessage(status,'Unable to save budget plan.');
    };
    panel.append(form);body.append(panel);
  }
  month.onchange=()=>{workspaceMessage(status,'');display();};display();return page;
}
function renderAccountsWorkspace(user) {
  const page=workspaceSection('Accounts & Balances','Track balances manually and move amounts between your accounts. These balances are separate from transaction reports; no money is actually transferred.');
  if(data!==personal) {page.append(node('p','Exit demo mode to manage your saved account balances.'));return page;}
  const status=workspaceStatus('wallet-status');page.append(status);
  let raw,state;
  try {
    raw=localStorage.getItem(walletStorageKey(user));
    state=raw===null?{accounts:[],transfers:[]}:JSON.parse(raw);
    if(!WorkspaceModel.validWallet(state))throw Error();
  }catch{workspaceMessage(status,'Unable to read account balances. Existing data has not been changed.');return page;}
  const body=node('div','');page.append(body);
  function commit(next,message){
    try{
      if(checkSession()?.email!==user.email||localStorage.getItem(walletStorageKey(user))!==raw) throw Error('Balances changed in another tab. Reopen this dashboard first.');
      const serialized=JSON.stringify(next);localStorage.setItem(walletStorageKey(user),serialized);raw=serialized;state=next;
      draw();workspaceMessage(status,message,true);
    }catch(e){workspaceMessage(status,e.message||'Unable to save balances.');}
  }
  function draw(){
    body.replaceChildren();
    body.append(workspaceMetrics([['Total balance',money(state.accounts.reduce((sum,a)=>sum+a.balance,0))],['Accounts',String(state.accounts.length)],['Recorded transfers',String(state.transfers.length)]]));
    const panel=workspacePanel('Your accounts');const cards=node('div','','wallet-grid');
    const editor=workspacePanel('Add account');
    const form=document.createElement('form');form.id='wallet-form';
    const name=workspaceInput('wallet-name');name.maxLength=60;
    const type=workspaceSelect('wallet-type',WorkspaceModel.types.map(t=>[t,t]));
    const amount=workspaceAmount('wallet-balance','0');
    let editingId=null;
    const submit=workspaceButton('Add account',true);submit.type='submit';
    const cancel=workspaceButton('Cancel');cancel.hidden=true;
    function reset(){editingId=null;editor.querySelector('h2').textContent='Add account';submit.textContent='Add account';form.reset();amount.value='0';cancel.hidden=true;}
    cancel.onclick=reset;
    form.append(workspaceField('Account name',name),workspaceField('Account type',type),workspaceField('Current balance (₹)',amount),submit,cancel);
    form.onsubmit=e=>{e.preventDefault();try{
      const id=editingId||crypto.randomUUID();
      const balance=FinanceUtils.parsePaise(amount.value,true);
      commit(WorkspaceModel.upsert(state,{id,name:name.value,type:type.value,balance}),editingId?'Account updated.':'Account added.');
    }catch(err){workspaceMessage(status,err.message);}};
    for(const a of state.accounts){
      const card=node('article','','wallet-card');card.append(node('span',a.type,'wallet-type'),node('h3',a.name),node('strong',money(a.balance)));
      const actions=node('div','','workspace-actions'),edit=workspaceButton('Edit'),remove=workspaceButton('Delete');
      edit.setAttribute('aria-label','Edit '+a.name); remove.setAttribute('aria-label','Delete '+a.name);
      edit.onclick=()=>{editingId=a.id;name.value=a.name;type.value=a.type;amount.value=a.balance/100;editor.querySelector('h2').textContent='Edit account';submit.textContent='Save account';cancel.hidden=false;name.focus();};
      remove.onclick=()=>{if(confirm('Delete this balance account? Transfer history will remain.'))commit({...state,accounts:state.accounts.filter(x=>x.id!==a.id)},'Account deleted.');};
      actions.append(edit,remove);card.append(actions);cards.append(card);
    }
    if(!state.accounts.length)cards.append(node('p','No balance accounts yet. Add your first account below.','empty'));
    panel.append(cards);editor.append(form);body.append(panel,editor);
    const transferPanel=workspacePanel('Record transfer');const transferForm=document.createElement('form');transferForm.id='wallet-transfer-form';
    const options=state.accounts.map(a=>[a.id,a.name]);
    const from=workspaceSelect('wallet-from',options),to=workspaceSelect('wallet-to',options);to.selectedIndex=options.length>1?1:0;
    const transferAmount=workspaceAmount('wallet-transfer-amount');transferAmount.min='.01';
    const transferSubmit=workspaceButton('Record transfer',true);transferSubmit.type='submit';transferSubmit.disabled=options.length<2;
    transferForm.append(workspaceField('From',from),workspaceField('To',to),workspaceField('Amount (₹)',transferAmount),transferSubmit);
    transferForm.onsubmit=e=>{e.preventDefault();try{commit(WorkspaceModel.transfer(state,from.value,to.value,FinanceUtils.parsePaise(transferAmount.value)),'Transfer recorded.');}catch(err){workspaceMessage(status,err.message);}};
    transferPanel.append(transferForm);if(options.length<2)transferPanel.append(node('p','Add two accounts to enable transfers.','workspace-description'));body.append(transferPanel);
    const history=workspacePanel('Recent transfers');
    if(!state.transfers.length)history.append(node('p','No transfers recorded.','empty'));
    state.transfers.slice(0,50).forEach(t=>{const row=node('div','','wallet-history-row');const detail=node('div','');detail.append(node('b',t.from+' → '+t.to),node('small',new Date(t.date).toLocaleString()));row.append(detail,node('strong',money(t.amount)));history.append(row);});
    body.append(history);
  }
  draw();return page;
}
function renderProfileWorkspace(user) {
  const page=workspaceSection('Profile & Settings','Manage your local sign-in details. Email is the account identifier and cannot be changed here.');
  const profile=workspacePanel('Personal information');const form=document.createElement('form');
  const name=workspaceInput('profile-name','text',user.fullName);name.maxLength=100;
  const email=workspaceInput('profile-email','email',user.email);email.readOnly=true;
  const message=workspaceStatus('profile-status');const submit=workspaceButton('Save profile',true);submit.type='submit';
  form.append(workspaceField('Full name',name),workspaceField('Email',email),message,submit);
  form.onsubmit=e=>{e.preventDefault();try{
    const fullName=name.value.trim();if(fullName.length<2||fullName.length>100)throw Error('Enter a name between 2 and 100 characters.');
    if(checkSession()?.email!==user.email)throw Error('Sign in again.');
    const accounts=readAccounts();localStorage.setItem(accountsKey,JSON.stringify(accounts.map(a=>a.email===user.email?{...a,fullName}:a)));
    $('user-name').textContent=fullName;workspaceMessage(message,'Profile updated.',true);
  }catch(err){workspaceMessage(message,err.message);}};
  profile.append(form);page.append(profile);
  const security=workspacePanel('Change password');const passwordForm=document.createElement('form');passwordForm.id='profile-password-form';
  const current=workspaceInput('profile-current-password','password'),fresh=workspaceInput('profile-new-password','password'),confirmation=workspaceInput('profile-confirm-password','password');
  current.autocomplete='current-password';fresh.autocomplete=confirmation.autocomplete='new-password';fresh.minLength=confirmation.minLength=8;
  [current,fresh,confirmation].forEach(input=>input.maxLength=128);
  const pwMessage=workspaceStatus('profile-password-status'),pwSubmit=workspaceButton('Update password',true);pwSubmit.type='submit';
  passwordForm.append(workspaceField('Current password',current),workspaceField('New password',fresh),workspaceField('Confirm new password',confirmation),pwMessage,pwSubmit);
  passwordForm.onsubmit=async e=>{e.preventDefault();if(pwSubmit.disabled)return;pwSubmit.disabled=true;
    try{
      if(fresh.value.length<8||fresh.value!==confirmation.value)throw Error('Use at least eight characters and confirm the new password.');
      const account=checkSession();if(account?.email!==user.email)throw Error('Sign in again.');
      const previous=await derivePasswordHash(current.value,hexToBytes(account.salt));if(!hashesMatch(previous.hash,account.passwordHash))throw Error('Current password is incorrect.');
      const derived=await derivePasswordHash(fresh.value);
      if(checkSession()?.email!==user.email)throw Error('Sign in again.');
      const accounts=readAccounts();const latest=accounts.find(a=>a.email===user.email);
      if(!latest||latest.passwordHash!==account.passwordHash)throw Error('Password changed elsewhere. Sign in again.');
      localStorage.setItem(accountsKey,JSON.stringify(accounts.map(a=>a.email===user.email?{...a,salt:derived.salt,passwordHash:derived.hash}:a)));
      passwordForm.reset();workspaceMessage(pwMessage,'Password updated. Use the new password next time.',true);
    }catch(err){workspaceMessage(pwMessage,err.message);}finally{pwSubmit.disabled=false;}
  };
  security.append(passwordForm);page.append(security);
  const info=workspacePanel('Data & privacy');info.append(node('p','This demo stores account and finance records in this browser. It is not secure production authentication and cannot recover forgotten passwords. Do not enter sensitive financial credentials.'));page.append(info);return page;
}
