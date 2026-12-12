import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import api from '../../api/axios';

const NAVY = '#34497e';

/* colours per event type */
const typeTheme = (type) => {
    if (type === 'site_visit') return { color: '#1f8a4c', bg: '#eaf7ef', label: 'Site visit', icon: 'bi-geo-alt-fill' };
    if (type === 'job' || type === 'install') return { color: NAVY, bg: '#eef2fa', label: 'Job', icon: 'bi-briefcase-fill' };
    return { color: '#c77700', bg: '#fff6e6', label: (type || 'Appointment').replace(/_/g, ' '), icon: 'bi-calendar-event-fill' };
};

const VIEWS = [
    { label: 'Day', view: 'timeGridDay' },
    { label: 'Week', view: 'timeGridWeek' },
    { label: 'Month', view: 'dayGridMonth' },
    { label: 'List', view: 'listWeek' },
];

const PHONE_QUERY = '(max-width: 767.98px)';
const isPhone = () => typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches;

const startOfWeek = (d) => {
    const s = new Date(d);
    s.setHours(0, 0, 0, 0);
    s.setDate(s.getDate() - s.getDay()); // Sunday first, same as the calendar
    return s;
};
const sameDay = (a, b) => a.toDateString() === b.toDateString();

const addHour = (date, time) => {
    const d = new Date(`${date}T${time}`);
    if (Number.isNaN(d.getTime())) return `${date}T${time}`;
    d.setHours(d.getHours() + 1);
    const pad = (n) => String(n).padStart(2, '0');
    return `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
};

const GlazierSchedule = () => {
    const navigate = useNavigate();
    const calendarRef = useRef(null);
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [currentTitle, setCurrentTitle] = useState('');
    const [range, setRange] = useState(null);
    // phones open on the agenda list; larger screens on the week grid
    const [isMobile, setIsMobile] = useState(isPhone);
    const [viewType, setViewType] = useState(() => (isPhone() ? 'listWeek' : 'timeGridWeek'));

    // follow screen size changes (rotation, resizing, device toolbar)
    useEffect(() => {
        const mq = window.matchMedia(PHONE_QUERY);
        const onChange = (e) => setIsMobile(e.matches);
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else mq.addListener(onChange);
        return () => {
            if (mq.removeEventListener) mq.removeEventListener('change', onChange);
            else mq.removeListener(onChange);
        };
    }, []);

    // the week grid is too narrow on a phone: switch to the list there, back to the week grid on wider screens
    useEffect(() => {
        const cal = calendarRef.current?.getApi();
        if (!cal) return;
        const current = cal.view.type;
        if (isMobile && current === 'timeGridWeek') cal.changeView('listWeek');
        if (!isMobile && current === 'listWeek') cal.changeView('timeGridWeek');
    }, [isMobile]);

    const fetchAppointments = useCallback(async () => {
        try {
            setLoading(true);
            const response = await api.get('/glazier/appointments');
            const rawData = response.data.data || response.data || {};
            const rawList = Array.isArray(rawData) ? rawData : Object.values(rawData).flat();

            const formatted = rawList.map((item) => {
                const lead = item.lead || {};
                const gjob = lead.gjob || item.gjob || {};
                const isActualJob = gjob.status === 'job' || item.type === 'job' || !!gjob.id;
                const jobId = isActualJob ? (gjob.id || item.job_id) : null;
                const leadId = item.lead_id || lead.id;

                const names = [];
                if (item.glazier?.name) names.push(item.glazier.name);
                else if (item.glazier_name) names.push(item.glazier_name);
                (Array.isArray(gjob.glaziers) ? gjob.glaziers : []).forEach((g) => g?.name && names.push(g.name));
                (Array.isArray(lead.glaziers) ? lead.glaziers : []).forEach((g) => g?.name && names.push(g.name));
                if (gjob.glazier?.name) names.push(gjob.glazier.name);
                if (lead.glazier?.name) names.push(lead.glazier.name);
                if (item.tech_name) names.push(item.tech_name);
                const uniqueGlaziers = [...new Set(names.filter(Boolean))];

                return {
                    id: item.id,
                    title: item.title || 'Untitled event',
                    start: `${item.date}T${item.time}`,
                    // no end time → show a 1 hour block instead of a zero-height one
                    end: item.end_time ? `${item.date}T${item.end_time}` : addHour(item.date, item.time),
                    extendedProps: {
                        type: item.type || 'appointment',
                        description: item.description,
                        client: lead.client_name || 'Walk-in customer',
                        address: lead.address || '',
                        lead_number: lead.lead_number || 'N/A',
                        job_number: gjob.job_number || item.job_number || lead.lead_number || 'N/A',
                        jobId,
                        leadId,
                        status: item.status,
                        glazier: uniqueGlaziers.length ? uniqueGlaziers.join(', ') : 'Unassigned',
                    },
                };
            });
            setEvents(formatted);
        } catch (error) {
            console.error('Fetch error:', error);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchAppointments();
    }, [fetchAppointments]);

    const api_ = () => calendarRef.current?.getApi();

    const handleNav = (action) => {
        const cal = api_();
        if (!cal) return;
        if (action === 'prev') cal.prev();
        else if (action === 'next') cal.next();
        else cal.today();
    };

    const handleViewChange = (view) => {
        const cal = api_();
        if (!cal) return;
        cal.changeView(view);
        setViewType(view);
    };

    // FullCalendar tells us whenever the visible range changes
    const handleDatesSet = (arg) => {
        setCurrentTitle(arg.view.title);
        setRange({ start: arg.start, end: arg.end });
        setViewType(arg.view.type);
    };

    const handleEventClick = (clickInfo) => {
        const { jobId, leadId } = clickInfo.event.extendedProps;
        if (jobId) navigate(`/glazier/job-details/${jobId}`);
        else if (leadId) navigate(`/glazier/leads/${leadId}`);
    };

    // day strip for phones: the 7 days of the week being viewed
    const stripDays = useMemo(() => {
        const base = startOfWeek(range?.start || new Date());
        return Array.from({ length: 7 }, (_, i) => {
            const d = new Date(base);
            d.setDate(base.getDate() + i);
            return d;
        });
    }, [range]);

    const eventDays = useMemo(() => {
        const set = new Set();
        events.forEach((e) => set.add(new Date(e.start).toDateString()));
        return set;
    }, [events]);

    const openDay = (d) => {
        const cal = api_();
        if (!cal) return;
        cal.changeView('timeGridDay', d);
    };

    const visibleViews = isMobile ? VIEWS.filter((v) => v.view !== 'timeGridWeek') : VIEWS;
    const showStrip = isMobile && (viewType === 'listWeek' || viewType === 'timeGridDay');

    const inRange = useMemo(() => {
        if (!range) return [];
        return events.filter((e) => {
            const s = new Date(e.start);
            return s >= range.start && s < range.end;
        });
    }, [events, range]);

    const counts = useMemo(() => ({
        total: inRange.length,
        visits: inRange.filter((e) => e.extendedProps.type === 'site_visit').length,
        other: inRange.filter((e) => e.extendedProps.type !== 'site_visit').length,
    }), [inRange]);

    const renderEvent = (info) => {
        const { type, client, lead_number, job_number, description, jobId, glazier } = info.event.extendedProps;
        const t = typeTheme(type);
        const viewName = info.view.type;

        // compact chip for month view
        if (viewName === 'dayGridMonth') {
            return (
                <div className="gs-chip" style={{ background: t.bg, color: t.color }}>
                    <span className="gs-chip-dot" style={{ background: t.color }} />
                    <span className="gs-chip-time">{info.timeText}</span>
                    <span className="gs-chip-title">{info.event.title}</span>
                </div>
            );
        }

        // agenda row for list view
        if (viewName.startsWith('list')) {
            return (
                <div className="gs-list-row">
                    <span className="gs-list-icon" style={{ background: t.bg, color: t.color }}>
                        <i className={`bi ${t.icon}`}></i>
                    </span>
                    <div className="gs-list-main">
                        <div className="gs-list-title">{info.event.title}</div>
                        <div className="gs-list-meta">
                            <span><i className="bi bi-person"></i> {client}</span>
                            <span><i className={`bi ${jobId ? 'bi-briefcase' : 'bi-hash'}`}></i> {jobId ? job_number : lead_number}</span>
                        </div>
                    </div>
                    <span className="gs-type-pill" style={{ background: t.bg, color: t.color }}>{t.label}</span>
                </div>
            );
        }

        // card for day / week grid
        return (
            <div className="gs-card" style={{ background: t.bg, borderLeftColor: t.color }}>
                <div className="gs-card-top">
                    <span className="gs-card-time" style={{ color: t.color }}>{info.timeText}</span>
                    <i className={`bi ${t.icon}`} style={{ color: t.color }}></i>
                </div>
                <div className="gs-card-title">{info.event.title}</div>
                <div className="gs-card-type" style={{ color: t.color }}>{t.label}</div>
                {description && <div className="gs-card-desc">{description}</div>}
                <div className="gs-card-foot">
                    <div className="gs-card-line"><i className="bi bi-person-fill"></i><span>{client}</span></div>
                    <div className="gs-card-line muted"><i className="bi bi-people"></i><span>{glazier}</span></div>
                    <div className="gs-card-line strong" style={{ color: t.color }}>
                        <i className={`bi ${jobId ? 'bi-briefcase' : 'bi-hash'}`}></i>
                        <span>{jobId ? job_number : lead_number}</span>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className="gs-page">
            {/* ---------- Heading ---------- */}
            <div className="gs-head">
                <div className="min-w-0">
                    <h2 className="gs-title">My schedule</h2>
                    <p className="gs-sub">Your site visits and appointments</p>
                </div>
                <button
                    type="button"
                    onClick={fetchAppointments}
                    disabled={loading}
                    className="gs-icon-btn"
                    title="Refresh"
                    aria-label="Refresh schedule"
                >
                    <i className={`bi bi-arrow-clockwise ${loading ? 'gs-spin' : ''}`}></i>
                </button>
            </div>

            {/* ---------- Summary ---------- */}
            <div className="gs-stats">
                <div className="gs-stat">
                    <span className="gs-stat-icon"><i className="bi bi-calendar-check"></i></span>
                    <div><div className="gs-stat-num">{counts.total}</div><div className="gs-stat-label">In this view</div></div>
                </div>
                <div className="gs-stat">
                    <span className="gs-stat-icon green"><i className="bi bi-geo-alt"></i></span>
                    <div><div className="gs-stat-num">{counts.visits}</div><div className="gs-stat-label">Site visits</div></div>
                </div>
                <div className="gs-stat">
                    <span className="gs-stat-icon amber"><i className="bi bi-calendar-event"></i></span>
                    <div><div className="gs-stat-num">{counts.other}</div><div className="gs-stat-label">Other</div></div>
                </div>
            </div>

            {/* ---------- Calendar card ---------- */}
            <div className="gs-cal-card">
                <div className="gs-toolbar">
                    <div className="gs-nav">
                        <button type="button" className="gs-nav-btn" onClick={() => handleNav('prev')} aria-label="Previous">
                            <i className="bi bi-chevron-left"></i>
                        </button>
                        <button type="button" className="gs-nav-btn" onClick={() => handleNav('next')} aria-label="Next">
                            <i className="bi bi-chevron-right"></i>
                        </button>
                        <button type="button" className="gs-today" onClick={() => handleNav('today')}>Today</button>
                        <span className="gs-range-title" title={currentTitle}>{currentTitle}</span>
                    </div>

                    <div className="gs-views" role="tablist">
                        {visibleViews.map(({ label, view }) => (
                            <button
                                key={view}
                                type="button"
                                role="tab"
                                aria-selected={viewType === view}
                                className={`gs-view ${viewType === view ? 'active' : ''}`}
                                onClick={() => handleViewChange(view)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {showStrip && (
                    <div className="gs-strip">
                        {stripDays.map((d) => {
                            const selected = viewType === 'timeGridDay' && range && sameDay(d, range.start);
                            const isToday = sameDay(d, new Date());
                            const hasEvents = eventDays.has(d.toDateString());
                            return (
                                <button
                                    key={d.toISOString()}
                                    type="button"
                                    className={`gs-strip-day ${selected ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                                    onClick={() => openDay(d)}
                                    aria-label={d.toDateString()}
                                    aria-pressed={selected}
                                >
                                    <span className="gs-strip-wd">{d.toLocaleDateString([], { weekday: 'short' }).slice(0, 3)}</span>
                                    <span className="gs-strip-num">{d.getDate()}</span>
                                    <span className={`gs-strip-dot ${hasEvents ? 'on' : ''}`} />
                                </button>
                            );
                        })}
                    </div>
                )}

                <div className={`gs-cal-body ${loading ? 'is-loading' : ''}`}>
                    <FullCalendar
                        ref={calendarRef}
                        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, listPlugin]}
                        initialView={viewType}
                        headerToolbar={false}
                        events={events}
                        allDaySlot={false}
                        slotMinTime="07:00:00"
                        slotMaxTime="21:00:00"
                        slotDuration="00:30:00"
                        scrollTime="08:00:00"
                        nowIndicator
                        height="auto"
                        dayMaxEvents={3}
                        eventClick={handleEventClick}
                        datesSet={handleDatesSet}
                        eventContent={renderEvent}
                        noEventsContent={() => (
                            <div className="gs-empty">
                                <span className="gs-empty-icon"><i className="bi bi-calendar-x"></i></span>
                                <div className="gs-empty-title">Nothing scheduled</div>
                                <div className="gs-empty-text">No visits or appointments in this period.</div>
                            </div>
                        )}
                    />
                    {loading && (
                        <div className="gs-loading"><span className="gs-loader" /></div>
                    )}
                </div>

                <div className="gs-legend">
                    <span><i style={{ background: '#1f8a4c' }} /> Site visit</span>
                    <span><i style={{ background: NAVY }} /> Job</span>
                    <span><i style={{ background: '#c77700' }} /> Appointment</span>
                </div>
            </div>

            <style>{`
                .gs-page { --gs-navy: ${NAVY}; --gs-text: #2f3542; --gs-muted: #8a94a6; --gs-border: #eef1f5; color: var(--gs-text); }
                .min-w-0 { min-width: 0; }

                .gs-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
                .gs-title { font-size: 1.25rem; font-weight: 700; margin: 0; }
                .gs-sub { font-size: .8rem; color: var(--gs-muted); margin: 2px 0 0; }
                .gs-icon-btn { width: 38px; height: 38px; flex-shrink: 0; border-radius: 12px; border: 1px solid #e5e9f0; background: #fff; color: var(--gs-navy); display: flex; align-items: center; justify-content: center; }
                .gs-icon-btn:hover:not(:disabled) { background: #f4f6fa; }

                .gs-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
                .gs-stat { display: flex; align-items: center; gap: 10px; padding: 12px; background: #fff; border: 1px solid var(--gs-border); border-radius: 16px; min-width: 0; }
                .gs-stat-icon { width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: rgba(52,73,126,.10); color: var(--gs-navy); }
                .gs-stat-icon.green { background: #eaf7ef; color: #1f8a4c; }
                .gs-stat-icon.amber { background: #fff6e6; color: #c77700; }
                .gs-stat-num { font-size: 1.15rem; font-weight: 800; line-height: 1.1; }
                .gs-stat-label { font-size: .7rem; color: var(--gs-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

                .gs-cal-card { background: #fff; border: 1px solid var(--gs-border); border-radius: 20px; box-shadow: 0 8px 24px rgba(16,24,40,.05); overflow: hidden; }
                .gs-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 12px; border-bottom: 1px solid var(--gs-border); }
                .gs-nav { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1 1 auto; }
                .gs-nav-btn { width: 34px; height: 34px; border-radius: 10px; border: 1px solid #e5e9f0; background: #fff; color: #4b5563; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
                .gs-nav-btn:hover { background: #f4f6fa; }
                .gs-today { height: 34px; padding: 0 12px; border-radius: 10px; border: 0; background: rgba(52,73,126,.10); color: var(--gs-navy); font-weight: 700; font-size: .8rem; flex-shrink: 0; }
                .gs-range-title { margin-left: 6px; font-weight: 700; font-size: .95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
                .gs-views { display: flex; gap: 2px; padding: 3px; background: #f1f4f9; border-radius: 12px; }
                .gs-view { border: 0; background: transparent; padding: 6px 12px; border-radius: 9px; font-size: .78rem; font-weight: 600; color: #6b7280; }
                .gs-view.active { background: #fff; color: var(--gs-navy); box-shadow: 0 1px 4px rgba(16,24,40,.10); }

                .gs-strip { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; padding: 10px; border-bottom: 1px solid var(--gs-border); }
                .gs-strip-day {
                    border: 0; background: transparent; border-radius: 14px; padding: 6px 0 5px;
                    display: flex; flex-direction: column; align-items: center; gap: 2px; color: #5b6575; transition: background-color .15s ease;
                }
                .gs-strip-day:hover { background: #f4f6fa; }
                .gs-strip-wd { font-size: .66rem; font-weight: 600; color: var(--gs-muted); }
                .gs-strip-num { font-size: .98rem; font-weight: 800; line-height: 1.2; }
                .gs-strip-dot { width: 5px; height: 5px; border-radius: 50%; background: transparent; }
                .gs-strip-dot.on { background: var(--gs-navy); }
                .gs-strip-day.today .gs-strip-num { color: var(--gs-navy); }
                .gs-strip-day.selected { background: var(--gs-navy); color: #fff; box-shadow: 0 6px 14px rgba(52,73,126,.25); }
                .gs-strip-day.selected .gs-strip-wd, .gs-strip-day.selected .gs-strip-num { color: #fff; }
                .gs-strip-day.selected .gs-strip-dot.on { background: #fff; }

                .gs-cal-body { position: relative; }
                .gs-cal-body.is-loading .fc { opacity: .55; }
                .gs-loading { position: absolute; inset: 0; display: flex; align-items: flex-start; justify-content: center; padding-top: 60px; pointer-events: none; }
                .gs-loader { width: 28px; height: 28px; border-radius: 50%; border: 3px solid #dfe5ee; border-top-color: var(--gs-navy); animation: gsSpin .8s linear infinite; }

                .gs-legend { display: flex; gap: 16px; flex-wrap: wrap; justify-content: center; padding: 10px 12px; border-top: 1px solid var(--gs-border); font-size: .74rem; color: var(--gs-muted); }
                .gs-legend span { display: inline-flex; align-items: center; gap: 6px; }
                .gs-legend i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }

                /* ===== FullCalendar theme ===== */
                .gs-page .fc { font-family: inherit; }
                .gs-page .fc-theme-standard td, .gs-page .fc-theme-standard th, .gs-page .fc-theme-standard .fc-scrollgrid { border-color: #f0f2f6; }
                .gs-page .fc .fc-col-header-cell { padding: 8px 0; background: #fafbfd; }
                .gs-page .fc .fc-col-header-cell-cushion { color: #5b6575; font-size: .76rem; font-weight: 700; text-decoration: none; }
                .gs-page .fc .fc-day-today { background: rgba(52,73,126,.04) !important; }
                .gs-page .fc .fc-col-header-cell.fc-day-today .fc-col-header-cell-cushion { color: var(--gs-navy); }
                .gs-page .fc .fc-timegrid-slot { height: 52px; }
                .gs-page .fc .fc-timegrid-slot-label-cushion { font-size: .7rem; color: #a0aab8; }
                .gs-page .fc .fc-timegrid-now-indicator-line { border-color: #e5484d; border-width: 2px 0 0; }
                .gs-page .fc .fc-timegrid-now-indicator-arrow { border-color: #e5484d; }
                .gs-page .fc .fc-daygrid-day-number { font-size: .78rem; font-weight: 600; color: #5b6575; text-decoration: none; padding: 6px 8px; }
                .gs-page .fc .fc-day-today .fc-daygrid-day-number { background: var(--gs-navy); color: #fff; border-radius: 999px; min-width: 26px; text-align: center; margin: 4px; padding: 3px 6px; }
                .gs-page .fc .fc-daygrid-more-link { font-size: .72rem; font-weight: 700; color: var(--gs-navy); }
                .gs-page .fc-v-event, .gs-page .fc-h-event, .gs-page .fc-daygrid-event { background: transparent !important; border: 0 !important; box-shadow: none !important; padding: 1px !important; cursor: pointer; }
                .gs-page .fc-daygrid-event-dot { display: none; }
                .gs-page .fc .fc-scroller::-webkit-scrollbar { width: 4px; height: 4px; }
                .gs-page .fc .fc-scroller::-webkit-scrollbar-thumb { background: #e2e8f0; border-radius: 10px; }

                /* list view */
                .gs-page .fc .fc-list { border: 0; }
                .gs-page .fc .fc-list-day-cushion { background: #fafbfd !important; padding: 10px 14px; }
                .gs-page .fc .fc-list-day-text, .gs-page .fc .fc-list-day-side-text { font-size: .78rem; font-weight: 700; color: #5b6575; text-decoration: none; }
                .gs-page .fc .fc-list-event td { padding: 10px 12px; border-color: #f0f2f6; }
                .gs-page .fc .fc-list-event-time { font-size: .76rem; font-weight: 700; color: #5b6575; white-space: nowrap; width: 1%; }
                .gs-page .fc .fc-list-event-graphic { display: none; }
                .gs-page .fc .fc-list-event:hover td { background: #f8fafc; }
                .gs-page .fc .fc-list-empty { background: #fff; }

                /* event content */
                .gs-card { height: 100%; min-height: 48px; border-radius: 10px; border-left: 4px solid; padding: 6px 8px; display: flex; flex-direction: column; gap: 1px; overflow: hidden; box-shadow: 0 2px 6px rgba(16,24,40,.06); }
                .gs-card-top { display: flex; justify-content: space-between; align-items: center; font-size: 10px; }
                .gs-card-time { font-weight: 700; }
                .gs-card-title { font-size: 11.5px; font-weight: 700; color: #1f2937; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .gs-card-type { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; }
                .gs-card-desc { font-size: 10px; color: #6b7280; font-style: italic; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .gs-card-foot { margin-top: auto; padding-top: 3px; border-top: 1px solid rgba(0,0,0,.05); }
                .gs-card-line { display: flex; align-items: center; gap: 4px; font-size: 10px; color: #374151; min-width: 0; }
                .gs-card-line span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .gs-card-line.muted { color: #6b7280; }
                .gs-card-line.strong { font-weight: 700; }

                .gs-chip { display: flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 6px; font-size: 10.5px; font-weight: 600; min-width: 0; overflow: hidden; }
                .gs-chip-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
                .gs-chip-time { flex-shrink: 0; }
                .gs-chip-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #1f2937; }

                .gs-list-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
                .gs-list-icon { width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
                .gs-list-main { flex: 1; min-width: 0; }
                .gs-list-title { font-size: .88rem; font-weight: 700; color: #1f2937; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .gs-list-meta { display: flex; gap: 12px; font-size: .74rem; color: #6b7280; min-width: 0; }
                .gs-list-meta span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .gs-type-pill { flex-shrink: 0; font-size: .66rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; text-transform: capitalize; }

                .gs-empty { padding: 36px 16px; display: flex; flex-direction: column; align-items: center; text-align: center; }
                .gs-empty-icon { width: 54px; height: 54px; border-radius: 16px; background: #f1f4f9; color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 10px; }
                .gs-empty-title { font-weight: 700; font-size: .95rem; color: var(--gs-text); }
                .gs-empty-text { font-size: .8rem; color: var(--gs-muted); }

                .gs-spin { display: inline-block; animation: gsSpin .8s linear infinite; }
                @keyframes gsSpin { to { transform: rotate(360deg); } }

                @media (max-width: 575.98px) {
                    .gs-toolbar { padding: 10px; }
                    .gs-nav { flex: 1 1 100%; }
                    .gs-range-title { font-size: .86rem; margin-left: auto; text-align: right; }
                    .gs-views { flex: 1 1 100%; }
                    .gs-view { flex: 1; padding: 7px 4px; }
                    .gs-stats { gap: 8px; }
                    .gs-stat { gap: 8px; padding: 9px 10px; border-radius: 14px; }
                    .gs-stat-icon { width: 28px; height: 28px; border-radius: 9px; font-size: .85rem; }
                    .gs-stat-num { font-size: 1rem; }
                    .gs-stat-label { font-size: .64rem; }
                    .gs-page .fc .fc-timegrid-slot { height: 44px; }
                    .gs-page .fc .fc-daygrid-day-frame { min-height: 58px; }
                    .gs-chip-time { display: none; }
                    .gs-type-pill { display: none; }
                    .gs-page .fc .fc-list-event-time { font-size: .7rem; }
                }
            `}</style>
        </div>
    );
};

export default GlazierSchedule;