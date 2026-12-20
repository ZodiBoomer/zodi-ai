"use client";

import type { ChatViewProps } from "./chat-render";
import type { CloudStatus } from "./cloud-backup";
import { AssistantContent, Icon } from "./chat-render";
import { Composer } from "./composer";
import { attachmentUrl, formatFileSize } from "./attachments";

export type ChatViewWithCloudProps = ChatViewProps & { cloudStatus?: CloudStatus | "" };

export function ChatView(props: ChatViewWithCloudProps) {
  const { cloudStatus = "", ...chatProps } = props;
  const {
    sidebarOpen,
    setSidebarOpen,
    touchStartRef,
    historyQuery,
    setHistoryQuery,
    visibleConversations,
    revealedDeleteId,
    setRevealedDeleteId,
    conversationTouchRef,
    activeId,
    setActiveId,
    deleteConversation,
    busy,
    active,
    ready,
    status,
    statusTone,
    accountMenuRef,
    accountMenuOpen,
    setAccountMenuOpen,
    accountBusy,
    handleGoogleAccount,
    accountUser,
    renameActiveChat,
    checkForUpdates,
    checkingUpdate,
    updateStatus,
    accountNotice,
    messages,
    activityAnchorIndex,
    activitySteps,
    activityOpen,
    setActivityOpen,
    openUserMessageMenu,
    userMessageMenu,
    setUserMessageMenu,
    longPressTimerRef,
    editUserMessage,
    copyMessage,
    regenerate,
    shareMessage,
    chatEndRef,
    input,
    setInput,
    send,
    startNewChat,
    latestAssistantIndex,
    latestUserIndex
  } = chatProps;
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
          <div className="topbar-right"><div className="account-menu-wrap" ref={accountMenuRef}><button className="account-button" type="button" onClick={() => setAccountMenuOpen((open) => !open)} disabled={accountBusy} aria-expanded={accountMenuOpen} aria-haspopup="menu" title="Ouvrir les options du compte ZODIX"><span className="google-mark">G</span><span>{accountUser.displayName || accountUser.email || "Mon compte"}</span></button>{accountMenuOpen && <div className="zodix-account-popover" role="menu"><strong>{accountUser.displayName || "Compte ZODIX"}</strong><span>{accountUser.email}</span>{cloudStatus && <span className="zodix-cloud-status" style={{ color: "#8fd19e" }}>{cloudStatus === "loading" ? "Sauvegarde Google : chargement…" : cloudStatus === "saving" ? "Sauvegarde Google : en cours…" : cloudStatus === "saved" ? "Sauvegarde Google : à jour" : "Sauvegarde Google : indisponible"}</span>}<button type="button" role="menuitem" onClick={() => void handleGoogleAccount()} disabled={accountBusy}>Se déconnecter</button></div>}</div><span className={`connection-label ${statusTone}`} title={status}><i />{ready ? "En ligne" : "Connexion…"}</span><button className="icon-button" type="button" onClick={renameActiveChat} disabled={!active || busy} title="Renommer la conversation" aria-label="Renommer la conversation"><Icon name="edit" /></button><button className="update-button" type="button" onClick={() => void checkForUpdates(true)} disabled={checkingUpdate} title={updateStatus} aria-label="Mettre à jour ZODIX"><Icon name="refresh" size={16} /><span>{checkingUpdate ? "Vérification…" : "Mettre à jour"}</span></button></div>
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
        <Composer {...props} />
      </section>
    </main>
  );
}
