import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ResponsiveContainer, BarChart, Bar,
    PieChart, Pie, Cell, Tooltip, XAxis, YAxis, CartesianGrid,
} from 'recharts';
import * as XLSX from 'xlsx';
import api from '../../api/axios';

/*
  ============================================================================
  REPORTS PAGE v4 — same data layer (GET /reports/analytics + /dashboard-data),
  new compact UI that matches Dashboard / Dialer theme.
  Requires the `xlsx` package for Excel export:  npm install xlsx
  ============================================================================
*/

const QB_COLORS = {
    green: '#2ca01c', blue: '#0077c5', orange: '#ed6a10', grey: '#94a3b8',
    dark: '#393a3d', red: '#d52b1e', purple: '#8d10ee', navy: '#34497e',
};
const PIE_COLORS = [QB_COLORS.navy, QB_COLORS.green, QB_COLORS.orange, QB_COLORS.purple, QB_COLORS.blue, QB_COLORS.red];

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';

// ---------- Date helpers ----------
const toISODate = (d) => { if (!d) return null; const dt = new Date(d); return isNaN(dt.getTime()) ? null : dt.toISOString().split('T')[0]; };
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const endOfDay = (d) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };

const getPresetRange = (preset) => {
    const now = new Date();
    let from; const to = endOfDay(now);
    switch (preset) {
        case 'today': from = startOfDay(now); break;
        case '7d': from = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)); break;
        case '30d': from = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)); break;
        case 'month': from = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1)); break;
        case 'quarter': from = startOfDay(new Date(now.getFullYear(), now.getMonth() - 3, now.getDate())); break;
        case 'year': from = startOfDay(new Date(now.getFullYear(), 0, 1)); break;
        case 'all': default: return { from: null, to: null };
    }
    return { from: toISODate(from), to: toISODate(to) };
};

const numVal = (v) => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
const currency = (n) => `$${numVal(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const fmtDateTime = (s) => {
    if (!s) return '-';
    const d = new Date(String(s).replace(' ', 'T'));
    return isNaN(d.getTime()) ? s : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

// ---------- Excel / CSV export ----------
const exportExcel = ({ summaryRows, leads, jobs, attendance, rangeLabel }) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(leads.map(l => ({
        'Lead #': l.lead_number, 'Client': l.client_name, 'Company': l.company || '', 'Phone': l.phone || '',
        'Project Type': l.project_type, 'Status': l.status, 'Value': numVal(l.value), 'Source': l.source, 'Date': l.date || '',
    }))), 'Leads');

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(jobs.map(j => ({
        'Job #': j.job_number, 'Lead #': j.lead_number || '', 'Client': j.client_name, 'Source': j.source,
        'Status': j.work_status, 'Progress %': j.progress, 'Contract Value': numVal(j.contract_value),
        'Amount Paid': numVal(j.paid_amount), 'Balance': numVal(j.balance), 'Address': j.address || '', 'Date': j.date || '',
    }))), 'Jobs');

    if (attendance?.length) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attendance.map(a => ({
            'Job #': a.job_number || '', 'Client': a.client_name || '', 'Glazier': a.glazier,
            'Action': a.action, 'Recorded At': a.recorded_at, 'Lat': a.lat || '', 'Lng': a.lng || '',
        }))), 'Glazier Activity');
    }

    XLSX.writeFile(wb, `Report_${rangeLabel.replace(/\s+/g, '_')}.xlsx`);
};

const exportCSV = (rows, columns, filename) => {
    if (!rows || rows.length === 0) return;
    const header = columns.map(c => `"${c.label}"`).join(',');
    const body = rows.map(row => columns.map(c => {
        const val = typeof c.value === 'function' ? c.value(row) : row[c.value];
        return `"${String(val ?? '').replace(/"/g, '""')}"`;
    }).join(',')).join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.setAttribute('download', filename);
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
};

// ---------- Status helpers ----------
const ACTION_STYLE = {
    check_in: { label: 'Checked in', color: '#15803d', bg: '#dcfce7', icon: 'box-arrow-in-right' },
    check_out: { label: 'Checked out', color: '#b91c1c', bg: '#fde8e6', icon: 'box-arrow-right' },
};
const actionStyle = (action) => ACTION_STYLE[action] || {
    label: (action || 'Unknown').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    color: '#64748b', bg: '#f1f5f9', icon: 'geo-alt',
};
const leadStatusPill = (s) => {
    switch ((s || '').toLowerCase()) {
        case 'won': return { color: '#15803d', bg: '#dcfce7' };
        case 'quote': return { color: BRAND_NAVY, bg: BRAND_TINT };
        case 'lead': return { color: '#b45309', bg: '#fef3c7' };
        default: return { color: '#64748b', bg: '#f1f5f9' };
    }
};
const jobStatusPill = (s) => {
    const k = (s || 'pending').toLowerCase().replace(/_/g, '-');
    if (k === 'completed') return { label: 'Completed', color: '#15803d', bg: '#dcfce7' };
    if (k === 'in-progress') return { label: 'In progress', color: BRAND_NAVY, bg: BRAND_TINT };
    return { label: k.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), color: '#b45309', bg: '#fef3c7' };
};

const PRESETS = [
    { key: 'today', label: 'Today' }, { key: '7d', label: '7D' }, { key: '30d', label: '30D' },
    { key: 'month', label: 'This month' }, { key: 'quarter', label: 'Quarter' },
    { key: 'year', label: 'This year' }, { key: 'all', label: 'All time' },
];

/* ============================================================
   UI atoms
   ============================================================ */
const Skeleton = ({ style }) => <div className="skeleton-box" style={style} />;

const CurrencyTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="rp-tooltip">
            {label && <div className="fw-bold mb-1">{label}</div>}
            {payload.map((p, i) => <div key={i} style={{ color: p.color || p.fill }}>{p.name}: {currency(p.value)}</div>)}
        </div>
    );
};
const CountTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0];
    return (
        <div className="rp-tooltip">
            <div style={{ color: p.payload.color }} className="fw-semibold">
                {p.name}: {p.value} {p.value === 1 ? 'record' : 'records'}
            </div>
        </div>
    );
};

const RingIcon = ({ color, icon, percent }) => {
    const r = 19;
    const c = 2 * Math.PI * r;
    const p = Math.max(0, Math.min(100, percent || 0));
    return (
        <span className="rp-ring">
            <svg width="46" height="46" viewBox="0 0 46 46">
                <circle cx="23" cy="23" r={r} fill="none" stroke={`${color}22`} strokeWidth="4" />
                <circle
                    cx="23" cy="23" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round"
                    strokeDasharray={c} strokeDashoffset={c - (c * p) / 100}
                    transform="rotate(-90 23 23)" style={{ transition: 'stroke-dashoffset .6s ease' }}
                />
            </svg>
            <i className={`bi bi-${icon}`} style={{ color }}></i>
        </span>
    );
};

const StatTile = ({ title, amount, subtext, color, icon, percent }) => (
    <div className="rp-stat">
        <RingIcon color={color} icon={icon} percent={percent} />
        <span className="rp-stat-body">
            <span className="rp-stat-title">{title}</span>
            <span className="rp-stat-value">{amount}</span>
            <span className="rp-stat-sub">{subtext}</span>
        </span>
    </div>
);

const Kpi = ({ title, value, subtext, icon, color }) => (
    <div className="rp-kpi">
        <span className="rp-kpi-icon" style={{ color, backgroundColor: `${color}15` }}>
            <i className={`bi bi-${icon}`}></i>
        </span>
        <span className="rp-kpi-body">
            <span className="rp-kpi-title text-truncate">{title}</span>
            <span className="rp-kpi-value text-truncate">{value}</span>
            {subtext && <span className="rp-kpi-sub">{subtext}</span>}
        </span>
    </div>
);

const MiniEmpty = ({ icon, title, text }) => (
    <div className="rp-empty">
        <span className="rp-empty-icon"><i className={`bi ${icon}`}></i></span>
        <div className="fw-semibold" style={{ fontSize: '.9rem', color: '#64748b' }}>{title}</div>
        {text && <small style={{ color: '#94a3b8' }}>{text}</small>}
    </div>
);

// COUNT data donut (kabhi currency nahi)
const DonutStat = ({ title, data, totalLabel }) => {
    const total = data.reduce((s, d) => s + d.value, 0);
    return (
        <div className="rp-card">
            <div className="rp-card-head">
                <span className="rp-card-title">{title}</span>
                <span className="rp-mini-chip">{total} {totalLabel}</span>
            </div>
            {total === 0 ? (
                <div className="rp-donut-empty-wrap">
                    <span className="rp-donut-ring-empty" />
                    <small style={{ color: '#94a3b8' }}>No data in this range</small>
                </div>
            ) : (
                <div className="rp-donut-body">
                    <div className="rp-donut">
                        <PieChart width={104} height={104}>
                            <Tooltip content={<CountTooltip />} />
                            <Pie data={data} innerRadius={34} outerRadius={49} paddingAngle={data.length > 1 ? 3 : 0} cornerRadius={4} dataKey="value" stroke="none">
                                {data.map((e, i) => <Cell key={i} fill={e.color} style={{ outline: 'none' }} />)}
                            </Pie>
                        </PieChart>
                        <span className="rp-donut-total">{total}</span>
                    </div>
                    <div className={`rp-legend ${data.length > 5 ? 'scroll' : ''}`}>
                        {data.map((s, i) => (
                            <div key={i} className="rp-legend-row">
                                <span className="rp-legend-name text-truncate"><i style={{ backgroundColor: s.color }} />{s.name}</span>
                                <span className="rp-legend-val">{s.value}<em>{Math.round((s.value / total) * 100)}%</em></span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

const RowSkeletons = ({ cols }) => (
    <>
        {[...Array(5)].map((_, i) => (
            <div key={i} className="rp-row rp-row-skel" style={{ gridTemplateColumns: `repeat(${Math.min(cols, 5)}, 1fr)` }}>
                {[...Array(Math.min(cols, 5))].map((__, j) => (
                    <Skeleton key={j} style={{ height: '12px', width: `${50 + ((i + j) * 13) % 45}%` }} />
                ))}
            </div>
        ))}
    </>
);

/* ============================================================
   Page
   ============================================================ */
const Reports = () => {
    const navigate = useNavigate();

    const [loading, setLoading] = useState(true);
    const [loadingLive, setLoadingLive] = useState(true);
    const [error, setError] = useState(null);
    const [overallStats, setOverallStats] = useState(null); // live all-time, from /dashboard-data
    const [report, setReport] = useState(null); // full payload from /reports/analytics

    const [preset, setPreset] = useState('month');
    const [customFrom, setCustomFrom] = useState('');
    const [customTo, setCustomTo] = useState('');
    const [showCustom, setShowCustom] = useState(false);
    const [activeTab, setActiveTab] = useState('overview');
    const [showExportMenu, setShowExportMenu] = useState(false);
    const exportRef = useRef(null);

    const range = useMemo(() => {
        if (showCustom && customFrom && customTo) return { from: customFrom, to: customTo };
        return getPresetRange(preset);
    }, [preset, showCustom, customFrom, customTo]);

    const rangeLabel = range.from && range.to ? `${range.from}_to_${range.to}` : 'All_Time';
    const rangeLabelDisplay = range.from && range.to ? `${range.from} → ${range.to}` : 'All Time';

    const fetchDashboardSnapshot = useCallback(async () => {
        try {
            setLoadingLive(true);
            const res = await api.get('/dashboard-data');
            if (res.data?.success) setOverallStats(res.data.data.stats || null);
        } catch (e) { console.error('Live snapshot failed:', e); }
        finally { setLoadingLive(false); }
    }, []);

    const fetchReport = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const params = {};
            if (range.from) params.from = range.from;
            if (range.to) params.to = range.to;
            const res = await api.get('/reports/analytics', { params });
            if (res.data?.success) setReport(res.data.data);
            else throw new Error(res.data?.message || 'Failed to load report');
        } catch (err) {
            console.error('Error loading report data:', err);
            setError('Failed to load report data from server.');
        } finally {
            setLoading(false);
        }
    }, [range]);

    useEffect(() => { fetchDashboardSnapshot(); }, [fetchDashboardSnapshot]);
    useEffect(() => { fetchReport(); }, [fetchReport]);

    useEffect(() => {
        const close = (e) => { if (exportRef.current && !exportRef.current.contains(e.target)) setShowExportMenu(false); };
        window.addEventListener('click', close);
        return () => window.removeEventListener('click', close);
    }, []);

    const handlePresetClick = (key) => { setShowCustom(false); setPreset(key); };

    const stats = report?.stats || {};
    const leads = report?.leads || [];
    const jobs = report?.jobs || [];
    const attendance = report?.attendance || [];
    const attendanceStats = report?.attendance_stats || {};
    const leadSources = (report?.lead_sources || []).map((s, i) => ({ ...s, color: s.color || PIE_COLORS[i % PIE_COLORS.length] }));
    const jobStatus = (report?.job_status || []).map((s, i) => ({ ...s, color: PIE_COLORS[i % PIE_COLORS.length] }));
    const trend = (report?.trend || []).map(t => ({
        date: (t.date || '').slice(5),
        invoiced: numVal(t.invoiced),
        received: numVal(t.received),
    }));

    // Live snapshot ke ring %
    const contract = numVal(overallStats?.contract_total);
    const receivedPct = contract > 0 ? (numVal(overallStats?.total_collected) / contract) * 100 : 0;
    const outstandingPct = contract > 0 ? (numVal(overallStats?.remaining_balance) / contract) * 100 : 0;

    const summaryRows = [
        { Metric: 'Report Range', Value: rangeLabelDisplay },
        { Metric: 'Total Leads', Value: stats.leads_total || 0 },
        { Metric: 'Won Leads', Value: stats.leads_won || 0 },
        { Metric: 'Conversion Rate', Value: `${stats.leads_conversion || 0}%` },
        { Metric: 'Total Jobs', Value: stats.jobs_total || 0 },
        { Metric: 'Completed Jobs', Value: stats.jobs_completed || 0 },
        { Metric: 'Not Completed', Value: (stats.jobs_in_progress || 0) + (stats.jobs_pending || 0) },
        { Metric: 'Contract Value', Value: currency(stats.contract_value) },
        { Metric: 'Amount Received (range)', Value: currency(stats.amount_received) },
        { Metric: 'Amount Pending (range)', Value: currency(stats.amount_pending) },
        { Metric: 'Collection Rate (range)', Value: `${stats.collection_rate || 0}%` },
        { Metric: 'Glazier Check-ins (range)', Value: attendanceStats.check_ins || 0 },
        { Metric: 'Glazier Check-outs (range)', Value: attendanceStats.check_outs || 0 },
        { Metric: '— Live All-Time (from Dashboard) —', Value: '' },
        { Metric: 'All-Time Invoiced', Value: currency(overallStats?.contract_total || 0) },
        { Metric: 'All-Time Received', Value: currency(overallStats?.total_collected || 0) },
        { Metric: 'All-Time Outstanding', Value: currency(overallStats?.remaining_balance || 0) },
    ];

    const TABS = [
        { key: 'overview', label: 'Overview', icon: 'bi-speedometer2' },
        { key: 'leads', label: 'Leads', icon: 'bi-file-earmark-text', count: leads.length },
        { key: 'jobs', label: 'Jobs', icon: 'bi-briefcase', count: jobs.length },
        { key: 'attendance', label: 'Glazier activity', icon: 'bi-geo-alt', count: attendance.length },
    ];

    const closeAnd = (fn) => () => { fn(); setShowExportMenu(false); };

    return (
        <div className="rp-page container-fluid px-3 py-3 px-md-0">
            {/* ---------------- Header ---------------- */}
            <div className="rp-head mb-3">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>Reports &amp; Analytics</h5>
                    <p className="text-muted mb-0" style={{ fontSize: '.75rem' }}>
                        Leads, jobs, payments &amp; glazier activity — live snapshot plus date-range breakdown
                    </p>
                </div>

                <div className="rp-actions">
                    <button type="button" className="rp-icon-btn" onClick={() => { fetchDashboardSnapshot(); fetchReport(); }} disabled={loading} title="Refresh">
                        <i className={`bi bi-arrow-clockwise ${loading ? 'rp-spin' : ''}`}></i>
                    </button>

                    <div className="rp-export" ref={exportRef}>
                        <button
                            type="button" className="rp-btn primary" disabled={loading}
                            onClick={(e) => { e.stopPropagation(); setShowExportMenu(v => !v); }}
                        >
                            <i className="bi bi-download"></i> Export <i className="bi bi-chevron-down" style={{ fontSize: '.65rem' }}></i>
                        </button>
                        {showExportMenu && (
                            <div className="rp-menu">
                                <button type="button" onClick={closeAnd(() => exportExcel({ summaryRows, leads, jobs, attendance, rangeLabel }))}>
                                    <i className="bi bi-file-earmark-excel" style={{ color: QB_COLORS.green }}></i> Excel — full detail
                                </button>
                                <div className="rp-menu-sep" />
                                <button type="button" onClick={closeAnd(() => exportCSV(leads, [{ label: 'Lead #', value: 'lead_number' }, { label: 'Client', value: 'client_name' }, { label: 'Status', value: 'status' }, { label: 'Value', value: r => numVal(r.value) }, { label: 'Source', value: 'source' }, { label: 'Date', value: r => r.date || '' }], `leads-${rangeLabel}.csv`))}>
                                    <i className="bi bi-filetype-csv" style={{ color: QB_COLORS.blue }}></i> Leads CSV
                                </button>
                                <button type="button" onClick={closeAnd(() => exportCSV(jobs, [{ label: 'Job #', value: 'job_number' }, { label: 'Client', value: 'client_name' }, { label: 'Status', value: 'work_status' }, { label: 'Contract', value: r => numVal(r.contract_value) }, { label: 'Paid', value: r => numVal(r.paid_amount) }, { label: 'Date', value: r => r.date || '' }], `jobs-${rangeLabel}.csv`))}>
                                    <i className="bi bi-filetype-csv" style={{ color: QB_COLORS.blue }}></i> Jobs CSV
                                </button>
                                <button
                                    type="button" disabled={attendance.length === 0}
                                    onClick={closeAnd(() => exportCSV(
                                        attendance,
                                        [
                                            { label: 'Glazier', value: 'glazier' },
                                            { label: 'Job #', value: r => r.job_number || '' },
                                            { label: 'Client', value: r => r.client_name || '' },
                                            { label: 'Action', value: r => actionStyle(r.action).label },
                                            { label: 'Recorded At', value: r => r.recorded_at || '' },
                                            { label: 'Lat', value: r => r.lat || '' },
                                            { label: 'Lng', value: r => r.lng || '' },
                                        ],
                                        `glazier-activity-${rangeLabel}.csv`
                                    ))}
                                >
                                    <i className="bi bi-filetype-csv" style={{ color: QB_COLORS.blue }}></i> Glazier activity CSV
                                </button>
                            </div>
                        )}
                    </div>

                    <button type="button" className="rp-btn ghost" onClick={() => navigate('/admin/dashboard')}>
                        <i className="bi bi-grid"></i> <span>Dashboard</span>
                    </button>
                </div>
            </div>

            {error && (
                <div className="rp-error mb-3">
                    <i className="bi bi-exclamation-triangle"></i> <span>{error}</span>
                    <button type="button" onClick={fetchReport}>Try again</button>
                </div>
            )}

            {/* ---------------- LIVE all-time snapshot ---------------- */}
            <div className="rp-section-label">
                <span className="rp-live"><i></i> Live</span>
                <span>All-time business snapshot</span>
            </div>
            <div className="rp-stats mb-3">
                {loadingLive ? (
                    [1, 2, 3, 4].map(i => <Skeleton key={i} style={{ height: '78px', borderRadius: '18px' }} />)
                ) : (
                    <>
                        <StatTile title="Invoiced" amount={currency(overallStats?.contract_total || 0)} subtext="Total contracts" color={QB_COLORS.blue} icon="receipt" percent={contract > 0 ? 100 : 0} />
                        <StatTile title="Received" amount={currency(overallStats?.total_collected || 0)} subtext="Collected amount" color={QB_COLORS.green} icon="cash-coin" percent={receivedPct} />
                        <StatTile title="Outstanding" amount={currency(overallStats?.remaining_balance || 0)} subtext="Pending balance" color={QB_COLORS.red} icon="hourglass-split" percent={outstandingPct} />
                        <StatTile title="Collection rate" amount={`${overallStats?.collected_percentage || 0}%`} subtext="Success margin" color={BRAND_NAVY} icon="graph-up-arrow" percent={numVal(overallStats?.collected_percentage)} />
                    </>
                )}
            </div>

            {/* ---------------- Range filter ---------------- */}
            <div className="rp-section-label">
                <i className="bi bi-funnel"></i>
                <span>Selected range breakdown</span>
            </div>
            <div className="rp-filter mb-3">
                <div className="rp-presets hide-scrollbar">
                    {PRESETS.map(p => (
                        <button
                            key={p.key} type="button"
                            className={`rp-pill-btn ${!showCustom && preset === p.key ? 'active' : ''}`}
                            onClick={() => handlePresetClick(p.key)}
                        >
                            {p.label}
                        </button>
                    ))}
                    <button type="button" className={`rp-pill-btn ${showCustom ? 'active' : ''}`} onClick={() => setShowCustom(true)}>
                        <i className="bi bi-calendar-range"></i> Custom
                    </button>
                </div>

                {showCustom && (
                    <div className="rp-dates">
                        <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
                        <span>to</span>
                        <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
                    </div>
                )}

                <div className="rp-showing">
                    Showing <strong>{rangeLabelDisplay}</strong>
                    {loading && <span className="rp-updating"><i className="bi bi-arrow-repeat rp-spin"></i> updating…</span>}
                </div>
            </div>

            {/* ---------------- Tabs ---------------- */}
            <div className="rp-tabs hide-scrollbar">
                {TABS.map(t => (
                    <button
                        key={t.key} type="button"
                        className={`rp-tab ${activeTab === t.key ? 'active' : ''}`}
                        onClick={() => setActiveTab(t.key)}
                    >
                        <i className={`bi ${t.icon}`}></i>
                        <span>{t.label}</span>
                        {!loading && t.count > 0 && <em>{t.count}</em>}
                    </button>
                ))}
            </div>

            {/* ---------------- Content ---------------- */}
            {loading && !report ? (
                <>
                    <div className="rp-kpis mb-2">{[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={i} style={{ height: '62px', borderRadius: '16px' }} />)}</div>
                    <div className="rp-kpis four mb-3">{[1, 2, 3, 4].map(i => <Skeleton key={i} style={{ height: '62px', borderRadius: '16px' }} />)}</div>
                    <div className="rp-overview-grid">
                        <Skeleton style={{ height: '280px', borderRadius: '18px' }} />
                        <Skeleton style={{ height: '200px', borderRadius: '18px' }} />
                        <Skeleton style={{ height: '200px', borderRadius: '18px' }} />
                    </div>
                </>
            ) : (
                <>
                    {/* ===== OVERVIEW ===== */}
                    {activeTab === 'overview' && (
                        <>
                            <div className="rp-kpis mb-2">
                                <Kpi title="Received" value={currency(stats.amount_received)} subtext="in range" icon="cash-coin" color={QB_COLORS.green} />
                                <Kpi title="Pending" value={currency(stats.amount_pending)} subtext="in range" icon="hourglass-split" color={QB_COLORS.red} />
                                <Kpi title="Invoiced" value={currency(stats.invoiced_in_range)} subtext="in range" icon="receipt" color={QB_COLORS.blue} />
                                <Kpi title="Collected" value={`${stats.collection_rate || 0}%`} subtext="of invoiced" icon="graph-up-arrow" color={QB_COLORS.purple} />
                                <Kpi title="Leads" value={stats.leads_total || 0} subtext={`${stats.leads_won || 0} won`} icon="file-earmark-text" color={QB_COLORS.navy} />
                                <Kpi title="Conversion" value={`${stats.leads_conversion || 0}%`} subtext="lead → won" icon="bullseye" color={QB_COLORS.orange} />
                            </div>
                            <div className="rp-kpis four mb-3">
                                <Kpi title="Total jobs" value={stats.jobs_total || 0} subtext="in range" icon="briefcase" color={QB_COLORS.navy} />
                                <Kpi title="Completed" value={stats.jobs_completed || 0} subtext="jobs done" icon="check-circle" color={QB_COLORS.green} />
                                <Kpi title="In progress" value={stats.jobs_in_progress || 0} subtext="active work" icon="tools" color={QB_COLORS.orange} />
                                <Kpi title="Not started" value={stats.jobs_pending || 0} subtext="pending" icon="clock-history" color={QB_COLORS.red} />
                            </div>

                            <div className="rp-overview-grid">
                                <div className="rp-card">
                                    <div className="rp-card-head">
                                        <div>
                                            <div className="rp-card-title">Invoiced vs received</div>
                                            <div className="rp-card-sub">Invoice amount created vs. amount collected, by date</div>
                                        </div>
                                        <div className="rp-chart-legend">
                                            <span><i style={{ backgroundColor: QB_COLORS.navy }} />Invoiced</span>
                                            <span><i style={{ backgroundColor: QB_COLORS.green }} />Received</span>
                                        </div>
                                    </div>
                                    {trend.length === 0 ? (
                                        <MiniEmpty icon="bi-bar-chart" title="No invoice data" text="Nothing invoiced in this range" />
                                    ) : (
                                        <ResponsiveContainer width="100%" height={220}>
                                            <BarChart data={trend} barCategoryGap={trend.length <= 3 ? '40%' : '20%'}>
                                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                                                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                                                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v) => `$${v}`} axisLine={false} tickLine={false} width={48} />
                                                <Tooltip content={<CurrencyTooltip />} cursor={{ fill: 'rgba(52,73,126,0.06)' }} />
                                                <Bar dataKey="invoiced" name="Invoiced" fill={QB_COLORS.navy} radius={[6, 6, 0, 0]} maxBarSize={36} />
                                                <Bar dataKey="received" name="Received" fill={QB_COLORS.green} radius={[6, 6, 0, 0]} maxBarSize={36} />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    )}
                                </div>

                                <DonutStat title="Job status" data={jobStatus} totalLabel="jobs" />
                                <DonutStat title="Lead sources" data={leadSources} totalLabel="leads" />
                            </div>
                        </>
                    )}

                    {/* ===== LEADS ===== */}
                    {activeTab === 'leads' && (
                        <div className="rp-card rp-table rp-leads">
                            <div className="rp-card-head">
                                <div className="d-flex align-items-center gap-2">
                                    <span className="rp-head-icon"><i className="bi bi-file-earmark-text"></i></span>
                                    <div>
                                        <div className="rp-card-title big">Leads in range</div>
                                        <div className="rp-card-sub">{leads.length} records · {currency(leads.reduce((s, l) => s + numVal(l.value), 0))} total value</div>
                                    </div>
                                </div>
                            </div>
                            <div className="rp-row rp-thead">
                                <div>Lead #</div><div>Client</div><div className="rp-opt">Company</div><div>Status</div>
                                <div>Value</div><div>Source</div><div className="rp-opt">Date</div>
                            </div>
                            <div className="rp-body">
                                {loading && <RowSkeletons cols={7} />}
                                {!loading && leads.length === 0 && <MiniEmpty icon="bi-file-earmark-text" title="No leads found" text="Try a wider date range" />}
                                {!loading && leads.map(l => {
                                    const st = leadStatusPill(l.status);
                                    return (
                                        <div className="rp-row rp-item" key={l.id}>
                                            <div className="rp-cell rp-id">{(l.lead_number || '').replace(/^LD-/, '')}</div>
                                            <div className="rp-cell rp-strong text-truncate">{l.client_name}</div>
                                            <div className="rp-cell rp-opt text-truncate" data-label="Company">{l.company || '-'}</div>
                                            <div className="rp-cell" data-label="Status"><span className="rp-pill" style={{ color: st.color, backgroundColor: st.bg }}>{l.status}</span></div>
                                            <div className="rp-cell rp-strong" data-label="Value">{l.value ? currency(l.value) : '-'}</div>
                                            <div className="rp-cell text-truncate" data-label="Source">{l.source}</div>
                                            <div className="rp-cell rp-opt" data-label="Date">{l.date || '-'}</div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* ===== JOBS ===== */}
                    {activeTab === 'jobs' && (
                        <div className="rp-card rp-table rp-jobs">
                            <div className="rp-card-head">
                                <div className="d-flex align-items-center gap-2">
                                    <span className="rp-head-icon"><i className="bi bi-briefcase"></i></span>
                                    <div>
                                        <div className="rp-card-title big">Jobs in range</div>
                                        <div className="rp-card-sub">{jobs.length} records · {stats.jobs_completed || 0} completed · {(stats.jobs_pending || 0) + (stats.jobs_in_progress || 0)} not complete</div>
                                    </div>
                                </div>
                            </div>
                            <div className="rp-row rp-thead">
                                <div>Job #</div><div>Client</div><div className="rp-opt">Source</div><div>Status</div>
                                <div>Contract</div><div>Paid</div><div>Balance</div><div className="rp-opt">Date</div>
                            </div>
                            <div className="rp-body">
                                {loading && <RowSkeletons cols={8} />}
                                {!loading && jobs.length === 0 && <MiniEmpty icon="bi-briefcase" title="No jobs found" text="Try a wider date range" />}
                                {!loading && jobs.map(j => {
                                    const st = jobStatusPill(j.work_status);
                                    return (
                                        <div className="rp-row rp-item" key={j.id}>
                                            <div className="rp-cell rp-id">{(j.job_number || '').replace(/^JB-/, '')}</div>
                                            <div className="rp-cell rp-strong text-truncate">{j.client_name || 'N/A'}</div>
                                            <div className="rp-cell rp-opt text-truncate" data-label="Source">{j.source}</div>
                                            <div className="rp-cell" data-label="Status"><span className="rp-pill" style={{ color: st.color, backgroundColor: st.bg }}>{st.label}</span></div>
                                            <div className="rp-cell rp-strong" data-label="Contract">{j.contract_value ? currency(j.contract_value) : '-'}</div>
                                            <div className="rp-cell" data-label="Paid" style={{ color: QB_COLORS.green, fontWeight: 700 }}>{j.paid_amount ? currency(j.paid_amount) : '-'}</div>
                                            <div className="rp-cell" data-label="Balance" style={{ color: j.balance ? QB_COLORS.red : undefined, fontWeight: 600 }}>{j.balance ? currency(j.balance) : '-'}</div>
                                            <div className="rp-cell rp-opt" data-label="Date">{j.date || '-'}</div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* ===== GLAZIER ACTIVITY ===== */}
                    {activeTab === 'attendance' && (
                        <div className="rp-card rp-table rp-att">
                            <div className="rp-card-head">
                                <div className="d-flex align-items-center gap-2">
                                    <span className="rp-head-icon"><i className="bi bi-geo-alt"></i></span>
                                    <div>
                                        <div className="rp-card-title big">Glazier activity in range</div>
                                        <div className="rp-card-sub">
                                            {attendanceStats.total_records || 0} records · {attendanceStats.check_ins || 0} check-ins · {attendanceStats.check_outs || 0} check-outs · {attendanceStats.active_glaziers || 0} glaziers active
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="rp-row rp-thead">
                                <div>Glazier</div><div>Job #</div><div>Client</div><div>Action</div><div>Recorded at</div><div className="text-end">Location</div>
                            </div>
                            <div className="rp-body">
                                {loading && <RowSkeletons cols={6} />}
                                {!loading && attendance.length === 0 && <MiniEmpty icon="bi-geo-alt" title="No glazier activity" text="Nothing recorded in this range" />}
                                {!loading && attendance.map(a => {
                                    const st = actionStyle(a.action);
                                    return (
                                        <div className="rp-row rp-item" key={a.id}>
                                            <div className="rp-cell rp-strong text-truncate">{a.glazier}</div>
                                            <div className="rp-cell rp-id">{a.job_number || '-'}</div>
                                            <div className="rp-cell text-truncate" data-label="Client">{a.client_name || '-'}</div>
                                            <div className="rp-cell" data-label="Action">
                                                <span className="rp-pill" style={{ color: st.color, backgroundColor: st.bg }}>
                                                    <i className={`bi bi-${st.icon}`}></i>{st.label}
                                                </span>
                                            </div>
                                            <div className="rp-cell" data-label="When">{fmtDateTime(a.recorded_at)}</div>
                                            <div className="rp-cell rp-loc" data-label="Map">
                                                {a.lat && a.lng ? (
                                                    <a href={`https://maps.google.com/?q=${a.lat},${a.lng}`} target="_blank" rel="noreferrer" className="rp-map-btn">
                                                        <i className="bi bi-geo-alt-fill"></i> View
                                                    </a>
                                                ) : <span className="text-muted">-</span>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </>
            )}

            <style>{`
                // .rp-page { background-color: #f8f9fa; }
                .hide-scrollbar { scrollbar-width: none; -ms-overflow-style: none; }
                .hide-scrollbar::-webkit-scrollbar { display: none; }

                /* ===== Header ===== */
                .rp-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
                .rp-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
                .rp-icon-btn {
                    width: 38px; height: 38px; border: 1.5px solid #e5e9f0; border-radius: 12px; background: #fff; color: #64748b;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .95rem; flex-shrink: 0;
                }
                .rp-icon-btn:hover:not(:disabled) { background: #f1f3f5; color: ${DARK_TEXT}; }
                .rp-icon-btn:disabled { opacity: .5; }
                .rp-spin { animation: rp-spin-a .8s linear infinite; display: inline-block; }
                @keyframes rp-spin-a { to { transform: rotate(360deg); } }
                .rp-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 38px; padding: 0 16px;
                    border-radius: 12px; font-weight: 700; font-size: .8rem; white-space: nowrap; transition: transform .1s ease, filter .15s ease;
                }
                .rp-btn.primary { border: 0; background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 6px 14px rgba(16,24,40,.14); }
                .rp-btn.primary:hover:not(:disabled) { filter: brightness(1.1); }
                .rp-btn.primary:disabled { opacity: .6; }
                .rp-btn.ghost { border: 1.5px solid #e5e9f0; background: #fff; color: ${DARK_TEXT}; }
                .rp-btn.ghost:hover { background: #f6f8fb; }
                .rp-btn:active { transform: scale(.98); }

                .rp-export { position: relative; }
                .rp-menu {
                    position: absolute; right: 0; top: calc(100% + 6px); min-width: 220px; padding: 6px; z-index: 30;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 14px; box-shadow: 0 12px 28px rgba(16,24,40,.16);
                    animation: rp-pop .12s ease;
                }
                .rp-menu button {
                    width: 100%; display: flex; align-items: center; gap: 10px; border: 0; background: transparent;
                    padding: 9px 12px; border-radius: 10px; font-size: .8rem; font-weight: 500; color: ${DARK_TEXT}; text-align: left;
                }
                .rp-menu button:hover:not(:disabled) { background: #f6f8fb; }
                .rp-menu button:disabled { opacity: .4; }
                .rp-menu-sep { height: 1px; background: #eef1f5; margin: 4px 6px; }
                @keyframes rp-pop { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }

                .rp-error {
                    display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 14px; font-size: .82rem;
                    background: #fde8e6; color: ${QB_COLORS.red};
                }
                .rp-error button { margin-left: auto; border: 0; background: transparent; color: ${QB_COLORS.red}; font-weight: 700; text-decoration: underline; padding: 0; }

                /* ===== Section label ===== */
                .rp-section-label {
                    display: flex; align-items: center; gap: 8px; margin-bottom: 8px;
                    font-size: .68rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .rp-live {
                    display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px; border-radius: 999px;
                    background: #e8f6e6; color: ${QB_COLORS.green}; letter-spacing: .04em;
                }
                .rp-live i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; animation: rp-blink 1.4s infinite; }
                @keyframes rp-blink { 0%,100% { opacity: 1; } 50% { opacity: .3; } }

                /* ===== Stat tiles (live) ===== */
                .rp-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
                .rp-stat {
                    display: flex; align-items: center; gap: 14px; padding: 14px 16px; background: #fff; border: 1px solid #eef1f5;
                    border-radius: 18px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 6px 18px rgba(16,24,40,.04);
                }
                .rp-ring { position: relative; width: 46px; height: 46px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; }
                .rp-ring svg { position: absolute; inset: 0; }
                .rp-ring i { position: relative; font-size: 1.05rem; }
                .rp-stat-body { display: flex; flex-direction: column; min-width: 0; }
                .rp-stat-title { font-size: .64rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
                .rp-stat-value { font-size: clamp(1.1rem, 1.7vw, 1.4rem); font-weight: 700; color: ${DARK_TEXT}; line-height: 1.15; }
                .rp-stat-sub { font-size: .68rem; color: #94a3b8; }

                /* ===== Filter ===== */
                .rp-filter {
                    display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 12px; background: #fff;
                    border: 1px solid #eef1f5; border-radius: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04);
                }
                .rp-presets { display: flex; align-items: center; gap: 6px; overflow-x: auto; max-width: 100%; }
                .rp-pill-btn {
                    flex-shrink: 0; border: 0; background: #f1f3f5; color: #6c757d; padding: 6px 14px; border-radius: 999px;
                    font-size: .75rem; font-weight: 600; white-space: nowrap; transition: all .15s ease;
                }
                .rp-pill-btn i { margin-right: 5px; }
                .rp-pill-btn:hover:not(.active) { color: ${DARK_TEXT}; background: #e9ecef; }
                .rp-pill-btn.active { background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 2px 6px rgba(43,58,103,.3); }
                .rp-dates {
                    display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 8px;
                    background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 12px; font-size: .72rem; color: #94a3b8;
                }
                .rp-dates input { border: 0; outline: 0; background: transparent; font-size: .75rem; color: ${DARK_TEXT}; width: 118px; }
                .rp-showing { margin-left: auto; font-size: .74rem; color: #94a3b8; white-space: nowrap; }
                .rp-showing strong { color: ${DARK_TEXT}; }
                .rp-updating { margin-left: 8px; color: ${BRAND_BLUE}; }

                /* ===== Tabs ===== */
                .rp-tabs {
                    display: flex; gap: 4px; padding: 3px; margin-bottom: 12px; background: #eceff3; border-radius: 14px; overflow-x: auto;
                    width: fit-content; max-width: 100%;
                }
                .rp-tab {
                    flex-shrink: 0; display: inline-flex; align-items: center; gap: 7px; border: 0; background: transparent; color: #6c757d;
                    padding: 7px 14px; border-radius: 11px; font-size: .78rem; font-weight: 600; white-space: nowrap; transition: all .15s ease;
                }
                .rp-tab:hover:not(.active) { color: ${DARK_TEXT}; }
                .rp-tab.active { background: #fff; color: ${BRAND_NAVY}; box-shadow: 0 2px 8px rgba(16,24,40,.1); }
                .rp-tab em {
                    font-style: normal; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; font-size: .62rem; font-weight: 700;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; display: inline-flex; align-items: center; justify-content: center;
                }

                /* ===== KPI tiles ===== */
                .rp-kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
                .rp-kpis.four { grid-template-columns: repeat(4, 1fr); }
                .rp-kpi {
                    display: flex; align-items: center; gap: 10px; padding: 10px 12px; min-width: 0; background: #fff;
                    border: 1px solid #eef1f5; border-radius: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04);
                    transition: transform .15s ease, box-shadow .15s ease;
                }
                .rp-kpi:hover { transform: translateY(-2px); box-shadow: 0 8px 20px rgba(16,24,40,.08); }
                .rp-kpi-icon {
                    width: 36px; height: 36px; border-radius: 11px; flex-shrink: 0; font-size: 1rem;
                    display: inline-flex; align-items: center; justify-content: center;
                }
                .rp-kpi-body { display: flex; flex-direction: column; min-width: 0; }
                .rp-kpi-title { font-size: .6rem; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: #94a3b8; }
                .rp-kpi-value { font-size: 1rem; font-weight: 700; color: ${DARK_TEXT}; line-height: 1.15; }
                .rp-kpi-sub { font-size: .64rem; color: #94a3b8; }

                /* ===== Cards ===== */
                .rp-overview-grid { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
                .rp-card {
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px; padding: 16px 18px; min-width: 0;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }
                .rp-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
                .rp-card-title { font-size: .66rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
                .rp-card-title.big { font-size: .95rem; letter-spacing: 0; text-transform: none; color: ${DARK_TEXT}; line-height: 1.1; }
                .rp-card-sub { font-size: .7rem; color: #94a3b8; margin-top: 2px; }
                .rp-mini-chip {
                    display: inline-flex; align-items: center; padding: 3px 11px; border-radius: 999px; white-space: nowrap;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .66rem; font-weight: 700;
                }
                .rp-head-icon {
                    width: 36px; height: 36px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-size: 1.05rem;
                }
                .rp-chart-legend { display: flex; gap: 14px; font-size: .7rem; color: #64748b; }
                .rp-chart-legend span { display: inline-flex; align-items: center; gap: 6px; }
                .rp-chart-legend i { width: 8px; height: 8px; border-radius: 50%; }

                /* ===== Donut ===== */
                .rp-donut-body { display: flex; align-items: center; gap: 16px; }
                .rp-donut { position: relative; width: 104px; height: 104px; flex-shrink: 0; }
                .rp-donut-total {
                    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none;
                    font-size: 1.25rem; font-weight: 700; color: ${DARK_TEXT};
                }
                .rp-donut-empty-wrap { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 14px 0; }
                .rp-donut-ring-empty { width: 84px; height: 84px; border-radius: 50%; border: 13px solid #f1f5f9; }
                .rp-legend { flex: 1; min-width: 0; }
                .rp-legend.scroll { max-height: 104px; overflow-y: auto; }
                .rp-legend-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 0; }
                .rp-legend-name { display: inline-flex; align-items: center; gap: 8px; font-size: .75rem; color: #64748b; min-width: 0; }
                .rp-legend-name i { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
                .rp-legend-val { font-size: .78rem; font-weight: 700; color: ${DARK_TEXT}; white-space: nowrap; }
                .rp-legend-val em { font-style: normal; font-size: .66rem; font-weight: 600; color: #94a3b8; margin-left: 6px; }

                /* ===== Table (grid rows) ===== */
                .rp-table { padding: 0; overflow: hidden; }
                .rp-table .rp-card-head { padding: 14px 18px 0; margin-bottom: 12px; }
                .rp-row { display: grid; align-items: center; column-gap: 14px; padding: 10px 18px; }
                .rp-thead {
                    background: #fcfdfe; border-top: 1px solid #eef1f5; border-bottom: 1px solid #eef1f5;
                    font-size: .64rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .rp-body { max-height: 520px; overflow-y: auto; }
                .rp-body::-webkit-scrollbar { width: 5px; }
                .rp-body::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
                .rp-item { border-bottom: 1px solid #f1f4f8; transition: background-color .15s ease; }
                .rp-item:last-child { border-bottom: 0; }
                .rp-item:hover { background: #f6f8fb; }
                .rp-cell { min-width: 0; font-size: .8rem; color: #64748b; display: flex; align-items: center; }
                .rp-cell.text-truncate { display: block; }
                .rp-id { font-size: .76rem; font-weight: 700; color: ${BRAND_NAVY}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
                .rp-strong { font-weight: 600; color: ${DARK_TEXT}; }
                .rp-pill {
                    display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; white-space: nowrap;
                    font-size: .66rem; font-weight: 700; text-transform: capitalize;
                }
                .rp-loc { justify-content: flex-end; }
                .rp-map-btn {
                    display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 12px; border-radius: 10px;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .72rem; font-weight: 700; text-decoration: none;
                    transition: background-color .15s ease, color .15s ease;
                }
                .rp-map-btn:hover { background: ${BRAND_NAVY}; color: #fff; }

                .rp-leads .rp-row { grid-template-columns: 90px minmax(140px, 1.4fr) minmax(110px, 1.1fr) 90px 110px 100px 100px; }
                .rp-jobs .rp-row { grid-template-columns: 90px minmax(140px, 1.4fr) 110px 110px 110px 100px 100px 100px; }
                .rp-att .rp-row { grid-template-columns: minmax(130px, 1.2fr) 100px minmax(130px, 1.3fr) 130px 140px 90px; }

                /* ===== Empty / tooltip / skeleton ===== */
                .rp-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 36px 16px; gap: 4px; }
                .rp-empty-icon {
                    width: 56px; height: 56px; border-radius: 50%; background: #f1f5f9; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 6px;
                }
                .rp-tooltip {
                    background: #fff; border: 1px solid #e5e9f0; border-radius: 10px; padding: 8px 10px; font-size: .74rem;
                    box-shadow: 0 8px 20px rgba(16,24,40,.12);
                }
                .skeleton-box {
                    border-radius: 8px;
                    background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
                    background-size: 200% 100%;
                    animation: rp-shimmer 1.4s infinite;
                }
                @keyframes rp-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                /* ===== Laptop chhota: optional columns hide ===== */
                @media (max-width: 1199.98px) {
                    .rp-kpis { grid-template-columns: repeat(3, 1fr); }
                    .rp-overview-grid { grid-template-columns: 1fr 1fr; }
                    .rp-overview-grid > :first-child { grid-column: 1 / -1; }
                    .rp-opt { display: none; }
                    .rp-leads .rp-row { grid-template-columns: 90px minmax(140px, 1.5fr) 90px 110px 100px; }
                    .rp-jobs .rp-row { grid-template-columns: 90px minmax(140px, 1.5fr) 110px 110px 100px 100px; }
                }

                /* ===== Tablet ===== */
                @media (max-width: 991.98px) {
                    .rp-stats { grid-template-columns: repeat(2, 1fr); }
                    .rp-kpis.four { grid-template-columns: repeat(2, 1fr); }
                    .rp-showing { margin-left: 0; width: 100%; }
                }

                /* ===== Mobile ===== */
                @media (max-width: 767.98px) {
                    .rp-page { padding-left: 10px !important; padding-right: 10px !important; }
                    .rp-actions { width: 100%; }
                    .rp-actions .rp-export { flex: 1; }
                    .rp-actions .rp-export .rp-btn { width: 100%; }
                    .rp-actions > .rp-btn.ghost { flex: 1; }
                    .rp-menu { right: auto; left: 0; }

                    .rp-stats { gap: 8px; }
                    .rp-stat { padding: 10px; gap: 8px; border-radius: 16px; }
                    .rp-ring { width: 38px; height: 38px; }
                    .rp-ring svg { width: 38px; height: 38px; }
                    .rp-ring i { font-size: .9rem; }
                    .rp-stat-value { font-size: 1rem; }
                    .rp-stat-sub { display: none; }

                    .rp-kpis { grid-template-columns: repeat(2, 1fr); gap: 8px; }
                    .rp-kpi { padding: 9px 10px; }
                    .rp-overview-grid { grid-template-columns: 1fr; }
                    .rp-card { padding: 14px; }
                    .rp-chart-legend { width: 100%; }
                    .rp-donut-body { gap: 14px; }

                    .rp-tabs { width: 100%; }
                    .rp-tab { flex: 1; justify-content: center; padding: 7px 10px; }
                    .rp-tab span { display: none; }
                    .rp-tab.active span { display: inline; }

                    /* table rows -> mini cards */
                    .rp-thead { display: none; }
                    .rp-body { max-height: none; padding: 8px; background: #f8f9fa; }
                    .rp-table .rp-card-head { padding: 12px 14px 0; }
                    .rp-leads .rp-row, .rp-jobs .rp-row, .rp-att .rp-row { grid-template-columns: 1fr 1fr; }
                    .rp-item {
                        row-gap: 8px; column-gap: 10px; padding: 12px 14px; margin-bottom: 8px;
                        background: #fff; border: 1px solid #eef1f5; border-radius: 14px;
                    }
                    .rp-item:last-child { border-bottom: 1px solid #eef1f5; }
                    .rp-item > .rp-cell:nth-child(1) { grid-column: 1 / -1; }
                    .rp-item > .rp-cell:nth-child(2) { grid-column: 1 / -1; padding-bottom: 8px; border-bottom: 1px dashed #e5e9f0; }
                    .rp-opt { display: flex; }
                    .rp-cell[data-label]::before {
                        content: attr(data-label); margin-right: 6px; font-size: .6rem; font-weight: 700;
                        letter-spacing: .06em; text-transform: uppercase; color: #b0b9c6;
                    }
                    .rp-cell[data-label].text-truncate { display: flex; }
                    .rp-cell[data-label].text-truncate::before { flex-shrink: 0; }
                    .rp-loc { justify-content: flex-start; }
                    .rp-row-skel { grid-template-columns: 1fr 1fr; }
                }
            `}</style>
        </div>
    );
};

export default Reports;