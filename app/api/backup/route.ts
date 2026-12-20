import { del, get, list, put } from "@vercel/blob";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public Firebase web API key, also used by the browser client (app/firebase.ts).
const FIREBASE_API_KEY = "AIzaSyBHQ0XL_5oR-kN_0lGDLw34yZOWfPBDlMA";
const MAX_CONVERSATION_LENGTH = 900000;
const SAFE_ID_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

function safeDocId(id: string) {
  let safe = "";
  for (const character of id) safe += SAFE_ID_CHARACTERS.includes(character) ? character : "_" + character.codePointAt(0)!.toString(16);
  return safe.slice(0, 200) || "conversation";
}

function backupPath(uid: string, conversationId: string) {
  return "backups/" + safeDocId(uid) + "/" + safeDocId(conversationId) + ".json";
}

// Check the Google account token of the request and return its user ID.
async function uidFromRequest(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  try {
    const response = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + FIREBASE_API_KEY, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }),
      cache: "no-store"
    });
    if (!response.ok) return null;
    const data = await response.json() as { users?: { localId?: string }[] };
    const uid = data.users?.[0]?.localId;
    return typeof uid === "string" && uid ? uid : null;
  } catch {
    return null;
  }
}

function isConversation(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const item = value as { id?: unknown; messages?: unknown; updatedAt?: unknown };
  return typeof item.id === "string" && item.id.length > 0 && Array.isArray(item.messages) && typeof item.updatedAt === "number";
}

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const uid = await uidFromRequest(request);
  if (!uid) return Response.json({ error: "Compte Google requis." }, { status: 401, headers: noStore });

  const conversations: unknown[] = [];
  let cursor: string | undefined;
  try {
    do {
      const page = await list({ prefix: "backups/" + safeDocId(uid) + "/", cursor, limit: 100 });
      for (const blob of page.blobs) {
        const stored = await get(blob.pathname, { access: "private", useCache: false });
        if (!stored) continue;
        try {
          const parsed = JSON.parse(await new Response(stored.stream).text());
          if (isConversation(parsed)) conversations.push(parsed);
        } catch {}
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  } catch {
    return Response.json({ error: "Lecture de la sauvegarde impossible." }, { status: 502, headers: noStore });
  }
  return Response.json({ conversations }, { headers: noStore });
}

export async function POST(request: Request) {
  const uid = await uidFromRequest(request);
  if (!uid) return Response.json({ error: "Compte Google requis." }, { status: 401, headers: noStore });

  let conversation: unknown;
  try {
    const body = await request.json() as { conversation?: unknown };
    conversation = body.conversation;
  } catch {
    return Response.json({ error: "Demande invalide." }, { status: 400, headers: noStore });
  }
  if (!isConversation(conversation)) return Response.json({ error: "Conversation invalide." }, { status: 400, headers: noStore });

  const item = conversation as { id: string };
  const data = JSON.stringify(conversation);
  if (data.length > MAX_CONVERSATION_LENGTH) {
    return Response.json({ error: "Conversation trop lourde pour la sauvegarde cloud." }, { status: 413, headers: noStore });
  }

  try {
    await put(backupPath(uid, item.id), data, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json"
    });
  } catch {
    return Response.json({ error: "Enregistrement de la sauvegarde impossible." }, { status: 502, headers: noStore });
  }
  return Response.json({ ok: true }, { headers: noStore });
}

export async function DELETE(request: Request) {
  const uid = await uidFromRequest(request);
  if (!uid) return Response.json({ error: "Compte Google requis." }, { status: 401, headers: noStore });

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Conversation manquante." }, { status: 400, headers: noStore });

  try {
    await del(backupPath(uid, id));
  } catch {}
  return Response.json({ ok: true }, { headers: noStore });
}
