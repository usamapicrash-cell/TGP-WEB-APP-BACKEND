import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useCall } from '../../context/CallingContext';
import VoicemailPlayer from '../../components/VoicemailPlayer';
import api from '../../api/axios';

const CALL_LOG_ENDPOINT = '/communications/call-logs';
const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)'; // brand navy ka halka tint
const DARK_TEXT = '#393a3d';
const GREEN = '#2ca01c';
const RED = '#d52b1e';
const PURPLE = '#7c3aed';

/* ============================================================
   VALIDATION
   ============================================================ */
const onlyDigits = (raw) => raw.replace(/\D/g, '');

const buildFullNumber = (localDigits, countryCodeOn) =>
    countryCodeOn ? `+1${localDigits}` : localDigits;

const validatePhone = (localDigits, countryCodeOn) => {
    if (!localDigits) return { valid: false, message: '' };

    if (countryCodeOn) {
        if (localDigits.length < 10) {
            const remaining = 10 - localDigits.length;
            return { valid: false, message: `${remaining} more digit${remaining > 1 ? 's' : ''} needed` };
        }
        if (localDigits.length > 10) {
            return { valid: false, message: 'US numbers must be exactly 10 digits' };
        }
        return { valid: true, message: '' };
    }

    if (localDigits.length < 7) {
        return { valid: false, message: 'Number is too short (min 7 digits)' };
    }
    if (localDigits.length > 15) {
        return { valid: false, message: 'Number is too long (max 15 digits)' };
    }
    return { valid: true, message: '' };
};

const formatForDisplay = (localDigits, countryCodeOn) => {
    if (!localDigits) return '';
    let grouped = localDigits;

    if (countryCodeOn) {
        const a = localDigits.slice(0, 3);
        const b = localDigits.slice(3, 6);
        const c = localDigits.slice(6, 10);
        grouped = a;
        if (localDigits.length > 3) grouped = `(${a}) ${b}`;
        if (localDigits.length > 6) grouped = `(${a}) ${b}-${c}`;
        return grouped;
    }

    if (localDigits.length > 6) {
        grouped = `${localDigits.slice(0, 3)}-${localDigits.slice(3, 6)}-${localDigits.slice(6)}`;
    } else if (localDigits.length > 3) {
        grouped = `${localDigits.slice(0, 3)}-${localDigits.slice(3)}`;
    }
    return grouped;
};

/* ============================================================
   KEYPAD CONFIG
   ============================================================ */
const KEYPAD_KEYS = [
    { digit: '1', sub: '' },
    { digit: '2', sub: 'ABC' },
    { digit: '3', sub: 'DEF' },
    { digit: '4', sub: 'GHI' },
    { digit: '5', sub: 'JKL' },
    { digit: '6', sub: 'MNO' },
    { digit: '7', sub: 'PQRS' },
    { digit: '8', sub: 'TUV' },
    { digit: '9', sub: 'WXYZ' },
    { digit: '*', sub: '' },
    { digit: '0', sub: '+' },
    { digit: '#', sub: '' },
];

/* ============================================================
   CALL LOG HELPERS
   ============================================================ */
const statusMeta = (status) => {
    const s = (status || '').toLowerCase();
    if (s === 'voicemail') {
        return { icon: 'bi-voicemail', color: PURPLE, label: 'Voicemail' };
    }
    if (s === 'missed') {
        return { icon: 'bi-telephone-x-fill', color: RED, label: 'Missed' };
    }
    if (['answered', 'completed', 'connected'].includes(s)) {
        return { icon: 'bi-telephone-fill', color: GREEN, label: 'Answered' };
    }
    if (['no-answer', 'no_answer', 'unanswered', 'timeout', 'expired'].includes(s)) {
        return { icon: 'bi-telephone-x-fill', color: '#ed6a10', label: 'No Answer' };
    }
    if (['busy', 'remote_busy'].includes(s)) {
        return { icon: 'bi-slash-circle-fill', color: '#ed6a10', label: 'Busy' };
    }
    if (['rejected', 'declined'].includes(s)) {
        return { icon: 'bi-x-circle-fill', color: RED, label: 'Declined' };
    }
    if (['cancelled', 'canceled'].includes(s)) {
        return { icon: 'bi-x-circle-fill', color: '#94a3b8', label: 'Cancelled' };
    }
    if (['failed'].includes(s)) {
        return { icon: 'bi-x-circle-fill', color: RED, label: 'Failed' };
    }
    return { icon: 'bi-telephone-fill', color: '#94a3b8', label: status || 'Unknown' };
};

const formatDuration = (seconds) => {
    const total = Number(seconds) || 0;
    if (!total) return '--';
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
};

const formatTimeOnly = (iso) => {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const dayLabel = (iso) => {
    if (!iso) return 'Earlier';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Earlier';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Today';
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
};

const getInitials = (name) => {
    if (!name || /^[\d+\s()-]+$/.test(name)) return null;
    return name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('');
};

/* ---------------- Skeleton row for loading state ---------------- */
const LogRowSkeleton = () => (
    <div className="d-flex align-items-center gap-3 px-3 py-3">
        <div className="skeleton-box flex-shrink-0" style={{ width: '40px', height: '40px', borderRadius: '50%' }} />
        <div className="flex-grow-1">
            <div className="skeleton-box mb-2" style={{ width: '45%', height: '12px' }} />
            {/*<div className="skeleton-box" style={{ width: '30%', height: '10px' }} />*/}
        </div>
        <div className="text-end">
            <div className="skeleton-box mb-2" style={{ width: '52px', height: '10px', marginLeft: 'auto' }} />
            {/*<div className="skeleton-box" style={{ width: '30px', height: '10px', marginLeft: 'auto' }} />*/}
        </div>
    </div>
);

/* ============================================================
   CALL LOG PANEL  (tabs: All / Missed / Voicemail)
   ============================================================ */
const TABS = [
    { key: 'all', label: 'All', icon: 'bi-list-ul' },
    { key: 'missed', label: 'Missed', icon: 'bi-telephone-x' },
    { key: 'voicemail', label: 'Voicemail', icon: 'bi-voicemail' },
];

const EMPTY_TEXT = {
    all: ['No call history yet', 'Your incoming, outgoing, and voicemail logs will appear here'],
    missed: ['No missed calls', 'Missed incoming calls will appear here'],
    voicemail: ['No voicemails', 'Messages left by callers will appear here'],
};

const UNDO_MS = 5000;

const mergeLogs = (current, restored) =>
    [...current, ...restored.filter((r) => !current.some((c) => c.id === r.id))].sort(
        (x, y) => new Date(y.created_at) - new Date(x.created_at)
    );

const CallLogPanel = ({ refreshToken, onRedial }) => {
    const [tab, setTab] = useState('all');
    const [logs, setLogs] = useState([]);
    const [missedUnseen, setMissedUnseen] = useState(0);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(false);
    const [selectMode, setSelectMode] = useState(false);
    const [selected, setSelected] = useState(() => new Set());
    const [toast, setToast] = useState(null); // { count } | { error }
    const isMountedRef = useRef(true);
    const pendingRef = useRef(null); // { ids, removed, timer } — Undo window me wait kar raha delete

    // silent = true: skeleton dikhaye bina background refresh (polling)
    const fetchLogs = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        setFetchError(false);
        try {
            const res = await api.get(CALL_LOG_ENDPOINT, { params: { limit: 30, type: tab } });
            const data = Array.isArray(res.data) ? res.data : (res.data?.data || []);
            if (!isMountedRef.current) return;
            // Jo delete Undo window me hain wo refresh par wapas na aayein
            const hide = pendingRef.current?.ids || [];
            setLogs(hide.length ? data.filter((l) => !hide.includes(l.id)) : data);
            if (typeof res.data?.missed_unseen === 'number') setMissedUnseen(res.data.missed_unseen);
        } catch (err) {
            console.error('Call log fetch error:', err);
            if (!isMountedRef.current) return;
            if (!silent) setLogs([]);
            setFetchError(true);
        } finally {
            if (isMountedRef.current && !silent) setLoading(false);
        }
    }, [tab]);

    // Pending delete ko ab asal me server par bhejo
    const commitPending = async () => {
        const p = pendingRef.current;
        if (!p) return;
        clearTimeout(p.timer);
        pendingRef.current = null;
        if (isMountedRef.current) setToast(null);

        try {
            await api.post(`${CALL_LOG_ENDPOINT}/bulk-delete`, { ids: p.ids });
            if (isMountedRef.current) fetchLogs(true);
        } catch (err) {
            console.error('Call log delete error:', err);
            if (isMountedRef.current) {
                setLogs((prev) => mergeLogs(prev, p.removed)); // fail hua to wapas dikhao
                setToast({ error: 'Could not delete. Please try again.' });
                setTimeout(() => isMountedRef.current && setToast(null), 4000);
            }
        }
    };

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            commitPending(); // page chhodte waqt pending delete ko finalize kar do
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        fetchLogs();
    }, [fetchLogs, refreshToken]);

    // Voicemail recording call khatam hone ke baad aati hai — halka background refresh
    useEffect(() => {
        const id = setInterval(() => fetchLogs(true), 30000);
        return () => clearInterval(id);
    }, [fetchLogs]);

    /* ---------------- Delete + Undo ---------------- */
    const removeLogs = async (ids) => {
        if (!ids.length) return;
        await commitPending(); // pehla batch pehle finalize

        const removed = logs.filter((l) => ids.includes(l.id));
        setLogs((prev) => prev.filter((l) => !ids.includes(l.id)));
        setSelected(new Set());
        setSelectMode(false);

        pendingRef.current = { ids, removed, timer: setTimeout(commitPending, UNDO_MS) };
        setToast({ count: ids.length });
    };

    const undoDelete = () => {
        const p = pendingRef.current;
        if (!p) return;
        clearTimeout(p.timer);
        pendingRef.current = null;
        setLogs((prev) => mergeLogs(prev, p.removed));
        setToast(null);
    };

    /* ---------------- Selection ---------------- */
    const toggleSelect = (id) => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const allSelected = logs.length > 0 && selected.size === logs.length;
    const toggleSelectAll = () => {
        setSelected(allSelected ? new Set() : new Set(logs.map((l) => l.id)));
    };

    const exitSelectMode = () => {
        setSelectMode(false);
        setSelected(new Set());
    };

    const changeTab = async (key) => {
        if (key === tab) return;
        await commitPending();
        exitSelectMode();
        setTab(key);
    };

    // Din ke hisab se grouping: Today / Yesterday / date
    const groups = useMemo(() => {
        const out = [];
        let last = null;
        logs.forEach((l) => {
            const label = dayLabel(l.created_at);
            if (label !== last) {
                out.push({ label, items: [] });
                last = label;
            }
            out[out.length - 1].items.push(l);
        });
        return out;
    }, [logs]);

    const [emptyTitle, emptySub] = EMPTY_TEXT[tab];

    return (
        <div className="dl-card dl-log-card position-relative">
            {/* ---------- Header ---------- */}
            {selectMode ? (
                <div className="dl-log-head dl-select-head">
                    <label className="d-flex align-items-center gap-2 mb-0" style={{ cursor: 'pointer' }}>
                        <input
                            type="checkbox"
                            className="form-check-input mt-0"
                            checked={allSelected}
                            onChange={toggleSelectAll}
                            disabled={logs.length === 0}
                        />
                        <span className="fw-semibold" style={{ color: DARK_TEXT, fontSize: '0.85rem' }}>
                            {selected.size > 0 ? `${selected.size} selected` : 'Select all'}
                        </span>
                    </label>
                    <div className="d-flex align-items-center gap-2">
                        <button
                            type="button"
                            className="btn btn-sm btn-danger rounded-pill px-3 d-inline-flex align-items-center gap-1"
                            style={{ fontSize: '0.78rem', fontWeight: 600 }}
                            disabled={selected.size === 0}
                            onClick={() => removeLogs([...selected])}
                        >
                            <i className="bi bi-trash3"></i> Delete
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-light rounded-pill px-3"
                            style={{ fontSize: '0.78rem', fontWeight: 600 }}
                            onClick={exitSelectMode}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            ) : (
                <div className="dl-log-head">
                    <div className="d-flex align-items-center gap-2">
                        <span className="dl-head-icon"><i className="bi bi-clock-history"></i></span>
                        <div>
                            <div className="fw-bold" style={{ color: DARK_TEXT, fontSize: '0.95rem', lineHeight: 1.1 }}>Call Log</div>
                            <div className="text-muted" style={{ fontSize: '0.7rem' }}>Recent activity</div>
                        </div>
                    </div>

                    {/* Segmented tabs */}
                    <div className="dl-segment">
                        {TABS.map((t) => {
                            const active = tab === t.key;
                            return (
                                <button
                                    key={t.key}
                                    type="button"
                                    className={`dl-seg-btn ${active ? 'active' : ''}`}
                                    onClick={() => changeTab(t.key)}
                                >
                                    <i className={`bi ${t.icon}`}></i>
                                    <span>{t.label}</span>
                                    {t.key === 'missed' && missedUnseen > 0 && (
                                        <span className="dl-seg-badge">{missedUnseen}</span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    <div className="d-flex align-items-center gap-1">
                        <button
                            className="dl-icon-btn"
                            onClick={() => setSelectMode(true)}
                            title="Select & delete"
                            disabled={loading || logs.length === 0}
                        >
                            <i className="bi bi-check2-square"></i>
                        </button>
                        <button
                            className="dl-icon-btn"
                            onClick={() => fetchLogs()}
                            title="Refresh"
                            disabled={loading}
                        >
                            <i className={`bi bi-arrow-clockwise ${loading ? 'spin' : ''}`}></i>
                        </button>
                    </div>
                </div>
            )}

            {/* ---------- List ---------- */}
            <div className="dl-log-body">
                {loading && [...Array(6)].map((_, i) => <LogRowSkeleton key={i} />)}

                {/* Empty / Error State */}
                {!loading && logs.length === 0 && (
                    <div className="dl-empty">
                        <div className="dl-empty-icon">
                            <i className={`bi ${fetchError ? 'bi-exclamation-triangle' : tab === 'voicemail' ? 'bi-voicemail' : 'bi-telephone'}`}></i>
                        </div>
                        <div className="fw-semibold" style={{ fontSize: '0.92rem', color: '#64748b' }}>
                            {fetchError ? 'Unable to load call history' : emptyTitle}
                        </div>
                        <small style={{ color: '#94a3b8' }}>
                            {fetchError ? 'Click the refresh button to try again' : emptySub}
                        </small>
                    </div>
                )}

                {/* Grouped Call Logs */}
                {!loading && groups.map((group) => (
                    <div key={group.label}>
                        <div className="dl-day">{group.label}</div>

                        {group.items.map((log, idx) => {
                            const meta = statusMeta(log.status);
                            const isOutbound = (log.direction || 'outbound').toLowerCase() === 'outbound';
                            const number = log.phone_number || log.number || 'Unknown';
                            const name = log.client_name || log.name;
                            const initials = getInitials(name);
                            const hasVoicemail = Boolean(log.has_voicemail || log.voicemail_url);
                            const vmSent = isOutbound && Boolean(log.vm_sent_at);
                            const isUnseen = log.is_seen === false && !isOutbound;
                            const isSelected = selected.has(log.id);

                            return (
                                <div
                                    key={log.id || idx}
                                    className={`dl-row ${isSelected ? 'selected' : ''} ${isUnseen ? 'unseen' : ''}`}
                                    onClick={() => (selectMode ? toggleSelect(log.id) : onRedial?.(number, name))}
                                    title={selectMode ? 'Select' : 'Click to redial'}
                                >
                                    <div className="d-flex align-items-center gap-3">
                                        {selectMode && (
                                            <input
                                                type="checkbox"
                                                className="form-check-input mt-0 flex-shrink-0"
                                                checked={isSelected}
                                                onChange={() => toggleSelect(log.id)}
                                                onClick={(e) => e.stopPropagation()}
                                            />
                                        )}

                                        {/* Avatar + status badge */}
                                        <div className="dl-avatar">
                                            {initials ? <span>{initials}</span> : <i className="bi bi-person-fill"></i>}
                                            <span className="dl-avatar-badge" style={{ backgroundColor: meta.color }}>
                                                <i className={`bi ${meta.icon}`}></i>
                                            </span>
                                        </div>

                                        {/* Main */}
                                        <div className="flex-grow-1 overflow-hidden">
                                            <div className="d-flex align-items-center gap-2">
                                                <span className="dl-name text-truncate">{name || number}</span>
                                                {hasVoicemail && <span className="dl-vm-pill"><i className="bi bi-voicemail"></i> Voicemail</span>}
                                                {vmSent && <span className="dl-vm-pill dl-vm-sent"><i className="bi bi-send-check"></i> Voicemail sent</span>}
                                            </div>
                                            <div className="dl-sub text-truncate">
                                                <i className={`bi ${isOutbound ? 'bi-arrow-up-right' : 'bi-arrow-down-left'}`}></i>
                                                <span>{isOutbound ? 'Outgoing' : 'Incoming'}</span>
                                                <span className="dl-dot">•</span>
                                                <span style={{ color: meta.color, fontWeight: 600 }}>{meta.label}</span>
                                                {name && (
                                                    <>
                                                        <span className="dl-dot">•</span>
                                                        <span className="font-monospace">{number}</span>
                                                    </>
                                                )}
                                            </div>
                                        </div>

                                        {/* Right */}
                                        <div className="text-end flex-shrink-0">
                                            <div className="dl-time">{formatTimeOnly(log.created_at)}</div>
                                            <div className="dl-duration">
                                                <i className="bi bi-stopwatch"></i> {formatDuration(log.duration)}
                                            </div>
                                        </div>

                                        {/* Per-row delete (hover par; touch devices par hamesha) */}
                                        {!selectMode && (
                                            <button
                                                type="button"
                                                className="dl-row-del"
                                                title="Delete"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    removeLogs([log.id]);
                                                }}
                                            >
                                                <i className="bi bi-trash3"></i>
                                            </button>
                                        )}
                                    </div>

                                    {/* Jo voicemail humne client ko chhoda uska text */}
                                    {vmSent && (
                                        <div className="dl-vm-panel dl-vm-panel-sent" onClick={(e) => e.stopPropagation()}>
                                            <div className="dl-vm-sent-title"><i className="bi bi-voicemail"></i> You left this voicemail{log.vm_sent_at ? ` · ${formatTimeOnly(log.vm_sent_at)}` : ''}</div>
                                            <div className="dl-vm-sent-text">{log.vm_sent_message || 'Default voicemail message'}</div>
                                        </div>
                                    )}

                                    {/* Voicemail audio (sirf jis call ka voicemail ho) */}
                                    {hasVoicemail && (
                                        <div className="dl-vm-panel" onClick={(e) => e.stopPropagation()}>
                                            <VoicemailPlayer logId={log.id} duration={log.voicemail_duration} />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>

            {/* Footer hint */}
            {!loading && logs.length > 0 && (
                <div className="dl-log-foot">
                    Showing the latest {logs.length} {logs.length === 1 ? 'call' : 'calls'} · Click a call to redial
                </div>
            )}

            {/* ---------- Undo / error toast ---------- */}
            {toast && (
                <div className="dl-toast" style={{ backgroundColor: toast.error ? '#b42318' : '#1e293b' }}>
                    {toast.error ? (
                        <span>{toast.error}</span>
                    ) : (
                        <>
                            <span>{toast.count} call{toast.count > 1 ? 's' : ''} deleted</span>
                            <button type="button" className="dl-toast-undo" onClick={undoDelete}>
                                Undo
                            </button>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

/* ============================================================
   VOICEMAIL TEMPLATES  (shared list: add / edit / delete)
   Staff pick these during a call from the call widget.
   ============================================================ */
const TEMPLATE_TITLE_MAX = 60;
const TEMPLATE_BODY_MAX = 500;
const EMPTY_FORM = { id: null, title: '', body: '' };

const VoicemailTemplatesModal = ({ templates, onChanged, onClose }) => {
    const [form, setForm] = useState(null);        // null = list only, object = add/edit form
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [deleteId, setDeleteId] = useState(null); // row waiting for "Yes, delete"

    const titleInputRef = useRef(null);

    // Close with Escape
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    // Keep the page behind the modal still while it is open
    useEffect(() => {
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, []);

    // Focus the name field when the form opens, without scrolling the page
    useEffect(() => {
        if (form) titleInputRef.current?.focus({ preventScroll: true });
    }, [form?.id, form === null]); // eslint-disable-line react-hooks/exhaustive-deps

    const startAdd = () => { setError(''); setDeleteId(null); setForm({ ...EMPTY_FORM }); };
    const startEdit = (t) => { setError(''); setDeleteId(null); setForm({ id: t.id, title: t.title, body: t.body }); };
    const cancelForm = () => { setForm(null); setError(''); };

    const canSave = form && form.title.trim() && form.body.trim() && !saving;

    const save = async () => {
        if (!canSave) return;
        setSaving(true);
        setError('');
        try {
            const payload = { title: form.title.trim(), body: form.body.trim() };
            if (form.id) await api.put(`/communications/voicemail-templates/${form.id}`, payload);
            else await api.post('/communications/voicemail-templates', payload);
            await onChanged();
            setForm(null);
        } catch (err) {
            console.error('Template save error:', err);
            setError('Could not save the template. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const remove = async (id) => {
        setSaving(true);
        setError('');
        try {
            await api.delete(`/communications/voicemail-templates/${id}`);
            await onChanged();
            setDeleteId(null);
        } catch (err) {
            console.error('Template delete error:', err);
            setError('Could not delete the template. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    // Rendered in <body> so it always sits above the portal's top bar and sidebar
    return createPortal(
        <div className="vt-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="vt-modal" role="dialog" aria-label="Voicemail templates">
                <div className="vt-head">
                    <div>
                        <div className="vt-title">Voicemail templates</div>
                        <div className="vt-sub">Shown to staff during a call. One tap plays the message after the beep.</div>
                    </div>
                    <button type="button" className="vt-x" onClick={onClose} aria-label="Close"><i className="bi bi-x-lg"></i></button>
                </div>

                <div className="vt-body">
                    {templates.length === 0 && !form && (
                        <div className="vt-empty">No templates yet. Add your first one.</div>
                    )}

                    {templates.map((t) => (
                        <div key={t.id} className={`vt-item ${form?.id === t.id ? 'is-editing' : ''}`}>
                            <div className="vt-item-main">
                                <div className="vt-item-title">{t.title}</div>
                                <div className="vt-item-text">{t.body}</div>
                            </div>
                            {deleteId === t.id ? (
                                <div className="vt-confirm">
                                    <span>Delete?</span>
                                    <button type="button" className="vt-btn vt-btn-danger" disabled={saving} onClick={() => remove(t.id)}>Yes</button>
                                    <button type="button" className="vt-btn" onClick={() => setDeleteId(null)}>No</button>
                                </div>
                            ) : (
                                <div className="vt-actions">
                                    <button type="button" className="vt-icon" title="Edit" onClick={() => startEdit(t)}><i className="bi bi-pencil"></i></button>
                                    <button type="button" className="vt-icon vt-icon-del" title="Delete" onClick={() => { setForm(null); setDeleteId(t.id); }}><i className="bi bi-trash3"></i></button>
                                </div>
                            )}
                        </div>
                    ))}

                    {form && (
                        <div className="vt-form">
                            <div className="vt-form-title">{form.id ? 'Edit template' : 'New template'}</div>
                            <input
                                type="text"
                                className="vt-input"
                                placeholder="Name (e.g. Quote follow-up)"
                                maxLength={TEMPLATE_TITLE_MAX}
                                value={form.title}
                                onChange={(e) => setForm({ ...form, title: e.target.value })}
                                ref={titleInputRef}
                            />
                            <textarea
                                className="vt-input"
                                rows={4}
                                placeholder="Message the client will hear"
                                maxLength={TEMPLATE_BODY_MAX}
                                value={form.body}
                                onChange={(e) => setForm({ ...form, body: e.target.value })}
                            />
                            <div className="vt-count">{form.body.length}/{TEMPLATE_BODY_MAX}</div>
                            <div className="d-flex gap-2 justify-content-end">
                                <button type="button" className="vt-btn" onClick={cancelForm} disabled={saving}>Cancel</button>
                                <button type="button" className="vt-btn vt-btn-primary" onClick={save} disabled={!canSave}>
                                    {saving ? 'Saving…' : 'Save'}
                                </button>
                            </div>
                        </div>
                    )}

                    {error && <div className="vt-error"><i className="bi bi-exclamation-circle me-1"></i>{error}</div>}
                </div>

                {!form && (
                    <div className="vt-foot">
                        <button type="button" className="vt-btn vt-btn-primary" onClick={startAdd}>
                            <i className="bi bi-plus-lg me-1"></i> Add template
                        </button>
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
};

/* ============================================================
   DIALER PAGE
   ============================================================ */
const Dialer = () => {
    const { callState, makeCall, endCall, voicemailTemplates, fetchVoicemailTemplates } = useCall();
    const [showTemplates, setShowTemplates] = useState(false);
    const [localDigits, setLocalDigits] = useState('');
    const [countryCodeOn, setCountryCodeOn] = useState(true); // +1 default ON
    const [clientName, setClientName] = useState('');
    const [touched, setTouched] = useState(false);
    const [refreshToken, setRefreshToken] = useState(0);
    const prevStatusRef = useRef('idle');
    const inputRef = useRef(null);
    const pageRef = useRef(null);

    // Fit the page exactly to the visible screen height (no browser scroll, no extra gap).
    // Measures where the page starts and the parent's bottom padding, so it works whatever the header height is.
    useLayoutEffect(() => {
        const el = pageRef.current;
        if (!el) return undefined;

        const fit = () => {
            const parent = el.parentElement;
            const parentPadBottom = parent ? parseFloat(window.getComputedStyle(parent).paddingBottom) || 0 : 0;
            const top = el.getBoundingClientRect().top + window.scrollY;
            const h = Math.floor(window.innerHeight - top - parentPadBottom);
            el.style.setProperty('--dl-h', `${Math.max(h, 0)}px`);
        };

        fit();
        window.addEventListener('resize', fit);
        let ro;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(fit);
            ro.observe(document.body);
        }
        return () => {
            window.removeEventListener('resize', fit);
            if (ro) ro.disconnect();
        };
    }, []);

    const maxLen = countryCodeOn ? 10 : 15;
    const { valid, message } = validatePhone(localDigits, countryCodeOn);
    const fullNumber = buildFullNumber(localDigits, countryCodeOn);

    // 'ended' (client ne cut kiya wala panel) busy nahi hai — naya call karna allowed hai
    const isBusy = callState.status !== 'idle' && callState.status !== 'ended';

    // Call khatam hote hi (idle ya ended) call log refresh
    useEffect(() => {
        const prev = prevStatusRef.current;
        prevStatusRef.current = callState.status;

        const wasLive = prev !== 'idle' && prev !== 'ended';
        const nowDone = callState.status === 'idle' || callState.status === 'ended';

        if (wasLive && nowDone) {
            const t1 = setTimeout(() => setRefreshToken((n) => n + 1), 1500);
            const t2 = setTimeout(() => setRefreshToken((n) => n + 1), 15000); // voicemail recording ke liye
            return () => {
                clearTimeout(t1);
                clearTimeout(t2);
            };
        }
    }, [callState.status]);

    const appendDigit = (digit) => {
        if (!/\d/.test(digit)) return;
        setTouched(true);
        setLocalDigits((prev) => (prev.length >= maxLen ? prev : prev + digit));
    };

    const handleKeyPress = (digit) => appendDigit(digit);

    const handleManualChange = (e) => {
        setTouched(true);
        const digits = onlyDigits(e.target.value).slice(0, maxLen);
        setLocalDigits(digits);
    };

    const handleBackspace = () => setLocalDigits((prev) => prev.slice(0, -1));

    const handleClear = () => {
        setLocalDigits('');
        setTouched(false);
    };

    const toggleCountryCode = () => {
        setCountryCodeOn((prev) => {
            const next = !prev;
            setLocalDigits((d) => (next ? d.slice(0, 10) : d));
            return next;
        });
        setTouched(true);
    };

    const handleRedial = (number, name) => {
        const digits = onlyDigits(number);
        if (digits.startsWith('1') && digits.length === 11) {
            setCountryCodeOn(true);
            setLocalDigits(digits.slice(1));
        } else {
            setCountryCodeOn(false);
            setLocalDigits(digits.slice(0, 15));
        }
        setClientName(name || '');
        setTouched(true);
        inputRef.current?.focus();
    };

    const handleCall = () => {
        setTouched(true);
        if (!valid || isBusy) return;
        makeCall(fullNumber, clientName || fullNumber);
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') handleCall();
        if (e.key === 'Backspace' && document.activeElement !== inputRef.current) handleBackspace();
    };

    useEffect(() => {
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [localDigits, valid, isBusy, clientName, countryCodeOn]);

    return (
        <div className="dl-page container-fluid" ref={pageRef}>
            {/* ---------------- Page header (right aligned) ---------------- */}
            <div className="dl-top d-flex align-items-center justify-content-end flex-wrap gap-2">
                {/*<h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>Dialer</h5>*/}
                {/*<p className="text-muted mb-0" style={{ fontSize: '0.76rem' }}>Enter a number to dial — your call log updates automatically</p>*/}
                <span className={`dl-status-chip ${isBusy ? 'busy' : ''}`}>
                    <span className="dl-status-dot" />
                    {isBusy ? `In call · ${callState.status}` : 'Ready to call'}
                </span>
                <button type="button" className="vt-open-btn" onClick={() => setShowTemplates(true)}>
                    <i className="bi bi-voicemail"></i> Voicemail templates
                </button>
            </div>

            <div className="row g-3 dl-grid">
                {/* ---------------- Dialer Column ---------------- */}
                <div className="col-12 col-lg-5 col-xl-4">
                    <div className="dl-card dl-dialer mx-auto">
                        <div className="dl-dialer-inner">
                            {/* Top row: label + country code switch */}
                            <div className="d-flex align-items-center justify-content-between mb-2">
                                <span className="dl-label">New call</span>
                                <button
                                    type="button"
                                    className={`dl-cc-toggle ${countryCodeOn ? 'on' : ''}`}
                                    onClick={toggleCountryCode}
                                    disabled={isBusy}
                                    title="Toggle US/CA +1 country code"
                                >
                                    <span className="dl-cc-knob" />
                                    <span className="dl-cc-text">+1</span>
                                </button>
                            </div>

                            {/* Number display */}
                            <div className={`dl-display ${touched && localDigits ? (valid ? 'valid' : 'invalid') : ''}`}>
                                {countryCodeOn && <span className="dl-prefix">+1</span>}
                                <input
                                    ref={inputRef}
                                    type="tel"
                                    inputMode="numeric"
                                    className="dl-number-input"
                                    placeholder="Enter number"
                                    value={formatForDisplay(localDigits, countryCodeOn)}
                                    onChange={handleManualChange}
                                    disabled={isBusy}
                                />
                                <button
                                    type="button"
                                    className="dl-backspace"
                                    style={{ visibility: localDigits ? 'visible' : 'hidden' }}
                                    onClick={handleBackspace}
                                    onDoubleClick={handleClear}
                                    title="Backspace (double-click to clear)"
                                    disabled={isBusy}
                                >
                                    <i className="bi bi-backspace"></i>
                                </button>
                            </div>

                            <div className="d-flex align-items-center justify-content-between mt-1 mb-2" style={{ minHeight: '16px' }}>
                                <span className="dl-hint">
                                    {touched && localDigits && !valid ? (
                                        <span className="text-danger">
                                            <i className="bi bi-exclamation-circle me-1"></i>{message}
                                        </span>
                                    ) : touched && localDigits && valid ? (
                                        <span style={{ color: GREEN }}>
                                            <i className="bi bi-check-circle-fill me-1"></i>Valid number
                                        </span>
                                    ) : (
                                        <span className="text-muted">Type or use the keypad</span>
                                    )}
                                </span>
                                <span className="dl-hint text-muted">{localDigits.length}/{maxLen}</span>
                            </div>

                            {/* Client name */}
                            <div className="dl-name-field mb-2">
                                <i className="bi bi-person"></i>
                                <input
                                    type="text"
                                    placeholder="Client name (optional)"
                                    value={clientName}
                                    onChange={(e) => setClientName(e.target.value)}
                                    disabled={isBusy}
                                />
                            </div>

                            {/* Keypad */}
                            <div className="dl-keypad mb-2">
                                {KEYPAD_KEYS.map(({ digit, sub }) => (
                                    <button
                                        key={digit}
                                        type="button"
                                        className="dl-key"
                                        onClick={() => handleKeyPress(digit)}
                                        disabled={isBusy || (/\d/.test(digit) && localDigits.length >= maxLen)}
                                    >
                                        <span className="dl-key-digit">{digit}</span>
                                        <span className="dl-key-sub">{sub || '\u00A0'}</span>
                                    </button>
                                ))}
                            </div>

                            {/* Call / End */}
                            {!isBusy ? (
                                <button
                                    type="button"
                                    className="dl-call-btn"
                                    style={{ backgroundColor: valid ? GREEN : '#cbd5e1' }}
                                    onClick={handleCall}
                                    disabled={!valid}
                                >
                                    <i className="bi bi-telephone-fill"></i> Call
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className="dl-call-btn"
                                    style={{ backgroundColor: RED }}
                                    onClick={endCall}
                                >
                                    <i className="bi bi-telephone-x-fill"></i> End call
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* ---------------- Call Log Column ---------------- */}
                <div className="col-12 col-lg-7 col-xl-8 dl-col-log">
                    <CallLogPanel refreshToken={refreshToken} onRedial={handleRedial} />
                </div>
            </div>

            {showTemplates && (
                <VoicemailTemplatesModal
                    templates={voicemailTemplates || []}
                    onChanged={fetchVoicemailTemplates}
                    onClose={() => setShowTemplates(false)}
                />
            )}

            <style>{`
                /* offset = AdminLayout ke top header ki height. Agar neeche thoda scroll bache to is value ko adjust karein. */
                .dl-page { --dl-offset: 60px; background-color: #f8f9fa; padding: 10px 0px; min-height: 100%; }
                .dl-top { margin-bottom: 12px; }

                /* ===== Desktop: ek screen me fit, page scroll nahi ===== */
                @media (min-width: 992px) {
                    .dl-page {
                        height: var(--dl-h, calc(100vh - var(--dl-offset)));
                        padding-bottom: 0;
                        display: flex; flex-direction: column; overflow: hidden;
                    }
                    .dl-grid { flex: 1 1 0; min-height: 0; }
                    .dl-col-log { display: flex; min-height: 0; }
                    .dl-col-log > .dl-log-card { flex: 1; min-width: 0; min-height: 0; }
                    .dl-log-body { flex: 1 1 0; min-height: 0; max-height: none; }
                }
                /* Bohat chhoti height par clipping se behtar hai ke page scroll ho */
                @media (min-width: 992px) and (max-height: 640px) {
                    .dl-page { height: auto; min-height: calc(100vh - var(--dl-offset)); overflow: visible; }
                    .dl-log-body { flex: none; max-height: 420px; }
                }

                /* ===== Cards ===== */
                .dl-card {
                    background: #fff; border: 1px solid #eef1f5; border-radius: 16px;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 6px 18px rgba(16,24,40,.05);
                    overflow: hidden;
                }
                .dl-dialer { max-width: 360px; width: 100%; }
                .dl-dialer-inner { padding: 14px 16px 16px; }
                .dl-label { font-size: .66rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }

                /* ===== Status chip ===== */
                .dl-status-chip {
                    display: inline-flex; align-items: center; gap: 7px;
                    padding: 4px 12px; border-radius: 999px; font-size: .74rem; font-weight: 600;
                    background: #e8f6e6; color: ${GREEN}; border: 1px solid #cfeccb;
                }
                .dl-status-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
                .dl-status-chip.busy { background: #fff3e0; color: #ef6c00; border-color: #ffe0b2; }
                .dl-status-chip.busy .dl-status-dot { animation: dl-blink 1.1s infinite; }
                @keyframes dl-blink { 0%,100% { opacity: 1; } 50% { opacity: .3; } }

                /* ===== +1 switch ===== */
                .dl-cc-toggle {
                    position: relative; display: inline-flex; align-items: center; justify-content: flex-end;
                    width: 52px; height: 24px; padding: 0 9px; border: 0; border-radius: 999px;
                    background: #e5e9f0; color: #64748b; font-size: .68rem; font-weight: 700;
                    transition: background-color .2s ease, color .2s ease;
                }
                .dl-cc-toggle.on { background: ${BRAND_BLUE}; color: #fff; justify-content: flex-start; }
                .dl-cc-knob {
                    position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%;
                    background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .2s ease;
                }
                .dl-cc-toggle.on .dl-cc-knob { transform: translateX(28px); }
                .dl-cc-toggle:disabled { opacity: .6; }

                /* ===== Number display ===== */
                .dl-display {
                    display: flex; align-items: center; gap: 6px; padding: 6px 10px;
                    background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 14px;
                    transition: border-color .2s ease, box-shadow .2s ease;
                }
                .dl-display:focus-within { border-color: ${BRAND_BLUE}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .dl-display.valid { border-color: #b7e2b2; }
                .dl-display.invalid { border-color: #f1b5b0; }
                .dl-prefix { font-size: 1.1rem; font-weight: 700; color: #b0b9c6; flex-shrink: 0; }
                .dl-number-input {
                    flex: 1; min-width: 0; border: 0; background: transparent; outline: 0; text-align: center;
                    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700;
                    font-size: clamp(1rem, 3.6vw, 1.3rem); letter-spacing: .02em; color: ${DARK_TEXT};
                }
                .dl-number-input::placeholder { color: #b8c0cc; font-weight: 600; }
                .dl-backspace {
                    border: 0; background: transparent; color: #94a3b8; width: 28px; height: 28px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: .9rem;
                }
                .dl-backspace:hover { background: #e9edf3; color: ${DARK_TEXT}; }
                .dl-hint { font-size: .7rem; }

                /* ===== Client name ===== */
                .dl-name-field {
                    display: flex; align-items: center; gap: 8px; padding: 0 12px; height: 36px;
                    background: #f8fafc; border: 1.5px solid transparent; border-radius: 11px; color: #94a3b8;
                }
                .dl-name-field:focus-within { border-color: ${BRAND_BLUE}; background: #fff; }
                .dl-name-field input {
                    flex: 1; border: 0; outline: 0; background: transparent; font-size: .8rem; color: ${DARK_TEXT};
                }

                /* ===== Keypad (height screen ke hisab se shrink hoti hai) ===== */
                .dl-keypad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
                .dl-key {
                    height: clamp(38px, 6.2vh, 52px); border-radius: 13px; background: #fff; border: 1px solid #e5e9f0;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04);
                    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0;
                    color: ${DARK_TEXT}; transition: background-color .12s ease, transform .08s ease, box-shadow .12s ease;
                }
                .dl-key:hover:not(:disabled) { background: #f1f5f9; box-shadow: 0 2px 6px rgba(16,24,40,.08); }
                .dl-key:active:not(:disabled) { transform: scale(.95); background: #e2e8f0; }
                .dl-key:disabled { opacity: .5; }
                .dl-key-digit { font-size: 1.1rem; font-weight: 600; line-height: 1; }
                .dl-key-sub { font-size: .46rem; letter-spacing: .12em; color: #94a3b8; line-height: 1; min-height: 7px; }

                /* ===== Call button ===== */
                .dl-call-btn {
                    width: 100%; height: 44px; border: 0; border-radius: 13px; color: #fff;
                    font-weight: 700; font-size: .95rem; letter-spacing: .02em;
                    display: flex; align-items: center; justify-content: center; gap: 8px;
                    box-shadow: 0 6px 14px rgba(16,24,40,.14); transition: transform .1s ease, filter .15s ease, background-color .2s ease;
                }
                .dl-call-btn:hover:not(:disabled) { filter: brightness(1.06); }
                .dl-call-btn:active:not(:disabled) { transform: scale(.98); }
                .dl-call-btn:disabled { box-shadow: none; cursor: not-allowed; }

                /* ===== Call log ===== */
                .dl-log-card { display: flex; flex-direction: column; }
                .dl-log-head {
                    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
                    padding: 10px 14px; border-bottom: 1px solid #eef1f5; background: #fff;
                }
                .dl-select-head { background: #eef4fb; }
                .dl-head-icon {
                    width: 32px; height: 32px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-size: .95rem;
                }
                .dl-segment { display: inline-flex; gap: 3px; padding: 3px; background: #f1f3f5; border-radius: 10px; }
                .dl-seg-btn {
                    display: inline-flex; align-items: center; gap: 5px; border: 0; background: transparent; color: #6c757d;
                    padding: 4px 10px; border-radius: 8px; font-size: .74rem; font-weight: 600; transition: all .15s ease;
                }
                .dl-seg-btn:hover:not(.active) { color: ${DARK_TEXT}; }
                .dl-seg-btn.active { background: ${BRAND_BLUE}; color: #fff; box-shadow: 0 2px 6px rgba(43,58,103,.3); }
                .dl-seg-badge {
                    background: ${RED}; color: #fff; border-radius: 999px; font-size: .58rem; font-weight: 700;
                    min-width: 16px; height: 16px; padding: 0 4px; display: inline-flex; align-items: center; justify-content: center;
                }
                .dl-seg-btn.active .dl-seg-badge { background: #fff; color: ${RED}; }
                .dl-icon-btn {
                    width: 30px; height: 30px; border: 0; border-radius: 9px; background: transparent; color: #64748b;
                    display: inline-flex; align-items: center; justify-content: center;
                }
                .dl-icon-btn:hover:not(:disabled) { background: #f1f3f5; color: ${DARK_TEXT}; }
                .dl-icon-btn:disabled { opacity: .4; }

                /* mobile/tablet default (desktop par upar media query override karti hai) */
                .dl-log-body { overflow-y: auto; max-height: 480px; min-height: 260px; padding-bottom: 6px; }
                .dl-day {
                    position: sticky; top: 0; z-index: 2; padding: 7px 14px 4px; background: rgba(255,255,255,.95);
                    backdrop-filter: blur(4px); font-size: .64rem; font-weight: 700; letter-spacing: .08em;
                    text-transform: uppercase; color: #94a3b8;
                }

                .dl-row {
                    position: relative; margin: 1px 8px; padding: 7px 10px; border-radius: 12px; cursor: pointer;
                    transition: background-color .15s ease;
                }
                .dl-row:hover { background: #f6f8fb; }
                .dl-row.selected { background: #e7f1fb; }
                .dl-row.unseen { background: #fff7f5; }
                .dl-row.unseen::before {
                    content: ''; position: absolute; left: -4px; top: 10px; bottom: 10px; width: 3px; border-radius: 3px; background: ${RED};
                }
                .dl-avatar {
                    position: relative; flex-shrink: 0; width: 36px; height: 36px; border-radius: 50%;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-weight: 700; font-size: .78rem;
                    display: inline-flex; align-items: center; justify-content: center;
                }
                .dl-avatar i.bi-person-fill { font-size: 1rem; }
                .dl-avatar-badge {
                    position: absolute; right: -3px; bottom: -3px; width: 16px; height: 16px; border-radius: 50%;
                    border: 2px solid #fff; color: #fff; font-size: .45rem;
                    display: inline-flex; align-items: center; justify-content: center;
                }
                .dl-name { font-weight: 600; font-size: .85rem; color: ${DARK_TEXT}; }
                .dl-row.unseen .dl-name { font-weight: 700; }
                .dl-vm-pill {
                    display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 999px;
                    background: #f3e8ff; color: ${PURPLE}; font-size: .58rem; font-weight: 700; white-space: nowrap;
                }
                .dl-vm-sent { background: #dcfce7; color: #15803d; }
                .dl-vm-panel-sent { background: #f0fdf4; border-color: #bbf7d0; }
                .dl-vm-sent-title { font-size: .62rem; font-weight: 700; color: #15803d; }
                .dl-vm-sent-text { font-size: .72rem; color: #334155; margin-top: 2px; white-space: normal; }
                .dl-sub { font-size: .7rem; color: #7b8794; display: flex; align-items: center; gap: 5px; margin-top: 1px; }
                .dl-sub i { font-size: .65rem; color: #94a3b8; }
                .dl-dot { color: #cbd5e1; }
                .dl-time { font-size: .74rem; font-weight: 600; color: ${DARK_TEXT}; }
                .dl-duration { font-size: .66rem; color: #94a3b8; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
                .dl-duration i { font-size: .6rem; }
                .dl-vm-panel {
                    margin: 6px 0 2px 48px; padding: 5px 8px; background: #faf5ff; border: 1px solid #efe1ff; border-radius: 10px;
                }
                .dl-row-del {
                    flex-shrink: 0; width: 28px; height: 28px; border: 0; border-radius: 50%; background: transparent; color: #94a3b8;
                    opacity: 0; display: inline-flex; align-items: center; justify-content: center; font-size: .85rem;
                    transition: opacity .15s ease, background-color .15s ease, color .15s ease;
                }
                .dl-row:hover .dl-row-del { opacity: 1; }
                .dl-row-del:hover { background: #fde8e6; color: ${RED}; }
                @media (hover: none) { .dl-row-del { opacity: 1; } }

                .dl-empty {
                    min-height: 240px; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;
                    text-align: center; padding: 20px; gap: 3px;
                }
                .dl-empty-icon {
                    width: 54px; height: 54px; border-radius: 50%; background: #f1f5f9; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 6px;
                }
                .dl-log-foot {
                    padding: 6px 14px; border-top: 1px solid #eef1f5; font-size: .66rem; color: #94a3b8; text-align: center; background: #fcfdfe;
                }

                /* ===== Toast ===== */
                .dl-toast {
                    position: absolute; left: 50%; bottom: 40px; transform: translateX(-50%); z-index: 5;
                    display: flex; align-items: center; gap: 12px; padding: 7px 16px; border-radius: 999px;
                    color: #fff; font-size: .76rem; white-space: nowrap; box-shadow: 0 8px 20px rgba(0,0,0,.25);
                    animation: dl-pop .2s ease;
                }
                .dl-toast-undo { border: 0; background: transparent; color: #7dd3fc; font-weight: 700; font-size: .76rem; padding: 0; }
                @keyframes dl-pop { from { opacity: 0; transform: translate(-50%, 8px); } to { opacity: 1; transform: translate(-50%, 0); } }

                .spin { animation: spin-anim 0.8s linear infinite; }
                @keyframes spin-anim { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
                .skeleton-box {
                    border-radius: 6px;
                    background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
                    background-size: 200% 100%;
                    animation: shimmer 1.4s infinite;
                }
                @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                @media (max-width: 575.98px) {
                    .dl-page { padding: 12px; }
                    .dl-log-head { padding: 10px; }
                    .dl-segment { width: 100%; order: 3; }
                    .dl-seg-btn { flex: 1; justify-content: center; padding: 5px 6px; }
                    .dl-vm-panel { margin-left: 0; }
                }
            `}</style>

            <style>{`
                /* ===== Voicemail templates (button + modal) ===== */
                .vt-open-btn {
                    display: inline-flex; align-items: center; gap: 6px; border: 1px solid #e5e9f0; background: #fff;
                    color: ${DARK_TEXT}; border-radius: 999px; padding: 5px 12px; font-size: .76rem; font-weight: 600;
                    transition: background-color .15s ease, border-color .15s ease;
                }
                .vt-open-btn:hover { background: #f6f8fb; border-color: #d5dbe5; }
                .vt-open-btn i { color: ${PURPLE}; }

                .vt-overlay {
                    position: fixed; inset: 0; z-index: 2000; background: rgba(15,23,42,.5);
                    display: flex; align-items: center; justify-content: center; padding: 16px;
                }
                .vt-modal {
                    width: 100%; max-width: 560px; max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px);
                    display: flex; flex-direction: column; background: #fff; border-radius: 18px;
                    box-shadow: 0 24px 60px rgba(15,23,42,.35); overflow: hidden;
                }
                .vt-head { display: flex; justify-content: space-between; gap: 12px; padding: 16px 18px 12px; border-bottom: 1px solid #eef1f5; }
                .vt-title { font-weight: 700; font-size: 1rem; color: ${DARK_TEXT}; }
                .vt-sub { font-size: .74rem; color: #7b8794; margin-top: 2px; }
                .vt-x { border: 0; background: transparent; color: #94a3b8; width: 30px; height: 30px; border-radius: 50%; flex-shrink: 0; }
                // .vt-x:hover { background: #f1f3f5; color: ${DARK_TEXT}; }
                .vt-body { padding: 12px 18px; overflow-y: auto; flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
                .vt-foot { padding: 12px 18px; border-top: 1px solid #eef1f5; display: flex; justify-content: flex-end; }
                .vt-empty { text-align: center; color: #94a3b8; font-size: .85rem; padding: 24px 0; }
                .vt-item {
                    display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px;
                    border: 1px solid #eef1f5; border-radius: 12px; background: #fcfdfe;
                }
                .vt-item.is-editing { border-color: ${BRAND_BLUE}; background: #f4f9fd; }
                .vt-item-main { flex: 1; min-width: 0; }
                .vt-item-title { font-weight: 700; font-size: .85rem; color: ${DARK_TEXT}; }
                .vt-item-text {
                    font-size: .76rem; color: #64748b; margin-top: 2px; line-height: 1.4;
                    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
                }
                .vt-actions { display: flex; gap: 2px; flex-shrink: 0; }
                .vt-icon { border: 0; background: transparent; color: #94a3b8; width: 30px; height: 30px; border-radius: 9px; }
                // .vt-icon:hover { background: #eef1f5; color: ${DARK_TEXT}; }
                // .vt-icon-del:hover { background: #fde8e6; color: ${RED}; }
                .vt-confirm { display: flex; align-items: center; gap: 6px; flex-shrink: 0; font-size: .76rem; color: #64748b; }
                .vt-form { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 12px; background: #f8fafc; border: 1px solid #e5e9f0; }
                .vt-form-title { font-weight: 700; font-size: .8rem; color: ${DARK_TEXT}; }
                .vt-input {
                    width: 100%; border: 1.5px solid #e5e9f0; border-radius: 10px; padding: 8px 10px; font-size: .85rem;
                    background: #fff; color: ${DARK_TEXT}; outline: 0; resize: none;
                }
                .vt-input:focus { border-color: ${BRAND_BLUE}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .vt-count { font-size: .68rem; color: #94a3b8; text-align: right; margin-top: -4px; }
                .vt-btn {
                    border: 1px solid #e5e9f0; background: #fff; color: ${DARK_TEXT}; border-radius: 10px;
                    padding: 6px 14px; font-size: .78rem; font-weight: 600;
                }
                .vt-btn:hover:not(:disabled) { background: #f6f8fb; }
                .vt-btn:disabled { opacity: .55; cursor: not-allowed; }
                .vt-btn-primary { background: ${BRAND_BLUE}; border-color: ${BRAND_BLUE}; color: #fff; }
                .vt-btn-primary:hover:not(:disabled) { background: ${BRAND_BLUE}; filter: brightness(1.08); }
                .vt-btn-danger { background: ${RED}; border-color: ${RED}; color: #fff; padding: 3px 10px; }
                .vt-btn-danger:hover:not(:disabled) { background: ${RED}; filter: brightness(1.08); }
                .vt-error { color: ${RED}; font-size: .78rem; }

                @media (max-width: 575.98px) {
                    .vt-overlay { padding: 0; align-items: flex-end; }
                    .vt-modal { max-width: none; border-radius: 18px 18px 0 0; max-height: 92dvh; }
                }
            `}</style>
        </div>
    );
};

export default Dialer;