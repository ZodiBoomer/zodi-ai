"use client";

import type { ChatViewProps } from "./chat-render";
import { Icon } from "./chat-render";
import { formatFileSize } from "./attachments";

export function Composer(props: ChatViewProps) {
  const {
    imageInputRef,
    cameraInputRef,
    fileInputRef,
    audioInputRef,
    videoInputRef,
    otherInputRef,
    addImages,
    addExtractedFiles,
    addVideoFiles,
    addTextFiles,
    setAttachMenuOpen,
    pendingAttachments,
    pendingImages,
    setPendingAttachments,
    setPendingImages,
    attachMenuRef,
    attachMenuOpen,
    busy,
    input,
    setInput,
    imageProcessing,
    send,
    stopGeneration
  } = props;
  return (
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
  );
}
