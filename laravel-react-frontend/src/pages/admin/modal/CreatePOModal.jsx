import React, { useState, useRef, useEffect } from 'react';
import { ReactSketchCanvas } from 'react-sketch-canvas';
import api from '../../../api/axios';
import { toast } from 'react-hot-toast';
import ModalShell, { Field, Section, Btn } from './ModalShell';

// The sketch pad was hidden in the old version. Set to true to show it again.
const SHOW_SKETCH_PAD = false;

const EMPTY_ITEM = { description: '', quantity: 1, cost: 0 };

const CreatePOModal = ({ show, onClose, lead, leadId, onSuccess, editingPO }) => {
    const canvasRef = useRef(null);
    const [suppliers, setSuppliers] = useState([]);
    const [loading, setLoading] = useState(false);

    // Form States
    const [supplierId, setSupplierId] = useState('');
    const [notes, setNotes] = useState('');
    const [items, setItems] = useState([{ ...EMPTY_ITEM }]);

    // Email States
    const [sendEmail, setSendEmail] = useState(false);
    const [emailSubject, setEmailSubject] = useState('');
    const [emailBody, setEmailBody] = useState('');

    // Canvas & Files States
    const [strokeColor, setStrokeColor] = useState('#2b3a67');
    const [strokeWidth, setStrokeWidth] = useState(4);
    const [drawings, setDrawings] = useState([]);
    const [manualFiles, setManualFiles] = useState([]);

    // Existing Files States
    const [existingDrawings, setExistingDrawings] = useState([]);
    const [existingAttachments, setExistingAttachments] = useState([]);

    const calculateGrandTotal = () => {
        return items.reduce((sum, item) => sum + (Number(item.quantity) * Number(item.cost)), 0).toFixed(2);
    };

    // Auto-generate Email Template
    useEffect(() => {
        if (sendEmail) {
            const selectedSupplier = suppliers.find((s) => s.id == supplierId);

            setEmailSubject(`Purchase Order for Lead #${lead?.order_no || 'N/A'}`);

            const itemsText = items
                .map((i) => `• ${i.description || 'No Description'} (Qty: ${i.quantity})`)
                .join('\n');

            const supplierNotesSection = notes
                ? `Special Instructions/Notes:\n${notes}\n\n`
                : '';

            const body =
                `Good Afternoon ${selectedSupplier ? selectedSupplier.name : 'Supplier'},\n\n` +
                `Please find the purchase order attached for our upcoming project.\n\n` +
                `Items Summary:\n` +
                `${itemsText}\n\n` +
                `Total Amount: $${calculateGrandTotal()}\n\n` +
                `${supplierNotesSection}` +
                `Please let us know if you have any questions.\n\n` +
                `Best regards,\n` +
                `The Glass People`;

            setEmailBody(body);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sendEmail, supplierId, items, suppliers, notes]);

    const handleDirectDelete = async (path, type) => {
        const confirmDelete = window.confirm('Are you sure you want to delete this file permanently?');
        if (!confirmDelete) return;

        try {
            setLoading(true);
            await api.delete(`/purchase-orders/delete-file`, {
                data: {
                    po_id: editingPO.id,
                    file_path: path,
                    type: type
                }
            });

            if (type === 'drawing') {
                setExistingDrawings((prev) => prev.filter((p) => p !== path));
            } else {
                setExistingAttachments((prev) => prev.filter((p) => p !== path));
            }

            toast.success('File deleted successfully');
        } catch (error) {
            console.error('Delete Error:', error);
            toast.error('Failed to delete file');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (show) {
            fetchSuppliers();
            if (editingPO) {
                setSupplierId(editingPO.supplier_id || '');
                setNotes(editingPO.notes || '');
                if (editingPO.items && editingPO.items.length > 0) {
                    setItems(editingPO.items.map((item) => ({
                        description: item.item_name,
                        quantity: item.qty,
                        cost: item.price || item.cost || 0
                    })));
                }
                setExistingDrawings(editingPO.drawing_data || []);
                setExistingAttachments(editingPO.attachments || []);
                setDrawings([]);
                setManualFiles([]);
            } else {
                setSupplierId('');
                setNotes('');
                setItems([{ ...EMPTY_ITEM }]);
                setDrawings([]);
                setManualFiles([]);
                setExistingDrawings([]);
                setExistingAttachments([]);
                setSendEmail(false);
            }
        }
    }, [show, editingPO]);

    const fetchSuppliers = async () => {
        try {
            const res = await api.get('/suppliers');
            setSuppliers(res.data);
        } catch (err) { console.error('Error fetching suppliers'); }
    };

    const updateItem = (index, field, value) => {
        setItems((prev) => prev.map((it, i) => (i === index ? { ...it, [field]: value } : it)));
    };

    const handleSaveSketch = async () => {
        const image = await canvasRef.current.exportImage('png');
        setDrawings((prev) => [...prev, image]);
        canvasRef.current.clearCanvas();
        toast.success('Sketch added to list');
    };

    const handleFileChange = (e) => {
        const selectedFiles = Array.from(e.target.files);
        setManualFiles(selectedFiles);
    };

    const handleActionPO = async () => {
        if (!supplierId) return toast.error('Please select a supplier');
        setLoading(true);

        try {
            const formData = new FormData();
            formData.append('lead_id', leadId);
            formData.append('supplier_id', supplierId);
            formData.append('notes', notes);
            formData.append('items', JSON.stringify(items));
            formData.append('grand_total', calculateGrandTotal());

            formData.append('send_email', sendEmail ? 1 : 0);
            if (sendEmail) {
                formData.append('email_subject', emailSubject);
                formData.append('email_body', emailBody);
            }

            if (editingPO) {
                formData.append('_method', 'PATCH');
            }

            for (let i = 0; i < drawings.length; i++) {
                const res = await fetch(drawings[i]);
                const blob = await res.blob();
                formData.append('drawings[]', blob, `sketch_${i}.png`);
            }

            manualFiles.forEach((file) => {
                formData.append('attachments[]', file);
            });

            const url = editingPO ? `/purchase-orders/${editingPO.id}/update` : '/purchase-orders';

            await api.post(url, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            toast.success(editingPO ? 'PO Updated Successfully!' : 'PO Created Successfully!');
            onSuccess();
            onClose();
        } catch (error) {
            console.error('Full Error:', error.response?.data);
            toast.error(error.response?.data?.message || 'Error processing PO');
        } finally { setLoading(false); }
    };

    const storageUrl = import.meta.env.VITE_STORAGE_URL;

    return (
        <ModalShell
            show={show}
            onClose={onClose}
            busy={loading}
            size="xl"
            icon="bi-cart-check"
            title={editingPO ? `Edit purchase order #${editingPO.po_number}` : 'Create new purchase order'}
            subtitle="Add items, files and notes for the supplier"
            onSubmit={(e) => { e.preventDefault(); handleActionPO(); }}
            noValidate
            footer={
                <>
                    <Btn variant="ghost" onClick={onClose} disabled={loading}>Cancel</Btn>
                    <Btn type="submit" loading={loading}>
                        {loading
                            ? (editingPO ? 'Updating...' : 'Saving...')
                            : (editingPO ? 'Update PO' : 'Save PO')}
                    </Btn>
                </>
            }
        >
            <Field label="Supplier" required htmlFor="po-supplier">
                <select id="po-supplier" className="tgp-input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                    <option value="">Select supplier</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
            </Field>

            {/* Existing files (edit mode) */}
            {editingPO && (existingDrawings.length > 0 || existingAttachments.length > 0) && (
                <div className="tgp-box">
                    <Section>Current attachments</Section>
                    <div className="tgp-thumbs">
                        {existingDrawings.map((path, i) => (
                            <div key={`ex-d-${i}`} className="tgp-thumb">
                                <img src={`${storageUrl}/${path}`} alt="sketch" style={{ objectFit: 'contain' }} />
                                <em>Sketch</em>
                                <button type="button" title="Delete" disabled={loading} onClick={() => handleDirectDelete(path, 'drawing')}>×</button>
                            </div>
                        ))}
                        {existingAttachments.map((path, i) => {
                            const fileUrl = `${storageUrl}/${path}`;
                            const isImage = /\.(jpg|jpeg|png|gif|webp)$/i.test(path);

                            return isImage ? (
                                <div key={`ex-f-${i}`} className="tgp-thumb">
                                    <img src={fileUrl} alt="attachment" />
                                    <em>File</em>
                                    <button type="button" title="Delete" disabled={loading} onClick={() => handleDirectDelete(path, 'attachment')}>×</button>
                                </div>
                            ) : (
                                <a key={`ex-f-${i}`} href={fileUrl} target="_blank" rel="noopener noreferrer" className="tgp-file-chip">
                                    <i className="bi bi-paperclip"></i> View file
                                </a>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Items */}
            <Section>Purchase items</Section>
            <div className="tgp-items">
                {items.map((item, index) => (
                    <div className="tgp-item" key={index}>
                        <div className="a-desc">
                            <input
                                type="text" className="tgp-input" placeholder="Item description..."
                                value={item.description}
                                onChange={(e) => updateItem(index, 'description', e.target.value)}
                            />
                        </div>
                        <div className="a-qty">
                            <input
                                type="number" className="tgp-input num" placeholder="Qty" title="Quantity"
                                value={item.quantity}
                                onChange={(e) => updateItem(index, 'quantity', e.target.value)}
                            />
                        </div>
                        <div className="a-cost">
                            <input
                                type="number" className="tgp-input num" placeholder="0.00" title="Unit cost"
                                value={item.cost}
                                onChange={(e) => updateItem(index, 'cost', e.target.value)}
                            />
                        </div>
                        <div className="a-total">${(Number(item.quantity) * Number(item.cost)).toFixed(2)}</div>
                        <div className="a-del">
                            <button
                                type="button" className="tgp-icon-btn" title="Remove item"
                                onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
                            >
                                <i className="bi bi-trash"></i>
                            </button>
                        </div>
                    </div>
                ))}
            </div>

            <div className="tgp-sum">
                <button type="button" className="tgp-link" onClick={() => setItems((prev) => [...prev, { ...EMPTY_ITEM }])}>
                    <i className="bi bi-plus-circle"></i> Add item
                </button>
                <span>Grand total: <strong>${calculateGrandTotal()}</strong></span>
            </div>

            {/* Sketch pad (hidden by default, same as before) */}
            {SHOW_SKETCH_PAD && (
                <>
                    <Section>Site sketch</Section>
                    <div className="tgp-box" style={{ padding: 0, overflow: 'hidden', background: '#fff' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 8, borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                {['#2b3a67', '#198754', '#dc3545', '#000000'].map((c) => (
                                    <div
                                        key={c}
                                        onClick={() => setStrokeColor(c)}
                                        style={{
                                            width: 18, height: 18, backgroundColor: c, borderRadius: '50%', cursor: 'pointer',
                                            border: strokeColor === c ? '2px solid #fff' : 'none',
                                            outline: strokeColor === c ? '1px solid #2b3a67' : 'none'
                                        }}
                                    />
                                ))}
                                <input
                                    type="range" min="1" max="10" value={strokeWidth}
                                    onChange={(e) => setStrokeWidth(parseInt(e.target.value))}
                                    style={{ width: 60 }}
                                />
                            </div>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <button type="button" className="tgp-icon-btn" title="Undo" onClick={() => canvasRef.current.undo()}><i className="bi bi-arrow-counterclockwise"></i></button>
                                <button type="button" className="tgp-icon-btn" title="Clear" onClick={() => canvasRef.current.clearCanvas()}><i className="bi bi-trash"></i></button>
                                <Btn small onClick={handleSaveSketch}>Add sketch</Btn>
                            </div>
                        </div>
                        <div style={{ height: 220 }}>
                            <ReactSketchCanvas ref={canvasRef} strokeWidth={strokeWidth} strokeColor={strokeColor} canvasColor="#ffffff" style={{ border: 'none' }} />
                        </div>
                    </div>
                </>
            )}

            {/* New sketches preview */}
            {drawings.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                    <Section>New sketches to add</Section>
                    <div className="tgp-thumbs">
                        {drawings.map((src, i) => (
                            <div key={i} className="tgp-thumb">
                                <img src={src} alt="sketch" style={{ objectFit: 'contain' }} />
                                <button type="button" title="Remove" onClick={() => setDrawings((prev) => prev.filter((_, idx) => idx !== i))}>×</button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <Field
                label="Upload files" htmlFor="po-files"
                hint={manualFiles.length > 0 ? `${manualFiles.length} file${manualFiles.length > 1 ? 's' : ''} selected` : 'Optional'}
            >
                <input id="po-files" type="file" multiple className="tgp-input" onChange={handleFileChange} />
            </Field>

            <Field label="Notes to supplier" htmlFor="po-notes">
                <textarea
                    id="po-notes" className="tgp-input" rows="2"
                    value={notes} onChange={(e) => setNotes(e.target.value)}
                    placeholder="Special instructions..."
                />
            </Field>

            {/* Email */}
            <div className="tgp-box" style={{ marginBottom: 0 }}>
                <label className="tgp-check" style={{ marginBottom: sendEmail ? 12 : 0, fontWeight: 700 }}>
                    <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
                    Send email to supplier
                </label>

                {sendEmail && (
                    <>
                        <Field label="Subject" htmlFor="po-subject">
                            <input
                                id="po-subject" type="text" className="tgp-input"
                                placeholder="Subject"
                                value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)}
                            />
                        </Field>
                        <Field label="Message" htmlFor="po-body">
                            <textarea
                                id="po-body" rows="7" className="tgp-input"
                                value={emailBody} onChange={(e) => setEmailBody(e.target.value)}
                            />
                        </Field>
                        <div className="tgp-note tgp-note-info" style={{ marginBottom: 0 }}>
                            <i className="bi bi-paperclip"></i>
                            <span>Purchase order attachments will be attached automatically.</span>
                        </div>
                    </>
                )}
            </div>
        </ModalShell>
    );
};

export default CreatePOModal;