using System.Collections.Concurrent;
using LiarsBar.Api.Config;
using LiarsBar.Api.Game;
using Microsoft.Extensions.Options;

namespace LiarsBar.Api.Betting;

// In-memory demo wallet keyed by account id. Replace with the host platform's
// ledger to integrate real balances — only Debit/Credit need to exist.
public sealed class Wallet
{
    private readonly ConcurrentDictionary<string, decimal> _balances = new();
    private readonly decimal _starting;

    public Wallet(IOptions<GameOptions> opts) => _starting = opts.Value.Betting.DemoStartingBalance;

    public decimal GetBalance(string accountId) => _balances.GetOrAdd(accountId, _starting);

    public decimal Debit(string accountId, decimal amount)
    {
        if (amount < 0) throw new GameException("Amount must be positive.");
        var bal = GetBalance(accountId);
        if (bal < amount) throw new GameException("Insufficient balance.");
        return _balances[accountId] = bal - amount;
    }

    public decimal Credit(string accountId, decimal amount)
    {
        if (amount < 0) throw new GameException("Amount must be positive.");
        return _balances[accountId] = GetBalance(accountId) + amount;
    }

    public decimal Reset(string accountId, decimal? amount = null)
        => _balances[accountId] = amount ?? _starting;
}
