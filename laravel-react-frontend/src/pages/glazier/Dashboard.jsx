import React, { useState, useEffect, useRef } from 'react';
import api from '../../api/axios';
import { notify } from '../../utils/notifier';
import { Spinner } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';

/* ---------------- helpers ---------------- */
const jobNumber = (job) => {
    if (!job) return '';
    const raw = job.job_number || job.lead?.order_no || '';
    return String(raw).replace(/^JB-?/, '') || String(job.id || '');
};

const shortDate = (d) =>
    d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null;

const isSameDay = (a, b) => a.toDateString() === b.toDateString();

const mapsUrl = (address) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

const formatTime = (s) => {
    const h = Math.floor(s / 3600).toString().padStart(2, '0');
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return `${h}:${m}:${sec}`;
};

const JobSkeleton = () => (
    <div className="gd-card gd-job">
        <div className="d-flex gap-3">
            <div className="gd-skel" style={{ width: 52, height: 56, borderRadius: 14 }} />
            <div className="flex-grow-1">
                <div className="gd-skel mb-2" style={{ width: '35%', height: 10 }} />
                <div className="gd-skel mb-2" style={{ width: '70%', height: 16 }} />
                <div className="gd-skel" style={{ width: '45%', height: 12 }} />
            </div>
        </div>
    </div>
);

const GlazierDashboard = () => {
    const navigate = useNavigate();
    const handleTabNavigation = (jobId, tabName) => {
        navigate(`/glazier/job-details/${jobId}`, { state: { activeTab: tabName } });
    };

    const [isActive, setIsActive] = useState(false);
    const [seconds, setSeconds] = useState(0);
    const [assignedJobs, setAssignedJobs] = useState([]);
    const [activeJob, setActiveJob] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isProcessing, setIsProcessing] = useState(false);
    const [processingId, setProcessingId] = useState(null); // which button shows the spinner

    const timerRef = useRef(null);

    const startTimer = () => {
        clearInterval(timerRef.current);
        timerRef.current = setInterval(() => setSeconds((prev) => prev + 1), 1000);
    };

    const fetchGlazierJobs = async (isRefresh = false) => {
        if (isRefresh) setIsRefreshing(true);
        try {
            const res = await api.post('/jobs/glazier');
            const jobs = res.data.jobs || [];
            setAssignedJobs(jobs);

            const ongoingJob = jobs.find((j) => j.work_status === 'in_progress');
            if (ongoingJob && ongoingJob.clock_in_time) {
                const diffInSecs = Math.floor((Date.now() - new Date(ongoingJob.clock_in_time).getTime()) / 1000);
                setSeconds(diffInSecs > 0 ? diffInSecs : 0);
                setIsActive(true);
                setActiveJob(ongoingJob);
                startTimer();
            } else {
                setIsActive(false);
                setActiveJob(null);
                setSeconds(0);
                clearInterval(timerRef.current);
            }
        } catch (err) {
            notify.error('Failed to load glazier jobs');
        } finally {
            setLoading(false);
            if (isRefresh) setIsRefreshing(false);
        }
    };

    const handleUpdateStatus = async (jobId, newStatus, newProgress) => {
        if (isProcessing) return;
        setIsProcessing(true);
        setProcessingId('complete');
        try {
            const response = await api.put(`/jobs/Markedcomplete/${jobId}`, {
                work_status: newStatus,
                progress: parseInt(newProgress, 10),
            });
            if (response.data) {
                notify.success('Job marked as completed');
                fetchGlazierJobs();
            }
        } catch (err) {
            console.error('Update failed:', err);
            notify.error('Failed to update status');
        } finally {
            setIsProcessing(false);
            setProcessingId(null);
        }
    };

    useEffect(() => {
        fetchGlazierJobs();
        return () => clearInterval(timerRef.current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleClockAction = (actionType, jobId = null, buttonId = actionType) => {
        if (isProcessing) return;
        setIsProcessing(true);
        setProcessingId(buttonId);

        const sendAttendanceRequest = async (lat, lng) => {
            const payload = { job_id: jobId || activeJob?.id, lat, lng, action: actionType };
            try {
                const res = await api.post('/glazier/attendance', payload);
                if (actionType === 'CLOCK_IN') {
                    setIsActive(true);
                    setActiveJob(res.data.job);
                    setSeconds(0);
                    startTimer();
                    notify.success('Job started');
                } else {
                    setIsActive(false);
                    setActiveJob(null);
                    setSeconds(0);
                    clearInterval(timerRef.current);
                    notify.success('Job stopped');
                    fetchGlazierJobs();
                }
            } catch (err) {
                notify.error(err.response?.data?.message || 'Attendance error');
            } finally {
                setIsProcessing(false);
                setProcessingId(null);
            }
        };

        if (!navigator.geolocation) {
            sendAttendanceRequest(31.5204, 74.3587);
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (position) => sendAttendanceRequest(position.coords.latitude, position.coords.longitude),
            (error) => {
                console.warn('Geolocation error or denied:', error.message);
                sendAttendanceRequest(31.5204, 74.3587);
            },
            { enableHighAccuracy: false, timeout: 5000, maximumAge: 0 }
        );
    };

    /* ---------------- derived numbers ---------------- */
    const today = new Date();
    const weekAhead = new Date();
    weekAhead.setDate(today.getDate() + 7);
    const dueToday = assignedJobs.filter((j) => j.start_date && isSameDay(new Date(j.start_date), today)).length;
    const thisWeek = assignedJobs.filter((j) => {
        if (!j.start_date) return false;
        const d = new Date(j.start_date);
        return d >= new Date(today.toDateString()) && d <= weekAhead;
    }).length;
    const nextJob = assignedJobs[0];

    const spin = (id) => isProcessing && processingId === id;

    /* ---------------- loading ---------------- */
    if (loading) {
        return (
            <div className="gd-page">
                <div className="gd-grid">
                    <div className="gd-col-left">
                        <div className="gd-skel" style={{ height: 210, borderRadius: 24 }} />
                        <div className="gd-stats">
                            {[1, 2, 3].map((i) => <div key={i} className="gd-skel" style={{ height: 78, borderRadius: 18 }} />)}
                        </div>
                        <div className="gd-skel" style={{ height: 200, borderRadius: 22 }} />
                    </div>
                    <div className="gd-col-right">
                        <div className="gd-skel mb-3" style={{ width: 140, height: 16 }} />
                        {[1, 2, 3].map((i) => <JobSkeleton key={i} />)}
                    </div>
                </div>
                <style>{styles}</style>
            </div>
        );
    }

    const activeAddress = activeJob?.lead?.address;

    return (
        <div className="gd-page">
            <div className="gd-grid">
                {/* ================= LEFT: shift + active task ================= */}
                <div className="gd-col-left">
                    {/* ---------- Shift card ---------- */}
                    <section className={`gd-shift ${isActive ? 'on' : ''}`}>
                        <div className="gd-shift-top">
                            <span className="gd-shift-pill">
                                <span className="gd-shift-dot" />
                                {isActive ? 'On duty' : 'Off duty'}
                            </span>
                            {isActive && activeJob && (
                                <span className="gd-shift-job">Job #{jobNumber(activeJob)}</span>
                            )}
                        </div>

                        <div className="gd-shift-label">{isActive ? 'Time on this job' : 'Shift timer'}</div>
                        <div className="gd-timer">{formatTime(seconds)}</div>

                        {isActive ? (
                            <button
                                type="button"
                                className="gd-shift-btn stop"
                                disabled={isProcessing}
                                onClick={() => handleClockAction('CLOCK_OUT')}
                            >
                                {spin('CLOCK_OUT') ? <Spinner size="sm" /> : <><i className="bi bi-stop-fill"></i> Clock out</>}
                            </button>
                        ) : (
                            <button
                                type="button"
                                className="gd-shift-btn start"
                                disabled={isProcessing || !nextJob}
                                onClick={() => handleClockAction('CLOCK_IN', nextJob?.id, 'hero')}
                            >
                                {spin('hero') ? <Spinner size="sm" /> : <><i className="bi bi-play-fill"></i> Clock in{nextJob ? ` · #${jobNumber(nextJob)}` : ''}</>}
                            </button>
                        )}
                    </section>

                    {/* ---------- Quick stats ---------- */}
                    <div className="gd-stats">
                        <div className="gd-stat">
                            <span className="gd-stat-icon"><i className="bi bi-briefcase"></i></span>
                            <span className="gd-stat-num">{assignedJobs.length}</span>
                            <span className="gd-stat-label">In queue</span>
                        </div>
                        <div className="gd-stat">
                            <span className="gd-stat-icon amber"><i className="bi bi-calendar-day"></i></span>
                            <span className="gd-stat-num">{dueToday}</span>
                            <span className="gd-stat-label">Today</span>
                        </div>
                        <div className="gd-stat">
                            <span className="gd-stat-icon green"><i className="bi bi-calendar-week"></i></span>
                            <span className="gd-stat-num">{thisWeek}</span>
                            <span className="gd-stat-label">Next 7 days</span>
                        </div>
                    </div>

                    {/* ---------- Active task / empty ---------- */}
                    {isActive && activeJob ? (
                        <section className="gd-card gd-active">
                            <div className="gd-active-head">
                                <span className="gd-live"><span className="gd-live-dot" /> Active task</span>
                                <span className="gd-muted-sm">#{jobNumber(activeJob)}</span>
                            </div>

                            <h2 className="gd-active-title" title={activeJob.title}>{activeJob.title}</h2>
                            <div className="gd-meta">
                                <i className="bi bi-person"></i>
                                <span className="gd-ellipsis">{activeJob.lead?.client_name || 'Assigned client'}</span>
                            </div>

                            <div className="gd-address">
                                <span className="gd-address-icon"><i className="bi bi-geo-alt-fill"></i></span>
                                <div className="min-w-0 flex-grow-1">
                                    <div className="gd-address-text">{activeAddress || 'No address provided'}</div>
                                    {activeAddress && (
                                        <a href={mapsUrl(activeAddress)} target="_blank" rel="noopener noreferrer" className="gd-link">
                                            Open in Maps <i className="bi bi-box-arrow-up-right"></i>
                                        </a>
                                    )}
                                </div>
                            </div>

                            <div className="gd-actions">
                                <button type="button" className="gd-action" onClick={() => handleTabNavigation(activeJob.id, 'Chat')}>
                                    <span className="gd-action-icon"><i className="bi bi-chat-text"></i></span>
                                    Chat
                                </button>
                                <button type="button" className="gd-action" onClick={() => handleTabNavigation(activeJob.id, 'Drawing')}>
                                    <span className="gd-action-icon"><i className="bi bi-pencil-square"></i></span>
                                    Sketch
                                </button>
                                <button type="button" className="gd-action" onClick={() => handleTabNavigation(activeJob.id, 'Media')}>
                                    <span className="gd-action-icon"><i className="bi bi-camera"></i></span>
                                    Photos
                                </button>
                                <button type="button" className="gd-action" onClick={() => navigate(`/glazier/job-details/${activeJob.id}`)}>
                                    <span className="gd-action-icon"><i className="bi bi-info-circle"></i></span>
                                    Details
                                </button>
                            </div>

                            <button
                                type="button"
                                className="gd-complete-btn"
                                disabled={isProcessing}
                                onClick={() => handleUpdateStatus(activeJob.id, 'completed', 100)}
                            >
                                {spin('complete') ? <Spinner size="sm" /> : <><i className="bi bi-check2-circle"></i> Mark as completed</>}
                            </button>
                        </section>
                    ) : (
                        <section className="gd-card gd-empty">
                            <span className="gd-empty-icon"><i className="bi bi-briefcase"></i></span>
                            <div className="gd-empty-title">No active task</div>
                            <p className="gd-empty-text">
                                {nextJob ? 'Start a job from your queue to begin tracking time.' : 'You have no jobs assigned right now.'}
                            </p>
                            {nextJob && (
                                <button
                                    type="button"
                                    className="gd-primary-btn"
                                    disabled={isProcessing}
                                    onClick={() => handleClockAction('CLOCK_IN', nextJob.id, 'empty')}
                                >
                                    {spin('empty') ? <Spinner size="sm" /> : <><i className="bi bi-play-fill"></i> Start #{jobNumber(nextJob)}</>}
                                </button>
                            )}
                        </section>
                    )}
                </div>

                {/* ================= RIGHT: job queue ================= */}
                <div className="gd-col-right">
                    <div className="gd-section-head">
                        <div className="d-flex align-items-center gap-2">
                            <h3 className="gd-section-title">Job queue</h3>
                            <span className="gd-count">{assignedJobs.length}</span>
                        </div>
                        <button
                            type="button"
                            className="gd-icon-btn"
                            onClick={() => fetchGlazierJobs(true)}
                            disabled={isRefreshing}
                            title="Refresh"
                            aria-label="Refresh job queue"
                        >
                            <i className={`bi bi-arrow-clockwise ${isRefreshing ? 'gd-spin' : ''}`}></i>
                        </button>
                    </div>

                    {isRefreshing ? (
                        [1, 2, 3].map((i) => <JobSkeleton key={`refresh-${i}`} />)
                    ) : assignedJobs.length === 0 ? (
                        <div className="gd-card gd-empty small">
                            <span className="gd-empty-icon"><i className="bi bi-inbox"></i></span>
                            <div className="gd-empty-title">Queue is empty</div>
                            <p className="gd-empty-text">New jobs assigned to you will appear here.</p>
                        </div>
                    ) : (
                        assignedJobs.map((job) => {
                            const start = job.start_date ? new Date(job.start_date) : null;
                            const isCurrent = isActive && activeJob?.id === job.id;
                            const isJob = Boolean(job.job_number);
                            return (
                                <div
                                    key={job.id}
                                    role="button"
                                    tabIndex={0}
                                    className={`gd-card gd-job ${isCurrent ? 'current' : ''}`}
                                    onClick={() => navigate(`/glazier/job-details/${job.id}`)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/glazier/job-details/${job.id}`); }}
                                >
                                    <div className="gd-job-row">
                                        <div className={`gd-date-tile ${start && isSameDay(start, today) ? 'today' : ''}`}>
                                            {start ? (
                                                <>
                                                    <span className="gd-date-day">{start.getDate()}</span>
                                                    <span className="gd-date-mon">{start.toLocaleDateString('en-GB', { month: 'short' })}</span>
                                                </>
                                            ) : (
                                                <i className="bi bi-calendar"></i>
                                            )}
                                        </div>

                                        <div className="gd-job-main">
                                            <div className="gd-job-tags">
                                                <span className={`gd-tag ${isJob ? 'job' : 'lead'}`}>{isJob ? 'Job' : 'Lead'}</span>
                                                <span className="gd-job-no">#{jobNumber(job)}</span>
                                                {isCurrent && <span className="gd-tag live">In progress</span>}
                                            </div>
                                            <div className="gd-job-title" title={job.title}>{job.title}</div>
                                            <div className="gd-meta">
                                                <i className="bi bi-person"></i>
                                                <span className="gd-ellipsis">{job.lead?.client_name || 'Walk-in client'}</span>
                                            </div>
                                        </div>

                                        {!isActive && (
                                            <button
                                                type="button"
                                                className="gd-start-btn"
                                                disabled={isProcessing}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleClockAction('CLOCK_IN', job.id, `job-${job.id}`);
                                                }}
                                                aria-label={`Start job ${jobNumber(job)}`}
                                            >
                                                {spin(`job-${job.id}`) ? <Spinner size="sm" /> : <><i className="bi bi-play-fill"></i><span className="gd-start-text">Start</span></>}
                                            </button>
                                        )}
                                    </div>

                                    {job.description && <p className="gd-job-desc">{job.description}</p>}

                                    <div className="gd-job-foot">
                                        <span className="gd-range">
                                            <i className="bi bi-calendar-event"></i>
                                            {shortDate(job.start_date) || 'N/A'}
                                            <i className="bi bi-arrow-right gd-range-arrow"></i>
                                            {shortDate(job.end_date) || 'N/A'}
                                        </span>
                                        <span className="gd-link">
                                            Details <i className="bi bi-chevron-right"></i>
                                        </span>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            <style>{styles}</style>
        </div>
    );
};

const styles = `
    .gd-page { --gd-navy: #34497e; --gd-navy-dark: #24345c; --gd-text: #2f3542; --gd-muted: #8a94a6; --gd-border: #eef1f5; }
    .gd-page { color: var(--gd-text); }
    .gd-ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
    .min-w-0 { min-width: 0; }

    /* layout: one column on mobile, two on large screens */
    .gd-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
    .gd-col-left, .gd-col-right { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
    @media (min-width: 1100px) {
        .gd-grid { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 24px; align-items: start; }
        .gd-col-left { position: sticky; top: 92px; }
    }

    .gd-card {
        background: #fff; border: 1px solid var(--gd-border); border-radius: 22px;
        box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
    }

    /* ===== Shift card ===== */
    .gd-shift {
        position: relative; overflow: hidden; border-radius: 24px; padding: 20px 20px 22px; color: #fff;
        background: linear-gradient(135deg, #2b3d6b 0%, #34497e 50%, #4a64a3 100%);
        box-shadow: 0 14px 30px rgba(52,73,126,.30);
    }
    .gd-shift::before, .gd-shift::after {
        content: ''; position: absolute; border-radius: 50%; pointer-events: none;
        background: radial-gradient(circle, rgba(255,255,255,.18) 0%, rgba(255,255,255,0) 70%);
    }
    .gd-shift::before { width: 260px; height: 260px; top: -110px; right: -80px; }
    .gd-shift::after { width: 200px; height: 200px; bottom: -120px; left: -60px; }
    .gd-shift.on { background: linear-gradient(135deg, #1f6f4a 0%, #23845a 55%, #2fa36f 100%); box-shadow: 0 14px 30px rgba(35,132,90,.30); }
    .gd-shift > * { position: relative; z-index: 1; }
    .gd-shift-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 14px; }
    .gd-shift-pill {
        display: inline-flex; align-items: center; gap: 7px; padding: 5px 12px; border-radius: 999px;
        background: rgba(255,255,255,.16); font-size: .74rem; font-weight: 600; letter-spacing: .02em;
    }
    .gd-shift-dot { width: 8px; height: 8px; border-radius: 50%; background: #cbd5e1; }
    .gd-shift.on .gd-shift-dot { background: #86efac; box-shadow: 0 0 0 4px rgba(134,239,172,.25); animation: gdPulse 1.6s infinite; }
    .gd-shift-job { font-size: .76rem; font-weight: 600; opacity: .85; }
    .gd-shift-label { font-size: .78rem; opacity: .75; }
    .gd-timer {
        font-size: clamp(2.6rem, 11vw, 3.4rem); font-weight: 800; letter-spacing: .02em; line-height: 1.1;
        font-variant-numeric: tabular-nums; margin: 2px 0 18px;
    }
    .gd-shift-btn {
        width: 100%; height: 50px; border: 0; border-radius: 14px; font-weight: 700; font-size: .95rem;
        display: flex; align-items: center; justify-content: center; gap: 8px; transition: transform .1s ease, filter .15s ease;
    }
    .gd-shift-btn i { font-size: 1.15rem; }
    .gd-shift-btn.start { background: #fff; color: var(--gd-navy); }
    .gd-shift-btn.stop { background: #fff; color: #c62828; }
    .gd-shift-btn:hover:not(:disabled) { filter: brightness(.97); }
    .gd-shift-btn:active:not(:disabled) { transform: scale(.98); }
    .gd-shift-btn:disabled { opacity: .7; cursor: not-allowed; }

    /* ===== Stats ===== */
    .gd-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
    .gd-stat {
        background: #fff; border: 1px solid var(--gd-border); border-radius: 18px; padding: 12px;
        display: flex; flex-direction: column; gap: 2px; min-width: 0;
    }
    .gd-stat-icon {
        width: 30px; height: 30px; border-radius: 9px; margin-bottom: 6px;
        display: flex; align-items: center; justify-content: center; font-size: .9rem;
        background: rgba(52,73,126,.10); color: var(--gd-navy);
    }
    .gd-stat-icon.amber { background: #fff4e0; color: #c77700; }
    .gd-stat-icon.green { background: #e7f6ec; color: #1f8a4c; }
    .gd-stat-num { font-size: 1.35rem; font-weight: 800; line-height: 1.1; }
    .gd-stat-label { font-size: .72rem; color: var(--gd-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* ===== Active task ===== */
    .gd-active { padding: 18px; }
    .gd-active-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .gd-live { display: inline-flex; align-items: center; gap: 7px; font-size: .74rem; font-weight: 700; color: #1f8a4c; background: #e7f6ec; padding: 4px 10px; border-radius: 999px; }
    .gd-live-dot { width: 7px; height: 7px; border-radius: 50%; background: #22c55e; animation: gdPulse 1.6s infinite; }
    .gd-muted-sm { font-size: .78rem; color: var(--gd-muted); font-weight: 600; }
    .gd-active-title { font-size: 1.15rem; font-weight: 700; margin: 0 0 4px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .gd-meta { display: flex; align-items: center; gap: 6px; font-size: .82rem; color: #6b7280; min-width: 0; }
    .gd-meta i { color: #9aa3b2; flex-shrink: 0; }

    .gd-address { display: flex; gap: 10px; align-items: flex-start; margin: 14px 0; padding: 12px; border-radius: 14px; background: #f6f8fb; }
    .gd-address-icon { width: 32px; height: 32px; border-radius: 10px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: #fdecec; color: #d64545; }
    .gd-address-text { font-size: .84rem; font-weight: 600; color: var(--gd-text); word-break: break-word; }
    .gd-link { display: inline-flex; align-items: center; gap: 4px; font-size: .76rem; font-weight: 600; color: var(--gd-navy); text-decoration: none; }
    .gd-link:hover { text-decoration: underline; }

    .gd-actions { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 14px; }
    .gd-action {
        border: 1px solid var(--gd-border); background: #fff; border-radius: 14px; padding: 10px 4px;
        display: flex; flex-direction: column; align-items: center; gap: 6px;
        font-size: .74rem; font-weight: 600; color: var(--gd-text); transition: background-color .15s ease, transform .1s ease;
    }
    .gd-action:hover { background: #f6f8fb; }
    .gd-action:active { transform: scale(.96); }
    .gd-action-icon { width: 38px; height: 38px; border-radius: 12px; display: flex; align-items: center; justify-content: center; background: rgba(52,73,126,.10); color: var(--gd-navy); font-size: 1.05rem; }

    .gd-complete-btn {
        width: 100%; height: 50px; border: 0; border-radius: 14px; background: #1f8a4c; color: #fff;
        font-weight: 700; font-size: .95rem; display: flex; align-items: center; justify-content: center; gap: 8px;
        box-shadow: 0 8px 18px rgba(31,138,76,.25); transition: filter .15s ease, transform .1s ease;
    }
    .gd-complete-btn:hover:not(:disabled) { filter: brightness(1.05); }
    .gd-complete-btn:active:not(:disabled) { transform: scale(.98); }
    .gd-complete-btn:disabled { opacity: .7; }

    /* ===== Empty states ===== */
    .gd-empty { padding: 28px 20px; text-align: center; display: flex; flex-direction: column; align-items: center; }
    .gd-empty.small { padding: 24px 16px; }
    .gd-empty-icon { width: 56px; height: 56px; border-radius: 18px; display: flex; align-items: center; justify-content: center; background: #f1f4f9; color: #8a94a6; font-size: 1.5rem; margin-bottom: 12px; }
    .gd-empty-title { font-weight: 700; font-size: .98rem; margin-bottom: 4px; }
    .gd-empty-text { font-size: .82rem; color: var(--gd-muted); margin: 0 0 14px; max-width: 280px; }
    .gd-primary-btn {
        border: 0; border-radius: 12px; padding: 10px 20px; background: var(--gd-navy); color: #fff;
        font-weight: 700; font-size: .88rem; display: inline-flex; align-items: center; gap: 6px;
        box-shadow: 0 6px 14px rgba(52,73,126,.25);
    }
    .gd-primary-btn:disabled { opacity: .7; }

    /* ===== Queue ===== */
    .gd-section-head { display: flex; align-items: center; justify-content: space-between; padding: 0 2px; }
    .gd-section-title { font-size: 1.02rem; font-weight: 700; margin: 0; }
    .gd-count { min-width: 24px; height: 22px; padding: 0 8px; border-radius: 999px; background: rgba(52,73,126,.10); color: var(--gd-navy); font-size: .74rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
    .gd-icon-btn { width: 36px; height: 36px; border-radius: 11px; border: 1px solid #e5e9f0; background: #fff; color: var(--gd-navy); display: flex; align-items: center; justify-content: center; }
    .gd-icon-btn:hover:not(:disabled) { background: #f4f6fa; }

    .gd-job { padding: 14px; cursor: pointer; transition: transform .15s ease, box-shadow .15s ease, border-color .15s ease; }
    .gd-job:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(16,24,40,.08); }
    .gd-job:focus-visible { outline: 2px solid var(--gd-navy); outline-offset: 2px; }
    .gd-job.current { border-color: #9fd8b5; box-shadow: 0 0 0 3px rgba(31,138,76,.10); }
    .gd-job-row { display: flex; align-items: center; gap: 12px; }

    .gd-date-tile {
        width: 52px; height: 56px; flex-shrink: 0; border-radius: 14px; background: #f1f4f9; color: var(--gd-navy);
        display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1;
    }
    .gd-date-tile.today { background: var(--gd-navy); color: #fff; }
    .gd-date-day { font-size: 1.2rem; font-weight: 800; }
    .gd-date-mon { font-size: .66rem; font-weight: 600; text-transform: uppercase; margin-top: 3px; opacity: .8; }

    .gd-job-main { flex: 1; min-width: 0; }
    .gd-job-tags { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; flex-wrap: wrap; }
    .gd-tag { font-size: .62rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; text-transform: uppercase; letter-spacing: .04em; }
    .gd-tag.job { background: rgba(52,73,126,.10); color: var(--gd-navy); }
    .gd-tag.lead { background: #fff4e0; color: #b36b00; }
    .gd-tag.live { background: #e7f6ec; color: #1f8a4c; }
    .gd-job-no { font-size: .74rem; font-weight: 600; color: var(--gd-muted); font-variant-numeric: tabular-nums; }
    .gd-job-title { font-size: .98rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 2px; }

    .gd-start-btn {
        flex-shrink: 0; height: 40px; padding: 0 14px; border: 0; border-radius: 12px; background: var(--gd-navy); color: #fff;
        font-weight: 700; font-size: .82rem; display: inline-flex; align-items: center; gap: 4px;
        box-shadow: 0 6px 14px rgba(52,73,126,.22); transition: filter .15s ease, transform .1s ease;
    }
    .gd-start-btn i { font-size: 1.05rem; }
    .gd-start-btn:hover:not(:disabled) { filter: brightness(1.1); }
    .gd-start-btn:active:not(:disabled) { transform: scale(.96); }
    .gd-start-btn:disabled { opacity: .7; }

    .gd-job-desc {
        margin: 12px 0 0; padding: 10px 12px; border-radius: 12px; background: #f6f8fb; border-left: 3px solid var(--gd-navy);
        font-size: .8rem; color: #6b7280; line-height: 1.5;
        overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
    }
    .gd-job-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--gd-border); }
    .gd-range { display: inline-flex; align-items: center; gap: 6px; font-size: .76rem; font-weight: 600; color: #6b7280; white-space: nowrap; }
    .gd-range i { color: var(--gd-navy); }
    .gd-range .gd-range-arrow { color: #b6bfcc; font-size: .7rem; }

    /* ===== Skeleton / animations ===== */
    .gd-skel { border-radius: 8px; background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%); background-size: 200% 100%; animation: gdShimmer 1.4s infinite; }
    .gd-spin { display: inline-block; animation: gdSpin .8s linear infinite; }
    @keyframes gdShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
    @keyframes gdSpin { to { transform: rotate(360deg); } }
    @keyframes gdPulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }

    @media (max-width: 380px) {
        .gd-start-text { display: none; }
        .gd-start-btn { width: 40px; padding: 0; justify-content: center; }
        .gd-actions { gap: 6px; }
        .gd-action-icon { width: 34px; height: 34px; }
    }
    @media (prefers-reduced-motion: reduce) {
        .gd-job, .gd-action, .gd-shift-btn, .gd-start-btn { transition: none; }
        .gd-shift-dot, .gd-live-dot, .gd-skel { animation: none; }
    }
`;

export default GlazierDashboard;