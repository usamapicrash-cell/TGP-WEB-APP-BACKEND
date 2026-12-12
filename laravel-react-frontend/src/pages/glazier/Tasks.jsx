import React, { useState, useEffect, useMemo } from 'react';
import api from '../../api/axios';
import { notify } from '../../utils/notifier';
import { useNavigate } from 'react-router-dom';

/* ---------------- helpers ---------------- */
const jobNumber = (job) => {
    const raw = job?.job_number || job?.lead?.order_no || '';
    return String(raw).replace(/^JB-?/, '') || String(job?.id || '');
};

const shortDate = (d) =>
    d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null;

const statusMeta = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'completed' || s === 'done') return { key: 'completed', label: 'Completed', cls: 'done' };
    if (s === 'in_progress' || s === 'in-progress' || s === 'install') return { key: 'in_progress', label: 'In progress', cls: 'live' };
    const label = s ? s.replace(/[_-]/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Pending';
    return { key: 'pending', label, cls: 'pending' };
};

const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'in_progress', label: 'In progress' },
    { key: 'pending', label: 'Pending' },
    { key: 'completed', label: 'Completed' },
];

const TaskSkeleton = () => (
    <div className="gt-card gt-task">
        <div className="d-flex justify-content-between mb-3">
            <div className="gt-skel" style={{ width: 110, height: 14 }} />
            <div className="gt-skel" style={{ width: 80, height: 22, borderRadius: 999 }} />
        </div>
        <div className="gt-skel mb-2" style={{ width: '75%', height: 18 }} />
        <div className="gt-skel mb-3" style={{ width: '55%', height: 12 }} />
        <div className="gt-skel" style={{ width: '100%', height: 8, borderRadius: 99 }} />
    </div>
);

const GlazierTasks = () => {
    const navigate = useNavigate();
    const [jobs, setJobs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [filter, setFilter] = useState('all');
    const [query, setQuery] = useState('');

    const fetchAllJobs = async (isRefresh = false) => {
        if (isRefresh) setRefreshing(true);
        try {
            const res = await api.post('/jobs/glazier/all');
            setJobs(res.data.jobs || []);
        } catch (err) {
            notify.error('Failed to load tasks');
        } finally {
            setLoading(false);
            if (isRefresh) setRefreshing(false);
        }
    };

    useEffect(() => {
        fetchAllJobs();
    }, []);

    const counts = useMemo(() => {
        const c = { all: jobs.length, in_progress: 0, pending: 0, completed: 0 };
        jobs.forEach((j) => { c[statusMeta(j.work_status).key] += 1; });
        return c;
    }, [jobs]);

    const visibleJobs = useMemo(() => {
        const q = query.trim().toLowerCase();
        return jobs.filter((j) => {
            if (filter !== 'all' && statusMeta(j.work_status).key !== filter) return false;
            if (!q) return true;
            return [j.title, j.lead?.client_name, j.lead?.address, jobNumber(j)]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(q));
        });
    }, [jobs, filter, query]);

    const today = new Date(new Date().toDateString());

    return (
        <div className="gt-page">
            {/* ---------- Heading ---------- */}
            <div className="gt-head">
                <div className="min-w-0">
                    <h2 className="gt-title">Assigned jobs</h2>
                    <p className="gt-sub">Track all your jobs and their progress</p>
                </div>
                <button
                    type="button"
                    className="gt-icon-btn"
                    onClick={() => fetchAllJobs(true)}
                    disabled={loading || refreshing}
                    title="Refresh"
                    aria-label="Refresh tasks"
                >
                    <i className={`bi bi-arrow-clockwise ${refreshing ? 'gt-spin' : ''}`}></i>
                </button>
            </div>

            {/* ---------- Search + filters ---------- */}
            <div className="gt-toolbar">
                <div className="gt-search">
                    <i className="bi bi-search"></i>
                    <input
                        type="text"
                        placeholder="Search job, client or address"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                    {query && (
                        <button type="button" className="gt-clear" onClick={() => setQuery('')} aria-label="Clear search">
                            <i className="bi bi-x-circle-fill"></i>
                        </button>
                    )}
                </div>

                <div className="gt-filters" role="tablist">
                    {FILTERS.map((f) => (
                        <button
                            key={f.key}
                            type="button"
                            role="tab"
                            aria-selected={filter === f.key}
                            className={`gt-filter ${filter === f.key ? 'active' : ''}`}
                            onClick={() => setFilter(f.key)}
                        >
                            {f.label}
                            <span className="gt-filter-count">{counts[f.key]}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* ---------- List ---------- */}
            {loading || refreshing ? (
                <div className="gt-list">
                    {[1, 2, 3].map((i) => <TaskSkeleton key={i} />)}
                </div>
            ) : visibleJobs.length === 0 ? (
                <div className="gt-card gt-empty">
                    <span className="gt-empty-icon">
                        <i className={`bi ${jobs.length === 0 ? 'bi-clipboard-x' : 'bi-search'}`}></i>
                    </span>
                    <div className="gt-empty-title">
                        {jobs.length === 0 ? 'No jobs assigned yet' : 'No matching jobs'}
                    </div>
                    <p className="gt-empty-text">
                        {jobs.length === 0
                            ? 'Jobs assigned to you will show up here.'
                            : 'Try another search or filter.'}
                    </p>
                    {jobs.length > 0 && (
                        <button type="button" className="gt-reset" onClick={() => { setQuery(''); setFilter('all'); }}>
                            Clear filters
                        </button>
                    )}
                </div>
            ) : (
                <div className="gt-list">
                    {visibleJobs.map((job) => {
                        const st = statusMeta(job.work_status);
                        const progress = Math.max(0, Math.min(100, Number(job.progress) || 0));
                        const isJob = Boolean(job.job_number);
                        const end = job.end_date ? new Date(job.end_date) : null;
                        const overdue = end && st.key !== 'completed' && end < today;
                        const address = job.lead?.address;
                        const open = () => navigate(`/glazier/job-details/${job.id}`);

                        return (
                            <div
                                key={job.id}
                                role="button"
                                tabIndex={0}
                                className={`gt-card gt-task ${st.cls}`}
                                onClick={open}
                                onKeyDown={(e) => { if (e.key === 'Enter') open(); }}
                            >
                                <div className="gt-task-top">
                                    <div className="gt-ids">
                                        <span className={`gt-tag ${isJob ? 'job' : 'lead'}`}>{isJob ? 'Job' : 'Lead'}</span>
                                        <span className="gt-no">#{jobNumber(job)}</span>
                                    </div>
                                    <span className={`gt-status ${st.cls}`}>
                                        <span className="gt-status-dot" />
                                        {st.label}
                                    </span>
                                </div>

                                <h3 className="gt-task-title" title={job.title}>{job.title}</h3>

                                {job.lead?.client_name && (
                                    <div className="gt-meta">
                                        <i className="bi bi-person"></i>
                                        <span className="gt-ellipsis">{job.lead.client_name}</span>
                                    </div>
                                )}
                                <div className="gt-meta gt-meta-address">
                                    <i className="bi bi-geo-alt"></i>
                                    <span>{address || 'No address provided'}</span>
                                </div>

                                <div className="gt-progress">
                                    <div className="gt-progress-head">
                                        <span>Completion</span>
                                        <strong>{progress}%</strong>
                                    </div>
                                    <div className="gt-bar">
                                        <div className="gt-bar-fill" style={{ width: `${progress}%` }} />
                                    </div>
                                </div>

                                <div className="gt-foot">
                                    <span className={`gt-due ${overdue ? 'overdue' : ''}`}>
                                        <i className={`bi ${overdue ? 'bi-exclamation-circle' : 'bi-calendar-check'}`}></i>
                                        {end ? `${overdue ? 'Overdue · ' : 'Due '}${shortDate(job.end_date)}` : 'No due date'}
                                    </span>
                                    <span className="gt-link">
                                        View details <i className="bi bi-chevron-right"></i>
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <style>{`
                .gt-page { --gt-navy: #34497e; --gt-text: #2f3542; --gt-muted: #8a94a6; --gt-border: #eef1f5; color: var(--gt-text); }
                .min-w-0 { min-width: 0; }
                .gt-ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }

                /* heading */
                .gt-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
                .gt-title { font-size: 1.25rem; font-weight: 700; margin: 0; }
                .gt-sub { font-size: .8rem; color: var(--gt-muted); margin: 2px 0 0; }
                .gt-icon-btn { width: 38px; height: 38px; flex-shrink: 0; border-radius: 12px; border: 1px solid #e5e9f0; background: #fff; color: var(--gt-navy); display: flex; align-items: center; justify-content: center; }
                .gt-icon-btn:hover:not(:disabled) { background: #f4f6fa; }

                /* toolbar */
                .gt-toolbar { display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px; }
                .gt-search {
                    display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 14px;
                    background: #fff; border: 1px solid #e5e9f0; border-radius: 14px; color: #9aa3b2;
                    transition: border-color .15s ease, box-shadow .15s ease;
                }
                .gt-search:focus-within { border-color: var(--gt-navy); box-shadow: 0 0 0 3px rgba(52,73,126,.10); }
                .gt-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .88rem; color: var(--gt-text); }
                .gt-clear { border: 0; background: none; padding: 0; color: #b6bfcc; display: flex; }
                .gt-filters { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
                .gt-filters::-webkit-scrollbar { display: none; }
                .gt-filter {
                    flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px;
                    border-radius: 999px; border: 1px solid #e5e9f0; background: #fff; color: #5b6575;
                    font-size: .8rem; font-weight: 600; transition: all .15s ease;
                }
                .gt-filter-count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: #f1f4f9; color: #6b7280; font-size: .7rem; display: inline-flex; align-items: center; justify-content: center; }
                .gt-filter.active { background: var(--gt-navy); border-color: var(--gt-navy); color: #fff; box-shadow: 0 6px 14px rgba(52,73,126,.22); }
                .gt-filter.active .gt-filter-count { background: rgba(255,255,255,.2); color: #fff; }

                /* list: 1 column on phones, 2 on wide screens */
                .gt-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
                @media (min-width: 992px) { .gt-list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
                @media (min-width: 768px) { .gt-toolbar { flex-direction: row; align-items: center; } .gt-search { flex: 1; max-width: 420px; } }

                .gt-card { background: #fff; border: 1px solid var(--gt-border); border-radius: 22px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05); }
                .gt-task { position: relative; padding: 16px; cursor: pointer; display: flex; flex-direction: column; transition: transform .15s ease, box-shadow .15s ease; overflow: hidden; }
                .gt-task::before { content: ''; position: absolute; left: 0; top: 18px; bottom: 18px; width: 4px; border-radius: 0 4px 4px 0; background: #f0b54a; }
                .gt-task.live::before { background: var(--gt-navy); }
                .gt-task.done::before { background: #1f8a4c; }
                .gt-task:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(16,24,40,.08); }
                .gt-task:focus-visible { outline: 2px solid var(--gt-navy); outline-offset: 2px; }

                .gt-task-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
                .gt-ids { display: flex; align-items: center; gap: 8px; min-width: 0; }
                .gt-tag { font-size: .62rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; text-transform: uppercase; letter-spacing: .04em; }
                .gt-tag.job { background: rgba(52,73,126,.10); color: var(--gt-navy); }
                .gt-tag.lead { background: #fff4e0; color: #b36b00; }
                .gt-no { font-size: .82rem; font-weight: 700; color: #4b5563; font-variant-numeric: tabular-nums; }

                .gt-status { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; padding: 4px 10px; border-radius: 999px; font-size: .72rem; font-weight: 700; }
                .gt-status-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
                .gt-status.pending { background: #fff4e0; color: #b36b00; }
                .gt-status.live { background: rgba(52,73,126,.10); color: var(--gt-navy); }
                .gt-status.live .gt-status-dot { animation: gtPulse 1.6s infinite; }
                .gt-status.done { background: #e7f6ec; color: #1f8a4c; }

                .gt-task-title { font-size: 1.02rem; font-weight: 700; margin: 0 0 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .gt-meta { display: flex; align-items: flex-start; gap: 7px; font-size: .82rem; color: #6b7280; min-width: 0; margin-bottom: 4px; }
                .gt-meta i { color: #9aa3b2; margin-top: 1px; flex-shrink: 0; }
                .gt-meta-address span { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.4; }

                .gt-progress { margin: 12px 0 0; }
                .gt-progress-head { display: flex; justify-content: space-between; font-size: .74rem; color: var(--gt-muted); margin-bottom: 6px; }
                .gt-progress-head strong { color: var(--gt-text); }
                .gt-bar { height: 8px; border-radius: 99px; background: #eef1f5; overflow: hidden; }
                .gt-bar-fill { height: 100%; border-radius: 99px; background: linear-gradient(90deg, #4a64a3, var(--gt-navy)); transition: width .4s ease; }
                .gt-task.done .gt-bar-fill { background: linear-gradient(90deg, #2fa36f, #1f8a4c); }
                .gt-task.pending .gt-bar-fill { background: linear-gradient(90deg, #f6c26b, #e09a1f); }

                .gt-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: auto; padding-top: 12px; border-top: 1px solid var(--gt-border); }
                .gt-progress + .gt-foot { margin-top: 14px; }
                .gt-due { display: inline-flex; align-items: center; gap: 6px; font-size: .76rem; font-weight: 600; color: #6b7280; padding: 4px 10px; border-radius: 10px; background: #f6f8fb; white-space: nowrap; }
                .gt-due i { color: var(--gt-navy); }
                .gt-due.overdue { background: #fdecec; color: #c62828; }
                .gt-due.overdue i { color: #c62828; }
                .gt-link { display: inline-flex; align-items: center; gap: 4px; font-size: .78rem; font-weight: 600; color: var(--gt-navy); white-space: nowrap; }

                /* empty */
                .gt-empty { padding: 36px 20px; text-align: center; display: flex; flex-direction: column; align-items: center; }
                .gt-empty-icon { width: 58px; height: 58px; border-radius: 18px; background: #f1f4f9; color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; margin-bottom: 12px; }
                .gt-empty-title { font-weight: 700; font-size: 1rem; margin-bottom: 4px; }
                .gt-empty-text { font-size: .82rem; color: var(--gt-muted); margin: 0 0 12px; }
                .gt-reset { border: 1px solid #e5e9f0; background: #fff; border-radius: 10px; padding: 7px 14px; font-size: .8rem; font-weight: 600; color: var(--gt-navy); }

                /* skeleton / animation */
                .gt-skel { border-radius: 8px; background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%); background-size: 200% 100%; animation: gtShimmer 1.4s infinite; }
                .gt-spin { display: inline-block; animation: gtSpin .8s linear infinite; }
                @keyframes gtShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
                @keyframes gtSpin { to { transform: rotate(360deg); } }
                @keyframes gtPulse { 0%, 100% { opacity: 1; } 50% { opacity: .4; } }
                @media (prefers-reduced-motion: reduce) { .gt-task, .gt-bar-fill { transition: none; } .gt-skel, .gt-status-dot { animation: none; } }
            `}</style>
        </div>
    );
};

export default GlazierTasks;