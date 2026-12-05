import React, { useState, useEffect, useRef, useCallback } from 'react';
import api from '../../api/axios';
import { useCall } from '../../context/CallingContext';
import { getEcho } from '../../lib/echo';

const THEME = '#34497e';
const POLL_MS = 15000; // realtime fail ho to bhi panel khula ho tab har 15s refresh

const last10 = (raw) => String(raw || '').replace(/\D/g, '').slice(-10);

const dayLabel = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
};

const timeLabel = (msg) => {
    if (msg.created_at) {
        const d = new Date(msg.created_at);
        if (!Number.isNaN(d.getTime())) {
            return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
    }
    return msg.time || '';
};

/* Outgoing message ki status icon:
   sending -> clock | sent -> ✓ | delivered -> ✓✓ (neela) | failed -> ! (laal) */
const StatusMark = ({ status }) => {
    if (status === 'sending') return <i className="bi bi-clock" title="Sending"></i>;
    if (status === 'failed') {
        return <i className="bi bi-exclamation-circle-fill" style={{ color: '#fca5a5' }} title="Failed"></i>;
    }
    if (status === 'delivered') {
        return <i className="bi bi-check2-all" style={{ color: '#7dd3fc' }} title="Delivered"></i>;
    }
    return <i className="bi bi-check2" title="Sent"></i>;
};

const statusText = (status) => {
    if (status === 'sending') return 'Sending…';
    if (status === 'failed') return 'Failed';
    if (status === 'delivered') return 'Delivered';
    return 'Sent';
};

const OrderCommunication = ({ phoneNumber, clientName }) => {
    const { makeCall } = useCall();
    const [viewType, setViewType] = useState(null); // 'sms' or null
    const [typedMessage, setTypedMessage] = useState('');
    const [messages, setMessages] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);

    const chatBodyRef = useRef(null);
    const viewTypeRef = useRef(null);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => { isMountedRef.current = false; };
    }, []);

    useEffect(() => { viewTypeRef.current = viewType; }, [viewType]);

    // ---------------- Fetch history ----------------
    // NOTE: params use karna zaroori hai — template string me "+1541..." ka '+' URL me space ban jata tha.
    const fetchSmsHistory = useCallback(async (silent = false) => {
        if (!phoneNumber) return;
        try {
            if (!silent) setLoading(true);
            setLoadError(false);
            const response = await api.get('/communications/sms-history', { params: { phone: phoneNumber } });
            if (!isMountedRef.current) return;
            const server = response.data?.messages || [];
            // Abhi bheje ja rahe (sending) placeholders gayab na hon
            setMessages((prev) => [...server, ...prev.filter((m) => m.status === 'sending')]);
            setUnreadCount(0);
        } catch (error) {
            console.error('Error fetching SMS history:', error);
            if (isMountedRef.current && !silent) setLoadError(true);
        } finally {
            if (isMountedRef.current && !silent) setLoading(false);
        }
    }, [phoneNumber]);

    useEffect(() => {
        if (viewType === 'sms') fetchSmsHistory();
    }, [viewType, fetchSmsHistory]);

    // Panel khula ho to halka polling (realtime ka backup)
    useEffect(() => {
        if (viewType !== 'sms') return;
        const id = setInterval(() => fetchSmsHistory(true), POLL_MS);
        return () => clearInterval(id);
    }, [viewType, fetchSmsHistory]);

    useEffect(() => {
        if (chatBodyRef.current) {
            chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
        }
    }, [messages, viewType]);

    // ---------------- Realtime (naya reply + delivered/failed) ----------------
    useEffect(() => {
        if (!phoneNumber) return;
        const echo = getEcho();
        if (!echo) return;

        const mine = last10(phoneNumber);
        const channel = echo.channel('sms-activity');

        const handler = (e) => {
            if (!e || e.phone !== mine) return;
            if (viewTypeRef.current === 'sms') {
                fetchSmsHistory(true);
            } else if (e.reason === 'incoming') {
                setUnreadCount((prev) => prev + 1);
            }
        };

        channel.listen('.SmsActivityUpdated', handler);
        return () => {
            try { channel.stopListening('.SmsActivityUpdated', handler); } catch (err) { /* ignore */ }
        };
    }, [phoneNumber, fetchSmsHistory]);

    // ---------------- Send ----------------
    const sendText = async (text) => {
        if (!text.trim() || !phoneNumber) return;

        const placeholderId = `tmp-${Date.now()}`;
        setMessages((prev) => [
            ...prev,
            {
                id: placeholderId,
                type: 'outgoing',
                text,
                status: 'sending',
                created_at: new Date().toISOString(),
            },
        ]);

        try {
            const response = await api.post('/communications/send-sms', { to: phoneNumber, message: text });
            setMessages((prev) =>
                prev.map((msg) =>
                    msg.id === placeholderId
                        ? {
                            ...msg,
                            id: response.data.id ?? placeholderId,
                            status: response.data.status || 'sent',
                            created_at: response.data.created_at || msg.created_at,
                        }
                        : msg
                )
            );
        } catch (error) {
            const backendError = error.response?.data?.error || 'Unknown server error';
            const savedId = error.response?.data?.id;
            alert(`SMS Error: ${backendError}`);
            setMessages((prev) =>
                prev.map((msg) =>
                    msg.id === placeholderId
                        ? { ...msg, id: savedId ?? placeholderId, status: 'failed' }
                        : msg
                )
            );
        }
    };

    const handleSendMessage = (e) => {
        e.preventDefault();
        const text = typedMessage;
        if (!text.trim()) return;
        setTypedMessage('');
        sendText(text);
    };

    const handleRetry = (msg) => sendText(msg.text);

    // ---------------- Render ----------------
    let lastDay = null;

    return (
        <div className="d-flex align-items-center gap-2 position-relative">
            <style>
                {`
                    .smart-sms-card {
                        position: fixed;
                        bottom: 20px;
                        right: 20px;
                        width: clamp(300px, 92vw, 380px);
                        height: clamp(400px, 80vh, 520px);
                        z-index: 2050;
                        border-radius: 16px;
                        box-shadow: 0 10px 30px rgba(0,0,0,0.18);
                    }
                    @media (max-width: 576px) {
                        .smart-sms-card {
                            bottom: 12px;
                            right: 4%;
                            left: 4%;
                            width: 92vw !important;
                            height: 82vh !important;
                        }
                    }
                `}
            </style>

            {/* --- Call Button Trigger --- */}
            <button
                type="button"
                className="btn rounded-circle d-flex align-items-center justify-content-center bg-white shadow-sm flex-shrink-0"
                style={{ width: '38px', height: '38px', border: '1px solid #cbd5e1', color: THEME }}
                onClick={() => makeCall(phoneNumber, clientName)}
                title="Call Customer"
            >
                <i className="bi bi-telephone fs-6"></i>
            </button>

            {/* --- SMS Button Trigger --- */}
            <button
                type="button"
                className="btn rounded-circle d-flex align-items-center justify-content-center shadow-sm position-relative flex-shrink-0"
                style={{
                    width: '38px',
                    height: '38px',
                    border: '1px solid #cbd5e1',
                    color: viewType === 'sms' ? '#ffffff' : THEME,
                    backgroundColor: viewType === 'sms' ? THEME : '#ffffff',
                }}
                onClick={() => setViewType(viewType === 'sms' ? null : 'sms')}
                title="Smart Message"
            >
                <i className={`bi bi-chat-left-text${viewType === 'sms' ? '-fill' : ''} fs-6`}></i>
                {unreadCount > 0 && (
                    <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger border border-light" style={{ fontSize: '10px' }}>
                        {unreadCount}
                    </span>
                )}
            </button>

            {/* ================= SMS PANEL ================= */}
            {viewType === 'sms' && (
                <div className="card border-0 smart-sms-card overflow-hidden d-flex flex-column bg-white">
                    {/* Header */}
                    <div className="card-header py-3 d-flex justify-content-between align-items-center text-white border-0 flex-shrink-0" style={{ backgroundColor: THEME }}>
                        <div className="overflow-hidden me-2">
                            <h6 className="fw-bold mb-0 text-white text-truncate" style={{ fontSize: '0.95rem' }}>{clientName}</h6>
                            <small className="opacity-75 d-block text-truncate" style={{ fontSize: '0.75rem' }}>{phoneNumber || 'No Number'}</small>
                        </div>
                        <div className="d-flex align-items-center gap-2 flex-shrink-0">
                            <button
                                type="button"
                                className="btn btn-sm text-white border-0 p-1 shadow-none"
                                onClick={() => fetchSmsHistory()}
                                title="Refresh"
                                disabled={loading}
                            >
                                <i className="bi bi-arrow-clockwise"></i>
                            </button>
                            <button type="button" className="btn-close btn-close-white shadow-none" onClick={() => setViewType(null)}></button>
                        </div>
                    </div>

                    {/* Conversation */}
                    <div ref={chatBodyRef} className="card-body p-3 d-flex flex-column gap-2 flex-grow-1" style={{ overflowY: 'auto', backgroundColor: '#f8fafc' }}>
                        {loading ? (
                            <div className="text-center my-auto">
                                <div className="spinner-border spinner-border-sm text-secondary"></div>
                            </div>
                        ) : loadError && messages.length === 0 ? (
                            <div className="text-center my-auto small">
                                <div className="text-danger mb-2">
                                    <i className="bi bi-exclamation-circle me-1"></i>Messages load nahi ho sake
                                </div>
                                <button type="button" className="btn btn-sm btn-outline-secondary rounded-pill px-3" onClick={() => fetchSmsHistory()}>
                                    Try again
                                </button>
                            </div>
                        ) : messages.length === 0 ? (
                            <div className="text-center my-auto text-muted small">No message history found.</div>
                        ) : (
                            messages.map((msg) => {
                                const isOut = msg.type === 'outgoing';
                                const label = dayLabel(msg.created_at);
                                const showDay = label && label !== lastDay;
                                if (label) lastDay = label;

                                return (
                                    <React.Fragment key={msg.id}>
                                        {showDay && (
                                            <div className="text-center my-1">
                                                <span className="badge rounded-pill bg-white text-muted border fw-normal" style={{ fontSize: '0.68rem' }}>
                                                    {label}
                                                </span>
                                            </div>
                                        )}

                                        <div className={`d-flex flex-column ${isOut ? 'align-items-end' : 'align-items-start'}`}>
                                            <div
                                                className={`p-2 px-3 shadow-sm d-flex flex-column ${isOut ? 'text-white' : 'bg-white text-dark'}`}
                                                style={{
                                                    maxWidth: '85%',
                                                    fontSize: '0.85rem',
                                                    backgroundColor: isOut ? (msg.status === 'failed' ? '#9b4a4a' : THEME) : '#ffffff',
                                                    borderRadius: isOut ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                                                    wordBreak: 'break-word',
                                                }}
                                            >
                                                <div className="mb-0">{msg.text}</div>
                                                <div className="d-flex align-items-center justify-content-end gap-1 mt-1 opacity-75" style={{ fontSize: '0.65rem' }}>
                                                    <span>{timeLabel(msg)}</span>
                                                    {isOut && <StatusMark status={msg.status} />}
                                                </div>
                                            </div>

                                            {isOut && (
                                                <div className="mt-1 px-1" style={{ fontSize: '0.65rem', color: msg.status === 'failed' ? '#dc3545' : '#94a3b8' }}>
                                                    {statusText(msg.status)}
                                                    {msg.status === 'failed' && (
                                                        <button
                                                            type="button"
                                                            className="btn btn-link p-0 ms-2 align-baseline text-danger"
                                                            style={{ fontSize: '0.65rem' }}
                                                            onClick={() => handleRetry(msg)}
                                                        >
                                                            Retry
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </React.Fragment>
                                );
                            })
                        )}
                    </div>

                    {/* Input */}
                    <div className="card-footer bg-white border-top p-2 p-sm-3 flex-shrink-0">
                        <form onSubmit={handleSendMessage} className="d-flex gap-2 align-items-center">
                            <input
                                type="text"
                                className="form-control border-0 shadow-none py-2"
                                placeholder="Type a message..."
                                value={typedMessage}
                                onChange={(e) => setTypedMessage(e.target.value)}
                                style={{ borderRadius: '20px', backgroundColor: '#f1f5f9', paddingLeft: '15px', fontSize: '0.875rem' }}
                            />
                            <button
                                type="submit"
                                className="btn border-0 text-white d-flex align-items-center justify-content-center flex-shrink-0"
                                style={{ backgroundColor: THEME, width: '36px', height: '36px', borderRadius: '50%' }}
                            >
                                <i className="bi bi-send-fill fs-6"></i>
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default OrderCommunication;