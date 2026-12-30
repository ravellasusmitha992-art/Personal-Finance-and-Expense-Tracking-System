'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const model=require('../workspace-model');
const utils=require('../finance-utils');
const code=fs.readFileSync(path.join(__dirname,'../workspace-ui.js'),'utf8');
function element(tag,text='',className=''){
 const el={tag,textContent:text,className,children:[],value:'',options:[],hidden:false,disabled:false,attributes:{},classList:{toggle(){}},
  append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;},
  add(option){this.options.push(option);if(this.options.length===1)this.value=option.value;},
  setAttribute(name,value){this.attributes[name]=value;},focus(){},reset(){},
  querySelector(selector){return find(this,e=>e.tag===selector);}};
 return el;
}
function find(el,predicate){if(predicate(el))return el;for(const c of el.children||[]){const f=find(c,predicate);if(f)return f;}return null;}
function byId(el,id){const result=find(el,e=>e.id===id);assert.ok(result,id);return result;}
function submit(el,id){byId(el,id).onsubmit({preventDefault(){}});}
function harness(){
 const values=new Map();const month=element('input');month.value='2026-12';
 const user={email:'one@example.com',fullName:'Test Person',salt:'salt',passwordHash:'old-hash'};
 let session=user;const initial={rows:[{date:'2026-12-01',type:'Expense',group:'Food',value:5000}],limits:{}};
 let id=0;
 const ctx=vm.createContext({
  WorkspaceModel:model,FinanceUtils:utils,data:initial,personal:initial,groups:{Expense:['Food','Bills']},
  node:element,document:{createElement:element},Option:function(text,value){return {text,value};},
  $:id=>id==='month'?month:element('div'),money:n=>'₹'+(n/100),render(){},
  save(next){ctx.data=next;ctx.personal=next;return true;},
  localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},
  walletStorageKey:u=>'wallet:'+u.email,checkSession:()=>session,crypto:{randomUUID:()=>String(++id)},confirm:()=>true,
  accountsKey:'accounts',readAccounts:()=>JSON.parse(values.get('accounts')||'[]'),
  derivePasswordHash:async(password)=>({salt:'new-salt',hash:password==='old-password'?'old-hash':'new-hash'}),
  hexToBytes:()=>[],hashesMatch:(a,b)=>a===b
 });
 values.set('accounts',JSON.stringify([user]));vm.runInContext(code,ctx);
 return {ctx,user,values,setSession:u=>{session=u;}};
}
test('budget form writes compatible month and category limits without dropping transactions',()=>{
 const {ctx}=harness();const page=ctx.renderBudgetWorkspace();
 byId(page,'workspace-budget-total').value='500';
 byId(page,'workspace-category-0').value='100';submit(page,'workspace-budget-form');
 assert.equal(ctx.data.limits['2026-12'],50000);assert.equal(ctx.data.categoryLimits['2026-12'].Food,10000);
 assert.equal(ctx.data.rows.length,1);assert.match(byId(page,'workspace-budget-status').textContent,/saved/i);
});
test('account form saves balances per user, blocks stale writes and records transfers',()=>{
 const {ctx,user,values}=harness();const page=ctx.renderAccountsWorkspace(user);
 const add=(name,amount)=>{byId(page,'wallet-name').value=name;byId(page,'wallet-balance').value=amount;submit(page,'wallet-form');};
 add('Main bank','100');add('Cash','20');
 byId(page,'wallet-from').value='1';byId(page,'wallet-to').value='2';byId(page,'wallet-transfer-amount').value='30';
 submit(page,'wallet-transfer-form');
 const stored=JSON.parse(values.get('wallet:'+user.email));
 assert.deepEqual(stored.accounts.map(a=>a.balance),[7000,5000]);assert.equal(stored.transfers.length,1);
 assert.match(byId(page,'wallet-status').textContent,/recorded/);
 values.set('wallet:'+user.email,JSON.stringify({...stored,transfers:[]}));
 add('New','30');assert.match(byId(page,'wallet-status').textContent,/changed in another tab/);
 assert.equal(JSON.parse(values.get('wallet:'+user.email)).accounts.length,2);
});
test('profile password update requires current password and preserves profile metadata',async()=>{
 const {ctx,user,values}=harness();const page=ctx.renderProfileWorkspace(user);const form=byId(page,'profile-password-form');
 byId(page,'profile-current-password').value='wrong-password';byId(page,'profile-new-password').value='new-password';byId(page,'profile-confirm-password').value='new-password';
 await form.onsubmit({preventDefault(){}});assert.match(byId(page,'profile-password-status').textContent,/incorrect/);
 byId(page,'profile-current-password').value='old-password';await form.onsubmit({preventDefault(){}});
 const saved=JSON.parse(values.get('accounts'))[0];
 assert.equal(saved.passwordHash,'new-hash');assert.equal(saved.fullName,user.fullName);
 assert.match(byId(page,'profile-password-status').textContent,/updated/);
});
