import React from 'react';
import ModalShell, { Btn } from './ModalShell';

const InvoicePreviewModal = ({ show, onClose, invoiceData }) => {
    if (!invoiceData) return null;

    const data = {
        poNumber: invoiceData.po_number || 'N/A',
        supplier: invoiceData.supplier?.name || 'N/A',
        supplierEmail: invoiceData.supplier?.email || 'N/A',
        receiver: invoiceData.lead?.client_name || 'N/A',
        address: invoiceData.lead?.address || 'N/A',
        receiverPhone: invoiceData.lead?.phone || 'N/A',
        notes: invoiceData.notes || 'No extra notes.',
        status: invoiceData.status || 'Pending',
        date: invoiceData.created_at ? new Date(invoiceData.created_at).toLocaleDateString() : 'N/A',
        totalAmount: `$${parseFloat(invoiceData.total || 0).toLocaleString()}`,
        items: invoiceData.items || []
    };

    const handlePrint = () => {
        window.print();
    };

    return (
        <ModalShell
            show={show}
            onClose={onClose}
            size="lg"
            icon="bi-receipt"
            title="Invoice"
            subtitle={`PO number: ${data.poNumber}`}
            closeOnBackdrop
            printable
            printHeader
            footer={<Btn block icon="bi-printer" onClick={handlePrint}>Print invoice</Btn>}
        >
            {/* From / Ship to */}
            <div className="tgp-doc-head">
                <div>
                    <p className="tgp-doc-label">From</p>
                    <h6>{data.supplier}</h6>
                    <p>{data.supplierEmail}</p>
                </div>
                <div className="tgp-doc-right">
                    <p className="tgp-doc-label">Ship to</p>
                    <h6>{data.receiver}</h6>
                    <p>{data.address}</p>
                    <p>{data.receiverPhone}</p>
                </div>
            </div>

            {/* Items */}
            <div className="tgp-table-wrap">
                <table className="tgp-table">
                    <thead>
                        <tr>
                            <th style={{ width: '50%' }}>Item description</th>
                            <th className="c">Qty</th>
                            <th className="c">Price</th>
                            <th className="r">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.items.length > 0 ? (
                            data.items.map((item, index) => (
                                <tr key={index}>
                                    <td><strong>{item.item_name || 'Product item'}</strong></td>
                                    <td className="c">{item.qty || 1}</td>
                                    <td className="c">${parseFloat(item.price || 0).toLocaleString()}</td>
                                    <td className="r"><strong>${parseFloat(item.subtotal || item.price || 0).toLocaleString()}</strong></td>
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td>
                                    <strong>General procurement</strong>
                                    <div style={{ fontSize: '.78rem', color: '#64748b' }}>{data.notes}</div>
                                </td>
                                <td className="c">1</td>
                                <td className="c">{data.totalAmount}</td>
                                <td className="r"><strong>{data.totalAmount}</strong></td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Notes + totals */}
            <div className="tgp-split">
                <div className="tgp-box" style={{ marginBottom: 0 }}>
                    <p className="tgp-doc-label">Notes</p>
                    <div style={{ fontSize: '.88rem' }}>{data.notes}</div>
                </div>
                <div>
                    <div className="tgp-kv">
                        <span>Status</span>
                        <span className="tgp-badge tgp-badge-success">{data.status.toUpperCase()}</span>
                    </div>
                    <div className="tgp-kv">
                        <span>Date</span>
                        <strong>{data.date}</strong>
                    </div>
                    <div className="tgp-kv total">
                        <span>Total</span>
                        <span>{data.totalAmount}</span>
                    </div>
                </div>
            </div>
        </ModalShell>
    );
};

export default InvoicePreviewModal;