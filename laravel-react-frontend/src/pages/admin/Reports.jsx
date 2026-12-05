import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ResponsiveContainer, AreaChart, Area, BarChart, Bar,
    PieChart, Pie, Cell, Tooltip, XAxis, YAxis, CartesianGrid
} from 'recharts';
import * as XLSX from 'xlsx';
import api from '../../api/axios';

/*
  ============================================================================
  REPORTS PAGE v3 — now backed by the dedicated GET /reports/analytics API
  ============================================================================
  Everything (leads, jobs, payments, sources, status, trend, attendance) comes
  from ONE server call, already date-filtered and pre-computed — no more
  client-side N+1 job-detail fetching, no more field-name guessing.

  Requires the `xlsx` package for Excel export:  npm install xlsx
  ============================================================================
*/

const QB_COLORS = {
    green: '#2ca01c', blue: '#0077c5', orange: '#ed6a10', grey: '#94a3b8',
    dark: '#393a3d', red: '#d52b1e', purple: '#8d10ee', navy: '#34497e',
};
const PIE_COLORS = [QB_COLORS.navy, QB_COLORS.green, QB_COLORS.orange, QB_COLORS.purple, QB_COLORS.blue, QB_COLORS.red];
const sparkData = [{ v: 40 }, { v: 65 }, { v: 50 }, { v: 80 }, { v: 60 }, { v: 90 }, { v: 100 }];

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
const fmtDateTime = (s) => { if (!s) return '-'; const d = new Date(s.replace(' ', 'T')); return isNaN(d.getTime()) ? s : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };

// ---------- Excel export (multi-sheet, full detail) ----------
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

// ---------- UI atoms ----------
const SkeletonBase = ({ style }) => <div style={{ backgroundColor: '#e2e8f0', borderRadius: '8px', animation: 'shimmer 1.5s infinite', ...style }} />;

const MiniStatsSkeleton = () => (
    <div className="card border-0 shadow-sm h-100 overflow-hidden">
        <div className="p-2 p-md-3 pb-1">
            <SkeletonBase style={{ width: '60px', height: '9px', marginBottom: '10px' }} />
            <SkeletonBase style={{ width: '85px', height: '20px', marginBottom: '6px' }} />
            <SkeletonBase style={{ width: '100px', height: '9px' }} />
        </div>
        <SkeletonBase style={{ width: '100%', height: '36px', marginTop: '2px', borderRadius: 0 }} />
    </div>
);

const KpiSkeleton = () => (
    <div className="card border-0 shadow-sm h-100" style={{ borderRadius: '10px' }}>
        <div className="p-2 px-3 d-flex align-items-center gap-2">
            <SkeletonBase style={{ width: '34px', height: '34px', borderRadius: '8px', flexShrink: 0 }} />
            <div className="flex-grow-1">
                <SkeletonBase style={{ width: '65%', height: '8px', marginBottom: '8px' }} />
                <SkeletonBase style={{ width: '50%', height: '16px' }} />
            </div>
        </div>
    </div>
);

const ChartCardSkeleton = ({ height = 190 }) => (
    <div className="card border-0 shadow-sm h-100" style={{ borderRadius: '12px' }}>
        <div className="card-body p-3">
            <SkeletonBase style={{ width: '140px', height: '11px', marginBottom: '6px' }} />
            <SkeletonBase style={{ width: '220px', height: '9px', marginBottom: '14px' }} />
            <SkeletonBase style={{ width: '100%', height: `${height}px` }} />
        </div>
    </div>
);

const DonutSkeleton = () => (
    <div className="card border-0 shadow-sm h-100" style={{ borderRadius: '12px' }}>
        <div className="card-body p-3">
            <SkeletonBase style={{ width: '90px', height: '11px', marginBottom: '14px' }} />
            <div className="d-flex align-items-center gap-3 mb-3">
                <SkeletonBase style={{ width: '90px', height: '90px', borderRadius: '50%', flexShrink: 0 }} />
                <SkeletonBase style={{ width: '70%', height: '10px' }} />
            </div>
            {[1, 2].map(i => <SkeletonBase key={i} style={{ width: '100%', height: '12px', marginBottom: '8px' }} />)}
        </div>
    </div>
);

// Two separate tooltip flavors — this is what fixes the "$" showing on count charts
const CurrencyTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="shadow-sm" style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '8px 10px' }}>
            {label && <p className="mb-1 fw-bold" style={{ fontSize: '11px' }}>{label}</p>}
            {payload.map((p, i) => <p key={i} className="mb-0" style={{ fontSize: '11px', color: p.color || p.fill }}>{p.name}: {currency(p.value)}</p>)}
        </div>
    );
};
const CountTooltip = ({ active, payload }) => {
    if (!active || !payload?.length) return null;
    const p = payload[0];
    return (
        <div className="shadow-sm" style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '8px 10px' }}>
            <p className="mb-0 fw-semibold" style={{ fontSize: '11px', color: p.payload.color }}>{p.name}: {p.value} {p.value === 1 ? 'record' : 'records'}</p>
        </div>
    );
};

const MiniStatsCard = ({ title, amount, subtext, color, chartType = 'bar' }) => (
    <div className="card border-0 shadow-sm bg-white h-100 overflow-hidden stats-card-hover">
        <div className="p-2 p-md-3 pb-1">
            <p className="text-muted fw-bold mb-1 text-uppercase" style={{ fontSize: '10px', letterSpacing: '0.3px' }}>{title}</p>
            <div className="d-flex justify-content-between align-items-center">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: QB_COLORS.dark }}>{amount}</h5>
                    <span className="text-muted" style={{ fontSize: '10px' }}>{subtext}</span>
                </div>
                <div className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: '30px', height: '30px', background: `${color}18` }}>
                    <div style={{ width: '9px', height: '9px', borderRadius: '50%', background: color }}></div>
                </div>
            </div>
        </div>
        <div style={{ width: '100%', height: '36px', marginTop: '2px' }}>
            <ResponsiveContainer width="100%" height="100%">
                {chartType === 'bar' ? (
                    <BarChart data={sparkData}><Bar dataKey="v" fill={color} radius={[4, 4, 0, 0]} barSize={7} /></BarChart>
                ) : (
                    <AreaChart data={sparkData}>
                        <defs><linearGradient id={`sg-${title}`} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={color} stopOpacity={0.4} /><stop offset="95%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
                        <Area type="monotone" dataKey="v" stroke={color} fill={`url(#sg-${title})`} strokeWidth={2} dot={false} />
                    </AreaChart>
                )}
            </ResponsiveContainer>
        </div>
    </div>
);

const CompactKpi = ({ title, value, subtext, icon, color }) => (
    <div className="card border-0 shadow-sm h-100 stats-card-hover" style={{ borderRadius: '10px' }}>
        <div className="p-2 px-3 d-flex align-items-center gap-2">
            <div className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: '34px', height: '34px', background: `${color}18` }}>
                <i className={`bi bi-${icon}`} style={{ color, fontSize: '15px' }}></i>
            </div>
            <div className="overflow-hidden">
                <p className="text-muted fw-semibold mb-0 text-uppercase text-truncate" style={{ fontSize: '9.5px', letterSpacing: '0.3px' }}>{title}</p>
                <h6 className="fw-bold mb-0 text-truncate" style={{ color: QB_COLORS.dark, fontSize: '15px' }}>{value}</h6>
                {subtext && <span className="text-muted" style={{ fontSize: '10px' }}>{subtext}</span>}
            </div>
        </div>
    </div>
);

// Donut with a big readable total in the center — used for Job Status & Lead Sources.
// This is COUNT data (e.g. "3 jobs"), so it never touches the currency formatter.
const DonutStat = ({ title, data, totalLabel }) => {
    const total = data.reduce((s, d) => s + d.value, 0);
    return (
        <div className="card border-0 shadow-sm h-100" style={{ borderRadius: '12px' }}>
            <div className="card-body p-3">
                <h6 className="text-muted fw-bold text-uppercase mb-2" style={{ fontSize: '11px' }}>{title}</h6>
                {total === 0 ? (
                    <p className="text-muted text-center small my-4 mb-0">No data in this range</p>
                ) : (
                    <>
                        <div className="d-flex align-items-center gap-3 mb-2">
                            <div style={{ width: '90px', height: '90px' }} className="flex-shrink-0 position-relative">
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Tooltip content={<CountTooltip />} />
                                        <Pie data={data} innerRadius={28} outerRadius={44} paddingAngle={3} dataKey="value">
                                            {data.map((e, i) => <Cell key={i} fill={e.color} />)}
                                        </Pie>
                                    </PieChart>
                                </ResponsiveContainer>
                                <div className="position-absolute top-50 start-50 translate-middle text-center" style={{ pointerEvents: 'none' }}>
                                    <div className="fw-bold" style={{ fontSize: '16px', color: QB_COLORS.dark }}>{total}</div>
                                </div>
                            </div>
                            <div className="flex-grow-1">
                                <span className="text-muted" style={{ fontSize: '10px' }}>{totalLabel}</span>
                            </div>
                        </div>
                        {data.map((s, i) => (
                            <div key={i} className="d-flex justify-content-between align-items-center mb-1" style={{ fontSize: '11.5px' }}>
                                <span className="text-truncate"><i className="bi bi-circle-fill me-1" style={{ color: s.color, fontSize: 6 }}></i>{s.name}</span>
                                <span className="fw-bold">{s.value}</span>
                            </div>
                        ))}
                    </>
                )}
            </div>
        </div>
    );
};

const PRESETS = [
    { key: 'today', label: 'Today' }, { key: '7d', label: '7D' }, { key: '30d', label: '30D' },
    { key: 'month', label: 'This Month' }, { key: 'quarter', label: 'Quarter' },
    { key: 'year', label: 'This Year' }, { key: 'all', label: 'All Time' },
];

const ACTION_STYLE = {
    check_in: { label: 'Checked In', bg: 'bg-success-subtle', text: 'text-success', icon: 'box-arrow-in-right' },
    check_out: { label: 'Checked Out', bg: 'bg-danger-subtle', text: 'text-danger', icon: 'box-arrow-right' },
};
const actionStyle = (action) => ACTION_STYLE[action] || {
    label: (action || 'Unknown').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    bg: 'bg-secondary-subtle', text: 'text-secondary', icon: 'geo-alt',
};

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

    const TableSkeletonRows = ({ cols = 6 }) => (
        <>{[...Array(5)].map((_, i) => (
            <tr key={i}>
                {[...Array(cols)].map((__, j) => (
                    <td key={j} className={j === 0 ? 'ps-3' : ''}>
                        <SkeletonBase style={{ width: j === 0 ? '70px' : j === cols - 1 ? '60px' : `${60 + (j * 7) % 40}%`, height: '12px' }} />
                    </td>
                ))}
            </tr>
        ))}</>
    );

    return (
        <div className="p-2 p-md-3">
            {/* Header */}
            <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2 mb-3">
                <div>
                    <h4 className="fw-bold mb-1">Reports & Analytics</h4>
                    <p className="text-muted small mb-0">Leads, jobs, payments & glazier activity — live snapshot plus date-range breakdown</p>
                </div>
                <div className="d-flex gap-2 align-items-center">
                    <button className="btn btn-light border shadow-sm" style={{ borderRadius: '8px' }} onClick={() => { fetchDashboardSnapshot(); fetchReport(); }} disabled={loading} title="Refresh">
                        <i className={`bi bi-arrow-clockwise ${loading ? 'spin' : ''}`}></i>
                    </button>
                    <div className="position-relative" ref={exportRef}>
                        <button className="btn text-white fw-semibold shadow-sm" style={{ backgroundColor: QB_COLORS.navy, borderRadius: '8px', border: 'none' }}
                            onClick={(e) => { e.stopPropagation(); setShowExportMenu(v => !v); }} disabled={loading}>
                            <i className="bi bi-download me-2"></i>Export
                        </button>
                        {showExportMenu && (
                            <div className="position-absolute end-0 mt-2 shadow-lg border rounded-3 bg-white overflow-hidden" style={{ width: '210px', zIndex: 50 }}>
                                <button className="btn w-100 text-start px-3 py-2 small" onClick={() => { exportExcel({ summaryRows, leads, jobs, attendance, rangeLabel }); setShowExportMenu(false); }}>
                                    <i className="bi bi-file-earmark-excel text-success me-2"></i>Excel — full detail
                                </button>
                                <button className="btn w-100 text-start px-3 py-2 small border-top" onClick={() => { exportCSV(leads, [{ label: 'Lead #', value: 'lead_number' }, { label: 'Client', value: 'client_name' }, { label: 'Status', value: 'status' }, { label: 'Value', value: r => numVal(r.value) }, { label: 'Source', value: 'source' }, { label: 'Date', value: r => r.date || '' }], `leads-${rangeLabel}.csv`); setShowExportMenu(false); }}>
                                    <i className="bi bi-filetype-csv text-primary me-2"></i>Leads CSV
                                </button>
                                <button className="btn w-100 text-start px-3 py-2 small border-top" onClick={() => { exportCSV(jobs, [{ label: 'Job #', value: 'job_number' }, { label: 'Client', value: 'client_name' }, { label: 'Status', value: 'work_status' }, { label: 'Contract', value: r => numVal(r.contract_value) }, { label: 'Paid', value: r => numVal(r.paid_amount) }, { label: 'Date', value: r => r.date || '' }], `jobs-${rangeLabel}.csv`); setShowExportMenu(false); }}>
                                    <i className="bi bi-filetype-csv text-primary me-2"></i>Jobs CSV
                                </button>
                                {/* 🔥 Naya: Glazier Activity CSV export */}
                                <button
                                    className="btn w-100 text-start px-3 py-2 small border-top"
                                    onClick={() => {
                                        exportCSV(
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
                                        );
                                        setShowExportMenu(false);
                                    }}
                                    disabled={attendance.length === 0}
                                >
                                    <i className="bi bi-filetype-csv text-primary me-2"></i>Glazier Activity CSV
                                </button>
                            </div>
                        )}
                    </div>
                    <button className="btn btn-light border shadow-sm" style={{ borderRadius: '8px' }} onClick={() => navigate('/admin/dashboard')}>
                        <i className="bi bi-grid me-2"></i>Dashboard
                    </button>
                </div>
            </div>

            {error && (
                <div className="alert alert-danger d-flex align-items-center gap-2 mb-3 py-2" style={{ borderRadius: '10px', fontSize: '0.85rem' }}>
                    <i className="bi bi-exclamation-triangle"></i> {error}
                </div>
            )}

            {/* LIVE ALL-TIME SNAPSHOT */}
            <div className="d-flex align-items-center gap-2 mb-2">
                <span className="badge rounded-pill" style={{ backgroundColor: '#e8f5e9', color: QB_COLORS.green, fontSize: '10px', padding: '4px 10px' }}>
                    <i className="bi bi-broadcast me-1"></i>LIVE
                </span>
                <h6 className="fw-bold mb-0 text-muted" style={{ fontSize: '0.8rem', letterSpacing: '0.3px' }}>ALL-TIME BUSINESS SNAPSHOT</h6>
            </div>
            <div className="row g-2 g-md-3 mb-4">
                {loadingLive ? (
                    <>
                        <div className="col-6 col-lg-3"><MiniStatsSkeleton /></div>
                        <div className="col-6 col-lg-3"><MiniStatsSkeleton /></div>
                        <div className="col-6 col-lg-3"><MiniStatsSkeleton /></div>
                        <div className="col-6 col-lg-3"><MiniStatsSkeleton /></div>
                    </>
                ) : (
                    <>
                        <div className="col-6 col-lg-3"><MiniStatsCard title="Invoiced" amount={currency(overallStats?.contract_total || 0)} subtext="Total Contracts" color={QB_COLORS.blue} chartType="bar" /></div>
                        <div className="col-6 col-lg-3"><MiniStatsCard title="Received" amount={currency(overallStats?.total_collected || 0)} subtext="Collected Amount" color={QB_COLORS.green} chartType="area" /></div>
                        <div className="col-6 col-lg-3"><MiniStatsCard title="Outstanding" amount={currency(overallStats?.remaining_balance || 0)} subtext="Pending Balance" color={QB_COLORS.red} chartType="bar" /></div>
                        <div className="col-6 col-lg-3"><MiniStatsCard title="Collection Rate" amount={`${overallStats?.collected_percentage || 0}%`} subtext="Success Margin" color={QB_COLORS.dark} chartType="area" /></div>
                    </>
                )}
            </div>

            {/* DATE-RANGE FILTER */}
            {/* DATE-RANGE FILTER */}
            <div className="d-flex align-items-center gap-2 mb-2">
                <h6 className="fw-bold mb-0 text-muted" style={{ fontSize: '0.8rem', letterSpacing: '0.3px' }}>
                    <i className="bi bi-funnel me-1"></i>SELECTED RANGE BREAKDOWN
                </h6>
            </div>
            <div className="card border-0 shadow-sm p-2 p-md-3 mb-3" style={{ borderRadius: '12px' }}>
                <div className="d-flex align-items-center gap-2 flex-nowrap overflow-auto hide-scrollbar" style={{ paddingBottom: '2px' }}>
                    {PRESETS.map(p => (
                        <button key={p.key} onClick={() => handlePresetClick(p.key)}
                            className={`btn btn-sm px-3 fw-semibold flex-shrink-0 ${(!showCustom && preset === p.key) ? 'text-white' : 'text-muted'}`}
                            style={{ borderRadius: '20px', backgroundColor: (!showCustom && preset === p.key) ? QB_COLORS.navy : '#f1f5f9', border: 'none', fontSize: '0.75rem' }}>
                            {p.label}
                        </button>
                    ))}
                    <button onClick={() => setShowCustom(true)}
                        className={`btn btn-sm px-3 fw-semibold flex-shrink-0 ${showCustom ? 'text-white' : 'text-muted'}`}
                        style={{ borderRadius: '20px', backgroundColor: showCustom ? QB_COLORS.navy : '#f1f5f9', border: 'none', fontSize: '0.75rem' }}>
                        <i className="bi bi-calendar-range me-1"></i>Custom
                    </button>

                    {showCustom && (
                        <div className="d-flex align-items-center gap-1 flex-shrink-0 ms-1">
                            <input type="date" className="form-control form-control-sm" style={{ borderRadius: '8px', fontSize: '0.78rem' }}
                                value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
                            <span className="text-muted small">to</span>
                            <input type="date" className="form-control form-control-sm" style={{ borderRadius: '8px', fontSize: '0.78rem' }}
                                value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
                        </div>
                    )}

                    <span className="text-muted small ms-auto flex-shrink-0 ps-2" style={{ fontSize: '12px', whiteSpace: 'nowrap' }}>
                        Showing: <strong>{rangeLabelDisplay}</strong>
                        {loading && <span className="ms-2 text-primary"><i className="bi bi-arrow-repeat spin me-1"></i>updating…</span>}
                    </span>
                </div>
            </div>

            {/* Tabs */}
            <div className="d-flex p-1 mb-3 align-items-center hide-scrollbar" style={{ borderRadius: '10px', gap: '4px', backgroundColor: 'rgb(245, 247, 249)', overflowX: 'auto', whiteSpace: 'nowrap' }}>
                {[{ key: 'overview', label: 'Overview' }, { key: 'leads', label: 'Leads Report' }, { key: 'jobs', label: 'Jobs Report' }, { key: 'attendance', label: 'Glazier Activity' }].map(t => (
                    <button key={t.key} onClick={() => setActiveTab(t.key)}
                        className={`btn border-0 py-1.5 px-3 fw-semibold ${activeTab === t.key ? 'shadow-sm' : 'text-muted'}`}
                        style={{ borderRadius: '8px', fontSize: '0.8rem', backgroundColor: activeTab === t.key ? '#ffffff' : 'transparent', color: activeTab === t.key ? QB_COLORS.navy : '#6c757d' }}>
                        {t.label}
                    </button>
                ))}
            </div>

            {loading && !report ? (
                <>
                    <div className="row g-2 mb-3">
                        {[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="col-6 col-lg-2"><KpiSkeleton /></div>)}
                    </div>
                    <div className="row g-2 mb-3">
                        {[1, 2, 3, 4].map(i => <div key={i} className="col-6 col-lg-3"><KpiSkeleton /></div>)}
                    </div>
                    <div className="row g-3 mb-3">
                        <div className="col-12 col-lg-6"><ChartCardSkeleton height={190} /></div>
                        <div className="col-6 col-lg-3"><DonutSkeleton /></div>
                        <div className="col-6 col-lg-3"><DonutSkeleton /></div>
                    </div>
                </>
            ) : (
                <>
                    {activeTab === 'overview' && (
                        <>
                            <div className="row g-2 mb-3">
                                <div className="col-6 col-lg-2"><CompactKpi title="Received" value={currency(stats.amount_received)} subtext="in range" icon="cash-coin" color={QB_COLORS.green} /></div>
                                <div className="col-6 col-lg-2"><CompactKpi title="Pending" value={currency(stats.amount_pending)} subtext="in range" icon="hourglass-split" color={QB_COLORS.red} /></div>
                                <div className="col-6 col-lg-2"><CompactKpi title="Invoiced" value={currency(stats.invoiced_in_range)} subtext="in range" icon="receipt" color={QB_COLORS.blue} /></div>
                                <div className="col-6 col-lg-2"><CompactKpi title="Collected" value={`${stats.collection_rate || 0}%`} subtext="of invoiced" icon="graph-up-arrow" color={QB_COLORS.purple} /></div>
                                <div className="col-6 col-lg-2"><CompactKpi title="Leads" value={stats.leads_total || 0} subtext={`${stats.leads_won || 0} won`} icon="file-earmark-text" color={QB_COLORS.navy} /></div>
                                <div className="col-6 col-lg-2"><CompactKpi title="Conversion" value={`${stats.leads_conversion || 0}%`} subtext="lead → won" icon="bullseye" color={QB_COLORS.orange} /></div>
                            </div>
                            <div className="row g-2 mb-3">
                                <div className="col-6 col-lg-3"><CompactKpi title="Total Jobs" value={stats.jobs_total || 0} subtext="in range" icon="briefcase" color={QB_COLORS.navy} /></div>
                                <div className="col-6 col-lg-3"><CompactKpi title="Completed" value={stats.jobs_completed || 0} subtext="jobs done" icon="check-circle" color={QB_COLORS.green} /></div>
                                <div className="col-6 col-lg-3"><CompactKpi title="In Progress" value={stats.jobs_in_progress || 0} subtext="active work" icon="tools" color={QB_COLORS.orange} /></div>
                                <div className="col-6 col-lg-3"><CompactKpi title="Not Started" value={stats.jobs_pending || 0} subtext="pending" icon="clock-history" color={QB_COLORS.red} /></div>
                            </div>

                            <div className="row g-3 mb-3">
                                <div className="col-12 col-lg-6">
                                    <div className="card border-0 shadow-sm h-100" style={{ borderRadius: '12px' }}>
                                        <div className="card-body p-3">
                                            <h6 className="text-muted fw-bold text-uppercase mb-1" style={{ fontSize: '11px' }}>Invoiced vs Received</h6>
                                            <p className="text-muted mb-2" style={{ fontSize: '10px' }}>
                                                Invoice amount created vs. amount actually collected, by date
                                            </p>
                                            <div style={{ width: '100%', height: '190px' }}>
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <BarChart data={trend} barCategoryGap={trend.length <= 3 ? '40%' : '20%'}>
                                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                                                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                                                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `$${v}`} />
                                                        <Tooltip content={<CurrencyTooltip />} cursor={{ fill: 'rgba(52,73,126,0.06)' }} />
                                                        <Bar dataKey="invoiced" name="Invoiced" fill={QB_COLORS.navy} radius={[6, 6, 0, 0]} maxBarSize={40} />
                                                        <Bar dataKey="received" name="Received" fill={QB_COLORS.green} radius={[6, 6, 0, 0]} maxBarSize={40} />
                                                    </BarChart>
                                                </ResponsiveContainer>
                                            </div>
                                            {trend.length === 0 && <p className="text-muted text-center small mb-0">No invoice data in this range</p>}
                                            <div className="d-flex gap-3 mt-1" style={{ fontSize: '10px' }}>
                                                <span><i className="bi bi-circle-fill me-1" style={{ color: QB_COLORS.navy, fontSize: 6 }}></i>Invoiced</span>
                                                <span><i className="bi bi-circle-fill me-1" style={{ color: QB_COLORS.green, fontSize: 6 }}></i>Received</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <div className="col-6 col-lg-3">
                                    <DonutStat title="Job Status" data={jobStatus} totalLabel="Total Jobs" />
                                </div>
                                <div className="col-6 col-lg-3">
                                    <DonutStat title="Lead Sources" data={leadSources} totalLabel="Total Leads" />
                                </div>
                            </div>
                        </>
                    )}

                    {activeTab === 'leads' && (
                        <div className="card border-0 shadow-sm" style={{ borderRadius: '12px', overflow: 'hidden' }}>
                            <div className="p-3 bg-white d-flex justify-content-between align-items-center flex-wrap gap-2 border-bottom">
                                <div>
                                    <h6 className="fw-bold mb-0" style={{ fontSize: '0.9rem' }}>Leads in range</h6>
                                    <small className="text-muted">{leads.length} records · {currency(leads.reduce((s, l) => s + numVal(l.value), 0))} total value</small>
                                </div>
                            </div>
                            <div className="table-responsive">
                                <table className="table table-hover align-middle mb-0" style={{ fontSize: '0.82rem' }}>
                                    <thead className="bg-light border-bottom">
                                        <tr style={{ fontSize: '10.5px', textTransform: 'uppercase' }}>
                                            <th className="ps-3 border-0 text-muted">Lead #</th><th className="border-0 text-muted">Client</th>
                                            <th className="border-0 text-muted">Company</th><th className="border-0 text-muted">Status</th>
                                            <th className="border-0 text-muted">Value</th><th className="border-0 text-muted">Source</th>
                                            <th className="border-0 text-muted">Date</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {loading ? <TableSkeletonRows cols={7} /> : leads.length === 0 ? (
                                            <tr><td colSpan="7" className="text-center py-5 text-muted">No leads found in this range.</td></tr>
                                        ) : leads.map(l => (
                                            <tr key={l.id}>
                                                <td className="ps-3 fw-bold text-primary">{(l.lead_number || '').replace(/^LD-/, '')}</td>
                                                <td>{l.client_name}</td>
                                                <td className="text-muted">{l.company || '-'}</td>
                                                <td><span className="badge rounded-pill bg-light text-dark border text-capitalize" style={{ fontSize: '10px' }}>{l.status}</span></td>
                                                <td>{l.value ? currency(l.value) : '-'}</td>
                                                <td>{l.source}</td>
                                                <td className="text-muted">{l.date || '-'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {activeTab === 'jobs' && (
                        <div className="card border-0 shadow-sm" style={{ borderRadius: '12px', overflow: 'hidden' }}>
                            <div className="p-3 bg-white d-flex justify-content-between align-items-center flex-wrap gap-2 border-bottom">
                                <div>
                                    <h6 className="fw-bold mb-0" style={{ fontSize: '0.9rem' }}>Jobs in range</h6>
                                    <small className="text-muted">{jobs.length} records · {stats.jobs_completed || 0} completed · {(stats.jobs_pending || 0) + (stats.jobs_in_progress || 0)} not complete</small>
                                </div>
                            </div>
                            <div className="table-responsive">
                                <table className="table table-hover align-middle mb-0" style={{ fontSize: '0.82rem' }}>
                                    <thead className="bg-light border-bottom">
                                        <tr style={{ fontSize: '10.5px', textTransform: 'uppercase' }}>
                                            <th className="ps-3 border-0 text-muted">Job #</th><th className="border-0 text-muted">Client</th>
                                            <th className="border-0 text-muted">Source</th><th className="border-0 text-muted">Status</th>
                                            <th className="border-0 text-muted">Contract</th><th className="border-0 text-muted">Paid</th>
                                            <th className="border-0 text-muted">Balance</th><th className="border-0 text-muted">Date</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {loading ? <TableSkeletonRows cols={8} /> : jobs.length === 0 ? (
                                            <tr><td colSpan="8" className="text-center py-5 text-muted">No jobs found in this range.</td></tr>
                                        ) : jobs.map(j => (
                                            <tr key={j.id}>
                                                <td className="ps-3 fw-bold text-primary">{(j.job_number || '').replace(/^JB-/, '')}</td>
                                                <td>{j.client_name || 'N/A'}</td>
                                                <td className="text-muted">{j.source}</td>
                                                <td>
                                                    <span className={`badge rounded-pill ${(j.work_status || '').toLowerCase() === 'completed' ? 'bg-success-subtle text-success' : 'bg-warning-subtle text-warning'} text-capitalize`} style={{ fontSize: '10px' }}>
                                                        {(j.work_status || 'pending').replace('_', ' ')}
                                                    </span>
                                                </td>
                                                <td>{j.contract_value ? currency(j.contract_value) : '-'}</td>
                                                <td className="text-success fw-semibold">{j.paid_amount ? currency(j.paid_amount) : '-'}</td>
                                                <td className="text-danger">{j.balance ? currency(j.balance) : '-'}</td>
                                                <td className="text-muted">{j.date || '-'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {activeTab === 'attendance' && (
                        <div className="card border-0 shadow-sm" style={{ borderRadius: '12px', overflow: 'hidden' }}>
                            <div className="p-3 bg-white d-flex justify-content-between align-items-center flex-wrap gap-2 border-bottom">
                                <div>
                                    <h6 className="fw-bold mb-0" style={{ fontSize: '0.9rem' }}>Glazier Activity in range</h6>
                                    <small className="text-muted">
                                        {attendanceStats.total_records || 0} records · {attendanceStats.check_ins || 0} check-ins · {attendanceStats.check_outs || 0} check-outs · {attendanceStats.active_glaziers || 0} glaziers active
                                    </small>
                                </div>
                            </div>
                            <div className="table-responsive">
                                <table className="table table-hover align-middle mb-0" style={{ fontSize: '0.82rem' }}>
                                    <thead className="bg-light border-bottom">
                                        <tr style={{ fontSize: '10.5px', textTransform: 'uppercase' }}>
                                            <th className="ps-3 border-0 text-muted">Glazier</th><th className="border-0 text-muted">Job #</th>
                                            <th className="border-0 text-muted">Client</th><th className="border-0 text-muted">Action</th>
                                            <th className="border-0 text-muted">Recorded At</th><th className="border-0 text-muted">Location</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {loading ? <TableSkeletonRows cols={6} /> : attendance.length === 0 ? (
                                            <tr><td colSpan="6" className="text-center py-5 text-muted">No glazier activity found in this range.</td></tr>
                                        ) : attendance.map(a => {
                                            console.log(a);
                                            const st = actionStyle(a.action);
                                            return (
                                                <tr key={a.id}>
                                                    <td className="ps-3 fw-semibold">{a.glazier}</td>
                                                    <td className="text-primary fw-bold">{a.job_number || '-'}</td>
                                                    <td>{a.client_name || '-'}</td>
                                                    <td>
                                                        <span className={`badge rounded-pill ${st.bg} ${st.text}`} style={{ fontSize: '10px' }}>
                                                            <i className={`bi bi-${st.icon} me-1`}></i>{st.label}
                                                        </span>
                                                    </td>
                                                    <td className="text-muted">{fmtDateTime(a.recorded_at)}</td>
                                                    <td>
                                                        {a.lat && a.lng ? (
                                                            <a href={`https://maps.google.com/?q=${a.lat},${a.lng}`} target="_blank" rel="noreferrer" className="text-decoration-none">
                                                                <i className="bi bi-geo-alt-fill me-1"></i>View
                                                            </a>
                                                        ) : <span className="text-muted">-</span>}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            )}

            <style>{`
                .card { border-radius: 12px; border: 1px solid #e5e7eb; transition: all 0.2s ease; }
                .stats-card-hover:hover { transform: translateY(-2px); box-shadow: 0 6px 18px rgba(0,0,0,0.06) !important; }
                @keyframes shimmer { 0% { opacity: 0.6; } 50% { opacity: 1; } 100% { opacity: 0.6; } }
                .spin { animation: spin 0.8s linear infinite; }
                @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
                .hide-scrollbar { scrollbar-width: none; -ms-overflow-style: none; }
                .hide-scrollbar::-webkit-scrollbar { display: none; }
            `}</style>
        </div>
    );
};

export default Reports;