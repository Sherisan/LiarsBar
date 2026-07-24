using System.Collections.Concurrent;
using LiarsBar.Api.Betting;
using LiarsBar.Api.Config;
using LiarsBar.Api.Game;
using LiarsBar.Api.Integration;
using LiarsBar.Api.Rng;
using Microsoft.Extensions.Options;

namespace LiarsBar.Api.Store;

// In-memory orchestration of matches and ladder sessions. Ties together the
// RNG provider, the engine, the wallet, settlement and outbound webhooks. A
// production deployment would back this with a database; the interface stays.
public sealed class GameStore
{
    private sealed class MatchRecord
    {
        public required MatchState State { get; init; }
        public required IRngProvider Rng { get; init; }
        public string ControllerId { get; init; } = "you";
        public WebhookTarget? Webhook { get; init; }
        public bool Settled { get; set; }
        public object? SettlementResult { get; set; }
    }

    private sealed class LadderSession
    {
        public required string Id { get; init; }
        public required IRngProvider Rng { get; init; }
        public required string AccountId { get; init; }
        public decimal Bet { get; init; }
        public int Level { get; set; } = -1;
        public string Status { get; set; } = "active"; // active | busted | cashed_out
        public decimal Payout { get; set; }
        public List<object> History { get; } = new();
    }

    private readonly ConcurrentDictionary<string, MatchRecord> _matches = new();
    private readonly ConcurrentDictionary<string, LadderSession> _ladders = new();

    private readonly RngFactory _rngFactory;
    private readonly GameEngine _engine;
    private readonly Wallet _wallet;
    private readonly Settlement _settlement;
    private readonly WebhookDispatcher _webhooks;
    private readonly GameOptions _opts;

    public GameStore(RngFactory rngFactory, GameEngine engine, Wallet wallet,
        Settlement settlement, WebhookDispatcher webhooks, IOptions<GameOptions> opts)
    {
        _rngFactory = rngFactory;
        _engine = engine;
        _wallet = wallet;
        _settlement = settlement;
        _webhooks = webhooks;
        _opts = opts.Value;
    }

    // ---- PvP match (the real Liar's Deck game) vs RNG-driven bots ----
    public object CreateMatch(string? controllerName, int bots, decimal buyIn, string? seed, WebhookTarget? webhook)
    {
        bots = Math.Clamp(bots, _opts.Game.MinPlayers - 1, _opts.Game.MaxPlayers - 1);

        var players = new List<(string, string, bool)> { ("you", controllerName ?? "You", false) };
        for (var i = 0; i < bots; i++) players.Add(($"bot{i + 1}", BotName(i), true));

        if (buyIn > 0)
            foreach (var p in players) _wallet.Debit(p.Item1, buyIn);

        var rng = _rngFactory.Create(seed);
        var state = _engine.CreateMatch(rng, players, buyIn);
        state.Pot = buyIn * players.Count;

        var rec = new MatchRecord { State = state, Rng = rng, Webhook = webhook };
        _matches[state.Id] = rec;

        var events = _engine.AdvanceBots(state, rng);
        AfterTurn(rec, events);

        return _engine.View(state, rec.ControllerId);
    }

    public object GetMatch(string id, string? viewerId)
    {
        var rec = Require(id);
        return _engine.View(rec.State, viewerId ?? rec.ControllerId);
    }

    public object ActOnMatch(string id, string playerId, GameAction action)
    {
        var rec = Require(id);
        var events = _engine.Act(rec.State, rec.Rng, playerId, action);
        events.AddRange(_engine.AdvanceBots(rec.State, rec.Rng));
        AfterTurn(rec, events);
        return _engine.View(rec.State, rec.ControllerId);
    }

    public object? MatchSettlement(string id) => Require(id).SettlementResult;

    public object MatchAudit(string id)
    {
        var rec = Require(id);
        return new { rng = rec.Rng.Describe(), draws = rec.Rng.Audit, log = rec.State.Log };
    }

    private void AfterTurn(MatchRecord rec, List<Dictionary<string, object?>> events)
    {
        if (rec.State.Status == "finished" && !rec.Settled)
        {
            rec.Settled = true;
            var ids = rec.State.Players.Select(p => p.Id).ToList();
            var settlement = _settlement.SettlePvp(rec.State.BuyIn, ids, rec.State.WinnerId);
            if (rec.State.BuyIn > 0 && rec.State.WinnerId is not null)
            {
                // prize is computed in settlement; recompute to credit winner.
                var prize = rec.State.BuyIn * ids.Count - Math.Round(rec.State.BuyIn * ids.Count * _opts.Betting.Rake, 2);
                _wallet.Credit(rec.State.WinnerId, prize);
            }
            rec.SettlementResult = settlement;
            var ev = new Dictionary<string, object?> { ["type"] = "settlement" };
            foreach (var prop in settlement.GetType().GetProperties()) ev[prop.Name] = prop.GetValue(settlement);
            events.Add(ev);
        }
        FireWebhooks(rec, events);
    }

    private static readonly HashSet<string> Notable = new()
        { "round_start", "challenge", "shoot", "eliminated", "match_end", "settlement" };

    private void FireWebhooks(MatchRecord rec, List<Dictionary<string, object?>> events)
    {
        foreach (var ev in events)
        {
            var type = ev.TryGetValue("type", out var t) ? t as string ?? "event" : "event";
            if (Notable.Contains(type))
                _webhooks.Dispatch(new { matchId = rec.State.Id, type, data = ev }, type, rec.Webhook);
        }
    }

    // ---- PvH ladder (demo RNG casino game) ----
    public object CreateLadder(string accountId, decimal bet, string? seed)
    {
        if (bet <= 0) throw new GameException("Bet must be positive.");
        _wallet.Debit(accountId, bet);
        var rng = _rngFactory.Create(seed);
        var s = new LadderSession
        {
            Id = "l_" + Guid.NewGuid().ToString("N")[..8],
            Rng = rng,
            AccountId = accountId,
            Bet = bet,
        };
        _ladders[s.Id] = s;
        return LadderView(s);
    }

    public object LadderAdvance(string id)
    {
        var s = RequireLadder(id);
        if (s.Status != "active") throw new GameException("Session is over.");

        if (!s.Rng.Chance(_settlement.SurviveProb))
        {
            s.Status = "busted";
            s.Payout = 0;
            s.History.Add(new { action = "advance", survived = false });
            return LadderView(s);
        }

        s.Level += 1;
        var step = _settlement.LadderStep(s.Level);
        s.History.Add(new { action = "advance", survived = true, level = step.Level, multiplier = step.Multiplier, surviveProb = step.SurviveProb });

        if (s.Level >= _settlement.Multipliers.Length - 1) return CashOut(id);
        return LadderView(s);
    }

    public object CashOut(string id)
    {
        var s = RequireLadder(id);
        if (s.Status != "active") throw new GameException("Session is over.");
        if (s.Level < 0) throw new GameException("Advance at least one round before cashing out.");
        var (_, multiplier, _) = _settlement.LadderStep(s.Level);
        s.Payout = Math.Round(s.Bet * multiplier, 2);
        s.Status = "cashed_out";
        _wallet.Credit(s.AccountId, s.Payout);
        s.History.Add(new { action = "cash_out", multiplier, payout = s.Payout });
        return LadderView(s);
    }

    private object LadderView(LadderSession s)
    {
        var step = s.Level >= 0 ? _settlement.LadderStep(s.Level) : (Level: -1, Multiplier: 0m, SurviveProb: _settlement.SurviveProb);
        var hasNext = s.Level + 1 < _settlement.Multipliers.Length;
        var next = hasNext ? _settlement.LadderStep(s.Level + 1) : default;
        return new
        {
            id = s.Id,
            status = s.Status,
            bet = s.Bet,
            currency = _opts.Betting.Currency,
            level = s.Level,
            multiplier = step.Multiplier,
            nextLevel = hasNext ? (object)new { level = next.Level, multiplier = next.Multiplier, surviveProb = next.SurviveProb } : null,
            surviveProb = _settlement.SurviveProb,
            rtpIfCashNow = s.Level >= 0 ? (double?)_settlement.LadderRtp(s.Level) : null,
            payout = s.Payout,
            balance = _wallet.GetBalance(s.AccountId),
            history = s.History,
        };
    }

    private MatchRecord Require(string id) =>
        _matches.TryGetValue(id, out var r) ? r : throw new GameException("Match not found.", 404);

    private LadderSession RequireLadder(string id) =>
        _ladders.TryGetValue(id, out var s) ? s : throw new GameException("Ladder session not found.", 404);

    private static string BotName(int i) =>
        i < 5 ? new[] { "Vince", "Marla", "Knox", "Dice", "Sly" }[i] : $"Bot {i + 1}";
}
