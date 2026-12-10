/**
 * CallingContext.jsx
 * ---------------------------------------------------------------------------
 * Single source of truth for everything call related in the admin portal.
 *
 * What lives here
 *   1. Call state machine (idle -> calling -> ringing -> active -> ended / idle)
 *   2. Vonage Client SDK session (WebRTC audio, incoming call events)
 *   3. Realtime status events from the backend (Pusher / Laravel Echo)
 *   4. Missed-call list for the top bar
 *   5. Voicemail templates (shared list, managed from the Dialer page)
 *   6. Actions used by the UI: makeCall, answerCall, declineCall, endCall,
 *      toggleMute, dropVoicemail, cancelVoicemailDrop, redial
 *
 * callState.status
 *   idle      no call
 *   calling   outbound call is being set up
 *   ringing   outbound: the client's phone is ringing
 *   incoming  inbound: the portal is ringing
 *   active    call connected (two-way audio)
 *   ended     outbound call finished without being answered, or a voicemail
 *             was left. The widget stays open so the user can leave a
 *             voicemail, call again or close it.
 *
 * Voicemail drop (outbound only)
 *   - Live call:  the backend waits for the carrier beep, then plays the typed
 *                 message into the client's voicemail. The call is ended by
 *                 the portal once the message has finished playing.
 *   - Ended call: the backend places a new call and plays the message.
 * ---------------------------------------------------------------------------
 */
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import NexmoClient from 'nexmo-client';
import api from '../api/axios';
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

window.Pusher = Pusher;

const CallContext = createContext();

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const PUSHER_KEY = '355c9972a93b7b6dc813';
const PUSHER_CLUSTER = 'ap2';
const PUSHER_CHANNEL = 'vonage-calls';

const IDLE_STATE = {
    status: 'idle',
    direction: null,     // 'inbound' | 'outbound'
    phoneNumber: null,
    clientName: null,
    isMuted: false,
    answered: false,     // true only when the call really connected
    endReason: null,     // 'Call declined' | 'No answer' | 'Call ended' | 'Voicemail left'
    vmStatus: null,      // null | 'sending' | 'sent' | 'error'
};

const ENDED_PANEL_TIMEOUT_MS = 60000;   // how long the "ended" panel stays if the user does nothing
const INCOMING_RING_TIMEOUT_MS = 21000; // backend rings the portal for 20s, then sends the caller to voicemail
const VM_EXTRA_PLAY_SECONDS = 4;        // safety margin after the message finishes before hanging up
const VM_DEFAULT_PLAY_SECONDS = 15;

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

/** Turns SDK values (string / number / object) into a safe display string. */
const safeString = (val, fallback = '') => {
    if (!val) return fallback;
    if (typeof val === 'string') return val;
    if (typeof val === 'number') return String(val);
    if (typeof val === 'object') {
        return val.number || val.display_name || val.name || val.id || fallback;
    }
    return fallback;
};

/** Maps a raw Vonage / SDK status text to one of: terminal | active | ringing | unknown. */
const classifyStatus = (rawStatus) => {
    const s = (rawStatus || '').toLowerCase().trim();

    const terminal = [
        'busy', 'remote_busy', 'completed', 'cancelled', 'canceled',
        'failed', 'rejected', 'timeout', 'no-answer', 'no_answer',
        'unanswered', 'hangup', 'hung-up', 'hung_up', 'declined',
        'left', 'expired',
    ];
    const active = ['answered', 'connected', 'active', 'joined'];
    const ringing = ['ringing', 'ring'];

    if (terminal.includes(s)) return 'terminal';
    if (active.includes(s)) return 'active';
    if (ringing.includes(s)) return 'ringing';
    return 'unknown';
};

/** Human readable reason shown in the "ended" panel. */
const endReasonText = (reason = '') => {
    const r = reason.toLowerCase();
    if (/reject|declin|busy/.test(r)) return 'Call declined';
    if (/no.answer|unanswered|timeout|expired/.test(r)) return 'No answer';
    return 'Call ended';
};

/** Normalises a typed number: digits only, and a 10-digit US/CA number gets the country code 1. */
const toE164Digits = (value) => {
    let digits = safeString(value).replace(/\D/g, '');
    if (digits.length === 10) digits = `1${digits}`;
    return digits;
};

/* ------------------------------------------------------------------ */
/* Provider                                                            */
/* ------------------------------------------------------------------ */

export const CallProvider = ({ children }) => {
    /* ---------- React state ---------- */
    const [callState, setCallState] = useState(IDLE_STATE);
    const [showCallWidget, setShowCallWidget] = useState(false);
    const [missedCalls, setMissedCalls] = useState([]);
    const [unreadMissedCount, setUnreadMissedCount] = useState(0);
    const [voicemailTemplates, setVoicemailTemplates] = useState([]); // [{ id, title, body }]

    /* ---------- SDK / infrastructure refs ---------- */
    const voiceAppRef = useRef(null);               // Vonage client session
    const activeCallRef = useRef(null);             // current SDK call object
    const activeConversationUuidRef = useRef(null);
    const echoInstanceRef = useRef(null);
    const remoteAudioRef = useRef(null);            // <audio> element playing the remote party
    const isMountedRef = useRef(true);
    const initStartedRef = useRef(false);
    const currentUserIdRef = useRef(null);

    /* ---------- Flags ---------- */
    const isCleaningUpRef = useRef(false);          // prevents duplicate cleanup runs
    const isOutboundCallActiveRef = useRef(false);

    /* ---------- Timers ---------- */
    const incomingTimeoutRef = useRef(null);
    const endedTimeoutRef = useRef(null);
    const vmEndTimerRef = useRef(null);

    /* ---------- Voicemail drop ---------- */
    const vmInFlightRef = useRef(false);            // blocks double clicks / double calls
    const vmDropRef = useRef(false);                // a live drop is running (the call ends by transfer)
    const vmArmIdRef = useRef(null);                // id of the drop that is waiting for the beep
    const vmAbortRef = useRef(null);                // AbortController for that request

    /*
     * Mirrors of the state. Event handlers are bound only once, so they would
     * otherwise read stale state. Always updated together with the state.
     */
    const callStatusRef = useRef('idle');
    const callDirectionRef = useRef(null);
    const phoneNumberRef = useRef(null);
    const clientNameRef = useRef(null);
    const answeredRef = useRef(false);

    /* ================================================================== */
    /* State helpers                                                       */
    /* ================================================================== */

    /** Replaces the whole call state (state + mirrors). */
    const setCall = (next) => {
        callStatusRef.current = next.status;
        callDirectionRef.current = next.direction ?? null;
        phoneNumberRef.current = next.phoneNumber ?? null;
        clientNameRef.current = next.clientName ?? null;
        answeredRef.current = !!next.answered;
        setCallState(next);
    };

    /** Patches the state, but only while a call is live (ignored when idle / ended). */
    const patchCall = (patch) => {
        if (callStatusRef.current === 'idle' || callStatusRef.current === 'ended') return;
        if (patch.status) callStatusRef.current = patch.status;
        if (patch.answered) answeredRef.current = true;
        if (patch.clientName) clientNameRef.current = patch.clientName;
        setCallState(prev => (prev.status === 'idle' || prev.status === 'ended') ? prev : { ...prev, ...patch });
    };

    const markAnswered = () => {
        answeredRef.current = true;
        patchCall({ status: 'active', answered: true });
    };

    /** Clears a timeout stored in a ref. */
    const clearTimer = (ref) => {
        if (ref.current) {
            clearTimeout(ref.current);
            ref.current = null;
        }
    };
    const clearIncomingTimer = () => clearTimer(incomingTimeoutRef);
    const clearEndedTimer = () => clearTimer(endedTimeoutRef);

    /* ================================================================== */
    /* Missed calls (top bar)                                              */
    /* ================================================================== */

    const fetchMissedCalls = async () => {
        try {
            const res = await api.get('/communications/missed-calls');
            if (!isMountedRef.current) return;
            setMissedCalls(res.data?.data || []);
            setUnreadMissedCount(res.data?.unread_count || 0);
        } catch (e) {
            console.error('Missed calls fetch error:', e);
        }
    };

    const markMissedCallsSeen = async () => {
        try {
            await api.post('/communications/call-logs/mark-seen');
            if (!isMountedRef.current) return;
            setUnreadMissedCount(0);
            // Keep the list visible (so the "New" badge disappears); it is pruned when the dropdown closes.
            setMissedCalls(prev => prev.map(c => ({ ...c, is_seen: true })));
        } catch (e) { /* ignore */ }
    };

    /** Called when the dropdown closes: seen calls leave the top bar (history stays in the Dialer). */
    const dismissSeenMissedCalls = () => {
        setMissedCalls(prev => prev.filter(c => !c.is_seen));
    };

    useEffect(() => {
        fetchMissedCalls();
        // Voicemail recordings arrive after the call ends, so poll lightly.
        const poll = setInterval(fetchMissedCalls, 30000);
        return () => clearInterval(poll);
    }, []);

    useEffect(() => {
        api.get('/user')
            .then(res => { currentUserIdRef.current = res.data?.id ?? null; })
            .catch(() => {});
    }, []);

    /* ================================================================== */
    /* Voicemail templates                                                 */
    /* ================================================================== */

    /** Loads the shared templates. Called on start and after the Dialer page edits them. */
    const fetchVoicemailTemplates = async () => {
        try {
            const res = await api.get('/communications/voicemail-templates');
            if (isMountedRef.current) setVoicemailTemplates(res.data?.data || []);
        } catch (e) {
            console.error('Voicemail templates fetch error:', e);
        }
    };

    useEffect(() => {
        fetchVoicemailTemplates();
    }, []);

    /* ================================================================== */
    /* Ended panel                                                         */
    /* ================================================================== */

    const dismissEnded = () => {
        clearEndedTimer();
        if (callStatusRef.current !== 'ended') return;
        setShowCallWidget(false);
        setCall(IDLE_STATE);
    };

    /** Shows the "ended" panel (result + Leave Voicemail / Call Again / Close). */
    const showEndedPanel = ({ phone, name, endReason, vmStatus = null }) => {
        clearEndedTimer();
        setShowCallWidget(true);
        setCall({
            ...IDLE_STATE,
            status: 'ended',
            direction: 'outbound',
            phoneNumber: phone,
            clientName: name,
            endReason,
            vmStatus,
        });
        endedTimeoutRef.current = setTimeout(() => dismissEnded(), ENDED_PANEL_TIMEOUT_MS);
    };

    /* ================================================================== */
    /* Cleanup (single exit point for every way a call can finish)         */
    /* ================================================================== */

    const cleanUpCallState = async (reason = 'Unknown', options = {}) => {
        const { skipBackendHangup = false, skipSdk = false } = options;

        if (isCleaningUpRef.current) {
            console.log(`[Call Cleanup Skipped - Already Running] -> ${reason}`);
            return;
        }
        // Already idle / ended (late Pusher or SDK events): nothing to do.
        if (callStatusRef.current === 'idle' || callStatusRef.current === 'ended') return;

        isCleaningUpRef.current = true;
        clearIncomingTimer();
        console.log(`[Call Cleanup] -> ${reason} | skipBackendHangup: ${skipBackendHangup}`);

        // Snapshot everything we need before the refs are reset.
        const userInitiated = reason.startsWith('User');
        const call = activeCallRef.current;
        const callUuid = call?.id || call?.call_uuid || null;
        const conversationUuid =
            call?.conversation?.id ||
            activeConversationUuidRef.current ||
            call?.conversation_uuid ||
            null;
        const wasOutbound = isOutboundCallActiveRef.current;
        const wasAnswered = answeredRef.current;
        const wasVmDrop = vmDropRef.current;
        const phone = phoneNumberRef.current || null;
        const name = clientNameRef.current || null;

        vmDropRef.current = false;
        clearTimer(vmEndTimerRef);
        activeCallRef.current = null;
        activeConversationUuidRef.current = null;
        isOutboundCallActiveRef.current = false;

        // Stop remote audio.
        if (remoteAudioRef.current) {
            try {
                remoteAudioRef.current.pause();
                remoteAudioRef.current.srcObject = null;
            } catch (e) {
                console.warn('Audio element cleanup warning:', e);
            }
        }

        // Decide what the UI shows next.
        const unansweredOutbound =
            wasOutbound && !wasAnswered && !userInitiated && !!phone && reason !== 'Server call fail';

        if (isMountedRef.current) {
            if (wasVmDrop && phone) {
                // The call is transferred after a voicemail drop, so it "ends" on its own.
                // Keep the popup open and show the result instead of closing it.
                showEndedPanel({ phone, name, endReason: 'Voicemail left', vmStatus: 'sent' });
            } else if (unansweredOutbound) {
                showEndedPanel({ phone, name, endReason: endReasonText(reason) });
            } else {
                setShowCallWidget(false);
                setCall(IDLE_STATE);
            }
        }

        // Tell the SDK / backend.
        const tasks = [];

        if (call && userInitiated && !skipSdk) {
            tasks.push((async () => {
                try {
                    if (!wasOutbound && !wasAnswered) {
                        // Declining an incoming call: reject() only. hangUp() would leave the
                        // caller on a blank line and voicemail would never start.
                        if (typeof call.reject === 'function') await call.reject();
                    } else if (typeof call.hangUp === 'function') {
                        await call.hangUp();
                    } else if (typeof call.hangup === 'function') {
                        await call.hangup();
                    }
                } catch (err) {
                    console.warn('Vonage SDK reject/hangup failed:', err);
                }
            })());
        }

        if (!skipBackendHangup && (callUuid || conversationUuid || phone)) {
            tasks.push(
                api.post('/communications/call-end', {
                    phone,
                    call_uuid: callUuid,
                    conversation_uuid: conversationUuid,
                    was_outbound: wasOutbound,
                }).catch(err => console.warn('Backend call-end request failed:', err))
            );
        }

        try {
            await Promise.allSettled(tasks);
            setTimeout(fetchMissedCalls, 1500);
            setTimeout(fetchMissedCalls, 15000); // voicemail recordings show up a bit later
        } finally {
            isCleaningUpRef.current = false;
        }
    };

    /* ================================================================== */
    /* Audio                                                               */
    /* ================================================================== */

    const attachAudioStream = (call) => {
        if (!call) return;
        try {
            const stream = call.htmlAudio?.srcObject || call.stream;
            if (stream && remoteAudioRef.current) {
                remoteAudioRef.current.srcObject = stream;
            } else if (typeof call.setAudioElement === 'function' && remoteAudioRef.current) {
                call.setAudioElement(remoteAudioRef.current);
            }
        } catch (err) {
            console.error('Audio stream attach error:', err);
        }
    };

    /* ================================================================== */
    /* Realtime status events (Pusher via Laravel Echo)                    */
    /* ================================================================== */

    useEffect(() => {
        isMountedRef.current = true;

        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        remoteAudioRef.current = audioEl;
        document.body.appendChild(audioEl);

        try {
            if (!echoInstanceRef.current) {
                echoInstanceRef.current = new Echo({
                    broadcaster: 'pusher',
                    key: PUSHER_KEY,
                    cluster: PUSHER_CLUSTER,
                    forceTLS: true,
                    disableStats: true,
                });
            }

            const channel = echoInstanceRef.current.channel(PUSHER_CHANNEL);

            const handleCallStatusUpdate = (payload) => {
                if (!isMountedRef.current) return;

                const rawStatus = (payload?.status || '').toLowerCase().trim();
                const direction = (payload?.direction || '').toLowerCase().trim();
                const eventConv = payload?.conversation_uuid || payload?.conversationUuid || null;
                const currentConv = activeConversationUuidRef.current;

                console.log(`[Pusher] status: "${rawStatus}" | direction: "${direction}"`, payload);

                // Event belongs to another call.
                if (eventConv && currentConv && eventConv !== currentConv) return;

                const bucket = classifyStatus(rawStatus);

                if (bucket === 'terminal') {
                    if (callStatusRef.current === 'idle' || callStatusRef.current === 'ended') {
                        fetchMissedCalls();
                        return;
                    }
                    cleanUpCallState(`Pusher status: ${rawStatus} (${direction || 'unknown'})`, {
                        skipBackendHangup: true,
                    });
                    return;
                }

                // Only outbound events drive the outbound UI.
                if (direction && direction !== 'outbound') return;

                if (eventConv && !activeConversationUuidRef.current && isOutboundCallActiveRef.current) {
                    activeConversationUuidRef.current = eventConv;
                }

                if (bucket === 'ringing') {
                    patchCall({ status: 'ringing' });
                } else if (bucket === 'active' && isOutboundCallActiveRef.current) {
                    markAnswered();
                }
            };

            channel.listen('.CallStatusUpdated', handleCallStatusUpdate);
            channel.listen('CallStatusUpdated', handleCallStatusUpdate);
        } catch (error) {
            console.error('Echo Setup Error:', error);
        }

        return () => {
            isMountedRef.current = false;
            clearIncomingTimer();
            clearEndedTimer();
            if (audioEl) audioEl.remove();
            if (echoInstanceRef.current) {
                echoInstanceRef.current.leaveChannel(PUSHER_CHANNEL);
            }
        };
    }, []);

    /* ================================================================== */
    /* Vonage SDK call events                                              */
    /* ================================================================== */

    const bindDirectCallEvents = (call) => {
        if (!call || typeof call.on !== 'function') return;

        // When the remote side ends an outbound call the backend log must be closed; for inbound it is not needed.
        const remoteEndOpts = () => ({ skipBackendHangup: !isOutboundCallActiveRef.current });

        try {
            call.on('member:media', () => attachAudioStream(call));

            call.on('member:updated', (member) => {
                const state = (member?.state || member?.status || '').toLowerCase();
                console.log(`[SDK member:updated] state: ${state}`);
                const bucket = classifyStatus(state);

                if (bucket === 'active') {
                    clearIncomingTimer();
                    attachAudioStream(call);
                    // 'joined' on an outbound call is only the portal's own leg joining, not the client answering.
                    if (!(state === 'joined' && isOutboundCallActiveRef.current)) {
                        markAnswered();
                    }
                } else if (bucket === 'ringing') {
                    patchCall({ status: 'ringing' });
                } else if (bucket === 'terminal') {
                    cleanUpCallState(`SDK member state: ${state}`, remoteEndOpts());
                }
            });

            call.on('leg:status:update', (leg) => {
                const status = (leg?.status || leg?.state || '').toLowerCase();
                console.log(`[SDK leg:status] status: ${status}`);
                const bucket = classifyStatus(status);

                if (bucket === 'ringing') {
                    patchCall({ status: 'ringing' });
                } else if (bucket === 'active') {
                    clearIncomingTimer();
                    attachAudioStream(call);
                    markAnswered();
                } else if (bucket === 'terminal') {
                    cleanUpCallState(`SDK leg status: ${status}`, remoteEndOpts());
                }
            });

            call.on('rtc:hangup', () => cleanUpCallState('rtc:hangup', remoteEndOpts()));
            call.on('member:left', () => cleanUpCallState('member:left', remoteEndOpts()));
            call.on('call:ended', () => cleanUpCallState('call:ended', remoteEndOpts()));
        } catch (e) {
            console.error('Failed to bind call events:', e);
        }
    };

    /* ================================================================== */
    /* Vonage client initialisation (once)                                 */
    /* ================================================================== */

    useEffect(() => {
        if (initStartedRef.current) return;
        initStartedRef.current = true;

        const handleIncomingCall = (member, call) => {
            // Ignore the SDK's own leg of an outbound call.
            if (isOutboundCallActiveRef.current) {
                console.log('[Vonage SDK] Ignored inbound leg (outbound is active)');
                return;
            }
            // Already ringing or talking.
            if (callStatusRef.current === 'incoming' || callStatusRef.current === 'active') return;

            const callObj = call || member;
            activeCallRef.current = callObj;
            if (callObj?.conversation?.id || callObj?.conversation_uuid) {
                activeConversationUuidRef.current = callObj.conversation?.id || callObj.conversation_uuid;
            }

            const number = safeString(callObj?.from || callObj?.user?.name, 'Incoming Call');

            clearEndedTimer();
            setCall({
                ...IDLE_STATE,
                status: 'incoming',
                direction: 'inbound',
                phoneNumber: number,
                clientName: number,
            });
            setShowCallWidget(true);
            bindDirectCallEvents(callObj);

            // The backend rings the portal for 20s and then plays voicemail; reset the UI right after that.
            clearIncomingTimer();
            incomingTimeoutRef.current = setTimeout(() => {
                cleanUpCallState('20s incoming ring timeout -> transferred to voicemail', {
                    skipBackendHangup: true,
                    skipSdk: true,
                });
            }, INCOMING_RING_TIMEOUT_MS);

            // Show the lead's name instead of a bare number when we know them.
            api.get('/communications/lookup-caller', { params: { phone: number } })
                .then(res => {
                    if (res.data?.client_name && isMountedRef.current) {
                        patchCall({ clientName: res.data.client_name });
                    }
                })
                .catch(() => {});
        };

        const initVonageClient = async () => {
            try {
                const response = await api.get('/communications/voice-token');
                if (!response.data?.token || !isMountedRef.current) return;

                const nexmo = new NexmoClient({ debug: false });
                const clientApp = await nexmo.createSession(response.data.token);
                voiceAppRef.current = clientApp;

                clientApp.on('member:call', handleIncomingCall);
                clientApp.on('call:incoming', handleIncomingCall);
            } catch (error) {
                console.error('Vonage WebRTC Init Failed:', error);
                initStartedRef.current = false; // allow a retry on the next mount
            }
        };

        initVonageClient();
    }, []);

    /* ================================================================== */
    /* Actions                                                             */
    /* ================================================================== */

    /** Starts an outbound call. */
    const makeCall = async (phoneNumber, clientName) => {
        if (!voiceAppRef.current || !phoneNumber) return;
        if (callStatusRef.current !== 'idle' && callStatusRef.current !== 'ended') return;

        try {
            await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (err) {
            alert('Microphone permission required!');
            return;
        }

        const formattedNumber = toE164Digits(phoneNumber);
        const targetDisplay = safeString(clientName || phoneNumber, 'Customer');

        clearEndedTimer();
        isOutboundCallActiveRef.current = true;

        setCall({
            ...IDLE_STATE,
            status: 'calling',
            direction: 'outbound',
            phoneNumber: formattedNumber,
            clientName: targetDisplay,
        });
        setShowCallWidget(true);

        // No name supplied: look the lead up by number.
        if (!clientName) {
            api.get('/communications/lookup-caller', { params: { phone: formattedNumber } })
                .then(res => {
                    if (res.data?.client_name && isMountedRef.current) {
                        patchCall({ clientName: res.data.client_name });
                    }
                })
                .catch(() => {});
        }

        try {
            const call = await voiceAppRef.current.callServer(formattedNumber, 'phone', {
                number: formattedNumber,
                user_id: currentUserIdRef.current,
            });

            activeCallRef.current = call;
            if (call?.conversation?.id) {
                activeConversationUuidRef.current = call.conversation.id;
            }
            bindDirectCallEvents(call);
        } catch (error) {
            console.error('Call Server error:', error);
            cleanUpCallState('Server call fail');
        }
    };

    const answerCall = () => {
        if (!activeCallRef.current || callStatusRef.current !== 'incoming') return;
        clearIncomingTimer();
        activeCallRef.current.answer()
            .then(() => {
                attachAudioStream(activeCallRef.current);
                markAnswered();
            })
            .catch((err) => {
                console.error('Answer Call error:', err);
                cleanUpCallState('Answer exception');
            });
    };

    /** Ends an active call or cancels an outbound ring. */
    const endCall = () => {
        console.log('[User Clicked End Call]');
        cleanUpCallState('User clicked end call button', { skipBackendHangup: false });
    };

    /** Declines an incoming call; the caller is sent to voicemail by the backend. */
    const declineCall = () => {
        console.log('[User Declined Incoming Call]');
        cleanUpCallState('User declined incoming call', { skipBackendHangup: false });
    };

    /**
     * Plays a text-to-speech message into the client's voicemail.
     *   status 'active' (outbound): live call. The backend waits for the beep first.
     *   status 'ended'            : new call is placed by the backend (best effort).
     * `customMessage` falls back to the backend default when empty.
     */
    const dropVoicemail = async (customMessage = null) => {
        if (vmInFlightRef.current) return; // double click / double call guard

        const status = callStatusRef.current;
        if (callDirectionRef.current !== 'outbound') return;
        if (status !== 'active' && status !== 'ended') return;

        vmInFlightRef.current = true;
        setCallState(prev => ({ ...prev, vmStatus: 'sending' }));

        try {
            if (status === 'active') {
                // Live drop: arm it (so it can be cancelled) and wait for the backend.
                vmDropRef.current = true;
                const armId = `vm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
                vmArmIdRef.current = armId;
                const controller = new AbortController();
                vmAbortRef.current = controller;

                const res = await api.post('/communications/drop-voicemail', {
                    call_uuid: activeCallRef.current?.id || null,
                    conversation_uuid: activeConversationUuidRef.current || null,
                    message: customMessage,
                    arm_id: armId,
                }, { signal: controller.signal });

                vmArmIdRef.current = null;
                vmAbortRef.current = null;

                if (res.data?.cancelled) {
                    vmDropRef.current = false;
                    setCallState(prev => ({ ...prev, vmStatus: null }));
                    return;
                }

                setCallState(prev => ({ ...prev, vmStatus: 'sent' }));

                // Let the message finish, then hang up.
                const seconds = (res.data?.estimated_seconds ?? VM_DEFAULT_PLAY_SECONDS) + VM_EXTRA_PLAY_SECONDS;
                clearTimer(vmEndTimerRef);
                vmEndTimerRef.current = setTimeout(() => {
                    vmEndTimerRef.current = null;
                    if (callStatusRef.current !== 'active') return;
                    endCall();
                }, seconds * 1000);
            } else {
                // Call already ended: the backend dials again and plays the message.
                const phone = phoneNumberRef.current;
                if (!phone) return;

                await api.post('/communications/drop-voicemail', { phone, message: customMessage });

                setCallState(prev => ({ ...prev, vmStatus: 'sent' }));
                clearEndedTimer();
                endedTimeoutRef.current = setTimeout(() => dismissEnded(), 4000);
            }
        } catch (err) {
            vmArmIdRef.current = null;
            vmAbortRef.current = null;
            vmDropRef.current = false;

            if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError') {
                setCallState(prev => ({ ...prev, vmStatus: null }));
                return;
            }
            console.error('Voicemail drop failed:', err);
            setCallState(prev => ({ ...prev, vmStatus: 'error' }));
        } finally {
            vmInFlightRef.current = false;
        }
    };

    /** Cancels a drop that is still waiting for the beep, so the user can speak the message live. */
    const cancelVoicemailDrop = async () => {
        const armId = vmArmIdRef.current;
        vmDropRef.current = false;
        setCallState(prev => ({ ...prev, vmStatus: null }));
        if (!armId) return;

        try { await api.post('/communications/drop-voicemail/cancel', { arm_id: armId }); } catch (e) { /* ignore */ }
        if (vmAbortRef.current) {
            try { vmAbortRef.current.abort(); } catch (e) { /* ignore */ }
        }
    };

    /** Calls the same number again from the "ended" panel. */
    const redial = () => {
        const phone = phoneNumberRef.current;
        const name = clientNameRef.current;
        if (!phone) return;
        clearEndedTimer();
        setShowCallWidget(false);
        setCall(IDLE_STATE);
        makeCall(phone, name && name !== phone ? name : undefined);
    };

    const toggleMute = () => {
        if (!activeCallRef.current || callStatusRef.current !== 'active') return;
        try {
            if (callState.isMuted) activeCallRef.current.unmute();
            else activeCallRef.current.mute();
            setCallState(prev => ({ ...prev, isMuted: !prev.isMuted }));
        } catch (e) {
            console.error('Mute error:', e);
        }
    };

    /* ================================================================== */
    /* Context value                                                       */
    /* ================================================================== */

    return (
        <CallContext.Provider value={{
            // state
            callState,
            showCallWidget,
            setShowCallWidget,
            missedCalls,
            unreadMissedCount,
            // call actions
            makeCall,
            answerCall,
            declineCall,
            endCall,
            toggleMute,
            redial,
            dismissEnded,
            // voicemail
            voicemailTemplates,
            fetchVoicemailTemplates,
            dropVoicemail,
            cancelVoicemailDrop,
            // missed calls
            fetchMissedCalls,
            markMissedCallsSeen,
            dismissSeenMissedCalls,
        }}>
            {children}
        </CallContext.Provider>
    );
};

export const useCall = () => useContext(CallContext);