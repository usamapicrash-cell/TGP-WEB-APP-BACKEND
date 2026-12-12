import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import api from '../../api/axios';
import { notify } from '../../utils/notifier';

// Tabs Components
import DetailsTab from './tab/DetailsTab';
import ChatTab from './tab/ChatTab';
import MediaTab from './tab/MediaTab';
import DrawingTab from '../admin/workorder/tab/DrawingTab';
import PaymentsTab from './tab/PaymentsTab';
import POTab from './tab/POTab';
import SiteVisitsTab from './tab/SiteVisitsTab';
import ActivityTab from './tab/ActivityTab';
import History from './tab/History';

const TABS = [
    { key: 'Details', icon: 'bi-card-text' },
    { key: 'Chat', icon: 'bi-chat-dots' },
    { key: 'Media', icon: 'bi-images' },
    { key: 'Drawing', icon: 'bi-pencil-square' },
    { key: 'Payments', icon: 'bi-credit-card' },
    { key: 'POs', icon: 'bi-cart3' },
    { key: 'Site Visits', icon: 'bi-geo-alt' },
    { key: 'Internal Notes', icon: 'bi-journal-text' },
    { key: 'History', icon: 'bi-clock-history' },
];

const statusMeta = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'completed') return { label: 'Completed', cls: 'done' };
    if (s === 'in_progress') return { label: 'In progress', cls: 'live' };
    return { label: s ? s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Pending', cls: 'pending' };
};

const jobNumber = (job) => {
    const raw = job?.job_number || job?.lead?.order_no || '';
    return String(raw).replace(/^JB-?/, '');
};

const JobDetails = () => {
    const location = useLocation();
    const { id } = useParams();
    const navigate = useNavigate();

    const [activeTab, setActiveTab] = useState(location.state?.activeTab || 'Details');
    const [job, setJob] = useState(null);
    const [loading, setLoading] = useState(true);
    const tabRefs = useRef({});

    useEffect(() => {
        if (location.state?.activeTab) setActiveTab(location.state.activeTab);
    }, [location.state]);

    // keep the active tab visible inside the scrolling tab bar
    useEffect(() => {
        tabRefs.current[activeTab]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }, [activeTab]);

    const fetchJobDetails = useCallback(async () => {
        try {
            setLoading(true);
            const res = await api.get(`/jobs/${id}`);
            setJob(res.data.job || res.data);
        } catch (err) {
            notify.error('Could not load job details');
            console.error('Error fetching job details:', err);
        } finally {
            setLoading(false);
        }
    }, [id]);

    // silent refresh used by tabs after an update (no full-page spinner)
    const refreshJob = useCallback(async () => {
        try {
            const res = await api.get(`/jobs/${id}`);
            setJob(res.data.job || res.data);
        } catch (err) {
            console.error('Error refreshing job:', err);
        }
    }, [id]);

    useEffect(() => {
        fetchJobDetails();
    }, [fetchJobDetails]);

    const goBack = () => {
        if (window.history.length > 1) navigate(-1);
        else navigate('/glazier/tasks');
    };

    const renderTabContent = () => {
        if (loading && !job) {
            return (
                <div className="jd-card jd-loading">
                    <div className="jd-skel" style={{ width: '40%', height: 16 }} />
                    <div className="jd-skel" style={{ width: '90%', height: 12 }} />
                    <div className="jd-skel" style={{ width: '70%', height: 12 }} />
                </div>
            );
        }
        if (!job) {
            return (
                <div className="jd-card jd-empty">
                    <i className="bi bi-exclamation-circle"></i>
                    <span>Job not found.</span>
                </div>
            );
        }

        const commonProps = {
            leadId: job.lead?.id,
            lead: job.lead,
            leadValue: job.lead?.value || 0,
            orderId: id,
            onUpdate: refreshJob,
        };

        switch (activeTab) {
            case 'Details': return <DetailsTab order={job} onUpdate={refreshJob} />;
            case 'Chat': return <ChatTab job={job} onUpdate={refreshJob} />;
            case 'Media': return <MediaTab {...commonProps} />;
            case 'Drawing': return <DrawingTab {...commonProps} />;
            case 'Payments': return <PaymentsTab {...commonProps} />;
            case 'POs': return <POTab {...commonProps} />;
            case 'Site Visits': return <SiteVisitsTab {...commonProps} />;
            case 'Internal Notes': return <ActivityTab {...commonProps} />;
            case 'History': return <History {...commonProps} />;
            default: return <DetailsTab order={job} onUpdate={refreshJob} />;
        }
    };

    const st = statusMeta(job?.work_status);
    const progress = Math.max(0, Math.min(100, Number(job?.progress) || 0));
    const address = job?.lead?.job_address || job?.lead?.address;
    const phone = job?.lead?.phone;
    const title = job?.title || job?.lead?.client_name || 'Job details';

    return (
        <div className="jd-page">
            {/* ---------- Job header ---------- */}
            <section className="jd-hero">
                <div className="jd-hero-top">
                    <button type="button" className="jd-back" onClick={goBack} aria-label="Back">
                        <i className="bi bi-arrow-left"></i>
                    </button>
                    {job && (
                        <div className="jd-hero-actions">
                            {phone && (
                                <a className="jd-round-btn" href={`tel:${phone}`} title="Call client" aria-label="Call client">
                                    <i className="bi bi-telephone-fill"></i>
                                </a>
                            )}
                            {address && (
                                <a
                                    className="jd-round-btn"
                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open in Maps"
                                    aria-label="Open in Maps"
                                >
                                    <i className="bi bi-signpost-2-fill"></i>
                                </a>
                            )}
                        </div>
                    )}
                </div>

                {loading && !job ? (
                    <>
                        <div className="jd-skel light" style={{ width: '60%', height: 22, marginBottom: 10 }} />
                        <div className="jd-skel light" style={{ width: '85%', height: 12 }} />
                    </>
                ) : (
                    <>
                        <div className="jd-tags">
                            {jobNumber(job) && <span className="jd-tag">#{jobNumber(job)}</span>}
                            <span className={`jd-status ${st.cls}`}><span className="jd-status-dot" />{st.label}</span>
                        </div>
                        <h1 className="jd-title" title={title}>{title}</h1>
                        {job?.lead?.client_name && job?.title && (
                            <div className="jd-line"><i className="bi bi-person"></i><span>{job.lead.client_name}</span></div>
                        )}
                        <div className="jd-line"><i className="bi bi-geo-alt"></i><span>{address || 'No address provided'}</span></div>

                        <div className="jd-progress">
                            <div className="jd-progress-head">
                                <span>Completion</span>
                                <strong>{progress}%</strong>
                            </div>
                            <div className="jd-bar"><div className="jd-bar-fill" style={{ width: `${progress}%` }} /></div>
                        </div>
                    </>
                )}
            </section>

            {/* ---------- Tabs ---------- */}
            <nav className="jd-tabs" role="tablist" aria-label="Job sections">
                {TABS.map((tab) => (
                    <button
                        key={tab.key}
                        ref={(el) => { tabRefs.current[tab.key] = el; }}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab.key}
                        onClick={() => setActiveTab(tab.key)}
                        className={`jd-tab ${activeTab === tab.key ? 'active' : ''}`}
                    >
                        <i className={`bi ${tab.icon}`}></i>
                        {tab.key}
                    </button>
                ))}
            </nav>

            {/* ---------- Tab content ---------- */}
            <div className="jd-content">{renderTabContent()}</div>

            <style>{`
                .jd-page { --jd-navy: #34497e; --jd-text: #2f3542; --jd-muted: #8a94a6; --jd-border: #eef1f5; color: var(--jd-text); }

                .jd-hero {
                    position: relative; overflow: hidden; border-radius: 24px; padding: 14px 18px 18px; color: #fff;
                    background: linear-gradient(135deg, #2b3d6b 0%, #34497e 50%, #4a64a3 100%);
                    box-shadow: 0 14px 30px rgba(52,73,126,.28); margin-bottom: 14px;
                }
                .jd-hero::after { content: ''; position: absolute; width: 260px; height: 260px; top: -120px; right: -80px; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.16), rgba(255,255,255,0) 70%); pointer-events: none; }
                .jd-hero > * { position: relative; z-index: 1; }
                .jd-hero-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
                .jd-back, .jd-round-btn {
                    width: 38px; height: 38px; border-radius: 12px; border: 0; background: rgba(255,255,255,.16); color: #fff;
                    display: inline-flex; align-items: center; justify-content: center; text-decoration: none; transition: background-color .15s ease;
                }
                .jd-back:hover, .jd-round-btn:hover { background: rgba(255,255,255,.26); color: #fff; }
                .jd-hero-actions { display: flex; gap: 8px; }

                .jd-tags { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; flex-wrap: wrap; }
                .jd-tag { font-size: .74rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: rgba(255,255,255,.16); font-variant-numeric: tabular-nums; }
                .jd-status { display: inline-flex; align-items: center; gap: 6px; font-size: .72rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: #fff; }
                .jd-status-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
                .jd-status.pending { color: #b36b00; }
                .jd-status.live { color: var(--jd-navy); }
                .jd-status.done { color: #1f8a4c; }
                .jd-title { font-size: 1.3rem; font-weight: 800; margin: 0 0 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .jd-line { display: flex; align-items: flex-start; gap: 7px; font-size: .82rem; opacity: .9; margin-bottom: 3px; }
                .jd-line i { margin-top: 1px; flex-shrink: 0; }
                .jd-line span { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
                .jd-progress { margin-top: 12px; }
                .jd-progress-head { display: flex; justify-content: space-between; font-size: .74rem; opacity: .85; margin-bottom: 6px; }
                .jd-bar { height: 7px; border-radius: 99px; background: rgba(255,255,255,.22); overflow: hidden; }
                .jd-bar-fill { height: 100%; border-radius: 99px; background: #fff; transition: width .4s ease; }

                .jd-tabs {
                    position: sticky; top: 68px; z-index: 5; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none;
                    padding: 6px; margin-bottom: 14px; background: #fff; border: 1px solid var(--jd-border); border-radius: 16px;
                    box-shadow: 0 4px 14px rgba(16,24,40,.05);
                }
                .jd-tabs::-webkit-scrollbar { display: none; }
                .jd-tab {
                    flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 14px; border: 0; border-radius: 11px;
                    background: transparent; color: #6b7280; font-size: .82rem; font-weight: 600; white-space: nowrap; transition: all .15s ease;
                }
                .jd-tab:hover { background: #f4f6fa; color: var(--jd-text); }
                .jd-tab.active { background: var(--jd-navy); color: #fff; box-shadow: 0 6px 14px rgba(52,73,126,.25); }
                @media (max-width: 767.98px) { .jd-tabs { top: calc(66px + env(safe-area-inset-top)); } }

                .jd-card { background: #fff; border: 1px solid var(--jd-border); border-radius: 20px; padding: 18px; }
                .jd-loading { display: flex; flex-direction: column; gap: 10px; }
                .jd-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 16px; color: var(--jd-muted); }
                .jd-empty i { font-size: 1.6rem; }
                .jd-skel { border-radius: 8px; background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%); background-size: 200% 100%; animation: jdShimmer 1.4s infinite; }
                .jd-skel.light { background: linear-gradient(90deg, rgba(255,255,255,.18) 25%, rgba(255,255,255,.3) 50%, rgba(255,255,255,.18) 75%); background-size: 200% 100%; }
                @keyframes jdShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
            `}</style>
        </div>
    );
};

export default JobDetails;