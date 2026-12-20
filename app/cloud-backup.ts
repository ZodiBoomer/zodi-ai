import { getApp } from "firebase/app";
import { collection, deleteDoc, doc, getDocs, getFirestore, setDoc } from "firebase/firestore";
import type { Conversation } from "./attachments";

export type CloudStatus = "loading" | "saving" | "saved" | "error";

// Firestore limits one document to 1 MiB. Keep a margin for the JSON envelope and metadata.
const MAX_CONVERSATION_LENGTH = 900000;
const SAFE_ID_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

function safeDocId(id: string) {
  let safe = "";
  for (const character of id) safe += SAFE_ID_CHARACTERS.includes(character) ? character : "_" + character.codePointAt(0)!.toString(16);
  return safe.slice(0, 200) || "conversation";
}

function conversationsCollection(uid: string) {
  return collection(getFirestore(getApp()), "users", uid, "conversations");
}

function conversationDocument(uid: string, conversationId: string) {
  return doc(getFirestore(getApp()), "users", uid, "conversations", safeDocId(conversationId));
}

export function mergeConversations(local: Conversation[], remote: Conversation[]) {
  const byId = new Map<string, Conversation>();
  for (const item of [...remote, ...local]) {
    const existing = byId.get(item.id);
    if (!existing || item.updatedAt > existing.updatedAt) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

// Load every conversation saved on the Google account of this user.
export async function loadCloudConversations(uid: string): Promise<Conversation[]> {
  const snapshot = await getDocs(conversationsCollection(uid));
  const list: Conversation[] = [];
  snapshot.forEach((item) => {
    const raw = item.data().data;
    if (typeof raw !== "string") return;
    try {
      const parsed = JSON.parse(raw) as Conversation;
      if (parsed && typeof parsed.id === "string" && Array.isArray(parsed.messages)) list.push(parsed);
    } catch {}
  });
  return list;
}

export async function saveCloudConversation(uid: string, conversation: Conversation) {
  const data = JSON.stringify(conversation);
  if (data.length > MAX_CONVERSATION_LENGTH) throw new Error("Conversation trop lourde pour la sauvegarde cloud.");
  await setDoc(conversationDocument(uid, conversation.id), {
    data,
    title: conversation.title,
    updatedAt: conversation.updatedAt
  });
}

export async function deleteCloudConversation(uid: string, conversationId: string) {
  await deleteDoc(conversationDocument(uid, conversationId));
}
