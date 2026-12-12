import React, { useState, useEffect, useRef, useCallback } from 'react';
import api from '../../../api/axios';
import { Modal } from 'react-bootstrap';
import { ReactSketchCanvas } from 'react-sketch-canvas';
import { toast } from 'react-hot-toast';

const dayLabel = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const today = new Date();
    const y = new Date();
    y.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
};

const ChatTab = ({ job }) => {
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [currentUserId, setCurrentUserId] = useState(null);
    const [previewSrc, setPreviewSrc] = useState(null);

    const [showSketchModal, setShowSketchModal] = useState(false);
    const [strokeColor, setStrokeColor] = useState('#2b3a67');

    const canvasRef = useRef(null);
    const viewportRef = useRef(null);
    const fileInputRef = useRef(null);
    const prevMsgLength = useRef(0);

    const STORAGE_BASE_URL = import.meta.env.VITE_STORAGE_URL;
    const fileUrl = (path) => (/^https?:\/\//.test(path) ? path : `${STORAGE_BASE_URL}/${path}`);

    const fetchChat = useCallback(async () => {
        if (!job?.id) return;
        try {
            const res = await api.get(`/jobs/${job.id}/chat`);
            if (res.data.success) {
                setMessages(res.data.chats || []);
                setCurrentUserId(res.data.current_user_id);
            }
        } catch (error) {
            console.error('Chat fetch error', error);
        } finally {
            setLoading(false);
        }
    }, [job?.id]);

    // initial load + refresh every 5s (paused while the tab is hidden)
    useEffect(() => {
        if (!job?.id) return undefined;
        fetchChat();
        const interval = setInterval(() => {
            if (document.visibilityState === 'visible') fetchChat();
        }, 5000);
        return () => clearInterval(interval);
    }, [job?.id, fetchChat]);

    // scroll to the newest message only when the count grows
    useEffect(() => {
        if (messages.length > prevMsgLength.current) {
            const el = viewportRef.current;
            if (el) setTimeout(() => el.scrollTo({ top: el.scrollHeight, behavior: prevMsgLength.current ? 'smooth' : 'auto' }), 50);
        }
        prevMsgLength.current = messages.length;
    }, [messages]);

    const handleSendMessage = async (e, customData = null) => {
        if (e) e.preventDefault();
        if (!customData && !newMessage.trim()) return;
        if (sending) return;

        setSending(true);
        try {
            const config = customData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {};
            const payload = customData || { message: newMessage.trim() };
            const res = await api.post(`/jobs/${job.id}/chat`, payload, config);
            if (res.data.chat) {
                if (!customData) setNewMessage('');
                fetchChat();
            }
        } catch (error) {
            console.error('Send error:', error.response?.data);
            toast.error(error.response?.data?.message || 'Send failed');
        } finally {
            setSending(false);
        }
    };

    const handleFileUpload = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const formData = new FormData();
        formData.append('message', 'Sent an attachment');
        formData.append('attachment', file);
        handleSendMessage(null, formData);
        e.target.value = null;
    };

    const sendSketch = async () => {
        try {
            const dataUrl = await canvasRef.current.exportImage('png');
            const blob = await (await fetch(dataUrl)).blob();
            const formData = new FormData();
            formData.append('message', 'Sent a site sketch');
            formData.append('attachment', blob, 'sketch.png');
            handleSendMessage(null, formData);
            setShowSketchModal(false);
        } catch (err) {
            toast.error('Sketch failed');
        }
    };

    const partnerName = job?.lead?.creator?.name || 'Office';
    const partnerInitials = partnerName.split(' ').filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase();

    let lastDay = null;

    return (
        <div className="ct-wrap">
            {/* ---------- Header ---------- */}
            <div className="ct-head">
                <div className="ct-partner">
                    <span className="ct-partner-av">{partnerInitials}</span>
                    <div className="min-w-0">
                        <div className="ct-partner-name">{partnerName}</div>
                        <div className="ct-partner-sub">Job chat · updates every few seconds</div>
                    </div>
                </div>
                <button
                    type="button"
                    className="ct-icon-btn"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={sending}
                    title="Send a photo"
                    aria-label="Send a photo"
                >
                    <i className="bi bi-image"></i>
                </button>
            </div>

            {/* ---------- Messages ---------- */}
            <div className="ct-viewport" ref={viewportRef}>
                <input type="file" ref={fileInputRef} hidden onChange={handleFileUpload} accept="image/*" />

                {loading ? (
                    <div className="ct-center"><span className="ct-loader" /></div>
                ) : messages.length > 0 ? (
                    messages.map((msg) => {
                        const isMe = msg.sender_id === currentUserId;
                        const day = dayLabel(msg.created_at);
                        const showDay = day && day !== lastDay;
                        lastDay = day;
                        const isAutoText = msg.attachment && /^Sent (an attachment|a site sketch)$/.test(msg.message || '');
                        return (
                            <React.Fragment key={msg.id}>
                                {showDay && <div className="ct-day"><span>{day}</span></div>}
                                <div className={`ct-row ${isMe ? 'me' : 'them'}`}>
                                    <div className={`ct-bubble ${msg.attachment ? 'has-img' : ''}`}>
                                        {msg.attachment && (
                                            <button type="button" className="ct-img-btn" onClick={() => setPreviewSrc(fileUrl(msg.attachment))}>
                                                <img src={fileUrl(msg.attachment)} alt="Attachment" loading="lazy" />
                                            </button>
                                        )}
                                        {msg.message && !isAutoText && <div className="ct-text">{msg.message}</div>}
                                        <div className="ct-time">
                                            {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </div>
                                    </div>
                                </div>
                            </React.Fragment>
                        );
                    })
                ) : (
                    <div className="ct-center ct-empty">
                        <span className="ct-empty-icon"><i className="bi bi-chat-dots"></i></span>
                        <div className="ct-empty-title">No messages yet</div>
                        <div className="ct-empty-text">Send a message or a site photo to start the conversation.</div>
                    </div>
                )}
            </div>

            {/* ---------- Composer ---------- */}
            <form onSubmit={handleSendMessage} className="ct-composer">
                <button type="button" className="ct-attach" onClick={() => fileInputRef.current?.click()} aria-label="Attach photo" disabled={sending}>
                    <i className="bi bi-paperclip"></i>
                </button>
                <input
                    type="text"
                    className="ct-input"
                    placeholder="Type a message"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                />
                <button type="submit" disabled={!newMessage.trim() || sending} className="ct-send" aria-label="Send">
                    {sending ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-send-fill"></i>}
                </button>
            </form>

            {/* ---------- Image preview ---------- */}
            <Modal show={!!previewSrc} onHide={() => setPreviewSrc(null)} centered size="lg" contentClassName="ct-preview-modal">
                <Modal.Body className="p-0 position-relative">
                    <button type="button" className="ct-preview-close" onClick={() => setPreviewSrc(null)} aria-label="Close">
                        <i className="bi bi-x-lg"></i>
                    </button>
                    {previewSrc && <img src={previewSrc} alt="Attachment" className="ct-preview-img" />}
                    {previewSrc && (
                        <a href={previewSrc} target="_blank" rel="noopener noreferrer" className="ct-preview-open">
                            <i className="bi bi-box-arrow-up-right"></i> Open original
                        </a>
                    )}
                </Modal.Body>
            </Modal>

            {/* ---------- Sketch modal (kept for later use) ---------- */}
            <Modal show={showSketchModal} onHide={() => setShowSketchModal(false)} size="lg" centered>
                <Modal.Header closeButton>
                    <Modal.Title className="h6">Draw sketch</Modal.Title>
                </Modal.Header>
                <Modal.Body className="bg-light">
                    <div className="bg-white rounded-3 overflow-hidden border" style={{ height: '400px' }}>
                        <ReactSketchCanvas ref={canvasRef} strokeWidth={4} strokeColor={strokeColor} />
                    </div>
                    <div className="d-flex gap-2 mt-3 justify-content-center">
                        {['#000000', '#dc3545', '#198754', '#0d6efd'].map((c) => (
                            <button
                                key={c}
                                type="button"
                                onClick={() => setStrokeColor(c)}
                                aria-label={`Colour ${c}`}
                                style={{ width: 30, height: 30, backgroundColor: c, borderRadius: '50%', border: strokeColor === c ? '3px solid orange' : 'none' }}
                            />
                        ))}
                        <button type="button" className="btn btn-sm btn-outline-secondary ms-auto" onClick={() => canvasRef.current.clearCanvas()}>Clear</button>
                    </div>
                </Modal.Body>
                <Modal.Footer>
                    <button type="button" className="btn btn-primary w-100 rounded-pill" onClick={sendSketch}>Send sketch</button>
                </Modal.Footer>
            </Modal>

            <style>{`
                .ct-wrap {
                    --ct-navy: #34497e; --ct-text: #2f3542; --ct-muted: #8a94a6; --ct-border: #eef1f5;
                    display: flex; flex-direction: column; overflow: hidden; color: var(--ct-text);
                    height: clamp(440px, calc(100vh - 340px), 680px); height: clamp(440px, calc(100dvh - 340px), 680px);
                    background: #fff; border: 1px solid var(--ct-border); border-radius: 20px; box-shadow: 0 8px 24px rgba(16,24,40,.05);
                }
                .min-w-0 { min-width: 0; }

                .ct-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--ct-border); }
                .ct-partner { display: flex; align-items: center; gap: 10px; min-width: 0; }
                .ct-partner-av { width: 40px; height: 40px; border-radius: 13px; flex-shrink: 0; background: linear-gradient(135deg, #34497e, #4a64a3); color: #fff; font-weight: 800; font-size: .85rem; display: flex; align-items: center; justify-content: center; }
                .ct-partner-name { font-weight: 700; font-size: .92rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .ct-partner-sub { font-size: .72rem; color: var(--ct-muted); }
                .ct-icon-btn { width: 38px; height: 38px; border-radius: 12px; border: 1px solid #e5e9f0; background: #fff; color: var(--ct-navy); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
                .ct-icon-btn:hover:not(:disabled) { background: #f4f6fa; }

                .ct-viewport { flex: 1; min-height: 0; overflow-y: auto; padding: 14px; background: #f6f8fb; }
                .ct-viewport::-webkit-scrollbar { width: 4px; }
                .ct-viewport::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
                .ct-day { display: flex; justify-content: center; margin: 6px 0 12px; }
                .ct-day span { font-size: .7rem; font-weight: 700; color: var(--ct-muted); background: #fff; border: 1px solid var(--ct-border); padding: 3px 12px; border-radius: 999px; }
                .ct-row { display: flex; margin-bottom: 8px; }
                .ct-row.me { justify-content: flex-end; }
                .ct-bubble { max-width: min(78%, 420px); padding: 9px 12px 6px; border-radius: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.06); }
                .ct-row.me .ct-bubble { background: var(--ct-navy); color: #fff; border-bottom-right-radius: 6px; }
                .ct-row.them .ct-bubble { background: #fff; color: var(--ct-text); border: 1px solid var(--ct-border); border-bottom-left-radius: 6px; }
                .ct-bubble.has-img { padding: 5px 5px 6px; }
                .ct-img-btn { display: block; border: 0; padding: 0; background: none; border-radius: 12px; overflow: hidden; cursor: zoom-in; }
                .ct-img-btn img { display: block; width: 100%; max-width: 280px; max-height: 240px; object-fit: cover; }
                .ct-text { font-size: .9rem; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
                .ct-bubble.has-img .ct-text { padding: 6px 7px 0; }
                .ct-time { font-size: .64rem; text-align: right; margin-top: 3px; opacity: .65; padding: 0 4px; }

                .ct-center { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
                .ct-loader { width: 28px; height: 28px; border-radius: 50%; border: 3px solid #dfe5ee; border-top-color: var(--ct-navy); animation: ctSpin .8s linear infinite; }
                .ct-empty-icon { width: 56px; height: 56px; border-radius: 18px; background: #fff; border: 1px solid var(--ct-border); color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; margin-bottom: 10px; }
                .ct-empty-title { font-weight: 700; }
                .ct-empty-text { font-size: .8rem; color: var(--ct-muted); max-width: 260px; }

                .ct-composer { display: flex; align-items: center; gap: 8px; padding: 10px; border-top: 1px solid var(--ct-border); background: #fff; }
                .ct-attach { width: 42px; height: 42px; border-radius: 50%; border: 0; background: #f1f4f9; color: #5b6575; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.05rem; }
                .ct-attach:hover:not(:disabled) { background: #e7ecf4; }
                .ct-input { flex: 1; min-width: 0; height: 44px; border-radius: 999px; border: 1px solid #e5e9f0; background: #f8fafc; padding: 0 16px; font-size: .9rem; outline: 0; color: var(--ct-text); }
                .ct-input:focus { border-color: var(--ct-navy); background: #fff; box-shadow: 0 0 0 3px rgba(52,73,126,.10); }
                .ct-send { width: 44px; height: 44px; border-radius: 50%; border: 0; background: var(--ct-navy); color: #fff; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-shadow: 0 6px 14px rgba(52,73,126,.28); transition: opacity .15s ease; }
                .ct-send:disabled { opacity: .4; box-shadow: none; }

                .ct-preview-modal { background: #0f172a; border: 0; border-radius: 16px; overflow: hidden; }
                .ct-preview-img { display: block; width: 100%; max-height: 80vh; object-fit: contain; }
                .ct-preview-close { position: absolute; top: 10px; right: 10px; z-index: 2; width: 38px; height: 38px; border-radius: 50%; border: 0; background: rgba(0,0,0,.5); color: #fff; }
                .ct-preview-open { position: absolute; left: 10px; bottom: 10px; padding: 6px 12px; border-radius: 999px; background: rgba(0,0,0,.55); color: #fff; font-size: .78rem; font-weight: 600; text-decoration: none; }
                .ct-preview-open:hover { color: #fff; }

                @keyframes ctSpin { to { transform: rotate(360deg); } }
                @media (max-width: 767.98px) {
                    .ct-wrap { height: calc(100dvh - 330px - env(safe-area-inset-bottom)); min-height: 420px; }
                    .ct-icon-btn { display: none; }
                }
            `}</style>
        </div>
    );
};

export default ChatTab;