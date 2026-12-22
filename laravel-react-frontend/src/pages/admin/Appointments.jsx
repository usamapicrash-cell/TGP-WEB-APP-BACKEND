import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import AppointmentJobModal from './modal/AppointmentJobModal';
import { toast } from 'react-hot-toast';

const STATUS_STYLES = {
    completed: { bg: '#e8f5e9', color: '#2e7d32' },
    pending: { bg: '#fff3e0', color: '#ef6c00' },
    scheduled: { bg: '#e3f2fd', color: '#1976d2' },
    cancelled: { bg: '#ffebee', color: '#c62828' }
};

/* ---------- helpers ---------- */

// "2026-12-12" -> "Dec 12, 2026" (parsed as a LOCAL date, so US time zones don't shift it a day back)
const formatDate = (value) => {
    if (!value) return '-';
    const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
    if (Number.isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

// "09:00:00" -> "9:00 AM"
const formatTime = (value) => {
    if (!value) return '';
    const m = String(value).match(/^(\d{1,2}):(\d{2})/);
    if (!m) return value;
    const h = Number(m[1]);
    const suffix = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${m[2]} ${suffix}`;
};

// "Today" / "Tomorrow" / "Dec 12, 2026"
const dayLabel = (value) => {
    const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return formatDate(value);
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.round((d - today) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    return formatDate(value);
};

// All glaziers assigned to the job (pivot list); falls back to the single primary glazier
const getGlaziers = (app) => {
    const gjob = app.lead?.gjob;
    const list = Array.isArray(gjob?.glaziers) ? gjob.glaziers.filter(Boolean) : [];
    if (list.length > 0) return list;
    return gjob?.glazier ? [gjob.glazier] : [];
};

// Where a row should open: converted jobs -> work order, otherwise the lead
const getTargetPath = (app) => {
    const gjob = app.lead?.gjob;
    if (gjob?.status === 'job' && gjob?.id) return `/admin/work-orders/${gjob.id}`;
    const leadId = app.lead?.id || app.lead_id;
    return leadId ? `/admin/leads/${leadId}` : null;
};

const getInitial = (name) => (name ? String(name).trim().charAt(0).toUpperCase() : '?');

const TYPE_META = {
    site_visit: { label: 'Site', icon: 'bi-geo-alt-fill', bg: '#e0f2fe', color: '#0284c7' },
    appointment: { label: 'Appt', icon: 'bi-calendar-event-fill', bg: '#ede9fe', color: '#7c3aed' }
};

const getPaid = (app) => {
    const total = (app.lead?.payments || []).reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);
    return total.toFixed(2);
};

/* ---------- status dropdown (outside the page component so it does not remount on every render) ---------- */

const StatusDropdown = ({ currentStatus, appointmentId, onChange }) => {
    const style = STATUS_STYLES[currentStatus?.toLowerCase()] || STATUS_STYLES.pending;

    return (
        <span className="tgp-ap-statwrap" style={{ backgroundColor: style.bg, color: style.color }}>
            <span className="tgp-ap-dot" style={{ backgroundColor: style.color }}></span>
            <select
                className="tgp-ap-status"
                style={{ color: style.color }}
                value={currentStatus || 'pending'}
                onChange={(e) => onChange(appointmentId, e.target.value)}
                aria-label="Appointment status"
            >
                <option value="pending">Pending</option>
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
            </select>
        </span>
    );
};

const TableSkeleton = () => (
    <>
        {[...Array(5)].map((_, i) => (
            <tr key={i} className="tgp-ap-skel">
                <td><div className="tgp-ap-sk" style={{ width: 90, height: 16, marginBottom: 6 }}></div><div className="tgp-ap-sk" style={{ width: 60, height: 12 }}></div></td>
                <td><div className="tgp-ap-sk" style={{ width: 130, height: 16, marginBottom: 6 }}></div><div className="tgp-ap-sk" style={{ width: 90, height: 12 }}></div></td>
                <td><div className="tgp-ap-sk" style={{ width: 120, height: 24, borderRadius: 12 }}></div></td>
                <td><div className="tgp-ap-sk" style={{ width: 60, height: 22, borderRadius: 11 }}></div></td>
                <td><div className="tgp-ap-sk" style={{ width: 70, height: 16 }}></div></td>
                <td><div className="tgp-ap-sk" style={{ width: 100, height: 24, borderRadius: 12 }}></div></td>
            </tr>
        ))}
    </>
);

const STYLES = `
.tgp-ap { padding: 4px 0 24px; }
.tgp-ap-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
.tgp-ap-head h4 { margin: 0 0 2px; font-weight: 800; color: #0f172a; letter-spacing: -.01em; }
.tgp-ap-head p { margin: 0; color: #64748b; font-size: .85rem; }
.tgp-ap-new {
    display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border: 0; border-radius: 10px;
    background: #2b3a67; color: #fff; font-size: .85rem; font-weight: 600; cursor: pointer; font-family: inherit;
    box-shadow: 0 6px 16px rgba(43, 58, 103, .22); transition: background .15s, transform .05s;
}
.tgp-ap-new:hover { background: #34497e; }
.tgp-ap-new:active { transform: translateY(1px); }

.tgp-ap-card { background: #fff; border: 1px solid #edf2f7; border-radius: 14px; box-shadow: 0 1px 3px rgba(16, 24, 40, .04); overflow: hidden; }
.tgp-ap-filters { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1.3fr) minmax(0, 1.3fr) auto; gap: 10px; padding: 12px; margin-bottom: 14px; }
.tgp-ap-search { position: relative; }
.tgp-ap-search i { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #94a3b8; font-size: .9rem; pointer-events: none; }
.tgp-ap-input {
    width: 100%; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc;
    font-size: .88rem; color: #0f172a; font-family: inherit; outline: none; transition: border-color .15s, box-shadow .15s, background .15s;
}
.tgp-ap-search .tgp-ap-input { padding-left: 36px; }
.tgp-ap-input:focus { border-color: #2b3a67; background: #fff; box-shadow: 0 0 0 3px rgba(43, 58, 103, .12); }
.tgp-ap-clear {
    padding: 10px 14px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; color: #475569;
    font-size: .82rem; font-weight: 600; cursor: pointer; font-family: inherit; white-space: nowrap;
}
.tgp-ap-clear:hover { background: #f8fafc; }

.tgp-ap-err { display: flex; align-items: center; gap: 10px; padding: 12px 14px; margin-bottom: 14px; border-radius: 12px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: .85rem; }
.tgp-ap-err button { margin-left: auto; border: 0; background: none; color: #b91c1c; font-weight: 700; cursor: pointer; font-family: inherit; }

.tgp-ap-cardhead { display: flex; align-items: center; gap: 12px; padding: 16px 18px; }
.tgp-ap-cardicon { width: 40px; height: 40px; border-radius: 12px; background: #f1f5f9; color: #475569; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0; }
.tgp-ap-cardtitle { font-weight: 800; font-size: 1rem; color: #0f172a; line-height: 1.2; }
.tgp-ap-cardsub { font-size: .75rem; color: #94a3b8; }
.tgp-ap-count { margin-left: auto; padding: 4px 12px; border-radius: 999px; background: #f1f5f9; color: #475569; font-size: .72rem; font-weight: 700; white-space: nowrap; }

.tgp-ap-tablewrap { padding: 0 14px 14px; overflow-x: auto; }
.tgp-ap-table { width: 100%; border-collapse: separate; border-spacing: 0; }
.tgp-ap-table thead th {
    background: #f8fafc; color: #64748b; font-size: .66rem; text-transform: uppercase; letter-spacing: .08em;
    padding: 10px 14px; font-weight: 700; text-align: left; white-space: nowrap;
}
.tgp-ap-table thead th:first-child { border-radius: 10px 0 0 10px; }
.tgp-ap-table thead th:last-child { border-radius: 0 10px 10px 0; text-align: right; }
.tgp-ap-table td { padding: 14px; font-size: .85rem; color: #1e293b; vertical-align: middle; border-bottom: 1px solid #f1f5f9; }
.tgp-ap-table td:last-child { text-align: right; }
.tgp-ap-table tbody tr:last-child td { border-bottom: 0; }
.tgp-ap-table tbody tr:hover td { background: #fafbfd; }
.tgp-ap-table tbody tr:hover td:first-child { border-radius: 10px 0 0 10px; }
.tgp-ap-table tbody tr:hover td:last-child { border-radius: 0 10px 10px 0; }
.tgp-ap-click { cursor: pointer; }
.tgp-ap-click:focus-visible { outline: 2px solid #2b3a67; outline-offset: -2px; border-radius: 10px; }
.tgp-ap-strong { font-weight: 700; }
.tgp-ap-sub { display: flex; align-items: center; gap: 5px; font-size: .75rem; color: #94a3b8; margin-top: 2px; }
.tgp-ap-sub b { color: #475569; font-weight: 700; }
.tgp-ap-muted { color: #94a3b8; }

.tgp-ap-people { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.tgp-ap-noglz { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: .72rem; font-weight: 700; white-space: nowrap; }
.tgp-ap-person { display: inline-flex; align-items: center; gap: 9px; }
.tgp-ap-avatar { width: 26px; height: 26px; border-radius: 50%; background: #e2e8f0; color: #475569; font-size: .68rem; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }

.tgp-ap-type { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border-radius: 999px; font-size: .66rem; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; white-space: nowrap; }

.tgp-ap-statwrap { display: inline-flex; align-items: center; gap: 6px; padding: 3px 4px 3px 10px; border-radius: 999px; }
.tgp-ap-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.tgp-ap-status {
    border: 0; outline: none; background-color: transparent; padding: 2px 4px 2px 0; font-size: .68rem; font-weight: 800;
    letter-spacing: .05em; text-transform: uppercase; cursor: pointer; font-family: inherit; max-width: 100%;
}
.tgp-ap-status option { text-transform: none; color: #0f172a; background: #fff; }
.tgp-ap-statwrap:focus-within { box-shadow: 0 0 0 3px rgba(43, 58, 103, .2); }

.tgp-ap-empty { text-align: center; padding: 48px 16px !important; color: #94a3b8; }
.tgp-ap-empty i { display: block; font-size: 2rem; margin-bottom: 8px; opacity: .6; }

.tgp-ap-sk { border-radius: 6px; background: linear-gradient(110deg, #ececec 8%, #f5f5f5 18%, #ececec 33%); background-size: 200% 100%; animation: tgpApShine 1.5s linear infinite; }
@keyframes tgpApShine { to { background-position-x: -200%; } }

/* Tablet: stack filters */
@media (max-width: 991.98px) {
    .tgp-ap-filters { grid-template-columns: 1fr 1fr; }
    .tgp-ap-search { grid-column: 1 / -1; }
}

/* Phones: every row becomes a card */
@media (max-width: 767.98px) {
    .tgp-ap-filters { grid-template-columns: 1fr; }
    .tgp-ap-new { width: 100%; justify-content: center; }
    .tgp-ap-tablewrap { padding: 0 10px 10px; }
    .tgp-ap-table thead { display: none; }
    .tgp-ap-table, .tgp-ap-table tbody, .tgp-ap-table tr, .tgp-ap-table td { display: block; width: 100%; }
    .tgp-ap-table tbody tr { padding: 10px 6px; border-bottom: 1px solid #edf2f7; }
    .tgp-ap-table tbody tr:last-child { border-bottom: 0; }
    .tgp-ap-table tbody tr:hover td { background: transparent; }
    .tgp-ap-table td { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 6px 0; border: 0 !important; text-align: right; }
    .tgp-ap-table td::before { content: attr(data-label); flex-shrink: 0; font-size: .68rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: #94a3b8; text-align: left; }
    .tgp-ap-people { align-items: flex-end; }
    .tgp-ap-table td.tgp-ap-empty { display: block; text-align: center; }
    .tgp-ap-table td.tgp-ap-empty::before { display: none; }
}
`;

const AppointmentList = () => {
    const navigate = useNavigate();
    const [appointments, setAppointments] = useState([]);
    const [glaziers, setGlaziers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [search, setSearch] = useState('');
    const [selectedGlazier, setSelectedGlazier] = useState('');
    const [selectedStatus, setSelectedStatus] = useState('');
    const [showModal, setShowModal] = useState(false);

    // Only the latest request may update the list (older, slower responses are ignored)
    const requestIdRef = useRef(0);

    const fetchGlaziers = async () => {
        try {
            const { data } = await api.get('/users?role=glazier');
            setGlaziers(data || []);
        } catch (err) {
            console.error('Failed to fetch glaziers');
        }
    };

    const fetchAllAppointments = async () => {
        const myId = ++requestIdRef.current;
        setLoading(true);
        setError(null);
        try {
            const { data } = await api.get('/appointments', {
                params: {
                    q: 'appointment',
                    search: search,
                    glazier_id: selectedGlazier,
                    status: selectedStatus
                }
            });
            if (myId !== requestIdRef.current) return;
            setAppointments(data || []);
        } catch (err) {
            if (myId !== requestIdRef.current) return;
            setError(err);
            toast.error('Failed to load appointments');
        } finally {
            if (myId === requestIdRef.current) setLoading(false);
        }
    };

    // --- Action: Change Status ---
    const handleStatusChange = async (appointmentId, newStatus) => {
        try {
            await api.put(`/appointments/${appointmentId}/status`, { status: newStatus });
            toast.success(`Status updated to ${newStatus}`);
            // Update local state instead of refetching everything for better UX
            setAppointments((prev) => prev.map((app) =>
                app.id === appointmentId ? { ...app, status: newStatus } : app
            ));
        } catch (err) {
            toast.error('Failed to update status');
        }
    };

    const clearFilters = () => {
        setSearch('');
        setSelectedGlazier('');
        setSelectedStatus('');
    };

    useEffect(() => {
        fetchGlaziers();
    }, []);

    useEffect(() => {
        const delayDebounce = setTimeout(() => {
            fetchAllAppointments();
        }, 300);
        return () => clearTimeout(delayDebounce);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search, selectedGlazier, selectedStatus]);

    const hasFilters = !!(search || selectedGlazier || selectedStatus);

    return (
        <div className="tgp-ap">
            <style>{STYLES}</style>

            <AppointmentJobModal
                show={showModal}
                onClose={() => setShowModal(false)}
                onSuccess={fetchAllAppointments}
            />

            <div className="tgp-ap-head">
                <div>
                    <h4>Appointments</h4>
                    <p>Manage your schedule</p>
                </div>
                {/*<button type="button" className="tgp-ap-new" onClick={() => setShowModal(true)}>
                    <i className="bi bi-plus-lg"></i> New appointment
                </button>*/}
            </div>

            <div className="tgp-ap-card tgp-ap-filters">
                <div className="tgp-ap-search">
                    <i className="bi bi-search"></i>
                    <input
                        type="text"
                        className="tgp-ap-input"
                        placeholder="Search by name or ID..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
                <select
                    className="tgp-ap-input"
                    value={selectedGlazier}
                    onChange={(e) => setSelectedGlazier(e.target.value)}
                    aria-label="Filter by glazier"
                >
                    <option value="">All glaziers</option>
                    {glaziers.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <select
                    className="tgp-ap-input"
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                    aria-label="Filter by status"
                >
                    <option value="">All status</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="pending">Pending</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                </select>
                {hasFilters && (
                    <button type="button" className="tgp-ap-clear" onClick={clearFilters}>
                        <i className="bi bi-x-circle"></i> Clear
                    </button>
                )}
            </div>

            {error && !loading && (
                <div className="tgp-ap-err" role="alert">
                    <i className="bi bi-exclamation-triangle-fill"></i>
                    <span>Could not load appointments.</span>
                    <button type="button" onClick={fetchAllAppointments}>Try again</button>
                </div>
            )}

            <div className="tgp-ap-card">
                <div className="tgp-ap-cardhead">
                    <div className="tgp-ap-cardicon"><i className="bi bi-calendar3"></i></div>
                    <div>
                        <div className="tgp-ap-cardtitle">Upcoming schedule</div>
                        <div className="tgp-ap-cardsub">Site visits and appointments from today onwards</div>
                    </div>
                    {!loading && <span className="tgp-ap-count">{appointments.length} planned</span>}
                </div>

                <div className="tgp-ap-tablewrap">
                    <table className="tgp-ap-table">
                        <thead>
                            <tr>
                                <th>Date &amp; time</th>
                                <th>Client / project</th>
                                <th>Glazier</th>
                                <th>Type</th>
                                <th>Payment</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <TableSkeleton />
                            ) : appointments.length === 0 ? (
                                <tr>
                                    <td colSpan="6" className="tgp-ap-empty">
                                        <i className="bi bi-calendar-x"></i>
                                        No appointments found.
                                    </td>
                                </tr>
                            ) : (
                                appointments.map((app) => {
                                    const assigned = getGlaziers(app);
                                    const type = TYPE_META[app.type] || TYPE_META.appointment;
                                    const target = getTargetPath(app);
                                    return (
                                        <tr
                                            key={app.id}
                                            className={target ? 'tgp-ap-click' : ''}
                                            onClick={() => target && navigate(target)}
                                            onKeyDown={(e) => { if (target && e.key === 'Enter' && e.target === e.currentTarget) navigate(target); }}
                                            tabIndex={target ? 0 : undefined}
                                            title={target ? (target.includes('work-orders') ? 'Open work order' : 'Open lead') : undefined}
                                        >
                                            <td data-label="Date & time">
                                                <div>
                                                    <span className="tgp-ap-strong">{dayLabel(app.date)}</span>
                                                    <span className="tgp-ap-sub">
                                                        <i className="bi bi-clock"></i> {formatTime(app.time)}
                                                    </span>
                                                </div>
                                            </td>
                                            <td data-label="Client / project">
                                                <div>
                                                    <span className="tgp-ap-strong">{app.lead?.client_name || '-'}</span>
                                                    <span className="tgp-ap-sub">
                                                        {app.title} <b>{app.lead?.lead_number}</b>
                                                    </span>
                                                </div>
                                            </td>
                                            <td data-label="Glazier">
                                                {assigned.length > 0 ? (
                                                    <span className="tgp-ap-people">
                                                        {assigned.map((g) => (
                                                            <span className="tgp-ap-person" key={g.id || g.name}>
                                                                <span className="tgp-ap-avatar">{getInitial(g.name)}</span>
                                                                {g.name}
                                                            </span>
                                                        ))}
                                                    </span>
                                                ) : (
                                                    <span className="tgp-ap-noglz" title="Assign a glazier from the work order">
                                                        <i className="bi bi-exclamation-triangle-fill"></i> No glazier assigned
                                                    </span>
                                                )}
                                            </td>
                                            <td data-label="Type">
                                                <span className="tgp-ap-type" style={{ backgroundColor: type.bg, color: type.color }}>
                                                    <i className={`bi ${type.icon}`}></i> {type.label}
                                                </span>
                                            </td>
                                            <td data-label="Payment" className="tgp-ap-strong">$ {getPaid(app)}</td>
                                            <td data-label="Status" onClick={(e) => e.stopPropagation()}>
                                                <StatusDropdown
                                                    currentStatus={app.status}
                                                    appointmentId={app.id}
                                                    onChange={handleStatusChange}
                                                />
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default AppointmentList;