using System.Text.Json;
using LiarsBar.Api.Betting;
using LiarsBar.Api.Config;
using LiarsBar.Api.Game;
using LiarsBar.Api.Integration;
using LiarsBar.Api.Rng;
using LiarsBar.Api.Store;

var builder = WebApplication.CreateBuilder(args);

// --- Configuration ---------------------------------------------------------
// Bind the "LiarsBar" section (appsettings.json) AND allow env overrides like
// LiarsBar__Rng__Provider=certified or LiarsBar__Betting__Rake=0.1.
builder.Services.Configure<GameOptions>(builder.Configuration.GetSection("LiarsBar"));

// --- Services (DI) ---------------------------------------------------------
builder.Services.AddSingleton<RngFactory>();
builder.Services.AddSingleton<GameEngine>();
builder.Services.AddSingleton<Wallet>();
builder.Services.AddSingleton<Settlement>();
builder.Services.AddSingleton<GameStore>();
builder.Services.AddHttpClient<WebhookDispatcher>();
builder.Services.AddSingleton(sp => sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<GameOptions>>().Value);

builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
var opts = app.Services.GetRequiredService<GameOptions>();

// --- Pipeline --------------------------------------------------------------
app.UseCors();

// Clean JSON errors for GameException (400/404); 500 for everything else.
app.Use(async (ctx, next) =>
{
    try { await next(); }
    catch (GameException ex)
    {
        ctx.Response.StatusCode = ex.StatusCode;
        await ctx.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Unhandled error");
        ctx.Response.StatusCode = 500;
        await ctx.Response.WriteAsJsonAsync(new { error = "Server error" });
    }
});

app.UseMiddleware<ApiKeyMiddleware>();

app.UseDefaultFiles();
app.UseStaticFiles();

// --- API endpoints (same contract as the Node implementation) --------------
var rngFactory = app.Services.GetRequiredService<RngFactory>();
var settlement = app.Services.GetRequiredService<Settlement>();
var wallet = app.Services.GetRequiredService<Wallet>();
var store = app.Services.GetRequiredService<GameStore>();

var api = app.MapGroup("/api");

api.MapGet("/health", () => Results.Ok(new
{
    status = "ok",
    rng = rngFactory.Info(),
    authEnabled = ApiKeyMiddleware.AuthEnabled(opts),
}));

api.MapGet("/info", () => Results.Ok(new
{
    game = "Liar's Deck",
    rng = rngFactory.Info(),
    currency = opts.Betting.Currency,
    rake = opts.Betting.Rake,
    players = new { min = opts.Game.MinPlayers, max = opts.Game.MaxPlayers },
    ladder = new
    {
        surviveProb = settlement.SurviveProb,
        multipliers = settlement.Multipliers,
        rtpByLevel = settlement.Multipliers.Select((_, i) => settlement.LadderRtp(i)).ToArray(),
    },
}));

api.MapGet("/wallet/{account}", (string account) => Results.Ok(new
{
    account,
    balance = wallet.GetBalance(account),
    currency = opts.Betting.Currency,
}));

api.MapPost("/wallet/{account}/reset", (string account, WalletResetRequest? body) => Results.Ok(new
{
    account,
    balance = wallet.Reset(account, body?.Amount),
}));

// --- PvP matches ---
api.MapPost("/matches", (CreateMatchRequest? body) =>
{
    var b = body ?? new CreateMatchRequest();
    WebhookTarget? hook = string.IsNullOrEmpty(b.WebhookUrl) ? null : new WebhookTarget(b.WebhookUrl, b.WebhookSecret);
    var view = store.CreateMatch(b.Name, b.Bots ?? 2, b.BuyIn ?? 0, b.Seed, hook);
    return Results.Json(view, statusCode: StatusCodes.Status201Created);
});

api.MapGet("/matches/{id}", (string id, string? viewer) => Results.Ok(store.GetMatch(id, viewer)));

api.MapPost("/matches/{id}/act", (string id, ActRequest? body) =>
{
    var b = body ?? new ActRequest();
    var action = b.Action ?? new GameAction { Type = b.Type ?? "", CardIndices = b.CardIndices };
    return Results.Ok(store.ActOnMatch(id, b.PlayerId ?? "you", action));
});

api.MapGet("/matches/{id}/settlement", (string id) =>
    Results.Ok(store.MatchSettlement(id) ?? (object)new { settled = false }));

api.MapGet("/matches/{id}/audit", (string id) => Results.Ok(store.MatchAudit(id)));

// --- PvH ladder ---
api.MapPost("/ladder", (LadderCreateRequest? body) =>
{
    var b = body ?? new LadderCreateRequest();
    return Results.Created("/api/ladder", store.CreateLadder(b.Account ?? "you", b.Bet ?? 10m, b.Seed));
});

api.MapPost("/ladder/{id}/advance", (string id) => Results.Ok(store.LadderAdvance(id)));
api.MapPost("/ladder/{id}/cashout", (string id) => Results.Ok(store.CashOut(id)));

// --- Banner ---
app.Logger.LogInformation("Liar's Bar API — RNG: {Rng}{Note}; Auth: {Auth}",
    opts.Rng.Provider,
    opts.Rng.Provider == "demo" ? " (DEMO — not for real-money play)" : "",
    ApiKeyMiddleware.AuthEnabled(opts) ? "API key required" : "open (demo)");

app.Run();

// --- Request DTOs ----------------------------------------------------------
public sealed record CreateMatchRequest
{
    public string? Name { get; init; }
    public int? Bots { get; init; }
    public decimal? BuyIn { get; init; }
    public string? Seed { get; init; }
    public string? WebhookUrl { get; init; }
    public string? WebhookSecret { get; init; }
}

public sealed record ActRequest
{
    public string? PlayerId { get; init; }
    public GameAction? Action { get; init; }
    // Flat fallbacks (so { "type":"challenge" } also works).
    public string? Type { get; init; }
    public int[]? CardIndices { get; init; }
}

public sealed record LadderCreateRequest
{
    public string? Account { get; init; }
    public decimal? Bet { get; init; }
    public string? Seed { get; init; }
}

public sealed record WalletResetRequest
{
    public decimal? Amount { get; init; }
}
