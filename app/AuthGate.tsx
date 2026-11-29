"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";

declare global {
  interface Window {
    ZodiNative?: {
      signInWithGoogle?: (requestId: string) => void;
      signOutGoogle?: () => void;
    };
    __zodixGoogleSignInResult?: (requestId: string, idToken: string | null, error: string | null) => void;
  }
}
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  type User
} from "firebase/auth";
import { auth } from "../lib/firebase";

export default function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => onAuthStateChanged(auth, (nextUser) => {
    setUser(nextUser);
    setChecking(false);
  }, () => {
    setError("Impossible de vérifier la session Google. Recharge la page.");
    setChecking(false);
  }), []);

  async function connectGoogle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await setPersistence(auth, browserLocalPersistence);
      if (window.ZodiNative?.signInWithGoogle) {
        const requestId = `zodix-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const idToken = await new Promise<string>((resolve, reject) => {
          const previousHandler = window.__zodixGoogleSignInResult;
          const timeout = window.setTimeout(() => {
            window.__zodixGoogleSignInResult = previousHandler;
            reject(new Error("La connexion Google prend trop de temps. Réessaie."));
          }, 120000);
          window.__zodixGoogleSignInResult = (receivedId, token, nativeError) => {
            if (receivedId !== requestId) return;
            window.clearTimeout(timeout);
            window.__zodixGoogleSignInResult = previousHandler;
            if (nativeError || !token) reject(new Error(nativeError || "La connexion Google a échoué."));
            else resolve(token);
          };
          try {
            window.ZodiNative?.signInWithGoogle?.(requestId);
          } catch {
            window.clearTimeout(timeout);
            window.__zodixGoogleSignInResult = previousHandler;
            reject(new Error("Impossible de démarrer la connexion Google native."));
          }
        });
        await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
      } else {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        await signInWithPopup(auth, provider);
      }
    } catch (reason) {
      const code = typeof reason === "object" && reason && "code" in reason ? String(reason.code) : "";
      if (code === "auth/popup-blocked") {
        try {
          await signInWithRedirect(auth, new GoogleAuthProvider());
          return;
        } catch {
          setError("La fenêtre Google a été bloquée. Autorise les fenêtres pop-up puis réessaie.");
        }
      } else if (code === "auth/unauthorized-domain") {
        setError("Ce domaine n'est pas autorisé dans Firebase Authentication. Ajoute le domaine de ZODIX dans les domaines autorisés.");
      } else if (code === "auth/popup-closed-by-user") {
        setError("La fenêtre de connexion a été fermée avant la fin.");
      } else if (reason instanceof Error && reason.message) {
        setError(reason.message);
      } else {
        setError("La connexion Google a échoué. Vérifie que le fournisseur Google est activé dans Firebase.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (checking) return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", background: "#080b16", color: "white", fontFamily: "Arial, sans-serif" }}>Vérification de ton compte ZODIX…</main>;

  if (!user) return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, background: "radial-gradient(ellipse at top, #25204a 0%, #0b1020 48%, #070a12 100%)", color: "white", fontFamily: "Arial, sans-serif" }}>
      <section style={{ width: "min(100%, 420px)", padding: 30, border: "1px solid rgba(255,255,255,.14)", borderRadius: 24, background: "rgba(15,19,36,.88)", boxShadow: "0 24px 80px rgba(0,0,0,.35)", textAlign: "center" }}>
        <div style={{ width: 58, height: 58, margin: "0 auto 18px", borderRadius: 18, display: "grid", placeItems: "center", background: "linear-gradient(145deg,#8b5cf6,#22c55e)", fontSize: 30, fontWeight: 800 }}>Z</div>
        <h1 style={{ fontSize: 28, margin: "0 0 8px" }}>Bienvenue sur ZODIX</h1>
        <p style={{ color: "#b8bfd3", lineHeight: 1.55, margin: "0 0 24px" }}>Connecte-toi à ton compte ZODIX pour accéder à ton application.</p>
        <form onSubmit={connectGoogle}>
          <button disabled={busy} type="submit" style={{ width: "100%", display: "flex", justifyContent: "center", alignItems: "center", gap: 12, padding: "14px 18px", border: 0, borderRadius: 12, background: "white", color: "#171923", fontSize: 15, fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? .7 : 1 }}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.5 13.3l7.8 6.1C12.2 13.4 17.6 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.1 5.3-4.6 6.9l7.5 5.8c4.4-4.1 6.8-10.1 6.8-17.2Z"/><path fill="#FBBC05" d="M10.3 28.6A14.4 14.4 0 0 1 9.5 24c0-1.6.3-3.1.8-4.6l-7.8-6.1A23.9 23.9 0 0 0 0 24c0 3.9.9 7.6 2.5 10.7l7.8-6.1Z"/><path fill="#34A853" d="M24 48c6.2 0 11.4-2 15.3-5.3l-7.5-5.8c-2.1 1.4-4.7 2.2-7.8 2.2-6.4 0-11.8-3.9-13.7-9.4l-7.8 6.1C6.5 43.1 14.6 48 24 48Z"/></svg>
            {busy ? "Connexion…" : "Continuer avec Google"}
          </button>
        </form>
        {error && <p role="alert" style={{ color: "#fca5a5", fontSize: 13, lineHeight: 1.5, marginTop: 16 }}>{error}</p>}
        <p style={{ color: "#7f8aa6", fontSize: 12, lineHeight: 1.5, margin: "22px 0 0" }}>Ton compte Google sert uniquement à te connecter à ZODIX. Il ne connecte pas ton compte OpenRouter.</p>
      </section>
    </main>
  );

  return <>{children}</>;
}
