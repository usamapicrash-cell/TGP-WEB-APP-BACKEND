import React, { useState, useEffect } from 'react';
import api from '../../../../api/axios';
import { notify } from '../../../../utils/notifier';
import StatusHandler from '../../../../components/StatusHandler';
import moment from 'moment';
import { TabStyles, SectionCard, Pill, EmptyState, getInitials, NAVY } from '../../../../components/TabKit';

const NOTE_TYPES = [
    { name: 'General', icon: 'bi-chat-left-text', tone: 'neutral' },
    { name: 'Measurement', icon: 'bi-rulers', tone: 'info' },
    { name: 'Issue', icon: 'bi-exclamation-triangle', tone: 'danger' },
    { name: 'Follow-up', icon: 'bi-arrow-repeat', tone: 'warning' },
];

const toneFor = (type) => NOTE_TYPES.find((t) => t.name.toLowerCase() === String(type || '').toLowerCase())?.tone || 'neutral';

const ActivityTab = ({ leadId }) => {
    const [noteText, setNoteText] = useState("");
    const [selectedType, setSelectedType] = useState("General");
    const [activityLogs, setActivityLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);

    const fetchLogs = async () => {
        try {
            const res = await api.get(`/leads/${leadId}/activities`);
            setActivityLogs(res.data);
            setError(null);
        } catch (err) {
            console.error("Error fetching logs", err);
            setError(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (leadId) fetchLogs();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [leadId]);

    const handleAddNote = async () => {
        if (!noteText.trim()) return;
        setSaving(true);
        try {
            await api.post(`/leads/${leadId}/activities`, {
                content: noteText,
                type: selectedType
            });
            setNoteText("");
            notify.success("Note added!");
            fetchLogs();

        } catch (err) {
            notify.error("Failed to add note");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="d-flex flex-column gap-3 animate__animated animate__fadeIn">
            <TabStyles />
            <style>{`
                .nt-input {
                    width: 100%; border: 1.5px solid #e5e9f0; background: #f8fafc; border-radius: 12px; padding: 12px 14px;
                    font-size: .88rem; color: #334155; resize: vertical; outline: 0; transition: border-color .15s ease, background-color .15s ease, box-shadow .15s ease;
                }
                .nt-input:focus { border-color: ${NAVY}; background: #fff; box-shadow: 0 0 0 3px rgba(43,58,103,.08); }
                .nt-type {
                    height: 32px; padding: 0 12px; border-radius: 999px; border: 1px solid #e5e9f0; background: #fff; color: #64748b;
                    display: inline-flex; align-items: center; gap: 6px; font-size: .76rem; font-weight: 600; cursor: pointer; transition: all .15s ease;
                }
                .nt-type:hover { border-color: #cbd5e1; color: #334155; }
                .nt-type.active { background: ${NAVY}; border-color: ${NAVY}; color: #fff; }
                .nt-line { position: relative; padding-left: 26px; }
                .nt-line::before { content: ''; position: absolute; left: 16px; top: 38px; bottom: -18px; width: 2px; background: #eef1f5; }
                .nt-entry:last-child .nt-line::before, .nt-entry:last-child.nt-line::before { display: none; }
            `}</style>

            {/* Composer */}
            <SectionCard icon="bi-journal-text" title="Internal Notes" subtitle="Only your team can see these notes">
                <textarea
                    className="nt-input"
                    rows="4"
                    placeholder="Add a new observation..."
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                ></textarea>

                <div className="d-flex flex-column flex-md-row justify-content-between align-items-stretch align-items-md-center gap-3 mt-3">
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        {NOTE_TYPES.map((type) => (
                            <button
                                key={type.name}
                                type="button"
                                onClick={() => setSelectedType(type.name)}
                                className={`nt-type ${selectedType === type.name ? 'active' : ''}`}
                            >
                                <i className={`bi ${type.icon}`}></i> {type.name}
                            </button>
                        ))}
                    </div>

                    <button
                        type="button"
                        className="tk-btn tk-btn-primary align-self-end align-self-md-auto"
                        onClick={handleAddNote}
                        disabled={saving || !noteText.trim()}
                        style={{ minWidth: '130px' }}
                    >
                        {saving ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-plus-lg"></i>}
                        {saving ? 'Saving...' : 'Add Note'}
                    </button>
                </div>
            </SectionCard>

            {/* Timeline */}
            <SectionCard icon="bi-clock-history" title="Activity" subtitle={`${activityLogs.length} ${activityLogs.length === 1 ? 'note' : 'notes'}`}>
                <StatusHandler loading={loading} error={error} data={activityLogs} loadingText="Loading Notes">
                    {activityLogs.length === 0 ? (
                        <EmptyState icon="bi-journal" title="No notes yet" text="No activities logged yet." />
                    ) : (
                        <div className="d-flex flex-column gap-3">
                            {activityLogs.map((log) => (
                                <div key={log.id} className="d-flex gap-3">
                                    <span className="tk-avatar">{getInitials(log.user?.name || 'System')}</span>
                                    <div className="flex-grow-1" style={{ minWidth: 0 }}>
                                        <div className="d-flex align-items-center flex-wrap gap-2 mb-2">
                                            <span className="fw-bold text-dark" style={{ fontSize: '.85rem' }}>{log.user?.name || 'System'}</span>
                                            <Pill tone={toneFor(log.type)}>{log.type}</Pill>
                                            <span className="text-muted" style={{ fontSize: '.74rem' }}>
                                                {moment(log.created_at).format('MMM DD, YYYY - hh:mm A')}
                                            </span>
                                        </div>
                                        <div className="tk-tile" style={{ padding: '12px 14px', fontSize: '.85rem', color: '#475569', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
                                            {log.content}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </StatusHandler>
            </SectionCard>
        </div>
    );
};

export default ActivityTab;