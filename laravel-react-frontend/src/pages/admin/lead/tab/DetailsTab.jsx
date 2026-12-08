import React, { useState, useEffect } from 'react';
import api from '../../../../api/axios';
import StatusHandler from '../../../../components/StatusHandler';
import { toast } from 'react-hot-toast';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';

const copyText = (text) => {
    if (!text) return;
    navigator.clipboard?.writeText(String(text)).then(
        () => toast.success('Copied'),
        () => toast.error('Could not copy')
    );
};

const mapsLink = (q) => `https://maps.google.com/?q=${encodeURIComponent(q)}`;

// Ek info row: icon tile + label + value + optional copy / open actions
const InfoRow = ({ icon, label, children, copy, href, hrefIcon = 'bi-box-arrow-up-right', hrefTitle = 'Open' }) => (
    <div className="dt-row">
        <span className="dt-row-icon"><i className={`bi ${icon}`}></i></span>
        <div className="dt-row-body">
            <span className="dt-row-label">{label}</span>
            <div className="dt-row-value">{children}</div>
        </div>
        {(copy || href) && (
            <div className="dt-row-actions">
                {copy && (
                    <button type="button" onClick={() => copyText(copy)} title="Copy">
                        <i className="bi bi-copy"></i>
                    </button>
                )}
                {href && (
                    <a href={href} target="_blank" rel="noreferrer" title={hrefTitle}>
                        <i className={`bi ${hrefIcon}`}></i>
                    </a>
                )}
            </div>
        )}
    </div>
);

const DetailsTab = ({ leadId }) => {
    const [lead, setLead] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchLeadDetails = async () => {
            setLoading(true);
            try {
                const { data } = await api.get(`/leads/${leadId}`);
                setLead(data);
            } catch (err) {
                setError(err);
            } finally {
                setLoading(false);
            }
        };
        if (leadId) fetchLeadDetails();
    }, [leadId]);

    const primary = lead?.address || '';
    const jobSite = lead?.job_address || lead?.address || '';
    const sameAsPrimary = !lead?.job_address || lead?.job_address === lead?.address;
    const valueNum = parseFloat(lead?.value);

    return (
        <StatusHandler loading={loading} error={error} data={lead}>
            <div className="dt-grid">
                {/* ---------------- Client information ---------------- */}
                <div className="dt-card">
                    <div className="dt-card-head">
                        <span className="dt-head-icon"><i className="bi bi-person-lines-fill"></i></span>
                        <span className="dt-card-title">Client information</span>
                    </div>
                    <div className="dt-rows two">
                        <InfoRow icon="bi-person" label="Client name" copy={lead?.client_name}>
                            <span className="dt-strong">{lead?.client_name || '—'}</span>
                        </InfoRow>

                        <InfoRow icon="bi-building" label="Company" copy={lead?.company}>
                            <span className="dt-strong">{lead?.company || 'Private client'}</span>
                        </InfoRow>

                        <InfoRow
                            icon="bi-telephone" label="Phone number" copy={lead?.phone}
                            href={lead?.phone ? `tel:${lead.phone}` : null} hrefIcon="bi-telephone-outbound" hrefTitle="Call"
                        >
                            {lead?.phone ? <span className="dt-mono">{lead.phone}</span> : <span className="dt-empty">Not provided</span>}
                        </InfoRow>

                        <InfoRow
                            icon="bi-envelope" label="Email address" copy={lead?.email}
                            href={lead?.email ? `mailto:${lead.email}` : null} hrefIcon="bi-send" hrefTitle="Send email"
                        >
                            {/* Note: Ensure your backend returns email or adjust field name */}
                            {lead?.email ? <span className="dt-link text-truncate">{lead.email}</span> : <span className="dt-empty">N/A</span>}
                        </InfoRow>
                    </div>
                </div>

                {/* ---------------- Address information ---------------- */}
                <div className="dt-card">
                    <div className="dt-card-head">
                        <span className="dt-head-icon"><i className="bi bi-geo-alt"></i></span>
                        <span className="dt-card-title">Address information</span>
                    </div>
                    <div className="dt-rows">
                        <InfoRow
                            icon="bi-geo-alt" label="Primary address" copy={primary}
                            href={primary ? mapsLink(primary) : null} hrefIcon="bi-map" hrefTitle="Open in Maps"
                        >
                            {primary ? <span className="dt-strong">{primary}</span> : <span className="dt-empty">No address provided</span>}
                        </InfoRow>

                        <InfoRow
                            icon="bi-pin-map" label="Job site address" copy={jobSite}
                            href={jobSite ? mapsLink(jobSite) : null} hrefIcon="bi-map" hrefTitle="Open in Maps"
                        >
                            <span className="dt-strong">{jobSite || <span className="dt-empty">No address provided</span>}</span>
                            {jobSite && sameAsPrimary && <span className="dt-tag">Same as primary</span>}
                            {lead?.care_of && (
                                <div className="dt-careof"><i className="bi bi-person-badge"></i> Care of: <b>{lead.care_of}</b></div>
                            )}
                        </InfoRow>
                    </div>
                </div>

                {/* ---------------- Lead details (full width) ---------------- */}
                <div className="dt-card dt-wide">
                    <div className="dt-card-head">
                        <span className="dt-head-icon"><i className="bi bi-clipboard-data"></i></span>
                        <span className="dt-card-title">Lead details</span>
                    </div>
                    <div className="dt-facts">
                        <div className="dt-fact">
                            <span>Lead number</span>
                            <b className="dt-mono">{lead?.lead_number || '—'}</b>
                        </div>
                        <div className="dt-fact">
                            <span>Project type</span>
                            <b>{lead?.lead_type?.name || 'General'}</b>
                        </div>
                        <div className="dt-fact">
                            <span>Source</span>
                            <b>{lead?.source || 'Manual'}</b>
                        </div>
                        <div className="dt-fact">
                            <span>Value</span>
                            <b>{!Number.isNaN(valueNum) && valueNum > 0 ? `$${valueNum.toLocaleString()}` : '—'}</b>
                        </div>
                        <div className="dt-fact">
                            <span>Date</span>
                            <b>{lead?.date || '—'}</b>
                        </div>
                    </div>
                </div>
            </div>

            <style>{`
                .dt-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
                .dt-wide { grid-column: 1 / -1; }
                .dt-card {
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px; padding: 16px 18px; min-width: 0;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                }
                .dt-card-head { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
                .dt-head-icon {
                    width: 34px; height: 34px; border-radius: 11px; display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-size: 1rem;
                }
                .dt-card-title { font-size: .68rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }

                .dt-rows { display: grid; grid-template-columns: 1fr; gap: 10px; }
                .dt-rows.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                .dt-row {
                    display: flex; align-items: flex-start; gap: 12px; padding: 10px 12px; min-width: 0;
                    background: #f8fafc; border: 1px solid #eef1f5; border-radius: 14px; transition: border-color .15s ease, background-color .15s ease;
                }
                .dt-row:hover { background: #fff; border-color: rgba(43,58,103,.2); }
                .dt-row-icon {
                    width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0; font-size: .95rem;
                    display: inline-flex; align-items: center; justify-content: center; background: #fff; color: #94a3b8; border: 1px solid #eef1f5;
                }
                .dt-row-body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
                .dt-row-label { font-size: .64rem; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: #94a3b8; }
                .dt-row-value { font-size: .88rem; color: ${DARK_TEXT}; line-height: 1.35; margin-top: 2px; word-break: break-word; }
                .dt-strong { font-weight: 600; color: ${DARK_TEXT}; }
                .dt-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 600; }
                .dt-link { display: block; color: ${BRAND_BLUE}; font-weight: 500; }
                .dt-empty { color: #b0b9c6; font-style: italic; font-size: .82rem; }
                .dt-tag {
                    display: inline-flex; margin-left: 8px; padding: 2px 9px; border-radius: 999px; background: #eceff3; color: #64748b;
                    font-size: .62rem; font-weight: 700; letter-spacing: .03em; vertical-align: middle;
                }
                .dt-careof { margin-top: 4px; font-size: .76rem; color: #7b8794; }
                .dt-careof i { margin-right: 5px; color: #b0b9c6; }
                .dt-careof b { color: ${DARK_TEXT}; font-weight: 600; }

                .dt-row-actions { display: flex; gap: 2px; flex-shrink: 0; }
                .dt-row-actions button, .dt-row-actions a {
                    width: 30px; height: 30px; border: 0; border-radius: 9px; background: transparent; color: #94a3b8;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .85rem; text-decoration: none;
                    transition: background-color .15s ease, color .15s ease;
                }
                .dt-row-actions button:hover, .dt-row-actions a:hover { background: ${BRAND_TINT}; color: ${BRAND_NAVY}; }

                .dt-facts { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
                .dt-fact { padding: 10px 14px; background: #f8fafc; border: 1px solid #eef1f5; border-radius: 14px; min-width: 0; }
                .dt-fact span { display: block; font-size: .64rem; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: #94a3b8; }
                .dt-fact b { display: block; margin-top: 2px; font-size: .9rem; font-weight: 700; color: ${DARK_TEXT}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

                @media (max-width: 1199.98px) {
                    .dt-facts { grid-template-columns: repeat(3, minmax(0, 1fr)); }
                    .dt-rows.two { grid-template-columns: 1fr; }
                }
                @media (max-width: 991.98px) {
                    .dt-grid { grid-template-columns: 1fr; }
                }
                @media (max-width: 575.98px) {
                    .dt-card { padding: 14px; border-radius: 16px; }
                    .dt-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                    .dt-row { padding: 10px; gap: 10px; }
                }
            `}</style>
        </StatusHandler>
    );
};

export default DetailsTab;