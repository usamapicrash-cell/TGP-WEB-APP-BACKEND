import React, { useState, useEffect, useCallback, useRef } from 'react';
import api from '../../../../api/axios';
import { toast } from 'react-hot-toast';

const EmailCustomer = ({ lead }) => {
    const [view, setView] = useState('list'); // 'list', 'read', 'compose'
    const [emails, setEmails] = useState([]);
    const [selectedEmail, setSelectedEmail] = useState(null);
    const [loading, setLoading] = useState(false);
    const [sending, setSending] = useState(false);
    
    const [selectedFiles, setSelectedFiles] = useState([]);
    const fileInputRef = useRef(null);
    const iframeRef = useRef(null);

    // Quick reply state for read view (Gmail style)
    const [replyBody, setReplyBody] = useState("");

    useEffect(() => {
        const handleMessage = (event) => {
            if (event.data && event.data.frameHeight && iframeRef.current) {
                iframeRef.current.style.height = `${event.data.frameHeight + 20}px`;
            }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, [selectedEmail]);
    
    const [composeData, setComposeData] = useState({
        subject: `Update regarding Lead #${lead?.lead_number || lead?.order_no || ''}`,
        body: ""
    });

    const ADMIN_EMAIL = "sales@theglasspeople.com";

    const fetchEmails = useCallback(async (isBackground = false) => {
        if (!lead?.email) return;
        if (!isBackground) setLoading(true);
        try {
            const res = await api.get(`/emails?customer_email=${lead.email}`);
            setEmails(Array.isArray(res.data) ? res.data : (res.data.emails || []));
        } catch (error) {
            console.error("Email fetch error:", error);
            if (!isBackground) toast.error("Failed to load emails");
        } finally {
            if (!isBackground) setLoading(false);
        }
    }, [lead?.email]);

    useEffect(() => {
        fetchEmails();
    }, [fetchEmails]);

    const handleIframeLoad = () => {
        if (iframeRef.current && iframeRef.current.contentDocument) {
            const doc = iframeRef.current.contentDocument;
            const height = Math.max(
                doc.body ? doc.body.scrollHeight : 0,
                doc.documentElement ? doc.documentElement.scrollHeight : 0
            );
            if (height > 0) {
                iframeRef.current.style.height = `${height + 20}px`;
            }
        }
    };

    const handleFileChange = (e) => {
        const files = Array.from(e.target.files);
        setSelectedFiles(prev => [...prev, ...files]);
    };

    const removeFile = (index) => {
        setSelectedFiles(prev => prev.filter((_, i) => i !== index));
    };

    const handleSendEmail = async (isReply = false) => {
        const bodyContent = isReply ? replyBody : composeData.body;
        const subjectContent = isReply ? `Re: ${selectedEmail?.subject}` : composeData.subject;

        if (!bodyContent.trim()) return toast.error("Message body is empty");
        
        setSending(true);
        const formData = new FormData();
        formData.append('lead_id', lead.id);
        formData.append('to', lead.email);
        formData.append('subject', subjectContent);
        formData.append('body', bodyContent);
        
        selectedFiles.forEach(file => {
            formData.append('files[]', file);
        });

        try {
            await api.post('/emails/send', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            toast.success("Email sent successfully");
            setView('list');
            setComposeData(prev => ({ ...prev, body: "" }));
            setReplyBody("");
            setSelectedFiles([]);
            fetchEmails(true); 
        } catch (error) {
            toast.error("Failed to send email");
        } finally {
            setSending(false);
        }
    };

    const markAsRead = async (emailId) => {
        try {
            await api.patch(`/emails/${emailId}/read`);
            setEmails(prevEmails => 
                prevEmails.map(email => 
                    email.id === emailId ? { ...email, is_read: true } : email
                )
            );
        } catch (error) {
            console.error("Error marking email as read:", error);
        }
    };

    return (
        <div className="w-100 overflow-hidden d-flex flex-column bg-white rounded-3 shadow-sm border" style={{ minHeight: '420px', maxHeight: '85vh', fontFamily: '"Google Sans", Roboto, Arial, sans-serif' }}>
            
            {/* Gmail Style Top Action Bar */}
            <div className="d-flex align-items-center justify-content-between px-4 py-3 border-bottom bg-light sticky-top flex-wrap gap-2">
                <div className="d-flex align-items-center overflow-hidden">
                    {view !== 'list' && (
                        <button className="btn btn-light btn-sm rounded-circle me-3 text-secondary border shadow-none d-flex align-items-center justify-content-center" style={{ width: '32px', height: '32px' }} onClick={() => setView('list')} title="Back to list">
                            <i className="bi bi-arrow-left fs-6"></i>
                        </button>
                    )}
                    <span className="fw-bold text-dark text-truncate" style={{ fontSize: '1rem' }}>
                        {loading && emails.length === 0 ? 'Loading messages...' : view === 'compose' ? 'New Message' : view === 'read' ? 'Conversation Details' : `Conversations (${emails.length})`}
                    </span>
                    {view === 'list' && (
                        <button className="btn btn-light btn-sm rounded-circle ms-2 text-muted border-0 shadow-none" onClick={() => fetchEmails(false)} disabled={loading} title="Refresh">
                            <i className={`bi bi-arrow-clockwise fs-6 ${loading ? 'spin' : ''}`}></i>
                        </button>
                    )}
                </div>
                {view === 'list' && (
                    <button className="btn btn-primary rounded-pill px-4 py-2 shadow-sm d-flex align-items-center ms-auto" 
                            onClick={() => setView('compose')} 
                            style={{ fontSize: '0.85rem', fontWeight: '600', background: '#34497e', border: 'none', transition: 'all 0.2s' }}>
                        <i className="bi bi-pencil-square me-2"></i> <span>Compose</span>
                    </button>
                )}
            </div>

            {/* Scrollable Content Container */}
            <div className={`flex-grow-1 overflow-auto ${view === 'read' ? 'overflow-y-auto' : ''}`} style={{ minHeight: '320px', maxHeight: 'calc(85vh - 65px)', backgroundColor: '#f8f9fa' }}>
                {loading && emails.length === 0 ? (
                    <div className="d-flex justify-content-center align-items-center h-100 py-5">
                        <div className="spinner-border spinner-border-sm text-primary" role="status"></div>
                    </div>
                ) : view === 'list' ? (
                    <div className="mail-list p-2">
                        {emails.length > 0 ? emails.map((msg) => {
                            const isFromAdmin = msg.sender === ADMIN_EMAIL;
                            const isUnread = !msg.is_read && !isFromAdmin;
                            return (
                                <div 
                                    key={msg.id} 
                                    onClick={() => { 
                                        setSelectedEmail(msg); 
                                        setView('read');
                                        if (isUnread) {
                                            markAsRead(msg.id);
                                        }
                                    }}
                                    className={`d-flex align-items-center px-3 py-3 mb-2 rounded-3 border cursor-pointer mail-item transition-all bg-white ${isUnread ? 'fw-bold shadow-xs' : ''}`}
                                    style={{ 
                                        borderLeft: isUnread ? '4px solid #34497e' : '4px solid #dee2e6',
                                        transition: 'transform 0.1s ease, box-shadow 0.1s ease'
                                    }}
                                >
                                    <div className="rounded-circle text-white d-flex align-items-center justify-content-center me-3 flex-shrink-0 shadow-sm" 
                                         style={{ width: '40px', height: '40px', fontSize: '14px', fontWeight: '600', background: isFromAdmin ? '#34497e' : '#17a2b8' }}>
                                        {isFromAdmin ? 'Me' : (msg.sender?.charAt(0).toUpperCase() || 'C')}
                                    </div>
                                    <div className="flex-grow-1 text-truncate pe-2">
                                        <div className="d-flex justify-content-between align-items-center mb-1">
                                            <span className={`text-truncate ${isUnread ? 'text-dark fw-bold' : 'text-secondary'}`} style={{ fontSize: '0.9rem' }}>
                                                {isFromAdmin ? `To: ${msg.receiver}` : msg.sender}
                                            </span>
                                            <span className="text-muted fw-normal ms-2 flex-shrink-0 small" style={{ fontSize: '0.75rem' }}>
                                                {new Date(msg.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                                            </span>
                                        </div>
                                        <div className="text-truncate text-dark mb-1" style={{ fontSize: '0.9rem', fontWeight: isUnread ? '700' : '500' }}>
                                            {msg.subject}
                                        </div>
                                        <div className="text-truncate text-muted" style={{ fontSize: '0.8rem' }}>
                                            {msg.text_body || msg.html_body?.replace(/<[^>]*>?/gm, '')}
                                        </div>
                                    </div>
                                    {msg.attachments_count > 0 && (
                                        <span className="badge bg-light text-secondary border p-2 rounded-pill ms-2">
                                            <i className="bi bi-paperclip"></i>
                                        </span>
                                    )}
                                </div>
                            );
                        }) : (
                            <div className="text-center p-5 text-muted bg-white rounded-3 border">
                                <i className="bi bi-inbox fs-1 text-black-50 d-block mb-2"></i>
                                <p className="small mb-0">No email history with this customer yet.</p>
                            </div>
                        )}
                    </div>
                ) : view === 'read' ? (
                    <div className="p-3 p-md-4 animate-in">
                        <div className="card border-0 shadow-sm mb-4 rounded-3 bg-white">
                            <div className="card-body p-4">
                                <h4 className="mb-3 text-dark fw-bold text-break fs-5">{selectedEmail.subject}</h4>
                                <div className="d-flex align-items-center mb-4 flex-wrap gap-2 pb-3 border-bottom">
                                    <div className="rounded-circle text-white d-flex align-items-center justify-content-center me-3 flex-shrink-0 shadow-sm" style={{ width: '42px', height: '42px', fontSize: '15px', fontWeight: '600', background: selectedEmail.sender === ADMIN_EMAIL ? '#34497e' : '#17a2b8' }}>
                                        {selectedEmail.sender === ADMIN_EMAIL ? 'M' : 'C'}
                                    </div>
                                    <div className="flex-grow-1 min-w-0">
                                        <div className="small text-truncate">
                                            <strong className="text-dark fs-6">{selectedEmail.sender === ADMIN_EMAIL ? 'Me' : selectedEmail.sender}</strong> 
                                            <span className="text-muted ms-2 text-break small">&lt;{selectedEmail.sender}&gt;</span>
                                        </div>
                                        <div className="text-muted small" style={{ fontSize: '0.8rem' }}>to {selectedEmail.receiver === ADMIN_EMAIL ? 'me' : lead.client_name}</div>
                                    </div>
                                    <div className="text-muted small ms-auto text-end" style={{ fontSize: '0.8rem' }}>
                                        {new Date(selectedEmail.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                                    </div>
                                </div>
                                
                                <div className="pt-2 w-100 overflow-hidden email-body-container">
                                    <iframe
                                        ref={iframeRef}
                                        key={selectedEmail?.id}
                                        title="email-content"
                                        srcDoc={`
                                            <!DOCTYPE html>
                                            <html>
                                                <head>
                                                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                                                    <base target="_blank">
                                                    <style>
                                                        html, body { margin: 0; padding: 0; font-family: 'Google Sans', Roboto, sans-serif; color: #202124; font-size: 14px; word-wrap: break-word; overflow-x: hidden; line-height: 1.5; }
                                                        img { max-width: 100% !important; height: auto !important; }
                                                        table { max-width: 100% !important; }
                                                    </style>
                                                </head>
                                                <body>
                                                    <div id="email-body-content">
                                                        ${selectedEmail?.html_body || selectedEmail?.body || ''}
                                                    </div>
                                                    <script>
                                                        function sendHeight() {
                                                            var height = document.body.scrollHeight || document.documentElement.scrollHeight;
                                                            window.parent.postMessage({ frameHeight: height }, '*');
                                                        }
                                                        window.onload = sendHeight;
                                                        if (window.ResizeObserver) {
                                                            new ResizeObserver(sendHeight).observe(document.body);
                                                        }
                                                    </script>
                                                </body>
                                            </html>
                                        `}
                                        onLoad={handleIframeLoad}
                                        scrolling="no"
                                        style={{
                                            width: '100%',
                                            border: 'none',
                                            overflow: 'hidden',
                                            display: 'block',
                                            minHeight: '120px'
                                        }}
                                    />
                                </div>
                                
                                {selectedEmail.attachments?.length > 0 && (
                                    <div className="mt-4 pt-3 border-top">
                                        <p className="small fw-bold mb-2 text-secondary"><i className="bi bi-paperclip me-1"></i> Attachments ({selectedEmail.attachments.length}):</p>
                                        <div className="d-flex flex-wrap gap-2">
                                            {selectedEmail.attachments.map(file => (
                                                <a 
                                                    key={file.id} 
                                                    href={`${import.meta.env.VITE_STORAGE_URL}/${file.file_path}`} 
                                                    target="_blank" 
                                                    rel="noreferrer" 
                                                    className="btn btn-sm btn-light border d-flex align-items-center text-truncate px-3 py-2 rounded-2 shadow-xs text-dark"
                                                >
                                                    <i className="bi bi-file-earmark-text text-primary me-2 fs-5"></i> 
                                                    <span className="text-truncate fw-medium" style={{ maxWidth: '180px' }}>
                                                        {file.file_name}
                                                    </span>
                                                </a>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Gmail-style Quick Reply Box at the bottom */}
                        <div className="card border-0 shadow-sm bg-white p-4 rounded-3">
                            <h6 className="text-secondary small fw-bold mb-3"><i className="bi bi-reply-fill me-1 text-primary"></i> Reply to customer</h6>
                            <textarea 
                                rows="4" 
                                className="form-control mb-3 shadow-none border rounded-3 p-3" 
                                placeholder="Write your reply here..." 
                                value={replyBody}
                                onChange={(e) => setReplyBody(e.target.value)}
                                style={{ fontSize: '0.9rem', resize: 'vertical' }}
                            ></textarea>

                            {/* File Previews */}
                            {selectedFiles.length > 0 && (
                                <div className="mb-3 d-flex flex-wrap gap-2">
                                    {selectedFiles.map((file, idx) => (
                                        <div key={idx} className="badge bg-light text-dark border d-flex align-items-center gap-2 p-2 fw-normal rounded-2" style={{ fontSize: '0.8rem' }}>
                                            <i className="bi bi-paperclip text-primary"></i>
                                            <span className="text-truncate" style={{ maxWidth: '150px' }}>{file.name}</span>
                                            <i className="bi bi-x-circle cursor-pointer text-danger" onClick={() => removeFile(idx)}></i>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="d-flex align-items-center justify-content-between">
                                <div className="d-flex gap-2 align-items-center">
                                    <button className="btn btn-primary btn-sm px-4 py-2 rounded-pill shadow-sm fw-semibold" onClick={() => handleSendEmail(true)} disabled={sending} style={{ background: '#34497e', border: 'none' }}>
                                        {sending ? 'Sending...' : 'Send Reply'}
                                    </button>
                                    <input type="file" multiple className="d-none" ref={fileInputRef} onChange={handleFileChange} accept="image/*,application/pdf" />
                                    <button className="btn btn-light btn-sm rounded-circle border text-secondary d-flex align-items-center justify-content-center" style={{ width: '36px', height: '36px' }} onClick={() => fileInputRef.current.click()} title="Attach Files">
                                        <i className="bi bi-paperclip fs-6"></i>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="p-3 p-md-4 animate-in">
                        <div className="card border-0 shadow-sm bg-white rounded-3 overflow-hidden">
                            <div className="p-3 px-4 bg-light border-bottom d-flex justify-content-between align-items-center">
                                <span className="fw-bold small text-dark"><i className="bi bi-pencil-square me-2 text-primary"></i> New Message to {lead.client_name || lead.email}</span>
                                <button className="btn btn-sm btn-light rounded-circle text-dark p-1 shadow-none" onClick={() => setView('list')}><i className="bi bi-x-lg"></i></button>
                            </div>
                            
                            <div className="px-4 py-3 border-bottom bg-white d-flex align-items-center">
                                <span className="text-muted small me-3 fw-medium">To:</span>
                                <span className="small fw-bold text-dark">&lt;{lead.email}&gt;</span>
                            </div>

                            <input 
                                type="text" 
                                className="form-control border-0 border-bottom rounded-0 py-3 px-4 small shadow-none" 
                                placeholder="Subject" 
                                value={composeData.subject}
                                onChange={(e) => setComposeData({...composeData, subject: e.target.value})}
                            />
                            
                            <textarea 
                                rows="7" 
                                className="form-control border-0 py-3 px-4 small shadow-none" 
                                placeholder="Compose email..." 
                                style={{ resize: 'vertical' }}
                                value={composeData.body}
                                onChange={(e) => setComposeData({...composeData, body: e.target.value})}
                            ></textarea>

                            {selectedFiles.length > 0 && (
                                <div className="px-4 py-2 bg-light border-top d-flex flex-wrap gap-2">
                                    {selectedFiles.map((file, idx) => (
                                        <div key={idx} className="badge bg-white text-dark border d-flex align-items-center gap-2 p-2 fw-normal rounded-2 shadow-xs" style={{ fontSize: '0.8rem' }}>
                                            <i className="bi bi-paperclip text-primary"></i> 
                                            <span className="text-truncate" style={{ maxWidth: '150px' }}>{file.name}</span>
                                            <i className="bi bi-x-circle cursor-pointer text-danger" onClick={() => removeFile(idx)}></i>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="p-3 px-4 border-top bg-light d-flex gap-2 align-items-center">
                                <button className="btn btn-primary btn-sm px-4 py-2 rounded-pill shadow-sm fw-semibold" onClick={() => handleSendEmail(false)} disabled={sending} style={{ background: '#34497e', border: 'none' }}>
                                    {sending ? 'Sending...' : 'Send Message'}
                                </button>
                                <input type="file" multiple className="d-none" ref={fileInputRef} onChange={handleFileChange} accept="image/*,application/pdf" />
                                <button className="btn btn-light btn-sm rounded-circle border text-secondary d-flex align-items-center justify-content-center" style={{ width: '36px', height: '36px' }} onClick={() => fileInputRef.current.click()} title="Attach Files">
                                    <i className="bi bi-paperclip fs-6"></i>
                                </button>
                                <button className="btn btn-light btn-sm rounded-circle ms-auto text-danger border d-flex align-items-center justify-content-center" style={{ width: '36px', height: '36px' }} onClick={() => {setView('list'); setSelectedFiles([]);}} title="Discard">
                                    <i className="bi bi-trash fs-6"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <style>{`
                .mail-item:hover { background-color: #f1f3f5 !important; transform: translateY(-1px); box-shadow: 0 2px 5px rgba(0,0,0,0.03); }
                .animate-in { animation: fadeIn 0.15s ease-in-out; }
                @keyframes fadeIn { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: translateY(0); } }
                .spin { animation: spin 1s linear infinite; display: inline-block; }
                @keyframes spin { 100% { transform: rotate(360deg); } }
                .overflow-y-auto::-webkit-scrollbar, .overflow-auto::-webkit-scrollbar { width: 6px; height: 6px; }
                .overflow-y-auto::-webkit-scrollbar-track, .overflow-auto::-webkit-scrollbar-track { background: #f1f1f1; }
                .overflow-y-auto::-webkit-scrollbar-thumb, .overflow-auto::-webkit-scrollbar-thumb { background: #ced4da; border-radius: 10px; }
            `}</style>
        </div>
    );
};

export default EmailCustomer;