import React, { useState, useEffect, useRef } from 'react';
import api from '../../../api/axios';
import { alert, notify } from '../../../utils/notifier';
import ModalShell, { Field, Section, Btn } from './ModalShell';

const GOOGLE_API_KEY = 'AIzaSyDipA9Tq4jdrydAMqhkOCEzeqDCZR3Q5co';
const LEAD_SOURCES = ['Website', 'Call', 'Email', 'Manual'];

const INITIAL_FORM = {
    client_name: '',
    company: '',
    phone: '',
    email: '',
    address: '',
    job_address: '',
    care_of: '',
    source: 'Website',
    type: '', // lead_type_id
    value: '',
    status: 'lead'
};

const EditLeadModal = ({ show, onClose, lead, onLeadUpdated }) => {
    const [loading, setLoading] = useState(false);
    const [leadTypes, setLeadTypes] = useState([]);
    const [sameAddress, setSameAddress] = useState(false);
    const [formData, setFormData] = useState(INITIAL_FORM);

    // Refs for Google Autocomplete
    const addressInputRef = useRef(null);
    const jobAddressInputRef = useRef(null);

    // Pre-fill the form with the lead's existing data whenever the modal opens
    useEffect(() => {
        if (show && lead) {
            setFormData({
                client_name: lead.client_name || '',
                company: lead.company || '',
                phone: lead.phone || '',
                email: lead.email || '',
                address: lead.address || '',
                job_address: lead.job_address || '',
                care_of: lead.care_of || lead.client_name || '',
                source: lead.source || 'Website',
                type: lead.lead_type?.id || lead.type || '',
                value: lead.value ?? '',
                status: lead.status || 'lead'
            });
            setSameAddress(!!lead.address && lead.address === lead.job_address);
        }
    }, [show, lead]);

    // Google Maps Autocomplete
    useEffect(() => {
        if (!show) return;

        const loadGoogleMaps = () => {
            if (window.google) {
                initAutocomplete();
                return;
            }
            const script = document.createElement('script');
            script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_API_KEY}&libraries=places`;
            script.async = true;
            script.onload = () => initAutocomplete();
            document.body.appendChild(script);
        };

        const initAutocomplete = () => {
            if (!addressInputRef.current || !jobAddressInputRef.current) return;

            const options = { types: ['address'] };

            const autocompleteAddr = new window.google.maps.places.Autocomplete(addressInputRef.current, options);
            autocompleteAddr.addListener('place_changed', () => {
                const place = autocompleteAddr.getPlace();
                const value = place.formatted_address || place.name;
                setFormData((prev) => {
                    const newState = { ...prev, address: value };
                    if (sameAddress) newState.job_address = value;
                    return newState;
                });
            });

            const autocompleteJob = new window.google.maps.places.Autocomplete(jobAddressInputRef.current, options);
            autocompleteJob.addListener('place_changed', () => {
                const place = autocompleteJob.getPlace();
                const value = place.formatted_address || place.name;
                setFormData((prev) => ({ ...prev, job_address: value }));
            });
        };

        loadGoogleMaps();
    }, [show, sameAddress]);

    useEffect(() => {
        if (show) {
            api.get('/lead-types').then((res) => {
                setLeadTypes(res.data);
            }).catch((err) => {
                console.error('Error fetching types', err);
                notify.error('Could not load lead types.');
            });
        }
    }, [show]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => {
            const newState = { ...prev, [name]: value };
            if (sameAddress && name === 'address') newState.job_address = value;
            return newState;
        });
    };

    const handleSameAddressToggle = (e) => {
        const checked = e.target.checked;
        setSameAddress(checked);
        if (checked) setFormData((prev) => ({ ...prev, job_address: prev.address }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);

        const submissionData = {
            client_name: formData.client_name,
            care_of: formData.care_of ? formData.care_of.trim() : null,
            phone: formData.phone,
            company: formData.company || null,
            email: formData.email || null,
            address: formData.address || null,
            job_address: formData.job_address || null,
            source: formData.source,
            type: formData.type || null,
            value: formData.value === '' ? null : formData.value,
        };

        try {
            await api.patch(`/leads/${lead.id}`, submissionData);
            notify.success('Lead updated successfully! 🎉');
            onLeadUpdated();
            onClose();
            // Full page refresh so every part of the UI reflects the updated lead data.
            window.location.reload();
        } catch (err) {
            console.error('Submission Error:', err.response?.data);
            const serverMessage = err.response?.data?.message;
            const validationErrors = err.response?.data?.errors
                ? Object.values(err.response.data.errors).flat().join('\n')
                : '';

            alert.error(
                'Update Failed',
                validationErrors || serverMessage || 'Could not update the lead.'
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <ModalShell
            show={show}
            onClose={onClose}
            busy={loading}
            size="lg"
            icon="bi-pencil-square"
            title="Edit lead"
            subtitle="Update the client and job details"
            onSubmit={handleSubmit}
            noValidate
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading}>{loading ? 'Saving...' : 'Update lead'}</Btn>
                </>
            }
        >
            <Section>Basic information</Section>
            <div className="tgp-grid">
                <Field label="Full name" required htmlFor="el-name">
                    <input id="el-name" required name="client_name" value={formData.client_name} onChange={handleChange} type="text" className="tgp-input" placeholder="e.g. John Doe" />
                </Field>
                <Field label="Company (optional)" htmlFor="el-company">
                    <input id="el-company" name="company" value={formData.company} onChange={handleChange} type="text" className="tgp-input" placeholder="Company name" />
                </Field>
                <Field label="Phone number" required htmlFor="el-phone">
                    <input id="el-phone" required name="phone" value={formData.phone} onChange={handleChange} type="text" className="tgp-input" placeholder="(000) 999-0000" />
                </Field>
                <Field label="Email address" htmlFor="el-email">
                    <input id="el-email" name="email" value={formData.email} onChange={handleChange} type="email" className="tgp-input" placeholder="doe@example.com" />
                </Field>
                <Field label="Estimated quote value" htmlFor="el-value" className="tgp-full">
                    <div className="tgp-money">
                        <b>$</b>
                        <input id="el-value" name="value" value={formData.value} onChange={handleChange} type="number" className="tgp-input" placeholder="Leave empty if unknown" />
                    </div>
                </Field>
            </div>

            <Section>Address information</Section>
            <Field label="Primary address" htmlFor="el-address">
                <input
                    id="el-address" ref={addressInputRef} name="address" value={formData.address}
                    onChange={handleChange} type="text" className="tgp-input" placeholder="Street, city, zip" autoComplete="off"
                />
            </Field>

            <label className="tgp-check">
                <input type="checkbox" checked={sameAddress} onChange={handleSameAddressToggle} />
                Job site is the same as the primary address
            </label>

            <Field label="Care of (C/O) name" htmlFor="el-care">
                <input
                    id="el-care" name="care_of" value={formData.care_of} onChange={handleChange} type="text" className="tgp-input"
                    placeholder={formData.client_name || 'e.g. Site manager / point of contact name'}
                />
            </Field>

            <Field label="Job site address" htmlFor="el-job-address">
                <input
                    id="el-job-address" ref={jobAddressInputRef} name="job_address" value={formData.job_address}
                    onChange={handleChange} disabled={sameAddress} type="text" className="tgp-input"
                    placeholder="Actual work location" autoComplete="off"
                />
            </Field>

            <Section>Lead source</Section>
            <div className="tgp-pills">
                {LEAD_SOURCES.map((src) => (
                    <label className="tgp-pill" key={src}>
                        <input type="radio" name="source" value={src} checked={formData.source === src} onChange={handleChange} />
                        <span>{src}</span>
                    </label>
                ))}
            </div>

            <Section>Work types</Section>
            {leadTypes.length > 0 ? (
                <div className="tgp-pills" style={{ marginBottom: 0 }}>
                    {leadTypes.map((type) => (
                        <label className="tgp-pill" key={type.id}>
                            <input type="radio" name="type" value={type.id} checked={formData.type == type.id} onChange={handleChange} />
                            <span>{type.name}</span>
                        </label>
                    ))}
                </div>
            ) : (
                <div className="tgp-note"><i className="bi bi-info-circle"></i><span>No types defined. Go to "Project Types" to add some.</span></div>
            )}
        </ModalShell>
    );
};

export default EditLeadModal;