import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import DetailsTab from './tab/DetailsTab';
import ChatTab from './tab/ChatTab';
import MediaTab from './tab/MediaTab';
import DrawingTab from './tab/DrawingTab';
import PaymentsTab from './tab/PaymentsTab';
import POTab from './tab/POTab';
import SiteVisitsTab from './tab/SiteVisitsTab';
import ActivityTab from './tab/ActivityTab';
import History from '../lead/tab/History';
import OrderCommunication from '../OrderCommunication';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';

// Tab key same rakhi hai (renderTabContent isi par chalta hai), sirf icon add kiya
const TABS = [
    { key: 'Details', icon: 'bi-person-lines-fill' },
    { key: 'Chat', icon: 'bi-chat-dots' },
    { key: 'Media', icon: 'bi-images' },
    { key: 'Drawing', icon: 'bi-vector-pen' },
    { key: 'POs', icon: 'bi-cart' },
    { key: 'Payments', icon: 'bi-cash-stack' },
    { key: 'Site Visits', icon: 'bi-geo-alt' },
    { key: 'Internal Notes', icon: 'bi-journal-text' },
    { key: 'History', icon: 'bi-clock-history' },
];

const getInitials = (name) =>
    (name || '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('') || '?';

const workStatusPill = (status) => {
    switch ((status || 'pending').toLowerCase()) {
        case 'completed': return { color: '#15803d', bg: '#dcfce7', label: 'completed' };
        case 'in_progress': return { color: BRAND_NAVY, bg: BRAND_TINT, label: 'in progress' };
        default: return { color: '#b45309', bg: '#fef3c7', label: 'pending' };
    }
};

const WorkOrderDetailView = ({ order, onBack }) => {
    const [activeTab, setActiveTab] = useState('Details');
    const [fullOrderData, setFullOrderData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [executives, setExecutives] = useState([]);
    const [assignedIds, setAssignedIds] = useState([]);
    const [updating, setUpdating] = useState(false);
    const [showDropdown, setShowDropdown] = useState(false);
    const [glazierSearch, setGlazierSearch] = useState('');
    const dropdownRef = useRef(null);
    const tabsRef = useRef(null);

    const fetchGlaziers = () => {
        api.get('/users?role=glazier')
            .then(res => setExecutives(res.data))
            .catch(err => console.error("Error fetching glaziers", err));
    };

    useEffect(() => {
        fetchGlaziers();
    }, []);

    // Outside click / Esc se dropdown band
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setShowDropdown(false);
            }
        };
        const handleEsc = (e) => { if (e.key === 'Escape') setShowDropdown(false); };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleEsc);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleEsc);
        };
    }, []);

    // Active tab ko tab-bar me center me le aao (mobile par zaroori)
    useEffect(() => {
        tabsRef.current?.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }, [activeTab]);

    // Helper function to extract assigned glazier IDs from Job data
    const getInitialGlaziers = (jobData) => {
        if (jobData?.glaziers && jobData.glaziers.length > 0) {
            return jobData.glaziers.map(g => Number(g.id));
        }
        if (jobData?.glazier_id) {
            return [Number(jobData.glazier_id)];
        }
        return [];
    };

    // --- Fetch Single Job Detail ---
    const fetchOrderDetail = useCallback(async () => {
        try {
            setLoading(true);
            const response = await api.get(`/jobs/${order.id}`);
            const jobData = response.data;
            setFullOrderData(jobData);
            setAssignedIds(getInitialGlaziers(jobData));
        } catch (err) {
            console.error("Error fetching job details:", err);
        } finally {
            setLoading(false);
        }
    }, [order.id]);

    useEffect(() => {
        fetchOrderDetail();
    }, [fetchOrderDetail]);

    // Save Glaziers Assignment to Backend
    const saveAssignment = async (updatedIds) => {
        setAssignedIds(updatedIds);
        setUpdating(true);

        try {
            await api.patch(`/leads/${order.lead_id}/assign`, { glazier_ids: updatedIds });

            setFullOrderData(prev => ({
                ...prev,
                glaziers: executives.filter(ex => updatedIds.includes(Number(ex.id)))
            }));

            notify.success("Assigned glaziers updated successfully!");
        } catch (err) {
            console.error("Assignment Error:", err);
            notify.error("Assignment Failed");
            fetchOrderDetail(); // revert on error
        } finally {
            setUpdating(false);
        }
    };

    const handleToggleGlazier = (glazierId) => {
        const idNum = Number(glazierId);
        const newSelected = assignedIds.includes(idNum)
            ? assignedIds.filter(id => id !== idNum)
            : [...assignedIds, idNum];

        saveAssignment(newSelected);
    };

    const renderTabContent = () => {
        if (loading) return <div className="text-center p-5"><div className="spinner-border" style={{ color: BRAND_NAVY }}></div></div>;
        if (!fullOrderData) return <div className="text-center p-5 text-muted">No data found.</div>;
        const contractValue = fullOrderData.lead?.value || 0;

        const commonProps = {
            leadId: fullOrderData.lead?.id,
            lead: fullOrderData.lead,
            job: fullOrderData, // glaziers direct access ke liye
            leadValue: contractValue,
            orderId: order.id,
            onUpdate: fetchOrderDetail
        };

        switch (activeTab) {
            case 'Details': return <DetailsTab order={fullOrderData} onUpdate={fetchOrderDetail} />;
            case 'Chat': return <ChatTab {...commonProps} />;
            case 'Media': return <MediaTab {...commonProps} />;
            case 'Drawing': return <DrawingTab {...commonProps} />;
            case 'Payments': return <PaymentsTab {...commonProps} />;
            case 'POs': return <POTab {...commonProps} />;
            case 'Site Visits': return <SiteVisitsTab {...commonProps} />;
            case 'Internal Notes': return <ActivityTab {...commonProps} />;
            case 'History': return <History {...commonProps} />;
            default: return <DetailsTab order={fullOrderData} onUpdate={fetchOrderDetail} />;
        }
    };

    // Assigned glaziers ke naam (executives load na hon to job ke glaziers se fallback)
    const assignedGlaziers = useMemo(
        () =>
            assignedIds.map((id) => {
                const exec = executives.find((e) => Number(e.id) === id);
                const fromJob = fullOrderData?.glaziers?.find((g) => Number(g.id) === id);
                return { id, name: exec?.name || fromJob?.name || `Glazier #${id}` };
            }),
        [assignedIds, executives, fullOrderData]
    );

    const filteredExecutives = useMemo(() => {
        const q = glazierSearch.trim().toLowerCase();
        return q ? executives.filter((e) => (e.name || '').toLowerCase().includes(q)) : executives;
    }, [executives, glazierSearch]);

    // Address fallback logic (checking both job and lead details)
    const jobAddress = fullOrderData?.job_address || fullOrderData?.lead?.job_address || fullOrderData?.lead?.address || 'Address N/A';

    const lead = fullOrderData?.lead;
    const rawStatus = fullOrderData?.work_status || order.status;
    const st = workStatusPill(rawStatus);
    const progress = Number(fullOrderData?.progress ?? order.progress ?? 0) || 0;
    const valueNum = parseFloat(lead?.value);
    const displayName = loading ? 'Loading...' : (fullOrderData?.title || lead?.client_name || `Job #${order.id}`);

    return (
        <div className="ldv-page container-fluid px-3 py-3 px-md-4">
            {/* ---------------- Back ---------------- */}
            <button type="button" className="ldv-back" onClick={onBack}>
                <i className="bi bi-arrow-left"></i> Back to work orders
            </button>

            {/* ---------------- Hero ---------------- */}
            <div className="ldv-hero">
                <div className="ldv-hero-main">
                    <div className="ldv-avatar">{getInitials(lead?.client_name || fullOrderData?.title)}</div>

                    <div className="ldv-info">
                        <div className="ldv-title-row">
                            <h2 className="ldv-name">{displayName}</h2>
                            <span className="ldv-pill" style={{ color: st.color, backgroundColor: st.bg }}>
                                {st.label}
                            </span>
                        </div>

                        <div className="ldv-meta">
                            <span className="ldv-lead-no">{fullOrderData?.job_number || `#${order.id}`}</span>
                            {lead?.lead_number && (
                                <>
                                    <span className="ldv-dot">•</span>
                                    <span className="ldv-type">Lead {lead.lead_number}</span>
                                </>
                            )}
                            {!Number.isNaN(valueNum) && valueNum > 0 && (
                                <>
                                    <span className="ldv-dot">•</span>
                                    <span className="ldv-value">${valueNum.toLocaleString()}</span>
                                </>
                            )}
                        </div>

                        <div className="ldv-address">
                            <i className="bi bi-geo-alt-fill"></i>
                            <span className="text-truncate">{jobAddress}</span>
                        </div>

                        {(lead?.phone || lead?.email) && (
                            <div className="ldv-contact">
                                {lead?.phone && (
                                    <a href={`tel:${lead.phone}`}><i className="bi bi-telephone"></i>{lead.phone}</a>
                                )}
                                {lead?.email && (
                                    <a href={`mailto:${lead.email}`} className="text-truncate"><i className="bi bi-envelope"></i>{lead.email}</a>
                                )}
                            </div>
                        )}

                        {/* Progress */}
                        <div className="ldv-progress-row">
                            <div className="ldv-progress"><span style={{ width: `${progress}%`, backgroundColor: progress >= 100 ? '#198754' : BRAND_NAVY }} /></div>
                            <span className="ldv-progress-text">{progress}% complete</span>
                        </div>

                        {/* Assigned glaziers */}
                        <div className="ldv-glaziers">
                            {assignedGlaziers.length === 0 ? (
                                <span className="ldv-no-glazier">
                                    <i className="bi bi-exclamation-circle"></i> No glaziers assigned yet
                                </span>
                            ) : (
                                assignedGlaziers.map((g) => (
                                    <span key={g.id} className="ldv-gchip">
                                        <span className="ldv-gchip-av">{getInitials(g.name)}</span>
                                        <span className="text-truncate">{g.name}</span>
                                        <button
                                            type="button"
                                            className="ldv-gchip-x"
                                            onClick={() => handleToggleGlazier(g.id)}
                                            disabled={updating}
                                            title="Remove"
                                        >
                                            <i className="bi bi-x"></i>
                                        </button>
                                    </span>
                                ))
                            )}
                        </div>
                    </div>
                </div>

                {/* Actions */}
                <div className="ldv-actions">
                    <div className="ldv-actions-top">
                        {!loading && lead && (
                            <div className="ldv-comm">
                                <OrderCommunication
                                    phoneNumber={lead?.phone}
                                    clientName={lead?.client_name || 'Customer'}
                                />
                            </div>
                        )}

                        {/* Assign glaziers dropdown */}
                        <div className="ldv-assign-wrap" ref={dropdownRef}>
                            <button
                                type="button"
                                className="ldv-btn ghost ldv-assign-btn"
                                onClick={() => setShowDropdown(!showDropdown)}
                                disabled={updating}
                            >
                                <i className="bi bi-people"></i>
                                <span>Assign glaziers</span>
                                <em>{assignedIds.length}</em>
                                <i className={`bi bi-chevron-${showDropdown ? 'up' : 'down'} ldv-caret`}></i>
                            </button>

                            {showDropdown && (
                                <div className="ldv-menu">
                                    <div className="ldv-menu-head">
                                        <span>Select glaziers</span>
                                        {updating && <span className="spinner-border spinner-border-sm" style={{ color: BRAND_NAVY }}></span>}
                                    </div>

                                    {executives.length > 6 && (
                                        <div className="ldv-menu-search">
                                            <i className="bi bi-search"></i>
                                            <input
                                                type="text"
                                                placeholder="Search glazier"
                                                value={glazierSearch}
                                                onChange={(e) => setGlazierSearch(e.target.value)}
                                            />
                                        </div>
                                    )}

                                    <div className="ldv-menu-list">
                                        {executives.length === 0 ? (
                                            <div className="ldv-menu-empty">No glaziers found</div>
                                        ) : filteredExecutives.length === 0 ? (
                                            <div className="ldv-menu-empty">No match</div>
                                        ) : (
                                            filteredExecutives.map((exec) => {
                                                const isSelected = assignedIds.includes(Number(exec.id));
                                                return (
                                                    <button
                                                        type="button"
                                                        key={exec.id}
                                                        className={`ldv-menu-item ${isSelected ? 'selected' : ''}`}
                                                        onClick={() => handleToggleGlazier(exec.id)}
                                                    >
                                                        <span className="ldv-gchip-av">{getInitials(exec.name)}</span>
                                                        <span className="ldv-menu-name text-truncate">{exec.name}</span>
                                                        <span className="ldv-check">{isSelected && <i className="bi bi-check-lg"></i>}</span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>

                                    <div className="ldv-menu-foot">
                                        <span>{assignedIds.length} selected</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* ---------------- Tabs ---------------- */}
            <div className="ldv-tabs-wrap">
                <div className="ldv-tabs hide-scrollbar" ref={tabsRef}>
                    {TABS.map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            className={`ldv-tab ${activeTab === t.key ? 'active' : ''}`}
                            onClick={() => setActiveTab(t.key)}
                        >
                            <i className={`bi ${t.icon}`}></i>
                            <span>{t.key}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* ---------------- Active tab ---------------- */}
            <div className="ldv-content tab-content-container">
                {renderTabContent()}
            </div>

            <style>{`
                .ldv-page { background-color: #f8f9fa; }
                .hide-scrollbar { scrollbar-width: none; -ms-overflow-style: none; }
                .hide-scrollbar::-webkit-scrollbar { display: none; }

                /* ===== Back ===== */
                .ldv-back {
                    display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; margin-bottom: 10px;
                    border: 1.5px solid #e5e9f0; border-radius: 999px; background: #fff; color: #64748b;
                    font-size: .78rem; font-weight: 600; transition: background-color .15s ease, color .15s ease;
                }
                .ldv-back:hover { background: #f1f3f5; color: ${DARK_TEXT}; }

                /* ===== Hero ===== */
                .ldv-hero {
                    display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; flex-wrap: wrap;
                    padding: 18px 20px; background: #fff; border: 1px solid #eef1f5; border-radius: 18px;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }
                .ldv-hero-main { display: flex; align-items: flex-start; gap: 16px; min-width: 0; flex: 1 1 380px; }
                .ldv-avatar {
                    width: 56px; height: 56px; border-radius: 50%; flex-shrink: 0;
                    display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_NAVY}; color: #fff; font-weight: 700; font-size: 1.1rem; letter-spacing: .02em;
                    box-shadow: 0 0 0 4px ${BRAND_TINT};
                }
                .ldv-info { min-width: 0; flex: 1; }
                .ldv-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
                .ldv-name { margin: 0; font-size: 1.15rem; font-weight: 700; color: ${DARK_TEXT}; line-height: 1.2; word-break: break-word; }
                .ldv-pill {
                    display: inline-flex; align-items: center; padding: 3px 11px; border-radius: 999px;
                    font-size: .66rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
                }
                .ldv-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 4px; font-size: .78rem; color: #7b8794; }
                .ldv-lead-no { font-weight: 700; color: ${BRAND_NAVY}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
                .ldv-type { text-transform: uppercase; letter-spacing: .04em; font-size: .7rem; font-weight: 600; }
                .ldv-value { font-weight: 700; color: ${DARK_TEXT}; }
                .ldv-dot { color: #cbd5e1; }
                .ldv-address { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: .78rem; color: #64748b; min-width: 0; }
                .ldv-address i { color: #d52b1e; flex-shrink: 0; }
                .ldv-contact { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 16px; margin-top: 6px; min-width: 0; }
                .ldv-contact a { display: inline-flex; align-items: center; gap: 6px; font-size: .76rem; color: #64748b; text-decoration: none; min-width: 0; }
                .ldv-contact a:hover { color: ${BRAND_BLUE}; }
                .ldv-contact i { color: #b0b9c6; }

                .ldv-progress-row { display: flex; align-items: center; gap: 10px; margin-top: 10px; max-width: 360px; }
                .ldv-progress { flex: 1; height: 6px; border-radius: 6px; background: #eef1f5; overflow: hidden; }
                .ldv-progress > span { display: block; height: 100%; border-radius: 6px; transition: width .4s ease; }
                .ldv-progress-text { font-size: .7rem; font-weight: 600; color: #7b8794; white-space: nowrap; }

                .ldv-glaziers { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
                .ldv-no-glazier { display: inline-flex; align-items: center; gap: 6px; font-size: .74rem; color: #94a3b8; }
                .ldv-gchip {
                    display: inline-flex; align-items: center; gap: 6px; max-width: 200px; padding: 3px 6px 3px 4px; border-radius: 999px;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .72rem; font-weight: 700;
                }
                .ldv-gchip-av {
                    width: 22px; height: 22px; border-radius: 50%; flex-shrink: 0; font-size: .58rem; font-weight: 700;
                    display: inline-flex; align-items: center; justify-content: center; background: ${BRAND_NAVY}; color: #fff;
                }
                .ldv-gchip-x {
                    width: 18px; height: 18px; border: 0; border-radius: 50%; background: transparent; color: ${BRAND_NAVY};
                    display: inline-flex; align-items: center; justify-content: center; font-size: 1rem; padding: 0; flex-shrink: 0;
                }
                .ldv-gchip-x:hover:not(:disabled) { background: rgba(43,58,103,.15); }
                .ldv-gchip-x:disabled { opacity: .5; }

                /* ===== Actions ===== */
                .ldv-actions { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; flex-shrink: 0; }
                .ldv-actions-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
                .ldv-comm { display: flex; align-items: center; }
                .ldv-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 40px; padding: 0 16px;
                    border-radius: 14px; font-weight: 700; font-size: .8rem; white-space: nowrap;
                    transition: transform .1s ease, filter .15s ease, background-color .15s ease;
                }
                .ldv-btn:active { transform: scale(.98); }
                .ldv-btn.ghost { border: 1.5px solid #e5e9f0; background: #fff; color: ${DARK_TEXT}; }
                .ldv-btn.ghost:hover:not(:disabled) { background: #f6f8fb; }
                .ldv-btn:disabled { opacity: .6; }
                .ldv-assign-btn i:first-child { color: ${BRAND_BLUE}; font-size: .95rem; }
                .ldv-assign-btn em {
                    font-style: normal; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; font-size: .66rem; font-weight: 700;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; display: inline-flex; align-items: center; justify-content: center;
                }
                .ldv-caret { font-size: .65rem; color: #94a3b8; }

                /* ===== Assign dropdown ===== */
                .ldv-assign-wrap { position: relative; }
                .ldv-menu {
                    position: absolute; right: 0; top: calc(100% + 8px); width: 280px; z-index: 60; padding: 8px;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 16px; box-shadow: 0 14px 34px rgba(16,24,40,.18);
                    animation: ldv-pop .12s ease;
                }
                @keyframes ldv-pop { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
                .ldv-menu-head {
                    display: flex; align-items: center; justify-content: space-between; padding: 4px 8px 8px;
                    font-size: .64rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .ldv-menu-search {
                    display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 10px; margin-bottom: 6px;
                    background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 10px; color: #94a3b8;
                }
                .ldv-menu-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font-size: .8rem; color: ${DARK_TEXT}; }
                .ldv-menu-list { max-height: 240px; overflow-y: auto; }
                .ldv-menu-list::-webkit-scrollbar { width: 5px; }
                .ldv-menu-list::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
                .ldv-menu-item {
                    width: 100%; display: flex; align-items: center; gap: 10px; padding: 7px 8px; border: 0; border-radius: 10px;
                    background: transparent; text-align: left; transition: background-color .15s ease;
                }
                .ldv-menu-item:hover { background: #f6f8fb; }
                .ldv-menu-item.selected { background: ${BRAND_TINT}; }
                .ldv-menu-name { flex: 1; min-width: 0; font-size: .82rem; font-weight: 600; color: ${DARK_TEXT}; }
                .ldv-check {
                    width: 20px; height: 20px; border-radius: 6px; border: 1.5px solid #d5dbe4; flex-shrink: 0; font-size: .8rem;
                    display: inline-flex; align-items: center; justify-content: center; color: #fff; transition: all .15s ease;
                }
                .ldv-menu-item.selected .ldv-check { background: ${BRAND_NAVY}; border-color: ${BRAND_NAVY}; }
                .ldv-menu-empty { padding: 18px 8px; text-align: center; font-size: .78rem; color: #94a3b8; }
                .ldv-menu-foot {
                    display: flex; align-items: center; justify-content: space-between; margin-top: 6px; padding: 8px 8px 2px;
                    border-top: 1px solid #eef1f5; font-size: .72rem; color: #94a3b8;
                }

                /* ===== Tabs ===== */
                .ldv-tabs-wrap { margin: 14px 0; }
                .ldv-tabs {
                    display: flex; gap: 4px; padding: 3px; background: #eceff3; border-radius: 14px; overflow-x: auto; max-width: 100%;
                    width: fit-content;
                }
                .ldv-tab {
                    flex-shrink: 0; display: inline-flex; align-items: center; gap: 7px; border: 0; background: transparent; color: #6c757d;
                    padding: 8px 14px; border-radius: 11px; font-size: .78rem; font-weight: 600; white-space: nowrap; transition: all .15s ease;
                }
                .ldv-tab i { font-size: .85rem; }
                .ldv-tab:hover:not(.active) { color: ${DARK_TEXT}; }
                .ldv-tab.active { background: #fff; color: ${BRAND_NAVY}; box-shadow: 0 2px 8px rgba(16,24,40,.1); }

                .ldv-content { min-width: 0; }

                /* ===== Tablet ===== */
                @media (max-width: 991.98px) {
                    .ldv-actions { align-items: stretch; width: 100%; }
                    .ldv-actions-top { justify-content: flex-start; }
                    .ldv-menu { right: auto; left: 0; }
                }

                /* ===== Mobile ===== */
                @media (max-width: 767.98px) {
                    .ldv-page { padding-left: 10px !important; padding-right: 10px !important; }
                    .ldv-hero { padding: 14px; gap: 14px; border-radius: 16px; }
                    .ldv-hero-main { flex-basis: 100%; gap: 12px; }
                    .ldv-avatar { width: 46px; height: 46px; font-size: .95rem; }
                    .ldv-name { font-size: 1.05rem; }

                    .ldv-actions-top { flex-wrap: nowrap; }
                    .ldv-assign-wrap { flex: 1; min-width: 0; }
                    .ldv-assign-btn { width: 100%; padding: 0 12px; }
                    .ldv-assign-btn span { overflow: hidden; text-overflow: ellipsis; }
                    .ldv-menu { width: min(300px, calc(100vw - 40px)); }

                    .ldv-tabs-wrap { margin: 12px 0; }
                    .ldv-tabs { width: 100%; }
                    .ldv-tab { padding: 8px 12px; }
                }
            `}</style>
        </div>
    );
};

export default WorkOrderDetailView;