// src/components/VoicemailPlayer.jsx
import React, { useState, useEffect } from 'react';
import api from '../api/axios';

/**
 * Voicemail audio player.
 * Vonage recording URL ko JWT chahiye hota hai, is liye audio backend proxy
 * (/communications/call-logs/:id/voicemail) se blob ki shakal me load hoti hai.
 *
 * Usage:
 *   {(log.has_voicemail || log.voicemail_url) && <VoicemailPlayer logId={log.id} duration={log.voicemail_duration} />}
 */
const VoicemailPlayer = ({ logId, duration = null, autoPlay = true, fullWidth = false }) => {
    const [audioUrl, setAudioUrl] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);

    useEffect(() => {
        return () => {
            if (audioUrl) URL.revokeObjectURL(audioUrl);
        };
    }, [audioUrl]);

    const handleLoad = async (e) => {
        e?.stopPropagation();
        if (audioUrl || loading) return;
        setLoading(true);
        setError(false);
        try {
            const res = await api.get(`/communications/call-logs/${logId}/voicemail`, {
                responseType: 'blob',
            });
            const blob = new Blob([res.data], { type: 'audio/mpeg' });
            setAudioUrl(URL.createObjectURL(blob));
        } catch (err) {
            console.error('Voicemail audio load error:', err);
            setError(true);
        } finally {
            setLoading(false);
        }
    };

    const fmt = (s) => {
        if (!s && s !== 0) return '';
        const m = Math.floor(s / 60);
        const sec = String(s % 60).padStart(2, '0');
        return `${m}:${sec}`;
    };

    if (audioUrl) {
        return (
            <audio
                controls
                autoPlay={autoPlay}
                src={audioUrl}
                onClick={(e) => e.stopPropagation()}
                style={{ height: '32px', width: fullWidth ? '100%' : '260px', maxWidth: '100%' }}
            />
        );
    }

    return (
        <div className="d-flex align-items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button
                type="button"
                className="btn btn-sm rounded-pill px-3 py-1 d-inline-flex align-items-center gap-1"
                style={{
                    backgroundColor: '#f3e8ff',
                    color: '#7c3aed',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    border: 'none',
                }}
                onClick={handleLoad}
                disabled={loading}
                title="Play voicemail"
            >
                {loading ? (
                    <>
                        <span className="spinner-border spinner-border-sm" style={{ width: '11px', height: '11px' }} />
                        Loading...
                    </>
                ) : (
                    <>
                        <i className="bi bi-play-circle-fill"></i>
                        Voicemail{duration ? ` · ${fmt(duration)}` : ''}
                    </>
                )}
            </button>
            {error && (
                <span className="text-danger" style={{ fontSize: '0.68rem' }}>
                    Could not load audio
                </span>
            )}
        </div>
    );
};

export default VoicemailPlayer;