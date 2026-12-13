import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { notify, alert } from '../../../utils/notifier';
import ModalShell, { Field, Btn } from './ModalShell';

const DEFAULT_PASSWORD = 'password123';

const CreateGlazierModal = ({ show, onClose, onGlazierCreated, selectedData }) => {
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        password: DEFAULT_PASSWORD
    });
    const isEdit = !!selectedData;

    // Fill the form when editing, reset it for a new glazier
    useEffect(() => {
        if (selectedData) {
            setFormData({
                name: selectedData.name || '',
                email: selectedData.email || '',
                phone: selectedData.phone || '',
                password: '' // left empty when editing
            });
        } else {
            setFormData({ name: '', email: '', phone: '', password: DEFAULT_PASSWORD });
        }
    }, [selectedData, show]);

    const setField = (key) => (e) => setFormData((prev) => ({ ...prev, [key]: e.target.value }));

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            if (isEdit) {
                await api.put(`/users/${selectedData.id}`, formData);
                notify.success('Glazier updated successfully! 📝');
            } else {
                await api.post('/glaziers', formData);
                notify.success('Glazier created successfully! 🛠️');
            }

            onGlazierCreated(); // refresh the table
            onClose();
        } catch (err) {
            const errorMsg = err.response?.data?.message || 'Action failed';
            alert.error('Error', errorMsg);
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
            zIndex={2020}
            icon="bi-person-gear"
            title={isEdit ? 'Edit glazier' : 'Create new glazier'}
            subtitle={isEdit ? 'Update the glazier details' : 'The glazier can sign in with the email below'}
            onSubmit={handleSubmit}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading}>
                        {loading ? 'Saving...' : (isEdit ? 'Update glazier' : 'Create glazier')}
                    </Btn>
                </>
            }
        >
            <Field label="Full name" required htmlFor="gl-name">
                <input
                    id="gl-name" required type="text" className="tgp-input"
                    placeholder="e.g. Mike Ross"
                    value={formData.name} onChange={setField('name')}
                />
            </Field>

            <div className="tgp-grid">
                <Field label="Email address" required htmlFor="gl-email">
                    <input
                        id="gl-email" required type="email" className="tgp-input"
                        placeholder="mike@example.com"
                        value={formData.email} onChange={setField('email')}
                    />
                </Field>
                <Field label="Phone number" htmlFor="gl-phone">
                    <input
                        id="gl-phone" type="text" className="tgp-input"
                        placeholder="e.g. +1 (555) 000-0000"
                        value={formData.phone} onChange={setField('phone')}
                    />
                </Field>
            </div>

            {!isEdit && (
                <div className="tgp-note tgp-note-info">
                    <i className="bi bi-shield-lock"></i>
                    <span>
                        New glazier accounts start with the default password <code>{DEFAULT_PASSWORD}</code>.
                        Ask them to change it after the first sign in.
                    </span>
                </div>
            )}
        </ModalShell>
    );
};

export default CreateGlazierModal;