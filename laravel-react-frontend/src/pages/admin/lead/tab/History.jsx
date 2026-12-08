import React, { useState, useEffect } from 'react';
import api from '../../../../api/axios';
import StatusHandler from '../../../../components/StatusHandler';
import { TabStyles, SectionCard, EmptyState, NAVY } from '../../../../components/TabKit';

const History = ({ leadId }) => {
    const [lead, setLead] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchHistory = async () => {
            setLoading(true);
            try {
                // Fetch the lead with history/activities
                const response = await api.get(`/leads/${leadId}`);
                setLead(response.data);
            } catch (err) {
                console.error("Error fetching history:", err);
                setError(err);
            } finally {
                setLoading(false);
            }
        };

        if (leadId) fetchHistory();
    }, [leadId]);

    // Access activities from the nested relationship using Optional Chaining
    const activities = lead?.gjob?.activities || [];

    const formatDateTime = (dateString) => {
        if (!dateString) return 'N/A';
        return new Date(dateString).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });
    };

    return (
        <div className="animate__animated animate__fadeIn">
            <TabStyles />
            <style>{`
                .hs-list { position: relative; padding-left: 34px; }
                .hs-list::before { content: ''; position: absolute; left: 11px; top: 8px; bottom: 8px; width: 2px; background: repeating-linear-gradient(to bottom, #dfe5ee 0 5px, transparent 5px 10px); }
                .hs-item { position: relative; padding-bottom: 22px; }
                .hs-item:last-child { padding-bottom: 0; }
                .hs-dot {
                    position: absolute; left: -34px; top: 0; width: 24px; height: 24px; border-radius: 50%;
                    display: flex; align-items: center; justify-content: center; font-size: .6rem;
                    background: #fff; border: 2px solid #cfd7e4; color: #94a3b8;
                }
                .hs-item.latest .hs-dot { border-color: ${NAVY}; background: ${NAVY}; color: #fff; box-shadow: 0 0 0 4px rgba(43,58,103,.12); }
                .hs-action { font-weight: 700; font-size: .88rem; color: #475569; }
                .hs-item.latest .hs-action { color: #1e293b; }
                .hs-desc { margin-top: 6px; padding: 8px 12px; border-radius: 10px; background: #f8fafc; border: 1px solid #eef1f5; color: #64748b; font-size: .8rem; }
                .hs-meta { margin-top: 6px; font-size: .74rem; color: #94a3b8; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
                .hs-meta strong { color: ${NAVY}; font-weight: 600; }
            `}</style>

            <StatusHandler loading={loading} error={error} data={lead} loadingText="Loading History...">
                <SectionCard
                    icon="bi-clock-history"
                    title="Audit Trail"
                    subtitle={`${activities.length} ${activities.length === 1 ? 'event' : 'events'} recorded`}
                >
                    {activities.length > 0 ? (
                        <div className="hs-list">
                            {activities.map((item, idx) => (
                                <div key={item.id || idx} className={`hs-item ${idx === 0 ? 'latest' : ''}`}>
                                    <span className="hs-dot"><i className={`bi ${idx === 0 ? 'bi-lightning-charge-fill' : 'bi-circle-fill'}`}></i></span>

                                    {/* Event Title (Action) */}
                                    <div className="hs-action">{item.action}</div>

                                    {/* Description */}
                                    {item.description && <div className="hs-desc">{item.description}</div>}

                                    {/* Meta Info */}
                                    <div className="hs-meta">
                                        <i className="bi bi-clock"></i> {formatDateTime(item.created_at)}
                                        <span>•</span>
                                        <span>By <strong>{item.user?.name || 'System'}</strong></span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <EmptyState icon="bi-clock-history" title="No history yet" text="No history records found." />
                    )}
                </SectionCard>
            </StatusHandler>
        </div>
    );
};

export default History;