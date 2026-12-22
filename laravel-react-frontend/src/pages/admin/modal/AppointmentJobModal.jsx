
import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { toast } from 'react-hot-toast';
import ModalShell, { Field, Btn } from './ModalShell';

const TIMEZONE = 'America/Los_Angeles';

const getPacificDate = () => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(new Date());

    const values = Object.fromEntries(
        parts.map(part => [part.type, part.value])
    );

    return `${values.year}-${values.month}-${values.day}`;
};

const EMPTY_FORM = {
    lead_id: '',
    title: '',
    type: 'appointment',
    date: '',
    time: '',
    status: 'scheduled',
    timezone: TIMEZONE
};

const AppointmentJobModal = ({ show, onClose, onSuccess }) => {
    const [loading, setLoading] = useState(false);
    const [leads, setLeads] = useState([]);
    const [formData, setFormData] = useState(EMPTY_FORM);

    useEffect(() => {
        if (show) {
            setFormData({
                ...EMPTY_FORM,
                date: getPacificDate()
            });

            const fetchLeads = async () => {
                try {
                    const response = await api.get('/leads');
                    const leadsData = response.data.data || response.data;
                    setLeads(leadsData);
                } catch (error) {
                    console.error('Error fetching leads:', error);
                }
            };

            fetchLeads();
        }
    }, [show]);

    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!formData.lead_id) {
            toast.error('Please select a job first.');
            return;
        }

        setLoading(true);
        const toastId = toast.loading('Scheduling...');

        try {
            const payload = {
                ...formData,
                timezone: TIMEZONE
            };

            const response = await api.post(
                `/leads/${formData.lead_id}/appointments`,
                payload
            );

            toast.success('Appointment scheduled!', { id: toastId });

            if (onSuccess) onSuccess(response.data);

            onClose();

        } catch (error) {
            const errorMsg =
                error.response?.data?.message || 'Failed to schedule.';

            toast.error(errorMsg, { id: toastId });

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
            icon="bi-calendar-check"
            title="Schedule new appointment"
            subtitle="Assign a slot to an existing lead"
            onSubmit={handleSubmit}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>
                        Cancel
                    </Btn>

                    <Btn type="submit" loading={loading}>
                        {loading ? 'Processing...' : 'Confirm appointment'}
                    </Btn>
                </>
            }
        >
            <Field label="Select lead" required htmlFor="ap-lead">
                <select
                    id="ap-lead"
                    name="lead_id"
                    required
                    className="tgp-input"
                    value={formData.lead_id}
                    onChange={handleChange}
                >
                    <option value="">Choose a lead...</option>

                    {leads.map(item => (
                        <option key={item.id} value={item.id}>
                            #{item.lead_number} - {item.client_name || 'No name'}
                        </option>
                    ))}
                </select>
            </Field>

            <Field label="Type" required htmlFor="ap-type">
                <select
                    id="ap-type"
                    name="type"
                    className="tgp-input"
                    value={formData.type}
                    onChange={handleChange}
                >
                    <option value="appointment">General appointment</option>
                </select>
            </Field>

            <Field label="Title / reason" required htmlFor="ap-title">
                <input
                    id="ap-title"
                    type="text"
                    name="title"
                    required
                    className="tgp-input"
                    placeholder="e.g. Measurement or consultation"
                    value={formData.title}
                    onChange={handleChange}
                />
            </Field>

            <div className="tgp-grid keep">
                <Field label="Date (Pacific Time)" required htmlFor="ap-date">
                    <input
                        id="ap-date"
                        type="date"
                        name="date"
                        required
                        className="tgp-input"
                        value={formData.date}
                        onChange={handleChange}
                    />
                </Field>

                <Field label="Time (Pacific Time)" required htmlFor="ap-time">
                    <input
                        id="ap-time"
                        type="time"
                        name="time"
                        required
                        className="tgp-input"
                        value={formData.time}
                        onChange={handleChange}
                    />
                </Field>
            </div>

            <small className="text-muted">
                All appointments are scheduled in Oregon Pacific Time (PST/PDT).
            </small>
        </ModalShell>
    );
};

export default AppointmentJobModal;
