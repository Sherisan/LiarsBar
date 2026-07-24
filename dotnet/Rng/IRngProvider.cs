namespace LiarsBar.Api.Rng;

// The contract every RNG implementation must satisfy. The game engine ONLY
// talks to this interface, so a certified/hardware RNG can be dropped in later
// with no engine changes. Every draw is recorded for auditability.
public interface IRngProvider
{
    string Name { get; }
    bool Certified { get; }
    string? Seed { get; }
    IReadOnlyList<RngDraw> Audit { get; }

    double Float();
    int Int(int min, int max);          // inclusive both ends
    bool Chance(double p);
    T Pick<T>(IReadOnlyList<T> items);
    IList<T> Shuffle<T>(IList<T> items); // in-place Fisher–Yates

    object Describe();
}

public sealed record RngDraw(string Kind, object? Detail, object? Result, long At);
