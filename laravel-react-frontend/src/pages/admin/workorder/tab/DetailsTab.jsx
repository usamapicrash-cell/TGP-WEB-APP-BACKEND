import React, { useState, useEffect } from 'react';
import api from '../../../../api/axios';
import { toast } from 'react-hot-toast';
import { useCall } from '../../../../context/CallingContext';
import { TabStyles, SectionCard, Pill, NAVY } from '../../../../components/TabKit';

const getInitials = (name) =>
    (name || '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('') || 'NA';

const copyText = async (text, label) => {
    try {
        await navigator.clipboard.writeText(String(text));
        toast.success(`${label} copied`);
    } catch (e) {
        toast.error('Could not copy');
    }
};

/* Soft inner field: icon + LABEL + value (+ optional action buttons) */
const Tile = ({ icon, label, children, actions, className = '' }) => (
    <div className={`wd-tile ${className}`}>
        {icon && <span className="wd-tile-icon"><i className={`bi ${icon}`}></i></span>}
        <div className="wd-tile-body">
            <div className="wd-label">{label}</div>
            <div className="wd-value">{children}</div>
        </div>
        {actions && <div className="wd-tile-actions">{actions}</div>}
    </div>
);

const DetailsTab = ({ order, onUpdate }) => {
    const { makeCall } = useCall();
    const [latestSiteVisit, setLatestSiteVisit] = useState('Loading...');
    const [currentStatus, setCurrentStatus] = useState(order?.work_status || 'pending');
    const [currentProgress, setCurrentProgress] = useState(order?.progress || 0);
    const [isUpdating, setIsUpdating] = useState(false);

    // Checklist state
    const [checklist, setChecklist] = useState([
        { id: 1, category: 'Pre-Approval', label: 'Estimate Schedule', completed: false },
        { id: 2, category: 'Pre-Approval', label: 'Quote sent', completed: false },
        { id: 3, category: 'Pre-Approval', label: 'Quote approval from customer', completed: false },
        { id: 4, category: 'Pre-Approval', label: 'Downpayment received', completed: false },
        { id: 5, category: 'Pre-Install', label: 'Material ordered', completed: false },
        { id: 6, category: 'Pre-Install', label: 'Materials received', completed: false },
        { id: 7, category: 'Pre-Install', label: 'Install Scheduled', completed: false },
        { id: 8, category: 'Install In Progress', label: 'Install In Progress', completed: false },
        { id: 9, category: 'Install Completed', label: 'Install completed', completed: false },
        { id: 10, category: 'Install Completed', label: 'Invoice sent', completed: false },
        { id: 11, category: 'Install Completed', label: 'Receive Final payment', completed: false },
        { id: 12, category: 'Install Completed', label: 'Ask for Review', completed: false },
    ]);

    // Update States when order prop changes
    useEffect(() => {
        if (order) {
            setCurrentStatus(order.work_status || 'pending');
            setCurrentProgress(order.progress || 0);

            // Checklist data sync from DB
            if (order.checklist_data) {
                const savedData = typeof order.checklist_data === 'string'
                    ? JSON.parse(order.checklist_data)
                    : order.checklist_data;
                setChecklist(savedData);
            }
        }
    }, [order]);

    useEffect(() => {
        const fetchLatestSiteVisit = async () => {
            const leadId = order?.lead?.id;
            if (!leadId) {
                setLatestSiteVisit('Not Scheduled');
                return;
            }
            try {
                const { data } = await api.get(`/leads/${leadId}/appointments`);
                const siteVisits = (data || [])
                    .filter(app => app.type === 'site_visit')
                    .sort((a, b) => new Date(b.date) - new Date(a.date));

                if (siteVisits.length > 0) {
                    const formattedDate = new Date(siteVisits[0].date).toLocaleDateString('en-US', {
                        month: 'short', day: 'numeric', year: 'numeric'
                    });
                    setLatestSiteVisit(formattedDate);
                } else {
                    setLatestSiteVisit('Not Scheduled');
                }
            } catch (err) {
                console.error("Error fetching site visit:", err);
                setLatestSiteVisit('N/A');
            }
        };
        fetchLatestSiteVisit();
    }, [order?.lead?.id]);

    const handleUpdate = async (newStatus, newProgress, updatedChecklist = null) => {
        if (isUpdating) return;
        setIsUpdating(true);
        try {
            const response = await api.put(`/jobs/${order.id}`, {
                work_status: newStatus,
                progress: newProgress,
                checklist_data: updatedChecklist
            });

            if (response.data) {
                toast.success('Progress Updated');
                if (onUpdate) await onUpdate();
            }
        } catch (err) {
            console.error("Update failed:", err);
            toast.error('Failed to update');
        } finally {
            setIsUpdating(false);
        }
    };

    const toggleItem = (id) => {
        const updated = checklist.map(item =>
            item.id === id ? { ...item, completed: !item.completed } : item
        );

        setChecklist(updated);

        const completedCount = updated.filter(i => i.completed).length;
        const newProgress = Math.round((completedCount / updated.length) * 100);

        setCurrentProgress(newProgress);

        let newStatus = currentStatus;
        if (newProgress === 100) newStatus = 'completed';
        else if (newProgress > 0 && currentStatus === 'pending') newStatus = 'in_progress';

        setCurrentStatus(newStatus);

        handleUpdate(newStatus, newProgress, updated);
    };

    if (!order) return <div className="p-4 text-center text-muted">Loading details...</div>;

    const categories = [...new Set(checklist.map(item => item.category))];
    const doneCount = checklist.filter((i) => i.completed).length;

    // Address Fallback Strategy: Job Address -> Primary Address -> Job's Own Address -> Fallback
    const jobAddress = order.lead?.job_address || order.lead?.address || order.job_address || null;

    // Glaziers Array Fallback Strategy
    const assignedGlaziers = (order.glaziers && order.glaziers.length > 0)
        ? order.glaziers
        : (order.glazier ? [order.glazier] : []);

    const clientName = order.lead?.client_name;
    const clientPhone = order.lead?.phone;
    const clientEmail = order.lead?.email;

    return (
        <div className="animate__animated animate__fadeIn">
            <TabStyles />
            <style>{`
                .wd-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
                .wd-grid .span-2 { grid-column: span 2; }
                @media (max-width: 767.98px) { .wd-grid { grid-template-columns: 1fr; } .wd-grid .span-2 { grid-column: span 1; } }

                .wd-tile { display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: #f8fafc; border: 1px solid #eef1f5; border-radius: 14px; min-width: 0; }
                .wd-tile-icon {
                    width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; background: #fff; border: 1px solid #e5e9f0; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .95rem;
                }
                .wd-tile-body { min-width: 0; flex: 1; }
                .wd-label { font-size: .62rem; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; color: #8793a6; margin-bottom: 3px; }
                .wd-value { font-size: .9rem; font-weight: 700; color: #1e293b; word-break: break-word; }
                .wd-value.muted { font-weight: 500; color: #64748b; font-size: .85rem; }
                .wd-tile-actions { display: flex; gap: 6px; flex-shrink: 0; }

                .wd-chip { display: inline-flex; align-items: center; gap: 7px; padding: 3px 11px 3px 4px; border-radius: 999px; background: #fff; border: 1px solid #e5e9f0; font-size: .78rem; font-weight: 700; color: #334155; }
                .wd-chip-av { width: 22px; height: 22px; border-radius: 50%; background: ${NAVY}; color: #fff; font-size: .58rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }

                .wd-select {
                    width: 100%; max-width: 190px; height: 34px; padding: 0 30px 0 12px; border: 1.5px solid #e5e9f0; border-radius: 10px; background-color: #fff;
                    font-size: .76rem; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; color: #334155; cursor: pointer; outline: 0;
                }
                .wd-select:focus { border-color: ${NAVY}; box-shadow: 0 0 0 3px rgba(43,58,103,.08); }
                .wd-select:disabled { opacity: .6; cursor: wait; }

                .wd-progress { height: 8px; border-radius: 8px; background: #e6eaf0; overflow: hidden; }
                .wd-progress > span { display: block; height: 100%; border-radius: 8px; transition: width .4s ease; }

                /* Checklist */
                .wd-cat { display: flex; align-items: center; gap: 10px; margin: 18px 0 10px; }
                // .wd-cat:first-child { margin-top: 0; }
                .wd-cat-name { font-size: .68rem; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; color: ${NAVY}; white-space: nowrap; }
                .wd-cat-line { flex: 1; height: 1px; background: #eef1f5; }
                .wd-cat-count { font-size: .66rem; font-weight: 700; color: #94a3b8; }
                .wd-item {
                    display: flex; align-items: center; gap: 12px; padding: 11px 14px; margin: 0; cursor: pointer; user-select: none;
                    background: #fff; border: 1.5px solid #eef1f5; border-radius: 12px; transition: all .15s ease;
                }
                .wd-item:hover { border-color: #d5dce8; background: #fafbfd; }
                .wd-item.done { background: #f1fbf4; border-color: #bfe6cb; }
                .wd-item input { width: 18px; height: 18px; accent-color: #198754; cursor: pointer; flex-shrink: 0; margin: 0; }
                .wd-item span { font-size: .84rem; font-weight: 600; color: #334155; }
                .wd-item.done span { color: #7b8794; text-decoration: line-through; font-weight: 500; }

                /* Location */
                .wd-map { height: 210px; border-radius: 14px; overflow: hidden; border: 1px solid #e5e9f0; margin-top: 12px; }
                .wd-map iframe { display: block; width: 100%; height: 100%; border: 0; }
            `}</style>

            <div className="row g-3">
                {/* ---------------- LEFT ---------------- */}
                <div className="col-lg-8 d-flex flex-column gap-3">
                    {/* Job information */}
                    <SectionCard icon="bi-briefcase" title="Job Information" subtitle="Status, crew and schedule for this work order">
                        <div className="wd-grid">
                            <Tile icon="bi-people" label="Assigned to">
                                {assignedGlaziers.length > 0 ? (
                                    <div className="d-flex align-items-center flex-wrap gap-2">
                                        {assignedGlaziers.map((glz) => (
                                            <span key={glz.id} className="wd-chip">
                                                <span className="wd-chip-av">{getInitials(glz.name)}</span>
                                                {glz.name}
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <span className="wd-value muted">Unassigned</span>
                                )}
                            </Tile>

                            <Tile icon="bi-calendar3" label="Scheduled date (site visit)">
                                {latestSiteVisit}
                            </Tile>

                            <Tile icon="bi-flag" label="Job status">
                                <select
                                    className="wd-select"
                                    value={currentStatus}
                                    disabled={isUpdating}
                                    onChange={(e) => {
                                        const newStatus = e.target.value;
                                        const newProg = newStatus === 'completed' ? 100 : currentProgress;
                                        handleUpdate(newStatus, newProg, checklist);
                                    }}
                                >
                                    <option value="pending">Pending</option>
                                    <option value="in_progress">In Progress</option>
                                    <option value="completed">Completed</option>
                                </select>
                            </Tile>

                            <Tile icon="bi-speedometer2" label={`Progress (${currentProgress}%)`}>
                                <div className="wd-progress mt-2">
                                    <span style={{ width: `${currentProgress}%`, backgroundColor: currentStatus === 'completed' ? '#198754' : NAVY }} />
                                </div>
                            </Tile>

                            <Tile icon="bi-card-text" label="Description" className="span-2">
                                <span className="wd-value muted" style={{ display: 'block', lineHeight: 1.5 }}>
                                    {order.description || "No description provided for this job."}
                                </span>
                            </Tile>
                        </div>
                    </SectionCard>

                    {/* Checklist */}
                    <SectionCard
                        icon="bi-list-check"
                        title="Work Order Checklist"
                        subtitle="Tick items as the job moves forward — progress updates automatically"
                        action={<Pill tone={doneCount === checklist.length ? 'success' : 'primary'}>{doneCount} / {checklist.length} done</Pill>}
                    >
                        {categories.map((cat) => {
                            const items = checklist.filter(item => item.category === cat);
                            const catDone = items.filter((i) => i.completed).length;
                            return (
                                <div key={cat}>
                                    <div className="wd-cat">
                                        <span className="wd-cat-name">{cat}</span>
                                        <span className="wd-cat-line" />
                                        <span className="wd-cat-count">{catDone}/{items.length}</span>
                                    </div>
                                    <div className="wd-grid">
                                        {items.map(item => (
                                            <label key={item.id} className={`wd-item ${item.completed ? 'done' : ''}`} htmlFor={`item-${item.id}`}>
                                                <input
                                                    type="checkbox"
                                                    checked={item.completed}
                                                    disabled={isUpdating}
                                                    onChange={() => toggleItem(item.id)}
                                                    id={`item-${item.id}`}
                                                />
                                                <span>{item.label}</span>
                                            </label>
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </SectionCard>
                </div>

                {/* ---------------- RIGHT ---------------- */}
                <div className="col-lg-4 d-flex flex-column gap-3">
                    {/* Location */}
                    <SectionCard
                        icon="bi-geo-alt"
                        title="Location"
                        action={
                            jobAddress && (
                                <>
                                    <button type="button" className="tk-icon-btn" title="Copy address" onClick={() => copyText(jobAddress, 'Address')}>
                                        <i className="bi bi-copy"></i>
                                    </button>
                                    <a
                                        className="tk-icon-btn"
                                        title="Open in Google Maps"
                                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(jobAddress)}`}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        <i className="bi bi-map"></i>
                                    </a>
                                </>
                            )
                        }
                    >
                        <div className="wd-value muted" style={{ lineHeight: 1.5 }}>{jobAddress || 'No address available'}</div>
                        {jobAddress && (
                            <div className="wd-map">
                                <iframe
                                    title="Work Order Location"
                                    src={`https://maps.google.com/maps?q=${encodeURIComponent(jobAddress)}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
                                    allowFullScreen
                                ></iframe>
                            </div>
                        )}
                    </SectionCard>

                    {/* Client contact */}
                    <SectionCard icon="bi-person-lines-fill" title="Client Contact">
                        <div className="d-flex flex-column gap-2">
                            <Tile icon="bi-person" label="Name">{clientName || 'N/A'}</Tile>

                            <Tile
                                icon="bi-telephone"
                                label="Phone"
                                actions={
                                    clientPhone && (
                                        <>
                                            <button type="button" className="tk-icon-btn" title="Copy phone" onClick={() => copyText(clientPhone, 'Phone number')}>
                                                <i className="bi bi-copy"></i>
                                            </button>
                                            <button type="button" className="tk-icon-btn" title="Call client" onClick={() => makeCall(clientPhone, clientName || 'Customer')}>
                                                <i className="bi bi-telephone-outbound"></i>
                                            </button>
                                        </>
                                    )
                                }
                            >
                                {clientPhone || 'N/A'}
                            </Tile>

                            {clientEmail && (
                                <Tile
                                    icon="bi-envelope"
                                    label="Email"
                                    actions={
                                        <>
                                            <button type="button" className="tk-icon-btn" title="Copy email" onClick={() => copyText(clientEmail, 'Email')}>
                                                <i className="bi bi-copy"></i>
                                            </button>
                                            <a className="tk-icon-btn" title="Send email" href={`mailto:${clientEmail}`}>
                                                <i className="bi bi-send"></i>
                                            </a>
                                        </>
                                    }
                                >
                                    {clientEmail}
                                </Tile>
                            )}
                        </div>
                    </SectionCard>
                </div>
            </div>
        </div>
    );
};

export default DetailsTab;