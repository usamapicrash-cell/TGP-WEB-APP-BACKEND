import React, { useState, useEffect, useRef } from 'react';
import { useCall } from '../context/CallingContext';

/* ---------- helpers ---------- */
const renderText = (val, fallback = '') => {
    if (!val) return fallback;
    if (typeof val === 'string' || typeof val === 'number') return String(val);
    if (typeof val === 'object') {
        return val.display_name || val.name || val.number || fallback;
    }
    return fallback;
};

const formatPhone = (raw) => {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('1')) {
        return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
    }
    if (digits.length === 10) {
        return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
    }
    return raw || '';
};

const getInitials = (name) => {
    if (!name || /^[\d+\s()-]+$/.test(name)) return null;
    return name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('');
};

const formatDuration = (totalSeconds) => {
    const mins = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const secs = (totalSeconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
};

const GlobalCallWidget = () => {
    const {
        callState,
        showCallWidget,
        setShowCallWidget,
        answerCall,
        declineCall,
        endCall,
        toggleMute,
        dropVoicemail,
        cancelVoicemailDrop,
        dismissEnded,
        redial,
    } = useCall();

    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const timerRef = useRef(null);

    useEffect(() => {
        if (callState.status === 'active') {
            timerRef.current = setInterval(() => setElapsedSeconds((p) => p + 1), 1000);
        } else {
            setElapsedSeconds(0);
            if (timerRef.current) {
                clearInterval(timerRef.current);
                timerRef.current = null;
            }
        }
        return () => {
            if (timerRef.current) {
                clearInterval(timerRef.current);
                timerRef.current = null;
            }
        };
    }, [callState.status]);

    // US-style ringback tone (440 + 480 Hz, 2s on / 4s off) jab tak client ka phone ring ho raha ho
    const ringAudioRef = useRef(null);
    useEffect(() => {
        const shouldRing = callState?.status === 'ringing' && callState?.direction === 'outbound';
        const stop = () => {
            const r = ringAudioRef.current;
            if (!r) return;
            clearInterval(r.interval);
            try { r.gain.gain.value = 0; r.osc1.stop(); r.osc2.stop(); r.ctx.close(); } catch (e) { /* ignore */ }
            ringAudioRef.current = null;
        };
        if (!shouldRing) { stop(); return undefined; }
        if (ringAudioRef.current) return stop;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return undefined;
            const ctx = new AC();
            const gain = ctx.createGain();
            gain.gain.value = 0;
            gain.connect(ctx.destination);
            const osc1 = ctx.createOscillator();
            const osc2 = ctx.createOscillator();
            osc1.frequency.value = 440;
            osc2.frequency.value = 480;
            osc1.connect(gain);
            osc2.connect(gain);
            osc1.start();
            osc2.start();
            let t = 0;
            const tick = () => {
                const phase = t % 6; // 6s cycle: 0-2s tone
                gain.gain.value = phase < 2 ? 0.08 : 0;
                t += 1;
            };
            tick();
            const interval = setInterval(tick, 1000);
            ringAudioRef.current = { ctx, gain, osc1, osc2, interval };
        } catch (e) {
            console.warn('Ringback tone unavailable:', e);
        }
        return stop;
    }, [callState?.status, callState?.direction]);

    if (!callState || callState.status === 'idle') return null;

    const isActive = callState.status === 'active';
    const isCalling = callState.status === 'calling';
    const isRinging = callState.status === 'ringing';
    const isIncoming = callState.status === 'incoming';
    const isEnded = callState.status === 'ended';
    const isOutbound = callState.direction === 'outbound';

    const rawName = renderText(callState.clientName, '');
    const rawPhone = renderText(callState.phoneNumber, '');
    const hasRealName = rawName && rawName !== rawPhone && !/^[\d+\s()-]+$/.test(rawName);
    const displayName = hasRealName ? rawName : (formatPhone(rawPhone) || 'Unknown caller');
    const displayPhone = hasRealName ? formatPhone(rawPhone) : '';
    const initials = getInitials(hasRealName ? rawName : '');

    const statusLabel = () => {
        if (isIncoming) return 'Incoming call';
        if (isRinging) return 'Ringing…';
        if (isActive) return formatDuration(elapsedSeconds);
        if (isCalling) return 'Calling…';
        if (isEnded) return callState.endReason || 'Call ended';
        return 'Connecting…';
    };

    const accent = isActive ? '#10b981' : isEnded ? '#ef4444' : isIncoming ? '#f59e0b' : isRinging ? '#06b6d4' : '#3b82f6';

    /* ---------- Minimized pill (incoming par kabhi minimize nahi hota) ---------- */
    if (!showCallWidget && !isIncoming) {
        return (
            <>
                <div
                    onClick={() => setShowCallWidget(true)}
                    className="cw-pill d-flex align-items-center gap-3 text-white"
                    style={{ backgroundColor: accent }}
                >
                    <i className={`bi ${isActive ? 'bi-telephone-fill' : 'bi-telephone-outbound-fill'} fs-5`}></i>
                    <div className="d-flex flex-column align-items-start">
                        <span style={{ fontSize: '0.85rem', fontWeight: 700, lineHeight: 1.1 }}>{displayName}</span>
                        <small style={{ fontSize: '0.75rem', opacity: 0.9 }}>{statusLabel()}</small>
                    </div>
                </div>
                <WidgetStyles />
            </>
        );
    }

    /* ---------- INCOMING CALL: poora naya UI ---------- */
    if (isIncoming) {
        return (
            <>
                <div className="cw-incoming-backdrop" />
                <div className="cw-incoming" role="alertdialog" aria-label="Incoming call">
                    <div className="cw-incoming-label">
                        <span className="cw-live-dot" /> Incoming call
                    </div>

                    <div className="cw-avatar-wrap">
                        <span className="cw-pulse cw-pulse-1" />
                        <span className="cw-pulse cw-pulse-2" />
                        <span className="cw-pulse cw-pulse-3" />
                        <div className="cw-avatar">
                            {initials ? <span>{initials}</span> : <i className="bi bi-person-fill"></i>}
                        </div>
                    </div>

                    <h4 className="cw-name text-truncate">{displayName}</h4>
                    {displayPhone && <div className="cw-phone">{displayPhone}</div>}

                    <div className="cw-incoming-actions">
                        <div className="cw-action">
                            <button className="cw-btn cw-btn-decline" onClick={declineCall} aria-label="Decline">
                                <i className="bi bi-telephone-x-fill"></i>
                            </button>
                            <span>Decline</span>
                        </div>
                        <div className="cw-action">
                            <button className="cw-btn cw-btn-accept" onClick={answerCall} aria-label="Accept">
                                <i className="bi bi-telephone-fill"></i>
                            </button>
                            <span>Accept</span>
                        </div>
                    </div>

                    <div className="cw-hint">If you decline, the caller is sent to voicemail</div>
                </div>
                <WidgetStyles />
            </>
        );
    }

    /* ---------- OUTBOUND / ACTIVE / ENDED card ---------- */
    const vmBusy = callState.vmStatus === 'sending';
    const vmSent = callState.vmStatus === 'sent';
    const vmError = callState.vmStatus === 'error';

    return (
        <>
            <div className="cw-card">
                {/* Header */}
                <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="cw-chip" style={{ backgroundColor: `${accent}26`, color: accent }}>
                        {!isActive && !isEnded && <span className="spinner-grow spinner-grow-sm" role="status" style={{ width: 8, height: 8 }} />}
                        {isActive && <span className="cw-live-dot" style={{ background: accent }} />}
                        {isEnded && <i className="bi bi-telephone-x-fill"></i>}
                        {isActive ? `Connected · ${formatDuration(elapsedSeconds)}` : statusLabel()}
                    </span>

                    {isEnded ? (
                        <button className="cw-icon-btn" onClick={dismissEnded} title="Close">
                            <i className="bi bi-x-lg"></i>
                        </button>
                    ) : (
                        <button className="cw-icon-btn" onClick={() => setShowCallWidget(false)} title="Minimize">
                            <i className="bi bi-dash-lg fs-5"></i>
                        </button>
                    )}
                </div>

                {/* Profile */}
                <div className="text-center my-3">
                    <div className="cw-avatar cw-avatar-sm mx-auto mb-3" style={{ background: isEnded ? '#475569' : isActive ? '#059669' : '#334155' }}>
                        {isEnded ? <i className="bi bi-telephone-x-fill"></i> : initials ? <span>{initials}</span> : <i className="bi bi-person-fill"></i>}
                    </div>
                    <h5 className="fw-bold mb-1 text-white text-truncate">{displayName}</h5>
                    {displayPhone && <p className="mb-0 small font-monospace" style={{ color: '#94a3b8' }}>{displayPhone}</p>}
                </div>

                {/* Subtitle */}
                <div className="text-center mb-3" style={{ minHeight: 22 }}>
                    {isActive && !vmBusy && !vmSent && <p className="small fw-semibold mb-0" style={{ color: '#34d399' }}>Call in progress</p>}
                    {isRinging && <p className="small fw-semibold mb-0" style={{ color: '#22d3ee' }}>Ringing client device…</p>}
                    {isCalling && <p className="small mb-0" style={{ color: '#94a3b8' }}>Connecting to server…</p>}
                    {isEnded && !vmBusy && !vmSent && !vmError && (
                        <p className="small mb-0" style={{ color: '#fca5a5' }}>
                            {callState.endReason || 'Call ended'} — you can leave a voicemail
                        </p>
                    )}
                    {vmBusy && (
                        <p className="small mb-0" style={{ color: '#fcd34d' }}>
                            Waiting for the beep, then playing your message…
                            {isActive && (
                                <button className="btn btn-link btn-sm p-0 ms-2 align-baseline" style={{ color: '#fff' }} onClick={cancelVoicemailDrop}>
                                    Cancel (I will speak myself)
                                </button>
                            )}
                        </p>
                    )}
                    {vmSent && <p className="small mb-0" style={{ color: '#34d399' }}><i className="bi bi-check-circle-fill me-1"></i>{isEnded ? "Voicemail message played to the client's voicemail" : 'Playing your message to the client voicemail…'}</p>}
                    {vmError && <p className="small mb-0" style={{ color: '#fca5a5' }}>Voicemail could not be started, please try again</p>}
                </div>

                {/* Controls */}
                {isEnded ? (
                    <div className="d-flex flex-column gap-2">
                        <button
                            className="btn btn-info fw-semibold d-flex align-items-center justify-content-center gap-2"
                            style={{ borderRadius: 12 }}
                            onClick={() => dropVoicemail()}
                            disabled={vmBusy || vmSent}
                        >
                            {vmBusy ? <span className="spinner-border spinner-border-sm" /> : <i className="bi bi-voicemail"></i>}
                            Leave Voicemail
                        </button>
                        <button
                            className="btn btn-outline-light fw-semibold d-flex align-items-center justify-content-center gap-2"
                            style={{ borderRadius: 12 }}
                            onClick={redial}
                            disabled={vmBusy}
                        >
                            <i className="bi bi-telephone-outbound-fill"></i> Call Again
                        </button>
                        <button
                            className="btn btn-link text-white-50 small"
                            onClick={dismissEnded}
                            disabled={vmBusy}
                        >
                            Close
                        </button>
                    </div>
                ) : (
                    <div className="d-flex justify-content-center gap-3 align-items-center">
                        {isActive && (
                            <div className="cw-action">
                                <button
                                    className={`cw-btn cw-btn-sm ${callState.isMuted ? 'cw-btn-warn' : 'cw-btn-ghost'}`}
                                    onClick={toggleMute}
                                >
                                    <i className={`bi bi-mic-${callState.isMuted ? 'mute-' : ''}fill`}></i>
                                </button>
                                <span>{callState.isMuted ? 'Unmute' : 'Mute'}</span>
                            </div>
                        )}

                        {/* Voicemail sirf OUTBOUND + sach much connected call par (incoming call par kabhi nahi) */}
                        {isActive && isOutbound && callState.answered && (
                            <div className="cw-action">
                                <button
                                    className="cw-btn cw-btn-sm cw-btn-info"
                                    onClick={() => dropVoicemail()}
                                    disabled={vmBusy || vmSent}
                                    title="Play voicemail message. Tap right after you hear the beep of the client's voicemail."
                                >
                                    {vmBusy ? <span className="spinner-border spinner-border-sm" /> : <i className="bi bi-voicemail"></i>}
                                </button>
                                <span>Voicemail</span>
                            </div>
                        )}

                        <div className="cw-action">
                            <button className="cw-btn cw-btn-decline" onClick={endCall} aria-label="End call">
                                <i className="bi bi-telephone-x-fill"></i>
                            </button>
                            <span>{isActive ? 'End' : 'Cancel'}</span>
                        </div>
                    </div>
                )}
            </div>
            <WidgetStyles />
        </>
    );
};

/* ---------- styles ---------- */
const WidgetStyles = () => (
    <style>{`
        .cw-pill {
            position: fixed; bottom: 30px; right: 30px; z-index: 9999;
            border-radius: 50px; padding: 12px 24px; cursor: pointer;
            box-shadow: 0 10px 25px rgba(0,0,0,.3); transition: all .3s ease;
        }

        /* ===== Incoming ===== */
        .cw-incoming-backdrop {
            position: fixed; inset: 0; z-index: 9998;
            background: rgba(15, 23, 42, .45); backdrop-filter: blur(2px);
            animation: cw-fade .25s ease;
        }
        .cw-incoming {
            position: fixed; z-index: 9999; top: 50%; left: 50%;
            transform: translate(-50%, -50%);
            width: min(360px, calc(100vw - 32px));
            padding: 28px 24px 20px; text-align: center; color: #fff;
            background: linear-gradient(160deg, #0f172a 0%, #1e293b 60%, #172554 100%);
            border: 1px solid rgba(255,255,255,.08); border-radius: 28px;
            box-shadow: 0 30px 70px rgba(0,0,0,.55);
            animation: cw-pop .35s cubic-bezier(.2,1.2,.3,1);
        }
        .cw-incoming-label {
            display: inline-flex; align-items: center; gap: 8px;
            font-size: .72rem; letter-spacing: .12em; text-transform: uppercase;
            color: #fbbf24; font-weight: 700;
        }
        .cw-live-dot {
            width: 8px; height: 8px; border-radius: 50%; background: #f59e0b;
            display: inline-block; animation: cw-blink 1.1s infinite;
        }
        .cw-avatar-wrap {
            position: relative; width: 120px; height: 120px; margin: 26px auto 18px;
            display: flex; align-items: center; justify-content: center;
        }
        .cw-pulse {
            position: absolute; inset: 0; border-radius: 50%;
            border: 2px solid rgba(251, 191, 36, .55);
            animation: cw-ripple 2.4s ease-out infinite;
        }
        .cw-pulse-2 { animation-delay: .8s; }
        .cw-pulse-3 { animation-delay: 1.6s; }
        .cw-avatar {
            position: relative; z-index: 1; width: 92px; height: 92px; border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            background: linear-gradient(135deg, #f59e0b, #d97706);
            font-size: 2rem; font-weight: 700; color: #fff;
            box-shadow: 0 10px 25px rgba(0,0,0,.35);
            animation: cw-wiggle 1.6s ease-in-out infinite;
        }
        .cw-avatar i { font-size: 2.6rem; }
        .cw-avatar-sm { width: 76px; height: 76px; font-size: 1.5rem; animation: none; background: #334155; }
        .cw-avatar-sm i { font-size: 2rem; }
        .cw-name { font-weight: 700; margin: 0 0 4px; font-size: 1.35rem; }
        .cw-phone { color: #94a3b8; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .9rem; }
        .cw-incoming-actions {
            display: flex; justify-content: center; gap: 56px; margin: 30px 0 14px;
        }
        .cw-hint { font-size: .7rem; color: #64748b; }

        /* ===== Shared buttons ===== */
        .cw-action { display: flex; flex-direction: column; align-items: center; gap: 6px; }
        .cw-action span { font-size: .7rem; color: #94a3b8; font-weight: 600; }
        .cw-btn {
            width: 64px; height: 64px; border-radius: 50%; border: 0; color: #fff; font-size: 1.5rem;
            display: flex; align-items: center; justify-content: center; cursor: pointer;
            transition: transform .15s ease, filter .15s ease;
        }
        .cw-btn:hover { transform: scale(1.06); filter: brightness(1.08); }
        .cw-btn:active { transform: scale(.96); }
        .cw-btn:disabled { opacity: .55; cursor: not-allowed; transform: none; }
        .cw-btn-sm { width: 52px; height: 52px; font-size: 1.15rem; }
        .cw-btn-accept { background: #22c55e; box-shadow: 0 0 0 0 rgba(34,197,94,.6); animation: cw-glow 1.6s infinite; }
        .cw-btn-decline { background: #ef4444; box-shadow: 0 8px 20px rgba(239,68,68,.35); }
        .cw-btn-ghost { background: transparent; border: 1px solid rgba(255,255,255,.35); }
        .cw-btn-warn { background: #fbbf24; color: #1e293b; }
        .cw-btn-info { background: transparent; border: 1px solid #22d3ee; color: #22d3ee; }

        /* ===== Outbound / Active card ===== */
        .cw-card {
            position: fixed; bottom: 30px; right: 30px; z-index: 9999;
            width: 340px; max-width: calc(100vw - 24px); padding: 20px; color: #fff;
            background: linear-gradient(160deg, #0f172a, #1e293b);
            border: 1px solid rgba(255,255,255,.08); border-radius: 24px;
            box-shadow: 0 20px 40px rgba(0,0,0,.4);
            animation: cw-slide .3s ease;
        }
        .cw-chip {
            display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px;
            border-radius: 999px; font-size: .75rem; font-weight: 700;
        }
        .cw-icon-btn {
            background: transparent; border: 0; color: #94a3b8; padding: 2px 6px; cursor: pointer;
        }
        .cw-icon-btn:hover { color: #fff; }

        /* ===== Animations ===== */
        @keyframes cw-ripple { 0% { transform: scale(.75); opacity: .9; } 100% { transform: scale(1.55); opacity: 0; } }
        @keyframes cw-wiggle { 0%,100% { transform: rotate(0); } 10%,30% { transform: rotate(-6deg); } 20%,40% { transform: rotate(6deg); } 50% { transform: rotate(0); } }
        @keyframes cw-glow { 0% { box-shadow: 0 0 0 0 rgba(34,197,94,.6); } 70% { box-shadow: 0 0 0 16px rgba(34,197,94,0); } 100% { box-shadow: 0 0 0 0 rgba(34,197,94,0); } }
        @keyframes cw-blink { 0%,100% { opacity: 1; } 50% { opacity: .25; } }
        @keyframes cw-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes cw-pop { from { opacity: 0; transform: translate(-50%, -46%) scale(.92); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
        @keyframes cw-slide { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }

        @media (max-width: 575.98px) {
            .cw-card { right: 12px; bottom: 12px; }
            .cw-pill { right: 12px; bottom: 12px; }
        }
    `}</style>
);

export default GlobalCallWidget;