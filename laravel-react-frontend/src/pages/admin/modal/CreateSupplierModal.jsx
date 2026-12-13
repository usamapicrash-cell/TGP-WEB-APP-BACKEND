import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import ModalShell, { Field, Btn } from './ModalShell';

const EMPTY_FORM = { name: '', email: '', phone: '', address: '' };

const CreateSupplierModal = ({ show, onClose, onSupplierCreated, selectedData }) => {
    const [loading, setLoading] = useState(false);
    const [formData, setFormData] = useState(EMPTY_FORM);
    const isEdit = !!selectedData;

    // Populate the form when editing, reset it when adding
    useEffect(() => {
        if (selectedData) {
            setFormData({
                name: selectedData.name || '',
                email: selectedData.email || '',
                phone: selectedData.phone || '',
                address: selectedData.address || ''
            });
        } else {
            setFormData(EMPTY_FORM);
        }
    }, [selectedData, show]);

    const setField = (key) => (e) => setFormData((prev) => ({ ...prev, [key]: e.target.value }));

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            if (isEdit) {
                await api.put(`/suppliers/${selectedData.id}`, formData);
                notify.success('Supplier updated successfully!');
            } else {
                await api.post('/suppliers', formData);
                notify.success('Supplier added successfully!');
            }
            onSupplierCreated();
            onClose();
        } catch (err) {
            notify.error(err.response?.data?.message || 'Action failed');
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
            icon="bi-building"
            title={isEdit ? 'Edit supplier' : 'Add new supplier'}
            subtitle={isEdit ? 'Update the supplier details' : 'Suppliers can be used on purchase orders and pricing requests'}
            onSubmit={handleSubmit}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading}>
                        {loading ? 'Saving...' : (isEdit ? 'Update supplier' : 'Save supplier')}
                    </Btn>
                </>
            }
        >
            <Field label="Company name" required htmlFor="sup-name">
                <input
                    id="sup-name" type="text" className="tgp-input" required
                    placeholder="e.g. ABC Glass Suppliers"
                    value={formData.name} onChange={setField('name')}
                />
            </Field>

            <div className="tgp-grid">
                <Field label="Email address" required htmlFor="sup-email">
                    <input
                        id="sup-email" type="email" className="tgp-input" required
                        placeholder="supplier@example.com"
                        value={formData.email} onChange={setField('email')}
                    />
                </Field>
                <Field label="Phone number" required htmlFor="sup-phone">
                    <input
                        id="sup-phone" type="text" className="tgp-input" required
                        placeholder="e.g. +1 (555) 000-0000"
                        value={formData.phone} onChange={setField('phone')}
                    />
                </Field>
            </div>

            <Field label="Office address" required htmlFor="sup-address">
                <textarea
                    id="sup-address" className="tgp-input" rows="3" required
                    placeholder="Enter office address"
                    value={formData.address} onChange={setField('address')}
                />
            </Field>
        </ModalShell>
    );
};

export default CreateSupplierModal;