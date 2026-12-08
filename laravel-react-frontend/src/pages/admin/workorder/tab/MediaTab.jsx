import React, { useState, useRef, useEffect } from 'react';
import api from '../../../../api/axios';
import { toast } from 'react-hot-toast';
import Lightbox from "yet-another-react-lightbox";
import "yet-another-react-lightbox/styles.css";
import { TabStyles, SectionCard, Pill, NAVY } from '../../../../components/TabKit';

const MediaTab = ({ lead, onRefresh }) => {
    const [uploading, setUploading] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [downloadingId, setDownloadingId] = useState(null);
    const [mediaItems, setMediaItems] = useState([]);
    const [openLightbox, setOpenLightbox] = useState(false);
    const [lightboxIndex, setLightboxIndex] = useState(0);
    const [lightboxSlides, setLightboxSlides] = useState([]);

    const fileInputRef = useRef(null);
    const [activeSectionType, setActiveSectionType] = useState(null);

    const gjob = lead?.gjob;
    const STORAGE_BASE = import.meta.env.VITE_STORAGE_URL;

    const loadMedia = async () => {
        if (!gjob?.id) {
            setMediaItems([]);
            return;
        }
        try {
            const response = await api.get(`/jobs/${gjob.id}/media`);
            setMediaItems(response.data);
        } catch (err) {
            console.error("Fetch error:", err);
        }
    };

    useEffect(() => {
        setMediaItems([]);
        loadMedia();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lead?.id, gjob?.id]);

    const handleUploadClick = (type) => {
        setActiveSectionType(type);
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file || !gjob?.id) return;

        const formData = new FormData();
        formData.append('file', file);
        formData.append('type', activeSectionType);

        const toastId = toast.loading(`Uploading to ${activeSectionType}...`);
        setUploading(true);

        try {
            await api.post(`/jobs/${gjob.id}/media`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            toast.success("Uploaded successfully", { id: toastId });
            await loadMedia();
            if (onRefresh) onRefresh();
        } catch (err) {
            toast.error("Upload failed", { id: toastId });
        } finally {
            setUploading(false);
            e.target.value = null;
        }
    };

    const handleDeleteMedia = async (mediaId) => {
        if (!window.confirm("Are you sure you want to delete this media item?")) return;

        const toastId = toast.loading("Deleting file...");
        setDeletingId(mediaId);

        try {
            await api.delete(`/jobs/${gjob.id}/media/${mediaId}`);
            setMediaItems((prev) => prev.filter((item) => item.id !== mediaId));
            toast.success("Deleted successfully", { id: toastId });
            await loadMedia();
            if (onRefresh) onRefresh();
        } catch (err) {
            toast.error("Failed to delete media", { id: toastId });
        } finally {
            setDeletingId(null);
        }
    };

    // Authenticated API Download Handler
    const handleDownloadMedia = async (e, mediaId, filePath) => {
        e.preventDefault();
        e.stopPropagation();

        if (!gjob?.id || !mediaId) return;

        const toastId = toast.loading("Downloading file...");
        setDownloadingId(mediaId);

        try {
            const response = await api.get(`/jobs/${gjob.id}/media/${mediaId}/download`, {
                responseType: 'blob'
            });

            const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
            const fileName = filePath ? filePath.split('/').pop() : 'job-media-file';

            const link = document.createElement('a');
            link.href = blobUrl;
            link.setAttribute('download', fileName);
            document.body.appendChild(link);
            link.click();

            link.remove();
            window.URL.revokeObjectURL(blobUrl);

            toast.success("Downloaded successfully", { id: toastId });
        } catch (error) {
            console.error("Download error:", error);
            toast.error("Failed to download media file", { id: toastId });
        } finally {
            setDownloadingId(null);
        }
    };

    const isPDF = (path) => path?.toLowerCase().endsWith('.pdf');

    const handleOpenLightbox = (items, currentPath) => {
        const imageSlides = items
            .filter(item => !isPDF(item.file_path))
            .map(item => ({ src: `${STORAGE_BASE}/${item.file_path}` }));

        const targetIndex = imageSlides.findIndex(slide => slide.src.endsWith(currentPath));
        setLightboxSlides(imageSlides);
        setLightboxIndex(targetIndex !== -1 ? targetIndex : 0);
        setOpenLightbox(true);
    };

    const sections = [
        { title: "Before Work", type: "before", icon: "bi-camera", description: "Initial site condition", items: mediaItems.filter(m => m.work_stage === 'before') },
        { title: "During Work", type: "during", icon: "bi-tools", description: "Progress updates", items: mediaItems.filter(m => m.work_stage === 'during') }
    ];

    const noJob = !gjob?.id;

    return (
        <div className="d-flex flex-column gap-3 animate__animated animate__fadeIn">
            <TabStyles />
            <style>{`
                .md-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 14px; }
                .md-upload, .md-item { height: 150px; border-radius: 14px; }
                .md-upload {
                    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
                    border: 2px dashed #d5dce8; background: #f8fafc; color: #64748b; cursor: pointer; transition: all .15s ease;
                }
                .md-upload:hover:not(.disabled) { border-color: ${NAVY}; background: rgba(43,58,103,.05); color: ${NAVY}; }
                .md-upload.disabled { opacity: .55; cursor: not-allowed; }
                .md-upload i { font-size: 1.7rem; }
                .md-upload span { font-size: .75rem; font-weight: 600; }
                .md-item { position: relative; overflow: hidden; background: #f1f4f9; border: 1px solid #e8ecf3; }
                .md-item img { width: 100%; height: 100%; object-fit: cover; display: block; cursor: zoom-in; transition: transform .25s ease; }
                .md-item:hover img { transform: scale(1.04); }
                .md-pdf { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-decoration: none; color: #334155; }
                .md-pdf i { font-size: 2.4rem; color: #dc3545; }
                .md-pdf span { font-size: .75rem; font-weight: 600; }
                .md-overlay {
                    position: absolute; inset: auto 0 0 0; padding: 22px 8px 8px; display: flex; align-items: center; justify-content: space-between; gap: 6px;
                    background: linear-gradient(to top, rgba(15,23,42,.72), rgba(15,23,42,0));
                    opacity: 0; transition: opacity .15s ease;
                }
                .md-item:hover .md-overlay { opacity: 1; }
                @media (hover: none) { .md-overlay { opacity: 1; } }
                .md-name { color: #fff; font-size: .66rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; }
                .md-actions { display: flex; gap: 5px; flex-shrink: 0; }
                .md-act {
                    width: 28px; height: 28px; border-radius: 8px; border: 0; background: rgba(255,255,255,.92); color: #334155;
                    display: inline-flex; align-items: center; justify-content: center; font-size: .8rem; text-decoration: none; cursor: pointer;
                }
                .md-act:hover { background: #fff; color: ${NAVY}; }
                .md-act.danger:hover { color: #d52b1e; }
                .md-busy { position: absolute; inset: 0; background: rgba(255,255,255,.75); display: flex; align-items: center; justify-content: center; z-index: 3; }
            `}</style>

            <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                className="d-none"
                accept="image/*,.pdf"
            />

            {noJob && (
                <div className="tk-card px-3 py-3 d-flex align-items-center gap-3" style={{ borderColor: '#ffe3a3', background: '#fffaf0' }}>
                    <i className="bi bi-info-circle-fill" style={{ color: '#b7791f' }}></i>
                    <span style={{ fontSize: '.85rem', color: '#7a5a12' }}>
                        Media can be attached once this lead is converted to a job.
                    </span>
                </div>
            )}

            {sections.map((section) => (
                <SectionCard
                    key={section.type}
                    icon={section.icon}
                    title={section.title}
                    subtitle={section.description}
                    action={<Pill tone="primary">{section.items.length} {section.items.length === 1 ? 'file' : 'files'}</Pill>}
                >
                    <div className="md-grid">
                        {/* Upload Tile */}
                        <div
                            className={`md-upload ${(uploading || noJob) ? 'disabled' : ''}`}
                            onClick={() => !uploading && !noJob && handleUploadClick(section.type)}
                        >
                            {uploading && activeSectionType === section.type ? (
                                <div className="spinner-border" style={{ width: '1.5rem', height: '1.5rem', color: NAVY }}></div>
                            ) : (
                                <>
                                    <i className="bi bi-cloud-arrow-up"></i>
                                    <span>Upload Media</span>
                                </>
                            )}
                        </div>

                        {/* Media Items */}
                        {section.items.map((item) => {
                            const fileUrl = `${STORAGE_BASE}/${item.file_path}`;
                            const isFilePdf = isPDF(item.file_path);
                            const isDeletingThis = deletingId === item.id;
                            const isDownloadingThis = downloadingId === item.id;
                            const fileName = item.file_path?.split('/').pop();

                            return (
                                <div key={item.id} className="md-item">
                                    {(isDeletingThis || isDownloadingThis) && (
                                        <div className="md-busy">
                                            <div className={`spinner-border ${isDeletingThis ? 'text-danger' : ''}`} style={{ width: '1.5rem', height: '1.5rem', color: isDeletingThis ? undefined : NAVY }}></div>
                                        </div>
                                    )}

                                    {isFilePdf ? (
                                        <a href={fileUrl} target="_blank" rel="noreferrer" className="md-pdf">
                                            <i className="bi bi-file-earmark-pdf-fill"></i>
                                            <span>PDF Document</span>
                                        </a>
                                    ) : (
                                        <img
                                            src={fileUrl}
                                            alt="Work media"
                                            onClick={() => handleOpenLightbox(section.items, item.file_path)}
                                        />
                                    )}

                                    <div className="md-overlay">
                                        <span className="md-name" title={fileName}>{fileName}</span>
                                        <div className="md-actions">
                                            {isFilePdf ? (
                                                <a href={fileUrl} target="_blank" rel="noreferrer" className="md-act" title="View PDF">
                                                    <i className="bi bi-box-arrow-up-right"></i>
                                                </a>
                                            ) : (
                                                <button type="button" className="md-act" title="View" onClick={() => handleOpenLightbox(section.items, item.file_path)}>
                                                    <i className="bi bi-arrows-fullscreen"></i>
                                                </button>
                                            )}
                                            <button type="button" className="md-act" title="Download" onClick={(e) => handleDownloadMedia(e, item.id, item.file_path)}>
                                                <i className="bi bi-download"></i>
                                            </button>
                                            <button type="button" className="md-act danger" title="Delete" onClick={(e) => { e.stopPropagation(); handleDeleteMedia(item.id); }}>
                                                <i className="bi bi-trash"></i>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </SectionCard>
            ))}

            <Lightbox
                open={openLightbox}
                close={() => setOpenLightbox(false)}
                index={lightboxIndex}
                slides={lightboxSlides}
            />
        </div>
    );
};

export default MediaTab;