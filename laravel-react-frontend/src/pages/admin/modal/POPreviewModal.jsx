import React from 'react';
import ModalShell, { Btn } from './ModalShell';

const storageUrl = (path) => `${import.meta.env.VITE_STORAGE_URL}/${path}`;
const IMAGE_PATTERN = /\.(jpg|jpeg|png|gif|webp)$/i;

const POPreviewModal = ({ show, onClose, poData }) => {
    if (!poData) return null;

    const hasDrawings = poData.drawing_data && poData.drawing_data.length > 0;
    const hasAttachments = poData.attachments && poData.attachments.length > 0;

    return (
        <ModalShell
            show={show}
            onClose={onClose}
            size="lg"
            icon="bi-file-earmark-text"
            title="Purchase order"
            subtitle={poData.po_number}
            closeOnBackdrop
            printable
            printHeader
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose}>Close</Btn>
                    <Btn icon="bi-printer" onClick={() => window.print()}>Print PO</Btn>
                </>
            }
        >
            {/* Supplier / PO info */}
            <div className="tgp-doc-head">
                <div>
                    <p className="tgp-doc-label">Supplier</p>
                    <h6>{poData.supplier?.name || 'N/A'}</h6>
                    <p>{poData.supplier?.email || 'No email'}</p>
                </div>
                <div className="tgp-doc-right">
                    <p className="tgp-doc-label">Purchase order</p>
                    <h6>{poData.po_number}</h6>
                    <p>Date: {new Date(poData.created_at).toLocaleDateString()}</p>
                </div>
            </div>

            {/* Status */}
            <div className="tgp-stats">
                <div className="tgp-stat">
                    <small>Order status</small>
                    <span className="tgp-badge tgp-badge-success">{poData.status}</span>
                </div>
                <div className="tgp-stat">
                    <small>Payment</small>
                    <span className="tgp-badge tgp-badge-warn">{poData.payment_status}</span>
                </div>
                <div className="tgp-stat">
                    <small>Total cost</small>
                    <strong>${poData.total}</strong>
                </div>
            </div>

            {/* Items */}
            <div className="tgp-table-wrap">
                <table className="tgp-table">
                    <thead>
                        <tr>
                            <th>Description</th>
                            <th className="c">Qty</th>
                            <th className="r">Unit cost</th>
                            <th className="r">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        {poData.items && poData.items.length > 0 ? (
                            poData.items.map((item, index) => (
                                <tr key={index}>
                                    <td><strong>{item.item_name}</strong></td>
                                    <td className="c">{item.qty}</td>
                                    <td className="r">${item.price}</td>
                                    <td className="r"><strong>${item.total}</strong></td>
                                </tr>
                            ))
                        ) : (
                            <tr><td colSpan="4" className="tgp-empty">No items found</td></tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Sketches */}
            {hasDrawings && (
                <div style={{ marginBottom: 16 }}>
                    <p className="tgp-doc-label">Sketches</p>
                    <div className="tgp-thumbs">
                        {poData.drawing_data.map((path, i) => (
                            <a key={i} href={storageUrl(path)} target="_blank" rel="noopener noreferrer" className="tgp-thumb" style={{ width: 100, height: 80 }}>
                                <img src={storageUrl(path)} alt="sketch" />
                            </a>
                        ))}
                    </div>
                </div>
            )}

            {/* Attachments */}
            {hasAttachments && (
                <div>
                    <p className="tgp-doc-label">Attachments</p>
                    <div className="tgp-thumbs">
                        {poData.attachments.map((path, i) => {
                            const fileUrl = storageUrl(path);
                            return IMAGE_PATTERN.test(path) ? (
                                <a key={i} href={fileUrl} target="_blank" rel="noopener noreferrer" className="tgp-thumb" style={{ width: 100, height: 80 }}>
                                    <img src={fileUrl} alt="attachment" />
                                </a>
                            ) : (
                                <a key={i} href={fileUrl} target="_blank" rel="noopener noreferrer" className="tgp-file-chip">
                                    <i className="bi bi-paperclip"></i> View file
                                </a>
                            );
                        })}
                    </div>
                </div>
            )}
        </ModalShell>
    );
};

export default POPreviewModal;