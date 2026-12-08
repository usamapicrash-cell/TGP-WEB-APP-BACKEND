import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import api from '../../api/axios';
import CreatePOModal from './modal/CreatePOModal';
import POPreviewModal from './modal/POPreviewModal';
import InvoicePreviewModal from './modal/InvoicePreviewModal';
import { toast } from 'react-hot-toast';
import Swal from 'sweetalert2';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const GREEN = '#2ca01c';
const RED = '#d52b1e';
const AMBER = '#ed6a10';

/* ---------- Status config ---------- */
const STATUS_META = {
    draft: { label: 'Draft', color: '#64748b', bg: '#f1f5f9' },
    pending: { label: 'Pending', color: '#b45309', bg: '#fef3c7' },
    approved: { label: 'Approved', color: '#15803d', bg: '#dcfce7' },
    delivered: { label: 'Delivered', color: BRAND_NAVY, bg: BRAND_TINT },
    cancelled: { label: 'Cancelled', color: RED, bg: '#fde8e6' },
};

const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'draft', label: 'Draft' },
    { key: 'pending', label: 'Pending' },
    { key: 'approved', label: 'Approved' },
    { key: 'delivered', label: 'Delivered' },
    { key: 'cancelled', label: 'Cancelled' },
];

const PAY_META = {
    paid: { label: 'Paid', color: GREEN },
    partial: { label: 'Partial', color: AMBER },
    unpaid: { label: 'Unpaid', color: RED },
};

const money = (v) =>
    `$${(parseFloat(v) || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

const getInitials = (name) =>
    (name || '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('') || 'S';

/* ---------- Skeleton ---------- */
const RowSkeleton = () => (
    <div className="po-row po-row-skel">
        <div className="d-flex align-items-center gap-3">
            <div className="skeleton-box flex-shrink-0" style={{ width: '40px', height: '40px', borderRadius: '50%' }} />
            <div>
                <div className="skeleton-box mb-2" style={{ width: '110px', height: '12px' }} />
                {/*<div className="skeleton-box" style={{ width: '140px', height: '10px' }} />*/}
            </div>
        </div>
        <div className="skeleton-box" style={{ width: '90px', height: '20px', borderRadius: '999px' }} />
        <div className="skeleton-box" style={{ width: '70px', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '60px', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '80px', height: '22px', borderRadius: '999px' }} />
        <div />
    </div>
);

const AdminPurchaseOrder = () => {
    const [purchaseOrders, setPurchaseOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [openMenu, setOpenMenu] = useState(null);

    // Modals & Selection States
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [showPreviewModal, setShowPreviewModal] = useState(false);
    const [showInvoiceModal, setShowInvoiceModal] = useState(false);
    const [selectedPO, setSelectedPO] = useState(null);
    const [editingPO, setEditingPO] = useState(null);

    const debounceTimeout = useRef(null);

    // --- FETCH DATA ---
    const fetchAllPOs = useCallback(async (searchQuery = '') => {
        try {
            setLoading(true);
            setFetchError(false);
            const response = await api.get('/purchase-orders', {
                params: { search: searchQuery, _t: Date.now() },
            });
            setPurchaseOrders(response.data);
        } catch (error) {
            setFetchError(true);
            toast.error('Failed to load Purchase Orders');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchAllPOs();
        return () => debounceTimeout.current && clearTimeout(debounceTimeout.current);
    }, [fetchAllPOs]);

    // Row menu: bahar click / Esc par band
    useEffect(() => {
        if (openMenu === null) return undefined;
        const close = (e) => {
            if (e.type === 'keydown' && e.key !== 'Escape') return;
            if (e.type === 'mousedown' && e.target.closest('.po-menu-wrap')) return;
            setOpenMenu(null);
        };
        document.addEventListener('mousedown', close);
        document.addEventListener('keydown', close);
        return () => {
            document.removeEventListener('mousedown', close);
            document.removeEventListener('keydown', close);
        };
    }, [openMenu]);

    const handleSearchChange = (e) => {
        const value = e.target.value;
        setSearchTerm(value);
        if (debounceTimeout.current) clearTimeout(debounceTimeout.current);
        debounceTimeout.current = setTimeout(() => fetchAllPOs(value), 500);
    };

    const clearSearch = () => {
        setSearchTerm('');
        if (debounceTimeout.current) clearTimeout(debounceTimeout.current);
        fetchAllPOs('');
    };

    // --- HANDLERS ---
    const handlePreview = (po) => {
        setSelectedPO(po);
        setShowPreviewModal(true);
    };

    const handleInvoicePreview = (po) => {
        setSelectedPO(po);
        setShowInvoiceModal(true);
    };

    const handleEdit = (po) => {
        setEditingPO(po);
        setShowCreateModal(true);
    };

    const handleCloseCreateModal = () => {
        setShowCreateModal(false);
        setEditingPO(null);
    };

    const handleStatusUpdate = async (po) => {
        const { value: newStatus } = await Swal.fire({
            title: 'Update PO Status',
            input: 'select',
            inputOptions: {
                draft: 'Draft',
                pending: 'Pending',
                approved: 'Approved',
                delivered: 'Delivered',
                cancelled: 'Cancelled',
            },
            inputValue: po.status,
            showCancelButton: true,
            reverseButtons: true,
            confirmButtonText: 'Update Status',
            cancelButtonText: 'Cancel',
            customClass: {
                popup: 'border-0 shadow-lg rounded-4 responsive-swal-popup',
                title: 'fw-bold fs-5 pt-4',
                input: 'form-select small shadow-none mx-auto w-100 w-sm-75',
                confirmButton: 'btn px-4 fw-bold text-white',
                cancelButton: 'btn btn-outline-secondary px-4 fw-bold',
                actions: 'pb-4 pt-2 d-flex justify-content-center gap-2 gap-sm-3',
            },
            didOpen: () => {
                const confirmBtn = Swal.getConfirmButton();
                confirmBtn.style.backgroundColor = '#2b3a67';
                confirmBtn.style.borderRadius = '8px';
                Swal.getCancelButton().style.borderRadius = '8px';
            },
            buttonsStyling: false,
        });

        if (newStatus && newStatus !== po.status) {
            try {
                const response = await api.patch(`/purchase-orders/${po.id}/status`, { status: newStatus });
                setPurchaseOrders((prev) =>
                    prev.map((item) => (item.id === po.id ? { ...item, status: response.data.status } : item))
                );
                toast.success(`PO status updated to ${newStatus}`);
            } catch (error) {
                toast.error(error.response?.data?.message || 'Failed to update status');
            }
        }
    };

    const handleAddPayment = async (po) => {
        const remainingBalance = po.total - (po.paid_amount || 0);
        const { value: formValues } = await Swal.fire({
            title: 'Add Payment',
            html: `
                <div class="text-start px-2 px-sm-3">
                    <label class="small fw-bold text-muted mb-1">REMAINING BALANCE: $${remainingBalance.toLocaleString()}</label>
                    <input id="swal-amount" type="number" class="form-control mb-3 shadow-none" placeholder="Enter amount" value="${remainingBalance}">
                    <label class="small fw-bold text-muted mb-1">PAYMENT METHOD</label>
                    <select id="swal-method" class="form-select shadow-none">
                        <option value="Cash">Cash</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Online">Online</option>
                    </select>
                </div>
            `,
            showCancelButton: true,
            reverseButtons: true,
            confirmButtonText: 'Record Payment',
            customClass: {
                popup: 'border-0 shadow-lg rounded-4 responsive-swal-popup',
                confirmButton: 'btn px-4 fw-bold text-white',
                cancelButton: 'btn btn-light px-4 fw-bold',
                actions: 'pb-4 pt-2 d-flex justify-content-center gap-2 gap-sm-3',
            },
            didOpen: () => {
                const confirmBtn = Swal.getConfirmButton();
                confirmBtn.style.backgroundColor = '#2b3a67';
                confirmBtn.style.borderRadius = '8px';
            },
            buttonsStyling: false,
            preConfirm: () => {
                const amount = document.getElementById('swal-amount').value;
                const method = document.getElementById('swal-method').value;
                if (!amount || amount <= 0) {
                    Swal.showValidationMessage('Please enter a valid amount');
                    return false;
                }
                return { amount, payment_method: method };
            },
        });

        if (formValues) {
            try {
                const response = await api.post(`/purchase-orders/${po.id}/payment`, formValues);
                setPurchaseOrders((prev) =>
                    prev.map((item) =>
                        item.id === po.id
                            ? {
                                  ...item,
                                  paid_amount: response.data.paid_amount,
                                  payment_status: response.data.payment_status,
                              }
                            : item
                    )
                );
                toast.success(response.data.message);
            } catch (error) {
                toast.error(error.response?.data?.message || 'Failed to add payment');
            }
        }
    };

    const handleDelete = async (id) => {
        const result = await Swal.fire({
            title: 'Are you sure?',
            text: 'This action cannot be undone.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Yes, delete it!',
            customClass: {
                popup: 'responsive-swal-popup border-0 rounded-4',
                confirmButton: 'btn btn-danger px-4 py-2 shadow-none',
                cancelButton: 'btn btn-light px-4 py-2 ms-2 shadow-none',
            },
            buttonsStyling: false,
        });

        if (result.isConfirmed) {
            try {
                await api.delete(`/purchase-orders/${id}`);
                setPurchaseOrders((prev) => prev.filter((po) => po.id !== id));
                toast.success('Purchase Order deleted');
            } catch (error) {
                toast.error(error.response?.data?.message || 'Error deleting PO');
            }
        }
    };

    // Menu action: pehle menu band, phir action
    const run = (fn) => () => {
        setOpenMenu(null);
        fn();
    };

    // Status ke hisab se counts + filtered list (client-side)
    const counts = useMemo(() => {
        const c = { all: purchaseOrders.length };
        purchaseOrders.forEach((po) => {
            c[po.status] = (c[po.status] || 0) + 1;
        });
        return c;
    }, [purchaseOrders]);

    const visiblePOs = useMemo(
        () => (statusFilter === 'all' ? purchaseOrders : purchaseOrders.filter((po) => po.status === statusFilter)),
        [purchaseOrders, statusFilter]
    );

    const totalValue = useMemo(
        () => visiblePOs.reduce((sum, po) => sum + (parseFloat(po.total) || 0), 0),
        [visiblePOs]
    );

    const isFiltering = searchTerm.trim() !== '' || statusFilter !== 'all';

    return (
        <div className="po-page container-fluid px-3 py-3 px-md-0">
            {/* ---------------- Page header ---------------- */}
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-3 mb-3">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>PO Management</h5>
                    <p className="text-muted mb-0" style={{ fontSize: '.75rem' }}>
                        Global procurement and supplier cost tracking
                    </p>
                </div>
                <span className="po-chip">
                    <i className="bi bi-cash-stack"></i>
                    {money(totalValue)} · {visiblePOs.length} {visiblePOs.length === 1 ? 'order' : 'orders'}
                </span>
            </div>

            {/* ---------------- Toolbar: search ---------------- */}
            <div className="po-search mb-3">
                <i className="bi bi-search"></i>
                <input
                    type="text"
                    placeholder="Search supplier or PO number"
                    value={searchTerm}
                    onChange={handleSearchChange}
                />
                {searchTerm && (
                    <button type="button" className="po-search-clear" onClick={clearSearch} title="Clear">
                        <i className="bi bi-x-lg"></i>
                    </button>
                )}
            </div>

            {/* ---------------- Card ---------------- */}
            <div className="po-card">
                {/* Status filter tabs */}
                <div className="po-tabs-bar">
                    <div className="po-segment">
                        {FILTERS.map((f) => (
                            <button
                                key={f.key}
                                type="button"
                                className={`po-seg-btn ${statusFilter === f.key ? 'active' : ''}`}
                                onClick={() => setStatusFilter(f.key)}
                            >
                                <span>{f.label}</span>
                                {!loading && counts[f.key] > 0 && <span className="po-seg-count">{counts[f.key]}</span>}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Column headers */}
                <div className="po-row po-head">
                    <div>Supplier</div>
                    <div>PO number</div>
                    <div>Reference</div>
                    <div>Value</div>
                    <div>Status</div>
                    <div className="text-end">Actions</div>
                </div>

                {loading && [...Array(5)].map((_, i) => <RowSkeleton key={i} />)}

                {/* Empty / Error */}
                {!loading && visiblePOs.length === 0 && (
                    <div className="po-empty">
                        <div className="po-empty-icon">
                            <i className={`bi ${fetchError ? 'bi-exclamation-triangle' : isFiltering ? 'bi-search' : 'bi-cart'}`}></i>
                        </div>
                        <div className="fw-semibold" style={{ fontSize: '.92rem', color: '#64748b' }}>
                            {fetchError
                                ? 'Unable to load purchase orders'
                                : isFiltering
                                ? 'No purchase orders match'
                                : 'No purchase orders yet'}
                        </div>
                        <small style={{ color: '#94a3b8' }}>
                            {fetchError
                                ? 'Check your connection and try again'
                                : isFiltering
                                ? 'Try another search or status filter'
                                : 'Purchase orders created from jobs will appear here'}
                        </small>
                        {(fetchError || isFiltering) && (
                            <button
                                type="button"
                                className="po-link-btn mt-2"
                                onClick={() => {
                                    if (fetchError) {
                                        fetchAllPOs(searchTerm);
                                    } else {
                                        setStatusFilter('all');
                                        if (searchTerm) clearSearch();
                                    }
                                }}
                            >
                                {fetchError ? 'Try again' : 'Clear filters'}
                            </button>
                        )}
                    </div>
                )}

                {/* Rows */}
                {!loading &&
                    visiblePOs.map((po) => {
                        const st = STATUS_META[po.status] || { label: po.status || 'Unknown', color: '#64748b', bg: '#f1f5f9' };
                        const pay = PAY_META[(po.payment_status || '').toLowerCase()] || {
                            label: po.payment_status || '—',
                            color: '#94a3b8',
                        };
                        const paid = parseFloat(po.paid_amount) || 0;
                        const showPaid = paid > 0 && (po.payment_status || '').toLowerCase() !== 'paid';
                        const menuOpen = openMenu === po.id;

                        return (
                            <div className={`po-row ${menuOpen ? 'menu-open' : ''}`} key={po.id}>
                                {/* Supplier */}
                                <div className="po-cell-name">
                                    <div className="po-avatar">{getInitials(po.supplier?.name)}</div>
                                    <div className="overflow-hidden">
                                        <div className="po-name text-truncate">{po.supplier?.name || 'Unknown supplier'}</div>
                                        <div className="po-email text-truncate">{po.supplier?.email}</div>
                                    </div>
                                </div>

                                {/* PO number */}
                                <div className="po-cell-po">
                                    <span className="po-number">{po.po_number}</span>
                                </div>

                                {/* Reference */}
                                <div className="po-ref">
                                    <div className="po-ref-job">{po.lead?.gjob?.job_number || 'No job'}</div>
                                    <div className="po-ref-lead">{po.lead?.lead_number}</div>
                                </div>

                                {/* Value */}
                                <div className="po-value">
                                    <div className="po-amount">{money(po.total)}</div>
                                    <div className="po-pay" style={{ color: pay.color }}>
                                        <span className="po-pay-dot" style={{ backgroundColor: pay.color }} />
                                        {pay.label}
                                        {showPaid && <span className="po-paid-note"> · {money(paid)} paid</span>}
                                    </div>
                                </div>

                                {/* Status */}
                                <div className="po-cell-status">
                                    <span className="po-pill" style={{ color: st.color, backgroundColor: st.bg }}>
                                        {st.label}
                                    </span>
                                </div>

                                {/* Actions */}
                                <div className="po-actions">
                                    <button type="button" className="po-act view" title="View PO" onClick={() => handlePreview(po)}>
                                        <i className="bi bi-eye"></i>
                                    </button>
                                    <button type="button" className="po-act inv" title="Invoice" onClick={() => handleInvoicePreview(po)}>
                                        <i className="bi bi-file-earmark-text"></i>
                                    </button>
                                    <button type="button" className="po-act pay" title="Add payment" onClick={() => handleAddPayment(po)}>
                                        <i className="bi bi-cash-stack"></i>
                                    </button>

                                    <div className="po-menu-wrap">
                                        <button
                                            type="button"
                                            className={`po-act ${menuOpen ? 'active' : ''}`}
                                            title="More"
                                            aria-expanded={menuOpen}
                                            onClick={() => setOpenMenu(menuOpen ? null : po.id)}
                                        >
                                            <i className="bi bi-three-dots-vertical"></i>
                                        </button>
                                        {menuOpen && (
                                            <div className="po-menu">
                                                <button type="button" onClick={run(() => handleEdit(po))}>
                                                    <i className="bi bi-pencil-square text-primary"></i> Edit PO
                                                </button>
                                                <button type="button" onClick={run(() => handleStatusUpdate(po))}>
                                                    <i className="bi bi-arrow-repeat" style={{ color: AMBER }}></i> Update status
                                                </button>
                                                <div className="po-menu-sep" />
                                                <button type="button" className="danger" onClick={run(() => handleDelete(po.id))}>
                                                    <i className="bi bi-trash3"></i> Delete
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}

                {!loading && visiblePOs.length > 0 && (
                    <div className="po-foot">
                        Showing {visiblePOs.length} of {purchaseOrders.length} {purchaseOrders.length === 1 ? 'order' : 'orders'}
                    </div>
                )}
            </div>

            {/* Modals */}
            <CreatePOModal
                show={showCreateModal}
                onClose={handleCloseCreateModal}
                onSuccess={() => fetchAllPOs(searchTerm)}
                editingPO={editingPO}
            />

            {selectedPO && showPreviewModal && (
                <POPreviewModal show={showPreviewModal} onClose={() => setShowPreviewModal(false)} poData={selectedPO} />
            )}

            {selectedPO && showInvoiceModal && (
                <InvoicePreviewModal
                    show={showInvoiceModal}
                    onClose={() => setShowInvoiceModal(false)}
                    invoiceData={selectedPO}
                />
            )}

            <style>{`
                .po-page { 
                    // background-color: #f8f9fa; 
                    min-height: 100%; }

                @media (max-width: 576px) {
                    .responsive-swal-popup { width: 90% !important; }
                }

                /* ===== Chip ===== */
                .po-chip {
                    display: inline-flex; align-items: center; gap: 8px;
                    padding: 5px 14px; border-radius: 999px; font-size: .78rem; font-weight: 600;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; border: 1px solid rgba(43,58,103,.15);
                }

                /* ===== Search ===== */
                .po-search {
                    display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 12px;
                    background: #fff; border: 1.5px solid #e5e9f0; border-radius: 14px; color: #94a3b8;
                    transition: border-color .2s ease, box-shadow .2s ease;
                }
                .po-search:focus-within { border-color: ${BRAND_BLUE}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .po-search input {
                    flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .88rem; color: ${DARK_TEXT};
                }
                .po-search-clear {
                    border: 0; background: transparent; color: #94a3b8; width: 28px; height: 28px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .75rem; flex-shrink: 0;
                }
                .po-search-clear:hover { background: #e9edf3; color: ${DARK_TEXT}; }

                /* ===== Card (overflow visible: row menu kate nahi) ===== */
                .po-card {
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }
                .po-tabs-bar {
                    padding: 12px 16px; border-bottom: 1px solid #eef1f5; border-radius: 18px 18px 0 0; background: #fff;
                    overflow-x: auto;
                }
                .po-segment { display: inline-flex; gap: 4px; padding: 3px; background: #f1f3f5; border-radius: 12px; }
                .po-seg-btn {
                    display: inline-flex; align-items: center; gap: 6px; border: 0; background: transparent; color: #6c757d;
                    padding: 5px 12px; border-radius: 9px; font-size: .76rem; font-weight: 600; white-space: nowrap;
                    transition: all .15s ease;
                }
                .po-seg-btn:hover:not(.active) { color: ${DARK_TEXT}; }
                .po-seg-btn.active { background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 2px 6px rgba(43,58,103,.3); }
                .po-seg-count {
                    min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; font-size: .62rem; font-weight: 700;
                    background: rgba(0,0,0,.07); display: inline-flex; align-items: center; justify-content: center;
                }
                .po-seg-btn.active .po-seg-count { background: rgba(255,255,255,.22); }

                /* ===== Rows ===== */
                .po-row {
                    position: relative; display: grid; align-items: center; column-gap: 16px;
                    grid-template-columns: minmax(190px, 1.5fr) 130px 120px minmax(110px, .9fr) 110px 150px;
                    padding: 10px 20px; border-bottom: 1px solid #f1f4f8; transition: background-color .15s ease;
                }
                .po-row:not(.po-head):not(.po-row-skel):hover { background: #f6f8fb; }
                .po-row.menu-open { z-index: 6; background: #f6f8fb; }
                .po-head {
                    padding-top: 12px; padding-bottom: 12px; background: #fcfdfe;
                    font-size: .66rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .po-cell-name { display: flex; align-items: center; gap: 12px; min-width: 0; }
                .po-avatar {
                    width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
                    display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-weight: 700; font-size: .8rem;
                }
                .po-name { font-weight: 600; font-size: .9rem; color: ${DARK_TEXT}; line-height: 1.2; }
                .po-email { font-size: .72rem; color: #94a3b8; margin-top: 1px; }
                .po-number {
                    display: inline-block; padding: 3px 10px; border-radius: 8px; background: #f8fafc; border: 1px solid #e5e9f0;
                    color: ${BRAND_NAVY}; font-size: .72rem; font-weight: 700;
                    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap;
                }
                .po-ref-job { font-size: .82rem; font-weight: 600; color: ${DARK_TEXT}; }
                .po-ref-lead { font-size: .72rem; color: #94a3b8; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
                .po-amount { font-size: .92rem; font-weight: 700; color: ${DARK_TEXT}; }
                .po-pay { display: flex; align-items: center; gap: 5px; font-size: .7rem; font-weight: 700; margin-top: 1px; }
                .po-pay-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
                .po-paid-note { color: #94a3b8; font-weight: 600; }
                .po-pill {
                    display: inline-flex; align-items: center; padding: 4px 12px; border-radius: 999px;
                    font-size: .7rem; font-weight: 700; letter-spacing: .02em; white-space: nowrap;
                }

                /* ===== Actions ===== */
                .po-actions { display: flex; align-items: center; justify-content: flex-end; gap: 2px; }
                .po-act {
                    width: 32px; height: 32px; border: 0; border-radius: 10px; background: transparent; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .92rem;
                    transition: background-color .15s ease, color .15s ease;
                }
                .po-act:hover, .po-act.active { background: #f1f3f5; color: ${DARK_TEXT}; }
                .po-act.view:hover { background: ${BRAND_TINT}; color: ${BRAND_BLUE}; }
                .po-act.inv:hover { background: #f3e8ff; color: #7c3aed; }
                .po-act.pay:hover { background: #e8f6e6; color: ${GREEN}; }

                .po-menu-wrap { position: relative; }
                .po-menu {
                    position: absolute; right: 0; top: calc(100% + 6px); min-width: 180px; padding: 6px; z-index: 10;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 14px;
                    box-shadow: 0 12px 28px rgba(16,24,40,.16); animation: po-pop .12s ease;
                }
                .po-menu button {
                    width: 100%; display: flex; align-items: center; gap: 10px; border: 0; background: transparent;
                    padding: 9px 12px; border-radius: 10px; font-size: .82rem; font-weight: 500; color: ${DARK_TEXT}; text-align: left;
                }
                .po-menu button:hover { background: #f6f8fb; }
                .po-menu button.danger { color: ${RED}; }
                .po-menu button.danger:hover { background: #fde8e6; }
                .po-menu-sep { height: 1px; background: #eef1f5; margin: 4px 6px; }
                @keyframes po-pop { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }

                /* ===== Empty / footer ===== */
                .po-empty {
                    min-height: 300px; display: flex; flex-direction: column; align-items: center; justify-content: center;
                    text-align: center; padding: 24px; gap: 4px;
                }
                .po-empty-icon {
                    width: 64px; height: 64px; border-radius: 50%; background: #f1f5f9; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1.6rem; margin-bottom: 8px;
                }
                .po-link-btn {
                    border: 0; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-weight: 700; font-size: .8rem;
                    padding: 7px 16px; border-radius: 999px;
                }
                .po-link-btn:hover { filter: brightness(.95); }
                .po-foot {
                    padding: 10px 18px; font-size: .7rem; color: #94a3b8; text-align: center; background: #fcfdfe;
                    border-radius: 0 0 18px 18px;
                }

                .skeleton-box {
                    border-radius: 6px;
                    background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
                    background-size: 200% 100%;
                    animation: shimmer 1.4s infinite;
                }
                @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                /* ===== Tablet ===== */
                @media (max-width: 1199.98px) {
                    .po-row { grid-template-columns: minmax(160px, 1.3fr) 120px 100px minmax(100px, .9fr) 100px 140px; column-gap: 10px; padding: 10px 14px; }
                    .po-email { display: none; }
                }

                /* ===== Mobile: har PO ek card ===== */
                @media (max-width: 899.98px) {
                    .po-head { display: none; }
                    .po-row {
                        grid-template-columns: 1fr auto; row-gap: 10px; column-gap: 10px; padding: 14px 16px;
                        grid-template-areas:
                            "name   status"
                            "po     value"
                            "ref    value"
                            "act    act";
                    }
                    .po-cell-name { grid-area: name; }
                    .po-cell-status { grid-area: status; justify-self: end; }
                    .po-cell-po { grid-area: po; }
                    .po-ref { grid-area: ref; display: flex; align-items: center; gap: 8px; }
                    .po-value { grid-area: value; text-align: right; align-self: center; }
                    .po-pay { justify-content: flex-end; }
                    .po-actions {
                        grid-area: act; justify-content: space-between; padding-top: 8px; border-top: 1px dashed #e5e9f0;
                    }
                    .po-act { width: 40px; height: 36px; }
                    .po-email { display: block; }
                    .po-row-skel { grid-template-columns: 1fr; grid-template-areas: none; }
                    .po-row-skel > div:nth-child(n+3) { display: none; }
                    .po-menu { right: 0; }
                }

                @media (max-width: 575.98px) {
                    .po-tabs-bar { padding: 10px 12px; }
                    .po-chip { width: 100%; justify-content: center; }
                }
            `}</style>
        </div>
    );
};

export default AdminPurchaseOrder;