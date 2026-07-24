using LiarsBar.Api.Rng;

namespace LiarsBar.Api.Game;

// Russian-roulette revolver. The cylinder is NOT re-randomised between pulls,
// so the conditional chance of firing rises with each pull — matching the game.
public sealed class Revolver
{
    public int Chambers { get; init; }
    public int BulletPos { get; init; } // 0-indexed live chamber
    public int Pulls { get; set; }

    public static Revolver New(IRngProvider rng, int chambers) => new()
    {
        Chambers = chambers,
        BulletPos = rng.Int(0, chambers - 1),
        Pulls = 0,
    };

    // Returns (fired, chance) where chance is the probability of THIS pull firing
    // given prior survivals (for UI/odds display).
    public (bool Fired, double Chance) Pull()
    {
        var remaining = Chambers - Pulls;
        var chance = remaining > 0 ? 1.0 / remaining : 1.0;
        var fired = Pulls == BulletPos;
        Pulls += 1;
        return (fired, chance);
    }
}
