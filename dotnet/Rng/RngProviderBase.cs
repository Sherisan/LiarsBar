namespace LiarsBar.Api.Rng;

// Shared plumbing: derives every higher-level operation from a single Next()
// float source and records each draw to the audit log. Subclasses implement Next().
public abstract class RngProviderBase : IRngProvider
{
    private readonly List<RngDraw> _audit = new();

    protected RngProviderBase(string name, bool certified, string? seed)
    {
        Name = name;
        Certified = certified;
        Seed = seed;
    }

    public string Name { get; }
    public bool Certified { get; }
    public string? Seed { get; }
    public IReadOnlyList<RngDraw> Audit => _audit;

    // [0,1). Subclasses must implement.
    protected abstract double Next();

    private void Log(string kind, object? detail, object? result)
        => _audit.Add(new RngDraw(kind, detail, result, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()));

    public double Float()
    {
        var r = Next();
        Log("float", null, r);
        return r;
    }

    public int Int(int min, int max)
    {
        var r = min + (int)Math.Floor(Next() * (max - min + 1));
        Log("int", new { min, max }, r);
        return r;
    }

    public bool Chance(double p)
    {
        var r = Next() < p;
        Log("chance", new { p }, r);
        return r;
    }

    public T Pick<T>(IReadOnlyList<T> items)
    {
        var idx = (int)Math.Floor(Next() * items.Count);
        Log("pick", new { size = items.Count }, idx);
        return items[idx];
    }

    public IList<T> Shuffle<T>(IList<T> items)
    {
        var swaps = new List<int[]>();
        for (var i = items.Count - 1; i > 0; i--)
        {
            var j = (int)Math.Floor(Next() * (i + 1));
            (items[i], items[j]) = (items[j], items[i]);
            swaps.Add(new[] { i, j });
        }
        Log("shuffle", new { size = items.Count }, swaps);
        return items;
    }

    public object Describe() => new
    {
        name = Name,
        certified = Certified,
        seed = Seed,
        draws = _audit.Count,
    };
}
