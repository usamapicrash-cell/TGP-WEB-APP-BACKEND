import React, { useState, useEffect, useRef } from 'react';
import api from '../../../../api/axios';
import EmailCustomer from './EmailCustomer';
import EmailSupplier from './EmailSupplier';
import { Modal } from 'react-bootstrap';
import { ReactSketchCanvas } from 'react-sketch-canvas';
import { toast } from 'react-hot-toast';

const ChatTab = ({ lead, job }) => {
    // Job object ya lead.gjob se glaziers find karein
    const targetJob = job || lead?.gjob;
    const glaziers = targetJob?.glaziers || (targetJob?.glazier ? [targetJob.glazier] : []);
    const isGlazierAssigned = glaziers.length > 0;
    
    const [activeSubTab, setActiveSubTab] = useState(isGlazierAssigned ? 'glazier' : 'customer'); 
    const [selectedGlazier, setSelectedGlazier] = useState(glaziers.length > 0 ? glaziers[0] : null);
    const [messages, setMessages] = useState([]);
    const [newMessage, setNewMessage] = useState("");
    const [currentUserId, setCurrentUserId] = useState(null);
    
    const prevMsgLength = useRef(0);
    const [showSketchModal, setShowSketchModal] = useState(false);
    const [strokeColor, setStrokeColor] = useState("#2b3a67");
    const [strokeWidth, setStrokeWidth] = useState(4);
    
    const canvasRef = useRef(null);
    const chatEndRef = useRef(null);
    const fileInputRef = useRef(null);

    const STORAGE_BASE_URL = import.meta.env.VITE_STORAGE_URL;

    // Synchronize initial glazier on job load or glazier array update
    useEffect(() => {
        if (glaziers.length > 0 && (!selectedGlazier || !glaziers.some(g => g.id === selectedGlazier.id))) {
            setSelectedGlazier(glaziers[0]);
        }
    }, [glaziers]);

    // Polling Logic - fetches chat specific to currently selected glazier
    useEffect(() => {
        let interval;
        const jobId = targetJob?.id;
        if (activeSubTab === 'glazier' && isGlazierAssigned && jobId) {
            fetchGlazierChat();
            interval = setInterval(fetchGlazierChat, 5000);
        }
        return () => clearInterval(interval);
    }, [activeSubTab, targetJob?.id, isGlazierAssigned, selectedGlazier?.id]);

    const fetchGlazierChat = async () => {
        try {
            const jobId = targetJob?.id;
            if (!jobId) return;
            
            // 👈 URL mein selected glazier_id bhejna lazmi hai
            const url = selectedGlazier?.id 
                ? `/jobs/${jobId}/chat?glazier_id=${selectedGlazier.id}` 
                : `/jobs/${jobId}/chat`;

            const res = await api.get(url);
            
            if (res.data.success) {
                setMessages(res.data.chats || []);
                setCurrentUserId(res.data.current_user_id);
            }
        } catch (error) {
            console.error("Chat fetch error", error);
        }
    };

    const handleSendGlazierMessage = async (e, customData = null) => {
        if (e) e.preventDefault();
        if (!newMessage.trim() && !customData) return;

        try {
            const jobId = targetJob?.id;
            const formData = customData || new FormData();
            if (!customData) {
                formData.append('message', newMessage);
            }
            if (selectedGlazier) {
                formData.append('glazier_id', selectedGlazier.id);
            }

            const res = await api.post(`/jobs/${jobId}/chat`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            if (res.data.chat) {
                setNewMessage("");
                fetchGlazierChat();
            }
        } catch (error) {
            toast.error("Send failed");
        }
    };

    const handleFileUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('message', 'Sent an attachment');
        formData.append('attachment', file);
        if (selectedGlazier) formData.append('glazier_id', selectedGlazier.id);

        handleSendGlazierMessage(null, formData);
        toast.success("File uploading...");
        e.target.value = null; 
    };

    const sendSketch = async () => {
        try {
            const image = await canvasRef.current.exportImage("png");
            const res = await fetch(image);
            const blob = await res.blob();
            const formData = new FormData();
            formData.append('message', 'Sent a site sketch');
            formData.append('attachment', blob, 'sketch.png');
            if (selectedGlazier) formData.append('glazier_id', selectedGlazier.id);
            handleSendGlazierMessage(null, formData);
            setShowSketchModal(false);
        } catch (err) {
            toast.error("Sketch failed");
        }
    };

    // Auto Scroll Logic
    useEffect(() => { 
        if (messages.length > prevMsgLength.current) {
            setTimeout(() => {
                chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
            }, 100);
        }
        prevMsgLength.current = messages.length;
    }, [messages]);
    
    return (
        <div className="chat-tab-container bg-white rounded-4 shadow-sm border overflow-hidden d-flex flex-column" style={{ height: 'min(700px, 80vh)' }}>
            
            {/* Header Tabs & Glazier Selector */}
            <div className="p-2 p-sm-3 border-bottom bg-white d-flex flex-wrap align-items-center justify-content-between gap-2">
                <div className="custom-tab-wrapper d-flex p-1 bg-light rounded-pill overflow-auto no-scrollbar" style={{ width: 'fit-content' }}>
                    {isGlazierAssigned && (
                        <button 
                            className={`flex-grow-1 btn btn-sm rounded-pill transition-all py-2 text-nowrap px-3 ${activeSubTab === 'glazier' ? 'bg-white shadow-sm fw-bold text-primary' : 'text-muted border-0'}`}
                            onClick={() => setActiveSubTab('glazier')}
                        >
                            <i className="bi bi-chat-left-text me-1 me-sm-2"></i>Glazier Chat
                        </button>
                    )}
                    <button 
                        className={`flex-grow-1 btn btn-sm rounded-pill transition-all py-2 text-nowrap px-3 ${activeSubTab === 'customer' ? 'bg-white shadow-sm fw-bold text-primary' : 'text-muted border-0'}`}
                        onClick={() => setActiveSubTab('customer')}
                    >
                        <i className="bi bi-envelope-paper me-1 me-sm-2"></i>Email Customer
                    </button>

                    <button 
                        className={`flex-grow-1 btn btn-sm rounded-pill transition-all py-2 text-nowrap px-3 ${activeSubTab === 'supplier' ? 'bg-white shadow-sm fw-bold text-primary' : 'text-muted border-0'}`}
                        onClick={() => setActiveSubTab('supplier')}
                    >
                        <i className="bi bi-truck me-1 me-sm-2"></i>Email Supplier
                    </button>
                </div>

                {/* Glazier Dropdown Selector inside Chat Tab */}
                {activeSubTab === 'glazier' && glaziers.length > 0 && (
                    <div className="dropdown">
                        <button 
                            className="btn btn-sm bg-white border shadow-sm rounded-pill px-3 py-2 d-flex align-items-center gap-2 custom-glazier-dropdown-btn transition-all" 
                            type="button" 
                            data-bs-toggle="dropdown"
                            style={{ fontSize: '0.85rem' }}
                        >
                            <span className="badge bg-primary-subtle text-primary rounded-circle p-2 d-flex align-items-center justify-content-center" style={{ width: '26px', height: '26px' }}>
                                <i className="bi bi-person-fill fs-6"></i>
                            </span>
                            <div className="text-start me-1">
                                <span className="text-muted d-block lh-1" style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Chatting with</span>
                                <span className="text-dark fw-bold lh-1">{selectedGlazier?.name || 'Select Glazier'}</span>
                            </div>
                            <i className="bi bi-chevron-down text-muted ms-1" style={{ fontSize: '11px' }}></i>
                        </button>

                        <ul className="dropdown-menu dropdown-menu-end shadow-lg border-0 rounded-4 p-2 mt-2 animate-fade-in" style={{ minWidth: '200px' }}>
                            <li className="px-3 py-1 text-muted text-uppercase fw-semibold border-bottom mb-1" style={{ fontSize: '10px', letterSpacing: '0.5px' }}>
                                Select Glazier
                            </li>
                            {glaziers.map(glz => {
                                const isSelected = selectedGlazier?.id === glz.id;
                                return (
                                    <li key={glz.id}>
                                        <button 
                                            className={`dropdown-item rounded-3 py-2 px-3 d-flex align-items-center justify-content-between my-1 transition-all ${isSelected ? 'bg-primary text-white fw-semibold' : 'text-dark'}`}
                                            onClick={() => setSelectedGlazier(glz)}
                                            style={{ fontSize: '0.85rem' }}
                                        >
                                            <div className="d-flex align-items-center gap-2">
                                                <i className={`bi bi-person-circle ${isSelected ? 'text-white' : 'text-primary'}`}></i>
                                                <span>{glz.name}</span>
                                            </div>
                                            {isSelected && <i className="bi bi-check-lg text-white fs-6"></i>}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                )}
            </div>

            {/* Viewports */}
            <div className="flex-grow-1 overflow-hidden d-flex flex-column position-relative">
                {activeSubTab === 'glazier' && (
                    <>
                        {/* Chat History Viewport */}
                        <div className="flex-grow-1 p-3 p-sm-4 overflow-auto chat-viewport" style={{ backgroundColor: '#f8f9fa' }}>
                            {messages.length > 0 ? (
                                messages.map((msg) => {
                                    const isMe = msg.sender_id === currentUserId;
                                    return (
                                        <div key={msg.id} className={`d-flex mb-3 mb-sm-4 ${isMe ? 'justify-content-end' : 'justify-content-start'}`}>
                                            <div className={`message-bubble shadow-sm ${isMe ? 'sent' : 'received'}`}>
                                                <div className="message-content text-break">{msg.message}</div>
                                                {msg.attachment && (
                                                    <div className="attachment-wrapper mt-2">
                                                        <img 
                                                            src={msg.attachment.startsWith('http') ? msg.attachment : `${STORAGE_BASE_URL}/${msg.attachment}`} 
                                                            className="rounded-3 img-fluid border shadow-sm bg-white" 
                                                            alt="attachment" 
                                                            style={{ maxHeight: '200px', objectFit: 'contain' }} 
                                                        />
                                                    </div>
                                                )}
                                                <div className={`message-time ${isMe ? 'text-white-50' : 'text-muted'}`}>
                                                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="h-100 d-flex flex-column align-items-center justify-content-center text-center opacity-50">
                                    <i className="bi bi-chat-dots text-primary display-4 mb-2"></i>
                                    <h6 className="fw-bold">No Messages with {selectedGlazier?.name || 'Glazier'} Yet</h6>
                                </div>
                            )}
                            <div ref={chatEndRef} />
                        </div>

                        {/* Responsive Input Bar */}
                        <div className="p-2 p-sm-3 bg-white border-top">
                            <form onSubmit={handleSendGlazierMessage} className="d-flex align-items-center gap-1 gap-sm-2">
                                <input type="file" ref={fileInputRef} hidden onChange={handleFileUpload} accept="image/*" />
                                
                                <button type="button" className="btn btn-light rounded-circle p-2 d-flex align-items-center justify-content-center" style={{ width: '38px', height: '38px' }} onClick={() => fileInputRef.current.click()} title="Attach File">
                                    <i className="bi bi-paperclip fs-5 text-primary"></i>
                                </button>

                                <input 
                                    type="text" 
                                    className="form-control rounded-pill border-light bg-light px-3 px-sm-4 py-2" 
                                    placeholder={`Message ${selectedGlazier?.name || 'glazier'}...`} 
                                    value={newMessage}
                                    onChange={(e) => setNewMessage(e.target.value)}
                                />
                                
                                <button 
                                    type="submit" 
                                    disabled={!newMessage.trim()}
                                    className={`btn rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 ${newMessage.trim() ? 'btn-primary shadow pulse' : 'btn-light'}`}
                                    style={{ width: '40px', height: '40px' }}
                                >
                                    <i className="bi bi-send-fill"></i>
                                </button>
                            </form>
                        </div>
                    </>
                )}
                {activeSubTab === 'customer' && (
                    <div className="p-2 bg-light h-100 overflow-auto">
                        <EmailCustomer lead={lead} />
                    </div>
                )}

                {activeSubTab === 'supplier' && (
                    <div className="p-2 bg-light h-100 overflow-auto">
                        <EmailSupplier lead={lead} />
                    </div>
                )}
            </div>

            <style>{`
                .message-bubble { max-width: 85%; padding: 10px 14px; font-size: 14px; position: relative; }
                @media (min-width: 576px) {
                    .message-bubble { max-width: 75%; padding: 12px 16px; }
                }
                .message-bubble.sent { background: linear-gradient(135deg, #007bff, #0056b3); color: white; border-radius: 18px 18px 4px 18px; }
                .message-bubble.received { background: white; color: #333; border-radius: 18px 18px 18px 4px; border: 1px solid #eee; }
                .message-time { font-size: 10px; margin-top: 4px; text-align: right; }
                .pulse { animation: pulse-blue 2s infinite; }
                @keyframes pulse-blue {
                    0% { box-shadow: 0 0 0 0 rgba(0, 123, 255, 0.4); }
                    70% { box-shadow: 0 0 0 10px rgba(0, 123, 255, 0); }
                    100% { box-shadow: 0 0 0 0 rgba(0, 123, 255, 0); }
                }
                .chat-viewport::-webkit-scrollbar { width: 4px; }
                .chat-viewport::-webkit-scrollbar-thumb { background: #cbd5e0; border-radius: 10px; }
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
            `}</style>
        </div>
    );
};

export default ChatTab;