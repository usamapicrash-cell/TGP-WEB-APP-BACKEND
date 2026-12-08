import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AreaChart, Area, ResponsiveContainer,
    PieChart, Pie, Cell, Tooltip, XAxis, YAxis, CartesianGrid,
    LineChart, Line,
} from 'recharts';
import api from '../../api/axios'; // Aapka axios instance

const QB_COLORS = {
    green: '#2ca01c',
    blue: '#0077c5',
    orange: '#ed6a10',
    grey: '#d1d1d1',
    dark: '#393a3d',
    red: '#d52b1e',
    purple: '#8d10ee',
};

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';

const RANGES = [
    { key: 'today', label: 'Today' },
    { key: 'this_week', label: 'Week' },
    { key: 'this_month', label: 'Month' },
    { key: 'custom', label: 'Custom' },
];

const num = (v) => parseFloat(String(v ?? '0').replace(/,/g, '')) || 0;

const getInitials = (name) =>
    (name || '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('');

const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
};

// Appointment se glazier ka naam nikalna (original logic)
const getGlazierDisplay = (app) => {
    const gjob = app.gjob || app.lead?.gjob || {};
    if (gjob.glaziers && Array.isArray(gjob.glaziers) && gjob.glaziers.length > 0) {
        const names = gjob.glaziers.map((g) => g.name).filter(Boolean);
        if (names.length > 0) return names.join(', ');
    } else if (gjob.glazier && gjob.glazier.name) {
        return gjob.glazier.name;
    } else if (app.glazier && typeof app.glazier === 'string') {
        return app.glazier;
    }
    return 'Not Assigned';
};

/* ============================================================
   Small pieces
   ============================================================ */
const Skeleton = ({ style }) => <div className="skeleton-box" style={style} />;

const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        return (
            <div className="db-tooltip">
                {label && <div className="fw-bold">{label}</div>}
                <div style={{ color: payload[0].color || payload[0].fill }}>
                    {payload[0].name}: {payload[0].value}
                </div>
            </div>
        );
    }
    return null;
};

// Icon ke gird progress ring
const RingIcon = ({ color, icon, percent }) => {
    const r = 19;
    const c = 2 * Math.PI * r;
    const p = percent === null || percent === undefined ? 0 : Math.max(0, Math.min(100, percent));
    return (
        <span className="db-ring">
            <svg width="46" height="46" viewBox="0 0 46 46">
                <circle cx="23" cy="23" r={r} fill="none" stroke={`${color}22`} strokeWidth="4" />
                <circle
                    cx="23" cy="23" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round"
                    strokeDasharray={c} strokeDashoffset={c - (c * p) / 100}
                    transform="rotate(-90 23 23)" style={{ transition: 'stroke-dashoffset .6s ease' }}
                />
            </svg>
            <i className={`bi ${icon}`} style={{ color }}></i>
        </span>
    );
};

const StatTile = ({ title, amount, subtext, color, icon, percent, onClick }) => (
    <button type="button" className="db-stat" onClick={onClick} title="View details">
        <RingIcon color={color} icon={icon} percent={percent} />
        <span className="db-stat-body">
            <span className="db-stat-title">{title}</span>
            <span className="db-stat-value">{amount}</span>
            <span className="db-stat-sub">{subtext}</span>
        </span>
        <i className="bi bi-chevron-right db-stat-go"></i>
    </button>
);

const MiniEmpty = ({ icon, text }) => (
    <div className="db-mini-empty">
        <span><i className={`bi ${icon}`}></i></span>
        <small>{text}</small>
    </div>
);

const DonutCard = ({ title, data, totalTitle, totalValue }) => (
    <div className="db-card">
        <div className="db-card-head">
            <span className="db-card-title">{title}</span>
            <span className="db-mini-chip">{totalValue} {totalTitle}</span>
        </div>
        <div className="db-donut-body">
            <div className="db-donut">
                {totalValue > 0 ? (
                    <PieChart width={104} height={104}>
                        <Tooltip content={<CustomTooltip />} />
                        <Pie
                            data={data} innerRadius={34} outerRadius={49} paddingAngle={data.length > 1 ? 3 : 0}
                            cornerRadius={4} dataKey="value" stroke="none"
                        >
                            {data.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} style={{ outline: 'none' }} />
                            ))}
                        </Pie>
                    </PieChart>
                ) : (
                    <div className="db-donut-empty" />
                )}
                <span className="db-donut-total">{totalValue}</span>
            </div>
            <div className={`db-legend ${data.length > 5 ? 'scroll' : ''}`}>
                {data.length === 0 && <span className="db-muted">No data</span>}
                {data.map((item, i) => (
                    <div key={i} className="db-legend-row">
                        <span className="db-legend-name text-truncate">
                            <i style={{ backgroundColor: item.color }} />
                            {item.name}
                        </span>
                        <span className="db-legend-val">
                            {item.value}
                            <em>{totalValue > 0 ? `${Math.round((item.value / totalValue) * 100)}%` : '0%'}</em>
                        </span>
                    </div>
                ))}
            </div>
        </div>
    </div>
);

/* ============================================================
   Page
   ============================================================ */
const AdminDashboard = () => {
    const navigate = useNavigate();
    const [dashboardData, setDashboardData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [filterRange, setFilterRange] = useState('this_month');
    const [customDates, setCustomDates] = useState({ startDate: '', endDate: '' });
    const [activeDetailModal, setActiveDetailModal] = useState(null);

    const fetchDashboardData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const params = {
                range: filterRange,
                start_date: filterRange === 'custom' ? customDates.startDate : undefined,
                end_date: filterRange === 'custom' ? customDates.endDate : undefined,
            };

            const response = await api.get('/dashboard-data', { params });
            if (response.data.success) {
                setDashboardData(response.data.data);
            } else {
                throw new Error(response.data.message || 'Something went wrong');
            }
        } catch (err) {
            setError(err.message || 'Failed to connect to server');
        } finally {
            setLoading(false);
        }
    }, [filterRange, customDates]);

    useEffect(() => {
        if (filterRange !== 'custom' || (customDates.startDate && customDates.endDate)) {
            fetchDashboardData();
        }
    }, [fetchDashboardData, filterRange, customDates]);

    /* ---------------- Error ---------------- */
    if (error) {
        return (
            <div className="db-page d-flex flex-column justify-content-center align-items-center" style={{ minHeight: '70vh' }}>
                <div className="db-error">
                    <div className="db-empty-icon"><i className="bi bi-exclamation-octagon" style={{ color: QB_COLORS.red }}></i></div>
                    <div className="fw-bold" style={{ color: DARK_TEXT }}>Connection error</div>
                    <small className="text-muted d-block mb-3">{error}</small>
                    <button type="button" className="db-btn primary" onClick={fetchDashboardData}>
                        <i className="bi bi-arrow-clockwise"></i> Retry
                    </button>
                </div>
                <PageStyles />
            </div>
        );
    }

    /* ---------------- Initial skeleton ---------------- */
    if (loading && !dashboardData) {
        return (
            <div className="db-page container-fluid px-3 py-3 px-md-0">
                <Skeleton style={{ width: '220px', height: '26px', marginBottom: '16px' }} />
                <div className="db-stats mb-3">
                    {[1, 2, 3, 4].map((i) => <Skeleton key={i} style={{ height: '82px', borderRadius: '18px' }} />)}
                </div>
                <div className="db-grid-3 mb-3">
                    {[1, 2, 3].map((i) => <Skeleton key={i} style={{ height: '180px', borderRadius: '18px' }} />)}
                </div>
                <Skeleton style={{ height: '200px', borderRadius: '18px' }} />
                <PageStyles />
            </div>
        );
    }

    const stats = dashboardData?.stats || {};

    const leadData =
        dashboardData?.regionData?.map((item) => ({
            name: item.name,
            value: parseInt(item.value),
            color: item.color,
        })) || [];
    const totalLeads = leadData.reduce((acc, curr) => acc + curr.value, 0);

    const woColors = [QB_COLORS.orange, QB_COLORS.purple, QB_COLORS.blue, QB_COLORS.green];
    const workOrderData =
        dashboardData?.woStages?.map((stage, idx) => ({
            name: stage.stage,
            value: parseInt(stage.count),
            color: woColors[idx % woColors.length],
        })) || [];
    const totalWO = workOrderData.reduce((acc, curr) => acc + curr.value, 0);

    const recentInvoices = dashboardData?.recentInvoices || [];
    const appointments = dashboardData?.appointments || [];
    const topProducts = dashboardData?.topProducts || [];
    const latestPO = dashboardData?.latestPO || [];
    const totalSales = Math.max(1, topProducts.reduce((a, p) => a + num(p.sales), 0));

    // Rings ke %
    const contract = num(stats.contract_total);
    const invoicedPct = contract > 0 ? 100 : 0;
    const receivedPct = contract > 0 ? (num(stats.total_collected) / contract) * 100 : 0;
    const outstandingPct = contract > 0 ? (num(stats.remaining_balance) / contract) * 100 : 0;
    const ratePct = num(stats.collected_percentage);

    const today = new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });

    return (
        <div className={`db-page container-fluid px-3 py-3 px-md-0 ${loading ? 'db-dim' : ''}`}>
            {/* ---------------- Header ---------------- */}
            <div className="db-head mb-3">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>Business Overview</h5>
                    <p className="text-muted mb-0" style={{ fontSize: '.76rem' }}>
                        {getGreeting()} <span className="db-dot">•</span> {today}
                    </p>
                </div>

                <div className="db-controls">
                    <div className="db-segment">
                        {RANGES.map((r) => (
                            <button
                                key={r.key}
                                type="button"
                                className={`db-seg-btn ${filterRange === r.key ? 'active' : ''}`}
                                onClick={() => setFilterRange(r.key)}
                            >
                                {r.label}
                            </button>
                        ))}
                    </div>

                    {filterRange === 'custom' && (
                        <div className="db-dates">
                            <input
                                type="date"
                                value={customDates.startDate}
                                onChange={(e) => setCustomDates((prev) => ({ ...prev, startDate: e.target.value }))}
                            />
                            <span>to</span>
                            <input
                                type="date"
                                value={customDates.endDate}
                                onChange={(e) => setCustomDates((prev) => ({ ...prev, endDate: e.target.value }))}
                            />
                        </div>
                    )}

                    <button type="button" className="db-icon-btn" onClick={fetchDashboardData} disabled={loading} title="Refresh">
                        <i className={`bi bi-arrow-clockwise ${loading ? 'db-spin' : ''}`}></i>
                    </button>
                    <button type="button" className="db-btn primary" onClick={() => navigate('/admin/reports')}>
                        <i className="bi bi-bar-chart-line"></i> <span>Reports</span>
                    </button>
                </div>
            </div>

            {/* ---------------- Stat tiles ---------------- */}
            <div className="db-stats mb-3">
                <StatTile
                    title="Invoiced"
                    amount={`$${stats.contract_total || '0.00'}`}
                    subtext="Total contracts"
                    color={QB_COLORS.blue}
                    icon="bi-receipt"
                    percent={invoicedPct}
                    onClick={() => setActiveDetailModal({ type: 'invoiced', title: 'Invoiced Contracts' })}
                />
                <StatTile
                    title="Received"
                    amount={`$${stats.total_collected || '0.00'}`}
                    subtext="Collected amount"
                    color={QB_COLORS.green}
                    icon="bi-cash-coin"
                    percent={receivedPct}
                    onClick={() => setActiveDetailModal({ type: 'received', title: 'Collected Amount Details' })}
                />
                <StatTile
                    title="Outstanding"
                    amount={`$${stats.remaining_balance || '0.00'}`}
                    subtext="Pending balance"
                    color={QB_COLORS.red}
                    icon="bi-hourglass-split"
                    percent={outstandingPct}
                    onClick={() => setActiveDetailModal({ type: 'outstanding', title: 'Outstanding Balances' })}
                />
                <StatTile
                    title="Collection rate"
                    amount={`${stats.collected_percentage || 0}%`}
                    subtext="Success margin"
                    color={BRAND_NAVY}
                    icon="bi-graph-up-arrow"
                    percent={ratePct}
                    onClick={() => setActiveDetailModal({ type: 'rate', title: 'Collection Performance' })}
                />
            </div>

            {/* ---------------- Donuts + Top products ---------------- */}
            <div className="db-grid-3 mb-3">
                <DonutCard title="Lead sources" totalTitle="leads" totalValue={totalLeads} data={leadData} />
                <DonutCard title="Work order stages" totalTitle="jobs" totalValue={totalWO} data={workOrderData} />

                <div className="db-card">
                    <div className="db-card-head">
                        <span className="db-card-title">Top products</span>
                        <span className="db-mini-chip">{topProducts.length} items</span>
                    </div>
                    <div className="db-products">
                        {topProducts.length === 0 && <MiniEmpty icon="bi-box-seam" text="No sales yet" />}
                        {topProducts.slice(0, 5).map((product, i) => {
                            const share = Math.round((num(product.sales) / totalSales) * 100);
                            return (
                                <div key={i} className="db-product">
                                    <div className="d-flex justify-content-between align-items-center mb-1">
                                        <span className="db-product-name text-truncate">
                                            <b>{i + 1}</b>{product.name}
                                        </span>
                                        <span className="db-product-sales">
                                            {product.sales} sold <em>{share}%</em>
                                        </span>
                                    </div>
                                    <div className="db-bar">
                                        <span style={{ width: `${share}%` }} />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* ---------------- Upcoming schedule (full width) ---------------- */}
            <div className="db-card mb-3">
                <div className="db-card-head">
                    <div className="d-flex align-items-center gap-2">
                        <span className="db-head-icon"><i className="bi bi-calendar3"></i></span>
                        <div>
                            <div className="db-card-title big">Upcoming schedule</div>
                            <div className="db-card-sub">Next 7 days overview</div>
                        </div>
                    </div>
                    <span className="db-mini-chip">{appointments.length} planned</span>
                </div>

                {appointments.length > 0 && (
                    <div className="db-sch-head">
                        <div>Date &amp; time</div>
                        <div>Client / project</div>
                        <div className="db-c-glazier">Glazier</div>
                        <div>Type</div>
                        <div className="text-end">Status</div>
                    </div>
                )}

                <div className="db-sch-body">
                    {appointments.length === 0 && (
                        <MiniEmpty icon="bi-calendar-check" text="Nothing scheduled for the next 7 days" />
                    )}

                    {appointments.map((app, i) => {
                        const gjob = app.gjob || app.lead?.gjob || {};
                        const lead = app.lead || {};
                        const isActualJob = gjob.status === 'job';
                        const jobId = isActualJob ? gjob.id : app.job_id;
                        const leadId = app.lead_id || app.lead?.id;
                        const displayId = lead.order_no ? `#${lead.order_no}` : '';
                        const glazierDisplay = getGlazierDisplay(app);
                        const isSite = app.type === 'site_visit';
                        const isPending = !app.status || app.status === 'pending';

                        const handleRowClick = () => {
                            if (isActualJob) {
                                navigate(`/admin/work-orders/${jobId}`);
                            } else if (leadId) {
                                navigate(`/admin/leads/${leadId}`);
                            } else {
                                console.warn('No Job ID or Lead ID found for this appointment.');
                            }
                        };

                        return (
                            <div
                                key={app.id || i}
                                className="db-sch-row"
                                onClick={handleRowClick}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleRowClick();
                                }}
                            >
                                <div className="db-sch-when">
                                    <span className={`db-sch-date ${app.is_today ? 'today' : ''}`}>
                                        {app.is_today ? 'Today' : app.date}
                                    </span>
                                    <span className="db-sch-time"><i className="bi bi-clock"></i> {app.time}</span>
                                </div>

                                <div className="db-sch-client">
                                    <span className="db-sch-name text-truncate">{app.client || lead.client_name || 'N/A'}</span>
                                    <span className="db-sch-title text-truncate">
                                        {app.title} {displayId && <b>{displayId}</b>}
                                    </span>
                                </div>

                                <div className="db-c-glazier db-sch-glazier" title={glazierDisplay}>
                                    <span className="db-avatar">
                                        {getInitials(glazierDisplay.split(',')[0]) || <i className="bi bi-person"></i>}
                                    </span>
                                    <span className="text-truncate">{glazierDisplay}</span>
                                </div>

                                <div>
                                    <span className={`db-pill ${isSite ? 'site' : 'install'}`}>
                                        <i className={`bi ${isSite ? 'bi-geo-alt' : 'bi-tools'}`}></i>
                                        {isSite ? 'Site' : 'Install'}
                                    </span>
                                </div>

                                <div className="text-end">
                                    <span className={`db-status ${isPending ? 'pending' : 'done'}`}>
                                        <i></i>
                                        {app.status ? app.status : 'pending'}
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* ---------------- Invoices + POs (barabar height) ---------------- */}
            <div className="db-grid-pair">
                <div className="db-card">
                    <div className="db-card-head">
                        <span className="db-card-title">Recent invoices (due)</span>
                        <span className="db-mini-chip warn">{recentInvoices.length} unpaid</span>
                    </div>
                    <div className="db-spark">
                        <ResponsiveContainer width="100%" height={52}>
                            <AreaChart data={dashboardData?.chartData}>
                                <defs>
                                    <linearGradient id="invGrad" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={QB_COLORS.blue} stopOpacity={0.3} />
                                        <stop offset="95%" stopColor={QB_COLORS.blue} stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                                <XAxis dataKey="month" hide />
                                <YAxis hide />
                                <Tooltip content={<CustomTooltip />} />
                                <Area type="monotone" dataKey="invoices" name="Invoices" stroke={QB_COLORS.blue} fill="url(#invGrad)" strokeWidth={2} />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="db-list">
                        {recentInvoices.length === 0 && <MiniEmpty icon="bi-receipt" text="No due invoices" />}
                        {recentInvoices.map((inv, i) => (
                            <div key={i} className="db-li">
                                <span className="db-li-icon" style={{ color: QB_COLORS.blue, backgroundColor: `${QB_COLORS.blue}15` }}>
                                    <i className="bi bi-receipt"></i>
                                </span>
                                <div className="db-li-main">
                                    <span className="db-li-title text-truncate">{inv.lead?.client_name || 'Unknown client'}</span>
                                    <span className="db-li-sub">{inv.invoice_number}</span>
                                </div>
                                <div className="text-end flex-shrink-0">
                                    <span className="db-li-amt">${inv.total_amount || '0.00'}</span>
                                    <span className="db-li-tag warn">{inv.status}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="db-card">
                    <div className="db-card-head">
                        <span className="db-card-title">Latest purchase orders</span>
                        <span className="db-mini-chip">{latestPO.length} pending</span>
                    </div>
                    <div className="db-spark">
                        <ResponsiveContainer width="100%" height={52}>
                            <LineChart data={dashboardData?.chartData}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                                <XAxis dataKey="month" hide />
                                <YAxis hide />
                                <Tooltip content={<CustomTooltip />} />
                                <Line type="monotone" dataKey="po" name="POs" stroke={QB_COLORS.orange} strokeWidth={2} dot={false} />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="db-list">
                        {latestPO.length === 0 && <MiniEmpty icon="bi-cart-check" text="No pending POs" />}
                        {latestPO.map((po, i) => (
                            <div key={i} className="db-li">
                                <span className="db-li-icon" style={{ color: QB_COLORS.orange, backgroundColor: `${QB_COLORS.orange}15` }}>
                                    <i className="bi bi-cart"></i>
                                </span>
                                <div className="db-li-main">
                                    <span className="db-li-title text-truncate">{po.supplier?.name || 'Unknown supplier'}</span>
                                    <span className="db-li-sub">#{po.po_number}</span>
                                </div>
                                <div className="text-end flex-shrink-0">
                                    <span className="db-li-amt">${po.total}</span>
                                    <span className={`db-li-tag ${po.payment_status === 'PENDING' ? 'warn' : 'bad'}`}>
                                        {po.payment_status}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* ---------------- Stat detail modal ---------------- */}
            {activeDetailModal && (
                <div className="db-modal-wrap" onClick={() => setActiveDetailModal(null)}>
                    <div className="db-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="d-flex align-items-center justify-content-between mb-3">
                            <div className="fw-bold" style={{ color: DARK_TEXT }}>{activeDetailModal.title}</div>
                            <button type="button" className="db-icon-btn" onClick={() => setActiveDetailModal(null)} title="Close">
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>
                        <div className="db-modal-box">
                            <div className="d-flex justify-content-between mb-2">
                                <span className="db-muted">Applied filter</span>
                                <span className="fw-bold text-capitalize" style={{ fontSize: '.85rem' }}>{filterRange.replace('_', ' ')}</span>
                            </div>
                            <div className="d-flex justify-content-between">
                                <span className="db-muted">Value</span>
                                <span className="fw-bold" style={{ fontSize: '.95rem', color: BRAND_NAVY }}>
                                    {activeDetailModal.type === 'invoiced' && `$${stats.contract_total || '0.00'}`}
                                    {activeDetailModal.type === 'received' && `$${stats.total_collected || '0.00'}`}
                                    {activeDetailModal.type === 'outstanding' && `$${stats.remaining_balance || '0.00'}`}
                                    {activeDetailModal.type === 'rate' && `${stats.collected_percentage || 0}%`}
                                </span>
                            </div>
                        </div>
                        <button type="button" className="db-btn primary w-100 mt-3" onClick={() => setActiveDetailModal(null)}>
                            Close
                        </button>
                    </div>
                </div>
            )}

            <PageStyles />
        </div>
    );
};

/* ============================================================
   STYLES
   ============================================================ */
const PageStyles = () => (
    <style>{`
        // .db-page { background-color: #f8f9fa; }
        .db-page.db-dim .db-stats, .db-page.db-dim .db-grid-3, .db-page.db-dim .db-card { opacity: .65; transition: opacity .2s ease; }
        .db-muted { font-size: .75rem; color: #94a3b8; }
        .db-dot { color: #cbd5e1; margin: 0 4px; }

        /* ===== Header ===== */
        .db-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
        .db-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .db-segment { display: inline-flex; gap: 4px; padding: 3px; background: #eceff3; border-radius: 12px; }
        .db-seg-btn {
            border: 0; background: transparent; color: #6c757d; padding: 6px 14px; border-radius: 9px;
            font-size: .76rem; font-weight: 600; white-space: nowrap; transition: all .15s ease;
        }
        .db-seg-btn:hover:not(.active) { color: ${DARK_TEXT}; }
        .db-seg-btn.active { background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 2px 6px rgba(43,58,103,.3); }
        .db-dates {
            display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 8px;
            background: #fff; border: 1.5px solid #e5e9f0; border-radius: 12px; font-size: .72rem; color: #94a3b8;
        }
        .db-dates input { border: 0; outline: 0; background: transparent; font-size: .75rem; color: ${DARK_TEXT}; width: 118px; }
        .db-icon-btn {
            width: 38px; height: 38px; border: 1.5px solid #e5e9f0; border-radius: 12px; background: #fff; color: #64748b;
            display: inline-flex; align-items: center; justify-content: center; font-size: .95rem; flex-shrink: 0;
        }
        .db-icon-btn:hover:not(:disabled) { background: #f1f3f5; color: ${DARK_TEXT}; }
        .db-icon-btn:disabled { opacity: .5; }
        .db-spin { animation: db-spin-a .8s linear infinite; }
        @keyframes db-spin-a { to { transform: rotate(360deg); } }
        .db-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 38px; padding: 0 16px;
            border-radius: 12px; border: 0; font-weight: 700; font-size: .8rem; white-space: nowrap;
            transition: transform .1s ease, filter .15s ease;
        }
        .db-btn.primary { background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 6px 14px rgba(16,24,40,.14); }
        .db-btn.primary:hover { filter: brightness(1.1); }
        .db-btn:active { transform: scale(.98); }

        /* ===== Stat tiles ===== */
        .db-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
        .db-stat {
            position: relative; display: flex; align-items: center; gap: 14px; padding: 14px 16px; text-align: left;
            background: #fff; border: 1px solid #eef1f5; border-radius: 18px;
            box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 6px 18px rgba(16,24,40,.04);
            transition: transform .15s ease, box-shadow .15s ease, border-color .15s ease;
        }
        .db-stat:hover { transform: translateY(-2px); border-color: rgba(43,58,103,.2); box-shadow: 0 10px 26px rgba(16,24,40,.09); }
        .db-ring { position: relative; width: 46px; height: 46px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; }
        .db-ring svg { position: absolute; inset: 0; }
        .db-ring i { position: relative; font-size: 1.05rem; }
        .db-stat-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
        .db-stat-title { font-size: .64rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
        .db-stat-value { font-size: clamp(1.1rem, 1.7vw, 1.4rem); font-weight: 700; color: ${DARK_TEXT}; line-height: 1.15; }
        .db-stat-sub { font-size: .68rem; color: #94a3b8; }
        .db-stat-go { font-size: .7rem; color: #cbd5e1; transition: transform .15s ease, color .15s ease; }
        .db-stat:hover .db-stat-go { color: ${BRAND_NAVY}; transform: translateX(2px); }

        /* ===== Cards ===== */
        .db-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .db-grid-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
        .db-grid-pair > .db-card { display: flex; flex-direction: column; }
        .db-card {
            background: #fff; border: 1px solid #eef1f5; border-radius: 18px; padding: 16px 18px; min-width: 0;
            box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
        }
        .db-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
        .db-card-title { font-size: .66rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
        .db-card-title.big { font-size: .95rem; letter-spacing: 0; text-transform: none; color: ${DARK_TEXT}; font-weight: 700; line-height: 1.1; }
        .db-card-sub { font-size: .7rem; color: #94a3b8; margin-top: 2px; }
        .db-mini-chip {
            display: inline-flex; align-items: center; padding: 3px 11px; border-radius: 999px; white-space: nowrap;
            background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .66rem; font-weight: 700;
        }
        .db-mini-chip.warn { background: #fef3c7; color: #b45309; }
        .db-head-icon {
            width: 36px; height: 36px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center;
            background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-size: 1.05rem;
        }

        /* ===== Donut ===== */
        .db-donut-body { display: flex; align-items: center; gap: 18px; }
        .db-donut { position: relative; width: 104px; height: 104px; flex-shrink: 0; }
        .db-donut-empty { width: 104px; height: 104px; border-radius: 50%; border: 15px solid #f1f5f9; }
        .db-donut-total {
            position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none;
            font-size: 1.25rem; font-weight: 700; color: ${DARK_TEXT};
        }
        .db-legend { flex: 1; min-width: 0; }
        .db-legend.scroll { max-height: 104px; overflow-y: auto; }
        .db-legend-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 0; }
        .db-legend-name { display: inline-flex; align-items: center; gap: 8px; font-size: .76rem; color: #64748b; min-width: 0; }
        .db-legend-name i { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
        .db-legend-val { font-size: .78rem; font-weight: 700; color: ${DARK_TEXT}; white-space: nowrap; }
        .db-legend-val em { font-style: normal; font-size: .66rem; font-weight: 600; color: #94a3b8; margin-left: 6px; }

        /* ===== Top products ===== */
        .db-products { display: flex; flex-direction: column; gap: 12px; }
        .db-product-name { font-size: .8rem; font-weight: 600; color: ${DARK_TEXT}; min-width: 0; }
        .db-product-name b {
            display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; margin-right: 8px;
            border-radius: 7px; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .64rem;
        }
        .db-product-sales { font-size: .7rem; font-weight: 700; color: #64748b; flex-shrink: 0; margin-left: 8px; }
        .db-product-sales em { font-style: normal; font-weight: 600; color: #94a3b8; margin-left: 4px; }
        .db-bar { height: 5px; background: #f1f5f9; border-radius: 10px; overflow: hidden; }
        .db-bar span { display: block; height: 100%; border-radius: 10px; background: linear-gradient(90deg, ${BRAND_NAVY}, #5b73ad); transition: width .4s ease; }

        /* ===== Schedule ===== */
        .db-sch-head, .db-sch-row {
            display: grid; align-items: center; column-gap: 16px;
            grid-template-columns: 120px minmax(160px, 1.6fr) minmax(140px, 1.2fr) 100px 100px;
        }
        .db-sch-head {
            padding: 9px 12px; background: #f8fafc; border-radius: 10px;
            font-size: .62rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
        }
        .db-sch-body { max-height: 320px; overflow-y: auto; margin-top: 4px; }
        .db-sch-body::-webkit-scrollbar { width: 5px; }
        .db-sch-body::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
        .db-sch-row { padding: 10px 12px; border-bottom: 1px solid #f1f4f8; cursor: pointer; border-radius: 10px; transition: background-color .15s ease; }
        .db-sch-row:last-child { border-bottom: 0; }
        .db-sch-row:hover { background: #f6f8fb; }
        .db-sch-row:focus-visible { outline: 2px solid ${BRAND_BLUE}; outline-offset: -2px; }
        .db-sch-when { display: flex; flex-direction: column; }
        .db-sch-date { font-size: .8rem; font-weight: 700; color: ${DARK_TEXT}; }
        .db-sch-date.today { color: ${BRAND_NAVY}; }
        .db-sch-time { font-size: .7rem; color: #94a3b8; }
        .db-sch-time i { margin-right: 3px; }
        .db-sch-client { display: flex; flex-direction: column; min-width: 0; }
        .db-sch-name { font-size: .84rem; font-weight: 600; color: ${DARK_TEXT}; }
        .db-sch-title { font-size: .72rem; color: #94a3b8; }
        .db-sch-title b { color: ${BRAND_NAVY}; margin-left: 4px; font-weight: 700; }
        .db-sch-glazier { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: .78rem; color: #64748b; }
        .db-avatar {
            width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0; font-size: .62rem; font-weight: 700;
            display: inline-flex; align-items: center; justify-content: center; background: ${BRAND_TINT}; color: ${BRAND_NAVY};
        }
        .db-pill {
            display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px;
            font-size: .62rem; font-weight: 700; text-transform: uppercase; letter-spacing: .03em;
        }
        .db-pill.site { background: #e1f5fe; color: #0288d1; }
        .db-pill.install { background: #e8eaf6; color: #3949ab; }
        .db-status { display: inline-flex; align-items: center; gap: 5px; font-size: .64rem; font-weight: 700; text-transform: uppercase; }
        .db-status i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
        .db-status.pending { color: ${QB_COLORS.orange}; }
        .db-status.done { color: ${QB_COLORS.green}; }

        /* ===== Lists (invoices / POs) ===== */
        .db-spark { margin: -4px -6px 8px; }
        .db-list { display: flex; flex-direction: column; flex: 1; max-height: 190px; overflow-y: auto; }
        .db-li { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid #f1f4f8; }
        .db-li:last-child { border-bottom: 0; }
        .db-li-icon {
            width: 32px; height: 32px; border-radius: 10px; flex-shrink: 0; font-size: .9rem;
            display: inline-flex; align-items: center; justify-content: center;
        }
        .db-li-main { display: flex; flex-direction: column; min-width: 0; flex: 1; }
        .db-li-title { font-size: .8rem; font-weight: 600; color: ${DARK_TEXT}; }
        .db-li-sub { font-size: .68rem; color: #94a3b8; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
        .db-li-amt { display: block; font-size: .82rem; font-weight: 700; color: ${DARK_TEXT}; }
        .db-li-tag { display: inline-block; font-size: .58rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
        .db-li-tag.warn { color: ${QB_COLORS.orange}; }
        .db-li-tag.bad { color: ${QB_COLORS.red}; }

        /* ===== Empty / error / tooltip ===== */
        .db-mini-empty {
            flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
            padding: 22px 12px; text-align: center; color: #94a3b8;
        }
        .db-mini-empty span {
            width: 44px; height: 44px; border-radius: 50%; background: #f1f5f9; font-size: 1.15rem;
            display: inline-flex; align-items: center; justify-content: center;
        }
        .db-empty-icon {
            width: 56px; height: 56px; border-radius: 50%; background: #f1f5f9; color: #94a3b8;
            display: inline-flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 6px;
        }
        .db-error {
            text-align: center; padding: 28px 24px; background: #fff; border: 1px solid #eef1f5; border-radius: 18px;
            max-width: 380px; width: 100%; box-shadow: 0 8px 24px rgba(16,24,40,.06);
        }
        .db-tooltip {
            background: #fff; border: 1px solid #e5e9f0; border-radius: 10px; padding: 8px 10px; font-size: .74rem;
            box-shadow: 0 8px 20px rgba(16,24,40,.12);
        }

        /* ===== Modal ===== */
        .db-modal-wrap {
            position: fixed; inset: 0; z-index: 1050; background: rgba(15,23,42,.5); display: flex; align-items: center;
            justify-content: center; padding: 16px; animation: db-fade .15s ease;
        }
        .db-modal { width: 100%; max-width: 380px; background: #fff; border-radius: 18px; padding: 18px; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
        .db-modal-box { background: #f8fafc; border: 1px solid #eef1f5; border-radius: 14px; padding: 14px; }
        @keyframes db-fade { from { opacity: 0; } to { opacity: 1; } }

        .skeleton-box {
            border-radius: 8px;
            background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
            background-size: 200% 100%;
            animation: db-shimmer 1.4s infinite;
        }
        @keyframes db-shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

        /* ===== Laptop chhota ===== */
        @media (max-width: 1199.98px) {
            .db-stat { padding: 12px 12px; gap: 10px; }
            .db-stat-go { display: none; }
            .db-sch-head, .db-sch-row { grid-template-columns: 100px minmax(130px, 1.5fr) minmax(110px, 1fr) 90px 90px; column-gap: 12px; }
        }

        /* ===== Tablet ===== */
        @media (max-width: 991.98px) {
            .db-stats { grid-template-columns: repeat(2, 1fr); }
            .db-grid-3 { grid-template-columns: repeat(2, 1fr); }
            .db-grid-3 > :last-child { grid-column: 1 / -1; }
            .db-grid-pair { grid-template-columns: 1fr; }
        }

        /* ===== Mobile ===== */
        @media (max-width: 767.98px) {
            .db-page { padding-left: 10px !important; padding-right: 10px !important; }
            .db-controls { width: 100%; }
            .db-segment { flex: 1 1 100%; }
            .db-seg-btn { flex: 1; padding: 6px 4px; }
            .db-dates { flex: 1 1 100%; justify-content: space-between; }
            .db-dates input { width: 100%; min-width: 0; }
            .db-controls .db-btn { flex: 1; }
            .db-grid-3 { grid-template-columns: 1fr; }
            .db-card { padding: 14px; }

            .db-stats { gap: 8px; }
            .db-stat { padding: 10px; gap: 8px; border-radius: 16px; }
            .db-ring { width: 38px; height: 38px; }
            .db-ring svg { width: 38px; height: 38px; }
            .db-ring i { font-size: .9rem; }
            .db-stat-value { font-size: 1rem; }
            .db-stat-sub { display: none; }
            .db-donut-body { gap: 14px; }

            /* schedule: har row ek mini card */
            .db-sch-head { display: none; }
            .db-sch-body { max-height: none; }
            .db-sch-row {
                grid-template-columns: 1fr auto; row-gap: 6px; padding: 10px 4px;
                grid-template-areas:
                    "when   status"
                    "client client"
                    "glaz   type";
            }
            .db-sch-when { grid-area: when; flex-direction: row; align-items: baseline; gap: 8px; }
            .db-sch-row > :nth-child(2) { grid-area: client; }
            .db-sch-row > :nth-child(3) { grid-area: glaz; }
            .db-sch-row > :nth-child(4) { grid-area: type; justify-self: end; }
            .db-sch-row > :nth-child(5) { grid-area: status; }
            .db-c-glazier { display: flex; }
        }
    `}</style>
);

export default AdminDashboard;