import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import NexmoClient from 'nexmo-client';
import api from '../api/axios';
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

window.Pusher = Pusher;

const CallContext = createContext();

/*
 * callState.status:
 *   idle      -> koi call nahi
 *   calling   -> outbound shuru ho rahi hai
 *   ringing   -> outbound: client ka phone baj raha hai
 *   incoming  -> inbound: portal par ring ho rahi hai
 *   active    -> baat chal rahi hai
 *   ended     -> outbound call bina answer khatam hui (client ne cut/decline kiya / no answer)
 *                -> widget "Leave Voicemail / Call Again" dikhata hai
 */
const IDLE_STATE = {
    status: 'idle',
    direction: null,        // 'inbound' | 'outbound'
    phoneNumber: null,
    clientName: null,
    isMuted: false,
    answered: false,        // sach much connect hui ya nahi
    endReason: null,        // 'Call declined' | 'No answer' | 'Call ended'
    vmStatus: null,         // null | 'sending' | 'sent' | 'error'
};

const ENDED_PANEL_TIMEOUT_MS = 60000;

export const CallProvider = ({ children }) => {
    const [callState, setCallState] = useState(IDLE_STATE);
    const [showCallWidget, setShowCallWidget] = useState(false);
    const [missedCalls, setMissedCalls] = useState([]);
    const [unreadMissedCount, setUnreadMissedCount] = useState(0);

    const nexmoClientRef = useRef(null);
    const voiceAppRef = useRef(null);
    const activeCallRef = useRef(null);
    const activeConversationUuidRef = useRef(null);
    const isCleaningUpRef = useRef(false);
    const incomingTimeoutRef = useRef(null);
    const endedTimeoutRef = useRef(null);
    const echoInstanceRef = useRef(null);
    const remoteAudioRef = useRef(null);
    const isMountedRef = useRef(true);
    const isOutboundCallActiveRef = useRef(false);
    const vmDropRef = useRef(false);        // live voicemail drop chal raha hai (call transfer hoke khatam hogi)
    const vmEndTimerRef = useRef(null);
    const vmArmIdRef = useRef(null);        // armed voicemail drop (beep ka intezar) ki id
    const vmAbortRef = useRef(null);
    const currentUserIdRef = useRef(null);
    const initStartedRef = useRef(false);

    // State ke mirror refs (event handlers ek hi baar bind hote hain, isliye stale state se bachne ke liye)
    const callStatusRef = useRef('idle');
    const callDirectionRef = useRef(null);
    const phoneNumberRef = useRef(null);
    const clientNameRef = useRef(null);
    const answeredRef = useRef(false);

    // ------------------------------------------------------------------
    // State helpers (state + ref hamesha sath sath update hon)
    // ------------------------------------------------------------------
    const setCall = (next) => {
        callStatusRef.current = next.status;
        callDirectionRef.current = next.direction ?? null;
        phoneNumberRef.current = next.phoneNumber ?? null;
        clientNameRef.current = next.clientName ?? null;
        answeredRef.current = !!next.answered;
        setCallState(next);
    };

    // Sirf tab patch karo jab call live ho (idle / ended par nahi)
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

    const clearIncomingTimer = () => {
        if (incomingTimeoutRef.current) {
            clearTimeout(incomingTimeoutRef.current);
            incomingTimeoutRef.current = null;
        }
    };

    const clearEndedTimer = () => {
        if (endedTimeoutRef.current) {
            clearTimeout(endedTimeoutRef.current);
            endedTimeoutRef.current = null;
        }
    };

    const safeString = (val, fallback = '') => {
        if (!val) return fallback;
        if (typeof val === 'string') return val;
        if (typeof val === 'number') return String(val);
        if (typeof val === 'object') {
            return val.number || val.display_name || val.name || val.id || fallback;
        }
        return fallback;
    };

    // ------------------------------------------------------------------
    // Missed calls (top bar)
    // ------------------------------------------------------------------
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
            // List abhi dikhti rahe (New badge hat jaye), dropdown band hote hi dismissSeenMissedCalls() hata dega
            setMissedCalls(prev => prev.map(c => ({ ...c, is_seen: true })));
        } catch (e) { /* ignore */ }
    };

    // Dropdown band hone par: dekhi hui missed calls top bar se hat jati hain (history Dialer me rehti hai)
    const dismissSeenMissedCalls = () => {
        setMissedCalls(prev => prev.filter(c => !c.is_seen));
    };

    useEffect(() => {
        fetchMissedCalls();
        // Voicemail recording call khatam hone ke baad aati hai, is liye halka sa polling
        const poll = setInterval(fetchMissedCalls, 30000);
        return () => clearInterval(poll);
    }, []);

    useEffect(() => {
        api.get('/user')
            .then(res => { currentUserIdRef.current = res.data?.id ?? null; })
            .catch(() => {});
    }, []);

    // ------------------------------------------------------------------
    // Cleanup
    // ------------------------------------------------------------------
    const endReasonText = (reason = '') => {
        const r = reason.toLowerCase();
        if (/reject|declin|busy/.test(r)) return 'Call declined';
        if (/no.answer|unanswered|timeout|expired/.test(r)) return 'No answer';
        return 'Call ended';
    };

    const cleanUpCallState = async (reason = 'Unknown', options = {}) => {
        const { skipBackendHangup = false, skipSdk = false } = options;

        if (isCleaningUpRef.current) {
            console.log(`[Call Cleanup Skipped - Already Running] -> ${reason}`);
            return;
        }
        // Pehle hi idle / ended ho chuka hai (late Pusher/SDK events) -> kuch nahi karna
        if (callStatusRef.current === 'idle' || callStatusRef.current === 'ended') {
            return;
        }

        isCleaningUpRef.current = true;
        clearIncomingTimer();
        console.log(`[Call Cleanup] -> ${reason} | skipBackendHangup: ${skipBackendHangup}`);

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
        const phone = phoneNumberRef.current || null;
        const name = clientNameRef.current || null;

        const wasVmDrop = vmDropRef.current;
        console.log(`[Call Cleanup] vmDrop=${wasVmDrop} reason=${reason}`);
        vmDropRef.current = false;
        if (vmEndTimerRef.current) { clearTimeout(vmEndTimerRef.current); vmEndTimerRef.current = null; }

        activeCallRef.current = null;
        activeConversationUuidRef.current = null;
        isOutboundCallActiveRef.current = false;

        if (remoteAudioRef.current) {
            try {
                remoteAudioRef.current.pause();
                remoteAudioRef.current.srcObject = null;
            } catch (e) {
                console.warn('Audio element cleanup warning:', e);
            }
        }

        // Outbound call bina answer ke khatam hui (client ne cut kiya / no answer) -> "ended" panel
        const showEndedPanel =
            wasOutbound && !wasAnswered && !userInitiated && !!phone && reason !== 'Server call fail';

        if (isMountedRef.current) {
            if (wasVmDrop && !!phone) {
                // Voicemail drop ke baad call transfer hoke khatam hoti hai -> popup band mat karo, result dikhao
                clearEndedTimer();
                setShowCallWidget(true);
                setCall({
                    ...IDLE_STATE,
                    status: 'ended',
                    direction: 'outbound',
                    phoneNumber: phone,
                    clientName: name,
                    endReason: 'Voicemail left',
                    vmStatus: 'sent',
                });
                endedTimeoutRef.current = setTimeout(() => dismissEnded(), ENDED_PANEL_TIMEOUT_MS); // user khud Close karega (ya 60s)
            } else if (showEndedPanel) {
                clearEndedTimer();
                setShowCallWidget(true);
                setCall({
                    ...IDLE_STATE,
                    status: 'ended',
                    direction: 'outbound',
                    phoneNumber: phone,
                    clientName: name,
                    endReason: endReasonText(reason),
                });
                endedTimeoutRef.current = setTimeout(() => dismissEnded(), ENDED_PANEL_TIMEOUT_MS);
            } else {
                setShowCallWidget(false);
                setCall(IDLE_STATE);
            }
        }

        const terminationTasks = [];

        // SDK side: sirf tab jab user ne khud button dabaya ho
        if (call && userInitiated && !skipSdk) {
            terminationTasks.push(
                (async () => {
                    try {
                        if (!wasOutbound && !wasAnswered) {
                            // Incoming call DECLINE: sirf reject(). hangUp() nahi — warna client ki line
                            // khaali (blank) reh jati thi aur voicemail start nahi hota tha.
                            if (typeof call.reject === 'function') await call.reject();
                        } else if (typeof call.hangUp === 'function') {
                            await call.hangUp();
                        } else if (typeof call.hangup === 'function') {
                            await call.hangup();
                        }
                    } catch (err) {
                        console.warn('Vonage SDK reject/hangup failed:', err);
                    }
                })()
            );
        }

        if (!skipBackendHangup && (callUuid || conversationUuid || phone)) {
            terminationTasks.push(
                api.post('/communications/call-end', {
                    phone,
                    call_uuid: callUuid,
                    conversation_uuid: conversationUuid,
                    was_outbound: wasOutbound,
                }).catch(err => {
                    console.warn('Backend call-end request failed:', err);
                })
            );
        }

        try {
            await Promise.allSettled(terminationTasks);
            setTimeout(() => fetchMissedCalls(), 1500);
            // Voicemail recording baad me aati hai — thori der baad dobara refresh
            setTimeout(() => fetchMissedCalls(), 15000);
        } finally {
            isCleaningUpRef.current = false;
        }
    };

    const dismissEnded = () => {
        clearEndedTimer();
        if (callStatusRef.current !== 'ended') return;
        setShowCallWidget(false);
        setCall(IDLE_STATE);
    };

    // ------------------------------------------------------------------
    // Audio
    // ------------------------------------------------------------------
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

    const classifyStatus = (rawStatus) => {
        const s = (rawStatus || '').toLowerCase().trim();

        const ringingSet = ['ringing', 'ring'];
        const activeSet = ['answered', 'connected', 'active', 'joined'];
        const terminalSet = [
            'busy', 'remote_busy', 'completed', 'cancelled', 'canceled',
            'failed', 'rejected', 'timeout', 'no-answer', 'no_answer',
            'unanswered', 'hangup', 'hung-up', 'hung_up', 'declined',
            'left', 'expired',
        ];

        if (terminalSet.includes(s)) return 'terminal';
        if (activeSet.includes(s)) return 'active';
        if (ringingSet.includes(s)) return 'ringing';
        return 'unknown';
    };

    // ------------------------------------------------------------------
    // PUSHER REALTIME LISTENERS
    // ------------------------------------------------------------------
    useEffect(() => {
        isMountedRef.current = true;

        const audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        remoteAudioRef.current = audioEl;
        document.body.appendChild(audioEl);

        try {
            const pusherKey = '355c9972a93b7b6dc813';
            const pusherCluster = 'ap2';

            if (!echoInstanceRef.current) {
                echoInstanceRef.current = new Echo({
                    broadcaster: 'pusher',
                    key: pusherKey,
                    cluster: pusherCluster,
                    forceTLS: true,
                    disableStats: true,
                });
            }

            const channel = echoInstanceRef.current.channel('vonage-calls');

            const handleCallStatusUpdate = (payload) => {
                if (!isMountedRef.current) return;

                const rawStatus = (payload?.status || '').toLowerCase().trim();
                const direction = (payload?.direction || '').toLowerCase().trim();
                const eventConv = payload?.conversation_uuid || payload?.conversationUuid || null;
                const currentConv = activeConversationUuidRef.current;

                console.log(`[Pusher] status: "${rawStatus}" | direction: "${direction}"`, payload);

                // Kisi doosri call ka event hai -> ignore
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
                echoInstanceRef.current.leaveChannel('vonage-calls');
            }
        };
    }, []);

    // ------------------------------------------------------------------
    // SDK call events
    // ------------------------------------------------------------------
    const bindDirectCallEvents = (call) => {
        if (!call || typeof call.on !== 'function') return;

        // Remote side ne khatam ki: outbound par backend ko batana hai (log ended), inbound par nahi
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
                    // 'joined' sirf app member ka join hota hai — outbound me iska matlab "client ne utha li" nahi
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

    // ------------------------------------------------------------------
    // VONAGE CLIENT INITIALIZATION
    // ------------------------------------------------------------------
    useEffect(() => {
        if (initStartedRef.current) return;
        initStartedRef.current = true;

        const initVonageClient = async () => {
            try {
                const response = await api.get('/communications/voice-token');
                if (!response.data?.token || !isMountedRef.current) return;

                const nexmo = new NexmoClient({ debug: false });
                nexmoClientRef.current = nexmo;

                const clientApp = await nexmo.createSession(response.data.token);
                voiceAppRef.current = clientApp;

                const handleIncomingCall = (member, call) => {
                    if (isOutboundCallActiveRef.current) {
                        console.log('[Vonage SDK] Ignored inbound leg (Outbound is active)');
                        return;
                    }
                    // Pehle se koi incoming/active call chal rahi ho to dobara trigger na karo
                    if (callStatusRef.current === 'incoming' || callStatusRef.current === 'active') {
                        return;
                    }

                    const callObj = call || member;
                    activeCallRef.current = callObj;
                    if (callObj?.conversation?.id || callObj?.conversation_uuid) {
                        activeConversationUuidRef.current = callObj.conversation?.id || callObj.conversation_uuid;
                    }

                    const rawFrom = callObj?.from || callObj?.user?.name;
                    const parsedNumber = safeString(rawFrom, 'Incoming Call');

                    clearEndedTimer();
                    setCall({
                        ...IDLE_STATE,
                        status: 'incoming',
                        direction: 'inbound',
                        phoneNumber: parsedNumber,
                        clientName: parsedNumber,
                    });
                    setShowCallWidget(true);
                    bindDirectCallEvents(callObj);

                    // 21s baad portal UI reset (backend par 20s ringTimeout ke baad voicemail start ho chuka hota hai)
                    clearIncomingTimer();
                    incomingTimeoutRef.current = setTimeout(() => {
                        cleanUpCallState('20s incoming ring timeout -> transferred to voicemail', {
                            skipBackendHangup: true,
                            skipSdk: true,
                        });
                    }, 21000);

                    api.get('/communications/lookup-caller', { params: { phone: parsedNumber } })
                        .then(res => {
                            if (res.data?.client_name && isMountedRef.current) {
                                patchCall({ clientName: res.data.client_name });
                            }
                        })
                        .catch(() => {});
                };

                clientApp.on('member:call', handleIncomingCall);
                clientApp.on('call:incoming', handleIncomingCall);
            } catch (error) {
                console.error('Vonage WebRTC Init Failed:', error);
                initStartedRef.current = false;
            }
        };

        initVonageClient();
    }, []);

    // ------------------------------------------------------------------
    // Actions
    // ------------------------------------------------------------------
    const makeCall = async (phoneNumber, clientName) => {
        if (!voiceAppRef.current || !phoneNumber) return;
        if (callStatusRef.current !== 'idle' && callStatusRef.current !== 'ended') return;

        try {
            await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (err) {
            alert('Microphone permission required!');
            return;
        }

        let formattedNumber = safeString(phoneNumber).replace(/\D/g, '');
        // 10-digit US/CA number par country code 1 lagao (503xxxxxxx warna El Salvador +503 ban jata hai)
        if (formattedNumber.length === 10) formattedNumber = `1${formattedNumber}`;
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

        // Naam nahi diya gaya to lead se dhoondo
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
        if (activeCallRef.current && callStatusRef.current === 'incoming') {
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
        }
    };

    // Active call ya outbound ring khatam karna
    const endCall = () => {
        console.log('[User Clicked End Call]');
        cleanUpCallState('User clicked end call button', { skipBackendHangup: false });
    };

    // Incoming call decline: client voicemail par chala jata hai
    const declineCall = () => {
        console.log('[User Declined Incoming Call]');
        cleanUpCallState('User declined incoming call', { skipBackendHangup: false });
    };

    /**
     * Voicemail drop:
     *  - status 'active' + outbound : live call par message play (client ya uska carrier-voicemail utha chuka)
     *  - status 'ended'             : client ne cut kar diya tha -> naya call bana kar message play (best effort)
     */
    const dropVoicemail = async (customMessage = null) => {
        const status = callStatusRef.current;
        if (callDirectionRef.current !== 'outbound') return;
        if (status !== 'active' && status !== 'ended') return;

        setCallState(prev => ({ ...prev, vmStatus: 'sending' }));

        try {
            if (status === 'active') {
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
                // Message poora chalne do, phir call kaato (pehle 1.5s me hi kat jata tha)
                const waitMs = ((res.data?.estimated_seconds ?? 15) + 4) * 1000;
                if (vmEndTimerRef.current) clearTimeout(vmEndTimerRef.current);
                vmEndTimerRef.current = setTimeout(() => { vmEndTimerRef.current = null; endCall(); }, waitMs);
            } else {
                const phone = phoneNumberRef.current;
                if (!phone) return;
                await api.post('/communications/drop-voicemail', {
                    phone,
                    message: customMessage,
                });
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
        }
    };

    // Beep ka intezar kar rahe voicemail drop ko cancel karo (taake aap khud bol sakein)
    const cancelVoicemailDrop = async () => {
        const armId = vmArmIdRef.current;
        vmDropRef.current = false;
        setCallState(prev => ({ ...prev, vmStatus: null }));
        if (!armId) return;
        try { await api.post('/communications/drop-voicemail/cancel', { arm_id: armId }); } catch (e) { /* ignore */ }
        if (vmAbortRef.current) { try { vmAbortRef.current.abort(); } catch (e) { /* ignore */ } }
    };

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
        if (activeCallRef.current && callStatusRef.current === 'active') {
            try {
                if (callState.isMuted) activeCallRef.current.unmute();
                else activeCallRef.current.mute();
                setCallState(prev => ({ ...prev, isMuted: !prev.isMuted }));
            } catch (e) {
                console.error('Mute error:', e);
            }
        }
    };

    return (
        <CallContext.Provider value={{
            callState,
            showCallWidget,
            setShowCallWidget,
            makeCall,
            answerCall,
            declineCall,
            endCall,
            toggleMute,
            dropVoicemail,
            cancelVoicemailDrop,
            dismissEnded,
            redial,
            missedCalls,
            unreadMissedCount,
            fetchMissedCalls,
            markMissedCallsSeen,
            dismissSeenMissedCalls,
        }}>
            {children}
        </CallContext.Provider>
    );
};

export const useCall = () => useContext(CallContext);