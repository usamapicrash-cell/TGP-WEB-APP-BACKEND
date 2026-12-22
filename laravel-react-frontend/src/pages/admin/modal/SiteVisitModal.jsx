import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import ModalShell, { Field, Btn } from './ModalShell';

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

const ICON_OPTIONS = [
    { label: 'General Visit', value: 'bi-geo-alt' },
    { label: 'Measurement', value: 'bi-rulers' },
    { label: 'Installation', value: 'bi-tools' },
    { label: 'Delivery', value: 'bi-truck' },
    { label: 'Repair', value: 'bi-wrench' },
    { label: 'Consultation', value: 'bi-chat-dots' }
];

const buildNewVisit = () => ({
    title: '',
    type: 'site_visit',
    date: getPacificNow().slice(0, 10),
    time: '09:00',
    end_time: '10:00',
    status: 'scheduled',
    description: '',
    icon: 'bi-calendar-check'
});

const SiteVisitModal = ({ show, onClose, visitData, leadId, onSuccess }) => {
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState(buildNewVisit);
    const isEdit = !!visitData;

    useEffect(() => {
        if (visitData) {
            setFormData({
                title: visitData.title || '',
                type: visitData.type || 'site_visit',
                date: visitData.date || '',
                time: visitData.time || '',
                end_time: visitData.end_time || '',
                status: visitData.status || 'scheduled',
                description: visitData.description || '',
                icon: visitData.icon || 'bi-calendar-check'
            });
        } else {
            setFormData(buildNewVisit());
        }
    }, [visitData, show]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);

        try {
            let response;
            if (isEdit) {
                // Was only the status changed? Then the client does not need another email.
                const isOnlyStatusChange =
                    visitData.status !== formData.status &&
                    visitData.date === formData.date &&
                    visitData.time === formData.time;

                const payload = {
                    ...formData,
                    skip_email: isOnlyStatusChange
                };

                response = await api.put(`/appointments/${visitData.id}`, payload);
                notify.success('Site visit updated successfully!');
            } else {
                response = await api.post(`/appointments/lead/${leadId}`, formData);
                notify.success('Site visit logged successfully!');
            }
            if (onSuccess) onSuccess(response.data);
            onClose();
        } catch (error) {
            const errorMsg = error.response?.data?.message || 'Failed to save site visit.';
            notify.error(errorMsg);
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
            icon="bi-geo-alt"
            title={isEdit ? 'Edit site visit' : 'Log new site visit'}
            subtitle={isEdit ? 'Change the date, time or status' : 'The client gets a confirmation message'}
            onSubmit={handleSubmit}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading}>
                        {loading ? 'Processing...' : (isEdit ? 'Save changes' : 'Log visit')}
                    </Btn>
                </>
            }
        >
            <Field label="Title" required htmlFor="sv-title">
                <input
                    id="sv-title" type="text" name="title" required className="tgp-input"
                    placeholder="e.g. Measurement for glass"
                    value={formData.title} onChange={handleChange}
                />
            </Field>

            <div className="tgp-grid">
                <Field label="Visit type" htmlFor="sv-icon">
                    <select id="sv-icon" name="icon" className="tgp-input" value={formData.icon} onChange={handleChange}>
                        {ICON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                </Field>
                <Field label="Status" htmlFor="sv-status">
                    <select id="sv-status" name="status" className="tgp-input" value={formData.status} onChange={handleChange}>
                        <option value="scheduled">Scheduled</option>
                        <option value="pending">Pending</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                    </select>
                </Field>
            </div>

            <Field label="Scheduled date (Pacific Time)" required htmlFor="sv-date">
                <input id="sv-date" type="date" name="date" required className="tgp-input" value={formData.date} onChange={handleChange} />
            </Field>

            <div className="tgp-grid keep">
                <Field label="Start time (Pacific)" required htmlFor="sv-start">
                    <input id="sv-start" type="time" name="time" required className="tgp-input" value={formData.time} onChange={handleChange} />
                </Field>
                <Field label="End time (Pacific)" htmlFor="sv-end">
                    <input id="sv-end" type="time" name="end_time" className="tgp-input" value={formData.end_time} onChange={handleChange} />
                </Field>
            </div>

            <Field label="Notes" htmlFor="sv-notes">
                <textarea
                    id="sv-notes" name="description" className="tgp-input" rows="3"
                    placeholder="Enter visit details..."
                    value={formData.description} onChange={handleChange}
                />
            </Field>
        </ModalShell>
    );
};

export default SiteVisitModal;