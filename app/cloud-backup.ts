import type { Conversation } from "./attachments";

export type CloudStatus = "loading" | "saving" | "saved" | "error";

// Keep a margin below the server limit for the JSON envelope and metadata.
const MAX_CONVERSATION_LENGTH = 900000;

export function mergeConversations(local: Conversation[], remote: Conversation[]) {
  const byId = new Map<string, Conversation>();
  for (const item of [...remote, ...local]) {
    const existing = byId.get(item.id);
    if (!existing || item.updatedAt > existing.updatedAt) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

// Load every conversation saved on the Google account of this user.
export async function loadCloudConversations(idToken: string): Promise<Conversation[]> {
  const response = await fetch("/api/backup", {
    headers: { Authorization: "Bearer " + idToken },
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Lecture de la sauvegarde impossible.");
  const payload = await response.json() as { conversations?: unknown };
  if (!Array.isArray(payload.conversations)) return [];
  return payload.conversations.filter((item): item is Conversation => {
    if (!item || typeof item !== "object") return false;
    const candidate = item as { id?: unknown; messages?: unknown };
    return typeof candidate.id === "string" && Array.isArray(candidate.messages);
  });
}

export async function saveCloudConversation(idToken: string, conversation: Conversation) {
  const data = JSON.stringify(conversation);
  if (data.length > MAX_CONVERSATION_LENGTH) throw new Error("Conversation trop lourde pour la sauvegarde cloud.");
  const response = await fetch("/api/backup", {
    method: "POST",
    headers: { Authorization: "Bearer " + idToken, "Content-Type": "application/json" },
    body: JSON.stringify({ conversation })
  });
  if (!response.ok) throw new Error("Enregistrement de la sauvegarde impossible.");
}

export async function deleteCloudConversation(idToken: string, conversationId: string) {
  const response = await fetch("/api/backup?id=" + encodeURIComponent(conversationId), {
    method: "DELETE",
    headers: { Authorization: "Bearer " + idToken }
  });
  if (!response.ok) throw new Error("Suppression de la sauvegarde impossible.");
}
