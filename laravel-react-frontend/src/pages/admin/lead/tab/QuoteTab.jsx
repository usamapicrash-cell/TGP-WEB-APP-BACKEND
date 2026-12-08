import React, { useState, useEffect, useMemo, useRef } from 'react';
import ReactDOM from 'react-dom';
import api from '../../../../api/axios';
import { notify } from '../../../../utils/notifier';
import { toast } from 'react-hot-toast';
import StatusHandler from '../../../../components/StatusHandler';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const RED = '#d52b1e';

const money = (n) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);

const STATUS_META = {
    draft: { label: 'Draft', color: '#b45309', bg: '#fef3c7' },
    sent: { label: 'Sent', color: '#0288d1', bg: '#e1f5fe' },
    approved: { label: 'Approved', color: '#15803d', bg: '#dcfce7' },
    rejected: { label: 'Rejected', color: '#b91c1c', bg: '#fde8e6' },
};
const statusMeta = (s) => STATUS_META[(s || 'draft').toLowerCase()] || STATUS_META.draft;

// --- Custom QuickBooks Searchable Dropdown Component ---
const QBItemSelector = ({ value, onSelect, qbItems, onOpenCreateModal }) => {
    const [searchTerm, setSearchTerm] = useState(value?.item_name || '');
    const [isOpen, setIsOpen] = useState(false);
    const wrapperRef = useRef(null);

    useEffect(() => {
        setSearchTerm(value?.item_name || '');
    }, [value]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const filteredItems = useMemo(() => {
        if (!searchTerm) return qbItems;
        return qbItems.filter((i) => i.name.toLowerCase().includes(searchTerm.toLowerCase()));
    }, [qbItems, searchTerm]);

    return (
        <div className="qt-selector" ref={wrapperRef}>
            <div className="qt-input-wrap">
                <i className="bi bi-search"></i>
                <input
                    type="text"
                    placeholder="Search QB item"
                    value={searchTerm}
                    onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setIsOpen(true);
                    }}
                    onFocus={() => setIsOpen(true)}
                />
            </div>

            {isOpen && (
                <div className="qt-menu">
                    {/* Fixed top option: create new item */}
                    <button
                        type="button"
                        className="qt-menu-create"
                        onClick={() => {
                            setIsOpen(false);
                            onOpenCreateModal(searchTerm);
                        }}
                    >
                        <i className="bi bi-plus-circle-fill"></i> Create new QB item
                    </button>

                    {filteredItems.length > 0 ? (
                        filteredItems.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                className="qt-menu-item"
                                onClick={() => {
                                    onSelect(item);
                                    setSearchTerm(item.name);
                                    setIsOpen(false);
                                }}
                            >
                                <span className="qt-menu-name">{item.name}</span>
                                {item.unit_price > 0 && <span className="qt-menu-price">${item.unit_price}</span>}
                            </button>
                        ))
                    ) : (
                        <div className="qt-menu-empty">No matching QB items</div>
                    )}
                </div>
            )}
        </div>
    );
};

// --- Side Drawer Modal Component for Creating QB Item ---
const CreateQBItemDrawer = ({ show, onClose, initialName, onSuccess }) => {
    const [formData, setFormData] = useState({ name: '', description: '', unit_price: '' });
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (show) {
            setFormData({ name: initialName || '', description: '', unit_price: '' });
        }
    }, [show, initialName]);

    // Close on ESC key
    useEffect(() => {
        const handleEsc = (e) => {
            if (e.key === 'Escape' && show) onClose();
        };
        document.addEventListener('keydown', handleEsc);
        return () => document.removeEventListener('keydown', handleEsc);
    }, [show, onClose]);

    if (!show) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!formData.name.trim()) return notify.error('Item name is required');

        setSubmitting(true);
        const toastId = toast.loading(`Adding "${formData.name}" to QuickBooks...`);
        try {
            const res = await api.post('/quickbooks/create-item', {
                ...formData,
                unit_price: parseFloat(formData.unit_price) || 0,
            });
            toast.success('Item successfully created in QuickBooks!', { id: toastId });
            onSuccess(res.data.item);
            onClose();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to create item in QuickBooks', { id: toastId });
        } finally {
            setSubmitting(false);
        }
    };

    return ReactDOM.createPortal(
        <>
            <style>
                {`
                    .qtd-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.5); z-index: 1055; animation: qtd-fade .15s ease-out; }
                    .qtd {
                        position: fixed; top: 0; right: 0; height: 100vh; height: 100dvh; width: 420px; max-width: 94vw; z-index: 1060;
                        background: #fff; display: flex; flex-direction: column; box-shadow: -20px 0 50px rgba(0,0,0,.2);
                        animation: qtd-slide .2s ease-out;
                    }
                    .qtd-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 16px 18px; border-bottom: 1px solid #eef1f5; }
                    .qtd-icon {
                        width: 38px; height: 38px; border-radius: 12px; background: ${BRAND_NAVY}; color: #fff; font-size: 1.05rem;
                        display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
                    }
                    .qtd-close {
                        width: 34px; height: 34px; border: 0; border-radius: 10px; background: #f1f3f5; color: #64748b;
                        display: inline-flex; align-items: center; justify-content: center;
                    }
                    .qtd-close:hover { background: #e9edf3; color: ${DARK_TEXT}; }
                    .qtd-body { flex: 1; overflow-y: auto; padding: 18px; }
                    .qtd-label { display: block; margin-bottom: 6px; font-size: .66rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
                    .qtd-input {
                        width: 100%; background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 12px; padding: 10px 12px;
                        font-size: .88rem; color: ${DARK_TEXT}; outline: 0; transition: border-color .2s ease, box-shadow .2s ease, background-color .2s ease;
                    }
                    .qtd-input:focus { border-color: ${BRAND_BLUE}; background: #fff; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                    .qtd-foot { display: flex; gap: 10px; padding: 14px 18px; border-top: 1px solid #eef1f5; background: #fcfdfe; }
                    .qtd-btn {
                        flex: 1; height: 44px; border-radius: 12px; font-weight: 700; font-size: .85rem;
                        display: inline-flex; align-items: center; justify-content: center; gap: 8px;
                    }
                    .qtd-btn.ghost { border: 1.5px solid #e5e9f0; background: #fff; color: ${DARK_TEXT}; }
                    .qtd-btn.primary { border: 0; background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 6px 14px rgba(16,24,40,.14); }
                    .qtd-btn:disabled { opacity: .65; }
                    @keyframes qtd-fade { from { opacity: 0; } to { opacity: 1; } }
                    @keyframes qtd-slide { from { transform: translateX(100%); } to { transform: translateX(0); } }
                `}
            </style>

            <div className="qtd-backdrop" onClick={onClose}></div>
            <div className="qtd">
                <div className="qtd-head">
                    <div className="d-flex align-items-center gap-2">
                        <span className="qtd-icon"><i className="bi bi-box-seam-fill"></i></span>
                        <div>
                            <div className="fw-bold" style={{ color: DARK_TEXT, fontSize: '.95rem', lineHeight: 1.1 }}>Add QuickBooks item</div>
                            <small className="text-muted" style={{ fontSize: '.72rem' }}>Create a new inventory item</small>
                        </div>
                    </div>
                    <button type="button" className="qtd-close" onClick={onClose} aria-label="Close"><i className="bi bi-x-lg"></i></button>
                </div>

                <form onSubmit={handleSubmit} className="d-flex flex-column flex-grow-1" style={{ minHeight: 0 }}>
                    <div className="qtd-body">
                        <div className="mb-3">
                            <label className="qtd-label">Item name <span style={{ color: RED }}>*</span></label>
                            <input
                                type="text" className="qtd-input" placeholder="e.g. Tempered Glass Panel"
                                value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                autoFocus required
                            />
                        </div>

                        <div className="mb-3">
                            <label className="qtd-label">Description</label>
                            <textarea
                                className="qtd-input" rows="3" placeholder="Item details, specs, etc."
                                value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            />
                        </div>

                        <div className="mb-2">
                            <label className="qtd-label">Unit price ($)</label>
                            <input
                                type="number" step="0.01" className="qtd-input" placeholder="0.00"
                                value={formData.unit_price} onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })}
                            />
                        </div>
                    </div>

                    <div className="qtd-foot">
                        <button type="button" className="qtd-btn ghost" onClick={onClose}>Cancel</button>
                        <button type="submit" className="qtd-btn primary" disabled={submitting}>
                            {submitting ? (<><span className="spinner-border spinner-border-sm"></span> Saving…</>) : 'Save & populate'}
                        </button>
                    </div>
                </form>
            </div>
        </>,
        document.body
    );
};

// --- Main QuoteTab Component ---
const QuoteTab = ({ leadId }) => {
    const [quoteId, setQuoteId] = useState(null);
    const [items, setItems] = useState([]);
    const [labour, setLabour] = useState(0);
    const [status, setStatus] = useState('draft');
    const [saving, setSaving] = useState(false);
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [updatingStatus, setUpdatingStatus] = useState(null);
    const [menuOpenId, setMenuOpenId] = useState(null);

    // QuickBooks & Drawer State
    const [qbItems, setQbItems] = useState([]);
    const [showDrawer, setShowDrawer] = useState(false);
    const [activeRowIndex, setActiveRowIndex] = useState(null);
    const [initialNameForDrawer, setInitialNameForDrawer] = useState('');

    const fetchQBInventory = async () => {
        try {
            const res = await api.get('/quickbooks/inventory');
            if (res.data.success) {
                setQbItems(res.data.items || []);
            }
        } catch (err) {
            console.error('QB Inventory fetch error', err);
        }
    };

    const subtotal = useMemo(
        () => items.reduce((sum, i) => sum + parseFloat(i.qty || 0) * parseFloat(i.unit_price || 0), 0),
        [items]
    );
    const total = useMemo(() => subtotal + parseFloat(labour || 0), [subtotal, labour]);

    const fetchQuoteData = async () => {
        if (!leadId) return;
        setLoading(true);
        try {
            const [historyRes, leadRes] = await Promise.all([
                api.get(`/leads/${leadId}/quotes`),
                api.get(`/leads/${leadId}`),
            ]);

            setHistory(historyRes.data);
            const activeQuote = leadRes.data.active_quote;

            if (activeQuote) {
                setQuoteId(activeQuote.id);
                setItems(activeQuote.items || []);
                setLabour(activeQuote.labour_total || 0);
                setStatus(activeQuote.status || 'draft');
            } else {
                resetForm();
            }
            setError(null);
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchQuoteData();
        fetchQBInventory();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [leadId]);

    // Status menu: bahar click par band
    useEffect(() => {
        if (menuOpenId === null) return undefined;
        const close = (e) => {
            if (!e.target.closest('.qt-status-wrap')) setMenuOpenId(null);
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [menuOpenId]);

    const handleStatusChange = async (id, newStatus) => {
        setMenuOpenId(null);
        setUpdatingStatus(id);
        const toastId = toast.loading(`Updating to ${newStatus}...`);
        try {
            await api.patch(`/quotes/${id}/status`, { status: newStatus });
            toast.success(`Quote ${newStatus}`, { id: toastId });
            fetchQuoteData();
        } catch (err) {
            toast.error('Failed to update status', { id: toastId });
        } finally {
            setUpdatingStatus(null);
        }
    };

    const handleSave = async () => {
        if (items.length === 0) return notify.error('Please add at least one item');
        setSaving(true);
        try {
            const payload = {
                items,
                labour_total: labour,
                subtotal,
                total_amount: total,
                status: 'draft',
            };
            await api.post(`/leads/${leadId}/quote`, payload);
            notify.success('New Quote Version Created');
            resetForm();
            fetchQuoteData();
        } catch (err) {
            notify.error('Error saving quote');
        } finally {
            setSaving(false);
        }
    };

    const handleViewPdf = async (id) => {
        const toastId = toast.loading('Generating PDF...');
        try {
            const response = await api.get(`/quotes/${id}/pdf`, { responseType: 'blob' });
            const file = new Blob([response.data], { type: 'application/pdf' });
            const fileURL = URL.createObjectURL(file);
            window.open(fileURL);
            toast.success('PDF Opened', { id: toastId });
            setTimeout(() => URL.revokeObjectURL(fileURL), 10000);
        } catch (err) {
            toast.error('Could not generate PDF', { id: toastId });
        }
    };

    // Immutable update (original me item object direct mutate hota tha)
    const updateItem = (idx, field, val) => {
        setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
    };

    const resetForm = () => {
        setItems([]);
        setLabour(0);
        setStatus('draft');
        setQuoteId(null);
    };

    const loadQuoteIntoEditor = (q) => {
        setQuoteId(q.id);
        setItems(q.items || []);
        setLabour(q.labour_total || 0);
        setStatus(q.status);
        notify.info(`Loaded ${q.quote_number || 'Quote'} for editing`);
    };

    const handleOpenCreateModal = (idx, currentSearchTerm) => {
        setActiveRowIndex(idx);
        setInitialNameForDrawer(currentSearchTerm);
        setShowDrawer(true);
    };

    const handleSelectQbItem = (idx, selectedQbItem) => {
        setItems((prev) =>
            prev.map((it, i) => {
                if (i !== idx) return it;
                const next = { ...it, item_name: selectedQbItem.name };
                if (!next.description) next.description = selectedQbItem.description || selectedQbItem.name;
                if (selectedQbItem.unit_price) next.unit_price = selectedQbItem.unit_price;
                return next;
            })
        );
    };

    const handleCreatedQBItem = (newItem) => {
        setQbItems((prev) => [...prev, newItem]);
        if (activeRowIndex !== null) {
            setItems((prev) =>
                prev.map((it, i) =>
                    i === activeRowIndex
                        ? {
                              ...it,
                              item_name: newItem.name,
                              description: newItem.description || newItem.name,
                              unit_price: newItem.unit_price || 0,
                          }
                        : it
                )
            );
        }
    };

    const editingQuote = history.find((q) => q.id === quoteId);
    const editStatus = statusMeta(status);

    return (
        <div className="qt-grid">
            {/* Side Drawer Modal for Adding QB Item */}
            <CreateQBItemDrawer
                show={showDrawer}
                onClose={() => setShowDrawer(false)}
                initialName={initialNameForDrawer}
                onSuccess={handleCreatedQBItem}
            />

            {/* ---------------- Editor ---------------- */}
            <div className="qt-card qt-editor">
                <div className="qt-card-head">
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                        <span className="qt-head-icon"><i className="bi bi-receipt"></i></span>
                        <div>
                            <div className="qt-title">Quote editor</div>
                            <div className="qt-sub">Create or modify pricing structure</div>
                        </div>
                        {quoteId && (
                            <span className="qt-pill" style={{ color: editStatus.color, backgroundColor: editStatus.bg }}>
                                Editing {editingQuote?.quote_number || `#${quoteId}`}
                            </span>
                        )}
                    </div>
                    <button
                        type="button"
                        className="qt-btn primary"
                        onClick={() => setItems([...items, { item_name: '', description: '', qty: 1, unit_price: 0 }])}
                    >
                        <i className="bi bi-plus-lg"></i> Add item
                    </button>
                </div>

                {/* Items */}
                {items.length > 0 && (
                    <div className="qt-thead">
                        <div>QB item</div><div>Description</div><div className="text-center">Qty</div>
                        <div className="text-end">Price</div><div className="text-end">Line total</div><div></div>
                    </div>
                )}

                {items.map((item, idx) => {
                    const line = parseFloat(item.qty || 0) * parseFloat(item.unit_price || 0);
                    return (
                        <div className="qt-item" key={idx}>
                            <div className="qt-f qt-f-qb" data-label="QB item">
                                <QBItemSelector
                                    value={item}
                                    qbItems={qbItems}
                                    onOpenCreateModal={(searchTerm) => handleOpenCreateModal(idx, searchTerm)}
                                    onSelect={(selected) => handleSelectQbItem(idx, selected)}
                                />
                            </div>
                            <div className="qt-f qt-f-desc" data-label="Description">
                                <input
                                    type="text" className="qt-input" placeholder="Item description details"
                                    value={item.description}
                                    onChange={(e) => updateItem(idx, 'description', e.target.value)}
                                />
                            </div>
                            <div className="qt-f qt-f-qty" data-label="Qty">
                                <input
                                    type="number" className="qt-input text-center"
                                    value={item.qty} onChange={(e) => updateItem(idx, 'qty', e.target.value)}
                                />
                            </div>
                            <div className="qt-f qt-f-price" data-label="Price ($)">
                                <input
                                    type="number" className="qt-input text-end"
                                    value={item.unit_price} onChange={(e) => updateItem(idx, 'unit_price', e.target.value)}
                                />
                            </div>
                            <div className="qt-f qt-f-line" data-label="Line total">
                                <span className="qt-line">{money(line)}</span>
                            </div>
                            <div className="qt-f qt-f-del">
                                <button
                                    type="button" className="qt-del"
                                    onClick={() => setItems(items.filter((_, i) => i !== idx))}
                                    title="Remove item"
                                >
                                    <i className="bi bi-trash3"></i>
                                </button>
                            </div>
                        </div>
                    );
                })}

                {/* Empty state */}
                {items.length === 0 && (
                    <div className="qt-empty">
                        <span className="qt-empty-icon"><i className="bi bi-receipt"></i></span>
                        <div className="fw-semibold" style={{ fontSize: '.9rem', color: '#64748b' }}>No items yet</div>
                        <small style={{ color: '#94a3b8' }}>Add an item to start building this quote</small>
                    </div>
                )}

                {/* Summary */}
                <div className="qt-summary">
                    <div className="qt-sum-box">
                        <div className="qt-sum-row">
                            <span>Subtotal</span>
                            <b>{money(subtotal)}</b>
                        </div>
                        <div className="qt-sum-row">
                            <span>Labour / install</span>
                            <div className="qt-labour">
                                <i>$</i>
                                <input type="number" value={labour} onChange={(e) => setLabour(e.target.value)} />
                            </div>
                        </div>
                        <div className="qt-sum-total">
                            <span>Total</span>
                            <b>{money(total)}</b>
                        </div>
                        <div className="qt-sum-actions">
                            <button type="button" className="qt-btn ghost" onClick={resetForm}>Clear</button>
                            <button type="button" className="qt-btn primary" onClick={handleSave} disabled={saving}>
                                {saving ? (<><span className="spinner-border spinner-border-sm"></span> Saving…</>) : (<><i className="bi bi-cloud-check"></i> Save quote</>)}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* ---------------- History ---------------- */}
            <div className="qt-side">
                <StatusHandler loading={loading} error={error} data={history} loadingText="Loading Quote History...">
                    <div className="qt-card">
                        <div className="qt-card-head" style={{ marginBottom: 12 }}>
                            <div className="d-flex align-items-center gap-2">
                                <span className="qt-head-icon"><i className="bi bi-clock-history"></i></span>
                                <div className="qt-title">Quote history</div>
                            </div>
                            <span className="qt-chip">{history.length} {history.length === 1 ? 'version' : 'versions'}</span>
                        </div>

                        <div className="qt-hist-list">
                            {history.length > 0 ? history.map((q, index) => {
                                const sm = statusMeta(q.status);
                                const isLatest = index === 0;
                                return (
                                    <div key={q.id} className={`qt-hist ${q.status === 'rejected' ? 'rejected' : ''} ${q.id === quoteId ? 'editing' : ''}`}>
                                        <div className="d-flex justify-content-between align-items-center gap-2">
                                            <span className="qt-hist-no text-truncate">{q.quote_number || `Quote #${q.id}`}</span>

                                            <div className="qt-status-wrap">
                                                <button
                                                    type="button"
                                                    className={`qt-status ${isLatest ? 'clickable' : ''}`}
                                                    style={{ color: sm.color, backgroundColor: sm.bg }}
                                                    disabled={updatingStatus === q.id || !isLatest}
                                                    onClick={() => setMenuOpenId(menuOpenId === q.id ? null : q.id)}
                                                >
                                                    {updatingStatus === q.id ? '…' : sm.label}
                                                    {isLatest && <i className="bi bi-chevron-down"></i>}
                                                </button>

                                                {isLatest && menuOpenId === q.id && (
                                                    <div className="qt-status-menu">
                                                        <button type="button" onClick={() => handleStatusChange(q.id, 'draft')}>Mark as draft</button>
                                                        <button type="button" onClick={() => handleStatusChange(q.id, 'sent')}>Mark as sent</button>
                                                        <button type="button" className="ok" onClick={() => handleStatusChange(q.id, 'approved')}>Mark as approved</button>
                                                        <div className="qt-menu-sep" />
                                                        <button type="button" className="bad" onClick={() => handleStatusChange(q.id, 'rejected')}>Reject quote</button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        <div className="d-flex justify-content-between align-items-center mt-2">
                                            <span className="qt-hist-amt">{money(q.total_amount)}</span>
                                            <div className="qt-hist-actions">
                                                <button type="button" onClick={() => handleViewPdf(q.id)} title="View PDF" className="pdf">
                                                    <i className="bi bi-file-earmark-pdf"></i>
                                                </button>
                                                {isLatest && q.status !== 'rejected' && (
                                                    <button type="button" onClick={() => loadQuoteIntoEditor(q)} title="Edit quote" className="edit">
                                                        <i className="bi bi-pencil-square"></i>
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        <div className="qt-hist-foot">
                                            <span>{new Date(q.created_at).toLocaleDateString()}</span>
                                            <span className="d-flex align-items-center gap-2">
                                                {q.status === 'approved' && <i className="bi bi-patch-check-fill" style={{ color: '#15803d' }}></i>}
                                                {isLatest && <span className="qt-latest">Latest</span>}
                                            </span>
                                        </div>
                                    </div>
                                );
                            }) : (
                                <div className="qt-empty small">
                                    <span className="qt-empty-icon"><i className="bi bi-clock-history"></i></span>
                                    <small style={{ color: '#94a3b8' }}>No history found</small>
                                </div>
                            )}
                        </div>
                    </div>
                </StatusHandler>
            </div>

            <style>{`
                .qt-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 12px; align-items: start; }
                .qt-side { min-width: 0; }
                .qt-card {
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px; padding: 16px 18px; min-width: 0;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }
                .qt-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
                .qt-head-icon {
                    width: 36px; height: 36px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-size: 1.05rem; flex-shrink: 0;
                }
                .qt-title { font-weight: 700; font-size: .95rem; color: ${DARK_TEXT}; line-height: 1.1; }
                .qt-sub { font-size: .72rem; color: #94a3b8; margin-top: 2px; }
                .qt-chip { padding: 3px 11px; border-radius: 999px; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .66rem; font-weight: 700; }
                .qt-pill { padding: 3px 11px; border-radius: 999px; font-size: .66rem; font-weight: 700; }

                .qt-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 40px; padding: 0 18px;
                    border-radius: 12px; font-weight: 700; font-size: .8rem; white-space: nowrap; transition: transform .1s ease, filter .15s ease;
                }
                .qt-btn.primary { border: 0; background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 6px 14px rgba(16,24,40,.14); }
                .qt-btn.primary:hover:not(:disabled) { filter: brightness(1.1); }
                .qt-btn.ghost { border: 1.5px solid #e5e9f0; background: #fff; color: ${DARK_TEXT}; }
                .qt-btn.ghost:hover { background: #f6f8fb; }
                .qt-btn:active { transform: scale(.98); }
                .qt-btn:disabled { opacity: .65; }

                /* ===== Items ===== */
                .qt-thead, .qt-item {
                    display: grid; align-items: center; column-gap: 10px;
                    grid-template-columns: minmax(160px, 1.3fr) minmax(150px, 1.6fr) 80px 110px 110px 36px;
                }
                .qt-thead {
                    padding: 9px 10px; background: #fcfdfe; border: 1px solid #eef1f5; border-radius: 12px;
                    font-size: .62rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .qt-item { padding: 8px 10px; border-bottom: 1px solid #f1f4f8; }
                .qt-item:last-of-type { border-bottom: 0; }
                .qt-f { min-width: 0; }
                .qt-input, .qt-input-wrap {
                    width: 100%; background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 12px; color: ${DARK_TEXT};
                    font-size: .84rem; outline: 0; transition: border-color .2s ease, box-shadow .2s ease, background-color .2s ease;
                }
                .qt-input { padding: 9px 12px; height: 40px; }
                .qt-input:focus, .qt-input-wrap:focus-within { border-color: ${BRAND_BLUE}; background: #fff; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .qt-input-wrap { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; color: #94a3b8; }
                .qt-input-wrap input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .84rem; color: ${DARK_TEXT}; }
                .qt-line { display: block; text-align: right; font-weight: 700; font-size: .86rem; color: ${DARK_TEXT}; }
                .qt-del {
                    width: 34px; height: 34px; border: 0; border-radius: 10px; background: transparent; color: #b0b9c6;
                    display: inline-flex; align-items: center; justify-content: center; transition: background-color .15s ease, color .15s ease;
                }
                .qt-del:hover { background: #fde8e6; color: ${RED}; }

                /* QB selector dropdown */
                .qt-selector { position: relative; }
                .qt-menu {
                    position: absolute; left: 0; top: calc(100% + 6px); width: 100%; min-width: 240px; max-height: 260px; overflow-y: auto; z-index: 50;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 14px; padding: 6px; box-shadow: 0 14px 34px rgba(16,24,40,.18);
                }
                .qt-menu-create {
                    width: 100%; display: flex; align-items: center; gap: 8px; border: 0; padding: 9px 12px; border-radius: 10px; margin-bottom: 4px;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .8rem; font-weight: 700; text-align: left;
                }
                .qt-menu-create:hover { filter: brightness(.96); }
                .qt-menu-item {
                    width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 0; background: transparent;
                    padding: 8px 12px; border-radius: 10px; text-align: left; transition: background-color .15s ease;
                }
                .qt-menu-item:hover { background: #f6f8fb; }
                .qt-menu-name { font-size: .82rem; font-weight: 600; color: ${DARK_TEXT}; min-width: 0; }
                .qt-menu-price { font-size: .72rem; font-weight: 700; color: #64748b; flex-shrink: 0; }
                .qt-menu-empty { padding: 14px; text-align: center; font-size: .78rem; color: #94a3b8; }

                /* ===== Empty ===== */
                .qt-empty {
                    display: flex; flex-direction: column; align-items: center; text-align: center; gap: 4px; padding: 30px 16px;
                    border: 1.5px dashed #e5e9f0; border-radius: 16px; background: #fcfdfe;
                }
                .qt-empty.small { border: 0; background: transparent; padding: 24px 10px; }
                .qt-empty-icon {
                    width: 52px; height: 52px; border-radius: 50%; background: #f1f5f9; color: #94a3b8; font-size: 1.3rem; margin-bottom: 4px;
                    display: inline-flex; align-items: center; justify-content: center;
                }

                /* ===== Summary ===== */
                .qt-summary { display: flex; justify-content: flex-end; margin-top: 16px; padding-top: 16px; border-top: 1px solid #eef1f5; }
                .qt-sum-box { width: 100%; max-width: 380px; }
                .qt-sum-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 5px 0; font-size: .84rem; color: #64748b; }
                .qt-sum-row b { color: ${DARK_TEXT}; }
                .qt-labour {
                    display: inline-flex; align-items: center; gap: 4px; width: 130px; height: 36px; padding: 0 10px; background: #f8fafc;
                    border: 1.5px solid #e5e9f0; border-radius: 10px; transition: border-color .2s ease, box-shadow .2s ease;
                }
                .qt-labour:focus-within { border-color: ${BRAND_BLUE}; box-shadow: 0 0 0 3px ${BRAND_TINT}; background: #fff; }
                .qt-labour i { font-style: normal; color: #94a3b8; font-size: .8rem; }
                .qt-labour input { width: 100%; border: 0; outline: 0; background: transparent; text-align: right; font-size: .84rem; font-weight: 600; color: ${DARK_TEXT}; }
                .qt-sum-total {
                    display: flex; align-items: center; justify-content: space-between; margin: 10px 0 14px; padding: 12px 14px;
                    background: ${BRAND_TINT}; border-radius: 14px;
                }
                .qt-sum-total span { font-size: .7rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: ${BRAND_NAVY}; }
                .qt-sum-total b { font-size: 1.45rem; font-weight: 700; color: ${BRAND_NAVY}; }
                .qt-sum-actions { display: flex; gap: 10px; }
                .qt-sum-actions .qt-btn { flex: 1; height: 44px; }

                /* ===== History ===== */
                .qt-hist-list { display: flex; flex-direction: column; gap: 10px; max-height: 600px; overflow-y: auto; padding-right: 2px; }
                .qt-hist-list::-webkit-scrollbar { width: 5px; }
                .qt-hist-list::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
                .qt-hist { padding: 12px 14px; background: #fff; border: 1px solid #eef1f5; border-radius: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04); transition: border-color .15s ease; }
                .qt-hist.editing { border-color: ${BRAND_NAVY}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .qt-hist.rejected { opacity: .7; background: #fafbfc; }
                .qt-hist-no { font-size: .8rem; font-weight: 700; color: ${DARK_TEXT}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
                .qt-hist-amt { font-size: 1.15rem; font-weight: 700; color: ${BRAND_NAVY}; }
                .qt-hist-actions { display: flex; gap: 4px; }
                .qt-hist-actions button {
                    width: 32px; height: 32px; border: 0; border-radius: 10px; background: #f1f3f5; color: #64748b; font-size: .95rem;
                    display: inline-flex; align-items: center; justify-content: center; transition: background-color .15s ease, color .15s ease;
                }
                .qt-hist-actions .pdf:hover { background: #fde8e6; color: ${RED}; }
                .qt-hist-actions .edit:hover { background: ${BRAND_TINT}; color: ${BRAND_NAVY}; }
                .qt-hist-foot {
                    display: flex; align-items: center; justify-content: space-between; margin-top: 10px; padding-top: 8px;
                    border-top: 1px dashed #e5e9f0; font-size: .7rem; color: #94a3b8;
                }
                .qt-latest { padding: 2px 9px; border-radius: 999px; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .58rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }

                .qt-status-wrap { position: relative; }
                .qt-status {
                    display: inline-flex; align-items: center; gap: 6px; border: 0; padding: 3px 11px; border-radius: 999px;
                    font-size: .64rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; cursor: default;
                }
                .qt-status.clickable { cursor: pointer; }
                .qt-status:disabled { opacity: 1; }
                .qt-status i { font-size: .55rem; }
                .qt-status-menu {
                    position: absolute; right: 0; top: calc(100% + 6px); min-width: 170px; padding: 6px; z-index: 40;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 14px; box-shadow: 0 12px 28px rgba(16,24,40,.16);
                }
                .qt-status-menu button {
                    width: 100%; border: 0; background: transparent; padding: 8px 12px; border-radius: 10px; text-align: left;
                    font-size: .78rem; font-weight: 500; color: ${DARK_TEXT};
                }
                .qt-status-menu button:hover { background: #f6f8fb; }
                .qt-status-menu .ok { color: #15803d; font-weight: 700; }
                .qt-status-menu .bad { color: ${RED}; }
                .qt-menu-sep { height: 1px; background: #eef1f5; margin: 4px 6px; }

                /* ===== Tablet ===== */
                @media (max-width: 1199.98px) {
                    .qt-grid { grid-template-columns: 1fr; }
                    .qt-hist-list { max-height: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
                }

                /* ===== Mobile: har item ek card ===== */
                @media (max-width: 767.98px) {
                    .qt-card { padding: 14px; border-radius: 16px; }
                    .qt-card-head .qt-btn { width: 100%; }
                    .qt-thead { display: none; }
                    .qt-item {
                        grid-template-columns: 1fr 1fr; row-gap: 10px; column-gap: 10px; padding: 12px; margin-bottom: 10px;
                        background: #fcfdfe; border: 1px solid #eef1f5; border-radius: 14px;
                        grid-template-areas:
                            "qb    qb"
                            "desc  desc"
                            "qty   price"
                            "line  del";
                    }
                    .qt-item:last-of-type { border-bottom: 1px solid #eef1f5; }
                    .qt-f-qb { grid-area: qb; }
                    .qt-f-desc { grid-area: desc; }
                    .qt-f-qty { grid-area: qty; }
                    .qt-f-price { grid-area: price; }
                    .qt-f-line { grid-area: line; }
                    .qt-f-del { grid-area: del; justify-self: end; }
                    .qt-f[data-label]::before {
                        content: attr(data-label); display: block; margin-bottom: 4px; font-size: .6rem; font-weight: 700;
                        letter-spacing: .07em; text-transform: uppercase; color: #94a3b8;
                    }
                    .qt-f-line .qt-line { text-align: left; font-size: 1rem; }
                    .qt-sum-box { max-width: none; }
                    .qt-hist-list { grid-template-columns: 1fr; }
                }
            `}</style>
        </div>
    );
};

export default QuoteTab;