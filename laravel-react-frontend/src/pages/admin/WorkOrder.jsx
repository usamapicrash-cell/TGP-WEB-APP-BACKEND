import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import WorkOrderDetailView from './workorder/WorkOrderDetailView';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const GREEN = '#2ca01c';

const STATUS_FILTERS = [
    { key: 'ALL', label: 'All' },
    { key: 'PENDING', label: 'Pending' },
    { key: 'IN-PROGRESS', label: 'In progress' },
    { key: 'COMPLETED', label: 'Completed' },
];

const STEPS = [
    { label: 'Pre-approval', cat: 'Pre-Approval', icon: 'bi-file-earmark-check' },
    { label: 'Pre-install', cat: 'Pre-Install', icon: 'bi-box-seam' },
    { label: 'Install', cat: 'Install In Progress', icon: 'bi-tools' },
    { label: 'Done', cat: 'Install Completed', icon: 'bi-house-check' },
];

// work_status -> pill rang
const statusPill = (raw) => {
    const s = (raw || 'PENDING').toUpperCase().replace(/_/g, '-');
    if (s === 'COMPLETED') return { label: s, color: '#15803d', bg: '#dcfce7' };
    if (s === 'IN-PROGRESS') return { label: s, color: BRAND_NAVY, bg: BRAND_TINT };
    return { label: s, color: '#b45309', bg: '#fef3c7' };
};

const getStepStatus = (checklist, categoryName) => {
    if (!checklist || !Array.isArray(checklist)) return 'pending';
    const categoryItems = checklist.filter((item) => item.category === categoryName);
    if (categoryItems.length === 0) return 'pending';

    const allDone = categoryItems.every((item) => item.completed);
    const someDone = categoryItems.some((item) => item.completed);

    if (allDone) return 'completed';
    if (someDone) return 'active';
    return 'pending';
};

const CardSkeleton = () => (
    <div className="wo-card wo-card-skel">
        <div>
            <div className="skeleton-box mb-2" style={{ width: '40%', height: '10px' }} />
            <div className="skeleton-box mb-2" style={{ width: '70%', height: '14px' }} />
            <div className="skeleton-box" style={{ width: '55%', height: '10px' }} />
        </div>
        <div className="skeleton-box" style={{ width: '100%', height: '30px' }} />
        <div className="skeleton-box" style={{ width: '100%', height: '10px' }} />
        <div className="skeleton-box" style={{ width: '90px', height: '34px', borderRadius: '10px' }} />
    </div>
);

const WorkOrder = () => {
    const { id: jobIdFromUrl } = useParams();
    const navigate = useNavigate();

    const [jobs, setJobs] = useState([]);
    const [executives, setExecutives] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(false);
    const [detailLoading, setDetailLoading] = useState(false);
    const [selectedOrder, setSelectedOrder] = useState(null);

    // --- Filter States ---
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [glazierFilter, setGlazierFilter] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');

    // --- Fetch Glaziers for Filter Dropdown ---
    const fetchGlaziers = useCallback(async () => {
        try {
            const res = await api.get('/users?role=glazier');
            setExecutives(res.data);
        } catch (err) {
            console.error('Error fetching glaziers:', err);
        }
    }, []);

    // --- Fetch Jobs List ---
    const fetchJobs = useCallback(async () => {
        try {
            setLoading(true);
            setFetchError(false);
            const response = await api.get('/jobs');
            setJobs(response.data);
        } catch (err) {
            console.error('Error fetching jobs:', err);
            setFetchError(true);
        } finally {
            setLoading(false);
        }
    }, []);

    // --- Fetch Single Job Detail on Refresh ---
    const fetchJobDetail = useCallback(
        async (id) => {
            try {
                setDetailLoading(true);
                const response = await api.get(`/jobs/${id}`);
                setSelectedOrder(response.data.job || response.data);
            } catch (err) {
                console.error('Error fetching job detail:', err);
                navigate('/admin/work-orders', { replace: true });
            } finally {
                setDetailLoading(false);
            }
        },
        [navigate]
    );

    useEffect(() => {
        fetchGlaziers();
    }, [fetchGlaziers]);

    useEffect(() => {
        if (jobIdFromUrl) {
            fetchJobDetail(jobIdFromUrl);
        } else {
            setSelectedOrder(null);
            fetchJobs();
        }
    }, [jobIdFromUrl, fetchJobs, fetchJobDetail]);

    const handleSelectOrder = (job) => {
        setSelectedOrder(job);
        navigate(`/admin/work-orders/${job.id}`);
    };

    const handleBackToList = () => {
        setSelectedOrder(null);
        navigate('/admin/work-orders');
    };

    // Helper to safely extract all assigned glaziers from different relations
    const getJobGlaziers = useCallback((job) => {
        let list = [];
        if (job?.glaziers && Array.isArray(job.glaziers)) list = job.glaziers;
        else if (job?.gjob?.glaziers && Array.isArray(job.gjob.glaziers)) list = job.gjob.glaziers;
        else if (job?.gjob?.glazier) list = [job.gjob.glazier];
        else if (job?.glazier) list = [job.glazier];

        // Remove duplicates based on id
        return Array.from(new Set(list.map((g) => g.id || g))).map((id) => list.find((g) => (g.id || g) === id));
    }, []);

    const filteredJobs = useMemo(() => {
        const q = searchQuery.toLowerCase();
        return jobs.filter((job) => {
            const matchesStatus =
                statusFilter === 'ALL' || (job.work_status && job.work_status.toUpperCase() === statusFilter);

            const matchesSearch =
                (job.job_number && job.job_number.toLowerCase().includes(q)) ||
                (job.title && job.title.toLowerCase().includes(q)) ||
                (job.lead?.client_name && job.lead.client_name.toLowerCase().includes(q)) ||
                (job.lead?.lead_number && job.lead.lead_number.toLowerCase().includes(q));

            const jobGlaziers = getJobGlaziers(job);
            const matchesGlazier =
                glazierFilter === 'ALL' || jobGlaziers.some((g) => String(g.id || g) === String(glazierFilter));

            return matchesStatus && matchesSearch && matchesGlazier;
        });
    }, [jobs, statusFilter, searchQuery, glazierFilter, getJobGlaziers]);

    // Status tabs ke counts
    const counts = useMemo(() => {
        const c = { ALL: jobs.length };
        jobs.forEach((j) => {
            const k = (j.work_status || 'PENDING').toUpperCase();
            c[k] = (c[k] || 0) + 1;
        });
        return c;
    }, [jobs]);

    const isFiltering = statusFilter !== 'ALL' || glazierFilter !== 'ALL' || searchQuery.trim() !== '';

    const clearFilters = () => {
        setStatusFilter('ALL');
        setGlazierFilter('ALL');
        setSearchQuery('');
    };

    if (detailLoading) {
        return (
            <div className="p-5 text-center">
                <div className="spinner-border" style={{ color: BRAND_NAVY }} role="status"></div>
            </div>
        );
    }

    if (selectedOrder) {
        return <WorkOrderDetailView order={selectedOrder} onBack={handleBackToList} />;
    }

    return (
        <div className="wo-page container-fluid px-3 py-2 px-md-0 py-md-3">
            {/* ---------------- Page header ---------------- */}
            <div className="wo-head d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>Work Orders</h5>
                    <p className="text-muted mb-0" style={{ fontSize: '.75rem' }}>
                        Monitor all active jobs and their progress
                    </p>
                </div>
                <div className="d-flex align-items-center gap-2">
                    {!loading && (
                        <span className="wo-chip">
                            <i className="bi bi-clipboard-check"></i>
                            {isFiltering ? `${filteredJobs.length} of ${jobs.length}` : jobs.length}{' '}
                            {jobs.length === 1 ? 'order' : 'orders'}
                        </span>
                    )}
                    <button type="button" className="wo-icon-btn bordered" onClick={fetchJobs} disabled={loading} title="Refresh">
                        <i className={`bi bi-arrow-clockwise ${loading ? 'wo-spin' : ''}`}></i>
                    </button>
                </div>
            </div>

            {/* ---------------- Toolbar ---------------- */}
            <div className="wo-toolbar mb-2">
                <div className="wo-segment">
                    {STATUS_FILTERS.map((f) => (
                        <button
                            key={f.key}
                            type="button"
                            className={`wo-seg-btn ${statusFilter === f.key ? 'active' : ''}`}
                            onClick={() => setStatusFilter(f.key)}
                        >
                            <span>{f.label}</span>
                            {!loading && counts[f.key] > 0 && <span className="wo-seg-count">{counts[f.key]}</span>}
                        </button>
                    ))}
                </div>

                <div className="wo-filters">
                    <div className="wo-select">
                        <i className="bi bi-person-gear"></i>
                        <select value={glazierFilter} onChange={(e) => setGlazierFilter(e.target.value)}>
                            <option value="ALL">All glaziers</option>
                            {executives.map((exec) => (
                                <option key={exec.id} value={exec.id}>
                                    {exec.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="wo-search">
                        <i className="bi bi-search"></i>
                        <input
                            type="text"
                            placeholder="Search job, lead or client"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                        {searchQuery && (
                            <button type="button" className="wo-clear" onClick={() => setSearchQuery('')} title="Clear">
                                <i className="bi bi-x-lg"></i>
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* ---------------- List (andar scroll) ---------------- */}
            <div className="wo-list">
                {loading && [...Array(4)].map((_, i) => <CardSkeleton key={i} />)}

                {!loading && filteredJobs.length === 0 && (
                    <div className="wo-empty">
                        <div className="wo-empty-icon">
                            <i
                                className={`bi ${
                                    fetchError ? 'bi-exclamation-triangle' : isFiltering ? 'bi-search' : 'bi-clipboard-x'
                                }`}
                            ></i>
                        </div>
                        <div className="fw-semibold" style={{ fontSize: '.92rem', color: '#64748b' }}>
                            {fetchError
                                ? 'Unable to load work orders'
                                : isFiltering
                                ? 'No matching work orders'
                                : 'No work orders yet'}
                        </div>
                        <small style={{ color: '#94a3b8' }}>
                            {fetchError
                                ? 'Check your connection and try again'
                                : isFiltering
                                ? 'Try adjusting your filters or search'
                                : 'Jobs will appear here once leads are converted'}
                        </small>
                        {(fetchError || isFiltering) && (
                            <button
                                type="button"
                                className="wo-link-btn mt-2"
                                onClick={() => (fetchError ? fetchJobs() : clearFilters())}
                            >
                                {fetchError ? 'Try again' : 'Clear filters'}
                            </button>
                        )}
                    </div>
                )}

                {!loading &&
                    filteredJobs.map((job) => {
                        const assignedGlaziers = getJobGlaziers(job);
                        const pill = statusPill(job.work_status);
                        const progress = Math.max(0, Math.min(100, Number(job.progress) || 0));
                        const shownGlaziers = assignedGlaziers.slice(0, 2);
                        const extraGlaziers = assignedGlaziers.length - shownGlaziers.length;

                        return (
                            <div
                                key={job.id}
                                className="wo-card"
                                onClick={() => handleSelectOrder(job)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSelectOrder(job);
                                }}
                            >
                                {/* Info */}
                                <div className="wo-info">
                                    <div className="wo-ids">
                                        <span className="wo-lead">{job.lead?.lead_number || 'LD-N/A'}</span>
                                        <span className="wo-job">{job.job_number}</span>
                                        <span className="wo-pill wo-pill-mobile" style={{ color: pill.color, backgroundColor: pill.bg }}>
                                            {pill.label}
                                        </span>
                                    </div>
                                    <div className="wo-title text-truncate">
                                        {job.title || (job.lead?.client_name ? `Job for ${job.lead.client_name}` : 'Job Request')}
                                    </div>
                                    <div className="wo-meta">
                                        <span className="text-truncate">
                                            <i className="bi bi-person"></i>
                                            {job.lead?.client_name || 'N/A'}
                                        </span>
                                        {job.lead?.job_address && (
                                            <span className="text-truncate wo-addr">
                                                <i className="bi bi-geo-alt"></i>
                                                {job.lead.job_address}
                                            </span>
                                        )}
                                    </div>
                                    <div className="wo-glaziers">
                                        {assignedGlaziers.length === 0 ? (
                                            <span className="wo-unassigned">
                                                <i className="bi bi-exclamation-circle"></i> No glaziers assigned
                                            </span>
                                        ) : (
                                            <>
                                                {shownGlaziers.map((g, idx) => (
                                                    <span key={g.id || idx} className="wo-gchip">
                                                        <i className="bi bi-person-fill"></i>
                                                        <span className="text-truncate">{g.name || g}</span>
                                                    </span>
                                                ))}
                                                {extraGlaziers > 0 && (
                                                    <span className="wo-gchip more" title={assignedGlaziers.slice(2).map((g) => g.name || g).join(', ')}>
                                                        +{extraGlaziers}
                                                    </span>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>

                                {/* Stepper */}
                                <div className="wo-steps">
                                    {STEPS.map((step) => {
                                        const status = getStepStatus(job.checklist_data, step.cat);
                                        return (
                                            <div key={step.cat} className={`wo-step ${status}`}>
                                                <div className="wo-step-icon">
                                                    <i className={`bi ${status === 'completed' ? 'bi-check-lg' : step.icon}`}></i>
                                                </div>
                                                <div className="wo-step-label">{step.label}</div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Progress */}
                                <div className="wo-progress">
                                    <div className="d-flex justify-content-between align-items-center mb-1">
                                        <span className="wo-prog-label">Progress</span>
                                        <span className="wo-prog-value">{progress}%</span>
                                    </div>
                                    <div className="wo-bar">
                                        <div
                                            className="wo-bar-fill"
                                            style={{ width: `${progress}%`, backgroundColor: progress === 100 ? GREEN : BRAND_NAVY }}
                                        />
                                    </div>
                                </div>

                                {/* Status + action */}
                                <div className="wo-side">
                                    <span className="wo-pill wo-pill-desktop" style={{ color: pill.color, backgroundColor: pill.bg }}>
                                        {pill.label}
                                    </span>
                                    <button type="button" className="wo-view-btn">
                                        View <i className="bi bi-arrow-right"></i>
                                    </button>
                                </div>
                            </div>
                        );
                    })}
            </div>

            <style>{`
                /* ===== Page: normal scroll ===== */
                // .wo-page { background-color: #f8f9fa; }
                .wo-head, .wo-toolbar { flex-shrink: 0; }

                .wo-chip {
                    display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: 999px;
                    font-size: .75rem; font-weight: 600; background: ${BRAND_TINT}; color: ${BRAND_NAVY};
                    border: 1px solid rgba(43,58,103,.15);
                }
                .wo-icon-btn {
                    width: 34px; height: 34px; border: 0; border-radius: 10px; background: transparent; color: #64748b;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .95rem;
                    transition: background-color .15s ease, color .15s ease;
                }
                .wo-icon-btn.bordered { background: #fff; border: 1px solid #e5e9f0; }
                .wo-icon-btn:hover:not(:disabled) { background: #f1f3f5; color: ${DARK_TEXT}; }
                .wo-icon-btn:disabled { opacity: .5; }
                .wo-spin { animation: wo-spin-a .8s linear infinite; }
                @keyframes wo-spin-a { to { transform: rotate(360deg); } }

                /* ===== Toolbar ===== */
                .wo-toolbar {
                    display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
                    padding: 8px 10px; background: #fff; border: 1px solid #eef1f5; border-radius: 16px;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04);
                }
                .wo-segment { display: inline-flex; gap: 4px; padding: 3px; background: #f1f3f5; border-radius: 12px; max-width: 100%; overflow-x: auto; }
                .wo-seg-btn {
                    display: inline-flex; align-items: center; gap: 6px; border: 0; background: transparent; color: #6c757d;
                    padding: 5px 12px; border-radius: 9px; font-size: .76rem; font-weight: 600; white-space: nowrap; transition: all .15s ease;
                }
                .wo-seg-btn:hover:not(.active) { color: ${DARK_TEXT}; }
                .wo-seg-btn.active { background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 2px 6px rgba(43,58,103,.3); }
                .wo-seg-count {
                    min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; font-size: .62rem; font-weight: 700;
                    background: rgba(0,0,0,.07); display: inline-flex; align-items: center; justify-content: center;
                }
                .wo-seg-btn.active .wo-seg-count { background: rgba(255,255,255,.22); }

                .wo-filters { display: flex; align-items: center; gap: 8px; flex: 1; justify-content: flex-end; min-width: 0; }
                .wo-select, .wo-search {
                    display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 10px;
                    background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 12px; color: #94a3b8;
                    transition: border-color .2s ease, box-shadow .2s ease, background-color .2s ease;
                }
                .wo-select { flex-shrink: 0; }
                .wo-search { flex: 1; max-width: 280px; min-width: 0; }
                .wo-select:focus-within, .wo-search:focus-within { border-color: ${BRAND_BLUE}; background: #fff; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .wo-select select, .wo-search input {
                    border: 0; outline: 0; background: transparent; font-size: .8rem; color: ${DARK_TEXT}; min-width: 0;
                }
                .wo-select select { padding-right: 4px; cursor: pointer; max-width: 150px; }
                .wo-search input { flex: 1; }
                .wo-clear {
                    border: 0; background: transparent; color: #94a3b8; width: 24px; height: 24px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .7rem; flex-shrink: 0;
                }
                .wo-clear:hover { background: #e9edf3; color: ${DARK_TEXT}; }

                /* ===== List ===== */
                .wo-list { padding: 4px 2px 8px; margin-top: 4px; }
                .wo-list::-webkit-scrollbar { width: 5px; }
                .wo-list::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }

                .wo-card {
                    display: grid; align-items: center; column-gap: 20px;
                    grid-template-columns: minmax(220px, 1.7fr) minmax(260px, 1.4fr) 150px 150px;
                    padding: 12px 18px; margin-bottom: 10px; background: #fff; border: 1px solid #eef1f5; border-radius: 16px; cursor: pointer;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 4px 14px rgba(16,24,40,.04);
                    transition: border-color .15s ease, box-shadow .15s ease, transform .1s ease;
                }
                .wo-card:hover { border-color: rgba(43,58,103,.25); box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 22px rgba(16,24,40,.08); }
                .wo-card:focus-visible { outline: 2px solid ${BRAND_BLUE}; outline-offset: 2px; }
                .wo-card-skel { cursor: default; pointer-events: none; }

                .wo-info { min-width: 0; }
                .wo-ids { display: flex; align-items: center; gap: 8px; margin-bottom: 2px; }
                .wo-lead {
                    padding: 1px 8px; border-radius: 6px; background: #f8fafc; border: 1px solid #e5e9f0; color: #64748b;
                    font-size: .64rem; font-weight: 700; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                }
                .wo-job { font-size: .75rem; font-weight: 700; color: ${DARK_TEXT}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
                .wo-title { font-weight: 700; font-size: .95rem; color: ${DARK_TEXT}; line-height: 1.25; }
                .wo-meta { display: flex; align-items: center; gap: 14px; font-size: .74rem; color: #7b8794; margin-top: 2px; min-width: 0; }
                .wo-meta > span { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
                .wo-meta i { color: #b0b9c6; flex-shrink: 0; }
                .wo-addr { flex: 1; }
                .wo-glaziers { display: flex; align-items: center; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
                .wo-gchip {
                    display: inline-flex; align-items: center; gap: 4px; max-width: 140px; padding: 2px 9px; border-radius: 999px;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .66rem; font-weight: 700;
                }
                .wo-gchip.more { background: #f1f3f5; color: #64748b; }
                .wo-unassigned { font-size: .7rem; color: #ed6a10; font-weight: 600; }

                /* ===== Compact stepper ===== */
                .wo-steps { display: flex; align-items: flex-start; }
                .wo-step { position: relative; flex: 1; display: flex; flex-direction: column; align-items: center; min-width: 0; }
                .wo-step + .wo-step::before {
                    content: ''; position: absolute; top: 11px; right: 50%; width: 100%; height: 2px; background: #e2e8f0; z-index: 0;
                }
                .wo-step.completed::before, .wo-step.active::before { background: ${BRAND_NAVY}; }
                .wo-step-icon {
                    position: relative; z-index: 1; width: 24px; height: 24px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .68rem;
                    background: #fff; border: 2px solid #cbd5e1; color: #94a3b8; transition: all .2s ease;
                }
                .wo-step.active .wo-step-icon { border-color: ${BRAND_NAVY}; color: ${BRAND_NAVY}; background: #eef2fa; }
                .wo-step.completed .wo-step-icon { border-color: ${BRAND_NAVY}; background: ${BRAND_NAVY}; color: #fff; }
                .wo-step-label {
                    margin-top: 4px; font-size: .56rem; font-weight: 700; letter-spacing: .03em; text-transform: uppercase;
                    color: #94a3b8; text-align: center; white-space: nowrap;
                }
                .wo-step.active .wo-step-label, .wo-step.completed .wo-step-label { color: ${DARK_TEXT}; }

                /* ===== Progress ===== */
                .wo-prog-label { font-size: .68rem; font-weight: 600; color: #94a3b8; }
                .wo-prog-value { font-size: .78rem; font-weight: 700; color: ${DARK_TEXT}; }
                .wo-bar { height: 6px; background: #f1f5f9; border-radius: 10px; overflow: hidden; }
                .wo-bar-fill { height: 100%; border-radius: 10px; transition: width .3s ease; }

                /* ===== Status + button ===== */
                .wo-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
                .wo-pill {
                    display: inline-flex; align-items: center; padding: 3px 10px; border-radius: 999px;
                    font-size: .62rem; font-weight: 700; letter-spacing: .04em; white-space: nowrap;
                }
                .wo-pill-mobile { display: none; margin-left: auto; }
                .wo-view-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 16px;
                    border: 0; border-radius: 12px; background: ${BRAND_NAVY}; color: #fff; font-size: .78rem; font-weight: 700;
                    box-shadow: 0 4px 10px rgba(16,24,40,.12); transition: filter .15s ease, transform .1s ease;
                }
                .wo-card:hover .wo-view-btn { filter: brightness(1.12); }
                .wo-view-btn:active { transform: scale(.97); }

                /* ===== Empty ===== */
                .wo-empty {
                    min-height: 300px; display: flex; flex-direction: column; align-items: center; justify-content: center;
                    text-align: center; padding: 24px; gap: 4px; background: #fff; border: 1px solid #eef1f5; border-radius: 16px;
                }
                .wo-empty-icon {
                    width: 64px; height: 64px; border-radius: 50%; background: #f1f5f9; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1.6rem; margin-bottom: 8px;
                }
                .wo-link-btn {
                    border: 0; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-weight: 700; font-size: .8rem;
                    padding: 7px 16px; border-radius: 999px;
                }

                .skeleton-box {
                    border-radius: 6px;
                    background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
                    background-size: 200% 100%;
                    animation: wo-shimmer 1.4s infinite;
                }
                @keyframes wo-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                /* ===== Laptop chhota: progress + side tight ===== */
                @media (max-width: 1199.98px) {
                    .wo-card { grid-template-columns: minmax(200px, 1.6fr) minmax(220px, 1.3fr) 120px 110px; column-gap: 14px; padding: 12px 14px; }
                    .wo-view-btn { padding: 0 12px; }
                }

                /* ===== Tablet / mobile: card stack ===== */
                @media (max-width: 899.98px) {
                    .wo-toolbar { flex-direction: column; align-items: stretch; gap: 8px; }
                    .wo-filters { justify-content: stretch; }
                    .wo-select { flex: 0 0 auto; }
                    .wo-search { max-width: none; }

                    .wo-card {
                        grid-template-columns: 1fr auto; row-gap: 12px; column-gap: 12px; padding: 14px;
                        grid-template-areas:
                            "info   info"
                            "steps  steps"
                            "prog   side";
                    }
                    .wo-info { grid-area: info; }
                    .wo-steps { grid-area: steps; }
                    .wo-progress { grid-area: prog; }
                    .wo-side { grid-area: side; flex-direction: row; align-items: center; }
                    .wo-pill-desktop { display: none; }
                    .wo-pill-mobile { display: inline-flex; }
                    .wo-card-skel { grid-template-columns: 1fr; grid-template-areas: none; }
                }

                @media (max-width: 575.98px) {
                    .wo-page { padding-left: 10px !important; padding-right: 10px !important; }

                    /* header: title upar, chip + refresh neeche ek row me */
                    .wo-head > div:first-child { flex: 1 1 100%; }
                    .wo-head > div:last-child { width: 100%; }
                    .wo-head > div:last-child .wo-chip { flex: 1; justify-content: center; }

                    /* status tabs: ek row me fit, scroll nahi */
                    .wo-toolbar { padding: 8px; }
                    .wo-segment { display: flex; width: 100%; overflow: hidden; }
                    .wo-seg-btn { flex: 1 1 0; min-width: 0; justify-content: center; padding: 6px 2px; font-size: .72rem; }
                    .wo-seg-count { display: none; }

                    /* filters: glazier aur search upar-neeche, poori width */
                    .wo-filters { flex-direction: column; align-items: stretch; width: 100%; gap: 8px; }
                    .wo-select, .wo-search { width: 100%; max-width: 100%; flex: 0 0 auto; }
                    .wo-select select { flex: 1; width: 100%; max-width: none; }
                    .wo-search input { width: 100%; }

                    /* card */
                    .wo-meta { flex-direction: column; align-items: flex-start; gap: 2px; }
                    .wo-addr { width: 100%; }
                    .wo-step-label { white-space: normal; font-size: .54rem; letter-spacing: 0; line-height: 1.15; padding: 0 2px; }
                }
            `}</style>
        </div>
    );
};

export default WorkOrder;