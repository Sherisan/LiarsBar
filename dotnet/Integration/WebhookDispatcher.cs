using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using LiarsBar.Api.Config;
using Microsoft.Extensions.Options;

namespace LiarsBar.Api.Integration;

public sealed record WebhookTarget(string? Url, string? Secret);

// Outbound webhooks let a host platform react to game events in real time.
// Payloads are signed with HMAC-SHA256 so the receiver can verify authenticity.
// Best-effort, fire-and-forget (a production build would add retries/a queue).
public sealed class WebhookDispatcher
{
    private readonly HttpClient _http;
    private readonly GameOptions.IntegrationConfig _cfg;
    private readonly ILogger<WebhookDispatcher> _log;

    public WebhookDispatcher(HttpClient http, IOptions<GameOptions> opts, ILogger<WebhookDispatcher> log)
    {
        _http = http;
        _cfg = opts.Value.Integration;
        _log = log;
    }

    public void Dispatch(object payload, string eventType, WebhookTarget? target = null)
    {
        var url = target?.Url ?? _cfg.WebhookUrl;
        if (string.IsNullOrEmpty(url)) return;
        var secret = string.IsNullOrEmpty(target?.Secret) ? _cfg.WebhookSecret : target!.Secret!;

        // Fire-and-forget so game flow is never blocked by webhook latency.
        _ = SendAsync(url, secret, payload, eventType);
    }

    private async Task SendAsync(string url, string secret, object payload, string eventType)
    {
        try
        {
            var body = JsonSerializer.Serialize(payload);
            var req = new HttpRequestMessage(HttpMethod.Post, url)
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json"),
            };
            req.Headers.TryAddWithoutValidation("x-liarsbar-signature", Sign(body, secret));
            req.Headers.TryAddWithoutValidation("x-liarsbar-event", eventType);
            await _http.SendAsync(req);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Webhook delivery failed for event {Event}", eventType);
        }
    }

    public static string Sign(string body, string secret)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
        var hash = hmac.ComputeHash(Encoding.UTF8.GetBytes(body));
        return "sha256=" + Convert.ToHexString(hash).ToLowerInvariant();
    }
}
