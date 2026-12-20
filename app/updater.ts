import type { Dispatch, RefObject, SetStateAction } from "react";

const BUILD_ID = process.env.NEXT_PUBLIC_ZODI_BUILD_ID ?? "local";

export type UpdaterContext = {
  checkingUpdateRef: RefObject<boolean>;
  setCheckingUpdate: Dispatch<SetStateAction<boolean>>;
  setUpdateStatus: Dispatch<SetStateAction<string>>;
  promptedUpdateBuildRef: RefObject<string | null>;
};

export async function checkForUpdatesImpl(context: UpdaterContext, reload = false) {
  const { checkingUpdateRef, setCheckingUpdate, setUpdateStatus, promptedUpdateBuildRef } = context;
    if (checkingUpdateRef.current) return;
    checkingUpdateRef.current = true; setCheckingUpdate(true); setUpdateStatus("Vérification…");
    try {
      if (reload) {
        const native = window as unknown as {
          ZodiNative?: { checkForUpdates?: () => void };
          invokeCSharpAction?: (payload: string) => void;
          chrome?: { webview?: { postMessage: (payload: unknown) => void } };
        };
        if (native.ZodiNative?.checkForUpdates) {
          native.ZodiNative.checkForUpdates();
          setUpdateStatus("Vérification des mises à jour de l'application…");
          return;
        }
        if (native.chrome?.webview?.postMessage) {
          native.chrome.webview.postMessage({ type: "checkUpdates" });
          setUpdateStatus("Vérification des mises à jour de l'application…");
          return;
        }
        if (native.invokeCSharpAction) {
          native.invokeCSharpAction(JSON.stringify({ type: "checkUpdates" }));
          setUpdateStatus("Vérification des mises à jour de l'application…");
          return;
        }
      }
      const response = await fetch("/api/version", { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
      if (!response.ok) throw new Error();
      const data = await response.json() as { buildId?: string };
      const available = Boolean(data.buildId && data.buildId !== "unknown" && BUILD_ID !== "local" && data.buildId !== BUILD_ID);
      if (available) {
        setUpdateStatus("Mise à jour disponible · Actualiser");
        if (reload) {
          const refreshUrl = new URL(window.location.href);
          refreshUrl.searchParams.set("_zodix_refresh", Date.now().toString());
          window.location.replace(refreshUrl.toString());
        } else if (promptedUpdateBuildRef.current !== data.buildId) {
          promptedUpdateBuildRef.current = data.buildId ?? null;
          const accepted = window.confirm("Une nouvelle version de ZODIX est disponible. Actualiser maintenant pour l'installer ?");
          if (accepted) {
            const refreshUrl = new URL(window.location.href);
            refreshUrl.searchParams.set("_zodix_refresh", Date.now().toString());
            window.location.replace(refreshUrl.toString());
          }
        }
      } else {
        setUpdateStatus("ZODIX est à jour");
        if (reload) {
          const refreshUrl = new URL(window.location.href);
          refreshUrl.searchParams.set("_zodix_refresh", Date.now().toString());
          window.location.replace(refreshUrl.toString());
        }
      }
    } catch {
      setUpdateStatus(reload ? "Actualisation forcée…" : "Vérification impossible · Réessayer");
      if (reload) window.location.reload();
    }
    finally { checkingUpdateRef.current = false; setCheckingUpdate(false); }
}
