import React, { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../../../api/axios';
import SiteVisitModal from '../../admin/modal/SiteVisitModal';
import { toast } from 'react-hot-toast';

const formatTime12h = (timeString) => {
    if (!timeString) return '';
    const [hours, minutes] = String(timeString).split(':');
    let h = parseInt(hours, 10);
    if (Number.isNaN(h)) return timeString;
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${minutes} ${ampm}`;
};

const statusStyle = (status) => {
    switch ((status || '').toLowerCase()) {
        case 'completed': return { bg: '#e7f6ec', color: '#1f8a4c' };
        case 'pending': return { bg: '#fff4e0', color: '#b36b00' };
        case 'cancelled': return { bg: '#fdecec', color: '#c62828' };
        default: return { bg: 'rgba(52,73,126,.10)', color: '#34497e' };
    }
};

const visitDate = (v) => {
    const d = new Date(`${v.date}T${v.time || '00:00'}`);
    return Number.isNaN(d.getTime()) ? new Date(v.date) : d;
};

const SiteVisitsTab = ({ leadId }) => {
    const [showModal, setShowModal] = useState(false);
    const [selectedVisit, setSelectedVisit] = useState(null);
    const [visits, setVisits] = useState([]);
    const [loading, setLoading] = useState(true);
    const [deletingId, setDeletingId] = useState(null);

    const fetchVisits = useCallback(async () => {
        if (!leadId) { setLoading(false); return; }
        try {
            setLoading(true);
            const response = await api.get(`/appointments/lead/${leadId}`);
            setVisits(Array.isArray(response.data) ? response.data : []);
        } catch (error) {
            console.error('Error fetching visits:', error);
            toast.error('Failed to load site visits');
        } finally {
            setLoading(false);
        }
    }, [leadId]);

    useEffect(() => { fetchVisits(); }, [fetchVisits]);

    const handleDelete = async (visit) => {
        if (!window.confirm(`Delete "${visit.title || 'this visit'}"? The client will get a cancellation SMS.`)) return;
        setDeletingId(visit.id);
        try {
            await api.delete(`/appointments/${visit.id}`);
            toast.success('Visit deleted');
            fetchVisits();
        } catch (error) {
            toast.error('Failed to delete visit');
        } finally {
            setDeletingId(null);
        }
    };

    // upcoming (soonest first) then past (latest first)
    const groups = useMemo(() => {
        const now = new Date();
        const upcoming = [];
        const past = [];
        visits.forEach((v) => (visitDate(v) >= now ? upcoming : past).push(v));
        upcoming.sort((a, b) => visitDate(a) - visitDate(b));
        past.sort((a, b) => visitDate(b) - visitDate(a));
        return [
            { key: 'upcoming', title: 'Upcoming', items: upcoming },
            { key: 'past', title: 'Past', items: past },
        ].filter((g) => g.items.length);
    }, [visits]);

    const openNew = () => { setSelectedVisit(null); setShowModal(true); };

    return (
        <div className="sv-wrap">
            <div className="sv-head">
                <div className="min-w-0">
                    <h3 className="sv-title">Site visits</h3>
                    <p className="sv-sub">{visits.length} {visits.length === 1 ? 'visit' : 'visits'} for this job</p>
                </div>
                <button type="button" onClick={openNew} className="sv-new" disabled={!leadId}>
                    <i className="bi bi-plus-lg"></i> Log visit
                </button>
            </div>

            {loading ? (
                <div className="sv-list">
                    {[1, 2].map((i) => <div key={i} className="sv-card sv-skel" />)}
                </div>
            ) : visits.length === 0 ? (
                <div className="sv-card sv-empty">
                    <span className="sv-empty-icon"><i className="bi bi-calendar-x"></i></span>
                    <div className="sv-empty-title">No visits yet</div>
                    <div className="sv-sub mb-3">Log your first site visit for this job.</div>
                    <button type="button" onClick={openNew} className="sv-new" disabled={!leadId}>
                        <i className="bi bi-plus-lg"></i> Log visit
                    </button>
                </div>
            ) : (
                groups.map((group) => (
                    <div key={group.key} className="sv-group">
                        <div className="sv-group-title">{group.title}</div>
                        <div className="sv-list">
                            {group.items.map((visit) => {
                                const st = statusStyle(visit.status);
                                const d = visitDate(visit);
                                const isPast = group.key === 'past';
                                return (
                                    <div key={visit.id} className={`sv-card sv-visit ${isPast ? 'past' : ''}`}>
                                        {deletingId === visit.id && (
                                            <div className="sv-busy"><span className="spinner-border spinner-border-sm text-danger"></span></div>
                                        )}
                                        <div className="sv-date">
                                            <span className="sv-date-day">{d.getDate()}</span>
                                            <span className="sv-date-mon">{d.toLocaleDateString(undefined, { month: 'short' })}</span>
                                        </div>

                                        <div className="sv-main">
                                            <div className="sv-row1">
                                                <span className="sv-name" title={visit.title}>
                                                    <i className={`bi ${visit.icon || 'bi-geo-alt'}`}></i>
                                                    {visit.title || 'Site visit'}
                                                </span>
                                                <span className="sv-badge" style={{ background: st.bg, color: st.color }}>{visit.status || 'scheduled'}</span>
                                            </div>
                                            <div className="sv-meta">
                                                <span><i className="bi bi-calendar3"></i>{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
                                                <span><i className="bi bi-clock"></i>{formatTime12h(visit.time)}{visit.end_time ? ` – ${formatTime12h(visit.end_time)}` : ''}</span>
                                            </div>
                                            {visit.description && <p className="sv-desc">{visit.description}</p>}
                                        </div>

                                        <div className="sv-actions">
                                            <button type="button" className="sv-icon-btn" onClick={() => { setSelectedVisit(visit); setShowModal(true); }} aria-label="Edit visit" title="Edit">
                                                <i className="bi bi-pencil"></i>
                                            </button>
                                            <button type="button" className="sv-icon-btn danger" onClick={() => handleDelete(visit)} aria-label="Delete visit" title="Delete" disabled={deletingId === visit.id}>
                                                <i className="bi bi-trash3"></i>
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ))
            )}

            <SiteVisitModal
                show={showModal}
                onClose={() => setShowModal(false)}
                visitData={selectedVisit}
                leadId={leadId}
                onSuccess={() => { setShowModal(false); fetchVisits(); }}
            />

            <style>{`
                .sv-wrap { --sv-navy: #34497e; --sv-muted: #8a94a6; --sv-border: #eef1f5; color: #2f3542; display: flex; flex-direction: column; gap: 14px; }
                .min-w-0 { min-width: 0; }
                .sv-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 2px; }
                .sv-title { font-size: .98rem; font-weight: 700; margin: 0; }
                .sv-sub { font-size: .76rem; color: var(--sv-muted); margin: 0; }
                .sv-new { flex-shrink: 0; height: 40px; padding: 0 14px; border: 0; border-radius: 12px; background: var(--sv-navy); color: #fff; font-weight: 700; font-size: .84rem; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 6px 14px rgba(52,73,126,.25); }
                .sv-new:hover:not(:disabled) { filter: brightness(1.08); }
                .sv-new:disabled { opacity: .5; }

                .sv-group { display: flex; flex-direction: column; gap: 10px; }
                .sv-group-title { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--sv-muted); padding: 0 2px; }
                .sv-list { display: flex; flex-direction: column; gap: 10px; }

                .sv-card { position: relative; background: #fff; border: 1px solid var(--sv-border); border-radius: 18px; padding: 14px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.04); }
                .sv-visit { display: flex; gap: 12px; align-items: flex-start; }
                .sv-visit.past { opacity: .85; }
                .sv-busy { position: absolute; inset: 0; border-radius: 18px; background: rgba(255,255,255,.7); display: flex; align-items: center; justify-content: center; z-index: 2; }

                .sv-date { width: 52px; height: 58px; border-radius: 14px; flex-shrink: 0; background: var(--sv-navy); color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; box-shadow: 0 6px 14px rgba(52,73,126,.22); }
                .sv-visit.past .sv-date { background: #f1f4f9; color: #5b6575; box-shadow: none; }
                .sv-date-day { font-size: 1.25rem; font-weight: 800; }
                .sv-date-mon { font-size: .66rem; font-weight: 600; text-transform: uppercase; margin-top: 4px; opacity: .85; }

                .sv-main { flex: 1; min-width: 0; }
                .sv-row1 { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
                .sv-name { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: .95rem; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .sv-name i { color: var(--sv-navy); flex-shrink: 0; }
                .sv-badge { flex-shrink: 0; font-size: .62rem; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; padding: 3px 9px; border-radius: 999px; }
                .sv-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .78rem; color: #6b7280; }
                .sv-meta span { display: inline-flex; align-items: center; gap: 5px; }
                .sv-meta i { color: #9aa3b2; }
                .sv-desc { margin: 8px 0 0; padding: 8px 10px; border-radius: 10px; background: #f8fafc; border-left: 3px solid var(--sv-navy); font-size: .8rem; color: #5b6575; line-height: 1.5; white-space: pre-line; word-break: break-word; }

                .sv-actions { display: flex; flex-direction: column; gap: 6px; flex-shrink: 0; }
                .sv-icon-btn { width: 34px; height: 34px; border-radius: 10px; border: 1px solid #e5e9f0; background: #fff; color: var(--sv-navy); display: flex; align-items: center; justify-content: center; }
                .sv-icon-btn:hover:not(:disabled) { background: #f4f6fa; }
                .sv-icon-btn.danger { color: #c62828; }
                .sv-icon-btn.danger:hover:not(:disabled) { background: #fdecec; border-color: #f7c9c9; }

                .sv-skel { height: 96px; border: 0; background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%); background-size: 200% 100%; animation: svShimmer 1.4s infinite; }
                @keyframes svShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
                .sv-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 28px 16px; }
                .sv-empty-icon { width: 52px; height: 52px; border-radius: 16px; background: #f1f4f9; color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 10px; }
                .sv-empty-title { font-weight: 700; }

                @media (max-width: 400px) {
                    .sv-visit { flex-wrap: wrap; }
                    .sv-actions { flex-direction: row; width: 100%; justify-content: flex-end; padding-top: 8px; border-top: 1px solid var(--sv-border); }
                    .sv-date { width: 46px; height: 52px; }
                }
            `}</style>
        </div>
    );
};

export default SiteVisitsTab;