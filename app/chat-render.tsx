"use client";

import { useId, useState } from "react";
import type { Dispatch, FormEvent, ReactNode, RefObject, SetStateAction } from "react";
import type { User } from "firebase/auth";
import type { Conversation, ImageAttachment, Message, PendingAttachment } from "./attachments";

type IconName = "menu" | "plus" | "edit" | "trash" | "refresh" | "copy" | "share" | "image" | "camera" | "file-text" | "send" | "stop" | "sparkles" | "message-square";
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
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

export function AssistantContent({ content }: { content: string }) {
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
    const heading = /^(#+)\\s+(.+)$/.exec(lines[0]);
    if (heading && heading[1].length <= 3) {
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

export type ChatViewProps = {
  sidebarOpen: boolean;
  setSidebarOpen: Dispatch<SetStateAction<boolean>>;
  touchStartRef: RefObject<{ x: number; y: number; target: EventTarget | null } | null>;
  historyQuery: string;
  setHistoryQuery: Dispatch<SetStateAction<string>>;
  visibleConversations: Conversation[];
  revealedDeleteId: string | null;
  setRevealedDeleteId: Dispatch<SetStateAction<string | null>>;
  conversationTouchRef: RefObject<{ id: string; x: number; y: number } | null>;
  activeId: string;
  setActiveId: Dispatch<SetStateAction<string>>;
  deleteConversation: (id: string) => void;
  busy: boolean;
  active: Conversation | undefined;
  ready: boolean;
  status: string;
  statusTone: string;
  accountMenuRef: RefObject<HTMLDivElement | null>;
  accountMenuOpen: boolean;
  setAccountMenuOpen: Dispatch<SetStateAction<boolean>>;
  accountBusy: boolean;
  handleGoogleAccount: () => Promise<void>;
  accountUser: User;
  renameActiveChat: () => void;
  checkForUpdates: (reload?: boolean) => Promise<void>;
  checkingUpdate: boolean;
  updateStatus: string;
  accountNotice: string;
  messages: Message[];
  activityAnchorIndex: number;
  activitySteps: string[];
  activityOpen: boolean;
  setActivityOpen: Dispatch<SetStateAction<boolean>>;
  openUserMessageMenu: (index: number, x: number, y: number) => void;
  userMessageMenu: { index: number; x: number; y: number } | null;
  setUserMessageMenu: Dispatch<SetStateAction<{ index: number; x: number; y: number } | null>>;
  longPressTimerRef: RefObject<ReturnType<typeof setTimeout> | null>;
  editUserMessage: (index: number) => void;
  copyMessage: (content: string) => Promise<void>;
  regenerate: (index: number) => Promise<void>;
  shareMessage: (content: string) => Promise<void>;
  chatEndRef: RefObject<HTMLDivElement | null>;
  imageInputRef: RefObject<HTMLInputElement | null>;
  cameraInputRef: RefObject<HTMLInputElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  audioInputRef: RefObject<HTMLInputElement | null>;
  videoInputRef: RefObject<HTMLInputElement | null>;
  otherInputRef: RefObject<HTMLInputElement | null>;
  pendingAttachments: PendingAttachment[];
  setPendingAttachments: Dispatch<SetStateAction<PendingAttachment[]>>;
  pendingImages: ImageAttachment[];
  setPendingImages: Dispatch<SetStateAction<ImageAttachment[]>>;
  input: string;
  setInput: Dispatch<SetStateAction<string>>;
  imageProcessing: number;
  addImages: (files: FileList | null, selectedFromImagePicker?: boolean) => Promise<void>;
  addExtractedFiles: (files: FileList | File[] | null, kind: "document" | "audio" | "other") => Promise<void>;
  addVideoFiles: (files: FileList | null) => Promise<void>;
  addTextFiles: (files: FileList | null) => Promise<void>;
  stopGeneration: () => void;
  send: (event?: FormEvent<HTMLFormElement>, suggestedText?: string) => Promise<void>;
  startNewChat: () => void;
  attachMenuRef: RefObject<HTMLDivElement | null>;
  attachMenuOpen: boolean;
  setAttachMenuOpen: Dispatch<SetStateAction<boolean>>;
  latestAssistantIndex: number;
  latestUserIndex: number;
};
