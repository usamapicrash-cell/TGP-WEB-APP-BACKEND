import React, { useState, useEffect, useRef, useMemo } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import CreateGlazierModal from '../modal/CreateGlazierModal';
import ConvertToJobModal from '../modal/ConvertToJobModal';
import EditLeadModal from '../modal/EditLeadModal';

// Tabs
import DetailsTab from './tab/DetailsTab';
import QuoteTab from './tab/QuoteTab';
import MediaTab from '../workorder/tab/MediaTab';
import DrawingTab from '../workorder/tab/DrawingTab';
import PaymentsTab from '../workorder/tab/PaymentsTab';
import POTab from '../workorder/tab/POTab';
import SiteVisits from '../workorder/tab/SiteVisitsTab';
import ActivityTab from '../workorder/tab/ActivityTab';
import History from './tab/History';
import ChatTab from '../workorder/tab/ChatTab';
import OrderCommunication from '../OrderCommunication';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const RED = '#d52b1e';

// Tab key same rakhi hai (renderTabContent isi par chalta hai), sirf icon add kiya
const TABS = [
    { key: 'Details', icon: 'bi-person-lines-fill' },
    { key: 'Quote', icon: 'bi-receipt' },
    { key: 'Chat', icon: 'bi-chat-dots' },
    { key: 'Media', icon: 'bi-images' },
    { key: 'Drawing', icon: 'bi-vector-pen' },
    { key: 'POs', icon: 'bi-cart' },
    { key: 'Payments', icon: 'bi-cash-stack' },
    { key: 'SiteVisits', icon: 'bi-geo-alt' },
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

const statusPill = (status) => {
    switch ((status || 'lead').toLowerCase()) {
        case 'won': return { color: '#15803d', bg: '#dcfce7' };
        case 'quote': return { color: BRAND_NAVY, bg: BRAND_TINT };
        case 'lead': return { color: '#b45309', bg: '#fef3c7' };
        default: return { color: '#64748b', bg: '#f1f5f9' };
    }
};

const LeadDetailView = ({ lead, onBack, onJobCreated }) => {
    const [activeTab, setActiveTab] = useState('Details');
    const [executives, setExecutives] = useState([]);
    const [currentLead, setCurrentLead] = useState(lead);

    // Initial Assigned Glaziers array
    const getInitialGlaziers = (leadData) => {
        if (leadData?.gjob?.glaziers && leadData.gjob.glaziers.length > 0) {
            return leadData.gjob.glaziers.map(g => Number(g.id));
        }
        if (leadData?.gjob?.glazier_id) {
            return [Number(leadData.gjob.glazier_id)];
        }
        return [];
    };

    const [assignedIds, setAssignedIds] = useState(() => getInitialGlaziers(lead));
    const [updating, setUpdating] = useState(false);
    const [showDropdown, setShowDropdown] = useState(false);
    const [glazierSearch, setGlazierSearch] = useState('');
    const [glazierError, setGlazierError] = useState(false); // Convert to Job par glazier missing
    const dropdownRef = useRef(null);
    const tabsRef = useRef(null);

    const [showModal, setShowModal] = useState(false);
    const [showJobModal, setShowJobModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);

    useEffect(() => {
        setCurrentLead(lead);
        setAssignedIds(getInitialGlaziers(lead));
    }, [lead]);

    // Glazier assign ho jaye to error hata do
    useEffect(() => {
        if (assignedIds.length > 0) setGlazierError(false);
    }, [assignedIds]);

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

    const fetchLeadDetail = async () => {
        try {
            const res = await api.get(`/leads/${currentLead.id}`);
            setCurrentLead(res.data);
            setAssignedIds(getInitialGlaziers(res.data));
        } catch (err) {
            console.error("Error refreshing lead", err);
        }
    };

    const fetchGlaziers = () => {
        api.get('/users?role=glazier')
            .then(res => setExecutives(res.data))
            .catch(err => console.error("Error fetching glaziers", err));
    };

    useEffect(() => {
        fetchGlaziers();
    }, []);

    // Save Glaziers Assignment to Backend
    const saveAssignment = async (updatedIds) => {
        setAssignedIds(updatedIds);
        setUpdating(true);

        try {
            await api.patch(`/leads/${currentLead.id}/assign`, { glazier_ids: updatedIds });

            setCurrentLead(prev => ({
                ...prev,
                gjob: {
                    ...prev.gjob,
                    glaziers: executives.filter(ex => updatedIds.includes(Number(ex.id)))
                }
            }));

            notify.success("Assigned glaziers updated!");
        } catch (err) {
            console.error("Assignment Error:", err);
            notify.error("Assignment Failed");
        } finally {
            setUpdating(false);
        }
    };

    // Toggle single glazier on/off
    const handleToggleGlazier = (glazierId) => {
        const idNum = Number(glazierId);
        const newSelected = assignedIds.includes(idNum)
            ? assignedIds.filter(id => id !== idNum)
            : [...assignedIds, idNum];

        saveAssignment(newSelected);
    };

    // Kam az kam ek glazier assigned hona zaroori hai (Convert to Job + Log New Visit dono ke liye).
    // `action` error message me aata hai, e.g. "converting to a job". true = aage barh sakte hain.
    const ensureGlazierAssigned = (action = 'continuing') => {
        if (updating) {
            notify.error("Please wait while glazier assignment is being saved.");
            return false;
        }

        if (assignedIds.length === 0) {
            setGlazierError(true);
            setShowDropdown(true); // user ko seedha dropdown dikha do
            // Tab ke neeche se click hua ho to Assign Glaziers button ko view me le aao
            dropdownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            notify.error(`Please assign at least one glazier before ${action}.`);
            return false;
        }

        return true;
    };

    // Convert to Job
    const handleConvertClick = () => {
        if (!ensureGlazierAssigned('converting to a job')) return;
        setShowJobModal(true);
    };

    const renderTabContent = () => {
        if (!currentLead) return null;
        const contractValue = currentLead.value || 0;
        const props = {
            leadId: currentLead.id,
            lead: currentLead,
            leadValue: contractValue,
            orderId: currentLead.gjob?.id,
            ensureGlazierAssigned,
            onUpdate: () => setCurrentLead(prev => ({ ...prev }))
        };

        switch (activeTab) {
            case 'Details': return <DetailsTab {...props} />;
            case 'Quote': return <QuoteTab {...props} />;
            case 'Chat': return <ChatTab {...props} />;
            case 'Media': return <MediaTab {...props} />;
            case 'Drawing': return <DrawingTab {...props} />;
            case 'Payments': return <PaymentsTab {...props} />;
            case 'POs': return <POTab {...props} />;
            case 'SiteVisits': return <SiteVisits {...props} />;
            case 'Internal Notes': return <ActivityTab {...props} />;
            case 'History': return <History {...props} />;
            default: return <DetailsTab {...props} />;
        }
    };

    // Assigned glaziers ke naam (executives load na hon to lead ke gjob se fallback)
    const assignedGlaziers = useMemo(
        () =>
            assignedIds.map((id) => {
                const exec = executives.find((e) => Number(e.id) === id);
                const fromJob = currentLead?.gjob?.glaziers?.find((g) => Number(g.id) === id);
                return { id, name: exec?.name || fromJob?.name || `Glazier #${id}` };
            }),
        [assignedIds, executives, currentLead]
    );

    const filteredExecutives = useMemo(() => {
        const q = glazierSearch.trim().toLowerCase();
        return q ? executives.filter((e) => (e.name || '').toLowerCase().includes(q)) : executives;
    }, [executives, glazierSearch]);

    if (!currentLead) return null;

    const st = statusPill(currentLead.status);
    const valueNum = parseFloat(currentLead.value);

    return (
        <div className="ldv-page container-fluid px-0 py-0 px-md-0">
            {/* ---------------- Back ---------------- */}
            <button type="button" className="ldv-back" onClick={onBack}>
                <i className="bi bi-arrow-left"></i> Back to leads
            </button>

            {/* ---------------- Hero ---------------- */}
            <div className="ldv-hero">
                <div className="ldv-hero-main">
                    <div className="ldv-avatar">{getInitials(currentLead.client_name)}</div>

                    <div className="ldv-info">
                        <div className="ldv-title-row">
                            <h2 className="ldv-name">{currentLead.client_name}</h2>
                            <span className="ldv-pill" style={{ color: st.color, backgroundColor: st.bg }}>
                                {currentLead.status || 'lead'}
                            </span>
                        </div>

                        <div className="ldv-meta">
                            <span className="ldv-lead-no">{currentLead.lead_number}</span>
                            <span className="ldv-dot">•</span>
                            <span className="ldv-type">{currentLead.lead_type?.name || 'Residential'}</span>
                            {!Number.isNaN(valueNum) && valueNum > 0 && (
                                <>
                                    <span className="ldv-dot">•</span>
                                    <span className="ldv-value">${valueNum.toLocaleString()}</span>
                                </>
                            )}
                        </div>

                        {(currentLead.phone || currentLead.email) && (
                            <div className="ldv-contact">
                                {currentLead.phone && (
                                    <a href={`tel:${currentLead.phone}`}><i className="bi bi-telephone"></i>{currentLead.phone}</a>
                                )}
                                {currentLead.email && (
                                    <a href={`mailto:${currentLead.email}`} className="text-truncate"><i className="bi bi-envelope"></i>{currentLead.email}</a>
                                )}
                            </div>
                        )}

                        {/* Assigned glaziers */}
                        <div className="ldv-glaziers">
                            {assignedGlaziers.length === 0 ? (
                                <span className={`ldv-no-glazier ${glazierError ? 'error' : ''}`}>
                                    <i className="bi bi-exclamation-circle"></i>
                                    {glazierError
                                        ? 'Assign at least one glazier to convert this lead to a job'
                                        : 'No glaziers assigned yet'}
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
                        <div className="ldv-comm">
                            <OrderCommunication
                                phoneNumber={currentLead?.phone}
                                clientName={currentLead?.client_name || 'Customer'}
                            />
                        </div>

                        {/* Assign glaziers dropdown */}
                        <div className="ldv-assign-wrap" ref={dropdownRef}>
                            <button
                                key={glazierError ? 'assign-error' : 'assign-normal'} /* error par shake dobara chale */
                                type="button"
                                className={`ldv-btn ghost ldv-assign-btn ${glazierError ? 'error' : ''}`}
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
                                        <button type="button" onClick={() => { setShowModal(true); setShowDropdown(false); }}>
                                            <i className="bi bi-plus-lg"></i> New glazier
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="ldv-actions-bottom">
                        <button type="button" className="ldv-btn ghost" onClick={() => setShowEditModal(true)}>
                            <i className="bi bi-pencil-square"></i> Edit
                        </button>
                        {/* Convert Button (glazier validation ke sath) */}
                        <button type="button" className="ldv-btn primary" onClick={handleConvertClick}>
                            <i className="bi bi-briefcase"></i> Convert to job
                        </button>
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

            {/* ---------------- Modals ---------------- */}
            <ConvertToJobModal
                show={showJobModal}
                onClose={() => setShowJobModal(false)}
                lead={currentLead}
                onSuccess={onJobCreated}
            />

            <CreateGlazierModal
                show={showModal}
                onClose={() => setShowModal(false)}
                onGlazierCreated={fetchGlaziers}
            />

            <EditLeadModal
                show={showEditModal}
                onClose={() => setShowEditModal(false)}
                lead={currentLead}
                onLeadUpdated={fetchLeadDetail}
            />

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
                .ldv-name { margin: 0; font-size: 1.15rem; font-weight: 700; color: ${DARK_TEXT}; line-height: 1.2; }
                .ldv-pill {
                    display: inline-flex; align-items: center; padding: 3px 11px; border-radius: 999px;
                    font-size: .66rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
                }
                .ldv-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 4px; font-size: .78rem; color: #7b8794; }
                .ldv-lead-no { font-weight: 700; color: ${BRAND_NAVY}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
                .ldv-type { text-transform: uppercase; letter-spacing: .04em; font-size: .7rem; font-weight: 600; }
                .ldv-value { font-weight: 700; color: ${DARK_TEXT}; }
                .ldv-dot { color: #cbd5e1; }
                .ldv-contact { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 16px; margin-top: 6px; min-width: 0; }
                .ldv-contact a { display: inline-flex; align-items: center; gap: 6px; font-size: .76rem; color: #64748b; text-decoration: none; min-width: 0; }
                .ldv-contact a:hover { color: ${BRAND_BLUE}; }
                .ldv-contact i { color: #b0b9c6; }

                .ldv-glaziers { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
                .ldv-no-glazier { display: inline-flex; align-items: center; gap: 6px; font-size: .74rem; color: #94a3b8; }
                .ldv-no-glazier.error { color: ${RED}; font-weight: 600; }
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
                .ldv-actions-top, .ldv-actions-bottom { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
                .ldv-comm { display: flex; align-items: center; }
                .ldv-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 40px; padding: 0 16px;
                    border-radius: 14px; font-weight: 700; font-size: .8rem; white-space: nowrap;
                    transition: transform .1s ease, filter .15s ease, background-color .15s ease;
                }
                .ldv-btn:active { transform: scale(.98); }
                .ldv-btn.primary { border: 0; background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 6px 14px rgba(16,24,40,.14); }
                .ldv-btn.primary:hover { filter: brightness(1.1); }
                .ldv-btn.ghost { border: 1.5px solid #e5e9f0; background: #fff; color: ${DARK_TEXT}; }
                .ldv-btn.ghost:hover:not(:disabled) { background: #f6f8fb; }
                .ldv-btn:disabled { opacity: .6; }
                .ldv-assign-btn i:first-child { color: ${BRAND_BLUE}; font-size: .95rem; }
                .ldv-assign-btn em {
                    font-style: normal; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; font-size: .66rem; font-weight: 700;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; display: inline-flex; align-items: center; justify-content: center;
                }
                .ldv-caret { font-size: .65rem; color: #94a3b8; }
                .ldv-assign-btn.error { border-color: ${RED}; color: ${RED}; box-shadow: 0 0 0 3px rgba(213,43,30,.14); animation: ldv-shake .4s ease; }
                .ldv-assign-btn.error i:first-child { color: ${RED}; }
                @keyframes ldv-shake { 0%,100% { transform: translateX(0); } 20%,60% { transform: translateX(-4px); } 40%,80% { transform: translateX(4px); } }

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
                .ldv-menu-foot button {
                    border: 0; background: ${BRAND_TINT}; color: ${BRAND_NAVY}; font-size: .72rem; font-weight: 700;
                    padding: 5px 12px; border-radius: 999px;
                }
                .ldv-menu-foot button:hover { filter: brightness(.95); }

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
                    .ldv-actions-top, .ldv-actions-bottom { justify-content: flex-start; }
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
                    .ldv-actions-bottom { display: grid; grid-template-columns: 1fr 1fr; }
                    .ldv-menu { width: min(300px, calc(100vw - 40px)); }

                    .ldv-tabs-wrap { margin: 12px 0; }
                    .ldv-tabs { width: 100%; }
                    .ldv-tab { padding: 8px 12px; }
                }
            `}</style>
        </div>
    );
};

export default LeadDetailView;