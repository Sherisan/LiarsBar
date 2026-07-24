namespace LiarsBar.Api.Game;

// Mutable match state (held in memory by the store). Events are emitted as
// loosely-typed dictionaries so the JSON shape matches the Node implementation
// exactly and the same frontend works against either backend.

public sealed class PlayerState
{
    public required string Id { get; init; }
    public required string Name { get; init; }
    public bool IsBot { get; init; }
    public bool Alive { get; set; } = true;
    public List<string> Hand { get; set; } = new();
    public required Revolver Revolver { get; init; }
    public int? EliminatedAt { get; set; }
}

public sealed class LastPlay
{
    public int PlayerIndex { get; init; }
    public required List<string> Cards { get; init; }
    public int Count => Cards.Count;
    public required string ClaimRank { get; init; }
}

public sealed class MatchState
{
    public required string Id { get; init; }
    public string? Seed { get; init; }
    public string Status { get; set; } = "active"; // "active" | "finished"
    public int Round { get; set; }
    public string? TableRank { get; set; }
    public int TurnIndex { get; set; }
    public LastPlay? LastPlay { get; set; }
    public required List<PlayerState> Players { get; init; }
    public string? WinnerId { get; set; }
    public decimal BuyIn { get; init; }
    public decimal Pot { get; set; }
    public List<Dictionary<string, object?>> Log { get; } = new();
}

// Player action submitted to the engine.
public sealed class GameAction
{
    public string Type { get; set; } = "";        // "play" | "challenge"
    public int[]? CardIndices { get; set; }
}

// Thrown for client errors (mapped to HTTP 400/404 by the API layer).
public sealed class GameException : Exception
{
    public int StatusCode { get; }
    public GameException(string message, int statusCode = 400) : base(message) => StatusCode = statusCode;
}
