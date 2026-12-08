import React, { useState, useEffect, useMemo } from 'react';
import api from '../../../../api/axios';
import StatusHandler from '../../../../components/StatusHandler';
import ManualPaymentModal from '../../modal/ManualPaymentModal';
import HelcimLinkModal from '../../modal/HelcimLinkModal';
import HelcimIframeModal from '../../modal/HelcimIframeModal';
import { toast } from 'react-hot-toast';
import { TabStyles, SectionCard, StatCard, Pill, EmptyState } from '../../../../components/TabKit';

const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PaymentsTab = ({ leadId, leadValue }) => {
    const [isHelcimModalOpen, setIsHelcimModalOpen] = useState(false);
    const [isIframeModalOpen, setIsIframeModalOpen] = useState(false);
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [currentLeadValue, setCurrentLeadValue] = useState(leadValue || 0);

    const fetchInvoices = async () => {
        if (!leadId) return;
        setLoading(true);
        try {
            const [invoicesRes, leadRes] = await Promise.all([
                api.get(`/leads/${leadId}/invoices`),
                api.get(`/leads/${leadId}`)
            ]);

            setInvoices(invoicesRes.data || []);

            const leadData = leadRes.data;
            if (leadData && leadData.value) {
                setCurrentLeadValue(leadData.value);
            } else if (leadData && leadData.data && leadData.data.value) {
                setCurrentLeadValue(leadData.data.value);
            }

            setError(null);
        } catch (err) {
            console.error("Error fetching data:", err);
            setError(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchInvoices(); }, [leadId]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (leadValue) {
            setCurrentLeadValue(leadValue);
        }
    }, [leadValue]);

    // --- Calculation Logic ---
    const stats = useMemo(() => {
        const totalContract = parseFloat(currentLeadValue || 0);
        const totalPaid = invoices.reduce((acc, inv) => acc + parseFloat(inv.paid_amount || 0), 0);

        return {
            total: totalContract,
            paid: totalPaid,
            balance: Math.max(0, totalContract - totalPaid)
        };
    }, [invoices, currentLeadValue]);

    const percentCollected = stats.total > 0 ? Math.min(100, (stats.paid / stats.total) * 100) : 0;

    const handleResendLink = async (id) => {
        const toastId = toast.loading("Fetching payment link...");
        try {
            const { data } = await api.post(`/invoice/${id}/resend-link`);

            if (data.checkout_url) {
                window.open(data.checkout_url, '_blank');
                toast.success("Payment link opened!", { id: toastId });
            } else {
                toast.error("Link not found", { id: toastId });
            }
        } catch (err) {
            toast.error("Failed to fetch link", { id: toastId });
        }
    };

    const handleViewInvoicePdf = async (id) => {
        const toastId = toast.loading("Generating Invoice PDF...");
        try {
            const response = await api.get(`/invoice/${id}/pdf`, { responseType: 'blob' });

            const file = new Blob([response.data], { type: 'application/pdf' });
            const fileURL = URL.createObjectURL(file);

            window.open(fileURL);

            toast.success("Invoice PDF Opened", { id: toastId });

            setTimeout(() => URL.revokeObjectURL(fileURL), 10000);
        } catch (err) {
            console.error("PDF Error:", err);
            toast.error("Could not generate Invoice PDF", { id: toastId });
        }
    };

    const invoiceTone = (status) => (status === 'PAID' ? 'success' : status === 'PARTIAL' ? 'warning' : 'danger');

    return (
        <div className="d-flex flex-column gap-3 animate__animated animate__fadeIn">
            <TabStyles />

            {/* Summary Cards */}
            <div className="row g-3">
                <div className="col-12 col-sm-4">
                    <StatCard label="Contract Total" value={money(stats.total)} icon="bi-file-earmark-medical" tone="primary" footer="Agreed value of this job" />
                </div>
                <div className="col-12 col-sm-4">
                    <StatCard label="Total Collected" value={money(stats.paid)} icon="bi-cash-stack" tone="success" progress={percentCollected} footer={`${percentCollected.toFixed(0)}% of contract`} />
                </div>
                <div className="col-12 col-sm-4">
                    <StatCard label="Remaining Balance" value={money(stats.balance)} icon="bi-clock-history" tone="danger" footer={stats.balance === 0 && stats.total > 0 ? 'Fully paid' : 'Still to collect'} />
                </div>
            </div>

            {/* Invoices */}
            <SectionCard
                icon="bi-receipt"
                title="Invoices"
                subtitle="Payment links, manual payments and invoice PDFs"
                flush
                action={
                    <>
                        <button type="button" onClick={() => setIsModalOpen(true)} className="tk-btn tk-btn-outline">
                            <i className="bi bi-plus-circle"></i> Record Manual Payment
                        </button>
                        <button type="button" onClick={() => setIsHelcimModalOpen(true)} className="tk-btn tk-btn-primary">
                            <i className="bi bi-send"></i> Send Helcim Payment Link
                        </button>
                    </>
                }
            >
                <StatusHandler loading={loading} error={error} data={invoices}>
                    <div className="tk-table-wrap">
                        <table className="tk-table">
                            <thead>
                                <tr>
                                    <th>Invoice #</th>
                                    <th>Status</th>
                                    <th>Amount</th>
                                    <th>Paid</th>
                                    <th>Date</th>
                                    <th className="text-end">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {invoices.length > 0 ? invoices.map((inv) => (
                                    <tr key={inv.id}>
                                        <td className="fw-bold" style={{ color: '#2b3a67' }}>{inv.invoice_number}</td>
                                        <td><Pill tone={invoiceTone(inv.status)}>{inv.status}</Pill></td>
                                        <td className="fw-semibold text-dark">{money(inv.total_amount)}</td>
                                        <td className="fw-semibold" style={{ color: '#198754' }}>{money(inv.paid_amount)}</td>
                                        <td className="text-muted" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}>
                                            <i className="bi bi-calendar3 me-1"></i>
                                            {new Date(inv.created_at).toLocaleDateString()}
                                        </td>
                                        <td className="text-end" style={{ whiteSpace: 'nowrap' }}>
                                            {/* 1. VIEW & PDF ACTION */}
                                            <button
                                                type="button"
                                                onClick={() => handleViewInvoicePdf(inv.id)}
                                                className="tk-icon-btn"
                                                title="Download PDF"
                                                style={{ color: '#dc3545' }}
                                            >
                                                <i className="bi bi-file-earmark-pdf"></i>
                                            </button>

                                            {/* 2. SMART RESEND (Only for Helcim & Unpaid) */}
                                            {(inv.status === 'DUE') && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleResendLink(inv.id)}
                                                    className="tk-icon-btn ms-2"
                                                    title="Resend Helcim Link"
                                                    style={{ color: '#2b3a67' }}
                                                >
                                                    <i className="bi bi-arrow-clockwise"></i>
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                )) : (
                                    <tr>
                                        <td colSpan="6" style={{ padding: 0 }}>
                                            <EmptyState icon="bi-receipt" title="No invoices yet" text="No invoices have been generated for this lead yet." />
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </StatusHandler>
            </SectionCard>

            {/* Modals */}
            <HelcimLinkModal
                isOpen={isHelcimModalOpen}
                onClose={() => setIsHelcimModalOpen(false)}
                leadId={leadId}
                remainingBalance={stats.balance}
                onSuccess={fetchInvoices}
            />

            <HelcimIframeModal
                isOpen={isIframeModalOpen}
                onClose={() => setIsIframeModalOpen(false)}
                leadId={leadId}
                remainingBalance={stats.balance}
                onSuccess={fetchInvoices}
            />

            <ManualPaymentModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                leadId={leadId}
                onPaymentSuccess={fetchInvoices}
            />
        </div>
    );
};

export default PaymentsTab;