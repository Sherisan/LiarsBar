using System.Text.Json;
using LiarsBar.Api.Config;
using Microsoft.Extensions.Options;

namespace LiarsBar.Api.Integration;

// Gates /api/* when API keys are configured. Empty list = open (demo mode).
// Callers present a key via "x-api-key" or "Authorization: Bearer <key>".
public sealed class ApiKeyMiddleware
{
    private readonly RequestDelegate _next;
    private readonly HashSet<string> _keys;

    public ApiKeyMiddleware(RequestDelegate next, IOptions<GameOptions> opts)
    {
        _next = next;
        _keys = new HashSet<string>(opts.Value.Integration.ApiKeys);
    }

    public static bool AuthEnabled(GameOptions opts) => opts.Integration.ApiKeys.Length > 0;

    public async Task Invoke(HttpContext ctx)
    {
        var path = ctx.Request.Path.Value ?? "";
        if (_keys.Count == 0 || !path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
        {
            await _next(ctx);
            return;
        }

        var header = ctx.Request.Headers["x-api-key"].FirstOrDefault() ?? "";
        var bearer = (ctx.Request.Headers.Authorization.FirstOrDefault() ?? "")
            .Replace("Bearer ", "", StringComparison.OrdinalIgnoreCase).Trim();
        var key = !string.IsNullOrEmpty(header) ? header : bearer;

        if (_keys.Contains(key))
        {
            await _next(ctx);
            return;
        }

        ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
        ctx.Response.ContentType = "application/json";
        await ctx.Response.WriteAsync(JsonSerializer.Serialize(new
        {
            error = "Unauthorized",
            hint = "Provide x-api-key or Authorization: Bearer <key>.",
        }));
    }
}
