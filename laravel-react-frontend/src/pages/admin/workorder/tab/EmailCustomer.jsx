import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import api from '../../../../api/axios';
import { toast } from 'react-hot-toast';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const RED = '#d52b1e';

const ADMIN_EMAIL = 'sales@theglasspeople.com';

const shortDate = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};

const FileChips = ({ files, onRemove }) =>
    files.length > 0 ? (
        <div className="ml-chips">
            {files.map((file, idx) => (
                <span key={idx} className="ml-file-chip">
                    <i className="bi bi-paperclip"></i>
                    <span className="text-truncate">{file.name}</span>
                    <button type="button" onClick={() => onRemove(idx)} title="Remove"><i className="bi bi-x"></i></button>
                </span>
            ))}
        </div>
    ) : null;

const EmailCustomer = ({ lead }) => {
    const [view, setView] = useState('list'); // 'list', 'read', 'compose'
    const [emails, setEmails] = useState([]);
    const [selectedEmail, setSelectedEmail] = useState(null);
    const [loading, setLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [search, setSearch] = useState('');

    const [selectedFiles, setSelectedFiles] = useState([]);
    const fileInputRef = useRef(null);
    const iframeRef = useRef(null);

    // Quick reply state for read view
    const [replyBody, setReplyBody] = useState('');

    // iframe ki height email ke andar se postMessage se aati hai
    useEffect(() => {
        const handleMessage = (event) => {
            if (event.data && event.data.frameHeight && iframeRef.current) {
                iframeRef.current.style.height = `${event.data.frameHeight + 20}px`;
            }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, [selectedEmail]);

    const [composeData, setComposeData] = useState({
        subject: `Update regarding Lead #${lead?.lead_number || lead?.order_no || ''}`,
        body: '',
    });

    const fetchEmails = useCallback(async (isBackground = false) => {
        if (!lead?.email) return;
        if (!isBackground) setLoading(true);
        try {
            const res = await api.get(`/emails?customer_email=${lead.email}`);
            setEmails(Array.isArray(res.data) ? res.data : (res.data.emails || []));
        } catch (error) {
            console.error('Email fetch error:', error);
            if (!isBackground) toast.error('Failed to load emails');
        } finally {
            if (!isBackground) setLoading(false);
        }
    }, [lead?.email]);

    useEffect(() => {
        fetchEmails();
    }, [fetchEmails]);

    const handleFileChange = (e) => {
        const files = Array.from(e.target.files);
        setSelectedFiles((prev) => [...prev, ...files]);
        e.target.value = null;
    };

    const removeFile = (index) => {
        setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
    };

    const handleSendEmail = async (isReply = false) => {
        const bodyContent = isReply ? replyBody : composeData.body;
        const subjectContent = isReply ? `Re: ${selectedEmail?.subject}` : composeData.subject;

        if (!bodyContent.trim()) return toast.error('Message body is empty');

        setSending(true);
        const formData = new FormData();
        formData.append('lead_id', lead.id);
        formData.append('to', lead.email);
        formData.append('subject', subjectContent);
        formData.append('body', bodyContent);

        selectedFiles.forEach((file) => {
            formData.append('files[]', file);
        });

        try {
            await api.post('/emails/send', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            toast.success('Email sent successfully');
            setView('list');
            setComposeData((prev) => ({ ...prev, body: '' }));
            setReplyBody('');
            setSelectedFiles([]);
            fetchEmails(true);
        } catch (error) {
            toast.error('Failed to send email');
        } finally {
            setSending(false);
        }
    };

    const markAsRead = async (emailId) => {
        try {
            await api.patch(`/emails/${emailId}/read`);
            setEmails((prevEmails) =>
                prevEmails.map((email) => (email.id === emailId ? { ...email, is_read: true } : email))
            );
        } catch (error) {
            console.error('Error marking email as read:', error);
        }
    };

    const previewOf = (msg) => msg.text_body || msg.html_body?.replace(/<[^>]*>?/gm, '') || '';

    const filteredEmails = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return emails;
        return emails.filter(
            (m) =>
                (m.subject || '').toLowerCase().includes(q) ||
                (m.sender || '').toLowerCase().includes(q) ||
                (m.receiver || '').toLowerCase().includes(q) ||
                previewOf(m).toLowerCase().includes(q)
        );
    }, [emails, search]);

    const unreadCount = emails.filter((e) => !e.is_read && e.sender !== ADMIN_EMAIL).length;

    const openEmail = (msg, isUnread) => {
        setSelectedEmail(msg);
        setView('read');
        if (isUnread) markAsRead(msg.id);
    };

    const discard = () => {
        setView('list');
        setSelectedFiles([]);
    };

    const title =
        loading && emails.length === 0 ? 'Loading messages' :
        view === 'compose' ? 'New message' :
        view === 'read' ? 'Conversation' : 'Conversations';

    return (
        <div className="ml-root">
            {/* ---------------- Top bar ---------------- */}
            <div className="ml-bar">
                <div className="d-flex align-items-center gap-2 min-w-0">
                    {view !== 'list' && (
                        <button type="button" className="ml-icon-btn bordered" onClick={() => setView('list')} title="Back to list">
                            <i className="bi bi-arrow-left"></i>
                        </button>
                    )}
                    <span className="ml-bar-title text-truncate">{title}</span>
                    {view === 'list' && (
                        <>
                            <span className="ml-chip">{emails.length}</span>
                            {unreadCount > 0 && <span className="ml-chip warn">{unreadCount} unread</span>}
                            <button type="button" className="ml-icon-btn" onClick={() => fetchEmails(false)} disabled={loading} title="Refresh">
                                <i className={`bi bi-arrow-clockwise ${loading ? 'ml-spin' : ''}`}></i>
                            </button>
                        </>
                    )}
                </div>
                {view === 'list' && (
                    <button type="button" className="ml-btn primary" onClick={() => setView('compose')}>
                        <i className="bi bi-pencil-square"></i> <span>Compose</span>
                    </button>
                )}
            </div>

            {/* ---------------- Content ---------------- */}
            <div className="ml-body">
                {loading && emails.length === 0 ? (
                    <div className="ml-center"><span className="spinner-border spinner-border-sm" style={{ color: BRAND_NAVY }}></span></div>
                ) : view === 'list' ? (
                    <div className="ml-list">
                        {emails.length > 0 && (
                            <div className="ml-search">
                                <i className="bi bi-search"></i>
                                <input type="text" placeholder="Search subject, sender or text" value={search} onChange={(e) => setSearch(e.target.value)} />
                                {search && (
                                    <button type="button" onClick={() => setSearch('')} title="Clear"><i className="bi bi-x-lg"></i></button>
                                )}
                            </div>
                        )}

                        {filteredEmails.length > 0 ? filteredEmails.map((msg) => {
                            const isFromAdmin = msg.sender === ADMIN_EMAIL;
                            const isUnread = !msg.is_read && !isFromAdmin;
                            return (
                                <div
                                    key={msg.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => openEmail(msg, isUnread)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') openEmail(msg, isUnread); }}
                                    className={`ml-item ${isUnread ? 'unread' : ''}`}
                                >
                                    <span className={`ml-avatar ${isFromAdmin ? 'me' : 'ext'}`}>
                                        {isFromAdmin ? 'ME' : (msg.sender?.charAt(0).toUpperCase() || 'C')}
                                    </span>
                                    <div className="ml-item-main">
                                        <div className="ml-item-top">
                                            <span className="ml-who text-truncate">{isFromAdmin ? `To: ${msg.receiver}` : msg.sender}</span>
                                            <span className="ml-date">{shortDate(msg.created_at)}</span>
                                        </div>
                                        <div className="ml-subject text-truncate">{msg.subject}</div>
                                        <div className="ml-preview text-truncate">{previewOf(msg)}</div>
                                    </div>
                                    <div className="ml-item-side">
                                        {isUnread && <span className="ml-dot" title="Unread"></span>}
                                        {msg.attachments_count > 0 && <i className="bi bi-paperclip" title="Has attachments"></i>}
                                    </div>
                                </div>
                            );
                        }) : (
                            <div className="ml-empty">
                                <span className="ml-empty-icon"><i className={`bi ${search ? 'bi-search' : 'bi-inbox'}`}></i></span>
                                <div className="fw-semibold" style={{ fontSize: '.9rem', color: '#64748b' }}>
                                    {search ? 'No emails match your search' : 'No emails yet'}
                                </div>
                                <small style={{ color: '#94a3b8' }}>
                                    {search ? 'Try a different keyword' : 'No email history with this customer yet'}
                                </small>
                            </div>
                        )}
                    </div>
                ) : view === 'read' ? (
                    <div className="ml-pane">
                        <div className="ml-card">
                            <h5 className="ml-read-subject">{selectedEmail.subject}</h5>
                            <div className="ml-read-meta">
                                <span className={`ml-avatar lg ${selectedEmail.sender === ADMIN_EMAIL ? 'me' : 'ext'}`}>
                                    {selectedEmail.sender === ADMIN_EMAIL ? 'ME' : (selectedEmail.sender?.charAt(0).toUpperCase() || 'C')}
                                </span>
                                <div className="flex-grow-1 min-w-0">
                                    <div className="ml-read-from text-truncate">
                                        <b>{selectedEmail.sender === ADMIN_EMAIL ? 'Me' : selectedEmail.sender}</b>
                                        <span>&lt;{selectedEmail.sender}&gt;</span>
                                    </div>
                                    <div className="ml-read-to text-truncate">
                                        to {selectedEmail.receiver === ADMIN_EMAIL ? 'me' : lead.client_name}
                                    </div>
                                </div>
                                <div className="ml-read-date">
                                    {new Date(selectedEmail.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                                </div>
                            </div>

                            <div className="ml-frame-wrap">
                                <iframe
                                    ref={iframeRef}
                                    key={selectedEmail?.id}
                                    title="email-content"
                                    sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                                    srcDoc={`
                                        <!DOCTYPE html>
                                        <html>
                                            <head>
                                                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                                                <base target="_blank">
                                                <style>
                                                    html, body { margin: 0; padding: 0; font-family: 'Google Sans', Roboto, sans-serif; color: #202124; font-size: 14px; word-wrap: break-word; overflow-x: hidden; line-height: 1.5; }
                                                    img { max-width: 100% !important; height: auto !important; }
                                                    table { max-width: 100% !important; }
                                                </style>
                                            </head>
                                            <body>
                                                <div id="email-body-content">
                                                    ${selectedEmail?.html_body || selectedEmail?.body || ''}
                                                </div>
                                                <script>
                                                    function sendHeight() {
                                                        var height = document.body.scrollHeight || document.documentElement.scrollHeight;
                                                        window.parent.postMessage({ frameHeight: height }, '*');
                                                    }
                                                    window.onload = sendHeight;
                                                    if (window.ResizeObserver) {
                                                        new ResizeObserver(sendHeight).observe(document.body);
                                                    }
                                                </script>
                                            </body>
                                        </html>
                                    `}
                                    scrolling="no"
                                    style={{ width: '100%', border: 'none', overflow: 'hidden', display: 'block', minHeight: '120px' }}
                                />
                            </div>

                            {selectedEmail.attachments?.length > 0 && (
                                <div className="ml-attach">
                                    <div className="ml-attach-title"><i className="bi bi-paperclip"></i> Attachments ({selectedEmail.attachments.length})</div>
                                    <div className="ml-chips">
                                        {selectedEmail.attachments.map((file) => (
                                            <a
                                                key={file.id}
                                                href={`${import.meta.env.VITE_STORAGE_URL}/${file.file_path}`}
                                                target="_blank" rel="noreferrer" className="ml-attach-item"
                                            >
                                                <i className="bi bi-file-earmark-text"></i>
                                                <span className="text-truncate">{file.file_name}</span>
                                            </a>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Quick reply */}
                        <div className="ml-card">
                            <div className="ml-card-title"><i className="bi bi-reply-fill"></i> Reply to customer</div>
                            <textarea
                                rows="4" className="ml-textarea" placeholder="Write your reply here..."
                                value={replyBody} onChange={(e) => setReplyBody(e.target.value)}
                            ></textarea>
                            <FileChips files={selectedFiles} onRemove={removeFile} />
                            <div className="ml-actions">
                                <button type="button" className="ml-btn primary" onClick={() => handleSendEmail(true)} disabled={sending}>
                                    {sending ? (<><span className="spinner-border spinner-border-sm"></span> Sending…</>) : (<><i className="bi bi-send"></i> Send reply</>)}
                                </button>
                                <input type="file" multiple className="d-none" ref={fileInputRef} onChange={handleFileChange} accept="image/*,application/pdf" />
                                <button type="button" className="ml-icon-btn bordered" onClick={() => fileInputRef.current.click()} title="Attach files">
                                    <i className="bi bi-paperclip"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    /* Compose */
                    <div className="ml-pane">
                        <div className="ml-card flush">
                            <div className="ml-compose-head">
                                <span><i className="bi bi-pencil-square"></i> New message to {lead.client_name || lead.email}</span>
                                <button type="button" className="ml-icon-btn" onClick={discard} title="Close"><i className="bi bi-x-lg"></i></button>
                            </div>

                            <div className="ml-field-row">
                                <label>To</label>
                                <span className="ml-to">{lead.email}</span>
                            </div>
                            <div className="ml-field-row">
                                <label>Subject</label>
                                <input
                                    type="text" placeholder="Subject" value={composeData.subject}
                                    onChange={(e) => setComposeData({ ...composeData, subject: e.target.value })}
                                />
                            </div>

                            <textarea
                                rows="8" className="ml-compose-body" placeholder="Compose email..."
                                value={composeData.body}
                                onChange={(e) => setComposeData({ ...composeData, body: e.target.value })}
                            ></textarea>

                            {selectedFiles.length > 0 && <div className="ml-compose-files"><FileChips files={selectedFiles} onRemove={removeFile} /></div>}

                            <div className="ml-compose-foot">
                                <button type="button" className="ml-btn primary" onClick={() => handleSendEmail(false)} disabled={sending}>
                                    {sending ? (<><span className="spinner-border spinner-border-sm"></span> Sending…</>) : (<><i className="bi bi-send"></i> Send message</>)}
                                </button>
                                <input type="file" multiple className="d-none" ref={fileInputRef} onChange={handleFileChange} accept="image/*,application/pdf" />
                                <button type="button" className="ml-icon-btn bordered" onClick={() => fileInputRef.current.click()} title="Attach files">
                                    <i className="bi bi-paperclip"></i>
                                </button>
                                <button type="button" className="ml-icon-btn bordered danger ms-auto" onClick={discard} title="Discard">
                                    <i className="bi bi-trash3"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <style>{`
                .ml-root {
                    height: 100%; min-height: 380px; display: flex; flex-direction: column; background: #fff;
                    border: 1px solid #eef1f5; border-radius: 16px; overflow: hidden;
                }
                .min-w-0 { min-width: 0; }

                /* ===== Top bar ===== */
                .ml-bar {
                    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; flex-shrink: 0;
                    padding: 10px 14px; border-bottom: 1px solid #eef1f5; background: #fcfdfe;
                }
                .ml-bar-title { font-weight: 700; font-size: .92rem; color: ${DARK_TEXT}; }
                .ml-chip { padding: 2px 10px; border-radius: 999px; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .66rem; font-weight: 700; }
                .ml-chip.warn { background: #fef3c7; color: #b45309; }
                .ml-icon-btn {
                    width: 34px; height: 34px; border: 0; border-radius: 10px; background: transparent; color: #64748b; flex-shrink: 0;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .95rem; transition: background-color .15s ease, color .15s ease;
                }
                .ml-icon-btn.bordered { border: 1.5px solid #e5e9f0; background: #fff; }
                .ml-icon-btn:hover:not(:disabled) { background: #f1f3f5; color: ${DARK_TEXT}; }
                .ml-icon-btn.danger:hover { background: #fde8e6; color: ${RED}; }
                .ml-spin { display: inline-block; animation: ml-spin-a .8s linear infinite; }
                @keyframes ml-spin-a { to { transform: rotate(360deg); } }
                .ml-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 38px; padding: 0 18px; border: 0;
                    border-radius: 12px; font-weight: 700; font-size: .8rem; white-space: nowrap; transition: transform .1s ease, filter .15s ease;
                }
                .ml-btn.primary { background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 6px 14px rgba(16,24,40,.14); }
                .ml-btn.primary:hover:not(:disabled) { filter: brightness(1.1); }
                .ml-btn:active { transform: scale(.98); }
                .ml-btn:disabled { opacity: .65; }

                /* ===== Body ===== */
                .ml-body { flex: 1; min-height: 0; overflow-y: auto; background: #f8f9fa; }
                .ml-body::-webkit-scrollbar { width: 5px; }
                .ml-body::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
                .ml-center { height: 100%; min-height: 200px; display: flex; align-items: center; justify-content: center; }

                /* ===== List ===== */
                .ml-list { padding: 10px; }
                .ml-search {
                    display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; margin-bottom: 8px;
                    background: #fff; border: 1.5px solid #e5e9f0; border-radius: 12px; color: #94a3b8;
                    transition: border-color .2s ease, box-shadow .2s ease;
                }
                .ml-search:focus-within { border-color: ${BRAND_BLUE}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .ml-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .82rem; color: ${DARK_TEXT}; }
                .ml-search button { border: 0; background: transparent; color: #94a3b8; width: 24px; height: 24px; border-radius: 50%; font-size: .7rem; }
                .ml-search button:hover { background: #e9edf3; }

                .ml-item {
                    display: flex; align-items: center; gap: 12px; padding: 11px 14px; margin-bottom: 8px; background: #fff;
                    border: 1px solid #eef1f5; border-left: 4px solid #dee2e6; border-radius: 14px; cursor: pointer;
                    transition: border-color .15s ease, box-shadow .15s ease, transform .1s ease;
                }
                .ml-item:hover { box-shadow: 0 6px 18px rgba(16,24,40,.07); transform: translateY(-1px); }
                .ml-item:focus-visible { outline: 2px solid ${BRAND_BLUE}; outline-offset: 2px; }
                .ml-item.unread { border-left-color: ${BRAND_NAVY}; background: #fcfdff; }
                .ml-avatar {
                    width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0; font-size: .72rem; font-weight: 700; color: #fff;
                    display: inline-flex; align-items: center; justify-content: center;
                }
                .ml-avatar.lg { width: 42px; height: 42px; }
                .ml-avatar.me { background: ${BRAND_NAVY}; }
                .ml-avatar.ext { background: #0aa2c0; }
                .ml-item-main { flex: 1; min-width: 0; }
                .ml-item-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
                .ml-who { font-size: .8rem; color: #64748b; min-width: 0; }
                .ml-item.unread .ml-who { color: ${DARK_TEXT}; font-weight: 700; }
                .ml-date { font-size: .7rem; color: #94a3b8; flex-shrink: 0; }
                .ml-subject { font-size: .88rem; font-weight: 600; color: ${DARK_TEXT}; margin-top: 1px; }
                .ml-item.unread .ml-subject { font-weight: 700; }
                .ml-preview { font-size: .76rem; color: #94a3b8; margin-top: 1px; }
                .ml-item-side { display: flex; flex-direction: column; align-items: center; gap: 6px; flex-shrink: 0; color: #94a3b8; font-size: .9rem; }
                .ml-dot { width: 9px; height: 9px; border-radius: 50%; background: ${BRAND_NAVY}; }

                .ml-empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; padding: 44px 16px; }
                .ml-empty-icon {
                    width: 60px; height: 60px; border-radius: 50%; background: #eef1f5; color: #94a3b8; font-size: 1.5rem; margin-bottom: 6px;
                    display: inline-flex; align-items: center; justify-content: center;
                }

                /* ===== Read / compose ===== */
                .ml-pane { padding: 12px; display: flex; flex-direction: column; gap: 10px; animation: ml-fade .15s ease; }
                @keyframes ml-fade { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: translateY(0); } }
                .ml-card { background: #fff; border: 1px solid #eef1f5; border-radius: 16px; padding: 16px 18px; box-shadow: 0 1px 2px rgba(16,24,40,.04); }
                .ml-card.flush { padding: 0; overflow: hidden; }
                .ml-card-title { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-size: .68rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
                .ml-card-title i { color: ${BRAND_BLUE}; }
                .ml-read-subject { margin: 0 0 12px; font-size: 1.05rem; font-weight: 700; color: ${DARK_TEXT}; word-break: break-word; }
                .ml-read-meta { display: flex; align-items: center; gap: 12px; padding-bottom: 12px; margin-bottom: 12px; border-bottom: 1px solid #f1f4f8; }
                .ml-read-from { font-size: .82rem; color: ${DARK_TEXT}; }
                .ml-read-from span { margin-left: 8px; color: #94a3b8; font-size: .74rem; }
                .ml-read-to { font-size: .74rem; color: #94a3b8; }
                .ml-read-date { margin-left: auto; font-size: .72rem; color: #94a3b8; text-align: right; flex-shrink: 0; }
                .ml-frame-wrap { width: 100%; overflow: hidden; }
                .ml-attach { margin-top: 14px; padding-top: 12px; border-top: 1px solid #f1f4f8; }
                .ml-attach-title { font-size: .72rem; font-weight: 700; color: #64748b; margin-bottom: 8px; }
                .ml-attach-title i { margin-right: 4px; }
                .ml-attach-item {
                    display: inline-flex; align-items: center; gap: 8px; max-width: 220px; padding: 7px 12px; background: #f8fafc;
                    border: 1px solid #e5e9f0; border-radius: 10px; color: ${DARK_TEXT}; font-size: .76rem; font-weight: 600; text-decoration: none;
                    transition: background-color .15s ease, border-color .15s ease;
                }
                .ml-attach-item:hover { background: ${BRAND_TINT}; border-color: rgba(43,58,103,.2); }
                .ml-attach-item i { color: ${BRAND_BLUE}; font-size: 1rem; }

                .ml-textarea, .ml-compose-body {
                    width: 100%; background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 12px; padding: 12px 14px; font-size: .86rem;
                    color: ${DARK_TEXT}; outline: 0; resize: vertical; transition: border-color .2s ease, box-shadow .2s ease, background-color .2s ease;
                }
                .ml-textarea:focus, .ml-compose-body:focus { border-color: ${BRAND_BLUE}; background: #fff; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .ml-actions { display: flex; align-items: center; gap: 8px; margin-top: 10px; }

                .ml-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
                .ml-file-chip {
                    display: inline-flex; align-items: center; gap: 6px; max-width: 220px; padding: 4px 6px 4px 10px; background: #f8fafc;
                    border: 1px solid #e5e9f0; border-radius: 999px; font-size: .74rem; color: ${DARK_TEXT};
                }
                .ml-file-chip i { color: ${BRAND_BLUE}; }
                .ml-file-chip button {
                    width: 20px; height: 20px; border: 0; border-radius: 50%; background: transparent; color: ${RED};
                    display: inline-flex; align-items: center; justify-content: center; padding: 0; font-size: 1rem;
                }
                .ml-file-chip button:hover { background: #fde8e6; }

                .ml-compose-head {
                    display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px;
                    background: #fcfdfe; border-bottom: 1px solid #eef1f5; font-size: .8rem; font-weight: 700; color: ${DARK_TEXT};
                }
                .ml-compose-head i:first-child { color: ${BRAND_BLUE}; margin-right: 8px; }
                .ml-field-row { display: flex; align-items: center; gap: 12px; padding: 0 16px; min-height: 46px; border-bottom: 1px solid #f1f4f8; }
                .ml-field-row label { width: 56px; flex-shrink: 0; font-size: .64rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; margin: 0; }
                .ml-field-row input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .86rem; color: ${DARK_TEXT}; height: 44px; }
                .ml-to { font-size: .84rem; font-weight: 600; color: ${DARK_TEXT}; word-break: break-all; }
                .ml-compose-body { border: 0; border-radius: 0; background: #fff; padding: 14px 16px; min-height: 180px; }
                .ml-compose-body:focus { box-shadow: none; }
                .ml-compose-files { padding: 0 16px 10px; }
                .ml-compose-foot { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid #eef1f5; background: #fcfdfe; }

                @media (max-width: 575.98px) {
                    .ml-bar { padding: 8px 10px; }
                    .ml-bar .ml-btn span { display: none; }
                    .ml-bar .ml-btn { padding: 0 14px; }
                    .ml-list, .ml-pane { padding: 8px; }
                    .ml-item { padding: 10px; gap: 10px; }
                    .ml-avatar { width: 36px; height: 36px; }
                    .ml-card { padding: 14px; }
                    .ml-read-meta { flex-wrap: wrap; }
                    .ml-read-date { width: 100%; text-align: left; margin-left: 54px; }
                    .ml-field-row { padding: 0 12px; }
                    .ml-compose-foot .ml-btn span, .ml-actions .ml-btn span { display: inline; }
                }
            `}</style>
        </div>
    );
};

export default EmailCustomer;