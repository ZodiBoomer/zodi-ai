using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Windows.Storage.Streams;
using Windows.System;

namespace ZodiAI;

public sealed partial class MainWindow : Window
{
    private const string AppUrl = "https://zodi-ai-core.vercel.app/";
    private const string AppHost = "zodi-ai-core.vercel.app";
    private const string LegacyStore = "zodi-conversations-v2";
    private readonly string legacyFile = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "zodi-ai",
        "conversations.json");
    private bool migrationAttempted;

    public MainWindow()
    {
        InitializeComponent();
        Title = "ZODIX";
        AppWindow.Resize(new Windows.Graphics.SizeInt32 { Width = 1180, Height = 780 });
        webView.CoreWebView2Initialized += WebView_CoreWebView2Initialized;
    }

    private async void WebView_CoreWebView2Initialized(WebView2 sender, CoreWebView2InitializedEventArgs args)
    {
        if (args.Exception is not null) return;
        var settings = webView.CoreWebView2.Settings;
        settings.AreDevToolsEnabled = false;
        settings.IsStatusBarEnabled = false;
        settings.IsPasswordAutosaveEnabled = false;
        webView.CoreWebView2.NewWindowRequested += CoreWebView2_NewWindowRequested;
        webView.CoreWebView2.NavigationStarting += CoreWebView2_NavigationStarting;
        webView.CoreWebView2.NavigationCompleted += CoreWebView2_NavigationCompleted;
        webView.CoreWebView2.WebMessageReceived += CoreWebView2_WebMessageReceived;
        await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("""
            (() => {
              if (window.__zodiNativeBridgeInstalled) return;
              window.__zodiNativeBridgeInstalled = true;
              window.ZodiNative = window.ZodiNative || { signInWithGoogle: requestId => window.chrome.webview.postMessage(JSON.stringify({ type: "googleSignIn", requestId })) };
              try { window.dispatchEvent(new Event("zodix-native-ready")); } catch (_) {}
              const send = payload => window.chrome.webview.postMessage(JSON.stringify(payload));
              if (!navigator.share) {
                Object.defineProperty(navigator, "share", {
                  configurable: true,
                  value: async (data = {}) => send({
                    type: "share",
                    text: [data.title, data.text, data.url].filter(Boolean).join("\n")
                  })
                });
              }
              try {
                Object.defineProperty(navigator, "clipboard", {
                  configurable: true,
                  value: { writeText: async text => send({ type: "copy", text: String(text) }) }
                });
              } catch (_) {}
            })();
            """);
        webView.CoreWebView2.Navigate(AppUrl);
        _ = CheckForUpdatesOnStartupAsync();
    }

    private void CoreWebView2_NavigationStarting(Microsoft.Web.WebView2.Core.CoreWebView2 sender, Microsoft.Web.WebView2.Core.CoreWebView2NavigationStartingEventArgs args)
    {
        if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out var uri)) return;
        if (uri.Scheme == Uri.UriSchemeHttps && string.Equals(uri.Host, AppHost, StringComparison.OrdinalIgnoreCase)) return;
        args.Cancel = true;
        OpenExternal(uri);
    }

    private void CoreWebView2_NewWindowRequested(Microsoft.Web.WebView2.Core.CoreWebView2 sender, Microsoft.Web.WebView2.Core.CoreWebView2NewWindowRequestedEventArgs args)
    {
        args.Handled = true;
        if (Uri.TryCreate(args.Uri, UriKind.Absolute, out var uri)) OpenExternal(uri);
    }

    private static void OpenExternal(Uri uri)
    {
        if (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeMailto && uri.Scheme != "tel") return;
        try { _ = Windows.System.Launcher.LaunchUriAsync(uri); }
        catch { }
    }

    private async void CoreWebView2_NavigationCompleted(Microsoft.Web.WebView2.Core.CoreWebView2 sender, Microsoft.Web.WebView2.Core.CoreWebView2NavigationCompletedEventArgs args)
    {
        if (!args.IsSuccess) return;
        if (!migrationAttempted)
        {
            migrationAttempted = true;
            await MigrateLegacyConversationsAsync();
        }
    }

    private async Task MigrateLegacyConversationsAsync()
    {
        if (!File.Exists(legacyFile)) return;
        try
        {
            var raw = await File.ReadAllTextAsync(legacyFile);
            using var document = JsonDocument.Parse(raw);
            if (document.RootElement.ValueKind != JsonValueKind.Array || document.RootElement.GetArrayLength() == 0) return;
            var rawLiteral = JsonSerializer.Serialize(raw);
            var script = $$"""
                (() => {
                  const key = "{{LegacyStore}}";
                  try {
                    const old = JSON.parse({{rawLiteral}});
                    const normalized = (Array.isArray(old) ? old : []).map((c, i) => ({
                      id: c.id || c.Id || ("win-" + i),
                      title: c.title || c.Title || "Conversation importée",
                      updatedAt: c.updatedAt || c.UpdatedAt || Date.now(),
                      messages: (c.messages || c.Messages || []).map(m => ({
                        role: m.role || m.Role || "assistant",
                        content: m.content || m.Content || "",
                        images: (m.images || m.Images || []).map(img => ({
                          dataUrl: img.dataUrl || img.DataUrl || "",
                          mimeType: img.mimeType || img.MimeType || "image/jpeg",
                          name: img.name || img.Name || "Photo"
                        }))
                      }))
                    }));
                    const existing = JSON.parse(localStorage.getItem(key) || "[]");
                    const known = new Set(existing.map(item => item.id));
                    const merged = [...existing, ...normalized.filter(item => !known.has(item.id))];
                    if (merged.length > existing.length) {
                      localStorage.setItem(key, JSON.stringify(merged));
                      location.reload();
                    }
                  } catch (_) {}
                })();
                """;
            await webView.CoreWebView2.ExecuteScriptAsync(script);
        }
        catch { }
    }

    private async void CoreWebView2_WebMessageReceived(Microsoft.Web.WebView2.Core.CoreWebView2 sender, Microsoft.Web.WebView2.Core.CoreWebView2WebMessageReceivedEventArgs args)
    {
        string body;
        try { body = args.TryGetWebMessageAsString(); } catch { return; }
        if (string.IsNullOrWhiteSpace(body)) return;
        try
        {
            using var message = JsonDocument.Parse(body);
            var root = message.RootElement;
            var type = root.TryGetProperty("type", out var typeValue) ? typeValue.GetString() : null;
            if (type == "googleSignIn")
            {
                var requestId = root.TryGetProperty("requestId", out var requestIdValue) ? requestIdValue.GetString() : null;
                if (string.IsNullOrWhiteSpace(requestId)) return;
                _ = CompleteGoogleSignInAsync(requestId);
                return;
            }
            if (type == "checkUpdates")
            {
                _ = CheckForUpdatesOnStartupAsync(manual: true);
                return;
            }
            var text = root.TryGetProperty("text", out var textValue) ? textValue.GetString() : null;
            if (type is not ("copy" or "share") || string.IsNullOrEmpty(text)) return;
            var data = new DataPackage();
            data.SetText(text);
            Windows.ApplicationModel.DataTransfer.Clipboard.SetContent(data);
        }
        catch { }
    }

    private async Task CompleteGoogleSignInAsync(string requestId)
    {
        try
        {
            var token = await GoogleDesktopOAuth.SignInAsync();
            await webView.CoreWebView2.ExecuteScriptAsync($"window.__zodixGoogleSignInResult({JsonSerializer.Serialize(requestId)}, {JsonSerializer.Serialize(token)}, null);");
        }
        catch (Exception ex)
        {
            await webView.CoreWebView2.ExecuteScriptAsync($"window.__zodixGoogleSignInResult({JsonSerializer.Serialize(requestId)}, null, {JsonSerializer.Serialize(ex.Message)});");
        }
    }

    private async Task CheckForUpdatesOnStartupAsync(bool manual = false)
    {
        await Task.Delay(1800);
        try
        {
            var packagePath = await AppUpdater.CheckAndInstallAsync();
            if (packagePath == "NO_UPDATE")
            {
                if (manual)
                    await ShowMessageAsync("ZODIX est à jour", "Aucune nouvelle version n'est disponible.");
                return;
            }

            var dialog = new ContentDialog
            {
                XamlRoot = Content.XamlRoot,
                Title = "Mise à jour ZODIX disponible",
                Content = "Une nouvelle version de ZODIX est prête. Veux-tu l'installer maintenant ?",
                PrimaryButtonText = "Installer",
                CloseButtonText = "Plus tard",
                DefaultButton = ContentDialogButton.Primary
            };
            if (await dialog.ShowAsync() == ContentDialogResult.Primary)
            {
                var startInfo = new ProcessStartInfo(packagePath)
                {
                    UseShellExecute = true
                };
                if (packagePath.EndsWith(".msi", StringComparison.OrdinalIgnoreCase))
                    startInfo.Arguments = "/passive";
                Process.Start(startInfo);
                Application.Current.Exit();
            }
        }
        catch (Exception ex)
        {
            await ShowMessageAsync("Vérification des mises à jour impossible", ex.Message);
        }
    }

    private async Task ShowMessageAsync(string title, string message)
    {
        var dialog = new ContentDialog
        {
            XamlRoot = Content.XamlRoot,
            Title = title,
            Content = message,
            CloseButtonText = "Fermer"
        };
        await dialog.ShowAsync();
    }
}
