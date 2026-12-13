import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import ModalShell, { Field, Btn } from './ModalShell';

const ICON_OPTIONS = [
    { label: 'General Visit', value: 'bi-geo-alt' },
    { label: 'Measurement', value: 'bi-rulers' },
    { label: 'Installation', value: 'bi-tools' },
    { label: 'Delivery', value: 'bi-truck' },
    { label: 'Repair', value: 'bi-wrench' },
    { label: 'Consultation', value: 'bi-chat-dots' }
];

const buildInitialForm = () => ({
    lead_id: '',
    title: '',
    type: 'site_visit',
    date: new Date().toISOString().split('T')[0],
    time: '09:00',
    end_time: '10:00',
    status: 'scheduled',
    description: '',
    icon: 'bi-calendar-check'
});

const ScheduleJobModal = ({ show, onClose, onSuccess }) => {
    const [loading, setLoading] = useState(false);
    const [jobs, setJobs] = useState([]); // jobs the visit can be attached to
    const [formData, setFormData] = useState(buildInitialForm);

    // Load the jobs when the modal opens
    useEffect(() => {
        if (show) {
            const fetchJobs = async () => {
                try {
                    const response = await api.get('/jobs');
                    // Works with and without Laravel pagination
                    const jobsData = response.data.data || response.data;
                    setJobs(jobsData);
                } catch (error) {
                    console.error('Error fetching jobs:', error);
                }
            };
            fetchJobs();
        }
    }, [show]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!formData.lead_id) {
            notify.error('Please select a job first.');
            return;
        }

        setLoading(true);
        try {
            // The lead id is part of the URL
            const response = await api.post(`/appointments/lead/${formData.lead_id}`, formData);
            notify.success('Site visit scheduled successfully!');
            if (onSuccess) onSuccess(response.data);
            onClose();
        } catch (error) {
            const errorMsg = error.response?.data?.message || 'Failed to schedule visit.';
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
            icon="bi-calendar-plus"
            title="Schedule new job"
            subtitle="Assign a site visit to an existing job"
            onSubmit={handleSubmit}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading}>{loading ? 'Processing...' : 'Confirm'}</Btn>
                </>
            }
        >
            <Field label="Which job?" required htmlFor="sj-job">
                <select id="sj-job" name="lead_id" required className="tgp-input" value={formData.lead_id} onChange={handleChange}>
                    <option value="">Select a job</option>
                    {jobs.filter((job) => job.lead).map((job) => (
                        <option key={job.lead.id} value={job.lead.id}>
                            #{job.job_number} - {job.lead.client_name}
                        </option>
                    ))}
                </select>
            </Field>

            <Field label="Job title" required htmlFor="sj-title">
                <input
                    id="sj-title" type="text" name="title" required className="tgp-input"
                    placeholder="e.g. Window replacement"
                    value={formData.title} onChange={handleChange}
                />
            </Field>

            <div className="tgp-grid">
                <Field label="Visit type" htmlFor="sj-icon">
                    <select id="sj-icon" name="icon" className="tgp-input" value={formData.icon} onChange={handleChange}>
                        {ICON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                </Field>
                <Field label="Status" htmlFor="sj-status">
                    <select id="sj-status" name="status" className="tgp-input" value={formData.status} onChange={handleChange}>
                        <option value="scheduled">Scheduled</option>
                        <option value="pending">Pending</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                    </select>
                </Field>
            </div>

            <Field label="Date" required htmlFor="sj-date">
                <input id="sj-date" type="date" name="date" required className="tgp-input" value={formData.date} onChange={handleChange} />
            </Field>

            <div className="tgp-grid keep">
                <Field label="Start time" required htmlFor="sj-start">
                    <input id="sj-start" type="time" name="time" required className="tgp-input" value={formData.time} onChange={handleChange} />
                </Field>
                <Field label="End time" htmlFor="sj-end">
                    <input id="sj-end" type="time" name="end_time" className="tgp-input" value={formData.end_time} onChange={handleChange} />
                </Field>
            </div>

            <Field label="Notes" htmlFor="sj-notes">
                <textarea
                    id="sj-notes" name="description" className="tgp-input" rows="2"
                    placeholder="Any specific instructions..."
                    value={formData.description} onChange={handleChange}
                />
            </Field>
        </ModalShell>
    );
};

export default ScheduleJobModal;