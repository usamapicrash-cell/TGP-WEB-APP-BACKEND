import React, { useState, useEffect, useMemo, useCallback } from 'react';
import api from '../../../api/axios';
import StatusHandler from '../../../components/StatusHandler';
import ManualPaymentModal from '../../admin/modal/ManualPaymentModal';
import HelcimLinkModal from '../../admin/modal/HelcimLinkModal';
import { toast } from 'react-hot-toast';

const money = (n, digits = 2) =>
    `$${(parseFloat(n) || 0).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

const PaymentsTab = ({ leadId, leadValue }) => {
    const [isHelcimModalOpen, setIsHelcimModalOpen] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [currentLeadValue, setCurrentLeadValue] = useState(leadValue || 0);
    const [busyId, setBusyId] = useState(null);

    const fetchInvoices = useCallback(async () => {
        if (!leadId) { setLoading(false); return; }
        setLoading(true);
        try {
            const [invoicesRes, leadRes] = await Promise.all([
                api.get(`/leads/${leadId}/invoices`),
                api.get(`/lead/${leadId}`),
            ]);
            setInvoices(Array.isArray(invoicesRes.data) ? invoicesRes.data : []);
            if (leadRes.data?.value) setCurrentLeadValue(leadRes.data.value);
            setError(null);
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }, [leadId]);

    useEffect(() => { fetchInvoices(); }, [fetchInvoices]);

    const stats = useMemo(() => {
        const total = parseFloat(currentLeadValue || 0);
        const paid = invoices.reduce((acc, inv) => acc + parseFloat(inv.paid_amount || 0), 0);
        return { total, paid, balance: Math.max(0, total - paid), pct: total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0 };
    }, [invoices, currentLeadValue]);

    const handleResendLink = async (id) => {
        // open the tab first so the browser does not block it as a pop-up
        const win = window.open('', '_blank');
        setBusyId(`link-${id}`);
        const toastId = toast.loading('Fetching payment link...');
        try {
            const { data } = await api.post(`/invoice/${id}/resend-link`);
            if (data.checkout_url) {
                if (win) win.location.href = data.checkout_url;
                else window.open(data.checkout_url, '_blank');
                toast.success('Payment link opened', { id: toastId });
            } else {
                if (win) win.close();
                toast.error('No payment link returned', { id: toastId });
            }
        } catch (err) {
            if (win) win.close();
            toast.error('Failed to fetch link', { id: toastId });
        } finally {
            setBusyId(null);
        }
    };

    const handleViewInvoicePdf = async (id) => {
        const win = window.open('', '_blank');
        setBusyId(`pdf-${id}`);
        const toastId = toast.loading('Opening PDF...');
        try {
            const response = await api.get(`/invoice/${id}/pdf`, { responseType: 'blob' });
            const fileURL = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
            if (win) win.location.href = fileURL;
            else window.open(fileURL);
            toast.success('Invoice PDF opened', { id: toastId });
            setTimeout(() => URL.revokeObjectURL(fileURL), 60000);
        } catch (err) {
            if (win) win.close();
            toast.error('Could not generate PDF', { id: toastId });
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="pt-wrap">
            {/* ---------- Summary ---------- */}
            <section className="pt-summary">
                <div className="pt-sum-top">
                    <div>
                        <div className="pt-sum-label">Remaining balance</div>
                        <div className="pt-sum-big">{money(stats.balance)}</div>
                    </div>
                    <span className="pt-sum-pct">{stats.pct}% paid</span>
                </div>
                <div className="pt-bar"><div className="pt-bar-fill" style={{ width: `${stats.pct}%` }} /></div>
                <div className="pt-sum-row">
                    <div><span className="pt-dot" style={{ background: '#fff' }} />Contract <strong>{money(stats.total, 0)}</strong></div>
                    <div><span className="pt-dot" style={{ background: '#86efac' }} />Collected <strong>{money(stats.paid, 0)}</strong></div>
                </div>
            </section>

            {/* ---------- Actions ---------- */}
            <div className="pt-actions">
                <button type="button" onClick={() => setIsHelcimModalOpen(true)} className="pt-btn primary" disabled={!leadId}>
                    <i className="bi bi-send-fill"></i> Send Helcim link
                </button>
                <button type="button" onClick={() => setIsModalOpen(true)} className="pt-btn" disabled={!leadId}>
                    <i className="bi bi-plus-circle"></i> Record payment
                </button>
            </div>

            {/* ---------- Invoices ---------- */}
            <div className="pt-section-head">
                <h3 className="pt-title">Invoices</h3>
                <span className="pt-count">{invoices.length}</span>
            </div>

            <StatusHandler loading={loading} error={error} data={invoices}>
                {invoices.length === 0 ? (
                    <div className="pt-card pt-empty">
                        <span className="pt-empty-icon"><i className="bi bi-receipt"></i></span>
                        <div className="pt-empty-title">No invoices yet</div>
                        <div className="pt-muted">Send a Helcim link or record a payment to create one.</div>
                    </div>
                ) : (
                    <div className="pt-list">
                        {invoices.map((inv) => {
                            const status = (inv.status || '').toUpperCase();
                            const cls = status === 'PAID' ? 'paid' : status === 'PARTIAL' ? 'partial' : 'due';
                            const total = parseFloat(inv.total_amount) || 0;
                            const paid = parseFloat(inv.paid_amount) || 0;
                            const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
                            return (
                                <div key={inv.id} className={`pt-card pt-invoice ${cls}`}>
                                    <div className="pt-inv-top">
                                        <span className="pt-inv-icon"><i className="bi bi-receipt-cutoff"></i></span>
                                        <div className="min-w-0 flex-grow-1">
                                            <div className="pt-inv-no">#{inv.invoice_number}</div>
                                            <div className="pt-muted">{inv.created_at ? new Date(inv.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</div>
                                        </div>
                                        <span className={`pt-badge ${cls}`}>{status || 'DUE'}</span>
                                    </div>

                                    <div className="pt-inv-amounts">
                                        <div><span className="pt-muted">Amount</span><strong>{money(total)}</strong></div>
                                        <div><span className="pt-muted">Paid</span><strong className="green">{money(paid)}</strong></div>
                                        <div><span className="pt-muted">Due</span><strong className={total - paid > 0 ? 'red' : ''}>{money(Math.max(0, total - paid))}</strong></div>
                                    </div>
                                    <div className="pt-mini-bar"><div style={{ width: `${pct}%` }} /></div>

                                    <div className="pt-inv-actions">
                                        <button type="button" className="pt-chip" onClick={() => handleViewInvoicePdf(inv.id)} disabled={busyId === `pdf-${inv.id}`}>
                                            {busyId === `pdf-${inv.id}` ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-file-earmark-pdf-fill red"></i>}
                                            View PDF
                                        </button>
                                        {status !== 'PAID' && (
                                            <button type="button" className="pt-chip" onClick={() => handleResendLink(inv.id)} disabled={busyId === `link-${inv.id}`}>
                                                {busyId === `link-${inv.id}` ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-link-45deg"></i>}
                                                Payment link
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </StatusHandler>

            <HelcimLinkModal isOpen={isHelcimModalOpen} onClose={() => setIsHelcimModalOpen(false)} leadId={leadId} remainingBalance={stats.balance} onSuccess={fetchInvoices} />
            <ManualPaymentModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} leadId={leadId} onPaymentSuccess={fetchInvoices} />

            <style>{`
                .pt-wrap { --pt-navy: #34497e; --pt-muted: #8a94a6; --pt-border: #eef1f5; color: #2f3542; display: flex; flex-direction: column; gap: 14px; }
                .min-w-0 { min-width: 0; }
                .pt-muted { font-size: .74rem; color: var(--pt-muted); }
                .red { color: #c62828; }
                .green { color: #1f8a4c; }

                .pt-summary { border-radius: 22px; padding: 18px; color: #fff; background: linear-gradient(135deg, #2b3d6b 0%, #34497e 55%, #4a64a3 100%); box-shadow: 0 12px 26px rgba(52,73,126,.25); }
                .pt-sum-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
                .pt-sum-label { font-size: .76rem; opacity: .8; }
                .pt-sum-big { font-size: 1.8rem; font-weight: 800; line-height: 1.15; font-variant-numeric: tabular-nums; }
                .pt-sum-pct { font-size: .74rem; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: rgba(255,255,255,.16); white-space: nowrap; }
                .pt-bar { height: 8px; border-radius: 99px; background: rgba(255,255,255,.2); overflow: hidden; margin: 14px 0 12px; }
                .pt-bar-fill { height: 100%; border-radius: 99px; background: #86efac; transition: width .4s ease; }
                .pt-sum-row { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: .78rem; opacity: .95; }
                .pt-sum-row strong { margin-left: 4px; }
                .pt-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; }

                .pt-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
                .pt-btn { height: 48px; border-radius: 14px; border: 1px solid #dfe5ee; background: #fff; color: var(--pt-navy); font-weight: 700; font-size: .86rem; display: flex; align-items: center; justify-content: center; gap: 8px; }
                .pt-btn:hover:not(:disabled) { background: #f4f6fa; }
                .pt-btn.primary { background: var(--pt-navy); border-color: var(--pt-navy); color: #fff; box-shadow: 0 8px 18px rgba(52,73,126,.25); }
                .pt-btn.primary:hover:not(:disabled) { filter: brightness(1.08); background: var(--pt-navy); }
                .pt-btn:disabled { opacity: .5; }

                .pt-section-head { display: flex; align-items: center; gap: 8px; padding: 0 2px; }
                .pt-title { font-size: .98rem; font-weight: 700; margin: 0; }
                .pt-count { min-width: 24px; height: 22px; padding: 0 8px; border-radius: 999px; background: rgba(52,73,126,.10); color: var(--pt-navy); font-size: .74rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }

                .pt-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
                @media (min-width: 992px) { .pt-list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
                .pt-card { background: #fff; border: 1px solid var(--pt-border); border-radius: 18px; padding: 14px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.04); }
                .pt-inv-top { display: flex; align-items: center; gap: 10px; }
                .pt-inv-icon { width: 38px; height: 38px; border-radius: 12px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: #f1f4f9; color: var(--pt-navy); }
                .pt-invoice.paid .pt-inv-icon { background: #e7f6ec; color: #1f8a4c; }
                .pt-invoice.due .pt-inv-icon { background: #fdecec; color: #c62828; }
                .pt-invoice.partial .pt-inv-icon { background: #fff4e0; color: #b36b00; }
                .pt-inv-no { font-weight: 700; font-size: .92rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .pt-badge { font-size: .64rem; font-weight: 800; letter-spacing: .04em; padding: 4px 10px; border-radius: 999px; }
                .pt-badge.paid { background: #e7f6ec; color: #1f8a4c; }
                .pt-badge.partial { background: #fff4e0; color: #b36b00; }
                .pt-badge.due { background: #fdecec; color: #c62828; }

                .pt-inv-amounts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 12px 0 8px; }
                .pt-inv-amounts > div { display: flex; flex-direction: column; min-width: 0; }
                .pt-inv-amounts strong { font-size: .9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
                .pt-mini-bar { height: 5px; border-radius: 99px; background: #eef1f5; overflow: hidden; }
                .pt-mini-bar div { height: 100%; border-radius: 99px; background: #1f8a4c; }

                .pt-inv-actions { display: flex; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--pt-border); flex-wrap: wrap; }
                .pt-chip { height: 36px; padding: 0 12px; border-radius: 10px; border: 1px solid #e5e9f0; background: #fff; color: #2f3542; font-size: .78rem; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; }
                .pt-chip i { color: var(--pt-navy); }
                .pt-chip i.red { color: #c62828; }
                .pt-chip:hover:not(:disabled) { background: #f4f6fa; }

                .pt-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 28px 16px; }
                .pt-empty-icon { width: 52px; height: 52px; border-radius: 16px; background: #f1f4f9; color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 10px; }
                .pt-empty-title { font-weight: 700; }

                @media (max-width: 360px) { .pt-actions { grid-template-columns: minmax(0, 1fr); } }
            `}</style>
        </div>
    );
};

export default PaymentsTab;