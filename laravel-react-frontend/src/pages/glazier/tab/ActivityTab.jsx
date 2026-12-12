import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import StatusHandler from '../../../components/StatusHandler';
import moment from 'moment';

const NOTE_TYPES = [
    { label: 'General', icon: 'bi-chat-left-text', color: '#34497e', bg: 'rgba(52,73,126,.10)' },
    { label: 'Measurement', icon: 'bi-rulers', color: '#0b7285', bg: '#e3f6f9' },
    { label: 'Issue', icon: 'bi-exclamation-triangle', color: '#c62828', bg: '#fdecec' },
    { label: 'Follow-up', icon: 'bi-telephone-outbound', color: '#b36b00', bg: '#fff4e0' },
];
const typeOf = (label) => NOTE_TYPES.find((t) => t.label === label) || NOTE_TYPES[0];

const ActivityTab = ({ leadId }) => {
    const [noteText, setNoteText] = useState('');
    const [selectedType, setSelectedType] = useState('General');
    const [activityLogs, setActivityLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);

    const fetchLogs = useCallback(async () => {
        try {
            const res = await api.get(`/leads/${leadId}/activities`);
            setActivityLogs(Array.isArray(res.data) ? res.data : []);
            setError(null);
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }, [leadId]);

    useEffect(() => {
        if (leadId) fetchLogs();
        else setLoading(false);
    }, [leadId, fetchLogs]);

    const handleAddNote = async () => {
        if (!noteText.trim() || saving) return;
        setSaving(true);
        try {
            await api.post(`/leads/${leadId}/activities`, { content: noteText.trim(), type: selectedType });
            setNoteText('');
            notify.success('Note added');
            fetchLogs();
        } catch (err) {
            notify.error('Failed to add note');
        } finally {
            setSaving(false);
        }
    };

    const onKeyDown = (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            handleAddNote();
        }
    };

    return (
        <div className="at-wrap">
            {/* ---------- New note ---------- */}
            <section className="at-card">
                <div className="at-head">
                    <span className="at-head-icon"><i className="bi bi-journal-plus"></i></span>
                    <div>
                        <h3 className="at-title">Internal notes</h3>
                        <p className="at-sub">Only your team can see these</p>
                    </div>
                </div>

                <textarea
                    className="at-textarea"
                    rows="3"
                    placeholder="Write a note, measurement or issue…"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    onKeyDown={onKeyDown}
                />

                <div className="at-types" role="radiogroup" aria-label="Note type">
                    {NOTE_TYPES.map((t) => {
                        const active = selectedType === t.label;
                        return (
                            <button
                                key={t.label}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => setSelectedType(t.label)}
                                className={`at-type ${active ? 'active' : ''}`}
                                style={active ? { background: t.bg, color: t.color, borderColor: t.color } : undefined}
                            >
                                <i className={`bi ${t.icon}`}></i>
                                {t.label}
                            </button>
                        );
                    })}
                </div>

                <button type="button" className="at-post" onClick={handleAddNote} disabled={saving || !noteText.trim()}>
                    {saving ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-send-fill"></i>}
                    Post note
                </button>
            </section>

            {/* ---------- Timeline ---------- */}
            <div className="at-section-head">
                <h3 className="at-title">Activity</h3>
                <span className="at-count">{activityLogs.length}</span>
            </div>

            <StatusHandler loading={loading} error={error} data={activityLogs} loadingText="Loading notes">
                {activityLogs.length === 0 ? (
                    <div className="at-card at-empty">
                        <span className="at-empty-icon"><i className="bi bi-journal-x"></i></span>
                        <div className="at-empty-title">No notes yet</div>
                        <div className="at-sub">Notes you add will appear here.</div>
                    </div>
                ) : (
                    <div className="at-timeline">
                        {activityLogs.map((log) => {
                            const t = typeOf(log.type);
                            return (
                                <div key={log.id} className="at-item">
                                    <span className="at-dot" style={{ background: t.color }}>
                                        <i className={`bi ${t.icon}`}></i>
                                    </span>
                                    <div className="at-note">
                                        <div className="at-note-top">
                                            <span className="at-badge" style={{ background: t.bg, color: t.color }}>{log.type || 'General'}</span>
                                            <span className="at-time" title={moment(log.created_at).format('MMM DD, YYYY • hh:mm A')}>
                                                {moment(log.created_at).fromNow()}
                                            </span>
                                        </div>
                                        <p className="at-content">{log.content}</p>
                                        <div className="at-author">
                                            <span className="at-author-av"><i className="bi bi-person"></i></span>
                                            {log.user?.name || 'System'}
                                            <span className="at-dot-sep">•</span>
                                            {moment(log.created_at).format('MMM DD • hh:mm A')}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </StatusHandler>

            <style>{`
                .at-wrap { --at-navy: #34497e; --at-text: #2f3542; --at-muted: #8a94a6; --at-border: #eef1f5; color: var(--at-text); display: flex; flex-direction: column; gap: 14px; }
                .at-card { background: #fff; border: 1px solid var(--at-border); border-radius: 20px; padding: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.04); }
                .at-head { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
                .at-head-icon { width: 40px; height: 40px; border-radius: 12px; background: rgba(52,73,126,.10); color: var(--at-navy); display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0; }
                .at-title { font-size: .98rem; font-weight: 700; margin: 0; }
                .at-sub { font-size: .76rem; color: var(--at-muted); margin: 0; }

                .at-textarea { width: 100%; border: 1px solid #e5e9f0; border-radius: 14px; background: #f8fafc; padding: 12px 14px; font-size: .9rem; resize: vertical; outline: 0; color: var(--at-text); transition: border-color .15s ease, box-shadow .15s ease, background-color .15s ease; }
                .at-textarea:focus { border-color: var(--at-navy); background: #fff; box-shadow: 0 0 0 3px rgba(52,73,126,.10); }

                .at-types { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; margin: 12px 0; }
                .at-types::-webkit-scrollbar { display: none; }
                .at-type { flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 999px; border: 1px solid #e5e9f0; background: #fff; color: #6b7280; font-size: .78rem; font-weight: 600; white-space: nowrap; }

                .at-post { width: 100%; height: 46px; border: 0; border-radius: 13px; background: var(--at-navy); color: #fff; font-weight: 700; font-size: .9rem; display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 8px 18px rgba(52,73,126,.22); }
                .at-post:disabled { opacity: .5; box-shadow: none; }

                .at-section-head { display: flex; align-items: center; gap: 8px; padding: 0 2px; }
                .at-count { min-width: 24px; height: 22px; padding: 0 8px; border-radius: 999px; background: rgba(52,73,126,.10); color: var(--at-navy); font-size: .74rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }

                .at-timeline { position: relative; display: flex; flex-direction: column; gap: 12px; padding-left: 44px; }
                .at-timeline::before { content: ''; position: absolute; left: 16px; top: 8px; bottom: 8px; width: 2px; background: #e5e9f0; border-radius: 2px; }
                .at-item { position: relative; }
                .at-dot { position: absolute; left: -44px; top: 10px; width: 34px; height: 34px; border-radius: 11px; color: #fff; display: flex; align-items: center; justify-content: center; font-size: .85rem; box-shadow: 0 0 0 4px #f6f8fb; }
                .at-note { background: #fff; border: 1px solid var(--at-border); border-radius: 16px; padding: 12px 14px; }
                .at-note-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
                .at-badge { font-size: .66rem; font-weight: 700; padding: 3px 9px; border-radius: 999px; text-transform: uppercase; letter-spacing: .03em; }
                .at-time { font-size: .72rem; color: var(--at-muted); white-space: nowrap; }
                .at-content { font-size: .88rem; color: #374151; line-height: 1.55; margin: 0 0 8px; white-space: pre-line; word-break: break-word; }
                .at-author { display: flex; align-items: center; gap: 6px; font-size: .74rem; color: var(--at-muted); flex-wrap: wrap; }
                .at-author-av { width: 22px; height: 22px; border-radius: 50%; background: #f1f4f9; display: inline-flex; align-items: center; justify-content: center; font-size: .7rem; }
                .at-dot-sep { opacity: .5; }

                .at-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 28px 16px; }
                .at-empty-icon { width: 52px; height: 52px; border-radius: 16px; background: #f1f4f9; color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 10px; }
                .at-empty-title { font-weight: 700; }
            `}</style>
        </div>
    );
};

export default ActivityTab;