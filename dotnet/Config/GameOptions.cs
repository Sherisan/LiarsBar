namespace LiarsBar.Api.Config;

// Strongly-typed configuration, bound from appsettings.json / environment.
// Mirrors the env-driven config of the Node implementation.
public sealed class GameOptions
{
    public RngConfig Rng { get; set; } = new();
    public GameConfig Game { get; set; } = new();
    public BettingConfig Betting { get; set; } = new();
    public IntegrationConfig Integration { get; set; } = new();

    public sealed class RngConfig
    {
        // "demo" = deterministic, seeded, auditable PRNG (NOT for real-money play).
        public string Provider { get; set; } = "demo";
        // Optional fixed seed for reproducible demos. Empty = fresh seed per match.
        public string Seed { get; set; } = "";
    }

    public sealed class GameConfig
    {
        public int HandSize { get; set; } = 5;
        public int MinPlayers { get; set; } = 2;
        public int MaxPlayers { get; set; } = 4;
        public int RouletteChambers { get; set; } = 6;
    }

    public sealed class BettingConfig
    {
        public string Currency { get; set; } = "CR";
        // Operator commission on PvP pots (0.05 = 5%).
        public decimal Rake { get; set; } = 0.05m;
        public decimal DemoStartingBalance { get; set; } = 1000m;
        // PvH ladder: per-round survive probability and multiplier schedule.
        // Defaults follow mult[k] = (1-edge)*(1/p)^(k+1) with p=0.78, edge=0.05,
        // giving a constant ~95% RTP at every cash-out decision.
        public double LadderSurviveProb { get; set; } = 0.78;
        public decimal[] LadderMultipliers { get; set; } = { 1.22m, 1.56m, 2.00m, 2.57m, 3.29m };
    }

    public sealed class IntegrationConfig
    {
        // Comma-separated keys allowed to call /api/*. Empty = auth disabled (demo).
        public string[] ApiKeys { get; set; } = Array.Empty<string>();
        public string WebhookUrl { get; set; } = "";
        public string WebhookSecret { get; set; } = "demo-webhook-secret";
    }
}
