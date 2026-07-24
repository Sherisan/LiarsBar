using LiarsBar.Api.Config;
using LiarsBar.Api.Rng;

namespace LiarsBar.Api.Game;

// Liar's Deck engine — a turn-based state machine. All randomness flows through
// the injected IRngProvider, so a match is reproducible from its seed and every
// draw is auditable. Transport-agnostic: the API layer calls Act/View only.
public sealed class GameEngine
{
    private readonly GameOptions.GameConfig _cfg;
    public GameEngine(GameOptions opts) => _cfg = opts.Game;

    public MatchState CreateMatch(IRngProvider rng, IEnumerable<(string Id, string Name, bool IsBot)> players, decimal buyIn = 0)
    {
        var ps = players.Select((p, i) => new PlayerState
        {
            Id = p.Id,
            Name = string.IsNullOrEmpty(p.Name) ? $"Player {i + 1}" : p.Name,
            IsBot = p.IsBot,
            Revolver = Revolver.New(rng, _cfg.RouletteChambers),
        }).ToList();

        var state = new MatchState
        {
            Id = "m_" + Guid.NewGuid().ToString("N")[..8],
            Seed = rng.Seed,
            Players = ps,
            BuyIn = buyIn,
        };

        StartRound(state, rng);
        return state;
    }

    private static List<int> AliveIndices(MatchState s)
    {
        var r = new List<int>();
        for (var i = 0; i < s.Players.Count; i++) if (s.Players[i].Alive) r.Add(i);
        return r;
    }

    private static int NextAlive(MatchState s, int fromIndex)
    {
        var n = s.Players.Count;
        for (var step = 1; step <= n; step++)
        {
            var idx = (fromIndex + step) % n;
            if (s.Players[idx].Alive) return idx;
        }
        return fromIndex;
    }

    public void StartRound(MatchState s, IRngProvider rng, int? startIndex = null)
    {
        s.Round += 1;
        s.TableRank = rng.Pick(Cards.Ranks);
        s.LastPlay = null;

        var deck = rng.Shuffle(Cards.BuildDeck());
        foreach (var p in s.Players) p.Hand = new List<string>();
        var living = AliveIndices(s);
        for (var n = 0; n < _cfg.HandSize; n++)
            foreach (var idx in living)
                if (deck.Count > 0) { s.Players[idx].Hand.Add(deck[^1]); deck.RemoveAt(deck.Count - 1); }

        s.TurnIndex = startIndex is int si && s.Players[si].Alive ? si : living[0];

        s.Log.Add(Ev("round_start",
            ("round", s.Round), ("tableRank", s.TableRank), ("startingPlayer", s.Players[s.TurnIndex].Id)));
    }

    public List<string> LegalActions(MatchState s)
    {
        if (s.Status != "active") return new();
        var p = s.Players[s.TurnIndex];
        var actions = new List<string>();
        if (p.Hand.Count > 0) actions.Add("play");
        if (s.LastPlay is not null && s.LastPlay.PlayerIndex != s.TurnIndex) actions.Add("challenge");
        if (actions.Count == 0 && s.LastPlay is not null) actions.Add("challenge"); // forced
        return actions;
    }

    public List<Dictionary<string, object?>> Act(MatchState s, IRngProvider rng, string playerId, GameAction action)
    {
        if (s.Status != "active") throw new GameException("Match is already finished.");
        var idx = s.Players.FindIndex(p => p.Id == playerId);
        if (idx < 0) throw new GameException("Unknown player.");
        if (idx != s.TurnIndex) throw new GameException("It is not your turn.");

        var legal = LegalActions(s);
        if (!legal.Contains(action.Type))
            throw new GameException($"Illegal action \"{action.Type}\". Legal: {(legal.Count > 0 ? string.Join(", ", legal) : "none")}.");

        return action.Type switch
        {
            "play" => DoPlay(s, idx, action),
            "challenge" => DoChallenge(s, rng, idx),
            _ => throw new GameException("Unknown action type."),
        };
    }

    private static List<Dictionary<string, object?>> DoPlay(MatchState s, int idx, GameAction action)
    {
        var player = s.Players[idx];
        var indices = action.CardIndices ?? Array.Empty<int>();
        if (indices.Length < 1 || indices.Length > 3) throw new GameException("You must play between 1 and 3 cards.");
        if (indices.Distinct().Count() != indices.Length) throw new GameException("Duplicate card indices.");
        foreach (var i in indices)
            if (i < 0 || i >= player.Hand.Count) throw new GameException($"Card index {i} out of range.");

        // Remove chosen cards (claim is implicitly the table rank).
        var cards = indices.Select(i => player.Hand[i]).ToList();
        foreach (var i in indices.OrderByDescending(x => x)) player.Hand.RemoveAt(i);

        s.LastPlay = new LastPlay { PlayerIndex = idx, Cards = cards, ClaimRank = s.TableRank! };
        var ev = Ev("play",
            ("playerId", player.Id), ("count", cards.Count), ("claimRank", s.TableRank), ("remaining", player.Hand.Count));
        s.Log.Add(ev);

        s.TurnIndex = NextAlive(s, idx);
        return new() { ev };
    }

    private List<Dictionary<string, object?>> DoChallenge(MatchState s, IRngProvider rng, int challengerIdx)
    {
        var lp = s.LastPlay!;
        var challenger = s.Players[challengerIdx];
        var accused = s.Players[lp.PlayerIndex];

        var truthful = lp.Cards.All(c => Cards.Satisfies(c, lp.ClaimRank));
        var events = new List<Dictionary<string, object?>>
        {
            Ev("challenge", ("challengerId", challenger.Id), ("accusedId", accused.Id)),
            Ev("reveal", ("accusedId", accused.Id), ("cards", lp.Cards), ("claimRank", lp.ClaimRank), ("truthful", truthful)),
        };

        // Liar shoots if it was a bluff; otherwise the challenger shoots.
        var shooterIdx = truthful ? challengerIdx : lp.PlayerIndex;
        var shooter = s.Players[shooterIdx];
        var (fired, chance) = shooter.Revolver.Pull();

        events.Add(Ev("shoot",
            ("shooterId", shooter.Id),
            ("reason", truthful ? "false_accusation" : "caught_bluffing"),
            ("chance", Math.Round(chance, 4)),
            ("pulls", shooter.Revolver.Pulls),
            ("fired", fired)));
        s.Log.AddRange(events);

        if (fired)
        {
            shooter.Alive = false;
            shooter.EliminatedAt = s.Round;
            var elim = Ev("eliminated", ("playerId", shooter.Id));
            events.Add(elim);
            s.Log.Add(elim);
        }

        var survivors = AliveIndices(s);
        if (survivors.Count <= 1)
        {
            s.Status = "finished";
            s.WinnerId = survivors.Count == 1 ? s.Players[survivors[0]].Id : null;
            var end = Ev("match_end", ("winnerId", s.WinnerId));
            events.Add(end);
            s.Log.Add(end);
            return events;
        }

        var roundEnd = Ev("round_end", ("round", s.Round));
        events.Add(roundEnd);
        s.Log.Add(roundEnd);

        var nextStarter = shooter.Alive ? shooterIdx : NextAlive(s, shooterIdx);
        StartRound(s, rng, nextStarter);
        return events;
    }

    // --- Bots: RNG-driven heuristic opponents -----------------------------
    public GameAction BotAction(MatchState s, IRngProvider rng)
    {
        var idx = s.TurnIndex;
        var bot = s.Players[idx];
        var legal = LegalActions(s);

        if (!legal.Contains("play")) return new GameAction { Type = "challenge" };

        if (legal.Contains("challenge"))
        {
            var lp = s.LastPlay!;
            var myMatches = bot.Hand.Count(c => Cards.Satisfies(c, s.TableRank!));
            var suspicion = 0.18 + 0.12 * (lp.Count - 1) + 0.05 * Math.Max(0, myMatches - 1);
            suspicion -= 0.04 * bot.Revolver.Pulls;
            suspicion = Math.Clamp(suspicion, 0.04, 0.85);
            if (rng.Chance(suspicion)) return new GameAction { Type = "challenge" };
        }

        // Play: prefer truthful cards, bluff when short on matches.
        var matchIdx = new List<int>();
        var offIdx = new List<int>();
        for (var i = 0; i < bot.Hand.Count; i++)
            (Cards.Satisfies(bot.Hand[i], s.TableRank!) ? matchIdx : offIdx).Add(i);

        var pool = matchIdx.Count > 0 ? matchIdx : offIdx;
        if (matchIdx.Count > 0 && offIdx.Count > 0 && rng.Chance(0.2)) pool = offIdx;

        var maxPlay = Math.Min(3, pool.Count);
        var count = rng.Int(1, maxPlay);
        var shuffled = rng.Shuffle(new List<int>(pool));
        var cardIndices = shuffled.Take(count).ToArray();
        return new GameAction { Type = "play", CardIndices = cardIndices };
    }

    public List<Dictionary<string, object?>> AdvanceBots(MatchState s, IRngProvider rng, int max = 200)
    {
        var events = new List<Dictionary<string, object?>>();
        var guard = 0;
        while (s.Status == "active" && s.Players[s.TurnIndex].IsBot && guard++ < max)
        {
            var action = BotAction(s, rng);
            events.AddRange(Act(s, rng, s.Players[s.TurnIndex].Id, action));
        }
        return events;
    }

    // --- Views: redacted state for a viewer -------------------------------
    public object View(MatchState s, string? viewerId = null)
    {
        return new
        {
            id = s.Id,
            status = s.Status,
            round = s.Round,
            tableRank = s.TableRank,
            turnPlayerId = s.Status == "active" ? s.Players[s.TurnIndex].Id : null,
            legalActions = s.Status == "active" ? LegalActions(s) : new List<string>(),
            winnerId = s.WinnerId,
            pot = s.Pot,
            buyIn = s.BuyIn,
            lastPlay = s.LastPlay is null ? null : (object)new
            {
                playerId = s.Players[s.LastPlay.PlayerIndex].Id,
                count = s.LastPlay.Count,
                claimRank = s.LastPlay.ClaimRank,
            },
            players = s.Players.Select(p => new
            {
                id = p.Id,
                name = p.Name,
                isBot = p.IsBot,
                alive = p.Alive,
                cardCount = p.Hand.Count,
                pulls = p.Revolver.Pulls,
                hand = viewerId != null && p.Id == viewerId ? p.Hand : null,
            }),
            recent = s.Log.Skip(Math.Max(0, s.Log.Count - 12)).ToList(),
        };
    }

    private static Dictionary<string, object?> Ev(string type, params (string Key, object? Value)[] fields)
    {
        var d = new Dictionary<string, object?> { ["type"] = type };
        foreach (var (k, v) in fields) d[k] = v;
        return d;
    }
}
