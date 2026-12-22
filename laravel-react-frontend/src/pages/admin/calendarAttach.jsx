import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import ScheduleJobModal from './modal/ScheduleJobModal';
import api from '../../api/axios';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#2b3a67';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const GREEN = '#2ca01c';
const AMBER = '#ed6a10';
const RED = '#d52b1e';

const TIMEZONE = 'America/Los_Angeles';

// Oregon (Pacific) ka current date/time, browser ke timezone se koi farq nahi parta. PST/PDT auto.
const getPacificNow = () => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: TIMEZONE,
        hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(new Date());
    const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${v.year}-${v.month}-${v.day}T${v.hour}:${v.minute}:${v.second}`;
};

const VIEWS = [
    { label: 'Day', view: 'timeGridDay' },
    { label: 'Week', view: 'timeGridWeek' },
    { label: 'Month', view: 'dayGridMonth' },
    { label: 'List', view: 'listWeek' },
];

// Event ka rang: completed = green, unassigned = amber, baqi = navy
const eventTheme = (props) => {
    if (props.status === 'completed') return { color: GREEN, bg: '#e8f6e6' };
    if (props.glazier === 'Unassigned') return { color: AMBER, bg: '#fff3e0' };
    return { color: BRAND_NAVY, bg: '#eef2fa' };
};

// Scroll start: Oregon ke abhi se 1 ghanta pehle (8am se pehle nahi)
const getScrollTime = () => {
    const h = Math.max(8, Number(getPacificNow().slice(11, 13)) - 1);
    return `${String(Math.min(h, 18)).padStart(2, '0')}:00:00`;
};

const AdminCalendar = ({ isCompact = false }) => {
    const navigate = useNavigate();
    const calendarRef = useRef(null);
    const [showModal, setShowModal] = useState(false);
    const isMobileInitial = typeof window !== 'undefined' && window.innerWidth < 768;
    const [viewType, setViewType] = useState(isMobileInitial ? 'timeGridDay' : 'timeGridWeek');
    const [currentDateTitle, setCurrentDateTitle] = useState('');
    const [range, setRange] = useState(null); // { start, end } — abhi dikhne wali range
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(false);
    const scrollTime = useMemo(getScrollTime, []);
    const rootRef = useRef(null);

    // Compact (embed) mode: agar container hi tang hai to Week ki jagah Day view se shuru karo
    useEffect(() => {
        if (!isCompact || !rootRef.current) return;
        const width = rootRef.current.offsetWidth;
        const cal = calendarRef.current?.getApi();
        if (width && width < 640 && cal && cal.view.type === 'timeGridWeek') {
            cal.changeView('timeGridDay');
        }
    }, [isCompact]);

    const fetchAllVisits = useCallback(async () => {
        try {
            setLoading(true);
            setFetchError(false);
            const response = await api.get('/appointments');
            const mappedEvents = response.data.map((visit) => {
                // Extract lead and job objects from API response
                const lead = visit.lead || {};
                const gjob = lead.gjob || visit.gjob || {};

                // Strictly check if the status is 'job'
                const isActualJob = gjob.status === 'job';

                const jobId = isActualJob ? gjob.id : null;
                const leadId = visit.lead_id || lead.id;

                // ----------------------------------------------------
                // Dynamic Extraction: Saare Glaziers Collect Karein
                // ----------------------------------------------------
                const glazierNamesList = [];

                // 1. Visit Level Direct Glazier
                if (visit.glazier?.name) {
                    glazierNamesList.push(visit.glazier.name);
                } else if (visit.glazier_name) {
                    glazierNamesList.push(visit.glazier_name);
                }

                // 2. Job Many-To-Many Glaziers Array (gjob.glaziers)
                if (Array.isArray(gjob.glaziers) && gjob.glaziers.length > 0) {
                    gjob.glaziers.forEach((g) => {
                        if (g?.name) glazierNamesList.push(g.name);
                    });
                }

                // 3. Lead Many-To-Many Glaziers Array (lead.glaziers)
                if (Array.isArray(lead.glaziers) && lead.glaziers.length > 0) {
                    lead.glaziers.forEach((g) => {
                        if (g?.name) glazierNamesList.push(g.name);
                    });
                }

                // 4. Single Job Glazier Object
                if (gjob.glazier?.name) {
                    glazierNamesList.push(gjob.glazier.name);
                }

                // 5. Single Lead Glazier Object
                if (lead.glazier?.name) {
                    glazierNamesList.push(lead.glazier.name);
                }

                // 6. Fallback tech_name
                if (visit.tech_name) {
                    glazierNamesList.push(visit.tech_name);
                }

                // Remove duplicate names
                const uniqueGlaziers = [...new Set(glazierNamesList.filter(Boolean))];

                // Formatted Comma Separated String
                const glazierDisplay = uniqueGlaziers.length > 0 ? uniqueGlaziers.join(', ') : 'Unassigned';

                return {
                    id: visit.id,
                    title: visit.title || 'No Name',
                    start: `${visit.date}T${visit.time}`,
                    end: visit.end_time ? `${visit.date}T${visit.end_time}` : `${visit.date}T${visit.time}`,
                    backgroundColor: 'transparent',
                    borderColor: 'transparent',
                    extendedProps: {
                        clientName: lead.client_name || 'No Name',
                        displayId: isActualJob ? gjob.job_number || `JB-${gjob.id}` : lead.lead_number || 'N/A',
                        glazier: glazierDisplay,
                        location: lead.job_address || lead.address || 'No Address',
                        status: visit.status,
                        jobId: jobId,
                        leadId: leadId,
                    },
                };
            });
            setEvents(mappedEvents);
        } catch (error) {
            console.error('Error fetching calendar:', error);
            setFetchError(true);
        } finally {
            setTimeout(() => setLoading(false), 500);
        }
    }, []);

    useEffect(() => {
        fetchAllVisits();
    }, [fetchAllVisits]);

    // Dynamic Click Event Handler
    const handleEventClick = (clickInfo) => {
        const { jobId, leadId } = clickInfo.event.extendedProps;

        if (jobId) {
            navigate(`/admin/work-orders/${jobId}`);
        } else if (leadId) {
            navigate(`/admin/leads/${leadId}`);
        } else {
            console.warn('No Job ID or Lead ID associated with this event.');
        }
    };

    // Calendar ki visible range / title / view yahin sync hoti hai
    const handleDatesSet = (arg) => {
        setCurrentDateTitle(arg.view.title);
        setViewType(arg.view.type);
        setRange({ start: arg.start, end: arg.end });
    };

    const handleNav = (action) => {
        const calendarApi = calendarRef.current?.getApi();
        if (!calendarApi) return;
        if (action === 'prev') calendarApi.prev();
        else if (action === 'next') calendarApi.next();
        else calendarApi.today();
    };

    const handleViewChange = (view) => {
        calendarRef.current?.getApi().changeView(view);
    };

    // Abhi dikhne wali range ke visits ka count
    const visibleStats = useMemo(() => {
        if (!range) return { total: 0, unassigned: 0 };
        const inRange = events.filter((e) => {
            const d = new Date(e.start);
            return d >= range.start && d < range.end;
        });
        return {
            total: inRange.length,
            unassigned: inRange.filter((e) => e.extendedProps.glazier === 'Unassigned').length,
        };
    }, [events, range]);

    const renderEvent = (info) => {
        const p = info.event.extendedProps;
        const theme = eventTheme(p);
        const type = info.view.type;

        // ---- List view: ek line ki row ----
        if (type.startsWith('list')) {
            return (
                <div className="cal-ev-list">
                    <span className="cal-ev-dot" style={{ backgroundColor: theme.color }} />
                    <div className="overflow-hidden">
                        <div className="cal-ev-list-title">
                            {info.event.title}
                            <span className="cal-ev-id" style={{ color: theme.color }}>#{p.displayId}</span>
                            {p.status === 'completed' && <i className="bi bi-check-circle-fill" style={{ color: GREEN }}></i>}
                        </div>
                        <div className="cal-ev-list-sub">
                            <span><i className="bi bi-person"></i> {p.clientName}</span>
                            <span><i className="bi bi-person-gear"></i> {p.glazier}</span>
                            <span><i className="bi bi-geo-alt"></i> {p.location}</span>
                        </div>
                    </div>
                </div>
            );
        }

        // ---- Month view: chhota pill ----
        if (type === 'dayGridMonth') {
            return (
                <div className="cal-ev-month" style={{ backgroundColor: theme.bg, color: theme.color }}>
                    <span className="cal-ev-dot" style={{ backgroundColor: theme.color }} />
                    <span className="text-truncate">{info.timeText ? `${info.timeText} ` : ''}{info.event.title}</span>
                </div>
            );
        }

        // ---- Week / Day: card (height ke hisab se detail) ----
        const start = info.event.start;
        const end = info.event.end;
        const minutes = end && start && end > start ? (end - start) / 60000 : 60;
        const roomy = minutes >= 60;

        return (
            <div className="cal-ev" style={{ backgroundColor: theme.bg, borderLeftColor: theme.color }}>
                <div className="cal-ev-top">
                    <span className="cal-ev-id" style={{ color: theme.color }}>#{p.displayId}</span>
                    {p.status === 'completed' && <i className="bi bi-check-circle-fill" style={{ color: GREEN }}></i>}
                </div>
                <div className="cal-ev-title">{info.event.title}</div>
                <div className="cal-ev-client">{p.clientName}</div>
                {roomy && (
                    <div className="cal-ev-meta">
                        <div><i className="bi bi-person-gear"></i> {p.glazier}</div>
                        <div><i className="bi bi-geo-alt"></i> {p.location}</div>
                    </div>
                )}
            </div>
        );
    };

    return (
        <div ref={rootRef} className={`cal-page container-fluid px-2 py-2 px-md-3 ${isCompact ? 'compact' : ''}`}>
            {/* ---------------- Page header (compact mode me hidden) ---------------- */}
            {!isCompact && (
            <div className="cal-head d-flex align-items-center justify-content-between gap-2 mb-2">
                <div className="d-flex align-items-center gap-3 flex-wrap">
                    <div>
                        <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>Calendar</h5>
                        <p className="text-muted mb-0" style={{ fontSize: '.72rem' }}>TGP Scheduling Portal</p>
                    </div>
                    {!loading && range && (
                        <span className="cal-chip d-none d-sm-inline-flex">
                            <i className="bi bi-calendar-check"></i>
                            {visibleStats.total} {visibleStats.total === 1 ? 'visit' : 'visits'}
                            {visibleStats.unassigned > 0 && (
                                <span className="cal-chip-warn">· {visibleStats.unassigned} unassigned</span>
                            )}
                        </span>
                    )}
                </div>
                <button type="button" className="cal-add-btn" onClick={() => setShowModal(true)}>
                    <i className="bi bi-plus-lg"></i> <span className="d-none d-sm-inline">Schedule</span>
                </button>
            </div>
            )}

            <div className="cal-card">
                {/* ---------------- Toolbar ---------------- */}
                <div className="cal-toolbar">
                    <div className="cal-nav">
                        <button type="button" className="cal-icon-btn" onClick={() => handleNav('prev')} title="Previous">
                            <i className="bi bi-chevron-left"></i>
                        </button>
                        <button type="button" className="cal-icon-btn" onClick={() => handleNav('next')} title="Next">
                            <i className="bi bi-chevron-right"></i>
                        </button>
                        <button type="button" className="cal-today-btn" onClick={() => handleNav('today')}>
                            Today
                        </button>
                    </div>

                    <div className="cal-title text-truncate">{currentDateTitle}</div>

                    <div className="cal-right">
                        <div className="cal-segment">
                            {VIEWS.map(({ label, view }) => (
                                <button
                                    key={view}
                                    type="button"
                                    className={`cal-seg-btn ${viewType === view ? 'active' : ''}`}
                                    onClick={() => handleViewChange(view)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            className="cal-icon-btn"
                            onClick={fetchAllVisits}
                            disabled={loading}
                            title="Refresh"
                        >
                            <i className={`bi bi-arrow-clockwise ${loading ? 'cal-spin' : ''}`}></i>
                        </button>
                    </div>
                </div>

                {fetchError && (
                    <div className="cal-error">
                        <i className="bi bi-exclamation-triangle"></i>
                        <span>Unable to load visits.</span>
                        <button type="button" onClick={fetchAllVisits}>Try again</button>
                    </div>
                )}

                {/* ---------------- Calendar ---------------- */}
                <div className="cal-body">
                    {loading && (
                        <div className="cal-loading">
                            <div className="spinner-border spinner-border-sm" style={{ color: BRAND_NAVY }}></div>
                        </div>
                    )}
                    <FullCalendar
                        ref={calendarRef}
                        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]}
                        initialView={isMobileInitial ? 'timeGridDay' : 'timeGridWeek'}
                        height="100%"
                        allDaySlot={false}
                        slotMinTime="08:00:00"
                        slotMaxTime="20:00:00"
                        slotDuration="00:30:00"
                        scrollTime={scrollTime}
                        now={getPacificNow} /* today highlight, Today button aur red line = Oregon time */
                        nowIndicator
                        headerToolbar={false}
                        events={events}
                        eventClick={handleEventClick}
                        datesSet={handleDatesSet}
                        dayMaxEvents={3}
                        eventContent={renderEvent}
                        eventTimeFormat={{ hour: 'numeric', minute: '2-digit', meridiem: 'short' }}
                        slotLabelFormat={{ hour: 'numeric', minute: '2-digit', meridiem: 'short' }}
                        dayHeaderContent={(arg) => {
                            if (arg.view.type === 'dayGridMonth') {
                                return <span className="cal-dh-week">{arg.date.toLocaleDateString([], { weekday: 'short' })}</span>;
                            }
                            if (arg.view.type.startsWith('list')) return undefined;
                            return (
                                <div className={`cal-dh ${arg.isToday ? 'today' : ''}`}>
                                    <span className="cal-dh-week">{arg.date.toLocaleDateString([], { weekday: 'short' })}</span>
                                    <span className="cal-dh-num">{arg.date.getDate()}</span>
                                </div>
                            );
                        }}
                        noEventsContent="No visits scheduled for this period"
                    />
                </div>

                {/* ---------------- Legend ---------------- */}
                <div className="cal-legend">
                    <span><i style={{ backgroundColor: BRAND_NAVY }} /> Scheduled</span>
                    <span><i style={{ backgroundColor: GREEN }} /> Completed</span>
                    <span><i style={{ backgroundColor: AMBER }} /> Unassigned</span>
                </div>
            </div>

            <ScheduleJobModal show={showModal} onClose={() => setShowModal(false)} onSuccess={fetchAllVisits} />

            <style>{`
                /* ===== Page: screen me fit, main scroll nahi ===== */
                .cal-page {
                    --cal-offset: 110px; /* top navbar + parent padding — gap/scroll aaye to adjust karo */
                    height: calc(100vh - var(--cal-offset));
                    height: calc(100dvh - var(--cal-offset));
                    min-height: 460px;
                    display: flex; flex-direction: column;
                    background-color: #f8f9fa;
                }
                .cal-head { flex-shrink: 0; }

                .cal-add-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
                    height: 40px; padding: 0 18px; border: 0; border-radius: 14px; white-space: nowrap;
                    background: ${BRAND_NAVY}; color: #fff; font-weight: 700; font-size: .85rem;
                    box-shadow: 0 6px 14px rgba(16,24,40,.14); transition: transform .1s ease, filter .15s ease;
                }
                .cal-add-btn:hover { filter: brightness(1.1); }
                .cal-add-btn:active { transform: scale(.98); }
                .cal-chip {
                    align-items: center; gap: 8px; padding: 4px 12px; border-radius: 999px; font-size: .75rem; font-weight: 600;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; border: 1px solid rgba(43,58,103,.15);
                }
                .cal-chip-warn { color: ${AMBER}; }

                /* ===== Card ===== */
                .cal-card {
                    flex: 1; min-height: 0; display: flex; flex-direction: column;
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px; overflow: hidden;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }

                /* ===== Toolbar ===== */
                .cal-toolbar {
                    display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-bottom: 1px solid #eef1f5; flex-shrink: 0;
                }
                .cal-nav { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
                .cal-title { flex: 1; min-width: 0; text-align: center; font-weight: 700; font-size: .95rem; color: ${DARK_TEXT}; }
                .cal-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
                .cal-icon-btn {
                    width: 34px; height: 34px; border: 0; border-radius: 10px; background: transparent; color: #64748b;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .95rem;
                    transition: background-color .15s ease, color .15s ease;
                }
                .cal-icon-btn:hover:not(:disabled) { background: #f1f3f5; color: ${DARK_TEXT}; }
                .cal-icon-btn:disabled { opacity: .5; }
                .cal-today-btn {
                    height: 34px; padding: 0 14px; border: 0; border-radius: 10px; background: ${BRAND_TINT}; color: ${BRAND_NAVY};
                    font-size: .78rem; font-weight: 700; margin-left: 4px;
                }
                .cal-today-btn:hover { filter: brightness(.95); }
                .cal-segment { display: inline-flex; gap: 4px; padding: 3px; background: #f1f3f5; border-radius: 12px; }
                .cal-seg-btn {
                    border: 0; background: transparent; color: #6c757d; padding: 5px 12px; border-radius: 9px;
                    font-size: .76rem; font-weight: 600; transition: all .15s ease;
                }
                .cal-seg-btn:hover:not(.active) { color: ${DARK_TEXT}; }
                .cal-seg-btn.active { background: ${BRAND_NAVY}; color: #fff; box-shadow: 0 2px 6px rgba(43,58,103,.3); }
                .cal-spin { animation: cal-spin-a .8s linear infinite; }
                @keyframes cal-spin-a { to { transform: rotate(360deg); } }

                .cal-error {
                    display: flex; align-items: center; gap: 8px; padding: 8px 16px; font-size: .8rem; flex-shrink: 0;
                    background: #fde8e6; color: ${RED};
                }
                .cal-error button { border: 0; background: transparent; color: ${RED}; font-weight: 700; text-decoration: underline; padding: 0; margin-left: auto; }

                /* ===== Body ===== */
                .cal-body { position: relative; flex: 1; min-height: 0; }
                .cal-loading {
                    position: absolute; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center;
                    background: rgba(255,255,255,.6); backdrop-filter: blur(1px);
                }
                .cal-legend {
                    display: flex; align-items: center; justify-content: center; gap: 18px; padding: 8px 14px; flex-shrink: 0;
                    border-top: 1px solid #eef1f5; background: #fcfdfe; font-size: .7rem; color: #94a3b8;
                }
                .cal-legend span { display: inline-flex; align-items: center; gap: 6px; }
                .cal-legend i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }

                /* ===== FullCalendar overrides ===== */
                .cal-body .fc {
                    --fc-border-color: #f1f4f8;
                    --fc-today-bg-color: rgba(43,58,103,.035);
                    --fc-now-indicator-color: ${RED};
                    --fc-page-bg-color: #fff;
                    --fc-neutral-bg-color: #fafbfc;
                    --fc-list-event-hover-bg-color: #f6f8fb;
                    font-size: .8rem;
                }
                .cal-body .fc-scrollgrid { border: 0 !important; }
                .cal-body .fc-theme-standard th { border-left: 0; border-right: 0; }
                .cal-body .fc-col-header-cell { padding: 6px 0; background: #fff; }
                .cal-body .fc-timegrid-slot { height: 38px; }
                .cal-body .fc-timegrid-slot-label-cushion { font-size: .66rem; color: #94a3b8; font-weight: 600; }
                .cal-body .fc-timegrid-axis { border-color: transparent; }
                .cal-body .fc-timegrid-slot-minor { border-top-style: dotted; }
                .cal-body .fc-event, .cal-body .fc-v-event, .cal-body .fc-h-event {
                    background: transparent !important; border: 0 !important; box-shadow: none !important; cursor: pointer;
                }
                .cal-body .fc-timegrid-event-harness-inset .fc-timegrid-event { box-shadow: none; }
                .cal-body .fc-timegrid-now-indicator-arrow { border-width: 5px 0 5px 6px; }
                .cal-body .fc-daygrid-day-number { font-size: .75rem; font-weight: 600; color: #64748b; padding: 6px 8px; }
                .cal-body .fc-daygrid-day.fc-day-today .fc-daygrid-day-number {
                    background: ${BRAND_NAVY}; color: #fff; border-radius: 999px; margin: 4px; padding: 2px 8px;
                }
                .cal-body .fc-daygrid-more-link { font-size: .68rem; font-weight: 700; color: ${BRAND_NAVY}; }
                .cal-body .fc-list { border: 0; }
                .cal-body .fc-list-day-cap { font-size: .75rem; }
                .cal-body .fc-list-day-cushion { background: #fafbfc !important; font-size: .72rem; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: .05em; }
                .cal-body .fc-list-event td { padding: 8px 12px; vertical-align: top; }
                .cal-body .fc-list-event-time { font-size: .75rem; font-weight: 600; color: #64748b; white-space: nowrap; }
                .cal-body .fc-list-event-graphic { display: none; }
                .cal-body .fc-list-empty { color: #94a3b8; font-size: .85rem; }
                .cal-body .fc-scroller::-webkit-scrollbar { width: 5px; height: 5px; }
                .cal-body .fc-scroller::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }

                /* Day header (weekday + date number) */
                .cal-dh { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 2px 0; }
                .cal-dh-week { font-size: .66rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #94a3b8; }
                .cal-dh-num {
                    width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
                    font-size: .95rem; font-weight: 700; color: ${DARK_TEXT};
                }
                .cal-dh.today .cal-dh-week { color: ${BRAND_NAVY}; }
                .cal-dh.today .cal-dh-num { background: ${BRAND_NAVY}; color: #fff; }

                /* Week/Day event card */
                .cal-ev {
                    height: 100%; padding: 4px 6px; border-left: 3px solid; border-radius: 8px; overflow: hidden;
                    line-height: 1.15; box-shadow: 0 1px 2px rgba(16,24,40,.06);
                }
                .cal-ev-top { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
                .cal-ev-id { font-size: .62rem; font-weight: 700; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
                .cal-ev-top i { font-size: .62rem; }
                .cal-ev-title { font-size: .74rem; font-weight: 700; color: ${DARK_TEXT}; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .cal-ev-client { font-size: .68rem; color: #475569; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .cal-ev-meta { margin-top: 3px; font-size: .62rem; color: #64748b; }
                .cal-ev-meta div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .cal-ev-meta i { margin-right: 3px; }

                /* Month pill */
                .cal-ev-month {
                    display: flex; align-items: center; gap: 5px; padding: 2px 7px; margin: 1px 3px; border-radius: 6px;
                    font-size: .68rem; font-weight: 600; overflow: hidden; white-space: nowrap;
                }
                .cal-ev-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; margin-top: 5px; }
                .cal-ev-month .cal-ev-dot { margin-top: 0; }

                /* List row */
                .cal-ev-list { display: flex; gap: 10px; align-items: flex-start; }
                .cal-ev-list-title { font-size: .85rem; font-weight: 600; color: ${DARK_TEXT}; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
                .cal-ev-list-title .cal-ev-id { font-size: .68rem; }
                .cal-ev-list-sub { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: .72rem; color: #7b8794; margin-top: 3px; }
                .cal-ev-list-sub i { margin-right: 4px; color: #b0b9c6; }

                /* ===== Tablet ===== */
                @media (max-width: 991.98px) {
                    .cal-toolbar { padding: 8px 12px; gap: 8px; }
                }

                /* ===== Mobile: toolbar 2 rows, week scroll horizontally ===== */
                @media (max-width: 767.98px) {
                    .cal-page { padding-left: 8px !important; padding-right: 8px !important; }
                    .cal-card { border-radius: 14px; }
                    .cal-toolbar { flex-wrap: wrap; row-gap: 8px; }
                    .cal-title { order: 2; text-align: right; font-size: .85rem; }
                    .cal-nav { order: 1; }
                    .cal-right { order: 3; width: 100%; }
                    .cal-segment { flex: 1; }
                    .cal-seg-btn { flex: 1; padding: 6px 4px; }
                    .cal-today-btn { padding: 0 10px; }
                    .cal-body .fc-timeGridWeek-view .fc-scrollgrid { min-width: 720px; }
                    .cal-body .fc-view-harness { overflow-x: auto; }
                    .cal-body .fc-timegrid-slot { height: 42px; }
                    .cal-legend { gap: 12px; }
                }

                /* ===== Compact mode (kisi aur page/panel ke andar embed) ===== */
                .cal-page.compact {
                    height: auto; min-height: 0; display: block; background: #fff;
                    padding: 0 !important;
                    container-type: inline-size; container-name: cal; /* responsive = embed container ki width se */
                }
                .cal-page.compact .cal-card {
                    display: block; border: 0; border-radius: 0; box-shadow: none;
                }
                /* height badalni ho to parent par --cal-compact-body-height set karo */
                .cal-page.compact .cal-body { height: var(--cal-compact-body-height, 560px); flex: none; }
                @media (max-width: 767.98px) {
                    .cal-page.compact .cal-body { height: var(--cal-compact-body-height, 480px); }
                }

                /* Tang container (modal / side panel): viewport nahi, container ki width dekhi jati hai */
                @container cal (max-width: 640px) {
                    .cal-toolbar { flex-wrap: wrap; row-gap: 8px; }
                    .cal-title { order: 2; text-align: right; font-size: .85rem; }
                    .cal-nav { order: 1; }
                    .cal-right { order: 3; width: 100%; }
                    .cal-segment { flex: 1; }
                    .cal-seg-btn { flex: 1; padding: 6px 4px; }
                    .cal-today-btn { padding: 0 10px; }
                    .fc-timeGridWeek-view .fc-scrollgrid { min-width: 640px; }
                    .fc-view-harness { overflow-x: auto; }
                    .cal-legend { gap: 12px; }
                }
            `}</style>
        </div>
    );
};

export default AdminCalendar;