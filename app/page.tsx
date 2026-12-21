"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getRedirectResult, onAuthStateChanged, type User } from "firebase/auth";
import { firebaseAuth } from "./firebase";
import { ChatView } from "./chat-ui";
import { attachmentUrl, createAttachmentActions, type Conversation, type ImageAttachment, type Message, type PendingAttachment } from "./attachments";
import { describeAuthError, type ZodiNativeBridge } from "./auth-errors";
import { createGoogleAccountHandler } from "./google-account";
import { deleteCloudConversation, loadCloudConversations, mergeConversations, saveCloudConversation, type CloudStatus } from "./cloud-backup";
import { checkForUpdatesImpl } from "./updater";
import { createChatActions } from "./chat-actions";

type Health = { ok?: boolean; aiConfigured?: boolean; provider?: string; providers?: string[]; model?: string; modelFallbacks?: string[] };

const welcome = (): Message[] => [{ role: "assistant", content: "Salut ! Je suis ZODIX. Comment puis-je t'aider aujourd'hui ?" }];
const createConversation = (): Conversation => ({ id: crypto.randomUUID(), title: "Nouvelle discussion", messages: welcome(), updatedAt: Date.now() });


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
  const [cloudStatus, setCloudStatus] = useState<CloudStatus | "">("");
  const cloudUidRef = useRef<string | null>(null);
  const cloudSessionUidRef = useRef<string | null>(null);
  const cloudSavedRef = useRef(new Map<string, number>());
  const [nativeAuthAvailable, setNativeAuthAvailable] = useState<boolean | null>(null);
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
    const hasBridge = () => Boolean(nativeWindow.ZodiNative?.signInWithGoogle);
    if (hasBridge()) { setNativeAuthAvailable(true); return; }
    setNativeAuthAvailable(false);
    // The Linux and Windows WebViews inject the native bridge after the page load event.
    // Listen and poll briefly so the sign-in button switches to the native Google flow.
    let poll = 0;
    function onBridgeReady() {
      if (!hasBridge()) return;
      setNativeAuthAvailable(true);
      window.clearInterval(poll);
      window.removeEventListener("zodix-native-ready", onBridgeReady);
    }
    window.addEventListener("zodix-native-ready", onBridgeReady);
    poll = window.setInterval(onBridgeReady, 200);
    const giveUp = window.setTimeout(() => {
      window.clearInterval(poll);
      window.removeEventListener("zodix-native-ready", onBridgeReady);
    }, 8000);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(giveUp);
      window.removeEventListener("zodix-native-ready", onBridgeReady);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Finish a Google sign-in that came back from a full-page redirect in a browser.
    void getRedirectResult(firebaseAuth).then((result) => {
      if (!cancelled && result?.user) setAccountNotice("Connexion au compte ZODIX réussie.");
    }).catch((error: unknown) => {
      if (!cancelled) setAccountNotice(describeAuthError(error));
    });
    return () => { cancelled = true; };
  }, []);



  const active = conversations.find((item) => item.id === activeId);
  const messages = active?.messages ?? [];
  const latestAssistantIndex = messages.reduce((latest, message, index) => message.role === "assistant" ? index : latest, -1);
  const latestUserIndex = messages.reduce((latest, message, index) => message.role === "user" ? index : latest, -1);
  // While generating, anchor activity after the current user message; once answered, place it immediately before that answer.
  const activityAnchorIndex = busy ? latestUserIndex : latestAssistantIndex;
  const visibleConversations = conversations.filter((item) => item.messages.some((message) => message.role === "user") && (item.title.toLowerCase().includes(historyQuery.trim().toLowerCase()) || item.messages.some((message) => message.content.toLowerCase().includes(historyQuery.trim().toLowerCase()))));
  const statusTone = /échec|impossible|erreur|indisponible/i.test(status) ? "danger" : ready ? "success" : /vérification|recherche/i.test(status) ? "info" : "warning";

  useEffect(() => {
    const initial = [createConversation()];
    setConversations(initial); setActiveId(initial[0].id);
    // Drop the old browser copy: conversations now live only on the Google account.
    try { localStorage.removeItem("zodi-conversations-v2"); } catch {}
  }, []);
  useEffect(() => {
    const user = accountUser;
    const uid = user?.uid ?? null;
    if (cloudSessionUidRef.current === uid) return;
    cloudSessionUidRef.current = uid;
    cloudUidRef.current = null;
    cloudSavedRef.current = new Map();
    setCloudStatus("");
    // Each Google account has its own list: clear the screen before loading that account.
    const draft = createConversation();
    setConversations([draft]);
    setActiveId(draft.id);
    setInput("");
    setPendingImages([]);
    setPendingAttachments((items) => { items.forEach((item) => { if (item.previewUrl.startsWith("blob:")) URL.revokeObjectURL(item.previewUrl); }); return []; });
    if (!user) return;
    let cancelled = false;
    setCloudStatus("loading");
    // Show only the conversations saved on this Google account.
    void user.getIdToken().then((idToken) => loadCloudConversations(idToken)).then((remote) => {
      if (cancelled) return;
      for (const item of remote) cloudSavedRef.current.set(item.id, item.updatedAt);
      cloudUidRef.current = user.uid;
      setConversations((local) => mergeConversations(local, remote));
      setCloudStatus("saved");
    }).catch(() => {
      if (cancelled) return;
      cloudUidRef.current = user.uid;
      setCloudStatus("error");
    });
    return () => { cancelled = true; };
  }, [accountUser]);
  useEffect(() => {
    const user = accountUser;
    if (!user || cloudUidRef.current !== user.uid) return;
    const pending = conversations.filter((item) => item.messages.some((message) => message.role === "user") && cloudSavedRef.current.get(item.id) !== item.updatedAt);
    if (!pending.length) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setCloudStatus("saving");
      void (async () => {
        try {
          const idToken = await user.getIdToken();
          for (const item of pending) {
            await saveCloudConversation(idToken, item);
            cloudSavedRef.current.set(item.id, item.updatedAt);
          }
          if (cloudUidRef.current === user.uid) setCloudStatus("saved");
        } catch {
          if (cloudUidRef.current === user.uid) setCloudStatus("error");
        }
      })();
    }, 1500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [conversations, accountUser]);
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

  const { handleGoogleAccount } = createGoogleAccountHandler({ accountUser, setAccountNotice, setAccountBusy, setAccountMenuOpen });

  const checkForUpdates = useCallback((reload = false) => checkForUpdatesImpl({ checkingUpdateRef, setCheckingUpdate, setUpdateStatus, promptedUpdateBuildRef }, reload), []);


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
    if (!target || (busy && id === activeId) || !window.confirm("Supprimer cette conversation de ton compte Google ?")) return;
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
    if (accountUser) {
      cloudSavedRef.current.delete(id);
      void accountUser.getIdToken().then((idToken) => deleteCloudConversation(idToken, id)).catch(() => setCloudStatus("error"));
    }
  }

  const { addImages, addExtractedFiles, addVideoFiles, addTextFiles } = createAttachmentActions({
    pendingImages, pendingAttachments, input, setPendingImages, setPendingAttachments, setImageProcessing, setStatus, setInput, setAttachMenuOpen,
    imageInputRef, cameraInputRef, fileInputRef, audioInputRef, videoInputRef, otherInputRef
  });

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
  const { regenerate, stopGeneration, send } = createChatActions({ active, busy, input, pendingImages, pendingAttachments, imageProcessing, activeId, requestControllerRef, setBusy, setActivityOpen, setActivitySteps, setStatus, setInput, setPendingImages, setPendingAttachments, setReady, updateConversation });


  if (!authReady) {
    return <main className="zodix-auth-screen"><div className="zodix-auth-card"><div className="zodix-auth-logo">Z</div><h1>ZODIX</h1><p>Prépare ton espace personnel…</p><div className="zodix-auth-spinner" /></div></main>;
  }

  if (!accountUser) {
    return <main className="zodix-auth-screen"><div className="zodix-auth-card"><div className="zodix-auth-logo">Z</div><h1>Bienvenue sur ZODIX</h1><p>Connecte-toi avec ton compte Google pour accéder à ton espace ZODIX.</p><button className="zodix-google-login" type="button" onClick={() => void handleGoogleAccount()} disabled={accountBusy || nativeAuthAvailable === null}><span className="google-mark">G</span>{accountBusy ? "Connexion en cours…" : nativeAuthAvailable === null ? "Préparation de la connexion…" : "Continuer avec Google"}</button>{accountNotice && <p className="zodix-auth-error" role="alert">{accountNotice}</p>}<small>Ton compte Google sert à te connecter et à sauvegarder tes conversations. OpenRouter reste indépendant.</small></div></main>;
  }
  return (
    <ChatView
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
      touchStartRef={touchStartRef}
      historyQuery={historyQuery}
      setHistoryQuery={setHistoryQuery}
      visibleConversations={visibleConversations}
      revealedDeleteId={revealedDeleteId}
      setRevealedDeleteId={setRevealedDeleteId}
      conversationTouchRef={conversationTouchRef}
      activeId={activeId}
      setActiveId={setActiveId}
      deleteConversation={deleteConversation}
      busy={busy}
      active={active}
      ready={ready}
      status={status}
      statusTone={statusTone}
      accountMenuRef={accountMenuRef}
      accountMenuOpen={accountMenuOpen}
      setAccountMenuOpen={setAccountMenuOpen}
      accountBusy={accountBusy}
      handleGoogleAccount={handleGoogleAccount}
      accountUser={accountUser}
      renameActiveChat={renameActiveChat}
      checkForUpdates={checkForUpdates}
      checkingUpdate={checkingUpdate}
      updateStatus={updateStatus}
      accountNotice={accountNotice}
      cloudStatus={cloudStatus}
      messages={messages}
      activityAnchorIndex={activityAnchorIndex}
      activitySteps={activitySteps}
      activityOpen={activityOpen}
      setActivityOpen={setActivityOpen}
      openUserMessageMenu={openUserMessageMenu}
      userMessageMenu={userMessageMenu}
      setUserMessageMenu={setUserMessageMenu}
      longPressTimerRef={longPressTimerRef}
      editUserMessage={editUserMessage}
      copyMessage={copyMessage}
      regenerate={regenerate}
      shareMessage={shareMessage}
      chatEndRef={chatEndRef}
      imageInputRef={imageInputRef}
      cameraInputRef={cameraInputRef}
      fileInputRef={fileInputRef}
      audioInputRef={audioInputRef}
      videoInputRef={videoInputRef}
      otherInputRef={otherInputRef}
      pendingAttachments={pendingAttachments}
      setPendingAttachments={setPendingAttachments}
      pendingImages={pendingImages}
      setPendingImages={setPendingImages}
      input={input}
      setInput={setInput}
      imageProcessing={imageProcessing}
      addImages={addImages}
      addExtractedFiles={addExtractedFiles}
      addVideoFiles={addVideoFiles}
      addTextFiles={addTextFiles}
      stopGeneration={stopGeneration}
      send={send}
      startNewChat={startNewChat}
      attachMenuRef={attachMenuRef}
      attachMenuOpen={attachMenuOpen}
      setAttachMenuOpen={setAttachMenuOpen}
      latestAssistantIndex={latestAssistantIndex}
      latestUserIndex={latestUserIndex} />
  );
}
