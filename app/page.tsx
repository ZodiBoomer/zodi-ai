"use client";

import { FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import type { ReactNode } from "react";
import { onAuthStateChanged, signInWithCredential, signOut, GoogleAuthProvider, type User } from "firebase/auth";
import { firebaseAuth } from "./firebase";

type ImageAttachment = { dataUrl: string; mimeType: "image/jpeg" | "image/png" | "image/webp"; name: string };
type AttachmentKind = "image" | "video" | "audio" | "document" | "file";
type MessageAttachment = { pathname: string; name: string; contentType: string; size: number; kind: AttachmentKind };
type PendingAttachment = Omit<MessageAttachment, "pathname"> & { pathname?: string; id: string; file?: File; previewUrl: string };
type Message = { role: "user" | "assistant"; content: string; images?: ImageAttachment[]; attachments?: MessageAttachment[] };
type Conversation = { id: string; title: string; messages: Message[]; updatedAt: number };
type Health = { ok?: boolean; aiConfigured?: boolean; provider?: string; providers?: string[]; model?: string; modelFallbacks?: string[] };
type GoogleCredentialResponse = { credential?: string };
type GoogleIdentityApi = {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string;
        callback: (response: GoogleCredentialResponse) => void;
        auto_select?: boolean;
        cancel_on_tap_outside?: boolean;
      }) => void;
      renderButton: (parent: HTMLElement, options: {
        type?: "standard" | "icon";
        theme?: "outline" | "filled_blue" | "filled_black";
        size?: "large" | "medium" | "small";
        text?: "signin_with" | "signup_with" | "continue_with" | "signin";
        shape?: "rectangular" | "pill" | "circle" | "square";
        width?: number;
        logo_alignment?: "left" | "center";
        locale?: string;
      }) => void;
    };
  };
};

type ZodiNativeBridge = { signInWithGoogle?: (requestId: string) => void; signOutGoogle?: () => void };
const BUILD_ID = process.env.NEXT_PUBLIC_ZODI_BUILD_ID ?? "local";
const welcome = (): Message[] => [{ role: "assistant", content: "Salut ! Je suis ZODIX. Comment puis-je t'aider aujourd'hui ?" }];
const createConversation = (): Conversation => ({ id: crypto.randomUUID(), title: "Nouvelle discussion", messages: welcome(), updatedAt: Date.now() });

function getAttachmentKind(file: Pick<File, "name" | "type">): AttachmentKind {
  const name = file.name.toLowerCase();
  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(name)) return "image";
  if (file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|avi|mkv|mpg|mpeg)$/i.test(name)) return "video";
  if (file.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|flac|aac|mpga|opus|aiff?)$/i.test(name)) return "audio";
  if (/\.(pdf|docx?|docm|odt|rtf|epub|xls[xmb]?|ods|pptx?|pptm|ppsx|ppsm|odp|txt|md|csv|tsv)$/i.test(name) || file.type.includes("pdf") || file.type.includes("officedocument")) return "document";
  return "file";
}
function attachmentUrl(pathname: string) {
  return "/api/files/" + pathname.split("/").map((part) => encodeURIComponent(part)).join("/");
}
function formatFileSize(size: number) {
  if (size < 1024) return size + " o";
  if (size < 1024 * 1024) return (size / 1024).toFixed(0) + " Ko";
  return (size / (1024 * 1024)).toFixed(1) + " Mo";
}


type IconName = "menu" | "plus" | "edit" | "trash" | "refresh" | "copy" | "share" | "image" | "camera" | "file-text" | "send" | "stop" | "sparkles" | "message-square";
function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    plus: <path d="M12 5v14M5 12h14" />,
    edit: <><path d="m15 5 4 4M4 20l4.5-1 10.8-10.8a2.1 2.1 0 0 0-3-3L5.5 16 4 20Z" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3" /></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>,
    share: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6" /></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m21 15-5-5L5 20" /></>,
    camera: <><path d="M4 8h3l2-3h6l2 3h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z" /><circle cx="12" cy="13" r="3.5" /></>,
    "file-text": <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
    send: <><path d="m5 12 14-7-4 14-3-6-7-1Z" /><path d="m12 13 7-8" /></>,
    stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />,
    sparkles: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" /></>,
    "message-square": <><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-3A7.5 7.5 0 1 1 20 11.5Z" /></>
  };
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function inlineMarkdown(text: string): ReactNode[] {
  const codeMark = String.fromCharCode(96);
  const token = new RegExp("(" + codeMark + "[^" + codeMark + "]+"+ codeMark + "|\\*\\*[^*]+\\*\\*|\\*[^*]+\\*|\\[[^\\]]+\\]\\(https?:\\/\\/[^)]+\\))","g");
  return text.split(token).filter(Boolean).map((part, index) => {
    if (part.startsWith(codeMark) && part.endsWith(codeMark)) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={index}>{part.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(part);
    if (link) return <a key={index} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>;
    return part;
  });
}

function InteractiveTaskList({ items, mode = "multiple" }: { items: string[]; mode?: "multiple" | "single" }) {
  const groupId = useId();
  const [selected, setSelected] = useState<boolean[]>(() => items.map(() => false));
  return <ul className={`interactive-choice-list ${mode === "single" ? "single-choice-list" : ""}`}>
    {items.map((item, index) => <li key={index}>
      <label>
        <input
          type={mode === "single" ? "radio" : "checkbox"}
          name={mode === "single" ? groupId : undefined}
          checked={selected[index]}
          onChange={() => setSelected((current) => mode === "single" ? current.map((_, i) => i === index) : current.map((value, i) => i === index ? !value : value))}
        />
        <span>{inlineMarkdown(item.replace(/^\\s*[-*]\\s+\\[[ xX]\\]\\s+/, "").replace(/^\\s*[-*]\\s+\\(\\s*\\)\\s+/, ""))}</span>
      </label>
    </li>)}
  </ul>;
}

function AssistantContent({ content }: { content: string }) {
  const fence = String.fromCharCode(96).repeat(3);
  const blocks: Array<{ kind: "text" | "code"; value: string }> = [];
  let buffer: string[] = [];
  let codeBuffer: string[] = [];
  let inCode = false;
  const flushText = () => {
    if (buffer.length) { blocks.push({ kind: "text", value: buffer.join("\\n") }); buffer = []; }
  };
  for (const line of content.split("\\n")) {
    if (line.trimStart().startsWith(fence)) {
      if (inCode) { blocks.push({ kind: "code", value: codeBuffer.join("\\n") }); codeBuffer = []; inCode = false; }
      else { flushText(); inCode = true; }
      continue;
    }
    if (inCode) codeBuffer.push(line);
    else if (!line.trim()) flushText();
    else buffer.push(line);
  }
  if (inCode) blocks.push({ kind: "code", value: codeBuffer.join("\\n") });
  else flushText();

  return <div className="rich-content">{blocks.map((item, index) => {
    if (item.kind === "code") return <pre key={index}><code>{item.value}</code></pre>;
    const lines = item.value.split("\\n");
    const trimmed = item.value.trim();
    const status = /^\\[!?((?:SUCCESS|ERROR|WARNING|INFO|NEUTRAL))\\]\\s*:?[ \\t]*(.*)$/i.exec(trimmed);
    if (status) {
      const tone = status[1].toLowerCase();
      const labels: Record<string, string> = { success: "Validé", error: "Erreur", warning: "À vérifier", info: "Information", neutral: "Neutre" };
      return <div key={index} className={`status-card status-${tone}`} role="status">
        <span className="status-square" aria-hidden="true" />
        <div className="status-card-content"><span className="status-label">{labels[tone]}</span><div>{inlineMarkdown(status[2] || labels[tone])}</div></div>
      </div>;
    }
    const heading = /^(#{1,3})\\s+(.+)$/.exec(lines[0]);
    if (heading) {
      const rest = lines.slice(1).join(" ").trim();
      const HeadingTag = heading[1].length === 1 ? "h2" : heading[1].length === 2 ? "h3" : "h4";
      return <div key={index} className="rich-heading-block"><HeadingTag>{inlineMarkdown(heading[2])}</HeadingTag>{rest ? <p>{inlineMarkdown(rest)}</p> : null}</div>;
    }
    if (lines.every((line) => /^\\s*[-*]\\s+\\[[ xX]\\]\\s+/.test(line))) return <InteractiveTaskList key={index} items={lines} />;
    if (lines.every((line) => /^\\s*[-*]\\s+\\(\\s*\\)\\s+/.test(line))) return <InteractiveTaskList key={index} mode="single" items={lines} />;
    if (lines.every((line) => /^\\s*[-*]\\s+/.test(line))) return <ul key={index}>{lines.map((line, i) => <li key={i}>{inlineMarkdown(line.replace(/^\\s*[-*]\\s+/, ""))}</li>)}</ul>;
    if (lines.every((line) => /^\\s*\\d+[.)]\\s+/.test(line))) return <ol key={index}>{lines.map((line, i) => <li key={i}>{inlineMarkdown(line.replace(/^\\s*\\d+[.)]\\s+/, ""))}</li>)}</ol>;
    if (lines.every((line) => line.startsWith(">"))) return <blockquote key={index}>{inlineMarkdown(lines.map((line) => line.replace(/^>\\s?/, "")).join(" "))}</blockquote>;
    return <p key={index}>{inlineMarkdown(item.value.replace(/\\n/g, " "))}</p>;
  })}</div>;
}
export default function Home() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState("");
  const [input, setInput] = useState("");
  const [pendingImages, setPendingImages] = useState<ImageAttachment[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [imageProcessing, setImageProcessing] = useState(0);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const otherInputRef = useRef<HTMLInputElement>(null);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [status, setStatus] = useState("Connexion au service…");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const requestControllerRef = useRef<AbortController | null>(null);
  const [activitySteps, setActivitySteps] = useState<string[]>([]);
  const [activityOpen, setActivityOpen] = useState(false);
  const [userMessageMenu, setUserMessageMenu] = useState<{ index: number; x: number; y: number } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState("");
  const [revealedDeleteId, setRevealedDeleteId] = useState<string | null>(null);
  const conversationTouchRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const [updateStatus, setUpdateStatus] = useState("Vérifier les mises à jour");
  const [accountUser, setAccountUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountNotice, setAccountNotice] = useState("");
  const [nativeAuthAvailable, setNativeAuthAvailable] = useState<boolean | null>(null);
  const googleButtonContainerRef = useRef<HTMLDivElement>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const checkingUpdateRef = useRef(false);
  const promptedUpdateBuildRef = useRef<string | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; target: EventTarget | null } | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => () => { if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current); }, []);
  useEffect(() => onAuthStateChanged(firebaseAuth, (user) => {
    setAccountUser(user);
    setAccountBusy(false);
    setAuthReady(true);
  }), []);


  useEffect(() => {
    const nativeWindow = window as Window & { ZodiNative?: ZodiNativeBridge };
    setNativeAuthAvailable(Boolean(nativeWindow.ZodiNative?.signInWithGoogle));
  }, []);

  useEffect(() => {
    if (!authReady || accountUser || nativeAuthAvailable !== false) return;
    let cancelled = false;

    const loadGoogleIdentityServices = () => new Promise<void>((resolve, reject) => {
      const googleWindow = window as Window & { google?: GoogleIdentityApi };
      if (googleWindow.google?.accounts?.id) {
        resolve();
        return;
      }

      const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
      const script = existing ?? document.createElement("script");
      const onLoad = () => {
        if ((window as Window & { google?: GoogleIdentityApi }).google?.accounts?.id) resolve();
        else reject(new Error("Le service de connexion Google n'a pas pu être initialisé."));
      };
      const onError = () => reject(new Error("Impossible de charger le service de connexion Google."));

      script.addEventListener("load", onLoad, { once: true });
      script.addEventListener("error", onError, { once: true });
      if (!existing) {
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
    });

    void loadGoogleIdentityServices().then(() => {
      if (cancelled) return;
      const googleWindow = window as Window & { google?: GoogleIdentityApi };
      const google = googleWindow.google?.accounts?.id;
      const buttonContainer = googleButtonContainerRef.current;
      if (!google || !buttonContainer) return;

      google.initialize({
        client_id: "33437438126-3jok7md52c3i7kqfrbfuv6uphiijfvda.apps.googleusercontent.com",
        auto_select: false,
        cancel_on_tap_outside: true,
        callback: (response) => {
          if (!response.credential) {
            setAccountNotice("Google n'a pas renvoyé de jeton d'identification. Réessaie.");
            return;
          }
          setAccountBusy(true);
          setAccountNotice("");
          void signInWithCredential(firebaseAuth, GoogleAuthProvider.credential(response.credential))
            .then(() => setAccountNotice("Connexion au compte ZODIX réussie."))
            .catch((error: unknown) => {
              const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
              const messages: Record<string, string> = {
                "auth/unauthorized-domain": "Ce domaine doit être autorisé dans Firebase Authentication.",
                "auth/operation-not-allowed": "La connexion Google n'est pas activée dans Firebase Authentication.",
                "auth/account-exists-with-different-credential": "Un compte existe déjà avec une autre méthode de connexion."
              };
              setAccountNotice(error instanceof Error && error.message ? error.message : messages[code] || "Connexion au compte ZODIX impossible. Réessaie.");
            })
            .finally(() => setAccountBusy(false));
        }
      });

      google.renderButton(buttonContainer, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        width: Math.min(320, Math.max(220, Math.floor(buttonContainer.getBoundingClientRect().width))),
        logo_alignment: "left",
        locale: "fr"
      });
    }).catch((error: unknown) => {
      if (!cancelled) setAccountNotice(error instanceof Error ? error.message : "Connexion Google indisponible.");
    });

    return () => {
      cancelled = true;
      if (googleButtonContainerRef.current) googleButtonContainerRef.current.replaceChildren();
    };
  }, [authReady, accountUser, nativeAuthAvailable]);

  const active = conversations.find((item) => item.id === activeId);
  const messages = active?.messages ?? [];
  const latestAssistantIndex = messages.reduce((latest, message, index) => message.role === "assistant" ? index : latest, -1);
  const latestUserIndex = messages.reduce((latest, message, index) => message.role === "user" ? index : latest, -1);
  // While generating, anchor activity after the current user message; once answered, place it immediately before that answer.
  const activityAnchorIndex = busy ? latestUserIndex : latestAssistantIndex;
  const visibleConversations = conversations.filter((item) => item.messages.some((message) => message.role === "user") && (item.title.toLowerCase().includes(historyQuery.trim().toLowerCase()) || item.messages.some((message) => message.content.toLowerCase().includes(historyQuery.trim().toLowerCase()))));
  const statusTone = /échec|impossible|erreur|indisponible/i.test(status) ? "danger" : ready ? "success" : /vérification|recherche/i.test(status) ? "info" : "warning";

  useEffect(() => {
    let stored: Conversation[] = [];
    try { stored = JSON.parse(localStorage.getItem("zodi-conversations-v2") || "[]"); } catch {}
    const initial = [createConversation(), ...stored];
    setConversations(initial); setActiveId(initial[0].id);
  }, []);
  useEffect(() => { const saved = conversations.filter((item) => item.messages.some((message) => message.role === "user")); localStorage.setItem("zodi-conversations-v2", JSON.stringify(saved)); }, [conversations]);
  useEffect(() => {
    if (!attachMenuOpen) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !attachMenuRef.current?.contains(event.target)) setAttachMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setAttachMenuOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", onKey); };
  }, [attachMenuOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) setAccountMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setAccountMenuOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", onKey); };
  }, [accountMenuOpen]);

  useEffect(() => {
    // Avoid a full-screen overlay intercepting mobile taps during startup.
    if (!window.matchMedia("(max-width: 720px)").matches) setSidebarOpen(true);
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const syncViewport = () => document.documentElement.style.setProperty("--zodi-visual-height", `${Math.round(viewport.height)}px`);
    syncViewport();
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    window.addEventListener("orientationchange", syncViewport);
    return () => {
      viewport.removeEventListener("resize", syncViewport);
      viewport.removeEventListener("scroll", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
      document.documentElement.style.removeProperty("--zodi-visual-height");
    };
  }, []);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length, busy]);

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
          }, 120000);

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
        throw new Error("Utilise le bouton officiel Google affiché sur cette page pour te connecter.");
      }
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const messages: Record<string, string> = {
        "auth/unauthorized-domain": "Ce domaine doit être autorisé dans Firebase Authentication.",
        "auth/popup-blocked": "La fenêtre Google a été bloquée par le navigateur. Autorise les fenêtres pop-up puis réessaie.",
        "auth/popup-closed-by-user": "La fenêtre de connexion Google a été fermée avant la fin.",
        "auth/operation-not-allowed": "La connexion Google n'est pas activée dans Firebase Authentication."
      };
      setAccountNotice(error instanceof Error && error.message ? error.message : messages[code] || "Connexion au compte ZODIX impossible. Réessaie.");
    } finally {
      setAccountBusy(false);
    }
  }

  const checkForUpdates = useCallback(async (reload = false) => {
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
  }, []);

  useEffect(() => {
    fetch("/api/health", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error();
      const data = await response.json() as Health;
      const connected = Boolean(data.ok && data.aiConfigured && data.provider && data.provider !== "none");
      setReady(connected);
      if (!connected) { setStatus("Aucun fournisseur IA cloud configuré"); return; }
      const provider = data.provider === "openrouter" ? "OpenRouter" : "OpenAI";
      setStatus(provider + " connecté · " + data.model);
    }).catch(() => { setReady(false); setStatus("Impossible de vérifier la connexion"); });
    void checkForUpdates(false);
    const timer = window.setInterval(() => void checkForUpdates(false), 300000);
    return () => window.clearInterval(timer);
  }, [checkForUpdates]);

  function startNewChat() {
    const item = createConversation();
    setConversations((all) => [item, ...all]);
    setActiveId(item.id);
    setInput("");
    setPendingImages([]);
    setPendingAttachments((items) => { items.forEach((item) => { if (item.previewUrl.startsWith("blob:")) URL.revokeObjectURL(item.previewUrl); }); return []; });
    if (window.matchMedia("(max-width: 720px)").matches) setSidebarOpen(false);
  }
  function updateConversation(id: string, transform: (item: Conversation) => Conversation) {
    setConversations((all) => all.map((item) => item.id === id ? transform(item) : item).sort((a, b) => b.updatedAt - a.updatedAt));
  }
  function renameActiveChat() {
    if (!active || busy) return;
    const value = window.prompt("Nouveau nom de la conversation :", active.title);
    if (value?.trim()) updateConversation(active.id, (item) => ({ ...item, title: value.trim(), updatedAt: Date.now() }));
  }
  function deleteConversation(id: string) {
    const target = conversations.find((item) => item.id === id);
    if (!target || (busy && id === activeId) || !window.confirm("Supprimer cette conversation de cet appareil ?")) return;
    const remaining = conversations.filter((item) => item.id !== id);
    const next = remaining.length ? remaining : [createConversation()];
    setConversations(next);
    if (id === activeId) {
      setActiveId(next[0].id);
      setInput("");
      setPendingImages([]);
      setPendingAttachments((items) => { items.forEach((item) => { if (item.previewUrl.startsWith("blob:")) URL.revokeObjectURL(item.previewUrl); }); return []; });
    }
    setRevealedDeleteId(null);
  }
  function makePendingAttachment(file: File, forcedKind?: AttachmentKind): PendingAttachment {
    return { id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), name: file.name,
      contentType: file.type || (forcedKind === "image" ? "image/*" : "application/octet-stream"),
      size: file.size, kind: forcedKind ?? getAttachmentKind(file) };
  }

  async function addImages(files: FileList | null, selectedFromImagePicker = false) {
    if (!files?.length) return;
    // Android gallery providers can return a File with an empty MIME type and no extension.
    // These two inputs are image-only, so trust their source and still render the preview.
    const selected = Array.from(files).filter((file) => selectedFromImagePicker || file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp|tiff?)$/i.test(file.name));
    if (selected.length !== files.length) setStatus("Le bouton Photos accepte uniquement les images.");
    if (pendingAttachments.filter((item) => item.kind === "image").length + selected.length > 4) { setStatus("Tu peux joindre 4 images maximum."); return; }
    setPendingAttachments((current) => [...current, ...selected.map((file) => makePendingAttachment(file, "image"))]);
    setImageProcessing((count) => count + selected.length);
    const converted: ImageAttachment[] = [];
    try {
    for (const file of selected) {
      try {
        const form = new FormData(); form.append("file", file, file.name);
        const response = await fetch("/api/files/image", { method: "POST", body: form });
        const data = await response.json() as { ok?: boolean; name?: string; dataUrl?: string; mimeType?: "image/jpeg"; error?: string };
        if (!response.ok || !data.ok || !data.dataUrl) throw new Error(data.error || "Conversion de l’image impossible.");
        const imageBytes = Math.floor((data.dataUrl.length - data.dataUrl.indexOf(",") - 1) * 3 / 4);
        const usedBytes = [...pendingImages, ...converted].reduce((sum, image) => sum + Math.floor((image.dataUrl.length - image.dataUrl.indexOf(",") - 1) * 3 / 4), 0);
        if (usedBytes + imageBytes > 2 * 1024 * 1024) throw new Error("Les photos jointes ne doivent pas dépasser 2 Mo au total.");
        converted.push({ dataUrl: data.dataUrl, mimeType: "image/jpeg", name: data.name || file.name });
      } catch (error) { setStatus(file.name + " : " + (error instanceof Error ? error.message : "image illisible")); }
    }
    setPendingImages((current) => [...current, ...converted].slice(0, 4));
    } finally {
      setImageProcessing((count) => Math.max(0, count - selected.length));
      if (imageInputRef.current) imageInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  }
  async function addExtractedFiles(files: FileList | File[] | null, kind: "document" | "audio" | "other") {
    if (!files?.length) return;
    const selected = Array.from(files).filter((file) => {
      if (file.size > 80 * 1024 * 1024) { setStatus(file.name + " dépasse la limite de 80 Mo."); return false; }
      return true;
    });
    if (!selected.length) return;
    setPendingAttachments((current) => [...current, ...selected.map((file) => makePendingAttachment(file))]);
    const parts: string[] = [];
    const maxPromptCharacters = Math.max(0, 30_000 - input.length);
    let extractedCharacters = 0;
    const addPart = (part: string) => {
      const remaining = maxPromptCharacters - extractedCharacters;
      if (remaining <= 0) return false;
      if (part.length > remaining) {
        const marker = "\n[Contenu tronqué pour respecter la limite du message.]";
        parts.push(remaining <= marker.length ? marker.slice(0, remaining) : part.slice(0, remaining - marker.length) + marker);
        extractedCharacters = maxPromptCharacters;
        return false;
      }
      parts.push(part);
      extractedCharacters += part.length;
      return true;
    };
    const archiveExtensions = /\.(zip|rar|7z|tar|tgz|gz|bz2|xz|iso|cab|arj|lha|lzh|cpio|deb|rpm)$/i;
    const readableExtensions = new Set([
      "pdf","doc","docx","docm","dotx","dotm","rtf","odt","epub","tex",
      "xls","xlsx","xlsm","xlsb","xltx","ods","ppt","pps","pot","pptx","pptm","ppsx","ppsm","odp","odg",
      "txt","md","markdown","csv","tsv","json","xml","html","htm","css","js","jsx","ts","tsx",
      "py","java","c","cpp","h","hpp","cs","go","rs","php","rb","swift","kt","sql","yaml","yml","toml","ini","conf","log","sh","bash","bat","ps1","env","svg"
    ]);
    const readFileForPrompt = async (file: File, displayName = file.name) => {
      const form = new FormData();
      form.append("file", file, file.name);
      const response = await fetch("/api/files/extract", { method: "POST", body: form });
      const data = await response.json() as { ok?: boolean; name?: string; kind?: string; text?: string; truncated?: boolean; error?: string };
      if (!response.ok || !data.ok || !data.text) throw new Error(data.error || "Lecture du fichier impossible.");
      return `[Contenu extrait de ${displayName} — ${data.kind || kind}]
${data.text}${data.truncated ? "\n[Contenu tronqué pour respecter la limite de lecture.]" : ""}`;
    };

    for (const file of selected) {
      const isArchive = archiveExtensions.test(file.name);
      if (!isArchive && file.size > 4 * 1024 * 1024) {
        setStatus(file.name + " est joint ; son extraction automatique est limitée à 4 Mo.");
        continue;
      }
      try {
        setStatus(`Lecture de ${file.name}…`);
        if (isArchive) {
          const { Archive } = await import("libarchive.js");
          Archive.init({ workerUrl: "/libarchive-worker.js" });
          const archive = await Archive.open(file);
          try {
            if (await archive.hasEncryptedData()) {
              const password = window.prompt(`L’archive ${file.name} est protégée. Saisis son mot de passe (il ne sera pas enregistré).`);
              if (password === null) throw new Error("Lecture de l’archive annulée.");
              await archive.usePassword(password);
            }
            const tree = await archive.getFilesObject() as Record<string, unknown>;
            const entries: Array<{ path: string; entry: { size: number; extract: () => Promise<File> } }> = [];
            const walk = (node: Record<string, unknown>, prefix = "") => {
              for (const [name, value] of Object.entries(node)) {
                const path = prefix ? `${prefix}/${name}` : name;
                if (value && typeof value === "object" && typeof (value as { extract?: unknown }).extract === "function") {
                  entries.push({ path, entry: value as { size: number; extract: () => Promise<File> } });
                } else if (value && typeof value === "object") {
                  walk(value as Record<string, unknown>, path);
                }
              }
            };
            walk(tree);
            if (entries.length > 100) throw new Error("Cette archive contient plus de 100 fichiers.");
            let extractedBytes = 0;
            let extractedCount = 0;
            for (const item of entries) {
              const ext = item.path.split(".").pop()?.toLowerCase() || "";
              if (!readableExtensions.has(ext)) continue;
              if (!Number.isFinite(item.entry.size) || item.entry.size < 0 || item.entry.size > 4 * 1024 * 1024) continue;
              if (extractedBytes + item.entry.size > 4 * 1024 * 1024) break;
              const innerFile = await item.entry.extract();
              extractedBytes += innerFile.size;
              if (extractedBytes > 4 * 1024 * 1024) throw new Error("Le contenu extrait de l’archive dépasse 4 Mo.");
              if (!addPart(await readFileForPrompt(innerFile, `${file.name} → ${item.path}`))) break;
              extractedCount += 1;
              if (extractedCount >= 25) break;
            }
            if (!extractedCount) throw new Error("Aucun document ou fichier texte pris en charge n’a été trouvé dans cette archive.");
            setStatus(`${extractedCount} fichier(s) lu(s) dans ${file.name}.`);
          } finally {
            await archive.close();
          }
          continue;
        }
        if (!addPart(await readFileForPrompt(file))) break;
      } catch (error) {
        setStatus(`${file.name} : ${error instanceof Error ? error.message : "lecture impossible"}`);
      }
    }
    if (parts.length) {
      setInput((current) => [current, ...parts].filter(Boolean).join("\n\n"));
      setStatus(`${parts.length} contenu(s) de fichier(s) lu(s) et ajouté(s) au message.`);
    }
    if (kind === "document" && fileInputRef.current) fileInputRef.current.value = "";
    if (kind === "audio" && audioInputRef.current) audioInputRef.current.value = "";
    if (kind === "other" && otherInputRef.current) otherInputRef.current.value = "";
    setAttachMenuOpen(false);
  }

  async function addVideoFiles(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files);
    const frames: ImageAttachment[] = [];
    const videoNotes: string[] = [];
    for (const file of selected) {
      if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|m4v|avi|mkv|mpg)$/i.test(file.name)) {
        setStatus(`${file.name} n'est pas reconnu comme vidéo.`);
        continue;
      }
      if (file.size > 80 * 1024 * 1024) {
        setStatus(`${file.name} dépasse la limite de 80 Mo pour l'extraction d'images.`);
        continue;
      }
      setPendingAttachments((current) => [...current, makePendingAttachment(file)]);
      const url = URL.createObjectURL(file);
      try {
        const video = document.createElement("video");
        video.preload = "metadata";
        video.playsInline = true;
        video.src = url;
        await new Promise<void>((resolve, reject) => {
          video.onloadedmetadata = () => resolve();
          video.onerror = () => reject(new Error("Vidéo illisible par ce navigateur."));
        });
        if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error("Durée vidéo inconnue.");

        // Capture the audio track locally, without uploading the original video.
        const captureStream = (video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream }).captureStream
          || (video as HTMLVideoElement & { mozCaptureStream?: () => MediaStream }).mozCaptureStream;
        if (captureStream && typeof MediaRecorder !== "undefined") {
          try {
            video.currentTime = 0;
            video.muted = false;
            video.volume = 0;
            const stream = captureStream.call(video);
            let recorder: MediaRecorder | undefined;
            try {
              await video.play();
              const audioTracks = stream.getAudioTracks();
              if (audioTracks.length) {
                const audioStream = new MediaStream(audioTracks);
                const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
                  ? "audio/webm;codecs=opus"
                  : MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
                if (!mimeType) throw new Error("Ce navigateur ne sait pas encoder la piste audio en WebM.");
                recorder = new MediaRecorder(audioStream, { mimeType, audioBitsPerSecond: 64_000 });
                const chunks: BlobPart[] = [];
                recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
                const stopped = new Promise<void>((resolve) => { recorder!.addEventListener("stop", () => resolve(), { once: true }); });
                recorder.start(1000);
                const audioDuration = Math.min(video.duration, 180);
                try {
                  await new Promise<void>((resolve, reject) => {
                    let finished = false;
                    const cleanup = () => {
                      window.clearTimeout(limit);
                      video.removeEventListener("ended", finish);
                      video.removeEventListener("error", fail);
                    };
                    const finish = () => {
                      if (finished) return;
                      finished = true;
                      cleanup();
                      video.pause();
                      if (recorder && recorder.state !== "inactive") recorder.stop();
                      resolve();
                    };
                    const fail = () => {
                      if (finished) return;
                      finished = true;
                      cleanup();
                      reject(new Error("Lecture de la piste audio impossible."));
                    };
                    const limit = window.setTimeout(finish, audioDuration * 1000 + 500);
                    video.addEventListener("ended", finish, { once: true });
                    video.addEventListener("error", fail, { once: true });
                  });
                } catch (error) {
                  if (recorder.state !== "inactive") recorder.stop();
                  await stopped;
                  throw error;
                }
                await stopped;
                const audioBlob = new Blob(chunks, { type: mimeType });
                if (audioBlob.size > 4 * 1024 * 1024) throw new Error("La piste audio extraite dépasse 4 Mo.");
                if (audioBlob.size) {
                  const audioFile = new File([audioBlob], file.name.replace(/\.[^.]+$/, "") + ".audio.webm", { type: mimeType });
                  const form = new FormData();
                  form.append("file", audioFile, audioFile.name);
                  const response = await fetch("/api/files/extract", { method: "POST", body: form });
                  const data = await response.json() as { ok?: boolean; text?: string; error?: string };
                  if (!response.ok || !data.ok || !data.text) throw new Error(data.error || "Transcription audio vidéo impossible.");
                  videoNotes.push(`[Transcription audio de ${file.name}${video.duration > 180 ? " — premières 3 minutes seulement" : ""}]
${data.text}`);
                }
              } else {
                video.pause();
                videoNotes.push(`[Aucune piste audio détectée dans ${file.name}]`);
              }
            } finally {
              if (recorder && recorder.state !== "inactive") recorder.stop();
              stream.getTracks().forEach((track) => track.stop());
            }
          } catch (error) {
            videoNotes.push(`[Audio de ${file.name} non transcrit : ${error instanceof Error ? error.message : "indisponible"}]`);
          }
        } else {
          videoNotes.push(`[Ce navigateur ne permet pas l'extraction audio de ${file.name}]`);
        }

        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Extraction des images impossible.");
        const count = Math.min(4, Math.max(1, Math.ceil(video.duration / 15)));
        for (let frame = 0; frame < count; frame++) {
          video.currentTime = Math.min(Math.max(0.05, video.duration * (frame + 0.5) / count), Math.max(0, video.duration - 0.05));
          await new Promise<void>((resolve, reject) => {
            video.onseeked = () => resolve();
            video.onerror = () => reject(new Error("Impossible de lire une image de la vidéo."));
          });
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          frames.push({ dataUrl: canvas.toDataURL("image/jpeg", 0.78), mimeType: "image/jpeg", name: `${file.name} · image ${frame + 1}` });
        }
      } catch (error) {
        setStatus(`${file.name} : ${error instanceof Error ? error.message : "extraction impossible"}`);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    if (frames.length) {
      const room = Math.max(0, 4 - pendingImages.length);
      setPendingImages((current) => [...current, ...frames.slice(0, room)]);
      setInput((current) => [current, "Analyse les images extraites de la ou des vidéos jointes. Ce sont des échantillons visuels, pas une lecture continue.", ...videoNotes].filter(Boolean).join("\n\n"));
      setStatus(`${Math.min(frames.length, room)} image(s) extraite(s) et piste(s) audio traitée(s) quand possible.`);
    } else if (videoNotes.length) {
      setInput((current) => [current, ...videoNotes].filter(Boolean).join("\n\n"));
    }
    if (videoInputRef.current) videoInputRef.current.value = "";
    setAttachMenuOpen(false);
  }

  async function addTextFiles(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files);
    const accepted = selected.filter((file) => !file.type.startsWith("image/") && !/\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$/i.test(file.name));
    if (accepted.length !== selected.length) setStatus("Pour ajouter une photo, utilise le bouton Photos.");
    if (accepted.length) await addExtractedFiles(accepted, "document");
  }
  function openUserMessageMenu(index: number, x: number, y: number) {
    const menuWidth = 248, menuHeight = 250, margin = 12;
    setUserMessageMenu({
      index,
      x: Math.max(margin, Math.min(x, window.innerWidth - menuWidth - margin)),
      y: Math.max(margin, Math.min(y, window.innerHeight - menuHeight - margin))
    });
  }
  function editUserMessage(index: number) {
    if (!active || busy) return;
    const message = active.messages[index];
    if (!message || message.role !== "user") return;
    updateConversation(active.id, (item) => ({ ...item, messages: item.messages.slice(0, index), updatedAt: Date.now() }));
    setInput(message.content);
    setPendingImages(message.images || []);
    setPendingAttachments((message.attachments || []).map((attachment) => ({
      ...attachment, id: crypto.randomUUID(), previewUrl: attachmentUrl(attachment.pathname)
    })));
    setUserMessageMenu(null);
    requestAnimationFrame(() => document.getElementById("message-input")?.focus());
  }
  async function copyMessage(content: string) {
    try { await navigator.clipboard.writeText(content); setStatus("Réponse copiée"); }
    catch { setStatus("Copie impossible depuis ce navigateur"); }
  }
  async function shareMessage(content: string) {
    try {
      if (navigator.share) await navigator.share({ title: "Réponse de ZODIX", text: content });
      else await navigator.clipboard.writeText(content);
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") setStatus("Partage indisponible");
    }
  }
  async function regenerate(index: number) {
    if (!active || busy) return;
    const prior = active.messages.slice(0, index);
    const lastUser = prior.map((message, i) => message.role === "user" ? i : -1).filter((i) => i >= 0).at(-1);
    if (lastUser === undefined) return;
    const history = prior.slice(0, lastUser).slice(-10);
    const userMessage = prior[lastUser];
    setBusy(true); setActivityOpen(false); setActivitySteps(["Régénération demandée", "Demande transmise au fournisseur IA"]);
    const controller = new AbortController(); requestControllerRef.current = controller;
    updateConversation(active.id, (item) => ({ ...item, messages: item.messages.slice(0, index), updatedAt: Date.now() }));
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ message: userMessage.content, history, images: (userMessage.images || []).map(({ dataUrl, mimeType }) => ({ dataUrl, mimeType })) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossible de régénérer la réponse");
      updateConversation(active.id, (item) => ({ ...item, messages: [...item.messages, { role: "assistant", content: data.reply }], updatedAt: Date.now() }));
      setActivitySteps((steps) => [...steps, `Réponse régénérée · ${data.provider === "openrouter" ? "OpenRouter" : "OpenAI"} · ${data.model}`]);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      updateConversation(active.id, (item) => ({ ...item, messages: [...item.messages, { role: "assistant", content: error instanceof Error ? error.message : "Erreur pendant la régénération." }], updatedAt: Date.now() }));
    } finally { if (requestControllerRef.current === controller) requestControllerRef.current = null; setBusy(false); }
  }

  function stopGeneration() {
    const controller = requestControllerRef.current;
    if (!controller) return;
    controller.abort(); requestControllerRef.current = null;
    setBusy(false);
    setActivitySteps((steps) => [...steps, "Génération arrêtée à ta demande"]);
    const id = activeId;
    if (id) updateConversation(id, (item) => ({ ...item, messages: [...item.messages, { role: "assistant", content: "Réponse interrompue." }], updatedAt: Date.now() }));
  }

  async function send(event?: FormEvent<HTMLFormElement>, suggestedText?: string) {
    event?.preventDefault();
    const text = (suggestedText ?? input).trim();
    if ((!text && !pendingImages.length && !pendingAttachments.length) || busy || !active) return;
    if (imageProcessing > 0) { setStatus("Préparation de la photo en cours… attends que l’aperçu soit prêt avant l’envoi."); return; }
    const images = pendingImages;
    const pending = pendingAttachments;
    const id = active.id;
    const history = active.messages.slice(-10);
    setBusy(true); setActivityOpen(false);
    setActivitySteps(["Préparation des pièces jointes", "Envoi du message à ZODIX"]);
    const controller = new AbortController(); requestControllerRef.current = controller;
    let messageAdded = false;
    try {
      let sessionId = "";
      const storedAttachments: MessageAttachment[] = [];
      for (const item of pending) {
        if (item.pathname) {
          storedAttachments.push({ pathname: item.pathname, name: item.name, contentType: item.contentType, size: item.size, kind: item.kind });
          continue;
        }
        if (!item.file) throw new Error("Le fichier " + item.name + " n’est plus disponible. Retire-le puis ajoute-le à nouveau.");
        if (!sessionId) {
          const sessionResponse = await fetch("/api/files/session", { cache: "no-store" });
          const sessionData = await sessionResponse.json() as { sessionId?: string; error?: string };
          if (!sessionResponse.ok || !sessionData.sessionId) throw new Error(sessionData.error || "Impossible de préparer le stockage des pièces jointes.");
          sessionId = sessionData.sessionId;
        }
        const blob = await upload("sessions/" + sessionId + "/" + encodeURIComponent(item.name), item.file, {
          access: "private", handleUploadUrl: "/api/files/upload", clientPayload: JSON.stringify({ sessionId }),
          multipart: item.size > 5 * 1024 * 1024, contentType: item.contentType
        });
        const stored = { pathname: blob.pathname, name: item.name, contentType: item.contentType, size: item.size, kind: item.kind };
        storedAttachments.push(stored);
        setPendingAttachments((current) => current.map((candidate) => candidate.id === item.id ? { ...candidate, ...stored, file: undefined } : candidate));
      }

      const messageContent = text || "Analyse les pièces jointes.";
      const latestImageMessage = images.length ? -1 : history.reduce((last, message, index) => message.images?.length ? index : last, -1);
      const requestHistory = history.map((message, index) => ({ ...message, images: index === latestImageMessage ? message.images : undefined }));
      const userMessages = [...active.messages, {
        role: "user" as const, content: messageContent, images,
        ...(storedAttachments.length ? { attachments: storedAttachments } : {})
      }];
      updateConversation(id, (item) => ({
        ...item,
        title: item.title === "Nouvelle discussion" ? messageContent.slice(0, 38) + (messageContent.length > 38 ? "…" : "") : item.title,
        messages: userMessages, updatedAt: Date.now()
      }));
      messageAdded = true;
      setInput(""); setPendingImages([]);
      pending.forEach((item) => { if (item.previewUrl.startsWith("blob:")) URL.revokeObjectURL(item.previewUrl); });
      setPendingAttachments([]);
      requestAnimationFrame(() => {
        const field = document.getElementById("message-input") as HTMLTextAreaElement | null;
        if (field) { field.style.height = "38px"; field.scrollTop = 0; }
      });
      setActivitySteps(["Pièces jointes enregistrées", "Demande transmise au fournisseur IA"]);
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ message: messageContent, history: requestHistory, images: images.map(({ dataUrl, mimeType }) => ({ dataUrl, mimeType })) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Erreur inconnue");
      updateConversation(id, (item) => ({ ...item, messages: [...item.messages, { role: "assistant", content: data.reply }], updatedAt: Date.now() }));
      setActivitySteps((steps) => [...steps, "Réponse reçue de " + (data.provider === "openrouter" ? "OpenRouter" : "OpenAI") + " · modèle " + data.model]);
      setReady(true); setStatus((data.provider === "openrouter" ? "OpenRouter" : "OpenAI") + " connecté · modèle " + data.model);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      const message = error instanceof Error ? error.message : "Impossible de transmettre les pièces jointes.";
      if (messageAdded) updateConversation(id, (item) => ({ ...item, messages: [...item.messages, { role: "assistant", content: message }], updatedAt: Date.now() }));
      else setStatus(message);
      setReady(false);
    } finally {
      if (requestControllerRef.current === controller) requestControllerRef.current = null;
      setBusy(false);
    }
  }

  if (!authReady) {
    return <main className="zodix-auth-screen"><div className="zodix-auth-card"><div className="zodix-auth-logo">Z</div><h1>ZODIX</h1><p>Prépare ton espace personnel…</p><div className="zodix-auth-spinner" /></div></main>;
  }

  if (!accountUser) {
    return <main className="zodix-auth-screen"><div className="zodix-auth-card"><div className="zodix-auth-logo">Z</div><h1>Bienvenue sur ZODIX</h1><p>Connecte-toi avec ton compte Google pour accéder à ton espace ZODIX.</p>{nativeAuthAvailable === true ? <button className="zodix-google-login" type="button" onClick={() => void handleGoogleAccount()} disabled={accountBusy}><span className="google-mark">G</span>{accountBusy ? "Connexion en cours…" : "Continuer avec Google"}</button> : nativeAuthAvailable === false ? <div className="zodix-google-button-container" ref={googleButtonContainerRef} aria-label="Connexion avec Google" aria-busy={accountBusy} /> : <p role="status">Préparation de la connexion Google…</p>}{accountNotice && <p className="zodix-auth-error" role="alert">{accountNotice}</p>}<small>Ton compte Google sert uniquement à te connecter à ZODIX. OpenRouter reste indépendant.</small></div></main>;
  }

  return (
    <main
      className={`chatgpt-shell ${sidebarOpen ? "" : "sidebar-collapsed"}`}
      onTouchStart={(event) => {
        if (window.matchMedia("(min-width: 721px)").matches) return;
        const touch = event.touches[0];
        touchStartRef.current = { x: touch.clientX, y: touch.clientY, target: null };
      }}
      onTouchEnd={(event) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (!start || window.matchMedia("(min-width: 721px)").matches) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dy) > 80 || Math.abs(dx) < 65) return;
        if (!sidebarOpen && dx > 65) setSidebarOpen(true);
        else if (sidebarOpen && dx < -65) setSidebarOpen(false);
      }}
    >
      <aside className="sidebar">
        <div className="sidebar-top">
          <button className="icon-button" type="button" onClick={() => setSidebarOpen(false)} aria-label="Réduire le menu" title="Réduire le menu"><Icon name="menu" /></button>
          <button className="icon-button" type="button" onClick={startNewChat} aria-label="Nouvelle discussion" title="Nouvelle discussion"><Icon name="plus" /></button>
        </div>
        <input className="history-search" type="search" value={historyQuery} onChange={(event) => setHistoryQuery(event.target.value)} placeholder="Rechercher une conversation…" aria-label="Rechercher dans l'historique" />
        <nav className="conversation-list" aria-label="Historique des conversations">
          {visibleConversations.length ? visibleConversations.map((item) => <div key={item.id} className={`conversation-item-wrap ${revealedDeleteId === item.id ? "delete-revealed" : ""}`} onTouchStart={(event) => { const touch = event.touches[0]; conversationTouchRef.current = { id: item.id, x: touch.clientX, y: touch.clientY }; }} onTouchEnd={(event) => { const start = conversationTouchRef.current; conversationTouchRef.current = null; if (!start || start.id !== item.id) return; const touch = event.changedTouches[0]; const dx = touch.clientX - start.x; const dy = touch.clientY - start.y; if (Math.abs(dy) > 35 || Math.abs(dx) < 45) return; if (dx < -45) setRevealedDeleteId(item.id); else if (dx > 45) setRevealedDeleteId(null); }}>
            <button type="button" className={`conversation-item ${item.id === activeId ? "active" : ""}`} onClick={() => { setActiveId(item.id); setRevealedDeleteId(null); }} title={item.title}><Icon name="message-square" size={15} /><span className="conversation-title">{item.title}</span></button>
            <button type="button" className="conversation-delete-button" onClick={() => deleteConversation(item.id)} disabled={busy && item.id === activeId} aria-label={`Supprimer la conversation : ${item.title}`} title="Supprimer cette conversation"><Icon name="trash" size={15} /></button>
          </div>) : <p className="history-empty">Aucune conversation trouvée.</p>}
        </nav>
        
      </aside>
      {sidebarOpen && <button className="sidebar-backdrop" type="button" aria-label="Revenir à la discussion" onClick={() => setSidebarOpen(false)} />}
      <section className="main-chat">
        <header className="chat-topbar">
          <div className="topbar-left">
            <button className="icon-button" type="button" onClick={() => setSidebarOpen((open) => !open)} aria-label="Ouvrir ou fermer le menu" title="Menu"><Icon name="menu" /></button><span className="topbar-brand">ZODIX</span>
          </div>
          <div className="topbar-right"><div className="account-menu-wrap" ref={accountMenuRef}><button className="account-button" type="button" onClick={() => setAccountMenuOpen((open) => !open)} disabled={accountBusy} aria-expanded={accountMenuOpen} aria-haspopup="menu" title="Ouvrir les options du compte ZODIX"><span className="google-mark">G</span><span>{accountUser.displayName || accountUser.email || "Mon compte"}</span></button>{accountMenuOpen && <div className="zodix-account-popover" role="menu"><strong>{accountUser.displayName || "Compte ZODIX"}</strong><span>{accountUser.email}</span><button type="button" role="menuitem" onClick={() => void handleGoogleAccount()} disabled={accountBusy}>Se déconnecter</button></div>}</div><span className={`connection-label ${statusTone}`} title={status}><i />{ready ? "En ligne" : "Connexion…"}</span><button className="icon-button" type="button" onClick={renameActiveChat} disabled={!active || busy} title="Renommer la conversation" aria-label="Renommer la conversation"><Icon name="edit" /></button><button className="update-button" type="button" onClick={() => void checkForUpdates(true)} disabled={checkingUpdate} title={updateStatus} aria-label="Mettre à jour ZODIX"><Icon name="refresh" size={16} /><span>{checkingUpdate ? "Vérification…" : "Mettre à jour"}</span></button></div>
        </header>
        {accountNotice && <div className="account-notice" role="status">{accountNotice}</div>}
        <div className="conversation-viewport">
          <div className={`messages-container ${messages.length <= 1 ? "welcome-state" : ""}`}>
            {messages.length <= 1 ? <div className="welcome-panel">
              <h1>Que puis-je faire pour toi ?</h1><p>Pose une question, partage une idée ou lance un projet.</p>
              <div className="suggestion-grid">
                <button type="button" disabled={busy} onClick={() => void send(undefined, "Aide-moi à organiser ma journée")}><strong>Organiser ma journée</strong><span>Planifier et prioriser mes tâches</span></button>
                <button type="button" disabled={busy} onClick={() => void send(undefined, "Explique-moi un sujet simplement")}><strong>Apprendre quelque chose</strong><span>Comprendre un sujet étape par étape</span></button>
                <button type="button" disabled={busy} onClick={() => void send(undefined, "Aide-moi à écrire un texte")}><strong>Écrire un texte</strong><span>Rédiger, corriger ou reformuler</span></button>
                <button type="button" disabled={busy} onClick={() => void send(undefined, "Aide-moi sur mon projet")}><strong>Faire avancer un projet</strong><span>Réfléchir et passer à l&apos;action</span></button>
              </div>
            </div> : <div className="message-stack">
              {messages.map((message, index) => <div className="message-entry" key={index}>
                {!busy && index === activityAnchorIndex && activitySteps.length > 0 && <div className="activity-inline activity-before-reply" role="status" aria-live="polite"><span className="thinking-orb" /><button type="button" className="activity-toggle" onClick={() => setActivityOpen((open) => !open)} aria-expanded={activityOpen}>Historique d’activité <span className="activity-chevron">{activityOpen ? "⌃" : "⌄"}</span></button>{activityOpen && <ul className="activity-list">{activitySteps.map((step, stepIndex) => <li key={`${stepIndex}-${step}`}>{step}</li>)}</ul>}</div>}
                <article className={`message-row ${message.role}`}>
                <div className="message-body">
                  {message.attachments?.length ? (
                    <div className={`message-attachments ${message.role}`} aria-label="Fichiers joints">
                      {message.attachments.map((attachment, attachmentIndex) => {
                        const src = attachmentUrl(attachment.pathname);
                        const key = attachment.pathname + "-" + attachmentIndex;
                        if (attachment.kind === "image") return <div className="message-attachment-media" key={key}><img src={src} alt={attachment.name} loading="lazy" /><a href={src} target="_blank" rel="noreferrer">{attachment.name}</a></div>;
                        if (attachment.kind === "video") return <div className="message-attachment-media video" key={key}><video src={src} controls playsInline preload="metadata" aria-label={attachment.name} /><span>{attachment.name} · {formatFileSize(attachment.size)}</span></div>;
                        if (attachment.kind === "audio") return <div className="message-attachment-audio" key={key}><strong>{attachment.name}</strong><audio src={src} controls preload="metadata" /></div>;
                        return <div className="message-attachment-file" key={key}>
                          {attachment.contentType === "application/pdf" || /\.pdf$/i.test(attachment.name) ? <iframe src={src} title={attachment.name} loading="lazy" /> : null}
                          <a href={src} target="_blank" rel="noreferrer"><span className="attachment-file-icon">{attachment.name.split(".").pop()?.slice(0, 5).toUpperCase() || "FILE"}</span><span><strong>{attachment.name}</strong><small>{attachment.contentType} · {formatFileSize(attachment.size)}</small></span></a>
                        </div>;
                      })}
                    </div>
                  ) : message.images?.length ? <div className={`message-images ${message.role}`} aria-label="Images envoyées">{message.images.map((image, imageIndex) => <img key={imageIndex} src={image.dataUrl} alt={image.name || "Image jointe"} />)}</div> : null}
                  <div
                    className={`message-content ${message.role}`}
                    {...(message.role === "user" ? {
                      "data-user-message-index": index,
                      onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => {
                        event.preventDefault();
                        openUserMessageMenu(index, event.clientX, event.clientY);
                      },
                      onTouchStart: (event: React.TouchEvent<HTMLDivElement>) => {
                        const touch = event.touches[0];
                        const x = touch.clientX;
                        const y = touch.clientY;
                        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                        longPressTimerRef.current = setTimeout(() => openUserMessageMenu(index, x, y), 500);
                      },
                      onTouchMove: () => { if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current); },
                      onTouchEnd: () => { if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current); },
                      onTouchCancel: () => { if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current); },
                      onDragStart: (event: React.DragEvent<HTMLDivElement>) => event.preventDefault(),
                      onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
                        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                          event.preventDefault();
                          const rect = event.currentTarget.getBoundingClientRect();
                          openUserMessageMenu(index, rect.left + rect.width / 2, rect.bottom);
                        }
                      },
                      tabIndex: 0,
                      role: "button",
                      "aria-label": "Options du message envoyé"
                    } : {})}
                  >
                    {message.role === "assistant" ? <AssistantContent content={message.content} /> : message.content}
                  </div>
                  {message.role === "assistant" && index > 0 && <div className="message-actions" aria-label="Actions sur la réponse">
                    <button type="button" onClick={() => void copyMessage(message.content)} title="Copier la réponse" aria-label="Copier la réponse"><Icon name="copy" size={15} /></button>
                    <button type="button" onClick={() => void regenerate(index)} disabled={busy} title="Régénérer la réponse" aria-label="Régénérer la réponse"><Icon name="refresh" size={15} /></button>
                    <button type="button" onClick={() => void shareMessage(message.content)} title="Partager la réponse" aria-label="Partager la réponse"><Icon name="share" size={15} /></button>
                  </div>}
                  {message.role === "assistant" && index > 0 && <div className="response-prompts" aria-label="Suggestions de suivi">
                    <button type="button" onClick={() => { setInput("Peux-tu approfondir ta réponse précédente ?"); document.getElementById("message-input")?.focus(); }}><Icon name="sparkles" size={13} /> Approfondir</button>
                    <button type="button" onClick={() => { setInput("Donne-moi un exemple concret de ta réponse précédente."); document.getElementById("message-input")?.focus(); }}>Exemple</button>
                    <button type="button" onClick={() => { setInput("Résume ta réponse précédente en quelques points."); document.getElementById("message-input")?.focus(); }}>Résumé</button>
                  </div>}
                </div>
              </article>
                {busy && index === activityAnchorIndex && activitySteps.length > 0 && <div className="activity-inline activity-after-user" role="status" aria-live="polite"><span className="thinking-orb" /><button type="button" className="activity-toggle" onClick={() => setActivityOpen((open) => !open)} aria-expanded={activityOpen}>ZODIX travaille <span className="activity-chevron">{activityOpen ? "⌃" : "⌄"}</span></button><span className="activity-live">En cours</span>{activityOpen && <ul className="activity-list">{activitySteps.map((step, stepIndex) => <li key={`${stepIndex}-${step}`}>{step}</li>)}</ul>}</div>}
                </div>)}
              {busy && latestAssistantIndex === -1 && latestUserIndex === -1 && <div className="message-entry"><div className="activity-inline" role="status" aria-live="polite"><span className="thinking-orb" /><button type="button" className="activity-toggle" onClick={() => setActivityOpen((open) => !open)} aria-expanded={activityOpen}>ZODIX travaille <span className="activity-chevron">{activityOpen ? "⌃" : "⌄"}</span></button><span className="activity-live">En cours</span>{activityOpen && <ul className="activity-list">{activitySteps.map((step, index) => <li key={`${index}-${step}`}>{step}</li>)}</ul>}</div></div>}
            {userMessageMenu && active?.messages[userMessageMenu.index]?.role === "user" && (
              <div className="user-message-menu-backdrop" onClick={() => setUserMessageMenu(null)} onContextMenu={(event) => { event.preventDefault(); setUserMessageMenu(null); }}>
                <div className="user-message-context-menu" style={{ left: userMessageMenu.x, top: userMessageMenu.y }} role="menu" aria-label="Actions sur ton message" onClick={(event) => event.stopPropagation()}>
                  <div className="user-message-menu-date">Message envoyé</div>
                  <button type="button" role="menuitem" onClick={() => { void copyMessage(active.messages[userMessageMenu.index].content); setUserMessageMenu(null); }}><Icon name="copy" size={20} />Copier</button>
                  <button type="button" role="menuitem" disabled={busy} onClick={() => editUserMessage(userMessageMenu.index)}><Icon name="edit" size={20} />Modifier le message</button>
                  <button type="button" role="menuitem" onClick={() => { void shareMessage(active.messages[userMessageMenu.index].content); setUserMessageMenu(null); }}><Icon name="share" size={20} />Partager le prompt</button>
                </div>
              </div>
            )}
              <div ref={chatEndRef} />
            </div>}
          </div>
        </div>
        <div className="composer-area">
          <form className="chat-composer" onSubmit={send}>
            <label className="sr-only" htmlFor="message-input">Message à ZODIX</label>
            <input ref={imageInputRef} type="file" accept="image/*,.heic,.heif,.avif,.tif,.tiff,.bmp,.gif" multiple hidden onChange={(event) => { void addImages(event.target.files, true); setAttachMenuOpen(false); }} />
            <input ref={cameraInputRef} type="file" accept="image/*,.heic,.heif,.avif" capture="environment" hidden onChange={(event) => { void addImages(event.target.files, true); setAttachMenuOpen(false); }} />
            <input ref={fileInputRef} type="file" multiple hidden onChange={(event) => { void addTextFiles(event.target.files); setAttachMenuOpen(false); }} />
            <input ref={audioInputRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.mpga,.opus,.webm" multiple hidden onChange={(event) => { void addExtractedFiles(event.target.files, "audio"); }} />
            <input ref={videoInputRef} type="file" accept="video/*,.mp4,.mov,.webm,.m4v,.avi,.mkv,.mpg" multiple hidden onChange={(event) => { void addVideoFiles(event.target.files); }} />
            <input ref={otherInputRef} type="file" multiple hidden onChange={(event) => { void addExtractedFiles(event.target.files, "other"); }} />
            {pendingAttachments.length > 0 && <div className="composer-attachments" aria-label="Pièces jointes en attente">
              {pendingAttachments.map((item) => <div className={`composer-attachment-card ${item.kind}`} key={item.id}>
                {item.kind === "image" ? <div className="composer-image-preview"><span>Aperçu de la photo</span><img src={item.previewUrl} alt={"Aperçu de " + item.name} /><small>{item.name} · {formatFileSize(item.size)}</small></div> : null}
                {item.kind === "video" ? <video src={item.previewUrl} controls playsInline preload="metadata" /> : null}
                {item.kind === "audio" ? <div className="composer-audio"><strong>{item.name}</strong><audio src={item.previewUrl} controls /></div> : null}
                {item.kind === "document" || item.kind === "file" ? <div className="composer-file"><span className="attachment-file-icon">{item.name.split(".").pop()?.slice(0, 5).toUpperCase() || "FILE"}</span><span><strong>{item.name}</strong><small>{item.contentType} · {formatFileSize(item.size)}</small></span></div> : null}
                <button type="button" aria-label={"Retirer " + item.name} onClick={() => {
                  if (item.previewUrl.startsWith("blob:")) URL.revokeObjectURL(item.previewUrl);
                  setPendingAttachments((all) => all.filter((candidate) => candidate.id !== item.id));
                  if (item.kind === "image") setPendingImages((all) => all.filter((image) => image.name !== item.name));
                }}>×</button>
              </div>)}
            </div>}
            <div className="composer-actions">
              <div className="attach-menu-wrap" ref={attachMenuRef}>
                <button className="attach-plus" type="button" onClick={() => setAttachMenuOpen((open) => !open)} disabled={busy} aria-label="Ajouter des pièces jointes" aria-expanded={attachMenuOpen} title="Ajouter"><Icon name="plus" size={24} /></button>
                {attachMenuOpen && <div className="attach-menu" role="menu">
                  <button type="button" role="menuitem" onClick={() => cameraInputRef.current?.click()}><span className="attach-menu-icon"><Icon name="camera" /></span> Appareil photo</button>
                  <button type="button" role="menuitem" onClick={() => imageInputRef.current?.click()}><span className="attach-menu-icon"><Icon name="image" /></span> Photos</button>
                  <button type="button" role="menuitem" onClick={() => fileInputRef.current?.click()}><span className="attach-menu-icon"><Icon name="file-text" /></span> Documents et fichiers</button>
                  <button type="button" role="menuitem" onClick={() => audioInputRef.current?.click()}><span className="attach-menu-icon">♫</span> Musique / audio</button>
                  <button type="button" role="menuitem" onClick={() => videoInputRef.current?.click()}><span className="attach-menu-icon">▶</span> Vidéos</button>
                  <button type="button" role="menuitem" onClick={() => otherInputRef.current?.click()}><span className="attach-menu-icon">＋</span> Autres formats</button>
                </div>}
              </div>
            <textarea id="message-input" value={input} onChange={(event) => setInput(event.target.value)} onInput={(event) => { const field = event.currentTarget; field.style.height = "auto"; field.style.height = `${Math.min(field.scrollHeight, 220)}px`; }} onFocus={(event) => { window.setTimeout(() => event.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" }), 80); }} placeholder="Écris un message à ZODIX" rows={1} enterKeyHint="enter" aria-label="Message à ZODIX" onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
              <button className={`send-button ${busy ? "stop-generation-button" : ""}`} disabled={!busy && (imageProcessing > 0 || (!input.trim() && !pendingImages.length && !pendingAttachments.length))} type={busy ? "button" : "submit"} onClick={busy ? stopGeneration : undefined} aria-label={busy ? "Arrêter la génération" : "Envoyer le message"} title={busy ? "Arrêter" : "Envoyer"}><Icon name={busy ? "stop" : "send"} size={18} /></button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
