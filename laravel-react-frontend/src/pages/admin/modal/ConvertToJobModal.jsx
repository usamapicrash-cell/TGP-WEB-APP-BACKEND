import React, { useState, useEffect, useRef } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import ModalShell, { Field, Btn } from './ModalShell';

const DEFAULT_JOB_DAYS = 7;

/* ---------- date helpers (always LOCAL dates, to avoid UTC shifts) ---------- */
const pad = (n) => String(n).padStart(2, '0');

// Date -> "YYYY-MM-DD" (the input[type=date] format)
const toInputDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const addDays = (d, days) => {
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    next.setDate(next.getDate() + days);
    return next;
};

// The lead's date: lead.date, otherwise created_at, otherwise today
const getLeadDate = (lead) => {
    const raw = lead?.date || lead?.created_at;
    if (raw) {
        const iso = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));

        const parsed = new Date(raw);
        if (!Number.isNaN(parsed.getTime())) {
            return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
        }
    }
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

const buildDefaults = (lead) => {
    const start = getLeadDate(lead);
    return {
        title: lead?.gjob ? lead.gjob.title : '',
        description: lead?.gjob ? lead.gjob.description : '',
        start_date: toInputDate(start),
        end_date: toInputDate(addDays(start, DEFAULT_JOB_DAYS)),
    };
};

const ConvertToJobModal = ({ show, onClose, lead, onSuccess }) => {
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState(() => buildDefaults(lead));
    const endDateEditedRef = useRef(false); // once the user edits the end date, stop auto-updating it

    // Every time the modal opens, reset to the defaults (lead date + 7 days)
    useEffect(() => {
        if (show) {
            endDateEditedRef.current = false;
            setFormData(buildDefaults(lead));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [show, lead?.id]);

    const handleStartDateChange = (value) => {
        setFormData((prev) => {
            const next = { ...prev, start_date: value };

            // End date not edited by the user: keep it at start + 7 days
            if (!endDateEditedRef.current && value) {
                const [y, m, d] = value.split('-').map(Number);
                next.end_date = toInputDate(addDays(new Date(y, m - 1, d), DEFAULT_JOB_DAYS));
            }
            // The end date can never be before the start date
            else if (value && prev.end_date && prev.end_date < value) {
                next.end_date = value;
            }
            return next;
        });
    };

    const handleEndDateChange = (value) => {
        endDateEditedRef.current = true;
        setFormData((prev) => ({ ...prev, end_date: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (formData.end_date && formData.start_date && formData.end_date < formData.start_date) {
            notify.error('End date cannot be before the start date.');
            return;
        }

        setLoading(true);
        try {
            const res = await api.post(`/leads/${lead.id}/convert-to-job`, formData);
            if (onSuccess) {
                onSuccess(res.data);
            }

            onClose();
        } catch (err) {
            if (err.response?.status === 409) {
                notify.error('This lead has already been converted to a job!');
            } else {
                const errorMsg = err.response?.data?.message || 'Failed to convert lead to job';
                notify.error(errorMsg);
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <ModalShell
            show={show}
            onClose={onClose}
            busy={loading}
            size="md"
            icon="bi-briefcase"
            title="Convert lead to job"
            subtitle={lead?.client_name ? `A new work order will be created for ${lead.client_name}` : 'A new work order will be created'}
            onSubmit={handleSubmit}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading}>{loading ? 'Converting...' : 'Create job'}</Btn>
                </>
            }
        >
            <Field label="Job title" required htmlFor="cj-title">
                <input
                    id="cj-title" type="text" required className="tgp-input"
                    value={formData.title || ''}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                />
            </Field>

            <Field label="Description" htmlFor="cj-desc">
                <textarea
                    id="cj-desc" rows={3} className="tgp-input"
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
            </Field>

            <div className="tgp-grid">
                <Field label="Start date" required htmlFor="cj-start">
                    <input
                        id="cj-start" type="date" required className="tgp-input"
                        value={formData.start_date}
                        onChange={(e) => handleStartDateChange(e.target.value)}
                    />
                </Field>
                <Field label="End date (expected)" htmlFor="cj-end">
                    <input
                        id="cj-end" type="date" className="tgp-input"
                        min={formData.start_date || undefined}
                        value={formData.end_date}
                        onChange={(e) => handleEndDateChange(e.target.value)}
                    />
                </Field>
            </div>
        </ModalShell>
    );
};

export default ConvertToJobModal;