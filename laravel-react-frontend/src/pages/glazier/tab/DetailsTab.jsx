import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { toast } from 'react-hot-toast';

const STATUSES = [
    { value: 'pending', label: 'Pending', icon: 'bi-hourglass-split' },
    { value: 'in_progress', label: 'In progress', icon: 'bi-play-circle' },
    { value: 'completed', label: 'Completed', icon: 'bi-check-circle' },
];

const getInitials = (name) =>
    name ? name.split(' ').filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase() : 'NA';

const DetailsTab = ({ order, onUpdate }) => {
    const [latestSiteVisit, setLatestSiteVisit] = useState(null); // null = loading
    const [currentStatus, setCurrentStatus] = useState(order?.work_status || 'pending');
    const [currentProgress, setCurrentProgress] = useState(Number(order?.progress) || 0);
    const [isUpdating, setIsUpdating] = useState(false);

    useEffect(() => {
        if (order) {
            setCurrentStatus(order.work_status || 'pending');
            setCurrentProgress(Number(order.progress) || 0);
        }
    }, [order]);

    useEffect(() => {
        const fetchLatestSiteVisit = async () => {
            const leadId = order?.lead?.id;
            if (!leadId) {
                setLatestSiteVisit('Not scheduled');
                return;
            }
            try {
                const { data } = await api.get(`/leads/${leadId}/appointments`);
                const siteVisits = (Array.isArray(data) ? data : [])
                    .filter((app) => app.type === 'site_visit')
                    .sort((a, b) => new Date(b.date) - new Date(a.date));
                setLatestSiteVisit(
                    siteVisits.length
                        ? new Date(siteVisits[0].date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        : 'Not scheduled'
                );
            } catch (err) {
                setLatestSiteVisit('N/A');
            }
        };
        fetchLatestSiteVisit();
    }, [order?.lead?.id]);

    const handleUpdate = async (newStatus, newProgress) => {
        setIsUpdating(true);
        try {
            await api.put(`/jobs/${order.id}`, {
                work_status: newStatus,
                progress: parseInt(newProgress, 10),
            });
            toast.success('Status updated');
            if (onUpdate) await onUpdate();
        } catch (err) {
            console.error('Update error:', err);
            toast.error('Failed to update');
            setCurrentStatus(order?.work_status || 'pending');
            setCurrentProgress(Number(order?.progress) || 0);
        } finally {
            setIsUpdating(false);
        }
    };

    const changeStatus = (val) => {
        if (val === currentStatus || isUpdating) return;
        setCurrentStatus(val);
        const autoProg = val === 'completed' ? 100 : currentProgress;
        setCurrentProgress(autoProg);
        handleUpdate(val, autoProg);
    };

    if (!order) return null;

    const assignedGlaziers = order.glaziers?.length ? order.glaziers : order.glazier ? [order.glazier] : [];
    const address = order.lead?.job_address || order.lead?.address;
    const phone = order.lead?.phone;
    const email = order.lead?.email;
    const value = order.lead?.value ? parseFloat(order.lead.value) : 0;

    return (
        <div className="dt-grid">
            {/* ===== Left ===== */}
            <div className="dt-col">
                {/* Status */}
                <section className="dt-card">
                    <div className="dt-card-head">
                        <h3 className="dt-card-title">Job status</h3>
                        {isUpdating && <span className="spinner-border spinner-border-sm" style={{ color: '#34497e' }}></span>}
                    </div>
                    <div className="dt-status-seg" role="radiogroup" aria-label="Job status">
                        {STATUSES.map((s) => (
                            <button
                                key={s.value}
                                type="button"
                                role="radio"
                                aria-checked={currentStatus === s.value}
                                disabled={isUpdating}
                                className={`dt-seg ${s.value} ${currentStatus === s.value ? 'active' : ''}`}
                                onClick={() => changeStatus(s.value)}
                            >
                                <i className={`bi ${s.icon}`}></i>
                                <span>{s.label}</span>
                            </button>
                        ))}
                    </div>
                    <div className="dt-progress">
                        <div className="dt-progress-head">
                            <span>Job completion</span>
                            <strong>{currentProgress}%</strong>
                        </div>
                        <div className="dt-bar"><div className="dt-bar-fill" style={{ width: `${currentProgress}%` }} /></div>
                    </div>
                </section>

                {/* Info */}
                <section className="dt-card">
                    <h3 className="dt-card-title mb-3">Job information</h3>
                    <div className="dt-info-grid">
                        <div className="dt-info">
                            <span className="dt-info-icon"><i className="bi bi-calendar4-event"></i></span>
                            <div className="min-w-0">
                                <div className="dt-label">Site visit</div>
                                <div className="dt-value">{latestSiteVisit ?? <span className="dt-skel" />}</div>
                            </div>
                        </div>
                        <div className="dt-info">
                            <span className="dt-info-icon green"><i className="bi bi-cash-stack"></i></span>
                            <div className="min-w-0">
                                <div className="dt-label">Estimated value</div>
                                <div className="dt-value">${value.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</div>
                            </div>
                        </div>
                    </div>

                    <div className="dt-label mt-3 mb-2">Assigned to</div>
                    <div className="dt-chips">
                        {assignedGlaziers.length > 0 ? (
                            assignedGlaziers.map((glz) => (
                                <span key={glz.id} className="dt-chip" title={glz.name}>
                                    <span className="dt-chip-av">{getInitials(glz.name)}</span>
                                    <span className="dt-chip-name">{glz.name}</span>
                                </span>
                            ))
                        ) : (
                            <span className="dt-muted">Unassigned</span>
                        )}
                    </div>

                    <div className="dt-label mt-3 mb-1">Description</div>
                    <p className="dt-desc">{order.description || 'No description provided for this job.'}</p>
                </section>
            </div>

            {/* ===== Right ===== */}
            <div className="dt-col">
                {/* Client */}
                <section className="dt-card">
                    <h3 className="dt-card-title mb-3">Client</h3>
                    <div className="dt-client">
                        <span className="dt-client-av">{getInitials(order.lead?.client_name)}</span>
                        <div className="min-w-0">
                            <div className="dt-client-name">{order.lead?.client_name || 'N/A'}</div>
                            {email && <div className="dt-muted dt-ellipsis">{email}</div>}
                        </div>
                    </div>
                    {phone ? (
                        <div className="dt-contact-actions">
                            <a href={`tel:${phone}`} className="dt-contact-btn primary">
                                <i className="bi bi-telephone-fill"></i> Call
                            </a>
                            <a href={`sms:${phone}`} className="dt-contact-btn">
                                <i className="bi bi-chat-text"></i> Text
                            </a>
                        </div>
                    ) : (
                        <div className="dt-muted mt-2">No phone number</div>
                    )}
                    {phone && <div className="dt-phone"><i className="bi bi-telephone"></i> {phone}</div>}
                </section>

                {/* Location */}
                <section className="dt-card">
                    <h3 className="dt-card-title mb-3">Location</h3>
                    <div className="dt-address">
                        <i className="bi bi-geo-alt-fill"></i>
                        <span>{address || 'Address not available'}</span>
                    </div>
                    {address && (
                        <>
                            <div className="dt-map">
                                <iframe
                                    title="Map"
                                    width="100%"
                                    height="100%"
                                    frameBorder="0"
                                    loading="lazy"
                                    src={`https://maps.google.com/maps?q=${encodeURIComponent(address)}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
                                    allowFullScreen
                                ></iframe>
                            </div>
                            <a
                                className="dt-directions"
                                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <i className="bi bi-sign-turn-right-fill"></i> Get directions
                            </a>
                        </>
                    )}
                </section>
            </div>

            <style>{`
                .dt-grid { --dt-navy: #34497e; --dt-text: #2f3542; --dt-muted: #8a94a6; --dt-border: #eef1f5; display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; color: var(--dt-text); }
                @media (min-width: 992px) { .dt-grid { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); align-items: start; } }
                .dt-col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
                .min-w-0 { min-width: 0; }
                .dt-ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

                .dt-card { background: #fff; border: 1px solid var(--dt-border); border-radius: 20px; padding: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.04); }
                .dt-card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
                .dt-card-title { font-size: .98rem; font-weight: 700; margin: 0; }

                .dt-status-seg { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; padding: 4px; background: #f1f4f9; border-radius: 14px; }
                .dt-seg {
                    border: 0; background: transparent; border-radius: 11px; padding: 9px 4px; font-size: .78rem; font-weight: 600; color: #6b7280;
                    display: flex; flex-direction: column; align-items: center; gap: 3px; transition: all .15s ease;
                }
                .dt-seg i { font-size: 1.05rem; }
                .dt-seg:disabled { cursor: wait; }
                .dt-seg.active { background: #fff; box-shadow: 0 2px 8px rgba(16,24,40,.10); }
                .dt-seg.pending.active { color: #b36b00; }
                .dt-seg.in_progress.active { color: var(--dt-navy); }
                .dt-seg.completed.active { color: #1f8a4c; }

                .dt-progress { margin-top: 14px; }
                .dt-progress-head { display: flex; justify-content: space-between; font-size: .76rem; color: var(--dt-muted); margin-bottom: 6px; }
                .dt-progress-head strong { color: var(--dt-text); }
                .dt-bar { height: 8px; border-radius: 99px; background: #eef1f5; overflow: hidden; }
                .dt-bar-fill { height: 100%; border-radius: 99px; background: linear-gradient(90deg, #4a64a3, var(--dt-navy)); transition: width .3s ease; }

                .dt-info-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
                .dt-info { display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 14px; background: #f8fafc; min-width: 0; }
                .dt-info-icon { width: 36px; height: 36px; border-radius: 11px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: rgba(52,73,126,.10); color: var(--dt-navy); }
                .dt-info-icon.green { background: #e7f6ec; color: #1f8a4c; }
                .dt-label { font-size: .72rem; font-weight: 600; color: var(--dt-muted); }
                .dt-value { font-size: .9rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .dt-skel { display: inline-block; width: 80px; height: 12px; border-radius: 6px; background: #e8ecf2; }

                .dt-chips { display: flex; flex-wrap: wrap; gap: 8px; }
                .dt-chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 4px 12px 4px 4px; border-radius: 999px; background: #f1f4f9; }
                .dt-chip-av { width: 26px; height: 26px; border-radius: 50%; background: var(--dt-navy); color: #fff; font-size: .62rem; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
                .dt-chip-name { font-size: .8rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .dt-muted { font-size: .8rem; color: var(--dt-muted); }
                .dt-desc { font-size: .86rem; color: #5b6575; line-height: 1.6; margin: 0; white-space: pre-line; }

                .dt-client { display: flex; align-items: center; gap: 12px; }
                .dt-client-av { width: 46px; height: 46px; border-radius: 14px; flex-shrink: 0; background: linear-gradient(135deg, #34497e, #4a64a3); color: #fff; font-weight: 800; display: flex; align-items: center; justify-content: center; }
                .dt-client-name { font-weight: 700; font-size: .95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .dt-contact-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 14px; }
                .dt-contact-btn { height: 42px; border-radius: 12px; border: 1px solid #e5e9f0; background: #fff; color: var(--dt-navy); font-weight: 700; font-size: .84rem; display: flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; }
                .dt-contact-btn:hover { background: #f4f6fa; color: var(--dt-navy); }
                .dt-contact-btn.primary { background: #1f8a4c; border-color: #1f8a4c; color: #fff; }
                .dt-contact-btn.primary:hover { filter: brightness(1.05); color: #fff; }
                .dt-phone { margin-top: 10px; font-size: .8rem; color: var(--dt-muted); font-variant-numeric: tabular-nums; }

                .dt-address { display: flex; gap: 8px; font-size: .86rem; color: #4b5563; margin-bottom: 12px; }
                .dt-address i { color: #d64545; margin-top: 2px; flex-shrink: 0; }
                .dt-map { height: 190px; border-radius: 14px; overflow: hidden; border: 1px solid var(--dt-border); }
                .dt-directions { margin-top: 10px; height: 42px; border-radius: 12px; background: var(--dt-navy); color: #fff; font-weight: 700; font-size: .84rem; display: flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; }
                .dt-directions:hover { color: #fff; filter: brightness(1.08); }

                @media (max-width: 360px) { .dt-info-grid { grid-template-columns: minmax(0, 1fr); } }
            `}</style>
        </div>
    );
};

export default DetailsTab;