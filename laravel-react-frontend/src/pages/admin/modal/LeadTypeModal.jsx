import React, { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { alert, notify } from '../../../utils/notifier';
import ModalShell, { Field, Btn } from './ModalShell';

const LeadTypeModal = ({ show, onClose }) => {
    const [types, setTypes] = useState([]);
    const [newName, setNewName] = useState('');
    const [loading, setLoading] = useState(false);

    const fetchTypes = async () => {
        try {
            const response = await api.get('/lead-types');
            setTypes(response.data);
        } catch (err) {
            console.error('Error fetching types', err);
        }
    };

    useEffect(() => {
        if (show) fetchTypes();
    }, [show]);

    const handleAdd = async (e) => {
        e.preventDefault();
        if (!newName.trim()) return;
        setLoading(true);
        try {
            await api.post('/lead-types', { name: newName });
            setNewName('');
            notify.success('Project type added successfully! 🚀');
            fetchTypes();
        } catch (err) {
            alert.error('Addition Failed', err.response?.data?.message || 'Failed to add type');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id) => {
        const isConfirmed = await alert.confirm(
            'Delete Project Type?',
            'Make sure this type is not assigned to any lead.'
        );

        if (isConfirmed) {
            try {
                await api.delete(`/lead-types/${id}`);
                notify.success('Type deleted!');
                fetchTypes();
            } catch (err) {
                // Usually a foreign key constraint on the backend
                alert.error('Cannot Delete', 'This type is currently in use and cannot be removed.');
            }
        }
    };

    return (
        <ModalShell
            show={show}
            onClose={onClose}
            size="md"
            zIndex={2010}
            icon="bi-tags"
            title="Project types"
            subtitle="The work types you can pick on a lead"
            footer={<Btn variant="ghost" onClick={onClose}>Close</Btn>}
        >
            <form onSubmit={handleAdd}>
                <Field label="Add new type" htmlFor="lt-name">
                    <div className="tgp-add-row" style={{ marginBottom: 0 }}>
                        <input
                            id="lt-name" type="text" className="tgp-input"
                            placeholder="e.g. Store Front"
                            value={newName} onChange={(e) => setNewName(e.target.value)}
                        />
                        <Btn type="submit" icon="bi-plus-lg" loading={loading} disabled={!newName.trim()}>Add</Btn>
                    </div>
                </Field>
            </form>

            <div className="tgp-label" style={{ margin: '18px 0 8px' }}>Existing types</div>
            {types.length === 0 ? (
                <div className="tgp-empty">No project types found.</div>
            ) : (
                <div className="tgp-type-grid">
                    {types.map((type) => (
                        <div key={type.id} className="tgp-type-card">
                            <div>
                                <strong title={type.name}>{type.name}</strong>
                                <small><i className="bi bi-person me-1"></i>{type.creator?.name || 'System'}</small>
                            </div>
                            <button
                                type="button" className="tgp-icon-btn"
                                onClick={() => handleDelete(type.id)}
                                aria-label={`Delete ${type.name}`} title="Delete"
                            >
                                <i className="bi bi-trash3"></i>
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </ModalShell>
    );
};

export default LeadTypeModal;