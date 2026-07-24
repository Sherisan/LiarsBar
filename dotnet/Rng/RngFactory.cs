using LiarsBar.Api.Config;
using Microsoft.Extensions.Options;

namespace LiarsBar.Api.Rng;

// Creates a fresh RNG instance per match (independent, auditable stream).
//
// To plug in a real/certified RNG later:
//   1. Implement IRngProvider (extend RngProviderBase) sourcing Next() from your
//      certified service.
//   2. Add a branch here under a new provider key, e.g. "certified".
//   3. Set Rng:Provider=certified in config. No engine/API changes required.
public sealed class RngFactory
{
    private readonly GameOptions _opts;
    public RngFactory(IOptions<GameOptions> opts) => _opts = opts.Value;

    public IRngProvider Create(string? seed = null) => _opts.Rng.Provider switch
    {
        "demo" => new DemoRng(string.IsNullOrEmpty(seed) ? NullIfEmpty(_opts.Rng.Seed) : seed),
        // "certified" => new CertifiedRng(...),   // <-- add later
        _ => throw new InvalidOperationException($"Unknown RNG provider \"{_opts.Rng.Provider}\". Available: demo"),
    };

    public object Info() => new
    {
        active = _opts.Rng.Provider,
        available = new[] { "demo" },
        certified = _opts.Rng.Provider != "demo",
    };

    private static string? NullIfEmpty(string s) => string.IsNullOrEmpty(s) ? null : s;
}
