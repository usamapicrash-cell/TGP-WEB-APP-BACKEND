import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import StatusHandler from '../../../components/StatusHandler';

// pick an icon/colour from the action text
const actionStyle = (action = '') => {
    const a = action.toLowerCase();
    if (a.includes('cancel') || a.includes('delete')) return { icon: 'bi-x-circle-fill', color: '#c62828', bg: '#fdecec' };
    if (a.includes('complete') || a.includes('converted')) return { icon: 'bi-check-circle-fill', color: '#1f8a4c', bg: '#e7f6ec' };
    if (a.includes('site visit') || a.includes('appointment')) return { icon: 'bi-calendar-event-fill', color: '#0b7285', bg: '#e3f6f9' };
    if (a.includes('assign') || a.includes('glazier')) return { icon: 'bi-person-check-fill', color: '#6d28d9', bg: '#f1ebff' };
    if (a.includes('payment') || a.includes('invoice')) return { icon: 'bi-credit-card-fill', color: '#b36b00', bg: '#fff4e0' };
    return { icon: 'bi-lightning-charge-fill', color: '#34497e', bg: 'rgba(52,73,126,.10)' };
};

const formatDateTime = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleString('en-US', {
        month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
    });
};

const History = ({ leadId }) => {
    const [lead, setLead] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchHistory = async () => {
            setLoading(true);
            try {
                const response = await api.get(`/lead/${leadId}`);
                setLead(response.data);
            } catch (err) {
                console.error('Error fetching history:', err);
                setError(err);
            } finally {
                setLoading(false);
            }
        };
        if (leadId) fetchHistory();
        else setLoading(false);
    }, [leadId]);

    const activities = lead?.gjob?.activities || [];

    return (
        <StatusHandler loading={loading} error={error} data={lead} loadingText="Loading history...">
            <section className="hs-card">
                <div className="hs-head">
                    <span className="hs-head-icon"><i className="bi bi-clock-history"></i></span>
                    <div>
                        <h3 className="hs-title">Audit trail</h3>
                        <p className="hs-sub">{activities.length} {activities.length === 1 ? 'event' : 'events'} recorded</p>
                    </div>
                </div>

                {activities.length > 0 ? (
                    <div className="hs-timeline">
                        {activities.map((item, idx) => {
                            const s = actionStyle(item.action);
                            return (
                                <div key={item.id || idx} className={`hs-item ${idx === 0 ? 'latest' : ''}`}>
                                    <span className="hs-dot" style={{ background: s.bg, color: s.color }}>
                                        <i className={`bi ${s.icon}`}></i>
                                    </span>
                                    <div className="hs-body">
                                        <div className="hs-action">
                                            {item.action}
                                            {idx === 0 && <span className="hs-latest">Latest</span>}
                                        </div>
                                        {item.description && <div className="hs-desc">{item.description}</div>}
                                        <div className="hs-meta">
                                            <i className="bi bi-clock"></i> {formatDateTime(item.created_at)}
                                            <span className="hs-sep">•</span>
                                            <i className="bi bi-person"></i> {item.user?.name || 'System'}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="hs-empty">
                        <span className="hs-empty-icon"><i className="bi bi-hourglass"></i></span>
                        <div className="hs-empty-title">No history yet</div>
                        <div className="hs-sub">Changes to this job will be listed here.</div>
                    </div>
                )}
            </section>

            <style>{`
                .hs-card { --hs-navy: #34497e; --hs-text: #2f3542; --hs-muted: #8a94a6; --hs-border: #eef1f5; color: var(--hs-text); background: #fff; border: 1px solid var(--hs-border); border-radius: 20px; padding: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.04); }
                .hs-head { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
                .hs-head-icon { width: 40px; height: 40px; border-radius: 12px; background: rgba(52,73,126,.10); color: var(--hs-navy); display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0; }
                .hs-title { font-size: .98rem; font-weight: 700; margin: 0; }
                .hs-sub { font-size: .76rem; color: var(--hs-muted); margin: 0; }

                .hs-timeline { position: relative; display: flex; flex-direction: column; }
                .hs-timeline::before { content: ''; position: absolute; left: 17px; top: 10px; bottom: 10px; border-left: 2px dashed #e2e7ef; }
                .hs-item { position: relative; display: flex; gap: 12px; padding-bottom: 16px; }
                .hs-item:last-child { padding-bottom: 0; }
                .hs-dot { position: relative; z-index: 1; width: 36px; height: 36px; border-radius: 12px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: .9rem; box-shadow: 0 0 0 4px #fff; }
                .hs-body { flex: 1; min-width: 0; padding: 10px 12px; border-radius: 14px; background: #f8fafc; }
                .hs-item.latest .hs-body { background: #fff; border: 1px solid #dfe5ee; box-shadow: 0 4px 12px rgba(16,24,40,.05); }
                .hs-action { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: .88rem; font-weight: 700; }
                .hs-latest { font-size: .62rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; padding: 2px 8px; border-radius: 999px; background: var(--hs-navy); color: #fff; }
                .hs-desc { font-size: .82rem; color: #5b6575; line-height: 1.5; margin-top: 3px; word-break: break-word; }
                .hs-meta { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: .72rem; color: var(--hs-muted); margin-top: 6px; }
                .hs-sep { opacity: .5; margin: 0 2px; }

                .hs-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 24px 12px; }
                .hs-empty-icon { width: 52px; height: 52px; border-radius: 16px; background: #f1f4f9; color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 10px; }
                .hs-empty-title { font-weight: 700; }
            `}</style>
        </StatusHandler>
    );
};

export default History;