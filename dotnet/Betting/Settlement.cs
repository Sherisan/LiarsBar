using LiarsBar.Api.Config;
using Microsoft.Extensions.Options;

namespace LiarsBar.Api.Betting;

// Betting math, separate from game logic so the economic model can be tuned or
// audited independently.
public sealed class Settlement
{
    private readonly GameOptions.BettingConfig _cfg;
    public Settlement(IOptions<GameOptions> opts) => _cfg = opts.Value.Betting;

    public double SurviveProb => _cfg.LadderSurviveProb;
    public decimal[] Multipliers => _cfg.LadderMultipliers;

    // PvP: every seat buys in, operator takes a rake, winner takes the rest.
    public object SettlePvp(decimal buyIn, IReadOnlyList<string> playerIds, string? winnerId)
    {
        var pot = buyIn * playerIds.Count;
        var commission = Math.Round(pot * _cfg.Rake, 2);
        var prize = Math.Round(pot - commission, 2);
        return new
        {
            currency = _cfg.Currency,
            buyIn,
            seats = playerIds.Count,
            pot,
            rake = _cfg.Rake,
            commission,
            prize,
            winnerId,
            payouts = winnerId is null
                ? Array.Empty<object>()
                : new object[] { new { accountId = winnerId, amount = prize } },
        };
    }

    // PvH ladder: multiplier after surviving (level+1) rounds.
    public (int Level, decimal Multiplier, double SurviveProb) LadderStep(int level)
    {
        var m = _cfg.LadderMultipliers[Math.Min(level, _cfg.LadderMultipliers.Length - 1)];
        return (level, m, _cfg.LadderSurviveProb);
    }

    // Theoretical RTP of cashing out at a target level — surfaces the house edge.
    public double LadderRtp(int targetLevel)
    {
        var t = Math.Min(targetLevel, _cfg.LadderMultipliers.Length - 1);
        var pReach = Math.Pow(_cfg.LadderSurviveProb, t + 1);
        return Math.Round(pReach * (double)_cfg.LadderMultipliers[t], 4);
    }
}
