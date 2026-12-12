import React, { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../../../api/axios';
import POPreviewModal from '../../admin/modal/POPreviewModal';
import { toast } from 'react-hot-toast';

const STATUS = {
    draft: { bg: '#f1f4f9', color: '#5b6575', icon: 'bi-pencil' },
    pending: { bg: '#fff4e0', color: '#b36b00', icon: 'bi-hourglass-split' },
    approved: { bg: '#e7f6ec', color: '#1f8a4c', icon: 'bi-check2-circle' },
    delivered: { bg: 'rgba(52,73,126,.10)', color: '#34497e', icon: 'bi-truck' },
    cancelled: { bg: '#fdecec', color: '#c62828', icon: 'bi-x-circle' },
};
const statusOf = (s) => STATUS[(s || '').toLowerCase()] || STATUS.draft;

const POTab = ({ leadId }) => {
    const [showPreviewModal, setShowPreviewModal] = useState(false);
    const [selectedPO, setSelectedPO] = useState(null);
    const [purchaseOrders, setPurchaseOrders] = useState([]);
    const [loading, setLoading] = useState(true);

    const fetchPOs = useCallback(async () => {
        try {
            setLoading(true);
            const response = await api.get(`/purchase-orders-glazier?lead_id=${leadId}`);
            setPurchaseOrders(Array.isArray(response.data) ? response.data : response.data?.data || []);
        } catch (error) {
            toast.error('Failed to load purchase orders');
        } finally {
            setLoading(false);
        }
    }, [leadId]);

    useEffect(() => {
        if (leadId) fetchPOs();
        else setLoading(false);
    }, [leadId, fetchPOs]);

    const total = useMemo(
        () => purchaseOrders.reduce((acc, po) => acc + (parseFloat(po.total) || 0), 0),
        [purchaseOrders]
    );

    const openPreview = (po) => {
        setSelectedPO(po);
        setShowPreviewModal(true);
    };

    return (
        <div className="po-wrap">
            <div className="po-head">
                <div className="min-w-0">
                    <h3 className="po-title">Purchase orders</h3>
                    <p className="po-sub">Materials ordered for this job</p>
                </div>
                {!loading && purchaseOrders.length > 0 && (
                    <div className="po-total">
                        <span>{purchaseOrders.length} {purchaseOrders.length === 1 ? 'order' : 'orders'}</span>
                        <strong>${total.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
                    </div>
                )}
            </div>

            {loading ? (
                <div className="po-list">
                    {[1, 2].map((i) => <div key={i} className="po-card po-skel" />)}
                </div>
            ) : purchaseOrders.length === 0 ? (
                <div className="po-card po-empty">
                    <span className="po-empty-icon"><i className="bi bi-box-seam"></i></span>
                    <div className="po-empty-title">No purchase orders</div>
                    <div className="po-sub">Orders placed for this job will show up here.</div>
                </div>
            ) : (
                <div className="po-list">
                    {purchaseOrders.map((po) => {
                        const st = statusOf(po.status);
                        return (
                            <button key={po.id} type="button" className="po-card po-item" onClick={() => openPreview(po)}>
                                <div className="po-item-top">
                                    <span className="po-icon" style={{ background: st.bg, color: st.color }}>
                                        <i className={`bi ${st.icon}`}></i>
                                    </span>
                                    <div className="min-w-0 flex-grow-1 text-start">
                                        <div className="po-no">{po.po_number}</div>
                                        <div className="po-supplier">{po.supplier?.name || 'No supplier'}</div>
                                    </div>
                                    <span className="po-badge" style={{ background: st.bg, color: st.color }}>{po.status || 'draft'}</span>
                                </div>
                                <div className="po-item-foot">
                                    <span className="po-date">
                                        <i className="bi bi-calendar3"></i>
                                        {po.created_at ? new Date(po.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                                    </span>
                                    <span className="po-cost">
                                        ${(parseFloat(po.total) || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                        <i className="bi bi-chevron-right"></i>
                                    </span>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}

            {selectedPO && (
                <POPreviewModal show={showPreviewModal} onClose={() => setShowPreviewModal(false)} poData={selectedPO} />
            )}

            <style>{`
                .po-wrap { --po-navy: #34497e; --po-muted: #8a94a6; --po-border: #eef1f5; color: #2f3542; display: flex; flex-direction: column; gap: 14px; }
                .min-w-0 { min-width: 0; }
                .po-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; padding: 0 2px; }
                .po-title { font-size: .98rem; font-weight: 700; margin: 0; }
                .po-sub { font-size: .76rem; color: var(--po-muted); margin: 0; }
                .po-total { display: flex; flex-direction: column; align-items: flex-end; line-height: 1.2; flex-shrink: 0; }
                .po-total span { font-size: .7rem; color: var(--po-muted); }
                .po-total strong { font-size: 1.05rem; font-variant-numeric: tabular-nums; }

                .po-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
                @media (min-width: 992px) { .po-list { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
                .po-card { background: #fff; border: 1px solid var(--po-border); border-radius: 18px; padding: 14px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.04); }
                .po-item { width: 100%; text-align: left; color: inherit; transition: transform .15s ease, box-shadow .15s ease; }
                .po-item:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(16,24,40,.08); }
                .po-item:focus-visible { outline: 2px solid var(--po-navy); outline-offset: 2px; }
                .po-item-top { display: flex; align-items: center; gap: 10px; }
                .po-icon { width: 40px; height: 40px; border-radius: 12px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 1rem; }
                .po-no { font-weight: 700; font-size: .92rem; color: var(--po-navy); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
                .po-supplier { font-size: .8rem; color: #5b6575; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .po-badge { flex-shrink: 0; font-size: .64rem; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; padding: 4px 10px; border-radius: 999px; }
                .po-item-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--po-border); }
                .po-date { display: inline-flex; align-items: center; gap: 6px; font-size: .76rem; color: var(--po-muted); }
                .po-cost { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; font-size: .95rem; font-variant-numeric: tabular-nums; }
                .po-cost i { font-size: .8rem; color: #b6bfcc; }

                .po-skel { height: 112px; background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%); background-size: 200% 100%; animation: poShimmer 1.4s infinite; border: 0; }
                @keyframes poShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
                .po-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 28px 16px; }
                .po-empty-icon { width: 52px; height: 52px; border-radius: 16px; background: #f1f4f9; color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 10px; }
                .po-empty-title { font-weight: 700; }
            `}</style>
        </div>
    );
};

export default POTab;