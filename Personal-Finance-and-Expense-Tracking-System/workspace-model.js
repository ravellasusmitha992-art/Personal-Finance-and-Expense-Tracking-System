'use strict';
const WorkspaceModel = (() => {
  const types = ['Bank', 'Cash', 'Digital wallet', 'Other'];
  const max = 99999999900;
  const amountValid = n => Number.isSafeInteger(n) && n >= 0 && n <= max;
  const cleanName = name => typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 60;
  function validWallet(state) {
    if (!state || !Array.isArray(state.accounts) || !Array.isArray(state.transfers) || state.accounts.length > 100 || state.transfers.length > 1000) return false;
    const ids = new Set();
    for (const a of state.accounts) {
      if (!a || typeof a.id !== 'string' || !a.id || ids.has(a.id) || !cleanName(a.name) || !types.includes(a.type) || !amountValid(a.balance)) return false;
      ids.add(a.id);
    }
    return state.transfers.every(t => t && cleanName(t.from) && cleanName(t.to) && amountValid(t.amount) && t.amount > 0 && typeof t.date === 'string' && !Number.isNaN(Date.parse(t.date)));
  }
  function upsert(state, account) {
    const next = { ...state, accounts: state.accounts.filter(a => a.id !== account.id).concat({...account, name: account.name.trim()}) };
    if (!validWallet(next)) throw Error('Enter a valid account name, type and balance (maximum 100 accounts).');
    if (next.accounts.some(a => a.id !== account.id && a.name.toLowerCase() === account.name.trim().toLowerCase())) throw Error('An account with that name already exists.');
    return next;
  }
  function transfer(state, fromId, toId, amount, date = new Date().toISOString()) {
    if (!validWallet(state)) throw Error('Stored balances are invalid.');
    const from = state.accounts.find(a => a.id === fromId), to = state.accounts.find(a => a.id === toId);
    if (!from || !to || fromId === toId) throw Error('Choose two different accounts.');
    if (!amountValid(amount) || amount <= 0) throw Error('Enter a positive transfer amount.');
    if (amount > from.balance) throw Error('Insufficient balance in the source account.');
    if (!amountValid(to.balance + amount)) throw Error('Destination balance would exceed the supported limit.');
    const next = { accounts: state.accounts.map(a => ({...a, balance: a.balance + (a.id === fromId ? -amount : a.id === toId ? amount : 0)})),
      transfers: [{from:from.name,to:to.name,amount,date}, ...state.transfers].slice(0,1000) };
    if (!validWallet(next)) throw Error('Invalid transfer.');
    return next;
  }
  function budgetSummary(rows, month, categories, limits) {
    return categories.map(name => {
      const spent = rows.filter(r=>r.type==='Expense' && r.group===name && r.date.startsWith(month)).reduce((sum,r)=>sum+r.value,0);
      const limit = limits[name] || 0;
      return {name, spent, limit, remaining:limit-spent};
    });
  }
  return {types, validWallet, upsert, transfer, budgetSummary};
})();
if (typeof module !== 'undefined') module.exports = WorkspaceModel;
