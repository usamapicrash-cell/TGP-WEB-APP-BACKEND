import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import api from '../../api/axios';
import { notify } from '../../utils/notifier';
import { Spinner } from 'react-bootstrap';

// Tabs Components
import DetailsTab from './tab/DetailsTab';
import ChatTab from './tab/ChatTab';
import MediaTab from './tab/MediaTab';
import DrawingTab from '../admin/workorder/tab/DrawingTab'; // Added DrawingTab import
import PaymentsTab from './tab/PaymentsTab';
import POTab from './tab/POTab';
import SiteVisitsTab from './tab/SiteVisitsTab';
import ActivityTab from './tab/ActivityTab';
import History from './tab/History';

const JobDetails = () => {
    const location = useLocation();
    const [activeTab, setActiveTab] = useState(location.state?.activeTab || 'Details');
    
    useEffect(() => {
        if (location.state?.activeTab) {
            setActiveTab(location.state.activeTab);
        }
    }, [location.state]);

    const { id } = useParams();
    const navigate = useNavigate();
    const [job, setJob] = useState(null);
    const [loading, setLoading] = useState(true);

    // Added 'Drawing' in tabs list
    const tabs = ['Details', 'Chat', 'Media', 'Drawing', 'Payments', 'POs', 'Site Visits', 'Internal Notes', 'History'];

    const fetchJobDetails = useCallback(async () => {
        try {
            setLoading(true);
            const res = await api.get(`/jobs/${id}`);
            setJob(res.data.job || res.data);
        } catch (err) {
            notify.error("Could not load job details");
            console.error("Error fetching job details:", err);
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        fetchJobDetails();
    }, [fetchJobDetails]);

    const renderTabContent = () => {
        if (loading) return (
            <div className="text-center p-5">
                <Spinner animation="border" style={{ color: '#34497e' }} />
            </div>
        );
        if (!job) return <div className="text-center p-5">No data found.</div>;

        const commonProps = {
            leadId: job.lead?.id,
            lead: job.lead,
            leadValue: job.lead?.value || 0,
            orderId: id,
            onUpdate: fetchJobDetails
        };

        switch (activeTab) {
            case 'Details': return <DetailsTab order={job} onUpdate={fetchJobDetails} />;
            case 'Chat': return <ChatTab job={job} onUpdate={fetchJobDetails} />;
            case 'Media': return <MediaTab {...commonProps} />;
            case 'Drawing': return <DrawingTab {...commonProps} />; // Handled Drawing tab
            case 'Payments': return <PaymentsTab {...commonProps} />;
            case 'POs': return <POTab {...commonProps} />;
            case 'Site Visits': return <SiteVisitsTab {...commonProps} />;
            case 'Internal Notes': return <ActivityTab {...commonProps} />;
            case 'History': return <History {...commonProps} />;
            default: return <DetailsTab order={job} onUpdate={fetchJobDetails} />;
        }
    };

    return (
        <div className="p-3" style={{ backgroundColor: '#f8f9fa', minHeight: '100vh' }}>
            {/* Header Section */}
            <div className="d-flex align-items-center mb-3">
                <button className="btn btn-link text-dark p-0 me-3" onClick={() => navigate(-1)}>
                    <i className="bi bi-arrow-left fs-4"></i>
                </button>
                <div>
                    <h4 className="fw-bold mb-0">
                        {loading ? 'Loading...' : (job?.title || job?.lead?.client_name || 'Job Details')}
                    </h4>
                    <p className="text-muted small mb-0">
                        {job?.lead?.address || job?.lead?.job_address || 'Address N/A'} • {job?.job_number ? job.job_number.replace(/^JB-?/, '') : job?.lead?.order_no?.replace(/^JB-?/, '')}
                    </p>
                </div>
            </div>

            {/* Pill Navigation */}
            <div 
                className="d-flex p-2 mb-4 align-items-center" 
                style={{ 
                    borderRadius: '12px', 
                    gap: '4px', 
                    backgroundColor: 'rgb(245, 247, 249)', 
                    overflowX: 'auto', 
                    whiteSpace: 'nowrap',
                    scrollbarWidth: 'none', // For Firefox
                    msOverflowStyle: 'none'  // For IE/Edge
                }}
            >
                {tabs.map((tab) => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={`btn border-0 py-2 px-3 fw-semibold transition-all ${activeTab === tab ? 'shadow-sm text-primary' : 'text-muted'}`}
                        style={{
                            borderRadius: '8px',
                            fontSize: '0.85rem',
                            backgroundColor: activeTab === tab ? '#ffffff' : 'transparent',
                            minWidth: 'fit-content'
                        }}
                    >
                        {tab}
                    </button>
                ))}
            </div>

            {/* Dynamic Tab Content */}
            <div className="tab-content-container">
                {renderTabContent()}
            </div>
        </div>
    );
};

export default JobDetails;