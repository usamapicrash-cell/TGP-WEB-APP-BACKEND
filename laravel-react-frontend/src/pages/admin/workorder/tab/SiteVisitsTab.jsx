import React, { useState, useEffect, useCallback } from 'react';
import api from '../../../../api/axios';
import SiteVisitModal from '../../modal/SiteVisitModal';
import AdminCalendar from '../../calendarAttach';
import { toast } from 'react-hot-toast';
import { TabStyles, SectionCard, Pill, EmptyState } from '../../../../components/TabKit';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// "2026-12-05" -> { day: '05', month: 'DEC' } (manual parse: timezone shift se bachne ke liye)
const parseDateParts = (value) => {
    const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return { day: m[3], month: MONTHS[Number(m[2]) - 1] || '' };
};

// ensureGlazierAssigned: LeadDetailView se aata hai. Glazier assigned na ho to false return karta hai
// (error toast + Assign Glaziers highlight wahi dikha deta hai). Work-order page par ye prop nahi aata,
// wahan validation skip hoti hai.
const SiteVisitsTab = ({ leadId, ensureGlazierAssigned }) => {
    const [showModal, setShowModal] = useState(false);
    const [selectedVisit, setSelectedVisit] = useState(null);
    const [visits, setVisits] = useState([]);
    const [loading, setLoading] = useState(true);

    // --- Helper: Convert 24h to 12h AM/PM ---
    const formatTime12h = (timeString) => {
        if (!timeString) return '';
        const [hours, minutes] = timeString.split(':');
        let h = parseInt(hours);
        const ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12 || 12;
        return `${h}:${minutes} ${ampm}`;
    };

    const fetchVisits = useCallback(async () => {
        if (!leadId) {
            setLoading(false);
            return;
        }
        try {
            setLoading(true);
            const response = await api.get(`/appointments/lead/${leadId}`);
            setVisits(response.data);
        } catch (error) {
            console.error("Error fetching visits:", error);
        } finally {
            setLoading(false);
        }
    }, [leadId]);

    useEffect(() => {
        fetchVisits();
    }, [fetchVisits]);

    const handleDelete = async (id) => {
        if (!window.confirm("Are you sure you want to delete this visit?")) return;

        try {
            await api.delete(`/appointments/${id}`);
            toast.success("Visit deleted successfully!");
            fetchVisits();
        } catch (error) {
            console.error("Error deleting visit:", error);
            toast.error("Failed to delete visit.");
        }
    };

    const handleEdit = (visit) => {
        setSelectedVisit(visit);
        setShowModal(true);
    };

    const handleAddNew = () => {
        // Naya visit log karne se pehle kam az kam ek glazier assigned hona chahiye
        if (ensureGlazierAssigned && !ensureGlazierAssigned('logging a site visit')) return;

        setSelectedVisit(null);
        setShowModal(true);
    };

    const statusTone = (status) => {
        switch (status?.toLowerCase()) {
            case 'completed': return 'success';
            case 'pending': return 'danger';
            default: return 'primary';
        }
    };

    return (
        <div className="d-flex flex-column gap-3 animate__animated animate__fadeIn">
            <TabStyles />
            <style>{`
                .sv-item { display: flex; align-items: center; gap: 16px; padding: 14px 16px; }
                .sv-date {
                    width: 58px; height: 62px; flex-shrink: 0; border-radius: 14px; background: rgba(43,58,103,.08); color: #2b3a67;
                    display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.1;
                }
                .sv-date .sv-day { font-size: 1.35rem; font-weight: 800; }
                .sv-date .sv-mon { font-size: .62rem; font-weight: 700; letter-spacing: .1em; }
                .sv-date i { font-size: 1.4rem; }
                .sv-title { font-weight: 700; color: #1e293b; font-size: .92rem; }
                .sv-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 14px; color: #64748b; font-size: .8rem; margin-top: 4px; }
                .sv-meta i { color: #94a3b8; margin-right: 5px; }
                .sv-desc { margin-top: 8px; padding: 8px 12px; background: #fff; border: 1px dashed #dfe5ee; border-radius: 10px; font-size: .78rem; color: #64748b; font-style: italic; }
                @media (max-width: 575.98px) { .sv-item { align-items: flex-start; } .sv-date { width: 50px; height: 54px; } }
            `}</style>

            <SectionCard
                icon="bi-geo-alt"
                title="Visit History"
                subtitle="Timeline of site visits and appointments"
                action={
                    <button type="button" onClick={handleAddNew} className="tk-btn tk-btn-primary">
                        <i className="bi bi-plus-lg"></i> Log New Visit
                    </button>
                }
            >
                {loading ? (
                    <div className="d-flex flex-column gap-3">
                        {[...Array(2)].map((_, i) => (
                            <div key={i} className="tk-tile sv-item">
                                <div className="tk-skel" style={{ width: 58, height: 62, borderRadius: 14 }}></div>
                                <div className="flex-grow-1">
                                    <div className="tk-skel mb-2" style={{ width: '40%', height: 14 }}></div>
                                    <div className="tk-skel" style={{ width: '60%', height: 11 }}></div>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : visits.length === 0 ? (
                    <EmptyState
                        icon="bi-calendar-x"
                        title="No visits logged yet"
                        text="Log a site visit to schedule measurements or appointments for this lead."
                    />
                ) : (
                    <div className="d-flex flex-column gap-3">
                        {visits.map((visit) => {
                            const parts = parseDateParts(visit.date);
                            return (
                                <div key={visit.id} className="tk-tile sv-item">
                                    <div className="sv-date">
                                        {parts ? (
                                            <>
                                                <span className="sv-day">{parts.day}</span>
                                                <span className="sv-mon">{parts.month}</span>
                                            </>
                                        ) : (
                                            <i className={`bi ${visit.icon || 'bi-calendar-event'}`}></i>
                                        )}
                                    </div>

                                    <div className="flex-grow-1" style={{ minWidth: 0 }}>
                                        <div className="d-flex align-items-center flex-wrap gap-2 mb-1">
                                            <Pill tone="neutral" icon={visit.icon || undefined}>{visit.type?.replace('_', ' ') || 'Visit'}</Pill>
                                            <Pill tone={statusTone(visit.status)}>{visit.status || 'SCHEDULED'}</Pill>
                                        </div>

                                        <div className="sv-title text-truncate">{visit.title}</div>

                                        <div className="sv-meta">
                                            <span><i className="bi bi-calendar3"></i>{visit.date}</span>
                                            <span>
                                                <i className="bi bi-clock"></i>
                                                {formatTime12h(visit.time)}
                                                {visit.end_time ? ` - ${formatTime12h(visit.end_time)}` : ''}
                                            </span>
                                        </div>

                                        {visit.description && <div className="sv-desc">{visit.description}</div>}
                                    </div>

                                    <div className="d-flex gap-2 flex-shrink-0">
                                        <button type="button" onClick={() => handleEdit(visit)} className="tk-icon-btn" title="Edit visit">
                                            <i className="bi bi-pencil"></i>
                                        </button>
                                        <button type="button" onClick={() => handleDelete(visit.id)} className="tk-icon-btn danger" title="Delete visit">
                                            <i className="bi bi-trash"></i>
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </SectionCard>

            {/* --- AVAILABILITY OVERVIEW --- */}
            <SectionCard icon="bi-calendar-range" title="Availability Overview" subtitle="Check the team calendar before booking a visit">
                <div className="rounded-4 overflow-hidden border bg-white">
                    <AdminCalendar isCompact={true} />
                </div>
            </SectionCard>

            <SiteVisitModal
                show={showModal}
                onClose={() => setShowModal(false)}
                visitData={selectedVisit}
                leadId={leadId}
                onSuccess={() => {
                    setShowModal(false);
                    fetchVisits();
                }}
            />
        </div>
    );
};

export default SiteVisitsTab;