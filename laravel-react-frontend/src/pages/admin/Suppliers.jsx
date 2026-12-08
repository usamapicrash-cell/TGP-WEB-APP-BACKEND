import React, { useState, useEffect, useMemo } from 'react';
import api from '../../api/axios';
import { notify } from '../../utils/notifier';
import CreateSupplierModal from './modal/CreateSupplierModal';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const RED = '#d52b1e';

const getInitials = (name) =>
    (name || '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('') || 'S';

const formatDate = (iso) => {
    if (!iso) return 'N/A';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? 'N/A' : d.toLocaleDateString('en-GB');
};

const RowSkeleton = () => (
    <div className="sp-row sp-row-skel">
        <div className="d-flex align-items-center gap-3">
            <div className="skeleton-box flex-shrink-0" style={{ width: '40px', height: '40px', borderRadius: '50%' }} />
            <div>
                <div className="skeleton-box mb-2" style={{ width: '120px', height: '12px' }} />
                {/*<div className="skeleton-box" style={{ width: '50px', height: '10px' }} />*/}
            </div>
        </div>
        <div>
            <div className="skeleton-box mb-2" style={{ width: '75%', height: '11px' }} />
            {/*<div className="skeleton-box" style={{ width: '55%', height: '11px' }} />*/}
        </div>
        <div className="skeleton-box" style={{ width: '70%', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '60%', height: '12px' }} />
        <div />
    </div>
);

const ActionButtons = ({ onEdit, onDelete }) => (
    <>
        <button type="button" className="sp-act edit" title="Edit supplier" onClick={onEdit}>
            <i className="bi bi-pencil"></i>
        </button>
        <button type="button" className="sp-act del" title="Delete supplier" onClick={onDelete}>
            <i className="bi bi-trash3"></i>
        </button>
    </>
);

const Suppliers = () => {
    const [suppliers, setSuppliers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [showModal, setShowModal] = useState(false);
    const [selectedSupplier, setSelectedSupplier] = useState(null);

    // Fetch Suppliers from API
    const fetchSuppliers = async () => {
        setLoading(true);
        setFetchError(false);
        try {
            const res = await api.get('/suppliers');
            setSuppliers(res.data);
        } catch (err) {
            console.error('Error fetching suppliers', err);
            setFetchError(true);
            notify.error('Failed to load suppliers');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSuppliers();
    }, []);

    // Edit button click handler
    const handleEdit = (supplier) => {
        setSelectedSupplier(supplier);
        setShowModal(true);
    };

    // Modal close handler
    const handleCloseModal = () => {
        setShowModal(false);
        setSelectedSupplier(null);
    };

    // Delete Handler
    const handleDelete = async (id, name) => {
        if (window.confirm(`Are you sure you want to delete supplier: ${name}?`)) {
            try {
                await api.delete(`/suppliers/${id}`);
                notify.success(`${name} removed successfully`);
                fetchSuppliers();
            } catch (err) {
                notify.error('Action failed');
            }
        }
    };

    // Filtered List for Search
    const filteredSuppliers = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return suppliers;
        return suppliers.filter(
            (s) =>
                (s.name || '').toLowerCase().includes(q) ||
                (s.email || '').toLowerCase().includes(q) ||
                (s.phone || '').toLowerCase().includes(q)
        );
    }, [suppliers, searchTerm]);

    const isSearching = searchTerm.trim().length > 0;

    return (
        <div className="sp-page container-fluid px-3 py-3 px-md-0">
            {/* ---------------- Page header ---------------- */}
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-3 mb-3">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>Suppliers Management</h5>
                    <p className="text-muted mb-0" style={{ fontSize: '.75rem' }}>
                        Manage your inventory and glass suppliers
                    </p>
                </div>
                <button type="button" className="sp-add-btn" onClick={() => setShowModal(true)}>
                    <i className="bi bi-plus-lg"></i> Add supplier
                </button>
            </div>

            {/* ---------------- Toolbar: search + count ---------------- */}
            <div className="sp-toolbar mb-3">
                <div className="sp-search">
                    <i className="bi bi-search"></i>
                    <input
                        type="text"
                        placeholder="Search by company name, email, or phone"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    {searchTerm && (
                        <button type="button" className="sp-search-clear" onClick={() => setSearchTerm('')} title="Clear">
                            <i className="bi bi-x-lg"></i>
                        </button>
                    )}
                </div>
                <div className="sp-count">
                    <i className="bi bi-truck"></i>
                    <span>
                        {isSearching ? `${filteredSuppliers.length} of ${suppliers.length}` : suppliers.length}
                        {' '}supplier{suppliers.length === 1 ? '' : 's'}
                    </span>
                </div>
            </div>

            {/* ---------------- List ---------------- */}
            <div className="sp-card">
                <div className="sp-row sp-head">
                    <div>Supplier</div>
                    <div>Contact</div>
                    <div>Address</div>
                    <div>Added</div>
                    <div className="text-end">Actions</div>
                </div>

                {loading && [...Array(5)].map((_, i) => <RowSkeleton key={i} />)}

                {!loading && filteredSuppliers.length === 0 && (
                    <div className="sp-empty">
                        <div className="sp-empty-icon">
                            <i className={`bi ${fetchError ? 'bi-exclamation-triangle' : isSearching ? 'bi-search' : 'bi-truck'}`}></i>
                        </div>
                        <div className="fw-semibold" style={{ fontSize: '.92rem', color: '#64748b' }}>
                            {fetchError ? 'Unable to load suppliers' : isSearching ? 'No suppliers match your search' : 'No suppliers yet'}
                        </div>
                        <small style={{ color: '#94a3b8' }}>
                            {fetchError
                                ? 'Check your connection and try again'
                                : isSearching
                                ? 'Try a different name, email, or phone number'
                                : 'Add your first supplier to get started'}
                        </small>
                        {(fetchError || isSearching) && (
                            <button
                                type="button"
                                className="sp-link-btn mt-2"
                                onClick={() => (fetchError ? fetchSuppliers() : setSearchTerm(''))}
                            >
                                {fetchError ? 'Try again' : 'Clear search'}
                            </button>
                        )}
                    </div>
                )}

                {!loading &&
                    filteredSuppliers.map((sup) => (
                        <div className="sp-row" key={sup.id}>
                            {/* Supplier */}
                            <div className="sp-cell-name">
                                <div className="sp-avatar">{getInitials(sup.name)}</div>
                                <div className="overflow-hidden">
                                    <div className="sp-name text-truncate">{sup.name}</div>
                                    <div className="sp-id">ID: #{sup.id}</div>
                                </div>
                                <div className="sp-actions sp-actions-mobile">
                                    <ActionButtons
                                        onEdit={() => handleEdit(sup)}
                                        onDelete={() => handleDelete(sup.id, sup.name)}
                                    />
                                </div>
                            </div>

                            {/* Contact */}
                            <div className="sp-contact">
                                <div className="sp-cell sp-cell-dark">
                                    <i className="bi bi-envelope"></i>
                                    <span className="text-truncate">{sup.email || 'N/A'}</span>
                                </div>
                                <div className="sp-cell">
                                    <i className="bi bi-telephone"></i>
                                    <span>{sup.phone || 'N/A'}</span>
                                </div>
                            </div>

                            {/* Address */}
                            <div className="sp-cell sp-cell-address">
                                <i className="bi bi-geo-alt"></i>
                                <span className="sp-address">{sup.address || 'N/A'}</span>
                            </div>

                            {/* Added */}
                            <div className="sp-cell">
                                <i className="bi bi-calendar3"></i>
                                <span>{formatDate(sup.created_at)}</span>
                            </div>

                            {/* Desktop actions */}
                            <div className="sp-actions sp-actions-desktop">
                                <ActionButtons
                                    onEdit={() => handleEdit(sup)}
                                    onDelete={() => handleDelete(sup.id, sup.name)}
                                />
                            </div>
                        </div>
                    ))}

                {!loading && filteredSuppliers.length > 0 && (
                    <div className="sp-foot">
                        Showing {filteredSuppliers.length} {filteredSuppliers.length === 1 ? 'supplier' : 'suppliers'}
                    </div>
                )}
            </div>

            {/* Modal for Creating/Updating Supplier */}
            <CreateSupplierModal
                show={showModal}
                onClose={handleCloseModal}
                onSupplierCreated={fetchSuppliers}
                selectedData={selectedSupplier}
            />

            <style>{`
                .sp-page { 
                    // background-color: #f8f9fa; 
                    min-height: 100%; }

                /* ===== Add button ===== */
                .sp-add-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
                    height: 40px; padding: 0 20px; border: 0; border-radius: 14px; white-space: nowrap;
                    background: ${BRAND_NAVY}; color: #fff; font-weight: 700; font-size: .85rem;
                    box-shadow: 0 6px 14px rgba(16,24,40,.14); transition: transform .1s ease, filter .15s ease;
                }
                .sp-add-btn:hover { filter: brightness(1.08); }
                .sp-add-btn:active { transform: scale(.98); }

                /* ===== Toolbar ===== */
                .sp-toolbar { display: flex; gap: 12px; align-items: center; }
                .sp-search {
                    flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 12px;
                    background: #fff; border: 1.5px solid #e5e9f0; border-radius: 14px; color: #94a3b8;
                    transition: border-color .2s ease, box-shadow .2s ease;
                }
                .sp-search:focus-within { border-color: ${BRAND_BLUE}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .sp-search input {
                    flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .88rem; color: ${DARK_TEXT};
                }
                .sp-search-clear {
                    border: 0; background: transparent; color: #94a3b8; width: 28px; height: 28px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .75rem; flex-shrink: 0;
                }
                .sp-search-clear:hover { background: #e9edf3; color: ${DARK_TEXT}; }
                .sp-count {
                    display: inline-flex; align-items: center; gap: 8px; height: 44px; padding: 0 16px; flex-shrink: 0;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; border: 1px solid rgba(43,58,103,.15);
                    border-radius: 14px; font-size: .8rem; font-weight: 600; white-space: nowrap;
                }

                /* ===== Card + rows ===== */
                .sp-card {
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px; overflow: hidden;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }
                .sp-row {
                    display: grid; align-items: center; column-gap: 16px;
                    grid-template-columns: minmax(180px, 1.2fr) minmax(190px, 1.4fr) minmax(160px, 1.4fr) 110px 90px;
                    padding: 10px 20px; border-bottom: 1px solid #f1f4f8; transition: background-color .15s ease;
                }
                .sp-row:last-of-type { border-bottom: 0; }
                .sp-row:not(.sp-head):not(.sp-row-skel):hover { background: #f6f8fb; }
                .sp-head {
                    padding-top: 12px; padding-bottom: 12px; background: #fcfdfe; border-bottom: 1px solid #eef1f5;
                    font-size: .66rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .sp-cell-name { display: flex; align-items: center; gap: 12px; min-width: 0; }
                .sp-avatar {
                    width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
                    display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-weight: 700; font-size: .8rem;
                }
                .sp-name { font-weight: 600; font-size: .9rem; color: ${DARK_TEXT}; line-height: 1.2; }
                .sp-id { font-size: .7rem; color: #94a3b8; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; margin-top: 1px; }
                .sp-contact { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
                .sp-cell {
                    display: flex; align-items: center; gap: 8px; min-width: 0; font-size: .8rem; color: #64748b;
                }
                .sp-cell-dark { color: ${DARK_TEXT}; }
                .sp-cell i { color: #b0b9c6; font-size: .8rem; flex-shrink: 0; }
                .sp-cell-address { align-items: flex-start; }
                .sp-address {
                    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
                    line-height: 1.35;
                }
                .sp-cell-address i { margin-top: 2px; }

                /* ===== Action buttons ===== */
                .sp-actions { display: flex; align-items: center; justify-content: flex-end; gap: 2px; }
                .sp-act {
                    width: 32px; height: 32px; border: 0; border-radius: 10px; background: transparent; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .9rem;
                    transition: background-color .15s ease, color .15s ease;
                }
                .sp-act:hover { background: #f1f3f5; color: ${DARK_TEXT}; }
                .sp-act.edit:hover { background: ${BRAND_TINT}; color: ${BRAND_BLUE}; }
                .sp-act.del:hover { background: #fde8e6; color: ${RED}; }
                .sp-actions-mobile { display: none; margin-left: auto; }

                /* ===== Empty / footer ===== */
                .sp-empty {
                    min-height: 300px; display: flex; flex-direction: column; align-items: center; justify-content: center;
                    text-align: center; padding: 24px; gap: 4px;
                }
                .sp-empty-icon {
                    width: 64px; height: 64px; border-radius: 50%; background: #f1f5f9; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1.6rem; margin-bottom: 8px;
                }
                .sp-link-btn {
                    border: 0; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-weight: 700; font-size: .8rem;
                    padding: 7px 16px; border-radius: 999px;
                }
                .sp-link-btn:hover { filter: brightness(.95); }
                .sp-foot {
                    padding: 10px 18px; border-top: 1px solid #eef1f5; font-size: .7rem; color: #94a3b8;
                    text-align: center; background: #fcfdfe;
                }

                .skeleton-box {
                    border-radius: 6px;
                    background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
                    background-size: 200% 100%;
                    animation: shimmer 1.4s infinite;
                }
                @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                /* ===== Tablet: icons chhupa do, columns tight ===== */
                @media (max-width: 991.98px) {
                    .sp-row { grid-template-columns: minmax(150px, 1.1fr) minmax(160px, 1.3fr) minmax(120px, 1.2fr) 90px 80px; column-gap: 12px; padding: 10px 14px; }
                    .sp-cell i { display: none; }
                }

                /* ===== Mobile: har row ek card ===== */
                @media (max-width: 767.98px) {
                    .sp-toolbar { flex-direction: column; align-items: stretch; gap: 8px; }
                    .sp-count { height: 36px; justify-content: center; }
                    .sp-head { display: none; }
                    .sp-row { grid-template-columns: 1fr; row-gap: 6px; padding: 14px 16px; }
                    .sp-row-skel > div:nth-child(n+3) { display: none; }
                    .sp-cell i { display: inline-block; }
                    .sp-actions-desktop { display: none; }
                    .sp-actions-mobile { display: flex; }
                    .sp-cell-name { margin-bottom: 4px; }
                    .sp-act { width: 36px; height: 36px; }
                }
            `}</style>
        </div>
    );
};

export default Suppliers;