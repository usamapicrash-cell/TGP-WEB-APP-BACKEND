import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import { toast } from 'react-hot-toast';
import ModalShell, { Field, Btn } from './ModalShell';

const todayInput = () => new Date().toISOString().split('T')[0];

const ManualPaymentModal = ({ isOpen, onClose, leadId, onPaymentSuccess }) => {
    const [saving, setSaving] = useState(false);
    const [formData, setFormData] = useState({
        lead_id: '',
        amount: '',
        payment_method: 'Bank Transfer',
        payment_date: todayInput(),
        transaction_id: '',
        receipt: null,
        internal_notes: ''
    });

    // Keep the lead id in sync when the modal opens or the lead changes
    useEffect(() => {
        if (isOpen && leadId) {
            setFormData((prev) => ({ ...prev, lead_id: leadId }));
        }
    }, [isOpen, leadId]);

    const setField = (key) => (e) => setFormData((prev) => ({ ...prev, [key]: e.target.value }));

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!formData.lead_id) {
            return notify.error('Lead ID is missing. Please refresh.');
        }

        if (!formData.amount || formData.amount <= 0) {
            return notify.error('Please enter a valid amount');
        }

        const toastId = toast.loading('Processing manual payment & invoice...');
        setSaving(true);

        const data = new FormData();
        Object.keys(formData).forEach((key) => {
            if (formData[key] !== null && formData[key] !== '') {
                data.append(key, formData[key]);
            }
        });

        try {
            await api.post('/payments/manual', data, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            toast.success('Invoice created & payment recorded!', { id: toastId });
            onPaymentSuccess();
            onClose();
        } catch (err) {
            console.error('Payment Error:', err.response?.data);
            toast.error(err.response?.data?.message || 'Failed to process payment', { id: toastId });
        } finally {
            setSaving(false);
        }
    };

    return (
        <ModalShell
            show={isOpen}
            onClose={onClose}
            busy={saving}
            size="md"
            icon="bi-cash-coin"
            title="Record manual payment"
            subtitle="Cash, cheque or bank transfer. An invoice is created automatically."
            onSubmit={handleSubmit}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={saving}>Cancel</Btn>
                    <Btn type="submit" loading={saving} icon="bi-receipt">
                        {saving ? 'Processing...' : 'Record & generate invoice'}
                    </Btn>
                </>
            }
        >
            <div className="tgp-grid keep">
                <Field label="Amount" required htmlFor="mp-amount">
                    <div className="tgp-money">
                        <b>$</b>
                        <input
                            id="mp-amount" type="number" step="0.01" className="tgp-input" required
                            placeholder="0.00"
                            value={formData.amount} onChange={setField('amount')}
                        />
                    </div>
                </Field>
                <Field label="Payment date" htmlFor="mp-date">
                    <input id="mp-date" type="date" className="tgp-input" value={formData.payment_date} onChange={setField('payment_date')} />
                </Field>
            </div>

            <Field label="Payment method" htmlFor="mp-method">
                <select id="mp-method" className="tgp-input" value={formData.payment_method} onChange={setField('payment_method')}>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                    <option value="Cheque">Cheque</option>
                </select>
            </Field>

            <Field label="Reference / transaction ID" htmlFor="mp-ref">
                <input
                    id="mp-ref" type="text" className="tgp-input"
                    placeholder="e.g. Bank ref #"
                    value={formData.transaction_id} onChange={setField('transaction_id')}
                />
            </Field>

            <Field label="Attach slip (optional)" htmlFor="mp-file" hint="Image of the receipt or cheque">
                <input
                    id="mp-file" type="file" accept="image/*" className="tgp-input"
                    onChange={(e) => setFormData((prev) => ({ ...prev, receipt: e.target.files[0] }))}
                />
            </Field>
        </ModalShell>
    );
};

export default ManualPaymentModal;