import type { Dispatch, FormEvent, RefObject, SetStateAction } from "react";
import { upload } from "@vercel/blob/client";
import type { Conversation, ImageAttachment, MessageAttachment, PendingAttachment } from "./attachments";

export type ChatActionsContext = {
  active: Conversation | undefined;
  busy: boolean;
  input: string;
  pendingImages: ImageAttachment[];
  pendingAttachments: PendingAttachment[];
  imageProcessing: number;
  activeId: string;
  requestControllerRef: RefObject<AbortController | null>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setActivityOpen: Dispatch<SetStateAction<boolean>>;
  setActivitySteps: Dispatch<SetStateAction<string[]>>;
  setStatus: Dispatch<SetStateAction<string>>;
  setInput: Dispatch<SetStateAction<string>>;
  setPendingImages: Dispatch<SetStateAction<ImageAttachment[]>>;
  setPendingAttachments: Dispatch<SetStateAction<PendingAttachment[]>>;
  setReady: Dispatch<SetStateAction<boolean>>;
  updateConversation: (id: string, transform: (item: Conversation) => Conversation) => void;
};

export function createChatActions(context: ChatActionsContext) {
  const { active, busy, input, pendingImages, pendingAttachments, imageProcessing, activeId, requestControllerRef, setBusy, setActivityOpen, setActivitySteps, setStatus, setInput, setPendingImages, setPendingAttachments, setReady, updateConversation } = context;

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

  return { regenerate, stopGeneration, send };
}
