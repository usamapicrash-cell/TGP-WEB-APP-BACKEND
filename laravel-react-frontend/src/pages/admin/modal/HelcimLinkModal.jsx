import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { notify } from '../../../utils/notifier';
import ModalShell, { Field, Btn } from './ModalShell';

const HelcimLinkModal = ({ isOpen, onClose, leadId, remainingBalance, onSuccess }) => {
    // The amount starts at the remaining balance
    const [amount, setAmount] = useState(remainingBalance);
    const [description, setDescription] = useState('Payment for project services');
    const [loading, setLoading] = useState(false);

    // Whenever the modal opens, use the latest remaining balance
    useEffect(() => {
        if (isOpen) {
            setAmount(remainingBalance);
        }
    }, [isOpen, remainingBalance]);

    const handleAmountChange = (e) => {
        const val = e.target.value;

        // The user typed more than the balance: reset to the maximum
        if (parseFloat(val) > parseFloat(remainingBalance)) {
            notify.error(`Amount cannot exceed the remaining balance of $${remainingBalance}`);
            setAmount(remainingBalance);
            return;
        }

        setAmount(val);
    };

    const handleGenerateLink = async (e) => {
        e.preventDefault();

        // Final validation before submission
        if (amount <= 0) {
            return notify.error('Amount must be greater than 0');
        }

        if (parseFloat(amount) > parseFloat(remainingBalance) + 0.01) {
            return notify.error('Invalid amount: exceeds remaining balance');
        }

        setLoading(true);
        try {
            const { data } = await api.post(`/leads/${leadId}/helcim-link`, {
                amount: amount,
                description: description
            });

            notify.success('Payment link generated and sent!');
            if (data.checkout_url) {
                window.open(data.checkout_url, '_blank');
            }
            onSuccess();
            onClose();
        } catch (err) {
            notify.error(err.response?.data?.message || 'Failed to generate link');
        } finally {
            setLoading(false);
        }
    };

    return (
        <ModalShell
            show={isOpen}
            onClose={onClose}
            busy={loading}
            size="md"
            icon="bi-link-45deg"
            title="Helcim payment link"
            subtitle="Create a link and send it to the client"
            onSubmit={handleGenerateLink}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading} icon="bi-send">Create & send link</Btn>
                </>
            }
        >
            <Field
                label="Amount to charge"
                required
                htmlFor="hl-amount"
                right={<button type="button" className="tgp-link" onClick={() => setAmount(remainingBalance)}>Set max</button>}
                hint={`Balance remaining: $${remainingBalance}`}
            >
                <div className="tgp-money">
                    <b>$</b>
                    <input
                        id="hl-amount" type="number" step="0.01" className="tgp-input" required
                        value={amount} onChange={handleAmountChange} max={remainingBalance}
                    />
                </div>
            </Field>

            <Field label="Description" required htmlFor="hl-desc">
                <textarea
                    id="hl-desc" className="tgp-input" rows="3" required
                    placeholder="e.g. Deposit for glass installation"
                    value={description} onChange={(e) => setDescription(e.target.value)}
                />
            </Field>
        </ModalShell>
    );
};

export default HelcimLinkModal;