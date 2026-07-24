import { config } from '../config.js';

// In-memory demo wallets keyed by account id. A real integration would replace
// this with the host platform's ledger (debit on buy-in, credit on payout) —
// the settlement layer only needs debit()/credit() to exist.

const balances = new Map();

export function getBalance(accountId) {
  if (!balances.has(accountId)) balances.set(accountId, config.betting.demoStartingBalance);
  return balances.get(accountId);
}

export function debit(accountId, amount) {
  const bal = getBalance(accountId);
  if (amount < 0) throw err('Amount must be positive.');
  if (bal < amount) throw err('Insufficient balance.');
  balances.set(accountId, bal - amount);
  return balances.get(accountId);
}

export function credit(accountId, amount) {
  if (amount < 0) throw err('Amount must be positive.');
  balances.set(accountId, getBalance(accountId) + amount);
  return balances.get(accountId);
}

export function resetWallet(accountId, amount = config.betting.demoStartingBalance) {
  balances.set(accountId, amount);
  return amount;
}

function err(message) {
  const e = new Error(message);
  e.statusCode = 400;
  return e;
}

export default { getBalance, debit, credit, resetWallet };
