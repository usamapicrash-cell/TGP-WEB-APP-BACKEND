import React, { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';
import api from '../../../api/axios';
import ModalShell, { Field, Btn } from './ModalShell';

const HelcimIframeModal = ({ isOpen, onClose, leadId, remainingBalance, onSuccess }) => {
    const [amount, setAmount] = useState(remainingBalance || 0);
    const [loading, setLoading] = useState(false);
    const [checkoutToken, setCheckoutToken] = useState(null);

    // Start from the latest balance every time the modal opens
    useEffect(() => {
        if (isOpen) setAmount(remainingBalance || 0);
    }, [isOpen, remainingBalance]);

    useEffect(() => {
        // 1. Load the Helcim script once
        const existingScript = document.getElementById('helcim-start-js');
        if (!existingScript) {
            const script = document.createElement('script');
            script.id = 'helcim-start-js';
            script.src = 'https://secure.helcim.app/helcim-pay/services/start.js';
            script.type = 'text/javascript';
            script.async = true;
            document.head.appendChild(script);
        }

        // 2. Listen for payment events
        const handleMessage = (event) => {
            const identifier = 'helcim-pay-js-' + checkoutToken;

            if (event.data.eventName === identifier) {
                if (event.data.eventStatus === 'SUCCESS') {
                    toast.success('Payment Successful!');
                    onSuccess(JSON.parse(event.data.eventMessage)); // parse the success response
                    onClose();
                } else if (event.data.eventStatus === 'ABORTED') {
                    toast.error('Transaction Failed: ' + event.data.eventMessage);
                }
            }
        };

        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, [checkoutToken]);

    const handleProcessPayment = async (e) => {
        e.preventDefault();

        if (typeof window.appendHelcimPayIframe !== 'function') {
            toast.error('Helcim library is loading... please try again in a second.');
            return;
        }

        setLoading(true);
        try {
            const { data } = await api.post(`/leads/${leadId}/helcim-link`, {
                amount: parseFloat(amount)
            });

            const token = data.checkout_token || (data.data && data.data.checkout_token);

            if (token) {
                setCheckoutToken(token);
                window.appendHelcimPayIframe(token);
            } else {
                toast.error('Invalid token received from server');
            }
        } catch (error) {
            toast.error('Server error while initializing payment');
        } finally {
            setLoading(false);
        }
    };

    const hasBalance = remainingBalance !== undefined && remainingBalance !== null && remainingBalance !== '';

    return (
        <ModalShell
            show={isOpen}
            onClose={onClose}
            busy={loading}
            size="sm"
            icon="bi-credit-card-2-front"
            title="Secure payment"
            subtitle="Take a card payment now"
            onSubmit={handleProcessPayment}
            footer={
                <Btn type="submit" variant="success" block loading={loading} icon="bi-lock-fill">
                    {loading ? 'Preparing...' : 'Pay now'}
                </Btn>
            }
        >
            <Field
                label="Amount"
                required
                htmlFor="hi-amount"
                right={hasBalance ? (
                    <button type="button" className="tgp-link" onClick={() => setAmount(remainingBalance)}>Set max</button>
                ) : null}
                hint={hasBalance ? `Balance remaining: $${remainingBalance}` : undefined}
            >
                <div className="tgp-money">
                    <b>$</b>
                    <input
                        id="hi-amount" type="number" step="0.01" className="tgp-input" required
                        value={amount} onChange={(e) => setAmount(e.target.value)}
                    />
                </div>
            </Field>
        </ModalShell>
    );
};

export default HelcimIframeModal;