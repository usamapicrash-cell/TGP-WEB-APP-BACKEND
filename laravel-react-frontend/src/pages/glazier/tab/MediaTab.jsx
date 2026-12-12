import React, { useState, useRef, useEffect, useCallback } from 'react';
import api from '../../../api/axios';
import { toast } from 'react-hot-toast';
import Lightbox from 'yet-another-react-lightbox';
import 'yet-another-react-lightbox/styles.css';

const SECTIONS = [
    { title: 'Before work', type: 'before', description: 'Site condition before you start', icon: 'bi-camera', color: '#b36b00', bg: '#fff4e0' },
    { title: 'During work', type: 'during', description: 'Progress photos while working', icon: 'bi-tools', color: '#34497e', bg: 'rgba(52,73,126,.10)' },
];

const isPDF = (path) => path?.toLowerCase().endsWith('.pdf');

const MediaTab = ({ lead, onRefresh, onUpdate }) => {
    const [uploading, setUploading] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [downloadingId, setDownloadingId] = useState(null);
    const [mediaItems, setMediaItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [lightbox, setLightbox] = useState({ open: false, slides: [], index: 0 });
    const [openDropdown, setOpenDropdown] = useState(null);
    const [activeSectionType, setActiveSectionType] = useState(null);
    const fileInputRef = useRef(null);

    const gjob = lead?.gjob;
    const STORAGE_BASE = import.meta.env.VITE_STORAGE_URL;
    const fileUrl = (path) => (/^https?:\/\//.test(path || '') ? path : `${STORAGE_BASE}/${path}`);
    const refreshParent = onRefresh || onUpdate;

    useEffect(() => {
        const close = () => setOpenDropdown(null);
        document.addEventListener('click', close);
        return () => document.removeEventListener('click', close);
    }, []);

    const loadMedia = useCallback(async () => {
        if (!gjob?.id) { setLoading(false); return; }
        try {
            const response = await api.get(`/jobs/${gjob.id}/media`);
            setMediaItems(Array.isArray(response.data) ? response.data : []);
        } catch (err) {
            console.error('Fetch error:', err);
        } finally {
            setLoading(false);
        }
    }, [gjob?.id]);

    useEffect(() => {
        if (gjob?.media) { setMediaItems(gjob.media); setLoading(false); }
        else loadMedia();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lead?.id, gjob?.id]);

    const handleUploadClick = (type) => {
        if (uploading) return;
        setActiveSectionType(type);
        fileInputRef.current?.click();
    };

    const handleFileChange = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = null;
        if (!files.length || !gjob?.id) return;

        const label = SECTIONS.find((s) => s.type === activeSectionType)?.title || activeSectionType;
        const toastId = toast.loading(`Uploading ${files.length > 1 ? `${files.length} files` : 'file'} to ${label}...`);
        setUploading(true);
        let failed = 0;
        for (const file of files) {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('type', activeSectionType);
            try {
                // eslint-disable-next-line no-await-in-loop
                await api.post(`/jobs/${gjob.id}/media`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
            } catch (err) {
                failed += 1;
            }
        }
        if (failed === 0) toast.success('Uploaded', { id: toastId });
        else if (failed === files.length) toast.error('Upload failed', { id: toastId });
        else toast.error(`${failed} of ${files.length} files failed`, { id: toastId });
        await loadMedia();
        if (refreshParent) refreshParent();
        setUploading(false);
    };

    const handleDeleteMedia = async (mediaId) => {
        if (!window.confirm('Delete this file? This cannot be undone.')) return;
        const toastId = toast.loading('Deleting file...');
        setDeletingId(mediaId);
        try {
            await api.delete(`/jobs/${gjob.id}/media/${mediaId}`);
            setMediaItems((prev) => prev.filter((item) => item.id !== mediaId));
            toast.success('Deleted', { id: toastId });
            await loadMedia();
            if (refreshParent) refreshParent();
        } catch (err) {
            toast.error('Failed to delete file', { id: toastId });
        } finally {
            setDeletingId(null);
        }
    };

    const handleDownloadMedia = async (mediaId, filePath) => {
        if (!gjob?.id || !mediaId) return;
        const toastId = toast.loading('Downloading file...');
        setDownloadingId(mediaId);
        try {
            const response = await api.get(`/jobs/${gjob.id}/media/${mediaId}/download`, { responseType: 'blob' });
            const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = blobUrl;
            link.setAttribute('download', filePath ? filePath.split('/').pop() : 'job-media-file');
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(blobUrl);
            toast.success('Downloaded', { id: toastId });
        } catch (error) {
            console.error('Download error:', error);
            toast.error('Failed to download file', { id: toastId });
        } finally {
            setDownloadingId(null);
        }
    };

    const openViewer = (items, item) => {
        const images = items.filter((m) => !isPDF(m.file_path));
        setLightbox({
            open: true,
            slides: images.map((m) => ({ src: fileUrl(m.file_path) })),
            index: Math.max(0, images.findIndex((m) => m.id === item.id)),
        });
    };

    if (!gjob?.id) {
        return (
            <div className="mt-card mt-empty">
                <span className="mt-empty-icon"><i className="bi bi-images"></i></span>
                <div className="mt-empty-title">Media not available</div>
                <div className="mt-sub">This lead has not been turned into a job yet.</div>
                <style>{styles}</style>
            </div>
        );
    }

    return (
        <div className="mt-wrap">
            <input type="file" ref={fileInputRef} onChange={handleFileChange} hidden accept="image/*,.pdf" multiple />

            {SECTIONS.map((section) => {
                const items = mediaItems.filter((m) => m.work_stage === section.type);
                const isUploadingHere = uploading && activeSectionType === section.type;
                return (
                    <section key={section.type} className="mt-card">
                        <div className="mt-head">
                            <span className="mt-head-icon" style={{ background: section.bg, color: section.color }}>
                                <i className={`bi ${section.icon}`}></i>
                            </span>
                            <div className="min-w-0 flex-grow-1">
                                <h3 className="mt-title">{section.title}</h3>
                                <p className="mt-sub">{section.description}</p>
                            </div>
                            <span className="mt-count">{items.length}</span>
                        </div>

                        <div className="mt-grid">
                            <button
                                type="button"
                                className="mt-add"
                                onClick={() => handleUploadClick(section.type)}
                                disabled={uploading}
                            >
                                {isUploadingHere ? (
                                    <span className="spinner-border spinner-border-sm" style={{ color: '#34497e' }}></span>
                                ) : (
                                    <>
                                        <span className="mt-add-icon"><i className="bi bi-camera-fill"></i></span>
                                        <span className="mt-add-text">Add photo</span>
                                        <span className="mt-add-hint">or PDF</span>
                                    </>
                                )}
                            </button>

                            {loading
                                ? [1, 2].map((i) => <div key={i} className="mt-tile mt-skel" />)
                                : items.map((item) => {
                                    const url = fileUrl(item.file_path);
                                    const pdf = isPDF(item.file_path);
                                    const busy = deletingId === item.id || downloadingId === item.id;
                                    const menuOpen = openDropdown === item.id;
                                    return (
                                        <div key={item.id} className="mt-tile">
                                            {busy && (
                                                <div className="mt-busy">
                                                    <span className={`spinner-border spinner-border-sm ${deletingId === item.id ? 'text-danger' : ''}`} style={deletingId === item.id ? undefined : { color: '#34497e' }}></span>
                                                </div>
                                            )}

                                            {pdf ? (
                                                <a href={url} target="_blank" rel="noreferrer" className="mt-pdf">
                                                    <i className="bi bi-file-earmark-pdf-fill"></i>
                                                    <span>PDF</span>
                                                </a>
                                            ) : (
                                                <button type="button" className="mt-img-btn" onClick={() => openViewer(items, item)} aria-label="View photo">
                                                    <img src={url} alt="Job media" loading="lazy" />
                                                </button>
                                            )}

                                            <div className="mt-menu" onClick={(e) => e.stopPropagation()}>
                                                <button
                                                    type="button"
                                                    className="mt-menu-btn"
                                                    onClick={() => setOpenDropdown(menuOpen ? null : item.id)}
                                                    aria-label="File options"
                                                >
                                                    <i className="bi bi-three-dots-vertical"></i>
                                                </button>
                                                {menuOpen && (
                                                    <div className="mt-dropdown">
                                                        {pdf ? (
                                                            <a href={url} target="_blank" rel="noreferrer" className="mt-dd-item" onClick={() => setOpenDropdown(null)}>
                                                                <i className="bi bi-box-arrow-up-right"></i> Open PDF
                                                            </a>
                                                        ) : (
                                                            <button type="button" className="mt-dd-item" onClick={() => { openViewer(items, item); setOpenDropdown(null); }}>
                                                                <i className="bi bi-arrows-fullscreen"></i> View
                                                            </button>
                                                        )}
                                                        <button type="button" className="mt-dd-item" onClick={() => { setOpenDropdown(null); handleDownloadMedia(item.id, item.file_path); }}>
                                                            <i className="bi bi-download"></i> Download
                                                        </button>
                                                        <button type="button" className="mt-dd-item danger" onClick={() => { setOpenDropdown(null); handleDeleteMedia(item.id); }}>
                                                            <i className="bi bi-trash3"></i> Delete
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                        </div>
                    </section>
                );
            })}

            <Lightbox
                open={lightbox.open}
                close={() => setLightbox((l) => ({ ...l, open: false }))}
                slides={lightbox.slides}
                index={lightbox.index}
            />

            <style>{styles}</style>
        </div>
    );
};

const styles = `
    .mt-wrap { display: flex; flex-direction: column; gap: 14px; }
    .mt-card { --mt-navy: #34497e; --mt-muted: #8a94a6; --mt-border: #eef1f5; color: #2f3542; background: #fff; border: 1px solid var(--mt-border); border-radius: 20px; padding: 16px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.04); }
    .min-w-0 { min-width: 0; }
    .mt-head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
    .mt-head-icon { width: 40px; height: 40px; border-radius: 12px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; }
    .mt-title { font-size: .98rem; font-weight: 700; margin: 0; }
    .mt-sub { font-size: .76rem; color: var(--mt-muted, #8a94a6); margin: 0; }
    .mt-count { min-width: 26px; height: 24px; padding: 0 8px; border-radius: 999px; background: #f1f4f9; color: #5b6575; font-size: .76rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }

    .mt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 10px; }
    @media (min-width: 768px) { .mt-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; } }
    .mt-tile, .mt-add { position: relative; aspect-ratio: 1 / 1; border-radius: 16px; overflow: hidden; }
    .mt-add {
        border: 2px dashed #cfd7e4; background: #f8fafc; color: var(--mt-navy, #34497e);
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; transition: all .15s ease;
    }
    .mt-add:hover:not(:disabled) { border-color: #34497e; background: #f1f4fb; }
    .mt-add:disabled { cursor: not-allowed; opacity: .7; }
    .mt-add-icon { width: 38px; height: 38px; border-radius: 12px; background: #34497e; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 1rem; box-shadow: 0 6px 14px rgba(52,73,126,.25); }
    .mt-add-text { font-size: .78rem; font-weight: 700; margin-top: 4px; }
    .mt-add-hint { font-size: .66rem; color: #8a94a6; }

    .mt-tile { background: #f1f4f9; border: 1px solid #eef1f5; }
    .mt-img-btn { display: block; width: 100%; height: 100%; border: 0; padding: 0; background: none; cursor: zoom-in; }
    .mt-img-btn img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .25s ease; }
    .mt-img-btn:hover img { transform: scale(1.04); }
    .mt-pdf { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-decoration: none; background: #fff5f5; color: #c62828; font-weight: 700; font-size: .74rem; }
    .mt-pdf i { font-size: 2rem; }
    .mt-busy { position: absolute; inset: 0; z-index: 3; background: rgba(255,255,255,.75); display: flex; align-items: center; justify-content: center; }

    .mt-menu { position: absolute; top: 6px; right: 6px; z-index: 4; }
    .mt-menu-btn { width: 30px; height: 30px; border-radius: 50%; border: 0; background: rgba(255,255,255,.92); color: #2f3542; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(16,24,40,.18); }
    .mt-dropdown { position: absolute; right: 0; top: calc(100% + 6px); width: 150px; background: #fff; border: 1px solid #eef1f5; border-radius: 12px; padding: 4px; box-shadow: 0 12px 28px rgba(16,24,40,.18); animation: mtDrop .12s ease-out; }
    .mt-dd-item { width: 100%; display: flex; align-items: center; gap: 8px; padding: 9px 10px; border: 0; border-radius: 9px; background: none; text-align: left; font-size: .8rem; font-weight: 600; color: #2f3542; text-decoration: none; }
    .mt-dd-item i { color: #8a94a6; }
    .mt-dd-item:hover { background: #f4f6fa; color: #2f3542; }
    .mt-dd-item.danger, .mt-dd-item.danger i { color: #c62828; }
    .mt-dd-item.danger:hover { background: #fdecec; }
    @keyframes mtDrop { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }

    .mt-skel { background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%); background-size: 200% 100%; animation: mtShimmer 1.4s infinite; }
    @keyframes mtShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

    .mt-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 32px 16px; }
    .mt-empty-icon { width: 54px; height: 54px; border-radius: 16px; background: #f1f4f9; color: #8a94a6; display: flex; align-items: center; justify-content: center; font-size: 1.4rem; margin-bottom: 10px; }
    .mt-empty-title { font-weight: 700; }
`;

export default MediaTab;