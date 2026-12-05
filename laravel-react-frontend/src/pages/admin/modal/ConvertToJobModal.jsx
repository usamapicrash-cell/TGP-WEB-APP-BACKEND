import React, { useState, useEffect, useRef } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';

const DEFAULT_JOB_DAYS = 7;

/* ---------- date helpers (hamesha LOCAL date, UTC shift se bachne ke liye) ---------- */
const pad = (n) => String(n).padStart(2, '0');

// Date -> "YYYY-MM-DD" (input[type=date] ka format)
const toInputDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const addDays = (d, days) => {
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    next.setDate(next.getDate() + days);
    return next;
};

// Lead ki date: lead.date, warna created_at, warna aaj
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
    const endDateEditedRef = useRef(false); // user ne end date khud badli to auto-update band

    // Modal har baar khulne par defaults dobara set karo (lead ki date + 7 din)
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

            // End date user ne khud nahi badli to start + 7 din rakho
            if (!endDateEditedRef.current && value) {
                const [y, m, d] = value.split('-').map(Number);
                next.end_date = toInputDate(addDays(new Date(y, m - 1, d), DEFAULT_JOB_DAYS));
            }
            // End date start se pehle nahi ho sakti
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
            notify.error("End date cannot be before the start date.");
            return;
        }

        setLoading(true);
        try {
            const res = await api.post(`/leads/${lead.id}/convert-to-job`, formData);
            if (onSuccess) {
                onSuccess(res.data);
            }

            onClose(); // Modal band karein

        } catch (err) {
            if (err.response?.status === 409) {
                notify.error("This lead has already been converted to a job!");
            } else {
                const errorMsg = err.response?.data?.message || "Failed to convert lead to job";
                notify.error(errorMsg);
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal show={show} onHide={onClose} centered size="md" className="border-0">
            <Modal.Header closeButton className="border-0 pb-0">
                <Modal.Title className="fw-bold fs-5">Convert Lead to Job</Modal.Title>
            </Modal.Header>

            <Form onSubmit={handleSubmit}>
                <Modal.Body className="py-4">
                    <p className="text-muted small mb-4">This action will create a new Work Order for <strong>{lead?.client_name}</strong>.</p>

                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-bold text-muted text-uppercase">Job Title</Form.Label>
                        <Form.Control
                            type="text"
                            required
                            className="shadow-none border-light-subtle py-2"
                            style={{ borderRadius: '8px' }}
                            value={formData.title}
                            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                        />
                    </Form.Group>

                    <Form.Group className="mb-3">
                        <Form.Label className="small fw-bold text-muted text-uppercase">Description</Form.Label>
                        <Form.Control
                            as="textarea"
                            rows={3}
                            className="shadow-none border-light-subtle"
                            style={{ borderRadius: '8px' }}
                            value={formData.description}
                            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                        />
                    </Form.Group>

                    <div className="row">
                        <div className="col-md-6">
                            <Form.Group className="mb-3">
                                <Form.Label className="small fw-bold text-muted text-uppercase">Start Date</Form.Label>
                                <Form.Control
                                    type="date"
                                    required
                                    className="shadow-none border-light-subtle"
                                    style={{ borderRadius: '8px' }}
                                    value={formData.start_date}
                                    onChange={(e) => handleStartDateChange(e.target.value)}
                                />
                            </Form.Group>
                        </div>
                        <div className="col-md-6">
                            <Form.Group className="mb-3">
                                <Form.Label className="small fw-bold text-muted text-uppercase">End Date (Expected)</Form.Label>
                                <Form.Control
                                    type="date"
                                    className="shadow-none border-light-subtle"
                                    style={{ borderRadius: '8px' }}
                                    min={formData.start_date || undefined}
                                    value={formData.end_date}
                                    onChange={(e) => handleEndDateChange(e.target.value)}
                                />
                            </Form.Group>
                        </div>
                    </div>
                </Modal.Body>

                <Modal.Footer className="border-0 pt-0 pb-4 justify-content-center">
                    <Button variant="light" onClick={onClose} className="px-4 fw-bold text-muted shadow-none border-0 mr-2" style={{ borderRadius: '8px' }}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        disabled={loading}
                        className="px-5 fw-bold shadow-none border-0"
                        style={{ backgroundColor: '#2b3a67', borderRadius: '8px' }}
                    >
                        {loading ? 'Converting...' : 'Create Job'}
                    </Button>
                </Modal.Footer>
            </Form>
        </Modal>
    );
};

export default ConvertToJobModal;