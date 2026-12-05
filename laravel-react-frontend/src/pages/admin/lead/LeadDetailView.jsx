import React, { useState, useEffect, useRef } from 'react';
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
    const [glazierError, setGlazierError] = useState(false); // Convert to Job par glazier missing
    const dropdownRef = useRef(null);

    const [showModal, setShowModal] = useState(false);
    const [showJobModal, setShowJobModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);

    const tabs = ['Details', 'Quote', 'Chat', 'Media', 'Drawing', 'POs', 'Payments', 'SiteVisits', 'Internal Notes', 'History'];

    useEffect(() => {
        setCurrentLead(lead);
        setAssignedIds(getInitialGlaziers(lead));
    }, [lead]);

    // Glazier assign ho jaye to error hata do
    useEffect(() => {
        if (assignedIds.length > 0) setGlazierError(false);
    }, [assignedIds]);

    // Outside click to close dropdown menu
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setShowDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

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

    return (
        <div className="p-3 p-md-4">
            <style>
                {`
                    .glazier-chip {
                        background-color: #eff6ff;
                        color: #1e40af;
                        border: 1px solid #bfdbfe;
                        border-radius: 20px;
                        padding: 4px 10px;
                        font-size: 12px;
                        font-weight: 600;
                        display: inline-flex;
                        align-items: center;
                        gap: 6px;
                    }
                    .glazier-chip-remove {
                        cursor: pointer;
                        color: #3b82f6;
                        border-radius: 50%;
                        display: inline-flex;
                        align-items: center;
                        justify-content: center;
                    }
                    .glazier-chip-remove:hover {
                        color: #1d4ed8;
                        background-color: #dbeafe;
                    }
                    .glazier-dropdown-menu {
                        position: absolute;
                        right: 0;
                        top: 110%;
                        width: 250px;
                        max-height: 280px;
                        overflow-y: auto;
                        background: #ffffff;
                        border-radius: 12px;
                        box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
                        border: 1px solid #e2e8f0;
                        z-index: 100;
                        padding: 8px;
                    }
                    .glazier-item {
                        padding: 8px 12px;
                        border-radius: 8px;
                        cursor: pointer;
                        transition: background-color 0.15s ease;
                        display: flex;
                        align-items: center;
                        justify-content: space-between;
                    }
                    .glazier-item:hover {
                        background-color: #f8fafc;
                    }
                    .assign-btn-error {
                        border-color: #dc3545 !important;
                        color: #dc3545 !important;
                        box-shadow: 0 0 0 3px rgba(220, 53, 69, 0.15) !important;
                        animation: assign-shake 0.4s ease;
                    }
                    @keyframes assign-shake {
                        0%, 100% { transform: translateX(0); }
                        20%, 60% { transform: translateX(-4px); }
                        40%, 80% { transform: translateX(4px); }
                    }
                    .nav-pill-btn {
                        border-radius: 8px;
                        font-size: 0.85rem;
                        font-weight: 500;
                        color: #64748b;
                        transition: all 0.2s ease;
                        background: transparent;
                    }
                    .nav-pill-btn.active {
                        background-color: #ffffff !important;
                        color: #34497e !important;
                        box-shadow: 0 1px 3px rgba(0,0,0,0.08) !important;
                        font-weight: 600;
                    }
                    .no-scrollbar::-webkit-scrollbar { display: none; }
                    .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
                    .btn-convert-job {
                        background-color: #34497e !important;
                        border: none !important;
                        border-radius: 8px !important;
                        height: 38px !important;
                        font-size: 13px !important;
                        font-weight: 600 !important;
                    }
                    .btn-convert-job:hover { background-color: #283863 !important; }
                    .back-link { color: #64748b; font-size: 13px; }
                    .back-link:hover { color: #1e293b; }
                `}
            </style>

            {/* Header Section */}
            <div className="mb-4">
                <div className="mb-2">
                    <button 
                        className="btn btn-link text-decoration-none p-0 back-link fw-medium d-inline-flex align-items-center" 
                        onClick={onBack}
                    >
                        <i className="bi bi-arrow-left me-1"></i> Back to Leads
                    </button>
                </div>

                <div className="d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-3">
                    
                    {/* Left Info Area */}
                    <div className="d-flex flex-column gap-1">
                        <div className="d-flex align-items-center flex-wrap gap-2">
                            <h2 className="fw-bold text-dark mb-0 fs-5">{currentLead.client_name}</h2>
                            <span className="badge bg-success-subtle text-success px-2.5 py-1 rounded-pill small fw-semibold">
                                {currentLead.status?.toUpperCase() || 'LEAD'}
                            </span>
                        </div>

                        {/* Selected Glaziers Badges List */}
                        <div className="d-flex align-items-center flex-wrap gap-1.5 mt-1">
                            {assignedIds.length === 0 ? (
                                <span
                                    className={`small italic ${glazierError ? 'text-danger fw-semibold' : 'text-muted'}`}
                                    style={{ fontSize: '12px' }}
                                >
                                    <i className="bi bi-exclamation-circle me-1"></i>
                                    {glazierError
                                        ? 'At least one glazier must be assigned to convert this lead to a job'
                                        : 'No glaziers assigned yet'}
                                </span>
                            ) : (
                                assignedIds.map(id => {
                                    const exec = executives.find(e => Number(e.id) === id);
                                    if (!exec) return null;
                                    return (
                                        <span key={id} className="glazier-chip me-2">
                                            <i className="bi bi-person-fill text-primary"></i>
                                            {exec.name}
                                            <i 
                                                className="bi bi-x glazier-chip-remove fs-6" 
                                                onClick={() => handleToggleGlazier(id)}
                                                title="Remove"
                                            ></i>
                                        </span>
                                    );
                                })
                            )}
                        </div>

                        <div className="text-muted small d-flex align-items-center gap-2 mt-1">
                            <span className="fw-semibold text-dark">{currentLead.lead_number}</span>
                            <span>•</span>
                            <span className="text-uppercase tracking-wide">{currentLead.lead_type?.name || 'RESIDENTIAL'}</span>
                        </div>
                    </div>

                    {/* Right Side Actions & Assign Button */}
                    <div className="d-flex align-items-center flex-wrap gap-2 gap-sm-3 mt-1 mt-lg-0">
                        {currentLead && (
                            <div className="d-flex align-items-center me-1">
                                <OrderCommunication 
                                    phoneNumber={currentLead?.phone} 
                                    clientName={currentLead?.client_name || 'Customer'} 
                                />
                            </div>
                        )}

                        {/* Modern Glazier Assign Dropdown */}
                        <div className="position-relative" ref={dropdownRef}>
                            <button
                                key={glazierError ? 'assign-error' : 'assign-normal'} /* error par shake animation dobara chale */
                                className={`btn btn-white border px-3 d-flex align-items-center gap-2 shadow-sm ${glazierError ? 'assign-btn-error' : ''}`}
                                style={{ height: '38px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, color: '#334155' }}
                                onClick={() => setShowDropdown(!showDropdown)}
                                disabled={updating}
                            >
                                <i className={`bi bi-people fs-6 ${glazierError ? 'text-danger' : 'text-primary'}`}></i>
                                <span>Assign Glaziers ({assignedIds.length})</span>
                                <i className={`bi bi-chevron-${showDropdown ? 'up' : 'down'} ms-1 text-muted small`}></i>
                            </button>

                            {showDropdown && (
                                <div className="glazier-dropdown-menu">
                                    <div className="px-2 py-1 mb-1 border-bottom d-flex justify-content-between align-items-center">
                                        <span className="fw-bold text-dark small" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>
                                            SELECT GLAZIERS
                                        </span>
                                        {updating && (
                                            <div className="spinner-border spinner-border-sm text-primary" role="status"></div>
                                        )}
                                    </div>

                                    {executives.length === 0 ? (
                                        <div className="text-center p-3 text-muted small">No glaziers found</div>
                                    ) : (
                                        executives.map(exec => {
                                            const isSelected = assignedIds.includes(Number(exec.id));
                                            return (
                                                <div 
                                                    key={exec.id} 
                                                    className="glazier-item"
                                                    onClick={() => handleToggleGlazier(exec.id)}
                                                >
                                                    <span className="small fw-medium text-dark">{exec.name}</span>
                                                    <input 
                                                        type="checkbox" 
                                                        className="form-check-input ms-2 cursor-pointer"
                                                        checked={isSelected}
                                                        onChange={() => {}} // handled by div click
                                                    />
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Edit Button */}
                        <button 
                            onClick={() => setShowEditModal(true)} 
                            className="btn btn-outline-secondary px-3 shadow-sm text-nowrap d-inline-flex align-items-center justify-content-center"
                            style={{ borderRadius: '8px', height: '38px', fontSize: '13px', fontWeight: 600 }}
                        >
                            <i className="bi bi-pencil-square me-2"></i> Edit
                        </button>

                        {/* Convert Button (glazier validation ke sath) */}
                        <button 
                            onClick={handleConvertClick} 
                            className="btn btn-primary btn-convert-job px-3 shadow-sm text-nowrap d-inline-flex align-items-center justify-content-center" 
                        >
                            <i className="bi bi-briefcase me-2"></i> Convert to Job
                        </button>
                    </div>

                </div>
            </div>

            {/* Navigation Tabs Bar */}
            <div className="d-flex p-1 mb-4 align-items-center rounded-3" style={{ backgroundColor: 'rgb(245, 247, 249)' }}>
                <div className="d-flex align-items-center gap-1 overflow-x-auto no-scrollbar py-1 px-1 w-100">
                    {tabs.map((tab) => (
                        <button
                            key={tab}
                            onClick={() => setActiveTab(tab)}
                            className={`btn border-0 py-2 px-3 nav-pill-btn text-nowrap ${activeTab === tab ? 'active' : ''}`}
                        >
                            {tab}
                        </button>
                    ))}
                </div>
            </div>

            {/* Active Tab Panel */}
            <div className="tab-content-container">
                {renderTabContent()}
            </div>

            {/* Modals */}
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
        </div>
    );
};

export default LeadDetailView;