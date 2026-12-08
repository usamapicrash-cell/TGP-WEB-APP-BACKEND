import React, { useState, useEffect, useRef, useMemo } from 'react';
import api from '../../../../api/axios';
import EmailCustomer from './EmailCustomer';
import EmailSupplier from './EmailSupplier';
import { Modal } from 'react-bootstrap';
import { ReactSketchCanvas } from 'react-sketch-canvas';
import { toast } from 'react-hot-toast';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';

const SKETCH_COLORS = ['#2b3a67', '#d52b1e', '#2ca01c', '#ed6a10', '#111827'];
const AUTO_TEXTS = ['Sent an attachment', 'Sent a site sketch'];

const getInitials = (name) =>
    (name || '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('') || '?';

const formatTime = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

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

const SUB_TABS = [
    { key: 'glazier', label: 'Glazier chat', icon: 'bi-chat-left-text' },
    { key: 'customer', label: 'Email customer', icon: 'bi-envelope-paper' },
    { key: 'supplier', label: 'Email supplier', icon: 'bi-truck' },
];

const ChatTab = ({ lead, job }) => {
    // Job object ya lead.gjob se glaziers find karein
    const targetJob = job || lead?.gjob;
    const glaziers = useMemo(
        () => targetJob?.glaziers || (targetJob?.glazier ? [targetJob.glazier] : []),
        [targetJob]
    );
    const isGlazierAssigned = glaziers.length > 0;

    const [activeSubTab, setActiveSubTab] = useState(isGlazierAssigned ? 'glazier' : 'customer');
    const [selectedGlazier, setSelectedGlazier] = useState(glaziers.length > 0 ? glaziers[0] : null);
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState('');
    const [currentUserId, setCurrentUserId] = useState(null);
    const [chatLoading, setChatLoading] = useState(false);
    const [sending, setSending] = useState(false);
    const [showGlazierMenu, setShowGlazierMenu] = useState(false);

    const prevMsgLength = useRef(0);
    const firstLoadRef = useRef(true);
    const activeKeyRef = useRef(null); // purane glazier ka late response na aaye
    const [showSketchModal, setShowSketchModal] = useState(false);
    const [strokeColor, setStrokeColor] = useState('#2b3a67');
    const [strokeWidth, setStrokeWidth] = useState(4);

    const canvasRef = useRef(null);
    const chatEndRef = useRef(null);
    const fileInputRef = useRef(null);
    const menuRef = useRef(null);

    const STORAGE_BASE_URL = import.meta.env.VITE_STORAGE_URL;

    // Synchronize initial glazier on job load or glazier array update
    useEffect(() => {
        if (glaziers.length > 0 && (!selectedGlazier || !glaziers.some((g) => g.id === selectedGlazier.id))) {
            setSelectedGlazier(glaziers[0]);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [glaziers]);

    // Glazier menu: bahar click / Esc par band
    useEffect(() => {
        const onDown = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) setShowGlazierMenu(false);
        };
        const onKey = (e) => { if (e.key === 'Escape') setShowGlazierMenu(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, []);

    const fetchGlazierChat = async (initial = false) => {
        const jobId = targetJob?.id;
        if (!jobId) return;
        const key = `${jobId}-${selectedGlazier?.id || 'none'}`;
        try {
            // URL mein selected glazier_id bhejna lazmi hai
            const url = selectedGlazier?.id
                ? `/jobs/${jobId}/chat?glazier_id=${selectedGlazier.id}`
                : `/jobs/${jobId}/chat`;

            const res = await api.get(url);
            if (activeKeyRef.current !== key) return;

            if (res.data.success) {
                setMessages(res.data.chats || []);
                setCurrentUserId(res.data.current_user_id);
            }
        } catch (error) {
            console.error('Chat fetch error', error);
        } finally {
            if (initial && activeKeyRef.current === key) setChatLoading(false);
        }
    };

    // Polling Logic - fetches chat specific to currently selected glazier
    useEffect(() => {
        let interval;
        const jobId = targetJob?.id;
        if (activeSubTab === 'glazier' && isGlazierAssigned && jobId) {
            activeKeyRef.current = `${jobId}-${selectedGlazier?.id || 'none'}`;
            prevMsgLength.current = 0;
            firstLoadRef.current = true;
            setMessages([]);
            setChatLoading(true);
            fetchGlazierChat(true);
            interval = setInterval(fetchGlazierChat, 5000);
        }
        return () => clearInterval(interval);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeSubTab, targetJob?.id, isGlazierAssigned, selectedGlazier?.id]);

    const handleSendGlazierMessage = async (e, customData = null) => {
        if (e) e.preventDefault();
        if (sending) return;
        if (!newMessage.trim() && !customData) return;

        setSending(true);
        try {
            const jobId = targetJob?.id;
            const formData = customData || new FormData();
            if (!customData) {
                formData.append('message', newMessage);
            }
            if (selectedGlazier) {
                formData.append('glazier_id', selectedGlazier.id);
            }

            const res = await api.post(`/jobs/${jobId}/chat`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });

            if (res.data.chat) {
                setNewMessage('');
                fetchGlazierChat();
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
        if (selectedGlazier) formData.append('glazier_id', selectedGlazier.id);

        handleSendGlazierMessage(null, formData);
        toast.success('File uploading...');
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
            if (selectedGlazier) formData.append('glazier_id', selectedGlazier.id);
            await handleSendGlazierMessage(null, formData);
            setShowSketchModal(false);
        } catch (err) {
            toast.error('Sketch failed');
        }
    };

    // Auto Scroll Logic
    useEffect(() => {
        if (messages.length > prevMsgLength.current) {
            const behavior = firstLoadRef.current ? 'auto' : 'smooth';
            setTimeout(() => {
                chatEndRef.current?.scrollIntoView({ behavior });
            }, 100);
            firstLoadRef.current = false;
        }
        prevMsgLength.current = messages.length;
    }, [messages]);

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
    const visibleTabs = SUB_TABS.filter((t) => t.key !== 'glazier' || isGlazierAssigned);

    return (
        <div className="ct-card">
            {/* ---------------- Header: sub tabs + glazier selector ---------------- */}
            <div className="ct-head">
                <div className="ct-tabs hide-scrollbar">
                    {visibleTabs.map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            className={`ct-tab ${activeSubTab === t.key ? 'active' : ''}`}
                            onClick={() => setActiveSubTab(t.key)}
                        >
                            <i className={`bi ${t.icon}`}></i>
                            <span>{t.label}</span>
                        </button>
                    ))}
                </div>

                {/* Glazier selector */}
                {activeSubTab === 'glazier' && glaziers.length > 0 && (
                    <div className="ct-glazier" ref={menuRef}>
                        <button type="button" className="ct-glazier-btn" onClick={() => setShowGlazierMenu((v) => !v)}>
                            <span className="ct-av">{getInitials(selectedGlazier?.name)}</span>
                            <span className="ct-glazier-text">
                                <small>Chatting with</small>
                                <b className="text-truncate">{selectedGlazier?.name || 'Select glazier'}</b>
                            </span>
                            <i className={`bi bi-chevron-${showGlazierMenu ? 'up' : 'down'}`}></i>
                        </button>

                        {showGlazierMenu && (
                            <div className="ct-menu">
                                <div className="ct-menu-head">Select glazier</div>
                                {glaziers.map((glz) => {
                                    const isSelected = selectedGlazier?.id === glz.id;
                                    return (
                                        <button
                                            key={glz.id}
                                            type="button"
                                            className={`ct-menu-item ${isSelected ? 'selected' : ''}`}
                                            onClick={() => { setSelectedGlazier(glz); setShowGlazierMenu(false); }}
                                        >
                                            <span className="ct-av">{getInitials(glz.name)}</span>
                                            <span className="ct-menu-name text-truncate">{glz.name}</span>
                                            {isSelected && <i className="bi bi-check-lg"></i>}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* ---------------- Viewports ---------------- */}
            <div className="ct-body">
                {activeSubTab === 'glazier' && (
                    <>
                        <div className="ct-viewport">
                            {chatLoading && messages.length === 0 && (
                                <div className="ct-center">
                                    <span className="spinner-border spinner-border-sm" style={{ color: BRAND_NAVY }}></span>
                                </div>
                            )}

                            {!chatLoading && messages.length === 0 && (
                                <div className="ct-center">
                                    <span className="ct-empty-icon"><i className="bi bi-chat-dots"></i></span>
                                    <div className="fw-semibold" style={{ fontSize: '.92rem', color: '#64748b' }}>
                                        No messages with {selectedGlazier?.name || 'glazier'} yet
                                    </div>
                                    <small style={{ color: '#94a3b8' }}>Send a message to start the conversation</small>
                                </div>
                            )}

                            {messageGroups.map((group) => (
                                <div key={group.label}>
                                    <div className="ct-day"><span>{group.label}</span></div>
                                    {group.items.map((msg) => {
                                        const isMe = msg.sender_id === currentUserId;
                                        const showText = msg.message && !(msg.attachment && AUTO_TEXTS.includes(msg.message));
                                        return (
                                            <div key={msg.id} className={`ct-msg ${isMe ? 'me' : 'them'}`}>
                                                <div className="ct-bubble">
                                                    {showText && <div className="ct-text">{msg.message}</div>}
                                                    {msg.attachment && (
                                                        <a href={resolveAttachment(msg.attachment)} target="_blank" rel="noreferrer" className="ct-attach">
                                                            <img src={resolveAttachment(msg.attachment)} alt="attachment" />
                                                        </a>
                                                    )}
                                                    <div className="ct-time">{formatTime(msg.created_at)}</div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ))}
                            <div ref={chatEndRef} />
                        </div>

                        {/* Composer */}
                        <form onSubmit={handleSendGlazierMessage} className="ct-composer">
                            <input type="file" ref={fileInputRef} hidden onChange={handleFileUpload} accept="image/*" />
                            <button type="button" className="ct-icon-btn" onClick={() => fileInputRef.current.click()} title="Attach image">
                                <i className="bi bi-paperclip"></i>
                            </button>
                            {/*<button type="button" className="ct-icon-btn" onClick={() => setShowSketchModal(true)} title="Draw a sketch">
                                <i className="bi bi-pencil"></i>
                            </button>*/}
                            <div className="ct-input-wrap">
                                <input
                                    type="text"
                                    placeholder={`Message ${selectedGlazier?.name || 'glazier'}`}
                                    value={newMessage}
                                    onChange={(e) => setNewMessage(e.target.value)}
                                />
                            </div>
                            <button type="submit" className="ct-send" disabled={!newMessage.trim() || sending} title="Send">
                                {sending ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-send-fill"></i>}
                            </button>
                        </form>
                    </>
                )}

                {activeSubTab === 'customer' && (
                    <div className="ct-email-pane">
                        <EmailCustomer lead={lead} />
                    </div>
                )}

                {activeSubTab === 'supplier' && (
                    <div className="ct-email-pane">
                        <EmailSupplier lead={lead} />
                    </div>
                )}
            </div>

            {/* ---------------- Sketch modal ---------------- */}
            <Modal show={showSketchModal} onHide={() => setShowSketchModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold" style={{ fontSize: '1rem', color: DARK_TEXT }}>Site sketch</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <div className="ct-sketch-tools">
                        <div className="d-flex align-items-center gap-2">
                            {SKETCH_COLORS.map((c) => (
                                <button
                                    key={c} type="button" title={c}
                                    className={`ct-swatch ${strokeColor === c ? 'on' : ''}`}
                                    style={{ backgroundColor: c }}
                                    onClick={() => setStrokeColor(c)}
                                />
                            ))}
                        </div>
                        <div className="d-flex align-items-center gap-2">
                            <i className="bi bi-brush text-muted"></i>
                            <input type="range" min="1" max="16" value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} style={{ width: 90 }} />
                        </div>
                        <div className="d-flex align-items-center gap-1">
                            <button type="button" className="ct-icon-btn" onClick={() => canvasRef.current?.undo()} title="Undo"><i className="bi bi-arrow-counterclockwise"></i></button>
                            <button type="button" className="ct-icon-btn" onClick={() => canvasRef.current?.clearCanvas()} title="Clear"><i className="bi bi-trash3"></i></button>
                        </div>
                    </div>
                    <div className="ct-canvas-wrap">
                        <ReactSketchCanvas
                            ref={canvasRef} width="100%" height="340px"
                            strokeWidth={strokeWidth} strokeColor={strokeColor} canvasColor="#ffffff" style={{ border: 0 }}
                        />
                    </div>
                </Modal.Body>
                <Modal.Footer className="border-0 pt-0">
                    <button type="button" className="ct-btn ghost" onClick={() => setShowSketchModal(false)}>Cancel</button>
                    <button type="button" className="ct-btn primary" onClick={sendSketch} disabled={sending}>
                        <i className="bi bi-send-fill"></i> Send sketch
                    </button>
                </Modal.Footer>
            </Modal>

            <style>{`
                .hide-scrollbar { scrollbar-width: none; -ms-overflow-style: none; }
                .hide-scrollbar::-webkit-scrollbar { display: none; }

                .ct-card {
                    display: flex; flex-direction: column; height: min(720px, 80vh); min-height: 460px;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }

                /* ===== Header ===== */
                .ct-head {
                    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; flex-shrink: 0;
                    padding: 10px 14px; border-bottom: 1px solid #eef1f5; border-radius: 18px 18px 0 0; background: #fff;
                }
                .ct-tabs { display: inline-flex; gap: 4px; padding: 3px; background: #eceff3; border-radius: 14px; overflow-x: auto; max-width: 100%; }
                .ct-tab {
                    flex-shrink: 0; display: inline-flex; align-items: center; gap: 7px; border: 0; background: transparent; color: #6c757d;
                    padding: 7px 14px; border-radius: 11px; font-size: .78rem; font-weight: 600; white-space: nowrap; transition: all .15s ease;
                }
                .ct-tab:hover:not(.active) { color: ${DARK_TEXT}; }
                .ct-tab.active { background: #fff; color: ${BRAND_NAVY}; box-shadow: 0 2px 8px rgba(16,24,40,.1); }

                .ct-av {
                    width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0; font-size: .64rem; font-weight: 700;
                    display: inline-flex; align-items: center; justify-content: center; background: ${BRAND_NAVY}; color: #fff;
                }
                .ct-glazier { position: relative; }
                .ct-glazier-btn {
                    display: inline-flex; align-items: center; gap: 10px; height: 44px; padding: 0 12px 0 8px; background: #fff;
                    border: 1.5px solid #e5e9f0; border-radius: 14px; transition: background-color .15s ease;
                }
                .ct-glazier-btn:hover { background: #f6f8fb; }
                .ct-glazier-btn > i { font-size: .7rem; color: #94a3b8; }
                .ct-glazier-text { display: flex; flex-direction: column; text-align: left; min-width: 0; max-width: 160px; line-height: 1.15; }
                .ct-glazier-text small { font-size: .56rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
                .ct-glazier-text b { font-size: .82rem; color: ${DARK_TEXT}; }
                .ct-menu {
                    position: absolute; right: 0; top: calc(100% + 8px); min-width: 230px; padding: 6px; z-index: 40;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 16px; box-shadow: 0 14px 34px rgba(16,24,40,.18);
                }
                .ct-menu-head { padding: 6px 10px 8px; font-size: .62rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
                .ct-menu-item {
                    width: 100%; display: flex; align-items: center; gap: 10px; border: 0; background: transparent; padding: 7px 10px;
                    border-radius: 10px; text-align: left; transition: background-color .15s ease;
                }
                .ct-menu-item:hover { background: #f6f8fb; }
                .ct-menu-item.selected { background: ${BRAND_TINT}; }
                .ct-menu-item i { color: ${BRAND_NAVY}; }
                .ct-menu-name { flex: 1; min-width: 0; font-size: .82rem; font-weight: 600; color: ${DARK_TEXT}; }

                /* ===== Body ===== */
                .ct-body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
                .ct-email-pane { flex: 1; min-height: 0; background: #f8f9fa; border-radius: 0 0 18px 18px; padding: 10px; }

                .ct-viewport { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 18px 14px; background: #f8f9fa; }
                .ct-viewport::-webkit-scrollbar { width: 5px; }
                .ct-viewport::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
                .ct-center { height: 100%; min-height: 200px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 4px; }
                .ct-empty-icon {
                    width: 64px; height: 64px; border-radius: 50%; background: #eef1f5; color: #94a3b8; font-size: 1.6rem; margin-bottom: 8px;
                    display: inline-flex; align-items: center; justify-content: center;
                }
                .ct-day { position: sticky; top: 0; z-index: 2; text-align: center; padding: 10px 0 6px; pointer-events: none; }
                .ct-day span {
                    display: inline-block; padding: 3px 12px; border-radius: 999px; background: rgba(255,255,255,.95); border: 1px solid #eef1f5;
                    font-size: .64rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #94a3b8;
                }
                .ct-msg { display: flex; margin-bottom: 8px; }
                .ct-msg.me { justify-content: flex-end; }
                .ct-bubble { max-width: min(78%, 520px); padding: 9px 13px 6px; border-radius: 18px; word-break: break-word; box-shadow: 0 1px 2px rgba(16,24,40,.06); }
                .ct-msg.me .ct-bubble { background: ${BRAND_NAVY}; color: #fff; border-bottom-right-radius: 5px; }
                .ct-msg.them .ct-bubble { background: #fff; color: ${DARK_TEXT}; border: 1px solid #eef1f5; border-bottom-left-radius: 5px; }
                .ct-text { font-size: .88rem; line-height: 1.4; white-space: pre-wrap; }
                .ct-attach { display: block; margin: 4px 0 2px; }
                .ct-attach img { display: block; max-width: 100%; max-height: 220px; border-radius: 12px; object-fit: cover; background: #fff; border: 1px solid rgba(0,0,0,.08); }
                .ct-time { text-align: right; margin-top: 3px; font-size: .62rem; opacity: .65; }

                /* ===== Composer ===== */
                .ct-composer {
                    display: flex; align-items: center; gap: 8px; padding: 10px 14px; flex-shrink: 0;
                    border-top: 1px solid #eef1f5; background: #fff; border-radius: 0 0 18px 18px;
                }
                .ct-icon-btn {
                    width: 38px; height: 38px; border: 0; border-radius: 12px; background: transparent; color: #64748b; flex-shrink: 0;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1rem; transition: background-color .15s ease, color .15s ease;
                }
                .ct-icon-btn:hover { background: ${BRAND_TINT}; color: ${BRAND_BLUE}; }
                .ct-input-wrap {
                    flex: 1; min-width: 0; height: 44px; padding: 0 16px; display: flex; align-items: center; background: #f8fafc;
                    border: 1.5px solid #e5e9f0; border-radius: 999px; transition: border-color .2s ease, box-shadow .2s ease, background-color .2s ease;
                }
                .ct-input-wrap:focus-within { border-color: ${BRAND_BLUE}; background: #fff; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .ct-input-wrap input { width: 100%; border: 0; outline: 0; background: transparent; font-size: .88rem; color: ${DARK_TEXT}; }
                .ct-send {
                    width: 44px; height: 44px; border: 0; border-radius: 50%; flex-shrink: 0; color: #fff; background: ${BRAND_NAVY};
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1rem;
                    box-shadow: 0 6px 14px rgba(16,24,40,.14); transition: transform .1s ease, filter .15s ease;
                }
                .ct-send:hover:not(:disabled) { filter: brightness(1.1); }
                .ct-send:active:not(:disabled) { transform: scale(.94); }
                .ct-send:disabled { background: #cbd5e1; box-shadow: none; cursor: not-allowed; }

                /* ===== Sketch modal ===== */
                .ct-sketch-tools { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 12px; }
                .ct-swatch { width: 26px; height: 26px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px #e5e9f0; }
                .ct-swatch.on { box-shadow: 0 0 0 2px ${BRAND_NAVY}; }
                .ct-canvas-wrap { border: 1.5px solid #e5e9f0; border-radius: 14px; overflow: hidden; }
                .ct-btn { height: 42px; padding: 0 20px; border: 0; border-radius: 12px; font-weight: 700; font-size: .85rem; display: inline-flex; align-items: center; gap: 8px; }
                .ct-btn.ghost { background: #f1f3f5; color: ${DARK_TEXT}; }
                .ct-btn.primary { background: ${BRAND_NAVY}; color: #fff; }
                .ct-btn:disabled { opacity: .6; }

                @media (max-width: 767.98px) {
                    .ct-card { height: 78vh; height: 78dvh; border-radius: 16px; }
                    .ct-head { padding: 8px 10px; }
                    .ct-tabs { width: 100%; }
                    .ct-tab { flex: 1; justify-content: center; padding: 7px 10px; }
                    .ct-tab span { display: none; }
                    .ct-tab.active span { display: inline; }
                    .ct-glazier, .ct-glazier-btn { width: 100%; }
                    .ct-glazier-text { max-width: none; flex: 1; }
                    .ct-menu { left: 0; right: 0; min-width: 0; }
                    .ct-viewport { padding: 4px 10px 10px; }
                    .ct-bubble { max-width: 86%; }
                    .ct-composer { padding: 8px 10px; gap: 6px; }
                    .ct-email-pane { padding: 6px; }
                }
            `}</style>
        </div>
    );
};

export default ChatTab;