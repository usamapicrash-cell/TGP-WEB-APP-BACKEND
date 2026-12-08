import React, { useState, useEffect, useMemo } from 'react';
import api from '../../api/axios';
import { notify } from '../../utils/notifier';
import CreateGlazierModal from './modal/CreateGlazierModal';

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
        .join('') || 'G';

const formatDate = (iso) => {
    if (!iso) return 'N/A';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? 'N/A' : d.toLocaleDateString('en-GB');
};

const RowSkeleton = () => (
    <div className="mg-row mg-row-skel">
        <div className="d-flex align-items-center gap-3">
            <div className="skeleton-box flex-shrink-0" style={{ width: '40px', height: '40px', borderRadius: '50%' }} />
            <div className="skeleton-box" style={{ width: '120px', height: '12px' }} />
        </div>
        <div className="skeleton-box" style={{ width: '70%', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '60%', height: '12px' }} />
        <div className="skeleton-box" style={{ width: '60%', height: '12px' }} />
        <div />
    </div>
);

const Glaziers = () => {
    const [glaziers, setGlaziers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [showModal, setShowModal] = useState(false);
    const [selectedGlazier, setSelectedGlazier] = useState(null);

    const fetchGlaziers = async () => {
        setLoading(true);
        setFetchError(false);
        try {
            const res = await api.get('/users?role=glazier');
            setGlaziers(res.data);
        } catch (err) {
            setFetchError(true);
            notify.error('Failed to load glaziers');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchGlaziers();
    }, []);

    const handleEditClick = (glazier) => {
        setSelectedGlazier(glazier);
        setShowModal(true);
    };

    const handleCloseModal = () => {
        setSelectedGlazier(null);
        setShowModal(false);
    };

    const handleSuspend = async (id, name) => {
        if (window.confirm(`Are you sure you want to suspend/delete ${name}?`)) {
            try {
                await api.delete(`/users/${id}`);
                notify.success(`${name} suspended successfully`);
                fetchGlaziers();
            } catch (err) {
                notify.error('Action failed');
            }
        }
    };

    const handleResetPassword = async (id, name) => {
        if (window.confirm(`Send password reset instructions to ${name}?`)) {
            try {
                // Adjust endpoint based on your backend API route for password resets
                await api.post(`/users/${id}/reset-password`);
                notify.success(`Password reset instructions sent to ${name}`);
            } catch (err) {
                notify.error('Failed to send reset password request');
            }
        }
    };

    const filteredGlaziers = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return glaziers;
        return glaziers.filter(
            (g) =>
                (g.name || '').toLowerCase().includes(q) ||
                (g.email || '').toLowerCase().includes(q) ||
                (g.phone || '').toLowerCase().includes(q)
        );
    }, [glaziers, searchTerm]);

    const isSearching = searchTerm.trim().length > 0;

    return (
        <div className="mg-page container-fluid px-3 py-3 px-md-0">
            {/* ---------------- Page header ---------------- */}
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-3 mb-3">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>Glaziers Management</h5>
                    <p className="text-muted mb-0" style={{ fontSize: '.75rem' }}>
                        Manage your field workers and technicians
                    </p>
                </div>
                <button type="button" className="mg-add-btn" onClick={() => setShowModal(true)}>
                    <i className="bi bi-plus-lg"></i> Add glazier
                </button>
            </div>

            {/* ---------------- Toolbar: search + count ---------------- */}
            <div className="mg-toolbar mb-3">
                <div className="mg-search">
                    <i className="bi bi-search"></i>
                    <input
                        type="text"
                        placeholder="Search by name, email, or phone"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    {searchTerm && (
                        <button type="button" className="mg-search-clear" onClick={() => setSearchTerm('')} title="Clear">
                            <i className="bi bi-x-lg"></i>
                        </button>
                    )}
                </div>
                <div className="mg-count">
                    <i className="bi bi-people"></i>
                    <span>
                        {isSearching ? `${filteredGlaziers.length} of ${glaziers.length}` : glaziers.length}
                        {' '}glazier{glaziers.length === 1 ? '' : 's'}
                    </span>
                </div>
            </div>

            {/* ---------------- List ---------------- */}
            <div className="mg-card">
                <div className="mg-row mg-head">
                    <div>Name</div>
                    <div>Email</div>
                    <div>Phone</div>
                    <div>Joined</div>
                    <div className="text-end">Actions</div>
                </div>

                {loading && [...Array(5)].map((_, i) => <RowSkeleton key={i} />)}

                {!loading && filteredGlaziers.length === 0 && (
                    <div className="mg-empty">
                        <div className="mg-empty-icon">
                            <i className={`bi ${fetchError ? 'bi-exclamation-triangle' : isSearching ? 'bi-search' : 'bi-people'}`}></i>
                        </div>
                        <div className="fw-semibold" style={{ fontSize: '.92rem', color: '#64748b' }}>
                            {fetchError ? 'Unable to load glaziers' : isSearching ? 'No glaziers match your search' : 'No glaziers yet'}
                        </div>
                        <small style={{ color: '#94a3b8' }}>
                            {fetchError
                                ? 'Check your connection and try again'
                                : isSearching
                                ? 'Try a different name, email, or phone number'
                                : 'Add your first glazier to get started'}
                        </small>
                        {(fetchError || isSearching) && (
                            <button
                                type="button"
                                className="mg-link-btn mt-2"
                                onClick={() => (fetchError ? fetchGlaziers() : setSearchTerm(''))}
                            >
                                {fetchError ? 'Try again' : 'Clear search'}
                            </button>
                        )}
                    </div>
                )}

                {!loading &&
                    filteredGlaziers.map((glazier) => (
                        <div className="mg-row" key={glazier.id}>
                            {/* Name */}
                            <div className="mg-cell-name">
                                <div className="mg-avatar">{getInitials(glazier.name)}</div>
                                <span className="mg-name text-truncate">{glazier.name}</span>
                                <div className="mg-actions mg-actions-mobile">
                                    <ActionButtons
                                        onEdit={() => handleEditClick(glazier)}
                                        onReset={() => handleResetPassword(glazier.id, glazier.name)}
                                        onDelete={() => handleSuspend(glazier.id, glazier.name)}
                                    />
                                </div>
                            </div>

                            {/* Email */}
                            <div className="mg-cell mg-cell-email">
                                <i className="bi bi-envelope"></i>
                                <span className="text-truncate">{glazier.email}</span>
                            </div>

                            {/* Phone */}
                            <div className="mg-cell">
                                <i className="bi bi-telephone"></i>
                                <span>{glazier.phone || 'N/A'}</span>
                            </div>

                            {/* Joined */}
                            <div className="mg-cell">
                                <i className="bi bi-calendar3"></i>
                                <span>{formatDate(glazier.created_at)}</span>
                            </div>

                            {/* Desktop actions */}
                            <div className="mg-actions mg-actions-desktop">
                                <ActionButtons
                                    onEdit={() => handleEditClick(glazier)}
                                    onReset={() => handleResetPassword(glazier.id, glazier.name)}
                                    onDelete={() => handleSuspend(glazier.id, glazier.name)}
                                />
                            </div>
                        </div>
                    ))}

                {!loading && filteredGlaziers.length > 0 && (
                    <div className="mg-foot">
                        Showing {filteredGlaziers.length} {filteredGlaziers.length === 1 ? 'glazier' : 'glaziers'}
                    </div>
                )}
            </div>

            <CreateGlazierModal
                show={showModal}
                onClose={handleCloseModal}
                onGlazierCreated={fetchGlaziers}
                selectedData={selectedGlazier}
            />

            <style>{`
                .mg-page { 
                    // background-color: #f8f9fa; 
                    min-height: 100%; }

                /* ===== Add button ===== */
                .mg-add-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
                    height: 40px; padding: 0 20px; border: 0; border-radius: 14px; white-space: nowrap;
                    background: ${BRAND_NAVY}; color: #fff; font-weight: 700; font-size: .85rem;
                    box-shadow: 0 6px 14px rgba(16,24,40,.14); transition: transform .1s ease, filter .15s ease;
                }
                .mg-add-btn:hover { filter: brightness(1.08); }
                .mg-add-btn:active { transform: scale(.98); }

                /* ===== Toolbar ===== */
                .mg-toolbar { display: flex; gap: 12px; align-items: center; }
                .mg-search {
                    flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 12px;
                    background: #fff; border: 1.5px solid #e5e9f0; border-radius: 14px; color: #94a3b8;
                    transition: border-color .2s ease, box-shadow .2s ease;
                }
                .mg-search:focus-within { border-color: ${BRAND_BLUE}; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .mg-search input {
                    flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .88rem; color: ${DARK_TEXT};
                }
                .mg-search-clear {
                    border: 0; background: transparent; color: #94a3b8; width: 28px; height: 28px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .75rem; flex-shrink: 0;
                }
                .mg-search-clear:hover { background: #e9edf3; color: ${DARK_TEXT}; }
                .mg-count {
                    display: inline-flex; align-items: center; gap: 8px; height: 44px; padding: 0 16px; flex-shrink: 0;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; border: 1px solid rgba(43,58,103,.15);
                    border-radius: 14px; font-size: .8rem; font-weight: 600; white-space: nowrap;
                }

                /* ===== Card + rows ===== */
                .mg-card {
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px; overflow: hidden;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }
                .mg-row {
                    display: grid; align-items: center; column-gap: 16px;
                    grid-template-columns: minmax(180px, 1.3fr) minmax(200px, 1.6fr) 150px 120px 130px;
                    padding: 10px 20px; border-bottom: 1px solid #f1f4f8; transition: background-color .15s ease;
                }
                .mg-row:last-of-type { border-bottom: 0; }
                .mg-row:not(.mg-head):not(.mg-row-skel):hover { background: #f6f8fb; }
                .mg-head {
                    padding-top: 12px; padding-bottom: 12px; background: #fcfdfe; border-bottom: 1px solid #eef1f5;
                    font-size: .66rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .mg-cell-name { display: flex; align-items: center; gap: 12px; min-width: 0; }
                .mg-avatar {
                    width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
                    display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-weight: 700; font-size: .8rem;
                }
                .mg-name { font-weight: 600; font-size: .9rem; color: ${DARK_TEXT}; }
                .mg-cell {
                    display: flex; align-items: center; gap: 8px; min-width: 0; font-size: .8rem; color: #64748b;
                }
                .mg-cell i { color: #b0b9c6; font-size: .8rem; flex-shrink: 0; }

                /* ===== Action buttons ===== */
                .mg-actions { display: flex; align-items: center; justify-content: flex-end; gap: 2px; }
                .mg-act {
                    width: 32px; height: 32px; border: 0; border-radius: 10px; background: transparent; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .9rem;
                    transition: background-color .15s ease, color .15s ease;
                }
                .mg-act:hover { background: #f1f3f5; color: ${DARK_TEXT}; }
                .mg-act.edit:hover { background: ${BRAND_TINT}; color: ${BRAND_BLUE}; }
                .mg-act.key:hover { background: #fff3e0; color: #ef6c00; }
                .mg-act.del:hover { background: #fde8e6; color: ${RED}; }
                .mg-actions-mobile { display: none; margin-left: auto; }

                /* ===== Empty / footer ===== */
                .mg-empty {
                    min-height: 300px; display: flex; flex-direction: column; align-items: center; justify-content: center;
                    text-align: center; padding: 24px; gap: 4px;
                }
                .mg-empty-icon {
                    width: 64px; height: 64px; border-radius: 50%; background: #f1f5f9; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1.6rem; margin-bottom: 8px;
                }
                .mg-link-btn {
                    border: 0; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-weight: 700; font-size: .8rem;
                    padding: 7px 16px; border-radius: 999px;
                }
                .mg-link-btn:hover { filter: brightness(.95); }
                .mg-foot {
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

                /* ===== Tablet: phone + joined chhote ===== */
                @media (max-width: 991.98px) {
                    .mg-row { grid-template-columns: minmax(150px, 1.2fr) minmax(160px, 1.4fr) 130px 100px 120px; column-gap: 12px; padding: 10px 14px; }
                    .mg-cell i { display: none; }
                }

                /* ===== Mobile: har row ek card ===== */
                @media (max-width: 767.98px) {
                    .mg-toolbar { flex-direction: column; align-items: stretch; gap: 8px; }
                    .mg-count { height: 36px; justify-content: center; }
                    .mg-head { display: none; }
                    .mg-row {
                        grid-template-columns: 1fr; row-gap: 6px; padding: 14px 16px;
                    }
                    .mg-row-skel > div:nth-child(n+3) { display: none; }
                    .mg-cell i { display: inline-block; }
                    .mg-actions-desktop { display: none; }
                    .mg-actions-mobile { display: flex; }
                    .mg-cell-name { margin-bottom: 4px; }
                    .mg-act { width: 36px; height: 36px; }
                }
            `}</style>
        </div>
    );
};

const ActionButtons = ({ onEdit, onReset, onDelete }) => (
    <>
        <button type="button" className="mg-act edit" title="Edit glazier" onClick={onEdit}>
            <i className="bi bi-pencil"></i>
        </button>
        <button type="button" className="mg-act key" title="Reset password" onClick={onReset}>
            <i className="bi bi-key"></i>
        </button>
        <button type="button" className="mg-act del" title="Suspend access" onClick={onDelete}>
            <i className="bi bi-trash3"></i>
        </button>
    </>
);

export default Glaziers;