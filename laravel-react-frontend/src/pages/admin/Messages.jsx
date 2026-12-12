import React, { useState, useEffect, useRef, useMemo } from 'react';
import api from '../../api/axios';
import { Modal } from 'react-bootstrap';
import { ReactSketchCanvas } from 'react-sketch-canvas';
import { toast } from 'react-hot-toast';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const RED = '#d52b1e';

const SKETCH_COLORS = ['#2b3a67', '#d52b1e', '#2ca01c', '#ed6a10', '#111827'];
const AUTO_TEXTS = ['Sent an attachment', 'Sent a site sketch'];

const getInitial = (name) => (name ? name.trim().charAt(0).toUpperCase() : 'C');

const formatTime = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

// Conversation list ke liye chhota waqt: "10:41 AM", "Yesterday", "12 Dec"
const listTime = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

// Layout (sidebar dot) ko batayein ke unread ginti badal gayi
const notifyChatRead = () => window.dispatchEvent(new Event('chat:read'));

const LIST_POLL_MS = 10000;

const dayLabel = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Earlier';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
};

const ConvSkeleton = () => (
    <div className="d-flex align-items-center gap-3 px-3 py-3">
        <div className="skeleton-box flex-shrink-0" style={{ width: '42px', height: '42px', borderRadius: '50%' }} />
        <div className="flex-grow-1">
            <div className="skeleton-box mb-2" style={{ width: '55%', height: '12px' }} />
            <div className="skeleton-box" style={{ width: '80%', height: '10px' }} />
        </div>
    </div>
);

const Messages = () => {
    const [conversations, setConversations] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedConv, setSelectedConv] = useState(null);
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [loading, setLoading] = useState(true);
    const [chatLoading, setChatLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [currentUserId, setCurrentUserId] = useState(null);

    const [showSketchModal, setShowSketchModal] = useState(false);
    const [strokeColor, setStrokeColor] = useState('#2b3a67');
    const [strokeWidth, setStrokeWidth] = useState(4);

    const canvasRef = useRef(null);
    const chatEndRef = useRef(null);
    const fileInputRef = useRef(null);
    const prevMsgLength = useRef(0);
    const firstLoadRef = useRef(true);
    const activeKeyRef = useRef(null); // purane chat ka late response naye chat par na aaye

    const STORAGE_BASE_URL = import.meta.env.VITE_STORAGE_URL;

    const selectedKeyRef = useRef(null);

    const fetchConversations = async () => {
        try {
            const res = await api.get('/chat/conversations');
            const data = res.data.success ? res.data.data : Array.isArray(res.data) ? res.data : [];
            // Jo chat abhi khuli hai uski ginti 0 rakhein (server ka mark-read agle fetch par aata hai)
            const openKey = selectedKeyRef.current;
            setConversations(
                data.map((c) => (openKey && `${c.id}-${c.glazier_id || 'none'}` === openKey ? { ...c, unread_count: 0 } : c))
            );
        } catch (error) {
            console.error('Error', error);
        } finally {
            setLoading(false);
        }
    };

    // List pehli dafa + har 10 sec (sirf jab tab samne ho) taake naye messages aur unread ginti aaye
    useEffect(() => {
        fetchConversations();
        const id = setInterval(() => {
            if (document.visibilityState === 'visible') fetchConversations();
        }, LIST_POLL_MS);
        const onVisible = () => { if (document.visibilityState === 'visible') fetchConversations(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            clearInterval(id);
            document.removeEventListener('visibilitychange', onVisible);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const totalUnread = useMemo(
        () => conversations.reduce((sum, c) => sum + (Number(c.unread_count) || 0), 0),
        [conversations]
    );

    const fetchChat = async (jobId, glazierId, initial = false) => {
        const key = `${jobId}-${glazierId || 'none'}`;
        try {
            const url = glazierId ? `/jobs/${jobId}/chat?glazier_id=${glazierId}` : `/jobs/${jobId}/chat`;
            const res = await api.get(url);
            if (activeKeyRef.current !== key) return;
            if (res.data.success) {
                const chats = res.data.chats || [];
                // Naya message aaya ho to (server ne usay read kar diya) — list aur sidebar dot update
                if (initial || chats.length !== prevMsgLength.current) notifyChatRead();
                setMessages(chats);
                setCurrentUserId(res.data.current_user_id);
            }
        } catch (error) {
            if (activeKeyRef.current === key) setMessages([]);
        } finally {
            if (initial && activeKeyRef.current === key) setChatLoading(false);
        }
    };

    const selectConversation = (conv) => {
        const key = `${conv.id}-${conv.glazier_id || 'none'}`;
        activeKeyRef.current = key;
        selectedKeyRef.current = key;
        // Badge foran hata dein
        setConversations((prev) =>
            prev.map((c) => (`${c.id}-${c.glazier_id || 'none'}` === key ? { ...c, unread_count: 0 } : c))
        );
        prevMsgLength.current = 0;
        firstLoadRef.current = true;
        setMessages([]);
        setNewMessage('');
        setChatLoading(true);
        setSelectedConv(conv);
        fetchChat(conv.id, conv.glazier_id, true);
    };

    const closeConversation = () => {
        activeKeyRef.current = null;
        selectedKeyRef.current = null;
        setSelectedConv(null);
        fetchConversations();
    };

    useEffect(() => {
        let interval;
        if (selectedConv?.id) {
            interval = setInterval(() => fetchChat(selectedConv.id, selectedConv.glazier_id), 5000);
        }
        return () => clearInterval(interval);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedConv?.id, selectedConv?.glazier_id]);

    const handleSendMessage = async (e, customData = null) => {
        if (e) e.preventDefault();
        if (sending) return;
        if (!customData && !newMessage.trim()) return;

        setSending(true);
        try {
            const formData = customData || new FormData();
            if (!customData) {
                formData.append('message', newMessage);
            }
            if (selectedConv?.glazier_id) {
                formData.append('glazier_id', selectedConv.glazier_id);
            }

            const res = await api.post(`/jobs/${selectedConv.id}/chat`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });

            if (res.data.chat) {
                setNewMessage('');
                fetchChat(selectedConv.id, selectedConv.glazier_id);
                fetchConversations();
            }
        } catch (error) {
            toast.error('Send failed');
        } finally {
            setSending(false);
        }
    };

    const handleFileUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const formData = new FormData();
        formData.append('message', 'Sent an attachment');
        formData.append('attachment', file);
        if (selectedConv?.glazier_id) formData.append('glazier_id', selectedConv.glazier_id);
        handleSendMessage(null, formData);
        e.target.value = null;
    };

    const sendSketch = async () => {
        try {
            const image = await canvasRef.current.exportImage('png');
            const res = await fetch(image);
            const blob = await res.blob();
            const formData = new FormData();
            formData.append('message', 'Sent a site sketch');
            formData.append('attachment', blob, 'sketch.png');
            if (selectedConv?.glazier_id) formData.append('glazier_id', selectedConv.glazier_id);
            await handleSendMessage(null, formData);
            setShowSketchModal(false);
        } catch (err) {
            toast.error('Could not send sketch');
        }
    };

    // Naya message aaye to neeche scroll (pehli load par bina animation)
    useEffect(() => {
        if (messages.length > prevMsgLength.current) {
            chatEndRef.current?.scrollIntoView({ behavior: firstLoadRef.current ? 'auto' : 'smooth' });
            firstLoadRef.current = false;
        }
        prevMsgLength.current = messages.length;
    }, [messages]);

    const filteredConversations = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return conversations;
        return conversations.filter(
            (conv) =>
                (conv.lead?.customer_name || '').toLowerCase().includes(q) ||
                String(conv.lead?.lead_number || '').toLowerCase().includes(q) ||
                (conv.display_name || '').toLowerCase().includes(q)
        );
    }, [conversations, searchTerm]);

    // Din ke hisab se messages group
    const messageGroups = useMemo(() => {
        const out = [];
        let last = null;
        messages.forEach((m) => {
            const label = dayLabel(m.created_at);
            if (label !== last) {
                out.push({ label, items: [] });
                last = label;
            }
            out[out.length - 1].items.push(m);
        });
        return out;
    }, [messages]);

    const resolveAttachment = (att) => (att.startsWith('http') ? att : `${STORAGE_BASE_URL}/${att}`);

    return (
        <div className="ms-page container-fluid px-2 py-2 px-md-0">
            <div className={`ms-shell ${selectedConv ? 'chat-open' : ''}`}>
                {/* ================= LEFT: conversations ================= */}
                <aside className="ms-side">
                    <div className="ms-side-head">
                        <div className="d-flex align-items-center gap-2 mb-3">
                            <span className="ms-head-icon"><i className="bi bi-chat-dots"></i></span>
                            <div>
                                <div className="fw-bold" style={{ color: DARK_TEXT, fontSize: '.95rem', lineHeight: 1.1 }}>
                                    Glaziers Chat
                                </div>
                                <div className="text-muted" style={{ fontSize: '.7rem' }}>
                                    {loading ? 'Loading…' : `${conversations.length} conversation${conversations.length === 1 ? '' : 's'}`}
                                    {!loading && totalUnread > 0 && (
                                        <span className="ms-unread-total">{totalUnread} unread</span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="ms-search">
                            <i className="bi bi-search"></i>
                            <input
                                type="text"
                                placeholder="Search customer, lead or glazier"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                            {searchTerm && (
                                <button type="button" className="ms-clear" onClick={() => setSearchTerm('')} title="Clear">
                                    <i className="bi bi-x-lg"></i>
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="ms-list">
                        {loading && [...Array(6)].map((_, i) => <ConvSkeleton key={i} />)}

                        {!loading && filteredConversations.length === 0 && (
                            <div className="ms-empty-small">
                                <i className={`bi ${searchTerm ? 'bi-search' : 'bi-chat-left'}`}></i>
                                <div className="fw-semibold" style={{ fontSize: '.88rem', color: '#64748b' }}>
                                    {searchTerm ? 'No conversations match' : 'No conversations yet'}
                                </div>
                                <small style={{ color: '#94a3b8' }}>
                                    {searchTerm ? 'Try a different name or lead number' : 'Chats with glaziers will appear here'}
                                </small>
                            </div>
                        )}

                        {!loading &&
                            filteredConversations.map((conv) => {
                                const key = `${conv.id}-${conv.glazier_id || 'none'}`;
                                const isSelected =
                                    selectedConv?.id === conv.id && selectedConv?.glazier_id === conv.glazier_id;
                                const hasMsg = conv.has_messages ?? Boolean(conv.last_msg);
                                const unread = isSelected ? 0 : Number(conv.unread_count) || 0;

                                return (
                                    <button
                                        type="button"
                                        key={key}
                                        onClick={() => selectConversation(conv)}
                                        className={`ms-conv ${isSelected ? 'active' : ''} ${unread > 0 ? 'unread' : ''}`}
                                    >
                                        <div className="ms-avatar">
                                            {getInitial(conv.lead?.customer_name)}
                                            {unread > 0 && <span className="ms-avatar-dot" />}
                                        </div>
                                        <div className="flex-grow-1 overflow-hidden text-start">
                                            <div className="d-flex align-items-center justify-content-between gap-2">
                                                <span className="ms-conv-name text-truncate">
                                                    {conv.lead?.customer_name || 'Customer'}
                                                </span>
                                                <span className={`ms-conv-time ${unread > 0 ? 'new' : ''}`}>
                                                    {hasMsg ? listTime(conv.last_msg_at) : conv.lead?.lead_number}
                                                </span>
                                            </div>
                                            <div className="d-flex align-items-center justify-content-between gap-2 mt-1">
                                                <span className={`ms-conv-last text-truncate ${hasMsg ? '' : 'muted'}`}>
                                                    {hasMsg ? conv.last_msg : 'No messages yet'}
                                                </span>
                                                {unread > 0 ? (
                                                    <span className="ms-unread-badge">{unread > 99 ? '99+' : unread}</span>
                                                ) : (
                                                    conv.display_name && (
                                                        <span className="ms-glazier-pill text-truncate">{conv.display_name}</span>
                                                    )
                                                )}
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                    </div>
                </aside>

                {/* ================= RIGHT: chat ================= */}
                <section className="ms-main">
                    {selectedConv ? (
                        <>
                            {/* Chat header */}
                            <div className="ms-chat-head">
                                <button type="button" className="ms-back" onClick={closeConversation} title="Back">
                                    <i className="bi bi-arrow-left"></i>
                                </button>
                                <div className="ms-avatar flex-shrink-0">{getInitial(selectedConv.lead?.customer_name)}</div>
                                <div className="overflow-hidden flex-grow-1">
                                    <div className="ms-chat-title text-truncate">{selectedConv.lead?.customer_name}</div>
                                    <div className="ms-chat-sub text-truncate">
                                        <span className="font-monospace">{selectedConv.lead?.lead_number}</span>
                                        <span className="ms-dot">•</span>
                                        <span>Glazier: <strong>{selectedConv.display_name}</strong></span>
                                    </div>
                                </div>
                                <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                    {/*<button type="button" className="ms-icon-btn" onClick={() => setShowSketchModal(true)} title="Draw a sketch">
                                        <i className="bi bi-pencil"></i>
                                    </button>*/}
                                    <button type="button" className="ms-icon-btn" onClick={() => fileInputRef.current?.click()} title="Attach image">
                                        <i className="bi bi-paperclip"></i>
                                    </button>
                                </div>
                            </div>

                            {/* Messages */}
                            <div className="ms-viewport">
                                <input type="file" ref={fileInputRef} hidden onChange={handleFileUpload} accept="image/*" />

                                {chatLoading && (
                                    <div className="ms-chat-loading">
                                        <div className="spinner-border spinner-border-sm" style={{ color: BRAND_NAVY }}></div>
                                    </div>
                                )}

                                {!chatLoading && messages.length === 0 && (
                                    <div className="ms-empty">
                                        <div className="ms-empty-icon"><i className="bi bi-chat-dots"></i></div>
                                        <div className="fw-semibold" style={{ fontSize: '.92rem', color: '#64748b' }}>
                                            No messages yet
                                        </div>
                                        <small style={{ color: '#94a3b8' }}>
                                            Say hello to {selectedConv.display_name} to start the conversation
                                        </small>
                                    </div>
                                )}

                                {!chatLoading &&
                                    messageGroups.map((group) => (
                                        <div key={group.label}>
                                            <div className="ms-day"><span>{group.label}</span></div>
                                            {group.items.map((msg) => {
                                                const isMe = msg.sender_id === currentUserId;
                                                const showText =
                                                    msg.message && !(msg.attachment && AUTO_TEXTS.includes(msg.message));
                                                return (
                                                    <div key={msg.id} className={`ms-msg ${isMe ? 'me' : 'them'}`}>
                                                        <div className="ms-bubble">
                                                            {showText && <div className="ms-text">{msg.message}</div>}
                                                            {msg.attachment && (
                                                                <a
                                                                    href={resolveAttachment(msg.attachment)}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="ms-attach"
                                                                >
                                                                    <img src={resolveAttachment(msg.attachment)} alt="attachment" />
                                                                </a>
                                                            )}
                                                            <div className="ms-time">{formatTime(msg.created_at)}</div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ))}
                                <div ref={chatEndRef} />
                            </div>

                            {/* Composer */}
                            <form onSubmit={handleSendMessage} className="ms-composer">
                                <div className="ms-input-wrap">
                                    <input
                                        type="text"
                                        placeholder={`Message ${selectedConv.display_name || 'glazier'}`}
                                        value={newMessage}
                                        onChange={(e) => setNewMessage(e.target.value)}
                                    />
                                </div>
                                <button
                                    type="submit"
                                    className="ms-send"
                                    disabled={!newMessage.trim() || sending}
                                    title="Send"
                                >
                                    {sending ? (
                                        <span className="spinner-border spinner-border-sm"></span>
                                    ) : (
                                        <i className="bi bi-send-fill"></i>
                                    )}
                                </button>
                            </form>
                        </>
                    ) : (
                        <div className="ms-welcome">
                            <div className="ms-empty-icon big"><i className="bi bi-chat-left-dots"></i></div>
                            <div className="fw-bold" style={{ color: DARK_TEXT, fontSize: '1.05rem' }}>Welcome to Messenger</div>
                            <small style={{ color: '#94a3b8' }}>Select a conversation to start chatting</small>
                        </div>
                    )}
                </section>
            </div>

            {/* ================= Sketch modal ================= */}
            <Modal show={showSketchModal} onHide={() => setShowSketchModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold" style={{ fontSize: '1rem', color: DARK_TEXT }}>
                        Site sketch
                    </Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <div className="ms-sketch-tools">
                        <div className="d-flex align-items-center gap-2">
                            {SKETCH_COLORS.map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    className={`ms-swatch ${strokeColor === c ? 'on' : ''}`}
                                    style={{ backgroundColor: c }}
                                    onClick={() => setStrokeColor(c)}
                                    title={c}
                                />
                            ))}
                        </div>
                        <div className="d-flex align-items-center gap-2">
                            <i className="bi bi-brush text-muted"></i>
                            <input
                                type="range"
                                min="1"
                                max="16"
                                value={strokeWidth}
                                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                                style={{ width: '90px' }}
                            />
                        </div>
                        <div className="d-flex align-items-center gap-1">
                            <button type="button" className="ms-icon-btn" onClick={() => canvasRef.current?.undo()} title="Undo">
                                <i className="bi bi-arrow-counterclockwise"></i>
                            </button>
                            <button type="button" className="ms-icon-btn" onClick={() => canvasRef.current?.clearCanvas()} title="Clear">
                                <i className="bi bi-trash3"></i>
                            </button>
                        </div>
                    </div>
                    <div className="ms-canvas-wrap">
                        <ReactSketchCanvas
                            ref={canvasRef}
                            width="100%"
                            height="340px"
                            strokeWidth={strokeWidth}
                            strokeColor={strokeColor}
                            canvasColor="#ffffff"
                            style={{ border: 0 }}
                        />
                    </div>
                </Modal.Body>
                <Modal.Footer className="border-0 pt-0">
                    <button type="button" className="ms-btn ghost" onClick={() => setShowSketchModal(false)}>
                        Cancel
                    </button>
                    <button type="button" className="ms-btn primary" onClick={sendSketch} disabled={sending}>
                        <i className="bi bi-send-fill"></i> Send sketch
                    </button>
                </Modal.Footer>
            </Modal>

            <style>{`
                /* ===== Page: screen me fit, main scroll nahi ===== */
                .ms-page {
                    --ms-offset: 120px; /* top navbar + parent padding — gap/scroll aaye to adjust karo */
                    height: calc(100vh - var(--ms-offset));
                    height: calc(100dvh - var(--ms-offset));
                    min-height: 420px;
                    // background-color: #f8f9fa;
                }
                .ms-shell {
                    display: flex; height: 100%; background: #fff; border: 1px solid #eef1f5; border-radius: 18px; overflow: hidden;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }

                /* ===== Sidebar ===== */
                .ms-side {
                    width: 340px; flex-shrink: 0; display: flex; flex-direction: column; min-height: 0;
                    border-right: 1px solid #eef1f5; background: #fff;
                }
                @media (min-width: 1200px) { .ms-side { width: 380px; } }
                .ms-side-head { padding: 14px 16px; border-bottom: 1px solid #eef1f5; flex-shrink: 0; }
                .ms-head-icon {
                    width: 36px; height: 36px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-size: 1.05rem;
                }
                .ms-search {
                    display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px;
                    background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 12px; color: #94a3b8;
                    transition: border-color .2s ease, box-shadow .2s ease, background-color .2s ease;
                }
                .ms-search:focus-within { border-color: ${BRAND_BLUE}; background: #fff; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .ms-search input {
                    flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .84rem; color: ${DARK_TEXT};
                }
                .ms-clear {
                    border: 0; background: transparent; color: #94a3b8; width: 26px; height: 26px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .72rem; flex-shrink: 0;
                }
                .ms-clear:hover { background: #e9edf3; color: ${DARK_TEXT}; }

                .ms-list { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 0 8px; }
                .ms-conv {
                    position: relative; width: calc(100% - 16px); margin: 1px 8px; padding: 10px 12px; border: 0; border-radius: 14px;
                    background: transparent; display: flex; align-items: center; gap: 12px; transition: background-color .15s ease;
                }
                .ms-conv:hover { background: #f6f8fb; }
                .ms-conv.active { background: ${BRAND_TINT}; }
                .ms-conv.active::before {
                    content: ''; position: absolute; left: -8px; top: 14px; bottom: 14px; width: 3px; border-radius: 3px; background: ${BRAND_NAVY};
                }
                .ms-avatar {
                    width: 42px; height: 42px; border-radius: 50%; flex-shrink: 0;
                    display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_NAVY}; color: #fff; font-weight: 700; font-size: .9rem;
                }
                .ms-conv-name { font-weight: 600; font-size: .88rem; color: ${DARK_TEXT}; }
                .ms-conv-lead {
                    font-size: .65rem; color: #94a3b8; flex-shrink: 0;
                    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                }
                .ms-conv-last { font-size: .78rem; color: #64748b; min-width: 0; }
                .ms-conv-last.muted { color: #b0b9c6; }
                .ms-glazier-pill {
                    flex-shrink: 0; max-width: 45%; padding: 2px 8px; border-radius: 999px;
                    background: #fff; border: 1px solid #e5e9f0; color: ${BRAND_NAVY}; font-size: .62rem; font-weight: 700;
                }
                .ms-conv.active .ms-glazier-pill { border-color: rgba(43,58,103,.2); }

                /* ===== Unread ===== */
                .ms-avatar { position: relative; }
                .ms-avatar-dot {
                    position: absolute; top: -1px; right: -1px; width: 12px; height: 12px; border-radius: 50%;
                    background: ${RED}; border: 2px solid #fff;
                }
                .ms-conv.unread { background: #f4f7fd; }
                .ms-conv.unread .ms-conv-name { font-weight: 800; color: #1f2937; }
                .ms-conv.unread .ms-conv-last { font-weight: 600; color: ${DARK_TEXT}; }
                .ms-conv-time { font-size: .66rem; color: #94a3b8; flex-shrink: 0; white-space: nowrap; }
                .ms-conv-time.new { color: ${RED}; font-weight: 700; }
                .ms-unread-badge {
                    flex-shrink: 0; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px;
                    background: ${RED}; color: #fff; font-size: .66rem; font-weight: 700;
                    display: inline-flex; align-items: center; justify-content: center;
                }
                .ms-unread-total {
                    margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #fdecec; color: ${RED};
                    font-size: .64rem; font-weight: 700;
                }
                .ms-empty-small {
                    display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; padding: 40px 20px;
                }
                .ms-empty-small i { font-size: 1.6rem; color: #cbd5e1; margin-bottom: 4px; }

                /* ===== Main chat ===== */
                .ms-main { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; background: #fff; }
                .ms-chat-head {
                    display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 1px solid #eef1f5; flex-shrink: 0;
                }
                .ms-chat-title { font-weight: 700; font-size: .95rem; color: ${DARK_TEXT}; line-height: 1.2; }
                .ms-chat-sub { font-size: .72rem; color: #7b8794; margin-top: 1px; }
                .ms-dot { color: #cbd5e1; margin: 0 6px; }
                .ms-back {
                    display: none; width: 36px; height: 36px; border: 0; border-radius: 50%; background: #f1f3f5; color: ${DARK_TEXT};
                    align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.05rem;
                }
                .ms-icon-btn {
                    width: 36px; height: 36px; border: 0; border-radius: 10px; background: transparent; color: #64748b;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1rem;
                    transition: background-color .15s ease, color .15s ease;
                }
                .ms-icon-btn:hover { background: ${BRAND_TINT}; color: ${BRAND_BLUE}; }

                .ms-viewport { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 20px 16px; background: #f8f9fa; }
                .ms-viewport::-webkit-scrollbar, .ms-list::-webkit-scrollbar { width: 5px; }
                .ms-viewport::-webkit-scrollbar-thumb, .ms-list::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
                .ms-day { position: sticky; top: 0; z-index: 2; text-align: center; padding: 10px 0 6px; pointer-events: none; }
                .ms-day span {
                    display: inline-block; padding: 3px 12px; border-radius: 999px; background: rgba(255,255,255,.95); border: 1px solid #eef1f5;
                    font-size: .66rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #94a3b8;
                }
                .ms-msg { display: flex; margin-bottom: 8px; }
                .ms-msg.me { justify-content: flex-end; }
                .ms-bubble {
                    max-width: min(78%, 520px); padding: 9px 13px 6px; border-radius: 18px; word-break: break-word;
                    box-shadow: 0 1px 2px rgba(16,24,40,.06);
                }
                .ms-msg.me .ms-bubble { background: ${BRAND_NAVY}; color: #fff; border-bottom-right-radius: 5px; }
                .ms-msg.them .ms-bubble { background: #fff; color: ${DARK_TEXT}; border: 1px solid #eef1f5; border-bottom-left-radius: 5px; }
                .ms-text { font-size: .88rem; line-height: 1.4; white-space: pre-wrap; }
                .ms-attach { display: block; margin: 4px 0 2px; }
                .ms-attach img {
                    display: block; max-width: 100%; max-height: 220px; border-radius: 12px; object-fit: cover; background: #fff;
                    border: 1px solid rgba(0,0,0,.08);
                }
                .ms-time { text-align: right; margin-top: 3px; font-size: .62rem; opacity: .65; }

                .ms-chat-loading { display: flex; justify-content: center; padding: 40px 0; }

                .ms-empty, .ms-welcome {
                    height: 100%; min-height: 240px; display: flex; flex-direction: column; align-items: center; justify-content: center;
                    text-align: center; padding: 24px; gap: 4px;
                }
                .ms-welcome { flex: 1; background: #f8f9fa; }
                .ms-empty-icon {
                    width: 64px; height: 64px; border-radius: 50%; background: #eef1f5; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1.6rem; margin-bottom: 8px;
                }
                .ms-empty-icon.big { width: 80px; height: 80px; font-size: 2rem; }

                /* ===== Composer ===== */
                .ms-composer {
                    display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-top: 1px solid #eef1f5; background: #fff; flex-shrink: 0;
                }
                .ms-input-wrap {
                    flex: 1; min-width: 0; height: 44px; padding: 0 16px; display: flex; align-items: center;
                    background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 999px;
                    transition: border-color .2s ease, box-shadow .2s ease, background-color .2s ease;
                }
                .ms-input-wrap:focus-within { border-color: ${BRAND_BLUE}; background: #fff; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .ms-input-wrap input {
                    width: 100%; border: 0; outline: 0; background: transparent; font-size: .88rem; color: ${DARK_TEXT};
                }
                .ms-send {
                    width: 44px; height: 44px; border: 0; border-radius: 50%; flex-shrink: 0; color: #fff; background: ${BRAND_NAVY};
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1rem;
                    box-shadow: 0 6px 14px rgba(16,24,40,.14); transition: transform .1s ease, filter .15s ease, background-color .2s ease;
                }
                .ms-send:hover:not(:disabled) { filter: brightness(1.1); }
                .ms-send:active:not(:disabled) { transform: scale(.94); }
                .ms-send:disabled { background: #cbd5e1; box-shadow: none; cursor: not-allowed; }

                /* ===== Sketch modal ===== */
                .ms-sketch-tools { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 12px; }
                .ms-swatch { width: 26px; height: 26px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px #e5e9f0; }
                .ms-swatch.on { box-shadow: 0 0 0 2px ${BRAND_NAVY}; }
                .ms-canvas-wrap { border: 1.5px solid #e5e9f0; border-radius: 14px; overflow: hidden; }
                .ms-btn {
                    height: 42px; padding: 0 20px; border: 0; border-radius: 12px; font-weight: 700; font-size: .85rem;
                    display: inline-flex; align-items: center; gap: 8px;
                }
                .ms-btn.ghost { background: #f1f3f5; color: ${DARK_TEXT}; }
                .ms-btn.primary { background: ${BRAND_NAVY}; color: #fff; }
                .ms-btn:disabled { opacity: .6; }

                .skeleton-box {
                    border-radius: 6px;
                    background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
                    background-size: 200% 100%;
                    animation: shimmer 1.4s infinite;
                }
                @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                /* ===== Mobile: ek waqt me ek pane ===== */
                @media (max-width: 767.98px) {
                    .ms-page { padding-left: 8px !important; padding-right: 8px !important; }
                    .ms-shell { border-radius: 14px; }
                    .ms-side { width: 100%; border-right: 0; }
                    .ms-main { display: none; }
                    .ms-shell.chat-open .ms-side { display: none; }
                    .ms-shell.chat-open .ms-main { display: flex; }
                    .ms-back { display: inline-flex; }
                    .ms-viewport { padding: 6px 12px 12px; }
                    .ms-bubble { max-width: 86%; }
                    .ms-composer { padding: 8px 10px; }
                }
            `}</style>
        </div>
    );
};

export default Messages;