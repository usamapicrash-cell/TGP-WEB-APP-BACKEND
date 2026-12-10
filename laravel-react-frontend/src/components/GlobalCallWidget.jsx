/**
 * GlobalCallWidget.jsx
 * ---------------------------------------------------------------------------
 * The floating call UI, mounted once for the whole portal. It only renders
 * what CallingContext tells it; all call logic lives in the context.
 *
 * Screens
 *   - MinimizedPill     small pill when the card is minimised
 *   - IncomingDialog    full-screen style dialog for an inbound call
 *   - CallCard          outbound / active / ended card
 *   - VoicemailPanel    one-tap voicemail: speak yourself, tap a template, or write your own
 *
 * Voicemail templates come from the server (CallingContext.voicemailTemplates) and are
 * edited on the Dialer page. FALLBACK_TEMPLATES is only a safety net.
 *
 * Helpers
 *   - useElapsedSeconds   call timer
 *   - useRingbackTone     US ringback tone while the client's phone rings
 *   - useSavedText        custom voicemail text (saved in this browser)
 *
 * Responsive behaviour
 *   - Desktop: floating card, bottom right.
 *   - Phones (< 576px): card becomes a bottom sheet, respects the safe area.
 *   - Short screens: avatar and spacing shrink, the card scrolls if needed.
 * ---------------------------------------------------------------------------
 */
import React, { useState, useEffect, useRef } from 'react';
import { useCall } from '../context/CallingContext';

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const VM_TEXT_STORAGE_KEY = 'tgp_vm_custom_text';
const VM_TEXT_MAX_LENGTH = 500;

/**
 * Used only when the shared templates could not be loaded (or none exist yet).
 * The real list is managed from the Dialer page ("Voicemail templates").
 */
const FALLBACK_TEMPLATES = [
    {
        id: 'callback',
        title: 'Please call us back',
        body: 'Hello, this is a message from The Glass People. We tried reaching you regarding your inquiry. Please call us back at your earliest convenience. Thank you.',
    },
    {
        id: 'quote',
        title: 'Quote follow-up',
        body: 'Hello, this is The Glass People following up on your quote. If you have any questions or are ready to move forward, please call us back. Thank you.',
    },
    {
        id: 'visit',
        title: 'Site visit',
        body: 'Hello, this is The Glass People calling about your site visit. Please call us back to confirm your appointment. Thank you.',
    },
    {
        id: 'order',
        title: 'Order update',
        body: 'Hello, this is The Glass People with an update on your order. Please call us back when you get a chance. Thank you.',
    },
];

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

const renderText = (val, fallback = '') => {
    if (!val) return fallback;
    if (typeof val === 'string' || typeof val === 'number') return String(val);
    if (typeof val === 'object') return val.display_name || val.name || val.number || fallback;
    return fallback;
};

/** 15419085782 -> +1 (541) 908-5782 */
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

/** "Taha Hussain" -> "TH". Returns null for bare phone numbers. */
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

/** Everything the screens need to show the other party. */
const getCaller = (callState) => {
    const rawName = renderText(callState.clientName, '');
    const rawPhone = renderText(callState.phoneNumber, '');
    const hasRealName = !!rawName && rawName !== rawPhone && !/^[\d+\s()-]+$/.test(rawName);
    return {
        displayName: hasRealName ? rawName : (formatPhone(rawPhone) || 'Unknown caller'),
        displayPhone: hasRealName ? formatPhone(rawPhone) : '',
        initials: getInitials(hasRealName ? rawName : ''),
    };
};

/* ------------------------------------------------------------------ */
/* Hooks                                                               */
/* ------------------------------------------------------------------ */

/** Counts seconds while `running` is true and resets to 0 when it stops. */
const useElapsedSeconds = (running) => {
    const [seconds, setSeconds] = useState(0);
    useEffect(() => {
        if (!running) {
            setSeconds(0);
            return undefined;
        }
        const id = setInterval(() => setSeconds((s) => s + 1), 1000);
        return () => clearInterval(id);
    }, [running]);
    return seconds;
};

/**
 * US-style ringback tone (440 Hz + 480 Hz, 2s on / 4s off) played while the
 * client's phone is ringing. Built with WebAudio, so no audio file is needed.
 */
const useRingbackTone = (enabled) => {
    useEffect(() => {
        if (!enabled) return undefined;

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return undefined;

        let ctx;
        let interval;
        try {
            ctx = new AudioCtx();
            const gain = ctx.createGain();
            gain.gain.value = 0;
            gain.connect(ctx.destination);

            [440, 480].forEach((freq) => {
                const osc = ctx.createOscillator();
                osc.frequency.value = freq;
                osc.connect(gain);
                osc.start();
            });

            let tick = 0;
            const update = () => {
                gain.gain.value = tick % 6 < 2 ? 0.08 : 0; // 6s cycle, tone during the first 2s
                tick += 1;
            };
            update();
            interval = setInterval(update, 1000);
        } catch (e) {
            console.warn('Ringback tone unavailable:', e);
        }

        return () => {
            clearInterval(interval);
            try { ctx && ctx.close(); } catch (e) { /* ignore */ }
        };
    }, [enabled]);
};

/** A text value kept in this browser (localStorage), used for the user's own voicemail message. */
const useSavedText = (key) => {
    const [text, setText] = useState(() => {
        try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
    });
    const update = (value) => {
        setText(value);
        try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
    };
    return [text, update];
};

/* ------------------------------------------------------------------ */
/* Small presentational pieces                                         */
/* ------------------------------------------------------------------ */

/**
 * One-tap voicemail menu. Tapping a row does the action straight away:
 *   Speak myself  - staff talks after the carrier beep (live calls only)
 *   Template rows - play that message after the beep
 *   Write my own  - opens a text box, then "Play after the beep"
 */
const VoicemailPanel = ({ canSpeak, templates, onSpeak, onSend }) => {
    const [customText, setCustomText] = useSavedText(VM_TEXT_STORAGE_KEY);
    const [writing, setWriting] = useState(false);
    const message = customText.trim();

    return (
        <div className="cw-vm-panel">
            <div className="cw-vm-title">Leave a voicemail</div>

            {canSpeak && (
                <button type="button" className="cw-vm-row" onClick={onSpeak}>
                    <i className="bi bi-mic-fill"></i>
                    <span>I will speak myself</span>
                </button>
            )}

            {templates.map((t) => (
                <button key={t.id} type="button" className="cw-vm-row" title={t.body} onClick={() => onSend(t.body)}>
                    <i className="bi bi-chat-left-text"></i>
                    <span>{t.title}</span>
                    <i className="bi bi-send cw-vm-go"></i>
                </button>
            ))}

            <button type="button" className={`cw-vm-row ${writing ? 'is-open' : ''}`} onClick={() => setWriting((w) => !w)} aria-expanded={writing}>
                <i className="bi bi-pencil-fill"></i>
                <span>Write my own</span>
                <i className={`bi ${writing ? 'bi-chevron-up' : 'bi-chevron-down'} cw-vm-go`}></i>
            </button>

            {writing && (
                <div className="cw-vm-write">
                    <textarea
                        className="cw-textarea"
                        value={customText}
                        onChange={(e) => setCustomText(e.target.value)}
                        maxLength={VM_TEXT_MAX_LENGTH}
                        rows={3}
                        placeholder="Type the message the client will hear"
                        aria-label="Your voicemail message"
                    />
                    <button
                        type="button"
                        className="btn btn-info btn-sm fw-semibold w-100 cw-send"
                        disabled={!message}
                        onClick={() => onSend(message)}
                    >
                        <i className="bi bi-send-fill me-2"></i>Play after the beep
                    </button>
                </div>
            )}
        </div>
    );
};

/** Small pill shown while the card is minimised. */
const MinimizedPill = ({ accent, isActive, displayName, statusText, onOpen }) => (
    <div
        onClick={onOpen}
        className="cw-pill d-flex align-items-center gap-3 text-white"
        style={{ backgroundColor: accent }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpen(); }}
    >
        <i className={`bi ${isActive ? 'bi-telephone-fill' : 'bi-telephone-outbound-fill'} fs-5`}></i>
        <div className="d-flex flex-column align-items-start" style={{ minWidth: 0 }}>
            <span className="cw-pill-name">{displayName}</span>
            <small style={{ fontSize: '0.75rem', opacity: 0.9 }}>{statusText}</small>
        </div>
    </div>
);

/** Inbound call dialog with Accept / Decline. */
const IncomingDialog = ({ caller, onAccept, onDecline }) => (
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
                    {caller.initials ? <span>{caller.initials}</span> : <i className="bi bi-person-fill"></i>}
                </div>
            </div>

            <h4 className="cw-name text-truncate">{caller.displayName}</h4>
            {caller.displayPhone && <div className="cw-phone">{caller.displayPhone}</div>}

            <div className="cw-incoming-actions">
                <div className="cw-action">
                    <button className="cw-btn cw-btn-decline" onClick={onDecline} aria-label="Decline">
                        <i className="bi bi-telephone-x-fill"></i>
                    </button>
                    <span>Decline</span>
                </div>
                <div className="cw-action">
                    <button className="cw-btn cw-btn-accept" onClick={onAccept} aria-label="Accept">
                        <i className="bi bi-telephone-fill"></i>
                    </button>
                    <span>Accept</span>
                </div>
            </div>

            <div className="cw-hint">If you decline, the caller is sent to voicemail</div>
        </div>
    </>
);

/**
 * Card for everything that is not an incoming call:
 * calling / ringing / active / ended (+ voicemail controls).
 */
const CallCard = ({ callState, caller, accent, elapsedSeconds, actions }) => {
    const { endCall, toggleMute, dropVoicemail, cancelVoicemailDrop, dismissEnded, redial, minimize, templates } = actions;

    const [vmOpen, setVmOpen] = useState(false);     // voicemail menu toggle during a live call
    const [speaking, setSpeaking] = useState(false); // staff chose "I will speak myself"

    const isActive = callState.status === 'active';
    const isCalling = callState.status === 'calling';
    const isRinging = callState.status === 'ringing';
    const isEnded = callState.status === 'ended';
    const isOutbound = callState.direction === 'outbound';

    const vmBusy = callState.vmStatus === 'sending';
    const vmSent = callState.vmStatus === 'sent';
    const vmError = callState.vmStatus === 'error';

    const canUseVoicemail = isOutbound && (isEnded || (isActive && callState.answered));
    const showLiveVoicemailButton = isActive && isOutbound && callState.answered;
    // Ended calls always show the panel; live calls show it when the Voicemail button is toggled on.
    const showVoicemailPanel = canUseVoicemail && !vmBusy && !vmSent && !speaking && (isEnded || vmOpen);

    const chipText = isActive
        ? `Connected · ${formatDuration(elapsedSeconds)}`
        : isEnded
            ? (callState.endReason || 'Call ended')
            : isRinging ? 'Ringing…' : isCalling ? 'Calling…' : 'Connecting…';

    const avatarBg = isEnded ? '#475569' : isActive ? '#059669' : '#334155';

    return (
        <div className="cw-card" role="dialog" aria-label="Call">
            {/* Header: status chip + minimise / close */}
            <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="cw-chip" style={{ backgroundColor: `${accent}26`, color: accent }}>
                    {!isActive && !isEnded && <span className="spinner-grow spinner-grow-sm" role="status" style={{ width: 8, height: 8 }} />}
                    {isActive && <span className="cw-live-dot" style={{ background: accent }} />}
                    {isEnded && <i className="bi bi-telephone-x-fill"></i>}
                    {chipText}
                </span>

                {isEnded ? (
                    <button className="cw-icon-btn" onClick={dismissEnded} title="Close" aria-label="Close">
                        <i className="bi bi-x-lg"></i>
                    </button>
                ) : (
                    <button className="cw-icon-btn" onClick={minimize} title="Minimize" aria-label="Minimize">
                        <i className="bi bi-dash-lg fs-5"></i>
                    </button>
                )}
            </div>

            {/* Who we are talking to */}
            <div className="text-center cw-profile">
                <div className="cw-avatar cw-avatar-sm mx-auto mb-3" style={{ background: avatarBg }}>
                    {isEnded
                        ? <i className="bi bi-telephone-x-fill"></i>
                        : caller.initials ? <span>{caller.initials}</span> : <i className="bi bi-person-fill"></i>}
                </div>
                <h5 className="fw-bold mb-1 text-white text-truncate">{caller.displayName}</h5>
                {caller.displayPhone && <p className="mb-0 small font-monospace" style={{ color: '#94a3b8' }}>{caller.displayPhone}</p>}
            </div>

            {/* Status line */}
            <div className="text-center mb-3 cw-subtitle" aria-live="polite">
                {isActive && !vmBusy && !vmSent && !speaking && <p className="small fw-semibold mb-0" style={{ color: '#34d399' }}>Call in progress</p>}
                {isActive && speaking && !vmBusy && !vmSent && (
                    <p className="small mb-0" style={{ color: '#fcd34d' }}>
                        <i className="bi bi-mic-fill me-1"></i>Speak after the beep, then press End
                        <button className="cw-link ms-2" style={{ color: '#fff' }} onClick={() => setSpeaking(false)}>Undo</button>
                    </p>
                )}
                {isRinging && <p className="small fw-semibold mb-0" style={{ color: '#22d3ee' }}>Ringing client device…</p>}
                {isCalling && <p className="small mb-0" style={{ color: '#94a3b8' }}>Connecting to server…</p>}

                {isEnded && !vmBusy && !vmSent && !vmError && (
                    <p className="small mb-0" style={{ color: '#fca5a5' }}>
                        {callState.endReason || 'Call ended'} — you can leave a voicemail
                    </p>
                )}

                {vmBusy && (
                    <p className="small mb-0" style={{ color: '#fcd34d' }}>
                        {isActive ? 'Waiting for the beep, then playing your message…' : 'Starting the voicemail call…'}
                        {isActive && (
                            <button className="cw-link ms-2" style={{ color: '#fff' }} onClick={cancelVoicemailDrop}>
                                Cancel (I will speak myself)
                            </button>
                        )}
                    </p>
                )}

                {vmSent && (
                    <p className="small mb-0" style={{ color: '#34d399' }}>
                        <i className="bi bi-check-circle-fill me-1"></i>
                        {isEnded ? "Voicemail message played to the client's voicemail" : 'Playing your message to the client voicemail…'}
                    </p>
                )}

                {vmError && <p className="small mb-0" style={{ color: '#fca5a5' }}>Voicemail could not be started, please try again</p>}
            </div>

            {showVoicemailPanel && (
                <VoicemailPanel
                    canSpeak={isActive}
                    templates={templates}
                    onSpeak={() => { setVmOpen(false); setSpeaking(true); }}
                    onSend={(message) => { setVmOpen(false); dropVoicemail(message); }}
                />
            )}

            {/* Controls */}
            {isEnded ? (
                <div className="d-flex flex-column gap-2">
                    <button
                        className="btn btn-outline-light fw-semibold d-flex align-items-center justify-content-center gap-2"
                        style={{ borderRadius: 12 }}
                        onClick={redial}
                        disabled={vmBusy}
                    >
                        <i className="bi bi-telephone-outbound-fill"></i> Call Again
                    </button>
                    <button className="btn btn-link text-white-50 small" onClick={dismissEnded} disabled={vmBusy}>
                        Close
                    </button>
                </div>
            ) : (
                <div className="cw-controls">
                    {isActive && (
                        <div className="cw-action">
                            <button
                                className={`cw-btn cw-btn-sm ${callState.isMuted ? 'cw-btn-warn' : 'cw-btn-ghost'}`}
                                onClick={toggleMute}
                                aria-pressed={callState.isMuted}
                                aria-label={callState.isMuted ? 'Unmute' : 'Mute'}
                            >
                                <i className={`bi bi-mic-${callState.isMuted ? 'mute-' : ''}fill`}></i>
                            </button>
                            <span>{callState.isMuted ? 'Unmute' : 'Mute'}</span>
                        </div>
                    )}

                    {/* Live voicemail: outbound + really connected calls only (never on incoming calls) */}
                    {showLiveVoicemailButton && (
                        <div className="cw-action">
                            <button
                                className={`cw-btn cw-btn-sm cw-btn-info ${vmOpen ? 'cw-btn-armed' : ''}`}
                                onClick={() => { setSpeaking(false); setVmOpen((v) => !v); }}
                                disabled={vmBusy || vmSent}
                                aria-expanded={vmOpen}
                                aria-label="Leave a voicemail"
                                title="Leave a voicemail"
                            >
                                {vmBusy ? <span className="spinner-border spinner-border-sm" /> : <i className="bi bi-voicemail"></i>}
                            </button>
                            <span className={vmOpen ? 'cw-armed-label' : ''}>Voicemail</span>
                        </div>
                    )}

                    <div className="cw-action">
                        <button className="cw-btn cw-btn-decline" onClick={endCall} aria-label={isActive ? 'End call' : 'Cancel call'}>
                            <i className="bi bi-telephone-x-fill"></i>
                        </button>
                        <span>{isActive ? 'End' : 'Cancel'}</span>
                    </div>
                </div>
            )}
        </div>
    );
};

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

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
        voicemailTemplates,
    } = useCall();

    const status = callState?.status || 'idle';
    const isActive = status === 'active';
    const isIncoming = status === 'incoming';
    const isEnded = status === 'ended';

    const elapsedSeconds = useElapsedSeconds(isActive);
    useRingbackTone(status === 'ringing' && callState?.direction === 'outbound');

    if (!callState || status === 'idle') return null;

    const caller = getCaller(callState);
    const accent =
        isActive ? '#10b981'
        : isEnded ? '#ef4444'
        : isIncoming ? '#f59e0b'
        : status === 'ringing' ? '#06b6d4'
        : '#3b82f6';

    const pillStatus =
        isIncoming ? 'Incoming call'
        : status === 'ringing' ? 'Ringing…'
        : isActive ? formatDuration(elapsedSeconds)
        : status === 'calling' ? 'Calling…'
        : isEnded ? (callState.endReason || 'Call ended')
        : 'Connecting…';

    // An incoming call can never be minimised.
    if (isIncoming) {
        return (
            <>
                <IncomingDialog caller={caller} onAccept={answerCall} onDecline={declineCall} />
                <WidgetStyles />
            </>
        );
    }

    if (!showCallWidget) {
        return (
            <>
                <MinimizedPill
                    accent={accent}
                    isActive={isActive}
                    displayName={caller.displayName}
                    statusText={pillStatus}
                    onOpen={() => setShowCallWidget(true)}
                />
                <WidgetStyles />
            </>
        );
    }

    return (
        <>
            <CallCard
                callState={callState}
                caller={caller}
                accent={accent}
                elapsedSeconds={elapsedSeconds}
                actions={{
                    endCall,
                    toggleMute,
                    dropVoicemail,
                    cancelVoicemailDrop,
                    dismissEnded,
                    redial,
                    minimize: () => setShowCallWidget(false),
                    templates: voicemailTemplates?.length ? voicemailTemplates : FALLBACK_TEMPLATES,
                }}
            />
            <WidgetStyles />
        </>
    );
};

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const WidgetStyles = () => (
    <style>{`
        /* ===== Minimised pill ===== */
        .cw-pill {
            position: fixed; bottom: 30px; right: 30px; z-index: 9999;
            max-width: calc(100vw - 24px);
            border-radius: 50px; padding: 12px 24px; cursor: pointer;
            box-shadow: 0 10px 25px rgba(0,0,0,.3); transition: all .3s ease;
        }
        .cw-pill-name {
            font-size: .85rem; font-weight: 700; line-height: 1.1;
            max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }

        /* ===== Incoming dialog ===== */
        .cw-incoming-backdrop {
            position: fixed; inset: 0; z-index: 9998;
            background: rgba(15, 23, 42, .45); backdrop-filter: blur(2px);
            animation: cw-fade .25s ease;
        }
        .cw-incoming {
            position: fixed; z-index: 9999; top: 50%; left: 50%;
            transform: translate(-50%, -50%);
            width: min(360px, calc(100vw - 32px));
            max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px); overflow-y: auto;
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
        .cw-incoming-actions { display: flex; justify-content: center; gap: 56px; margin: 30px 0 14px; }
        .cw-hint { font-size: .7rem; color: #64748b; }

        /* ===== Shared buttons ===== */
        .cw-action { display: flex; flex-direction: column; align-items: center; gap: 6px; }
        .cw-action span { font-size: .7rem; color: #94a3b8; font-weight: 600; text-align: center; }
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
        .cw-btn-armed {
            background: #f59e0b; border-color: #f59e0b; color: #111827;
            box-shadow: 0 0 0 4px rgba(245,158,11,.35);
        }
        .cw-armed-label { color: #fcd34d !important; font-weight: 700 !important; }

        /* ===== Outbound / active / ended card ===== */
        .cw-card {
            position: fixed; bottom: 30px; right: 30px; z-index: 9999;
            width: 340px; max-width: calc(100vw - 24px);
            max-height: calc(100vh - 24px); max-height: calc(100dvh - 24px); overflow-y: auto;
            padding: 20px; color: #fff;
            background: linear-gradient(160deg, #0f172a, #1e293b);
            border: 1px solid rgba(255,255,255,.08); border-radius: 24px;
            box-shadow: 0 20px 40px rgba(0,0,0,.4);
            animation: cw-slide .3s ease;
        }
        .cw-chip {
            display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px;
            border-radius: 999px; font-size: .75rem; font-weight: 700;
        }
        .cw-icon-btn { background: transparent; border: 0; color: #94a3b8; padding: 2px 6px; cursor: pointer; }
        .cw-icon-btn:hover { color: #fff; }
        .cw-profile { margin: 1rem 0; }
        .cw-subtitle { min-height: 22px; }
        .cw-controls { display: flex; justify-content: center; align-items: flex-start; flex-wrap: wrap; gap: 16px 20px; }

        /* ===== Voicemail menu ===== */
        .cw-vm-panel {
            margin-bottom: .9rem; padding: 8px; border-radius: 16px;
            background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.1);
        }
        .cw-vm-title { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #94a3b8; padding: 2px 6px 6px; }
        .cw-vm-row {
            width: 100%; display: flex; align-items: center; gap: 10px; text-align: left;
            border: 0; border-radius: 10px; padding: 8px 10px; cursor: pointer;
            background: transparent; color: #e2e8f0; font-size: .85rem; font-weight: 600;
            transition: background .15s ease;
        }
        .cw-vm-row:hover, .cw-vm-row.is-open { background: rgba(255,255,255,.09); }
        .cw-vm-row > i:first-child { color: #38bdf8; width: 18px; text-align: center; }
        .cw-vm-row > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .cw-vm-go { color: #64748b; font-size: .8rem; }
        .cw-vm-row:hover .cw-vm-go { color: #38bdf8; }
        .cw-vm-write { padding: 6px 4px 2px; display: flex; flex-direction: column; gap: 8px; }
        .cw-send { border-radius: 10px; }
        .cw-link {
            background: transparent; border: 0; padding: 0; cursor: pointer;
            color: #93c5fd; font-size: .8rem; text-decoration: none;
        }
        .cw-link:hover { color: #bfdbfe; text-decoration: underline; }
        .cw-textarea {
            width: 100%; border-radius: 10px; padding: 8px 10px; font-size: 13px; line-height: 1.4;
            background: rgba(255,255,255,.08); color: #fff; border: 1px solid rgba(255,255,255,.25);
            resize: none; outline: none;
        }
        .cw-textarea:focus { border-color: #38bdf8; box-shadow: 0 0 0 3px rgba(56,189,248,.25); }

        /* ===== Animations ===== */
        @keyframes cw-ripple { 0% { transform: scale(.75); opacity: .9; } 100% { transform: scale(1.55); opacity: 0; } }
        @keyframes cw-wiggle { 0%,100% { transform: rotate(0); } 10%,30% { transform: rotate(-6deg); } 20%,40% { transform: rotate(6deg); } 50% { transform: rotate(0); } }
        @keyframes cw-glow { 0% { box-shadow: 0 0 0 0 rgba(34,197,94,.6); } 70% { box-shadow: 0 0 0 16px rgba(34,197,94,0); } 100% { box-shadow: 0 0 0 0 rgba(34,197,94,0); } }
        @keyframes cw-blink { 0%,100% { opacity: 1; } 50% { opacity: .25; } }
        @keyframes cw-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes cw-pop { from { opacity: 0; transform: translate(-50%, -46%) scale(.92); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
        @keyframes cw-slide { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }

        /* ===== Phones: bottom sheet ===== */
        @media (max-width: 575.98px) {
            .cw-card {
                left: 0; right: 0; bottom: 0; width: 100%; max-width: none;
                border-radius: 24px 24px 0 0;
                padding: 18px 18px calc(18px + env(safe-area-inset-bottom));
            }
            .cw-pill { right: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); padding: 10px 18px; }
            .cw-incoming { padding: 24px 18px 16px; border-radius: 24px; }
            .cw-incoming-actions { gap: 44px; }
        }

        /* ===== Short screens (landscape phones, small laptops) ===== */
        @media (max-height: 640px) {
            .cw-avatar-wrap { width: 92px; height: 92px; margin: 14px auto 10px; }
            .cw-incoming .cw-avatar { width: 68px; height: 68px; font-size: 1.5rem; }
            .cw-incoming .cw-avatar i { font-size: 2rem; }
            .cw-incoming-actions { margin: 16px 0 10px; }
            .cw-avatar-sm { width: 56px; height: 56px; }
            .cw-avatar-sm i { font-size: 1.5rem; }
            .cw-profile { margin: .5rem 0; }
            .cw-profile .cw-avatar-sm { margin-bottom: .5rem !important; }
        }

        /* ===== Reduced motion ===== */
        @media (prefers-reduced-motion: reduce) {
            .cw-pulse, .cw-avatar, .cw-btn-accept, .cw-live-dot, .cw-card, .cw-incoming, .cw-incoming-backdrop {
                animation: none !important;
            }
        }
    `}</style>
);

export default GlobalCallWidget;