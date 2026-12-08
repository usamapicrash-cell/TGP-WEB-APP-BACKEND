import React, { useState, useEffect, useRef, useCallback } from 'react';
import api from '../../api/axios';
import { useCall } from '../../context/CallingContext';
import { getEcho } from '../../lib/echo';

const THEME_NAVY = '#253d70';
const THEME_NAVY_DARK = '#1b2e56';
const POLL_MS = 15000;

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

const StatusMark = ({ status }) => {
    if (status === 'sending') {
        return <i className="bi bi-clock" title="Sending"></i>;
    }
    if (status === 'failed') {
        return <i className="bi bi-exclamation-circle-fill" style={{ color: '#fca5a5' }} title="Failed"></i>;
    }
    if (status === 'delivered') {
        return <i className="bi bi-check2-all" style={{ color: '#93c5fd' }} title="Delivered"></i>;
    }
    return <i className="bi bi-check2" title="Sent"></i>;
};

const statusText = (status) => {
    if (status === 'sending') return 'Sending…';
    if (status === 'failed') return 'Failed to send';
    if (status === 'delivered') return 'Delivered';
    return 'Sent';
};

const OrderCommunication = ({ phoneNumber, clientName }) => {
    const { makeCall } = useCall();
    const [viewType, setViewType] = useState(null); // 'sms' | null
    const [typedMessage, setTypedMessage] = useState('');
    const [messages, setMessages] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [lastSendError, setLastSendError] = useState('');

    const chatBodyRef = useRef(null);
    const inputRef = useRef(null);
    const viewTypeRef = useRef(null);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        viewTypeRef.current = viewType;
        if (viewType === 'sms') {
            setLastSendError('');
            setTimeout(() => inputRef.current?.focus(), 60);
        }
    }, [viewType]);

    // Close SMS panel on Escape key
    useEffect(() => {
        if (viewType !== 'sms') return;
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') setViewType(null);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [viewType]);

    // ---------------- Fetch SMS History ----------------
    const fetchSmsHistory = useCallback(async (silent = false) => {
        if (!phoneNumber) return;
        try {
            if (!silent) setLoading(true);
            setLoadError(false);
            const response = await api.get('/communications/sms-history', {
                params: { phone: phoneNumber },
            });
            if (!isMountedRef.current) return;
            const server = response.data?.messages || [];
            setMessages((prev) => [
                ...server,
                ...prev.filter((m) => m.status === 'sending'),
            ]);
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

    // Polling backup when panel is open
    useEffect(() => {
        if (viewType !== 'sms') return;
        const id = setInterval(() => fetchSmsHistory(true), POLL_MS);
        return () => clearInterval(id);
    }, [viewType, fetchSmsHistory]);

    // Auto-scroll to bottom on new messages
    useEffect(() => {
        if (chatBodyRef.current) {
            chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
        }
    }, [messages, viewType]);

    // ---------------- Realtime Listener ----------------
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
            try {
                channel.stopListening('.SmsActivityUpdated', handler);
            } catch (err) {
                /* ignore */
            }
        };
    }, [phoneNumber, fetchSmsHistory]);

    // ---------------- Send SMS ----------------
    const sendText = async (text) => {
        const cleanText = text.trim();
        if (!cleanText || !phoneNumber) return;

        setLastSendError('');
        const placeholderId = `tmp-${Date.now()}`;

        setMessages((prev) => [
            ...prev,
            {
                id: placeholderId,
                type: 'outgoing',
                text: cleanText,
                status: 'sending',
                created_at: new Date().toISOString(),
            },
        ]);

        try {
            const response = await api.post('/communications/send-sms', {
                to: phoneNumber,
                message: cleanText,
            });
            setMessages((prev) =>
                prev.map((msg) =>
                    msg.id === placeholderId
                        ? {
                            ...msg,
                            id: response.data?.id ?? placeholderId,
                            status: response.data?.status || 'sent',
                            created_at: response.data?.created_at || msg.created_at,
                        }
                        : msg
                )
            );
        } catch (error) {
            const backendError =
                error.response?.data?.error ||
                error.response?.data?.message ||
                'Could not deliver SMS';
            const savedId = error.response?.data?.id;
            setLastSendError(backendError);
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

    let lastDay = null;
    const hasPhone = Boolean(phoneNumber && String(phoneNumber).trim());

    return (
        <div className="tgp-comm-triggers">
            <style>{`
                .tgp-comm-triggers {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    position: relative;
                    flex-shrink: 0;
                }

                .tgp-comm-btn {
                    width: 38px;
                    height: 38px;
                    border-radius: 10px;
                    border: 1px solid #e5eaf2;
                    background-color: #ffffff;
                    color: ${THEME_NAVY};
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    position: relative;
                    cursor: pointer;
                    transition: all 0.18s ease;
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
                    flex-shrink: 0;
                }

                .tgp-comm-btn:hover:not(:disabled) {
                    background-color: #eef2f9;
                    border-color: #cbd5e1;
                    transform: translateY(-1px);
                }

                .tgp-comm-btn.is-active {
                    background: linear-gradient(135deg, ${THEME_NAVY} 0%, #2f4c8a 100%);
                    color: #ffffff;
                    border-color: ${THEME_NAVY};
                    box-shadow: 0 4px 12px rgba(37, 61, 112, 0.22);
                }

                .tgp-comm-btn:disabled {
                    opacity: 0.45;
                    cursor: not-allowed;
                }

                .tgp-comm-unread {
                    position: absolute;
                    top: -6px;
                    right: -6px;
                    min-width: 18px;
                    height: 18px;
                    padding: 0 5px;
                    border-radius: 999px;
                    background-color: #dc2626;
                    color: #ffffff;
                    font-size: 0.64rem;
                    font-weight: 700;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border: 2px solid #ffffff;
                }

                .tgp-sms-drawer {
                    position: fixed;
                    bottom: 22px;
                    right: 24px;
                    width: clamp(330px, 92vw, 396px);
                    min-width: 330px;
                    height: clamp(430px, 76vh, 540px);
                    background-color: #ffffff;
                    border: 1px solid #e5eaf2;
                    border-radius: 16px;
                    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.16);
                    z-index: 2050;
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    animation: tgpSmsSlideUp 0.2s cubic-bezier(0.16, 1, 0.3, 1);
                }

                @keyframes tgpSmsSlideUp {
                    from {
                        opacity: 0;
                        transform: translateY(12px) scale(0.98);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0) scale(1);
                    }
                }

                .tgp-sms-header {
                    padding: 14px 16px;
                    background: linear-gradient(135deg, ${THEME_NAVY} 0%, ${THEME_NAVY_DARK} 100%);
                    color: #ffffff;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    flex-shrink: 0;
                }

                .tgp-sms-client-avatar {
                    width: 38px;
                    height: 38px;
                    border-radius: 10px;
                    background-color: rgba(255, 255, 255, 0.16);
                    color: #ffffff;
                    font-weight: 700;
                    font-size: 0.85rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                    border: 1px solid rgba(255, 255, 255, 0.2);
                }

                .tgp-sms-header-btn {
                    width: 32px;
                    height: 32px;
                    border-radius: 8px;
                    border: 1px solid rgba(255, 255, 255, 0.18);
                    background-color: rgba(255, 255, 255, 0.1);
                    color: #ffffff;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    transition: background-color 0.15s ease;
                    flex-shrink: 0;
                }

                .tgp-sms-header-btn:hover:not(:disabled) {
                    background-color: rgba(255, 255, 255, 0.22);
                }

                .tgp-sms-body {
                    flex: 1;
                    overflow-y: auto;
                    padding: 16px;
                    background-color: #f4f6f9;
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                }

                .tgp-sms-body::-webkit-scrollbar {
                    width: 5px;
                }

                .tgp-sms-body::-webkit-scrollbar-thumb {
                    background-color: #cbd5e1;
                    border-radius: 999px;
                }

                .tgp-sms-day-pill {
                    display: inline-block;
                    padding: 3px 10px;
                    border-radius: 999px;
                    background-color: #ffffff;
                    border: 1px solid #e5eaf2;
                    color: #64748b;
                    font-size: 0.68rem;
                    font-weight: 600;
                }

                .tgp-sms-bubble-out {
                    max-width: 84%;
                    padding: 10px 13px;
                    border-radius: 14px 14px 4px 14px;
                    background-color: ${THEME_NAVY};
                    color: #ffffff;
                    font-size: 0.84rem;
                    line-height: 1.45;
                    box-shadow: 0 2px 6px rgba(37, 61, 112, 0.14);
                    word-break: break-word;
                }

                .tgp-sms-bubble-in {
                    max-width: 84%;
                    padding: 10px 13px;
                    border-radius: 14px 14px 14px 4px;
                    background-color: #ffffff;
                    color: #1e293b;
                    border: 1px solid #e5eaf2;
                    font-size: 0.84rem;
                    line-height: 1.45;
                    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
                    word-break: break-word;
                }

                .tgp-sms-error-banner {
                    padding: 7px 14px;
                    background-color: #fef2f2;
                    border-top: 1px solid #fecaca;
                    color: #b91c1c;
                    font-size: 0.74rem;
                    font-weight: 500;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    flex-shrink: 0;
                }

                .tgp-sms-footer {
                    padding: 11px 14px;
                    background-color: #ffffff;
                    border-top: 1px solid #e5eaf2;
                    flex-shrink: 0;
                }

                .tgp-sms-input {
                    flex: 1;
                    height: 38px;
                    border: 1px solid #e2e8f0;
                    background-color: #f8fafc;
                    border-radius: 999px;
                    padding: 0 15px;
                    font-size: 0.84rem;
                    color: #1e293b;
                    outline: none;
                    transition: all 0.15s ease;
                    min-width: 0;
                }

                .tgp-sms-input:focus {
                    background-color: #ffffff;
                    border-color: ${THEME_NAVY};
                    box-shadow: 0 0 0 3px rgba(37, 61, 112, 0.1);
                }

                .tgp-sms-send-btn {
                    width: 38px;
                    height: 38px;
                    border-radius: 50%;
                    border: none;
                    background-color: ${THEME_NAVY};
                    color: #ffffff;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    transition: all 0.15s ease;
                    flex-shrink: 0;
                }

                .tgp-sms-send-btn:hover:not(:disabled) {
                    background-color: ${THEME_NAVY_DARK};
                    transform: scale(1.03);
                }

                .tgp-sms-send-btn:disabled {
                    opacity: 0.5;
                    cursor: not-allowed;
                }

                @media (max-width: 575.98px) {
                    .tgp-sms-drawer {
                        bottom: 12px;
                        right: 12px;
                        left: 12px;
                        width: auto !important;
                        min-width: 0 !important;
                        height: 78vh;
                    }
                }
            `}</style>

            {/* Call Trigger */}
            <button
                type="button"
                className="tgp-comm-btn"
                disabled={!hasPhone}
                onClick={() => makeCall(phoneNumber, clientName)}
                title={hasPhone ? `Call ${clientName || phoneNumber}` : 'No phone number available'}
                aria-label="Call customer"
            >
                <i className="bi bi-telephone fs-6"></i>
            </button>

            {/* SMS Trigger */}
            <button
                type="button"
                className={`tgp-comm-btn ${viewType === 'sms' ? 'is-active' : ''}`}
                disabled={!hasPhone}
                onClick={() => setViewType(viewType === 'sms' ? null : 'sms')}
                title={hasPhone ? 'Smart SMS Thread' : 'No phone number available'}
                aria-label="Toggle SMS conversation"
            >
                <i className={`bi bi-chat-left-text${viewType === 'sms' ? '-fill' : ''} fs-6`}></i>
                {unreadCount > 0 && (
                    <span className="tgp-comm-unread">{unreadCount}</span>
                )}
            </button>

            {/* SMS CONVERSATION DRAWER */}
            {viewType === 'sms' && (
                <div className="tgp-sms-drawer" role="dialog" aria-label={`SMS conversation with ${clientName || phoneNumber}`}>
                    {/* Header */}
                    <div className="tgp-sms-header">
                        <div className="d-flex align-items-center gap-2 overflow-hidden min-w-0">
                            <div className="tgp-sms-client-avatar">
                                {(clientName || 'C')
                                    .split(' ')
                                    .filter(Boolean)
                                    .map((part) => part[0])
                                    .join('')
                                    .slice(0, 2)
                                    .toUpperCase()}
                            </div>
                            <div className="overflow-hidden">
                                <div className="fw-bold text-truncate" style={{ fontSize: '0.9rem', lineHeight: 1.2 }}>
                                    {clientName || 'Client'}
                                </div>
                                <div className="opacity-75 font-monospace text-truncate" style={{ fontSize: '0.73rem' }}>
                                    {phoneNumber || 'No Number'}
                                </div>
                            </div>
                        </div>

                        <div className="d-flex align-items-center gap-1 flex-shrink-0">
                            {hasPhone && (
                                <button
                                    type="button"
                                    className="tgp-sms-header-btn"
                                    onClick={() => makeCall(phoneNumber, clientName)}
                                    title="Call Now"
                                >
                                    <i className="bi bi-telephone-fill" style={{ fontSize: '0.78rem' }}></i>
                                </button>
                            )}
                            <button
                                type="button"
                                className="tgp-sms-header-btn"
                                onClick={() => fetchSmsHistory()}
                                title="Refresh messages"
                                disabled={loading}
                            >
                                <i className={`bi bi-arrow-clockwise ${loading ? 'spin' : ''}`} style={{ fontSize: '0.85rem' }}></i>
                            </button>
                            <button
                                type="button"
                                className="tgp-sms-header-btn"
                                onClick={() => setViewType(null)}
                                title="Close"
                                aria-label="Close SMS panel"
                            >
                                <i className="bi bi-x-lg" style={{ fontSize: '0.8rem' }}></i>
                            </button>
                        </div>
                    </div>

                    {/* Message List */}
                    <div ref={chatBodyRef} className="tgp-sms-body">
                        {loading && messages.length === 0 ? (
                            <div className="text-center my-auto text-muted">
                                <div className="spinner-border spinner-border-sm mb-2" style={{ color: THEME_NAVY }}></div>
                                <div className="small">Loading messages…</div>
                            </div>
                        ) : loadError && messages.length === 0 ? (
                            <div className="text-center my-auto small">
                                <div className="text-danger mb-2 fw-medium">
                                    <i className="bi bi-exclamation-circle me-1"></i>Messages load nahi ho sake
                                </div>
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-secondary rounded-pill px-3 bg-white"
                                    onClick={() => fetchSmsHistory()}
                                >
                                    Try again
                                </button>
                            </div>
                        ) : messages.length === 0 ? (
                            <div className="text-center my-auto text-muted small py-4">
                                <i className="bi bi-chat-dots fs-3 d-block mb-2 opacity-50"></i>
                                No SMS messages yet. Send the first message below.
                            </div>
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
                                                <span className="tgp-sms-day-pill">{label}</span>
                                            </div>
                                        )}

                                        <div className={`d-flex flex-column ${isOut ? 'align-items-end' : 'align-items-start'}`}>
                                            <div className={isOut ? 'tgp-sms-bubble-out' : 'tgp-sms-bubble-in'}>
                                                <div>{msg.text}</div>
                                                <div
                                                    className="d-flex align-items-center justify-content-end gap-1 mt-1"
                                                    style={{
                                                        fontSize: '0.65rem',
                                                        opacity: isOut ? 0.82 : 1,
                                                        color: isOut ? '#e2e8f0' : '#94a3b8',
                                                    }}
                                                >
                                                    <span>{timeLabel(msg)}</span>
                                                    {isOut && <StatusMark status={msg.status} />}
                                                </div>
                                            </div>

                                            {isOut && (
                                                <div
                                                    className="mt-1 px-1 d-flex align-items-center gap-2"
                                                    style={{
                                                        fontSize: '0.66rem',
                                                        color: msg.status === 'failed' ? '#dc2626' : '#64748b',
                                                    }}
                                                >
                                                    <span>{statusText(msg.status)}</span>
                                                    {msg.status === 'failed' && (
                                                        <button
                                                            type="button"
                                                            className="btn btn-link p-0 align-baseline fw-semibold text-decoration-none"
                                                            style={{ fontSize: '0.66rem', color: THEME_NAVY }}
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

                    {/* Inline Send Error Banner */}
                    {lastSendError && (
                        <div className="tgp-sms-error-banner">
                            <span className="text-truncate">
                                <i className="bi bi-exclamation-triangle-fill me-1"></i>
                                {lastSendError}
                            </span>
                            <button
                                type="button"
                                className="btn-close shadow-none"
                                style={{ fontSize: '0.6rem' }}
                                onClick={() => setLastSendError('')}
                                aria-label="Dismiss error"
                            ></button>
                        </div>
                    )}

                    {/* Composer Footer */}
                    <div className="tgp-sms-footer">
                        <form onSubmit={handleSendMessage} className="d-flex gap-2 align-items-center">
                            <input
                                ref={inputRef}
                                type="text"
                                className="tgp-sms-input"
                                placeholder="Write an SMS message..."
                                value={typedMessage}
                                onChange={(e) => setTypedMessage(e.target.value)}
                            />
                            <button
                                type="submit"
                                className="tgp-sms-send-btn"
                                disabled={!typedMessage.trim() || !hasPhone}
                                title="Send SMS"
                                aria-label="Send SMS"
                            >
                                <i className="bi bi-send-fill" style={{ fontSize: '0.82rem' }}></i>
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default OrderCommunication;