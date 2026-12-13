import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { toast } from 'react-hot-toast';
import ModalShell, { Field, Btn } from './ModalShell';

const SupplierEmailModal = ({ show, onClose, leadId, lead }) => {
    const [suppliers, setSuppliers] = useState([]);
    const [loading, setLoading] = useState(false);
    const [selectedSupplier, setSelectedSupplier] = useState('');
    const [files, setFiles] = useState([]);
    const [emailData, setEmailData] = useState({
        subject: `Pricing Inquiry: Order/Lead #${lead?.order_no}`,
        message: `Hi,\n\nPlease provide pricing for the following items regarding Job #${lead?.order_no}.\n\nRegards,`
    });

    useEffect(() => {
        if (show) fetchSuppliers();
    }, [show]);

    const fetchSuppliers = async () => {
        try {
            const res = await api.get('/suppliers');
            setSuppliers(res.data);
        } catch (e) {
            toast.error('Could not fetch suppliers');
        }
    };

    const handleSend = async () => {
        if (!selectedSupplier) return toast.error('Select a supplier');

        if (!leadId) return toast.error('Lead ID is missing');
        if (!emailData.message) return toast.error('Message body is required');

        setLoading(true);
        const formData = new FormData();
        const supplier = suppliers.find((s) => s.id == selectedSupplier);

        // Keys must match the backend validation
        formData.append('lead_id', leadId);
        formData.append('to', supplier.email);
        formData.append('subject', emailData.subject);
        formData.append('body', emailData.message);

        if (files.length > 0) {
            files.forEach((f) => {
                formData.append('files[]', f);
            });
        }

        try {
            await api.post('/emails/send', formData, {
                headers: {
                    'Content-Type': 'multipart/form-data',
                },
            });
            toast.success('Pricing request sent successfully');
            onClose();
        } catch (e) {
            // 422: show the validation details in the console
            if (e.response && e.response.status === 422) {
                console.log('Validation Errors:', e.response.data.errors);
                toast.error('Please fill all required fields correctly');
            } else {
                toast.error('Failed to send email');
            }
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
            icon="bi-envelope-paper"
            title="Request pricing from supplier"
            subtitle="The email is sent to the supplier you pick"
            onSubmit={(e) => { e.preventDefault(); handleSend(); }}
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading} icon="bi-send">{loading ? 'Sending...' : 'Send inquiry'}</Btn>
                </>
            }
        >
            <Field label="Select supplier" required htmlFor="se-supplier">
                <select
                    id="se-supplier" className="tgp-input"
                    value={selectedSupplier} onChange={(e) => setSelectedSupplier(e.target.value)}
                >
                    <option value="">Choose supplier...</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.email})</option>)}
                </select>
            </Field>

            <Field label="Subject" htmlFor="se-subject">
                <input
                    id="se-subject" type="text" className="tgp-input"
                    value={emailData.subject}
                    onChange={(e) => setEmailData({ ...emailData, subject: e.target.value })}
                />
            </Field>

            <Field label="Message / item details" htmlFor="se-message">
                <textarea
                    id="se-message" rows="6" className="tgp-input"
                    value={emailData.message}
                    onChange={(e) => setEmailData({ ...emailData, message: e.target.value })}
                />
            </Field>

            <Field
                label="Attachments" htmlFor="se-files"
                hint={files.length > 0 ? `${files.length} file${files.length > 1 ? 's' : ''} selected` : 'Optional'}
            >
                <input
                    id="se-files" type="file" multiple className="tgp-input"
                    onChange={(e) => setFiles(Array.from(e.target.files))}
                />
            </Field>
        </ModalShell>
    );
};

export default SupplierEmailModal;