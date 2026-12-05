import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import api from '../../api/axios';

const calendarStyles = `
  /* Global Calendar Overrides */
  .fc .fc-toolbar { display: none; } 
  .fc .fc-view-harness { background: #ffffff; border-radius: 0 0 12px 12px; min-height: 550px; overflow-x: auto; }
  .fc-theme-standard td, .fc-theme-standard th { border: 1px solid #f8f9fa !important; }
  .fc .fc-col-header-cell { padding: 10px 0; background: #fff; font-weight: 700; color: #2b3a67; font-size: 12px; }

  /* Timeline Slot Styling - Height updated for proper vertical space */
  .fc .fc-timegrid-slot { height: 75px !important; border-bottom: 1px solid #f8f9fa !important; }
  .fc .fc-timegrid-slot-label { vertical-align: top; padding-top: 4px; color: #adb5bd; font-size: 10px; border: none !important; }
  .fc-timegrid-axis-cbox, .fc-timegrid-slot-axis { border: none !important; }

  /* Event Container Styling - Allow content overflow naturally */
  .fc-v-event, .fc-h-event, .fc-daygrid-event { 
    background: transparent !important; 
    border: none !important; 
    box-shadow: none !important;
    padding: 2px !important;
    cursor: pointer !important;
    overflow: visible !important;
  }

  .fc-timegrid-event-harness {
    overflow: visible !important;
  }

  .custom-event-card {
    border-radius: 8px;
    padding: 6px 8px;
    height: 100%;
    min-height: 65px;
    border-left: 4px solid;
    box-shadow: 0 2px 6px rgba(0,0,0,0.05);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    box-sizing: border-box;
    overflow: hidden;
  }

  .event-time-badge {
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
  }

  .event-footer {
    border-top: 1px solid rgba(0,0,0,0.05);
    padding-top: 3px;
    margin-top: auto;
  }

  @keyframes spin { 100% { transform:rotate(360deg); } }
  .spin-icon { animation: spin 1s linear infinite; }
  
  .refresh-btn { transition: all 0.2s ease; border: 1px solid #eee !important; width: 32px; height: 32px; }
  .refresh-btn:hover { background-color: #f8f9fa !important; transform: rotate(15deg); }

  .fc-scroller::-webkit-scrollbar { width: 4px; height: 4px; }
  .fc-scroller::-webkit-scrollbar-thumb { background: #e9ecef; border-radius: 10px; }

  @media (max-width: 576px) {
    .fc .fc-col-header-cell { font-size: 11px; }
    .fc .fc-timegrid-slot-label { font-size: 9px; }
    .fc-scroller { overflow-x: auto !important; }
  }
`;

const GlazierSchedule = () => {
    const navigate = useNavigate();
    const calendarRef = useRef(null);
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [currentTitle, setCurrentTitle] = useState('');
    const [viewType, setViewType] = useState('timeGridDay');

    const fetchAppointments = useCallback(async () => {
        try {
            setLoading(true);
            const response = await api.get('/glazier/appointments');
            const rawData = response.data.data || response.data || {}; 

            const rawList = Array.isArray(rawData) ? rawData : Object.values(rawData).flat();

            const formatted = rawList.map(item => {
                const lead = item.lead || {};
                const gjob = lead.gjob || item.gjob || {};
                
                const isActualJob = gjob.status === 'job' || item.type === 'job' || !!gjob.id;
                const jobId = isActualJob ? (gjob.id || item.job_id) : null;
                const leadId = item.lead_id || lead.id;

                // ----------------------------------------------------
                // Dynamic Glazier Extraction (Matching Admin Calendar)
                // ----------------------------------------------------
                const glazierNamesList = [];

                if (item.glazier?.name) {
                    glazierNamesList.push(item.glazier.name);
                } else if (item.glazier_name) {
                    glazierNamesList.push(item.glazier_name);
                }

                if (Array.isArray(gjob.glaziers) && gjob.glaziers.length > 0) {
                    gjob.glaziers.forEach(g => { if (g?.name) glazierNamesList.push(g.name); });
                }

                if (Array.isArray(lead.glaziers) && lead.glaziers.length > 0) {
                    lead.glaziers.forEach(g => { if (g?.name) glazierNamesList.push(g.name); });
                }

                if (gjob.glazier?.name) {
                    glazierNamesList.push(gjob.glazier.name);
                }

                if (lead.glazier?.name) {
                    glazierNamesList.push(lead.glazier.name);
                }

                if (item.tech_name) {
                    glazierNamesList.push(item.tech_name);
                }

                const uniqueGlaziers = [...new Set(glazierNamesList.filter(Boolean))];
                const glazierDisplay = uniqueGlaziers.length > 0 ? uniqueGlaziers.join(', ') : 'Unassigned';

                return {
                    id: item.id,
                    title: item.title || 'Untitled Event',
                    start: `${item.date}T${item.time}`,
                    end: item.end_time ? `${item.date}T${item.end_time}` : `${item.date}T${item.time}`,
                    extendedProps: {
                        type: item.type || 'appointment',
                        description: item.description,
                        client: lead.client_name || 'Walking Customer',
                        lead_number: lead.lead_number || 'N/A',
                        job_number: gjob.job_number || item.job_number || lead.lead_number || 'N/A',
                        icon: item.icon || (item.type === 'site_visit' ? 'bi-geo-alt' : 'bi-calendar-event'),
                        jobId: jobId,
                        leadId: leadId,
                        status: item.status,
                        glazier: glazierDisplay // 👈 Added glazier names here
                    }
                };
            });

            setEvents(formatted);
        } catch (error) {
            console.error("Fetch error:", error);
        } finally {
            setLoading(false);
        }
    }, []);

    const updateTitle = () => {
        if (calendarRef.current) {
            setCurrentTitle(calendarRef.current.getApi().view.title);
        }
    };

    useEffect(() => {
        fetchAppointments();
        setTimeout(updateTitle, 100);
    }, [fetchAppointments]);

    const handleNav = (action) => {
        const calendarApi = calendarRef.current.getApi();
        if (action === 'prev') calendarApi.prev();
        else if (action === 'next') calendarApi.next();
        else calendarApi.today();
        updateTitle();
    };

    const handleViewChange = (view) => {
        const calendarApi = calendarRef.current.getApi();
        calendarApi.changeView(view);
        setViewType(view);
        updateTitle();
    };

    const handleEventClick = (clickInfo) => {
        const { jobId, leadId } = clickInfo.event.extendedProps;

        if (jobId) {
            navigate(`/glazier/job-details/${jobId}`);
        } else if (leadId) {
            navigate(`/glazier/leads/${leadId}`);
        } else {
            console.warn("No Job ID or Lead ID associated with this event.");
        }
    };

    return (
        <div className="container-fluid px-2 px-md-3 pb-5" style={{ backgroundColor: '#f8f9fa', minHeight: '100vh' }}>
            <style>{calendarStyles}</style>

            {/* Top Page Title */}
            <div className="pt-3 pb-2 px-1">
                <h4 className="fw-bold m-0 text-dark fs-5 fs-md-4">My Schedule</h4>
                <p className="text-muted small m-0">Your assigned site visits and appointments</p>
            </div>

            {/* Calendar Outer Card */}
            <div className="card border-0 shadow-sm overflow-hidden" style={{ borderRadius: '12px' }}>
                
                {/* Custom Responsive Header Controls */}
                <div className="d-flex flex-column flex-sm-row justify-content-between align-items-center p-2 gap-2 border-bottom bg-white">
                    <div className="d-flex align-items-center justify-content-between w-100 w-sm-auto gap-1">
                        <div className="d-flex align-items-center gap-1">
                            <button className="btn btn-xs btn-outline-light text-dark border-0 p-1" onClick={() => handleNav('prev')}>
                                <i className="bi bi-chevron-left"></i>
                            </button>
                            <button className="btn btn-xs btn-outline-light text-dark border-0 p-1" onClick={() => handleNav('next')}>
                                <i className="bi bi-chevron-right"></i>
                            </button>
                            <button className="btn btn-sm fw-bold px-2 border-0 text-primary" onClick={() => handleNav('today')} style={{ fontSize: '12px' }}>
                                Today
                            </button>
                        </div>
                        
                        <span className="fw-bold text-dark d-sm-none text-end text-truncate" style={{ fontSize: '13px', maxWidth: '160px' }}>
                            {currentTitle}
                        </span>
                    </div>

                    <span className="fw-bold text-dark text-center d-none d-sm-block text-truncate" style={{ fontSize: '14px', flex: 1 }}>
                        {currentTitle}
                    </span>

                    <div className="d-flex align-items-center justify-content-between w-100 w-sm-auto gap-2">
                        <div className="btn-group bg-light p-1 rounded-2 flex-grow-1 flex-sm-grow-0">
                            {[
                                { label: 'Day', view: 'timeGridDay' },
                                { label: 'Week', view: 'timeGridWeek' },
                                { label: 'Month', view: 'dayGridMonth' },
                                { label: 'List', view: 'listWeek' }
                            ].map(({ label, view }) => (
                                <button 
                                    key={label}
                                    className={`btn btn-sm border-0 px-2 py-1 flex-fill ${viewType === view ? 'bg-white shadow-sm fw-bold text-dark' : 'text-muted'}`}
                                    style={{ fontSize: '11px' }}
                                    onClick={() => handleViewChange(view)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        <button onClick={fetchAppointments} disabled={loading} className="btn btn-sm bg-white refresh-btn rounded-circle d-flex align-items-center justify-content-center flex-shrink-0">
                            <i className={`bi bi-arrow-clockwise ${loading ? 'spin-icon text-primary' : 'text-muted'}`}></i>
                        </button>
                    </div>
                </div>

                {/* Calendar Body */}
                <FullCalendar
                    ref={calendarRef}
                    plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]}
                    initialView="timeGridDay"
                    headerToolbar={false}
                    events={events}
                    allDaySlot={false}
                    slotMinTime="08:00:00"
                    slotMaxTime="21:00:00"
                    slotDuration="00:30:00"
                    nowIndicator={true}
                    height="auto"
                    eventClick={handleEventClick}
                    eventContent={(info) => {
                        const { type, client, lead_number, job_number, description, icon, jobId, glazier } = info.event.extendedProps;
                        const isSiteVisit = type === 'site_visit';
                        
                        const themeColor = isSiteVisit ? '#2ecc71' : '#4facfe';
                        const bgColor = isSiteVisit ? '#f0fdf4' : '#f0f9ff';

                        return (
                            <div className="custom-event-card shadow-sm" 
                                 style={{ 
                                    borderColor: themeColor, 
                                    backgroundColor: bgColor,
                                    borderLeft: `5px solid ${themeColor}`
                                 }}>
                                
                                {/* Time & Icon */}
                                <div className="d-flex justify-content-between align-items-center mb-1">
                                    <span className="event-time-badge fw-bold" style={{ color: themeColor }}>
                                        {info.timeText}
                                    </span>
                                    <i className={`bi ${icon}`} style={{ color: themeColor, fontSize: '11px' }}></i>
                                </div>

                                {/* Title & Type */}
                                <div className="mb-1">
                                    <div className="fw-bold text-dark text-truncate" style={{ fontSize: '11px', lineHeight: '1.2' }}>
                                        {info.event.title}
                                    </div>
                                    <small className="text-uppercase fw-bold d-block text-truncate" style={{ fontSize: '8.5px', color: themeColor, opacity: 0.85, lineHeight: '1' }}>
                                        {type.replace('_', ' ')}
                                    </small>
                                </div>

                                {/* Description */}
                                {description && (
                                    <div className="text-muted text-truncate mb-1" style={{ fontSize: '9.5px', fontStyle: 'italic', lineHeight: '1.1' }}>
                                        {description}
                                    </div>
                                )}

                                {/* Footer Client, Glazier & ID */}
                                <div className="event-footer">
                                    <div className="text-truncate d-flex align-items-center mb-1" style={{ fontSize: '9.5px', color: '#444', lineHeight: '1.1' }}>
                                        <i className="bi bi-person-fill me-1 flex-shrink-0" style={{ fontSize: '9.5px' }}></i>
                                        <span className="text-truncate">{client}</span>
                                    </div>

                                    {/* 👈 Displaying Glaziers List Here */}
                                    <div className="text-truncate d-flex align-items-center mb-1 text-muted" style={{ fontSize: '9.5px', lineHeight: '1.1' }}>
                                        <i className="bi bi-people me-1 flex-shrink-0" style={{ fontSize: '9.5px' }}></i>
                                        <span className="text-truncate">{glazier}</span>
                                    </div>

                                    <div className="fw-bold d-flex align-items-center text-truncate" style={{ fontSize: '9.5px', color: themeColor, lineHeight: '1.1' }}>
                                        {jobId ? (
                                            <span className="text-truncate d-flex align-items-center">
                                                <i className="bi bi-briefcase me-1 flex-shrink-0"></i>
                                                <span className="text-truncate">{job_number}</span>
                                            </span>
                                        ) : (
                                            <span className="text-truncate d-flex align-items-center">
                                                <i className="bi bi-hash me-1 flex-shrink-0"></i>
                                                <span className="text-truncate">{lead_number}</span>
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    }}
                />
            </div>
        </div>
    );
};

export default GlazierSchedule;