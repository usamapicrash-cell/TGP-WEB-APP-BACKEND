import React, { useState, useEffect, useMemo } from 'react';
import api from '../../../../api/axios';
import CreatePOModal from '../../modal/CreatePOModal';
import POPreviewModal from '../../modal/POPreviewModal';
import SupplierEmailModal from '../../modal/SupplierEmailModal';
import { toast } from 'react-hot-toast';
import Swal from 'sweetalert2';
import { TabStyles, SectionCard, StatCard, Pill, EmptyState } from '../../../../components/TabKit';

const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const POTab = ({ lead, leadId }) => {
    const [showEmailModal, setShowEmailModal] = useState(false);
    const [suppliers, setSuppliers] = useState([]); // eslint-disable-line no-unused-vars
    const [showModal, setShowModal] = useState(false);
    const [showPreviewModal, setShowPreviewModal] = useState(false);
    const [selectedPO, setSelectedPO] = useState(null);
    const [purchaseOrders, setPurchaseOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editingPO, setEditingPO] = useState(null);
    const [updatingStatus, setUpdatingStatus] = useState(null); // eslint-disable-line no-unused-vars

    const fetchPOs = async () => {
        try {
            setLoading(true);
            const response = await api.get(`/purchase-orders?lead_id=${leadId}`);
            setPurchaseOrders(response.data);
        } catch (error) {
            toast.error("Failed to load Purchase Orders");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (leadId) fetchPOs();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [leadId]);

    const totals = useMemo(() => {
        const cost = purchaseOrders.reduce((a, po) => a + parseFloat(po.total || 0), 0);
        const paid = purchaseOrders.reduce((a, po) => a + parseFloat(po.paid_amount || 0), 0);
        return { count: purchaseOrders.length, cost, paid, due: Math.max(0, cost - paid) };
    }, [purchaseOrders]);

    const handlePreview = (po) => {
        setSelectedPO(po);
        setShowPreviewModal(true);
    };

    const statusTone = (status) => ({
        draft: 'neutral',
        pending: 'warning',
        approved: 'success',
        delivered: 'info',
        cancelled: 'danger'
    }[status] || 'neutral');

    const handleEdit = (po) => {
        setEditingPO(po);
        setShowModal(true);
    };

    const handleCloseModal = () => {
        setShowModal(false);
        setEditingPO(null);
    };

    const handleStatusUpdate = async (po) => {
        const { value: newStatus } = await Swal.fire({
            title: 'Update PO Status',
            input: 'select',
            inputOptions: {
                draft: 'Draft',
                pending: 'Pending',
                approved: 'Approved',
                delivered: 'Delivered',
                cancelled: 'Cancelled'
            },
            inputValue: po.status,
            showCancelButton: true,
            reverseButtons: true,
            confirmButtonText: 'Update Status',
            cancelButtonText: 'Cancel',
            customClass: {
                container: 'my-swal-container',
                popup: 'border-0 shadow-lg rounded-4 w-90 w-sm-auto',
                title: 'fw-bold fs-5 pt-4',
                input: 'form-select small shadow-none mx-auto w-100 w-sm-75',
                confirmButton: 'btn px-4 py-2 fw-bold text-white order-2',
                cancelButton: 'btn btn-outline-secondary px-4 py-2 fw-bold order-1',
                actions: 'pb-4 pt-2 d-flex justify-content-center gap-2 gap-sm-3'
            },
            didOpen: () => {
                const confirmBtn = Swal.getConfirmButton();
                confirmBtn.style.backgroundColor = '#2b3a67';
                confirmBtn.style.borderRadius = '8px';

                const cancelBtn = Swal.getCancelButton();
                cancelBtn.style.borderRadius = '8px';
            },
            buttonsStyling: false,
        });

        if (newStatus && newStatus !== po.status) {
            try {
                const response = await api.patch(`/purchase-orders/${po.id}/status`, {
                    status: newStatus
                });

                setPurchaseOrders(prev =>
                    prev.map(item => item.id === po.id ? { ...item, status: response.data.status } : item)
                );

                toast.success(`PO status updated to ${newStatus}`);
            } catch (error) {
                console.error(error);
                toast.error(error.response?.data?.message || "Failed to update status");
            }
        }
    };

    const handleDelete = async (id) => {
        const result = await Swal.fire({
            title: 'Are you sure?',
            text: "You won't be able to revert this!",
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Yes, delete it!',
            customClass: {
                popup: 'border-0 shadow-lg rounded-4',
                confirmButton: 'btn btn-danger px-4 py-2 shadow-none rounded-3',
                cancelButton: 'btn btn-light px-4 py-2 ms-2 shadow-none rounded-3'
            },
            buttonsStyling: false
        });

        if (result.isConfirmed) {
            try {
                await api.delete(`/purchase-orders/${id}`);
                setPurchaseOrders(prev => prev.filter(po => po.id !== id));
                toast.success("Purchase Order deleted");
            } catch (error) {
                const errorMsg = error.response?.data?.message || "Failed to delete PO";
                toast.error(errorMsg);
            }
        }
    };

    const handleAddPayment = async (po) => {
        const remainingBalance = po.total - (po.paid_amount || 0);

        const { value: formValues } = await Swal.fire({
            title: 'Add Payment',
            html: `
                <div class="text-start px-1 px-sm-3">
                    <label class="small fw-bold text-muted mb-1">REMAINING BALANCE: $${remainingBalance.toLocaleString()}</label>
                    <input id="swal-amount" type="number" class="form-control mb-3 shadow-none" placeholder="Enter amount" value="${remainingBalance}">

                    <label class="small fw-bold text-muted mb-1">PAYMENT METHOD</label>
                    <select id="swal-method" class="form-select shadow-none">
                        <option value="Cash">Cash</option>
                        <option value="Bank Transfer">Bank Transfer</option>
                        <option value="Cheque">Cheque</option>
                        <option value="Online">Online</option>
                    </select>
                </div>
            `,
            showCancelButton: true,
            reverseButtons: true,
            confirmButtonText: 'Record Payment',
            cancelButtonText: 'Cancel',
            customClass: {
                popup: 'border-0 shadow-lg rounded-4',
                title: 'fw-bold fs-5 pt-4',
                confirmButton: 'btn px-4 py-2 fw-bold text-white',
                cancelButton: 'btn btn-light px-4 py-2 fw-bold',
                actions: 'pb-4 pt-2 d-flex justify-content-center gap-2 gap-sm-3'
            },
            didOpen: () => {
                const confirmBtn = Swal.getConfirmButton();
                confirmBtn.style.backgroundColor = '#2b3a67';
                confirmBtn.style.borderRadius = '8px';
                Swal.getCancelButton().style.borderRadius = '8px';
            },
            buttonsStyling: false,
            preConfirm: () => {
                const amount = document.getElementById('swal-amount').value;
                const method = document.getElementById('swal-method').value;
                if (!amount || amount <= 0) {
                    Swal.showValidationMessage('Please enter a valid amount');
                    return false;
                }
                if (amount > remainingBalance) {
                    Swal.showValidationMessage(`Amount exceeds balance ($${remainingBalance})`);
                    return false;
                }
                return { amount, payment_method: method };
            }
        });

        if (formValues) {
            try {
                setLoading(true);
                const response = await api.post(`/purchase-orders/${po.id}/payment`, formValues);

                setPurchaseOrders(prev => prev.map(item =>
                    item.id === po.id ? {
                        ...item,
                        paid_amount: response.data.paid_amount,
                        payment_status: response.data.payment_status
                    } : item
                ));

                toast.success(response.data.message);
            } catch (error) {
                const errorMsg = error.response?.data?.message || "Failed to add payment";
                toast.error(errorMsg);
            } finally {
                setLoading(false);
            }
        }
    };

    // --- TABLE SKELETON ---
    const TableSkeleton = () => (
        <>
            {[...Array(4)].map((_, i) => (
                <tr key={i}>
                    <td><div className="tk-skel" style={{ width: '80px', height: '16px' }}></div></td>
                    <td><div className="tk-skel mb-1" style={{ width: '120px', height: '14px' }}></div><div className="tk-skel" style={{ width: '50px', height: '10px' }}></div></td>
                    <td><div className="tk-skel" style={{ width: '70px', height: '16px' }}></div></td>
                    <td><div className="tk-skel" style={{ width: '70px', height: '16px' }}></div></td>
                    <td><div className="tk-skel" style={{ width: '70px', height: '20px', borderRadius: '12px' }}></div></td>
                    <td><div className="tk-skel" style={{ width: '80px', height: '14px' }}></div></td>
                    <td className="text-end"><div className="tk-skel ms-auto" style={{ width: '28px', height: '28px', borderRadius: '8px' }}></div></td>
                </tr>
            ))}
        </>
    );

    return (
        <div className="d-flex flex-column gap-3 animate__animated animate__fadeIn">
            <TabStyles />
            <style>{`
                .po-wrap { overflow: visible; }
                @media (max-width: 991.98px) { .po-wrap { overflow-x: auto; } }
                .po-menu .dropdown-item { font-size: .85rem; padding: 9px 14px; display: flex; align-items: center; gap: 10px; }
            `}</style>

            {/* Summary */}
            <div className="row g-3">
                <div className="col-12 col-sm-4">
                    <StatCard label="Total PO Cost" value={money(totals.cost)} icon="bi-receipt" tone="primary" footer={`${totals.count} purchase ${totals.count === 1 ? 'order' : 'orders'}`} />
                </div>
                <div className="col-12 col-sm-4">
                    <StatCard label="Paid to Suppliers" value={money(totals.paid)} icon="bi-cash-stack" tone="success" progress={totals.cost > 0 ? (totals.paid / totals.cost) * 100 : 0} />
                </div>
                <div className="col-12 col-sm-4">
                    <StatCard label="Outstanding" value={money(totals.due)} icon="bi-clock-history" tone="danger" footer="Left to pay on all POs" />
                </div>
            </div>

            <SectionCard
                icon="bi-cart3"
                title="Purchase Orders"
                subtitle="Manage supplier procurement and costs"
                flush
                action={
                    <>
                        <button type="button" onClick={() => setShowEmailModal(true)} className="tk-btn tk-btn-outline">
                            <i className="bi bi-envelope"></i> Get Pricing
                        </button>
                        <button type="button" onClick={() => setShowModal(true)} className="tk-btn tk-btn-primary">
                            <i className="bi bi-plus-lg"></i> Create PO
                        </button>
                    </>
                }
            >
                <div className="po-wrap">
                    <table className="tk-table">
                        <thead>
                            <tr>
                                <th>PO #</th>
                                <th>Supplier</th>
                                <th>Cost</th>
                                <th>Payment</th>
                                <th>Status</th>
                                <th>Date</th>
                                <th className="text-end">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <TableSkeleton />
                            ) : purchaseOrders.length === 0 ? (
                                <tr>
                                    <td colSpan="7" style={{ padding: 0 }}>
                                        <EmptyState icon="bi-file-earmark-x" title="No purchase orders yet" text="Create a PO to order materials from a supplier for this lead." />
                                    </td>
                                </tr>
                            ) : purchaseOrders.map((po) => (
                                <tr key={po.id}>
                                    <td className="fw-bold" style={{ color: '#2b3a67' }}>{po.po_number}</td>
                                    <td>
                                        <div className="fw-semibold text-dark">{po.supplier?.name}</div>
                                        <div className="text-muted" style={{ fontSize: '.72rem' }}>{po.items_count || po.items?.length || 0} items</div>
                                    </td>
                                    <td className="fw-bold text-dark">{money(po.total)}</td>
                                    <td>
                                        <Pill tone={po.payment_status === 'paid' ? 'success' : 'warning'}>{po.payment_status || 'unpaid'}</Pill>
                                        <div className="text-muted mt-1" style={{ fontSize: '.72rem' }}>{money(po.paid_amount)} paid</div>
                                    </td>
                                    <td><Pill tone={statusTone(po.status)}>{po.status}</Pill></td>
                                    <td className="text-muted" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}>
                                        <i className="bi bi-calendar3 me-1"></i>
                                        {new Date(po.created_at).toLocaleDateString()}
                                    </td>
                                    <td className="text-end">
                                        <div className="dropdown">
                                            <button className="tk-icon-btn" type="button" data-bs-toggle="dropdown" aria-expanded="false">
                                                <i className="bi bi-three-dots-vertical"></i>
                                            </button>
                                            <ul className="dropdown-menu dropdown-menu-end shadow border-0 po-menu" style={{ borderRadius: '12px' }}>
                                                <li><button className="dropdown-item" onClick={() => handlePreview(po)}><i className="bi bi-eye text-muted"></i> View Details</button></li>
                                                <li><button className="dropdown-item" onClick={() => handleEdit(po)}><i className="bi bi-pencil-square text-primary"></i> Edit PO</button></li>
                                                <li><button className="dropdown-item" onClick={() => handleStatusUpdate(po)}><i className="bi bi-arrow-repeat text-warning"></i> Change Status</button></li>
                                                <li><button className="dropdown-item" onClick={() => handleAddPayment(po)}><i className="bi bi-cash-stack text-success"></i> Add Payment</button></li>
                                                <li><hr className="dropdown-divider" /></li>
                                                <li><button className="dropdown-item text-danger" onClick={() => handleDelete(po.id)}><i className="bi bi-trash"></i> Delete PO</button></li>
                                            </ul>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </SectionCard>

            {/* --- MODALS --- */}
            <CreatePOModal
                show={showModal}
                onClose={handleCloseModal}
                leadId={leadId}
                lead={lead}
                onSuccess={fetchPOs}
                editingPO={editingPO}
            />

            <SupplierEmailModal
                show={showEmailModal}
                onClose={() => setShowEmailModal(false)}
                leadId={leadId}
                lead={lead}
            />

            <POPreviewModal
                show={showPreviewModal}
                onClose={() => setShowPreviewModal(false)}
                poData={selectedPO}
            />
        </div>
    );
};

export default POTab;