using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace ZodiAI.Linux;

internal static class GoogleDesktopOAuth
{
    // Desktop OAuth clients are public clients: PKCE protects the authorization code.
    private const string ClientId = "33437438126-9j08tuglskqtsvnkc5t68mhc37ufkjnq.apps.googleusercontent.com";
    private static readonly HttpClient Http = new();
    private static readonly SemaphoreSlim SignInGate = new(1, 1);

    public static async Task<string> SignInAsync()
    {
        if (!await SignInGate.WaitAsync(0))
            throw new InvalidOperationException("Une connexion Google est déjà en cours. Termine-la avant de réessayer.");

        try
        {
            using var listener = new HttpListener();
            var port = GetFreePort();
            var redirectUri = $"http://localhost:{port}/";
            listener.Prefixes.Add(redirectUri);
            listener.Start();

            var state = RandomBase64Url(32);
            var verifier = RandomBase64Url(64);
            var challenge = Base64Url(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
            var query = new Dictionary<string, string>
            {
                ["client_id"] = ClientId, ["redirect_uri"] = redirectUri,
                ["response_type"] = "code", ["scope"] = "openid email profile",
                ["state"] = state, ["code_challenge"] = challenge,
                ["code_challenge_method"] = "S256", ["prompt"] = "select_account"
            };
            var authorizeUrl = "https://accounts.google.com/o/oauth2/v2/auth?" +
                string.Join("&", query.Select(x => Uri.EscapeDataString(x.Key) + "=" + Uri.EscapeDataString(x.Value)));

            using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(3));
            try
            {
                try
                {
                    Process.Start(new ProcessStartInfo(authorizeUrl) { UseShellExecute = true });
                }
                catch (Exception ex)
                {
                    throw new InvalidOperationException("Impossible d'ouvrir le navigateur pour la connexion Google. Vérifie qu'un navigateur et xdg-open sont installés, puis réessaie.", ex);
                }

                // Do not use Task.WaitAsync(timeout.Token) around GetContextAsync:
                // cancelling that wrapper leaves the listener's underlying accept pending.
                // Stop the listener and observe the accept task before disposing the listener.
                var pendingContext = listener.GetContextAsync();
                var timeoutSignal = Task.Delay(Timeout.Infinite, timeout.Token);
                if (await Task.WhenAny(pendingContext, timeoutSignal) != pendingContext)
                {
                    listener.Stop();
                    try
                    {
                        await pendingContext.ConfigureAwait(false);
                    }
                    catch (HttpListenerException)
                    {
                        // Expected when Stop() aborts the pending accept.
                    }
                    catch (ObjectDisposedException)
                    {
                        // Observe a late completion without leaking an unobserved exception.
                    }

                    throw new OperationCanceledException(timeout.Token);
                }

                var context = await pendingContext.ConfigureAwait(false);
                var request = context.Request;

                // HttpListenerResponse.Close() may dispose the associated request.
                // Read every callback value before sending/closing the response.
                var returnedState = request.QueryString["state"];
                var error = request.QueryString["error"];
                var code = request.QueryString["code"];

                var response = context.Response;
                try
                {
                    var bytes = Encoding.UTF8.GetBytes("<!doctype html><meta charset=utf-8><title>ZODIX</title><p>Connexion Google terminée. Tu peux fermer cet onglet et revenir à ZODIX.</p>");
                    response.ContentType = "text/html; charset=utf-8";
                    response.ContentLength64 = bytes.Length;
                    await response.OutputStream.WriteAsync(bytes);
                }
                finally
                {
                    response.Close();
                }

                if (!string.IsNullOrEmpty(error))
                    throw new InvalidOperationException(DescribeAuthorizeError(error));
                if (!string.Equals(state, returnedState, StringComparison.Ordinal))
                    throw new InvalidOperationException("Réponse OAuth invalide (state incorrect).");
                if (string.IsNullOrWhiteSpace(code))
                    throw new InvalidOperationException("Google n'a pas renvoyé de code d'autorisation.");

                using var tokenRequest = new HttpRequestMessage(HttpMethod.Post, "https://oauth2.googleapis.com/token")
                {
                    Content = new FormUrlEncodedContent(new Dictionary<string, string>
                    {
                        ["code"] = code, ["client_id"] = ClientId,
                        ["redirect_uri"] = redirectUri, ["grant_type"] = "authorization_code",
                        ["code_verifier"] = verifier
                    })
                };
                using var tokenResponse = await Http.SendAsync(tokenRequest, timeout.Token);
                var payload = await tokenResponse.Content.ReadAsStringAsync(timeout.Token);
                if (!tokenResponse.IsSuccessStatusCode)
                    throw new InvalidOperationException(DescribeTokenError(payload));

                using var document = JsonDocument.Parse(payload);
                if (!document.RootElement.TryGetProperty("id_token", out var idToken) || string.IsNullOrWhiteSpace(idToken.GetString()))
                    throw new InvalidOperationException("Google n'a pas renvoyé de jeton d'identité.");

                return idToken.GetString()!;
            }
            catch (OperationCanceledException)
            {
                throw new InvalidOperationException("La connexion Google a expiré. Réessaie.");
            }
            catch (HttpRequestException ex)
            {
                throw new InvalidOperationException("Impossible de joindre Google pour terminer la connexion. Vérifie ta connexion Internet puis réessaie.", ex);
            }
        }
        finally
        {
            SignInGate.Release();
        }
    }

    private static string DescribeAuthorizeError(string error) => error switch
    {
        "access_denied" => "Tu as annulé la connexion Google.",
        "redirect_uri_mismatch" => "L'adresse de retour OAuth n'est pas autorisée pour ce client Google.",
        "invalid_client" => "Le client OAuth Google de ZODIX n'est pas reconnu.",
        "disallowed_useragent" => "Google refuse les navigateurs intégrés. Réessaie depuis le navigateur système.",
        _ => "Google a refusé la connexion : " + error
    };

    // Extract Google's error code instead of showing the raw JSON response to the user.
    private static string DescribeTokenError(string payload)
    {
        try
        {
            using var document = JsonDocument.Parse(payload);
            var root = document.RootElement;
            var code = root.TryGetProperty("error", out var errorValue) ? errorValue.GetString() : null;
            var description = root.TryGetProperty("error_description", out var descriptionValue) ? descriptionValue.GetString() : null;
            if (!string.IsNullOrWhiteSpace(code))
                return code switch
                {
                    "invalid_grant" => "Le code Google a expiré ou a déjà été utilisé. Réessaie.",
                    "redirect_uri_mismatch" => "L'adresse de retour OAuth n'est pas autorisée pour ce client Google.",
                    "invalid_client" => "Le client OAuth Google de ZODIX n'est pas reconnu.",
                    "unauthorized_client" => "Ce client Google n'est pas autorisé pour la connexion de bureau.",
                    _ => "Échange OAuth impossible : " + code + (string.IsNullOrWhiteSpace(description) ? "" : " — " + description)
                };
        }
        catch (JsonException)
        {
            // Fall through to the generic message below.
        }
        return "Échange OAuth impossible. Réessaie.";
    }

    private static int GetFreePort()
    {
        using var socket = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        socket.Start();
        return ((System.Net.IPEndPoint)socket.LocalEndpoint).Port;
    }

    private static string RandomBase64Url(int bytes) => Base64Url(RandomNumberGenerator.GetBytes(bytes));
    private static string Base64Url(byte[] value) =>
        Convert.ToBase64String(value).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
