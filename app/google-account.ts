import type { Dispatch, SetStateAction } from "react";
import { GoogleAuthProvider, signInWithCredential, signInWithPopup, signInWithRedirect, signOut, type User } from "firebase/auth";
import { firebaseAuth } from "./firebase";
import { describeAuthError, type ZodiNativeBridge } from "./auth-errors";

export type GoogleAccountContext = {
  accountUser: User | null;
  setAccountNotice: Dispatch<SetStateAction<string>>;
  setAccountBusy: Dispatch<SetStateAction<boolean>>;
  setAccountMenuOpen: Dispatch<SetStateAction<boolean>>;
};

export function createGoogleAccountHandler(context: GoogleAccountContext) {
  const { accountUser, setAccountNotice, setAccountBusy, setAccountMenuOpen } = context;

  async function handleGoogleAccount() {
    setAccountNotice("");
    setAccountBusy(true);
    try {
      const native = window as Window & {
        ZodiNative?: ZodiNativeBridge;
        __zodixGoogleSignInResult?: (requestId: string, idToken: string | null, error: string | null) => void;
      };

      if (accountUser) {
        native.ZodiNative?.signOutGoogle?.();
        await signOut(firebaseAuth);
        setAccountMenuOpen(false);
        setAccountNotice("Déconnexion du compte ZODIX effectuée.");
      } else if (native.ZodiNative?.signInWithGoogle) {
        const requestId = `zodix-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const idToken = await new Promise<string>((resolve, reject) => {
          const previousHandler = native.__zodixGoogleSignInResult;
          const timeout = window.setTimeout(() => {
            native.__zodixGoogleSignInResult = previousHandler;
            reject(new Error("La connexion Google prend trop de temps. Réessaie."));
          }, 200000);

          native.__zodixGoogleSignInResult = (receivedId, token, nativeError) => {
            if (receivedId !== requestId) return;
            window.clearTimeout(timeout);
            native.__zodixGoogleSignInResult = previousHandler;
            if (nativeError || !token) reject(new Error(nativeError || "La connexion Google a échoué."));
            else resolve(token);
          };

          try {
            native.ZodiNative?.signInWithGoogle?.(requestId);
          } catch {
            window.clearTimeout(timeout);
            native.__zodixGoogleSignInResult = previousHandler;
            reject(new Error("Impossible de démarrer la connexion Google native."));
          }
        });
        await signInWithCredential(firebaseAuth, GoogleAuthProvider.credential(idToken));
        setAccountNotice("Connexion au compte ZODIX réussie.");
      } else {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        try {
          await signInWithPopup(firebaseAuth, provider);
        } catch (popupError) {
          const code = popupError && typeof popupError === "object" && "code" in popupError ? String((popupError as { code?: unknown }).code) : "";
          const container = window as Window & { invokeCSharpAction?: unknown; chrome?: { webview?: unknown } };
          const webContainer = Boolean(container.invokeCSharpAction) || Boolean(container.chrome?.webview) || /ZodiAI-Android/i.test(navigator.userAgent);
          // Inside an app WebView a pop-up cannot complete, so keep the original error.
          // In a real browser, a blocked pop-up can be replaced by a full-page redirect.
          if (webContainer || (code !== "auth/popup-blocked" && code !== "auth/operation-not-supported-in-this-environment")) throw popupError;
          await signInWithRedirect(firebaseAuth, provider);
          return;
        }
        setAccountNotice("Connexion au compte ZODIX réussie.");
      }
    } catch (error) {
      setAccountNotice(describeAuthError(error));
    } finally {
      setAccountBusy(false);
    }
  }

  return { handleGoogleAccount };
}
