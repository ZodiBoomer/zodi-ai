export type ZodiNativeBridge = { signInWithGoogle?: (requestId: string) => void; signOutGoogle?: () => void };
const GOOGLE_AUTH_ERRORS: Record<string, string> = {
  "auth/unauthorized-domain": "Ce domaine doit être autorisé dans Firebase Authentication.",
  "auth/popup-blocked": "La fenêtre Google a été bloquée par le navigateur. Autorise les fenêtres pop-up puis réessaie.",
  "auth/popup-closed-by-user": "La fenêtre de connexion Google a été fermée avant la fin.",
  "auth/cancelled-popup-request": "Une autre fenêtre de connexion Google est déjà ouverte. Termine-la avant de réessayer.",
  "auth/operation-not-allowed": "La connexion Google n'est pas activée dans Firebase Authentication.",
  "auth/invalid-credential": "Google a renvoyé un jeton refusé par Firebase. Vérifie que le client OAuth et Firebase utilisent le même projet, puis réessaie.",
  "auth/network-request-failed": "La connexion à Google a échoué. Vérifie ta connexion Internet puis réessaie.",
  "auth/account-exists-with-different-credential": "Un compte ZODIX existe déjà avec une autre méthode de connexion pour cette adresse e-mail.",
  "auth/operation-not-supported-in-this-environment": "Ce navigateur ne permet pas la fenêtre de connexion Google. Ouvre ZODIX dans Chrome, Firefox, Edge ou Safari."
};
export function describeAuthError(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : "";
  if (code && GOOGLE_AUTH_ERRORS[code]) return GOOGLE_AUTH_ERRORS[code];
  if (error instanceof Error && error.message) return error.message.replace(/^Firebase:\s*/, "");
  return "Connexion au compte ZODIX impossible. Réessaie.";
}
