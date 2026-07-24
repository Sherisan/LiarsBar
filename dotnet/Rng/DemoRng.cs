namespace LiarsBar.Api.Rng;

// Deterministic, seeded PRNG (mulberry32) for development and demos — the exact
// same algorithm as the Node implementation, so a given seed reproduces results
// across both stacks.
//
// NOT cryptographically secure and NOT certified. Replace with a certified
// provider before any real-money operation (see RngFactory).
public sealed class DemoRng : RngProviderBase
{
    private uint _state;

    public DemoRng(string? seed)
        : base("demo-mulberry32", certified: false,
               seed: string.IsNullOrEmpty(seed) ? $"demo-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}-{Guid.NewGuid():N}" : seed)
    {
        _state = HashSeed(Seed!);
    }

    // xmur3: string -> 32-bit seed
    private static uint HashSeed(string str)
    {
        uint h = 1779033703u ^ (uint)str.Length;
        foreach (var ch in str)
        {
            h = Mul(h ^ ch, 3432918353u);
            h = (h << 13) | (h >> 19);
        }
        h = Mul(h ^ (h >> 16), 2246822507u);
        h = Mul(h ^ (h >> 13), 3266489909u);
        h ^= h >> 16;
        return h;
    }

    protected override double Next()
    {
        // mulberry32
        _state += 0x6d2b79f5u;
        uint t = _state;
        t = Mul(t ^ (t >> 15), t | 1u);
        t ^= t + Mul(t ^ (t >> 7), t | 61u);
        return ((t ^ (t >> 14)) & 0xffffffffu) / 4294967296.0;
    }

    private static uint Mul(uint a, uint b) => unchecked(a * b); // emulate Math.imul
}
