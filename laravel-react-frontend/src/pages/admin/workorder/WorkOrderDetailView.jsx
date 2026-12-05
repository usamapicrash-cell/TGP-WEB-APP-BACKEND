import React, { useState, useEffect, useCallback, useRef } from 'react';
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

const WorkOrderDetailView = ({ order, onBack }) => {
    const [activeTab, setActiveTab] = useState('Details');
    const [fullOrderData, setFullOrderData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [executives, setExecutives] = useState([]);
    const [assignedIds, setAssignedIds] = useState([]);
    const [updating, setUpdating] = useState(false);
    const [showDropdown, setShowDropdown] = useState(false);
    const dropdownRef = useRef(null);

    const tabs = ['Details', 'Chat', 'Media', 'Drawing', 'POs', 'Payments', 'Site Visits', 'Internal Notes', 'History'];

    const fetchGlaziers = () => {
        api.get('/users?role=glazier')
            .then(res => setExecutives(res.data))
            .catch(err => console.error("Error fetching glaziers", err));
    };

    useEffect(() => {
        fetchGlaziers();
    }, []);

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
            console.log(jobData);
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
        if (loading) return <div className="text-center p-5"><div className="spinner-border text-primary"></div></div>;
        if (!fullOrderData) return <div className="text-center p-5">No data found.</div>;
        const contractValue = fullOrderData.lead?.value || 0;

        const commonProps = { 
            leadId: fullOrderData.lead?.id, 
            lead: fullOrderData.lead,
            job: fullOrderData, // 👈 Yeh add kar dein taake glaziers direct access ho saken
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

    // Address fallback logic (checking both job and lead details)
    const jobAddress = fullOrderData?.job_address || fullOrderData?.lead?.job_address || fullOrderData?.lead?.address || 'Address N/A';

    return (
        <div className="p-2 p-md-3">
            <style>
                {`
                    .glazier-chip {
                        background-color: #eff6ff;
                        color: #1e40af;
                        border: 1px solid #bfdbfe;
                        border-radius: 20px;
                        padding: 3px 8px;
                        font-size: 11px;
                        font-weight: 600;
                        display: inline-flex;
                        align-items: center;
                        gap: 5px;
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
                        left: 0;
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
                `}
            </style>

            {/* Header */}
            <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-3 mb-3">
                
                {/* Left: Back Button & Title */}
                <div className="d-flex align-items-start align-items-sm-center">
                    <button className="btn btn-link text-dark p-0 me-3 mt-1 mt-sm-0" onClick={onBack}>
                        <i className="bi bi-arrow-left fs-4"></i>
                    </button>
                    <div>
                        <div className="d-flex flex-wrap align-items-center gap-2">
                            <h4 className="fw-bold mb-0 text-break">
                                {loading ? 'Loading...' : (fullOrderData?.title || fullOrderData?.lead?.client_name)}
                            </h4>
                            <span className={`badge rounded-pill fw-normal ${
                                (fullOrderData?.work_status || order.status) === 'completed' ? 'bg-success-subtle text-success border border-success-subtle' :
                                (fullOrderData?.work_status || order.status) === 'in_progress' ? 'bg-primary-subtle text-primary border border-primary-subtle' :
                                'bg-warning-subtle text-warning border border-warning-subtle'
                            }`} style={{ fontSize: '0.75rem', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
                                <i className="bi bi-circle-fill me-1" style={{ fontSize: '0.45rem' }}></i>
                                {fullOrderData?.work_status || order.status}
                            </span>
                        </div>

                        {/* Address & ID */}
                        <p className="text-muted small mb-1 mt-1 text-break">
                            <i className="bi bi-geo-alt-fill text-danger me-1"></i> {jobAddress} - ID: {fullOrderData?.job_number || order.id}
                        </p>

                    </div>
                </div>

                {/* Right: Assign Dropdown & Communication Icons */}
                <div className="d-flex align-items-center gap-2 ms-auto ms-sm-0 align-self-end align-self-sm-center">
                    
                    {/* Modern Assign Dropdown */}
                    <div className="position-relative" ref={dropdownRef}>
                        <button
                            className="btn btn-white border px-3 d-flex align-items-center gap-2 shadow-sm bg-white"
                            style={{ height: '38px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, color: '#334155' }}
                            onClick={() => setShowDropdown(!showDropdown)}
                            disabled={updating}
                        >
                            <i className="bi bi-people text-primary fs-6"></i>
                            <span>Assign ({assignedIds.length})</span>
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
                                                    onChange={() => {}}
                                                />
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        )}
                    </div>

                    {!loading && fullOrderData && (
                        <OrderCommunication 
                            phoneNumber={fullOrderData?.lead?.phone} 
                            clientName={fullOrderData?.lead?.client_name || 'Customer'} 
                        />
                    )}
                </div>
            </div>

            {/* Pill Navigation */}
            <div 
                className="d-flex p-1 p-md-2 mb-4 align-items-center hide-scrollbar" 
                style={{ 
                    borderRadius: '12px', 
                    gap: '4px', 
                    backgroundColor: 'rgb(245, 247, 249)', 
                    overflowX: 'auto', 
                    whiteSpace: 'nowrap',
                    scrollbarWidth: 'none',
                    msOverflowStyle: 'none'
                }}
            >
                {tabs.map((tab) => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={`btn border-0 py-2 px-3 small fw-semibold ${activeTab === tab ? 'shadow-sm' : 'text-muted'}`}
                        style={{
                            borderRadius: '8px',
                            fontSize: '0.85rem',
                            backgroundColor: activeTab === tab ? '#ffffff' : 'transparent',
                            color: activeTab === tab ? 'var(--primary-blue, #0d6efd)' : '#6c757d',
                            minWidth: 'fit-content',
                            transition: 'all 0.2s ease-in-out'
                        }}
                    >
                        {tab}
                    </button>
                ))}
            </div>

            {/* Dynamic Content */}
            <div className="tab-content-container">
                {renderTabContent()}
            </div>
        </div>
    );
};

export default WorkOrderDetailView;