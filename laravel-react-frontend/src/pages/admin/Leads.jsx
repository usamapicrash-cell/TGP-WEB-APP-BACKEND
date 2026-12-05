import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import CreateLeadModal from './modal/CreateLeadModal';
import LeadDetailView from './lead/LeadDetailView';
import LeadTypeModal from './modal/LeadTypeModal';
import Pagination from '../../components/Pagination';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const RED = '#d52b1e';

const STATUS_FILTERS = [
    { key: '', label: 'All' },
    { key: 'lead', label: 'Lead' },
    { key: 'quote', label: 'Quote' },
    { key: 'won', label: 'Won' },
];

// Stat tile = source filter bhi (click karo to filter lag jata hai)
const STAT_TILES = [
    { key: 'website', source: 'Website', label: 'Website forms', icon: 'bi-globe', color: '#0288d1', bg: '#e1f5fe' },
    { key: 'call', source: 'Call', label: 'From calls', icon: 'bi-telephone', color: '#ef6c00', bg: '#fff3e0' },
    { key: 'email', source: 'Email', label: 'Email inquiries', icon: 'bi-envelope', color: '#7b1fa2', bg: '#f3e5f5' },
    { key: 'manual', source: 'Manual', label: 'Manual', icon: 'bi-person-plus', color: '#616161', bg: '#f1f3f5' },
];

const getSourceBadge = (source) => {
    switch (source?.toLowerCase()) {
        case 'website': return { bg: '#e1f5fe', text: '#0288d1' };
        case 'call': return { bg: '#fff3e0', text: '#ef6c00' };
        case 'email': return { bg: '#f3e5f5', text: '#7b1fa2' };
        default: return { bg: '#f5f5f5', text: '#616161' };
    }
};

const getStatusPill = (status) => {
    switch ((status || '').toLowerCase()) {
        case 'won': return { color: '#15803d', bg: '#dcfce7' };
        case 'quote': return { color: BRAND_NAVY, bg: BRAND_TINT };
        case 'lead': return { color: '#b45309', bg: '#fef3c7' };
        default: return { color: '#64748b', bg: '#f1f5f9' };
    }
};

const RowSkeleton = () => (
    <div className="ld-row ld-row-skel">
        <div className="skeleton-box" style={{ width: '70px', height: '14px' }} />
        <div>
            <div className="skeleton-box mb-2" style={{ width: '120px', height: '13px' }} />
            <div className="skeleton-box" style={{ width: '70px', height: '10px' }} />
        </div>
        <div className="skeleton-box" style={{ width: '70px', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '56px', height: '20px', borderRadius: '999px' }} />
        <div className="skeleton-box" style={{ width: '50px', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '90px', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '70px', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '70px', height: '20px', borderRadius: '999px' }} />
        <div className="skeleton-box" style={{ width: '60px', height: '26px', borderRadius: '10px' }} />
    </div>
);

const AdminLeads = () => {
    const { id: leadIdFromUrl } = useParams(); // URL parameter extraction
    const navigate = useNavigate();

    const [leads, setLeads] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(false);
    const [detailLoading, setDetailLoading] = useState(false);
    const [pagination, setPagination] = useState({});
    const [stats, setStats] = useState({ website: 0, call: 0, email: 0, manual: 0 });

    // Filter & Page States
    const [searchInput, setSearchInput] = useState(''); // typing
    const [search, setSearch] = useState(''); // debounced, API ko jata hai
    const [status, setStatus] = useState('');
    const [source, setSource] = useState('');
    const [page, setPage] = useState(1);

    const [showModal, setShowModal] = useState(false);
    const [selectedLead, setSelectedLead] = useState(null);
    const [showTypeModal, setShowTypeModal] = useState(false);

    // Search debounce: har keystroke par API call nahi
    useEffect(() => {
        const t = setTimeout(() => {
            setSearch(searchInput);
            setPage(1);
        }, 400);
        return () => clearTimeout(t);
    }, [searchInput]);

    // --- Fetch Leads List ---
    const fetchLeads = useCallback(async () => {
        try {
            setLoading(true);
            setFetchError(false);
            const response = await api.get('/leads', {
                params: {
                    page,
                    search,
                    status,
                    source,
                    _t: Date.now(),
                },
            });
            setLeads(response.data.data || []);
            setPagination(response.data);
            if (response.data.stats) setStats(response.data.stats);
        } catch (err) {
            console.error('Error fetching leads:', err);
            setFetchError(true);
        } finally {
            setLoading(false);
        }
    }, [page, search, status, source]);

    // --- Fetch Single Lead Detail on Refresh ---
    const fetchLeadDetail = useCallback(
        async (id) => {
            try {
                setDetailLoading(true);
                const response = await api.get(`/leads/${id}`);
                setSelectedLead(response.data.lead || response.data);
            } catch (err) {
                console.error('Error fetching lead detail:', err);
                navigate('/admin/leads', { replace: true });
            } finally {
                setDetailLoading(false);
            }
        },
        [navigate]
    );

    // Handles URL change and syncs state (Handles Refresh Case)
    useEffect(() => {
        if (leadIdFromUrl) {
            fetchLeadDetail(leadIdFromUrl);
        } else {
            setSelectedLead(null);
            fetchLeads();
        }
    }, [leadIdFromUrl, fetchLeads, fetchLeadDetail]);

    // Single Lead select handler
    const handleSelectLead = (lead) => {
        setSelectedLead(lead);
        navigate(`/admin/leads/${lead.id}`);
    };

    // Close Detail View handler
    const handleBackToList = () => {
        setSelectedLead(null);
        navigate('/admin/leads');
    };

    const handleDeleteLead = async (leadId) => {
        if (!window.confirm('Are you sure you want to delete this lead?')) return;

        try {
            await api.delete(`/leads/${leadId}`);

            // Agar aap list view mein hain to leads state update karein
            setLeads((prevLeads) => prevLeads.filter((lead) => lead.id !== leadId));

            // Agar detail view khula hua hai to wapas list par chale jayein
            if (selectedLead) {
                handleBackToList();
            }
        } catch (err) {
            console.error('Error deleting lead:', err);
            alert('Failed to delete lead. Please try again.');
        }
    };

    const toggleSource = (s) => {
        setSource((prev) => (prev === s ? '' : s));
        setPage(1);
    };

    const isFiltering = searchInput.trim() !== '' || status !== '' || source !== '';

    const clearFilters = () => {
        setSearchInput('');
        setSearch('');
        setStatus('');
        setSource('');
        setPage(1);
    };

    if (detailLoading) {
        return (
            <div className="p-5 text-center">
                <div className="spinner-border" style={{ color: BRAND_NAVY }} role="status"></div>
            </div>
        );
    }

    if (selectedLead) {
        return (
            <div className="p-2 p-md-3">
                <LeadDetailView
                    key={selectedLead.id}
                    lead={selectedLead}
                    onBack={handleBackToList}
                    onJobCreated={handleBackToList}
                />
            </div>
        );
    }

    return (
        <div className="ld-page container-fluid px-3 py-2 px-md-4 py-md-3">
            {/* ---------------- Page header ---------------- */}
            <div className="ld-head d-flex align-items-center justify-content-between flex-wrap gap-2 mb-2">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>Leads &amp; Quotes</h5>
                    <p className="text-muted mb-0" style={{ fontSize: '.75rem' }}>
                        Manage incoming leads and convert them to active jobs
                    </p>
                </div>
                <div className="ld-head-actions">
                    <button type="button" className="ld-btn ghost" onClick={() => setShowTypeModal(true)}>
                        <i className="bi bi-gear"></i> Project types
                    </button>
                    <button type="button" className="ld-btn primary" onClick={() => setShowModal(true)}>
                        <i className="bi bi-plus-lg"></i> Create lead
                    </button>
                </div>
            </div>

            {/* ---------------- Stat tiles (click = source filter) ---------------- */}
            <div className="ld-stats mb-2">
                {STAT_TILES.map((t) => {
                    const active = source === t.source;
                    return (
                        <button
                            key={t.key}
                            type="button"
                            className={`ld-stat ${active ? 'active' : ''}`}
                            onClick={() => toggleSource(t.source)}
                            title={active ? 'Clear source filter' : `Show only ${t.source} leads`}
                        >
                            <span className="ld-stat-icon" style={{ color: t.color, backgroundColor: t.bg }}>
                                <i className={`bi ${t.icon}`}></i>
                            </span>
                            <span className="text-start">
                                <span className="ld-stat-value">{stats[t.key] ?? 0}</span>
                                <span className="ld-stat-label">{t.label}</span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* ---------------- Toolbar ---------------- */}
            <div className="ld-toolbar mb-2">
                <div className="ld-search">
                    <i className="bi bi-search"></i>
                    <input
                        type="text"
                        placeholder="Search leads"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                    />
                    {searchInput && (
                        <button type="button" className="ld-clear" onClick={() => setSearchInput('')} title="Clear">
                            <i className="bi bi-x-lg"></i>
                        </button>
                    )}
                </div>

                <div className="ld-segment">
                    {STATUS_FILTERS.map((f) => (
                        <button
                            key={f.key || 'all'}
                            type="button"
                            className={`ld-seg-btn ${status === f.key ? 'active' : ''}`}
                            onClick={() => {
                                setStatus(f.key);
                                setPage(1);
                            }}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>

                <div className="ld-select">
                    <i className="bi bi-funnel"></i>
                    <select
                        value={source}
                        onChange={(e) => {
                            setSource(e.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">All sources</option>
                        <option value="Website">Website</option>
                        <option value="Call">Call</option>
                        <option value="Email">Email</option>
                        <option value="Manual">Manual</option>
                    </select>
                </div>

                <button type="button" className="ld-icon-btn" onClick={fetchLeads} disabled={loading} title="Refresh">
                    <i className={`bi bi-arrow-clockwise ${loading ? 'ld-spin' : ''}`}></i>
                </button>
            </div>

            {/* ---------------- List card ---------------- */}
            <div className="ld-card">
                <div className="ld-row ld-thead">
                    <div>Lead</div>
                    <div>Client</div>
                    <div className="ld-c-type">Project type</div>
                    <div>Status</div>
                    <div>Value</div>
                    <div className="ld-c-phone">Phone</div>
                    <div className="ld-c-date">Date</div>
                    <div>Source</div>
                    <div className="text-end">Actions</div>
                </div>

                <div className="ld-body">
                    {loading && [...Array(6)].map((_, i) => <RowSkeleton key={i} />)}

                    {!loading && leads.length === 0 && (
                        <div className="ld-empty">
                            <div className="ld-empty-icon">
                                <i
                                    className={`bi ${
                                        fetchError ? 'bi-exclamation-triangle' : isFiltering ? 'bi-search' : 'bi-file-earmark-text'
                                    }`}
                                ></i>
                            </div>
                            <div className="fw-semibold" style={{ fontSize: '.92rem', color: '#64748b' }}>
                                {fetchError ? 'Unable to load leads' : isFiltering ? 'No leads match your filters' : 'No leads yet'}
                            </div>
                            <small style={{ color: '#94a3b8' }}>
                                {fetchError
                                    ? 'Check your connection and try again'
                                    : isFiltering
                                    ? 'Try a different search, status or source'
                                    : 'Create your first lead to get started'}
                            </small>
                            {(fetchError || isFiltering) && (
                                <button
                                    type="button"
                                    className="ld-link-btn mt-2"
                                    onClick={() => (fetchError ? fetchLeads() : clearFilters())}
                                >
                                    {fetchError ? 'Try again' : 'Clear filters'}
                                </button>
                            )}
                        </div>
                    )}

                    {!loading &&
                        leads.map((lead) => {
                            const src = getSourceBadge(lead.source);
                            const st = getStatusPill(lead.status);
                            return (
                                <div
                                    key={lead.id}
                                    className="ld-row ld-item"
                                    onClick={() => handleSelectLead(lead)}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSelectLead(lead);
                                    }}
                                >
                                    <div className="ld-cell ld-a-lead">
                                        <span className="ld-lead-no">{lead.lead_number}</span>
                                    </div>

                                    <div className="ld-cell ld-a-client">
                                        <div className="ld-client text-truncate">{lead.client_name}</div>
                                        <div className="ld-company text-truncate">{lead.company || 'No company'}</div>
                                    </div>

                                    <div className="ld-cell ld-c-type ld-a-type" data-label="Type">
                                        <span className="text-truncate">{lead.lead_type?.name || 'General'}</span>
                                    </div>

                                    <div className="ld-cell ld-a-status">
                                        <span className="ld-pill" style={{ color: st.color, backgroundColor: st.bg }}>
                                            {lead.status}
                                        </span>
                                    </div>

                                    <div className="ld-cell ld-a-value ld-value" data-label="Value">
                                        {lead.value ? `$${parseFloat(lead.value).toLocaleString()}` : '—'}
                                    </div>

                                    <div className="ld-cell ld-c-phone ld-a-phone" data-label="Phone">
                                        <span className="text-truncate">{lead.phone || '—'}</span>
                                    </div>

                                    <div className="ld-cell ld-c-date ld-a-date" data-label="Date">
                                        {lead.date || '—'}
                                    </div>

                                    <div className="ld-cell ld-a-source">
                                        <span className="ld-pill src" style={{ color: src.text, backgroundColor: src.bg }}>
                                            {lead.source || 'Manual'}
                                        </span>
                                    </div>

                                    <div className="ld-cell ld-a-actions">
                                        <button type="button" className="ld-view-btn" onClick={() => handleSelectLead(lead)}>
                                            View <i className="bi bi-arrow-right"></i>
                                        </button>
                                        <button
                                            type="button"
                                            className="ld-del-btn"
                                            title="Delete lead"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleDeleteLead(lead.id);
                                            }}
                                        >
                                            <i className="bi bi-trash3"></i>
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                </div>

                {/* Footer: pagination (iska apna "Showing x–y of z" text already hai) */}
                <div className="ld-foot">
                    <div className="ld-foot-pg">
                        <Pagination pagination={pagination} currentPage={page} onPageChange={(newPage) => setPage(newPage)} />
                    </div>
                </div>
            </div>

            {/* --- MODALS --- */}
            <CreateLeadModal show={showModal} onClose={() => setShowModal(false)} onLeadCreated={fetchLeads} />

            <LeadTypeModal show={showTypeModal} onClose={() => setShowTypeModal(false)} />

            <style>{`
                /* ===== Page: screen me fit, list ke andar scroll ===== */
                .ld-page {
                    --ld-offset: 110px; /* top navbar + parent padding — gap/scroll aaye to adjust karo */
                    height: calc(100vh - var(--ld-offset));
                    height: calc(100dvh - var(--ld-offset));
                    min-height: 480px;
                    display: flex; flex-direction: column;
                    background-color: #f8f9fa;
                }
                .ld-head, .ld-stats, .ld-toolbar { flex-shrink: 0; }

                /* ===== Buttons ===== */
                .ld-head-actions { display: flex; align-items: center; gap: 8px; }
                .ld-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
                    height: 40px; padding: 0 18px; border-radius: 14px; white-space: nowrap; font-weight: 700; font-size: .83rem;
                    transition: transform .1s ease, filter .15s ease, background-color .15s ease;
                }
                .ld-btn.primary { border: 0; background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 6px 14px rgba(16,24,40,.14); }
                .ld-btn.primary:hover { filter: brightness(1.1); }
                .ld-btn.ghost { border: 1.5px solid #e5e9f0; background: #fff; color: ${DARK_TEXT}; }
                .ld-btn.ghost:hover { background: #f6f8fb; }
                .ld-btn:active { transform: scale(.98); }

                /* ===== Stat tiles ===== */
                .ld-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
                .ld-stat {
                    display: flex; align-items: center; gap: 12px; padding: 10px 14px; background: #fff;
                    border: 1.5px solid #eef1f5; border-radius: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04);
                    transition: border-color .15s ease, box-shadow .15s ease, background-color .15s ease;
                }
                .ld-stat:hover { border-color: rgba(43,58,103,.25); }
                .ld-stat.active { border-color: ${BRAND_NAVY}; background: ${BRAND_TINT}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .ld-stat-icon {
                    width: 38px; height: 38px; border-radius: 12px; flex-shrink: 0; font-size: 1.05rem;
                    display: inline-flex; align-items: center; justify-content: center;
                }
                .ld-stat-value { display: block; font-size: 1.25rem; font-weight: 700; color: ${DARK_TEXT}; line-height: 1.1; }
                .ld-stat-label { display: block; font-size: .7rem; font-weight: 600; color: #94a3b8; margin-top: 1px; }

                /* ===== Toolbar ===== */
                .ld-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
                .ld-search, .ld-select {
                    display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px;
                    background: #fff; border: 1.5px solid #e5e9f0; border-radius: 12px; color: #94a3b8;
                    transition: border-color .2s ease, box-shadow .2s ease;
                }
                .ld-search { flex: 1; min-width: 200px; }
                .ld-search:focus-within, .ld-select:focus-within { border-color: ${BRAND_BLUE}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .ld-search input, .ld-select select {
                    border: 0; outline: 0; background: transparent; font-size: .84rem; color: ${DARK_TEXT}; min-width: 0;
                }
                .ld-search input { flex: 1; }
                .ld-select select { cursor: pointer; padding-right: 4px; }
                .ld-clear {
                    border: 0; background: transparent; color: #94a3b8; width: 26px; height: 26px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .72rem; flex-shrink: 0;
                }
                .ld-clear:hover { background: #e9edf3; color: ${DARK_TEXT}; }
                .ld-segment { display: inline-flex; gap: 4px; padding: 3px; background: #f1f3f5; border-radius: 12px; }
                .ld-seg-btn {
                    border: 0; background: transparent; color: #6c757d; padding: 6px 14px; border-radius: 9px;
                    font-size: .78rem; font-weight: 600; transition: all .15s ease;
                }
                .ld-seg-btn:hover:not(.active) { color: ${DARK_TEXT}; }
                .ld-seg-btn.active { background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 2px 6px rgba(43,58,103,.3); }
                .ld-icon-btn {
                    width: 40px; height: 40px; border: 1.5px solid #e5e9f0; border-radius: 12px; background: #fff; color: #64748b;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .95rem; flex-shrink: 0;
                }
                .ld-icon-btn:hover:not(:disabled) { background: #f1f3f5; color: ${DARK_TEXT}; }
                .ld-icon-btn:disabled { opacity: .5; }
                .ld-spin { animation: ld-spin-a .8s linear infinite; }
                @keyframes ld-spin-a { to { transform: rotate(360deg); } }

                /* ===== Card + rows ===== */
                .ld-card {
                    flex: 1; min-height: 0; display: flex; flex-direction: column; margin-top: 2px;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px; overflow: hidden;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }
                .ld-body { flex: 1; min-height: 0; overflow-y: auto; }
                .ld-body::-webkit-scrollbar { width: 5px; }
                .ld-body::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }

                .ld-row {
                    display: grid; align-items: center; column-gap: 14px;
                    grid-template-columns: 105px minmax(160px, 1.5fr) minmax(100px, .9fr) 80px 90px minmax(110px, 1fr) 95px 95px 125px;
                    padding: 9px 20px; border-bottom: 1px solid #f1f4f8;
                }
                .ld-thead {
                    flex-shrink: 0; padding-top: 11px; padding-bottom: 11px; background: #fcfdfe; border-bottom: 1px solid #eef1f5;
                    font-size: .64rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .ld-item { cursor: pointer; transition: background-color .15s ease; }
                .ld-item:hover { background: #f6f8fb; }
                .ld-item:focus-visible { outline: 2px solid ${BRAND_BLUE}; outline-offset: -2px; }
                .ld-cell { min-width: 0; display: flex; align-items: center; font-size: .8rem; color: #64748b; }
                .ld-a-client { flex-direction: column; align-items: flex-start; justify-content: center; }
                .ld-lead-no {
                    font-size: .76rem; font-weight: 700; color: ${BRAND_NAVY};
                    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
                }
                .ld-client { max-width: 100%; font-weight: 600; font-size: .88rem; color: ${DARK_TEXT}; line-height: 1.2; }
                .ld-company { max-width: 100%; font-size: .7rem; color: #94a3b8; margin-top: 1px; }
                .ld-value { font-weight: 700; color: ${DARK_TEXT}; }
                .ld-pill {
                    display: inline-flex; align-items: center; padding: 3px 10px; border-radius: 999px; white-space: nowrap;
                    font-size: .66rem; font-weight: 700; text-transform: capitalize;
                }
                .ld-pill.src { text-transform: uppercase; letter-spacing: .03em; font-size: .62rem; }

                .ld-a-actions { justify-content: flex-end; gap: 6px; }
                .ld-view-btn {
                    display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 12px; border: 0; border-radius: 10px;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .74rem; font-weight: 700;
                    transition: background-color .15s ease, color .15s ease;
                }
                .ld-item:hover .ld-view-btn { background: ${BRAND_NAVY}; color: #fff; }
                .ld-del-btn {
                    width: 30px; height: 30px; border: 0; border-radius: 10px; background: transparent; color: #b0b9c6;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .85rem;
                    transition: background-color .15s ease, color .15s ease;
                }
                .ld-del-btn:hover { background: #fde8e6; color: ${RED}; }

                /* ===== Footer ===== */
                .ld-foot {
                    flex-shrink: 0; display: flex; align-items: center; justify-content: center;
                    padding: 8px 14px; border-top: 1px solid #eef1f5; background: #fcfdfe; min-height: 44px;
                }
                .ld-foot-pg { width: 100%; max-width: 100%; min-width: 0; }
                .ld-foot-pg * { min-width: 0; }
                .ld-foot-pg > * {
                    max-width: 100%; margin-bottom: 0 !important; margin-top: 0 !important;
                    flex-wrap: wrap !important; justify-content: center !important; row-gap: 6px;
                }
                .ld-foot-pg nav, .ld-foot-pg .pagination { margin-bottom: 0 !important; flex-wrap: wrap; justify-content: center; }

                /* ===== Empty ===== */
                .ld-empty {
                    min-height: 300px; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;
                    text-align: center; padding: 24px; gap: 4px;
                }
                .ld-empty-icon {
                    width: 64px; height: 64px; border-radius: 50%; background: #f1f5f9; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1.6rem; margin-bottom: 8px;
                }
                .ld-link-btn {
                    border: 0; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-weight: 700; font-size: .8rem;
                    padding: 7px 16px; border-radius: 999px;
                }

                .skeleton-box {
                    border-radius: 6px;
                    background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
                    background-size: 200% 100%;
                    animation: ld-shimmer 1.4s infinite;
                }
                @keyframes ld-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                /* ===== Laptop chhota: Type + Date hide ===== */
                @media (max-width: 1299.98px) {
                    .ld-row { grid-template-columns: 105px minmax(150px, 1.5fr) 80px 90px minmax(110px, 1fr) 95px 120px; column-gap: 12px; padding: 9px 14px; }
                    .ld-c-type, .ld-c-date { display: none; }
                }

                /* ===== Tablet: Phone bhi hide ===== */
                @media (max-width: 991.98px) {
                    .ld-stats { grid-template-columns: repeat(2, 1fr); }
                    .ld-row { grid-template-columns: 100px minmax(140px, 1.5fr) 80px 90px 95px 120px; }
                    .ld-c-phone { display: none; }
                }

                /* ===== Chhoti width YA kam height: fixed-height band, page normal scroll kare ===== */
                @media (max-width: 767.98px), (max-height: 620px) {
                    .ld-page { height: auto; min-height: 0; display: block; }
                    .ld-card { display: block; }
                    .ld-body { overflow: visible; }
                }

                /* ===== Mobile: har lead ek card ===== */
                @media (max-width: 767.98px) {
                    .ld-page { padding-left: 10px !important; padding-right: 10px !important; }
                    .ld-head-actions { width: 100%; }
                    .ld-head-actions .ld-btn { flex: 1; }
                    .ld-stats { display: flex; overflow-x: auto; gap: 8px; padding-bottom: 2px; scroll-snap-type: x proximity; }
                    .ld-stats::-webkit-scrollbar { display: none; }
                    .ld-stat { flex: 0 0 auto; min-width: 150px; padding: 8px 12px; gap: 10px; scroll-snap-align: start; }
                    .ld-stat-icon { width: 32px; height: 32px; font-size: .95rem; }
                    .ld-stat-value { font-size: 1.1rem; }
                    .ld-toolbar { gap: 8px; }
                    .ld-search { flex: 1 1 100%; }
                    .ld-segment { flex: 1 1 100%; }
                    .ld-seg-btn { flex: 1; padding: 6px 4px; }
                    .ld-select { flex: 1; }
                    .ld-select select { width: 100%; }

                    .ld-thead { display: none; }
                    .ld-body { padding: 8px; background: #f8f9fa; }
                    .ld-row { padding: 12px 14px; }
                    .ld-item {
                        grid-template-columns: 1fr 1fr; row-gap: 8px; column-gap: 10px; margin-bottom: 8px;
                        background: #fff; border: 1px solid #eef1f5; border-radius: 14px;
                        grid-template-areas:
                            "lead   source"
                            "client client"
                            "type   value"
                            "phone  date"
                            "status actions";
                    }
                    .ld-a-lead { grid-area: lead; }
                    .ld-a-source { grid-area: source; justify-content: flex-end; }
                    .ld-a-client { grid-area: client; padding-bottom: 8px; border-bottom: 1px dashed #e5e9f0; }
                    .ld-a-type { grid-area: type; }
                    .ld-a-value { grid-area: value; }
                    .ld-a-phone { grid-area: phone; }
                    .ld-a-date { grid-area: date; }
                    .ld-a-status { grid-area: status; }
                    .ld-a-actions { grid-area: actions; }
                    .ld-c-type, .ld-c-phone, .ld-c-date { display: flex; }
                    .ld-cell[data-label]::before {
                        content: attr(data-label); margin-right: 6px; font-size: .62rem; font-weight: 700;
                        letter-spacing: .06em; text-transform: uppercase; color: #b0b9c6;
                    }
                    .ld-row-skel { grid-template-columns: 1fr; }
                    .ld-row-skel > div:nth-child(n+4) { display: none; }
                    .ld-foot { padding: 8px 6px; }
                }
            `}</style>
        </div>
    );
};

export default AdminLeads;