import React, { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { logOut } from '../store';
import api from '../api/axios';
import { useCall } from '../context/CallingContext';
import VoicemailPlayer from '../components/VoicemailPlayer';

const AdminLayout = () => {
    const { user } = useSelector((state) => state.auth);
    const {
        missedCalls,
        unreadMissedCount,
        markMissedCallsSeen,
        dismissSeenMissedCalls
    } = useCall();
    const location = useLocation();
    const dispatch = useDispatch();
    const navigate = useNavigate();

    const [showNotifications, setShowNotifications] = useState(false);
    const [showMissedCalls, setShowMissedCalls] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

    // QuickBooks Status & Dropdown States
    const [isQbConnected, setIsQbConnected] = useState(false);
    const [showQbDropdown, setShowQbDropdown] = useState(false);
    const [qbLoading, setQbLoading] = useState(false);

    // Dynamic Safe API Base URL (Safe for Vite without process.env crash)
    const getApiBaseUrl = () => {
        if (api.defaults?.baseURL) return api.defaults.baseURL;
        if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) {
            return import.meta.env.VITE_API_BASE_URL;
        }
        return 'https://backend.theglasspeople.com/api';
    };

    const apiBaseUrl = getApiBaseUrl();

    // 1. Fetch QuickBooks Status
    const fetchQbStatus = async () => {
        try {
            const response = await api.get('/quickbooks/status');
            setIsQbConnected(response.data?.connected || false);
        } catch (error) {
            console.warn("QuickBooks status check skipped/failed:", error?.response?.status || error.message);
            setIsQbConnected(false);
        }
    };

    // 2. Fetch Notifications from API
    const fetchNotifications = async () => {
        try {
            const response = await api.get('/notifications');
            setNotifications(response.data || []);
        } catch (error) {
            console.error("Failed to fetch notifications", error);
        }
    };

    // 3. Initial load and Polling
    useEffect(() => {
        fetchNotifications();
        fetchQbStatus();
        const interval = setInterval(() => {
            fetchNotifications();
        }, 30000);
        return () => clearInterval(interval);
    }, []);

    // Missed-calls dropdown band hote hi dekhi hui calls top bar se hat jati hain (history Dialer me rehti hai)
    useEffect(() => {
        if (!showMissedCalls) dismissSeenMissedCalls();
    }, [showMissedCalls]);

    // 4. Close Dropdowns on outside click
    useEffect(() => {
        const closeDropdowns = () => {
            setShowNotifications(false);
            setShowMissedCalls(false);
            setShowQbDropdown(false);
        };
        window.addEventListener('click', closeDropdowns);
        return () => window.removeEventListener('click', closeDropdowns);
    }, []);

    const handleNotificationClick = async (n) => {
        if (!n.read) {
            try {
                await api.patch(`/notifications/${n.id}/read`);
                setNotifications(prev =>
                    prev.map(item => item.id === n.id ? { ...item, read: true } : item)
                );
            } catch (error) {
                console.error("Error marking read", error);
            }
        }

        if (n.type === 'lead' || n.type === 'web_lead') navigate('/admin/leads');
        if (n.type === 'appointment') navigate('/admin/appointments');
        setShowNotifications(false);
    };

    const markAllRead = async () => {
        try {
            await api.post('/notifications/mark-all-read');
            setNotifications(notifications.map(n => ({ ...n, read: true })));
        } catch (error) {
            console.error("Error marking all read", error);
        }
    };

    const handleLogout = async () => {
        try {
            await api.post('/logout');
        } catch (err) {
            console.error("Server logout failed", err);
        } finally {
            dispatch(logOut());
            navigate('/login');
        }
    };

    const handleQbDisconnect = async (e) => {
        e.stopPropagation();
        if (!window.confirm("Are you sure you want to disconnect QuickBooks?")) return;
        try {
            setQbLoading(true);
            await api.post('/quickbooks/disconnect');
            setIsQbConnected(false);
            setShowQbDropdown(false);
        } catch (error) {
            console.error("Failed to disconnect QuickBooks", error);
            alert("Error disconnecting QuickBooks.");
        } finally {
            setQbLoading(false);
        }
    };

    const navItems = [
        { label: 'DASHBOARD', icon: 'grid', path: '/admin/dashboard' },
        { label: 'LEADS & QUOTES', icon: 'file-earmark-text', path: '/admin/leads' },
        { label: 'WORK ORDERS', icon: 'briefcase', path: '/admin/work-orders' },
        { label: 'CALENDAR', icon: 'calendar3', path: '/admin/calendar' },
        { label: 'GLAZIERS CHAT', icon: 'chat-dots', path: '/admin/messages' },
        { label: 'PURCHASE ORDER', icon: 'cart-check', path: '/admin/purchase-order' },
        { label: 'GLAZIERS', icon: 'person-badge', path: '/admin/glaziers' },
        { label: 'SUPPLIERS', icon: 'truck', path: '/admin/suppliers' },
        { label: 'PROFILE', icon: 'person-circle', path: '/admin/profile' },
        { label: 'DIALER', icon: 'telephone', path: '/admin/dialer' },
    ];

    const checkIsActive = (itemPath) => {
        const currentPath = location.pathname;
        if (currentPath === itemPath) return true;
        if (itemPath !== '/admin/dashboard' && currentPath.startsWith(`${itemPath}/`)) {
            return true;
        }
        return false;
    };

    const getFallbackTitle = () => {
        const pathSegments = location.pathname.split('/').filter(Boolean);
        const lastSegment = pathSegments[pathSegments.length - 1];
        if (!lastSegment || lastSegment === 'admin') return 'DASHBOARD';
        return lastSegment.replace(/-/g, ' ').toUpperCase();
    };

    const currentNavItem = navItems.find(item => checkIsActive(item.path));
    const pageTitle = currentNavItem ? currentNavItem.label : getFallbackTitle();
    const unreadCount = notifications.filter(n => !n.read).length;

    useEffect(() => {
        setIsMobileSidebarOpen(false);
    }, [location.pathname]);

    return (
        <div className="d-flex" style={{ backgroundColor: '#f8f9fa', minHeight: '100vh' }}>

            {/* MOBILE OVERLAY BACKDROP */}
            {isMobileSidebarOpen && (
                <div
                    className="mobile-backdrop d-md-none"
                    onClick={() => setIsMobileSidebarOpen(false)}
                />
            )}

            {/* SIDEBAR */}
            <nav className={`admin-sidebar bg-white shadow-sm d-flex flex-column ${isMobileSidebarOpen ? 'mobile-open' : ''}`}>
                <div className="p-3 border-bottom d-flex justify-content-between align-items-center">
                    <h5 className="fw-bold mb-0" style={{ color: '#34497e' }}>The Glass People</h5>
                    <button
                        className="btn btn-sm d-md-none text-muted p-0"
                        onClick={() => setIsMobileSidebarOpen(false)}
                    >
                        <i className="bi bi-x-lg fs-5"></i>
                    </button>
                </div>

                <div className="flex-grow-1 px-3 mt-3 overflow-auto">
                    {navItems.map((item) => {
                        const isActive = checkIsActive(item.path);
                        return (
                            <Link
                                key={item.path}
                                to={item.path}
                                className={`nav-link mb-1 d-flex align-items-center rounded ${isActive ? 'active' : ''}`}
                                style={{
                                    padding: '12px 15px',
                                    fontSize: '0.8rem',
                                    fontWeight: '600',
                                    color: isActive ? '#fff' : '#6c757d',
                                    backgroundColor: isActive ? '#34497e' : 'transparent',
                                    transition: '0.3s'
                                }}
                            >
                                <i className={`bi bi-${item.icon} me-3 fs-6`}></i>
                                {item.label}
                            </Link>
                        );
                    })}
                </div>

                <div className="p-3 border-top mt-auto bg-light-subtle">
                    <Link to="/admin/profile" className="d-flex align-items-center mb-3 px-2 text-decoration-none" style={{ color: 'inherit' }}>
                        <div className="bg-primary-subtle text-primary rounded-circle d-flex align-items-center justify-content-center fw-bold me-2" style={{ width: '35px', height: '35px', fontSize: '0.8rem' }}>
                            {user?.name ? user.name.split(' ').map(n => n[0]).join('').toUpperCase() : 'A'}
                        </div>
                        <div className="flex-grow-1 overflow-hidden">
                            <h6 className="mb-0 text-truncate" style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>{user?.name || 'Admin Manager'}</h6>
                        </div>
                    </Link>
                    <button onClick={handleLogout} className="btn btn-primary w-100 py-2 fw-semibold d-flex align-items-center justify-content-center" style={{ backgroundColor: '#34497e', border: 'none', borderRadius: '8px', fontSize: '0.85rem' }}>
                        <i className="bi bi-box-arrow-right me-2"></i> Logout
                    </button>
                </div>
            </nav>

            {/* MAIN CONTENT AREA */}
            <main className="admin-main-wrapper flex-grow-1">
                <header className="d-flex justify-content-between align-items-center border-bottom bg-white gap-2" style={{ padding: '9px 15px', position: 'sticky', top: 0, zIndex: 999 }}>
                    <div className="d-flex align-items-center gap-2 overflow-hidden">
                        <button
                            className="btn btn-light d-md-none border-0 p-1 px-2 flex-shrink-0"
                            onClick={() => setIsMobileSidebarOpen(true)}
                        >
                            <i className="bi bi-list fs-3 text-dark"></i>
                        </button>
                        <h5 className="fw-bold mb-0 text-dark text-truncate">{pageTitle}</h5>
                    </div>

                    <div className="d-flex align-items-center gap-2 gap-sm-3 flex-shrink-0">

                        {/* --- QUICKBOOKS STATUS & DROPDOWN --- */}
                        <div className="position-relative" onClick={(e) => e.stopPropagation()}>
                            <button
                                className={`btn btn-sm d-flex align-items-center gap-2 px-2 px-sm-3 py-1 fw-semibold ${
                                    isQbConnected
                                        ? 'btn-outline-success bg-success-subtle text-success border-success-subtle'
                                        : 'btn-outline-danger bg-danger-subtle text-danger border-danger-subtle'
                                }`}
                                style={{ borderRadius: '20px', fontSize: '0.75rem', transition: 'all 0.2s ease' }}
                                onClick={() => {
                                    setShowQbDropdown(!showQbDropdown);
                                    setShowMissedCalls(false);
                                    setShowNotifications(false);
                                }}
                            >
                                <span className={`rounded-circle d-inline-block ${isQbConnected ? 'bg-success' : 'bg-danger'}`} style={{ width: '8px', height: '8px' }}></span>
                                <span className="d-none d-md-inline">QB: {isQbConnected ? 'Connected' : 'Action Required'}</span>
                                <span className="d-inline d-md-none">QB</span>
                                <i className={`bi bi-chevron-${showQbDropdown ? 'up' : 'down'}`} style={{ fontSize: '0.7rem' }}></i>
                            </button>

                            {showQbDropdown && (
                                <div className="position-absolute end-0 mt-2 shadow-lg border rounded-3 bg-white p-3 dropdown-3d topbar-dropdown" style={{ width: '280px', zIndex: 1100, top: '100%' }}>
                                    <div className="d-flex align-items-center gap-2 border-bottom pb-2 mb-3">
                                        <i className="bi bi-journal-text fs-4 text-success"></i>
                                        <div>
                                            <h6 className="fw-bold mb-0 text-dark" style={{ fontSize: '0.88rem' }}>QuickBooks Online</h6>
                                            <small className="text-muted" style={{ fontSize: '0.72rem' }}>Invoice & Payment Sync</small>
                                        </div>
                                    </div>

                                    {isQbConnected ? (
                                        <div>
                                            <div className="alert alert-success border-0 p-2 mb-3 d-flex align-items-center gap-2" style={{ borderRadius: '8px', fontSize: '0.78rem' }}>
                                                <i className="bi bi-check-circle-fill text-success fs-6"></i>
                                                <span>Your QuickBooks account is active and synced.</span>
                                            </div>
                                            <button
                                                className="d-none btn btn-outline-danger btn-sm w-100 fw-semibold py-2 d-flex align-items-center justify-content-center gap-2"
                                                style={{ borderRadius: '8px' }}
                                                onClick={handleQbDisconnect}
                                                disabled={qbLoading}
                                            >
                                                {qbLoading && <span className="spinner-border spinner-border-sm" role="status"></span>}
                                            </button>
                                        </div>
                                    ) : (
                                        <div>
                                            <div className="alert alert-warning border-0 p-2 mb-3 d-flex align-items-center gap-2" style={{ borderRadius: '8px', fontSize: '0.78rem' }}>
                                                <i className="bi bi-exclamation-triangle-fill text-warning fs-6"></i>
                                                <span>Token expired or disconnected. Re-authenticate to resume sync.</span>
                                            </div>
                                            <a
                                                href={`${apiBaseUrl}/quickbooks/connect`}
                                                className="btn btn-success btn-sm w-100 fw-semibold py-2 d-flex align-items-center justify-content-center gap-2 text-decoration-none"
                                                style={{ backgroundColor: '#2ca01c', border: 'none', borderRadius: '8px' }}
                                            >
                                                <i className="bi bi-plug-fill"></i> Connect QuickBooks
                                            </a>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* --- SEPARATE MISSED CALLS & VOICEMAILS BUTTON + DROPDOWN --- */}
                        <div className="position-relative" onClick={(e) => e.stopPropagation()}>
                            <button
                                type="button"
                                className="bg-light rounded-circle border-0 position-relative d-flex align-items-center justify-content-center"
                                style={{ cursor: 'pointer', transition: '0.2s', width: '38px', height: '38px' }}
                                title="Missed Calls & Voicemails"
                                onClick={() => {
                                    const willOpen = !showMissedCalls;
                                    setShowMissedCalls(willOpen);
                                    setShowNotifications(false);
                                    setShowQbDropdown(false);
                                    if (willOpen && unreadMissedCount > 0) {
                                        markMissedCallsSeen();
                                    }
                                }}
                            >
                                <i className="bi bi-telephone-x fs-5 text-dark"></i>
                                {unreadMissedCount > 0 && (
                                    <span
                                        className="position-absolute badge rounded-pill bg-danger border border-light"
                                        style={{ top: '-4px', right: '-6px', fontSize: '0.62rem' }}
                                    >
                                        {unreadMissedCount}
                                    </span>
                                )}
                            </button>

                            {showMissedCalls && (
                                <div
                                    className="position-absolute end-0 mt-2 shadow-lg border rounded-3 bg-white overflow-hidden dropdown-3d topbar-dropdown"
                                    style={{ width: '330px', zIndex: 1100, top: '100%' }}
                                >
                                    <div className="p-3 border-bottom d-flex justify-content-between align-items-center bg-light">
                                        <div className="d-flex align-items-center gap-2">
                                            {/*<i className="bi bi-telephone-x-fill text-danger"></i>*/}
                                            <h6 className="mb-0 fw-bold small text-dark">Missed Calls & Voicemails</h6>
                                        </div>
                                        {/*<button
                                            type="button"
                                            className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                                            style={{ fontSize: '0.72rem' }}
                                            onClick={() => {
                                                setShowMissedCalls(false);
                                                navigate('/admin/dialer');
                                            }}
                                        >
                                            Open Dialer
                                        </button>*/}
                                    </div>

                                    <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
                                        {missedCalls?.length > 0 ? (
                                            missedCalls.map((log) => (
                                                <div
                                                    key={`missed-call-${log.id}`}
                                                    className="p-3 border-bottom"
                                                    style={{ backgroundColor: !log.is_seen ? '#fff8f6' : '#fff' }}
                                                >
                                                    <div className="d-flex justify-content-between align-items-center gap-2">
                                                        <span className="small fw-semibold text-dark text-truncate">
                                                            {log.client_name || log.phone_number || log.phone || log.from || 'Unknown caller'}
                                                        </span>
                                                        <div className="d-flex align-items-center gap-1 flex-shrink-0">
                                                            {(log.has_voicemail || log.voicemail_url) && (
                                                                <span
                                                                    className="badge rounded-pill"
                                                                    style={{ backgroundColor: '#f3e8ff', color: '#7c3aed', fontSize: '0.62rem' }}
                                                                >
                                                                    Voicemail
                                                                </span>
                                                            )}
                                                            {!log.is_seen && (
                                                                <span className="badge bg-danger" style={{ fontSize: '0.62rem' }}>New</span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="text-muted font-monospace" style={{ fontSize: '0.7rem' }}>
                                                        {log.phone_number || log.phone || log.from}
                                                    </div>

                                                    {log.created_at && (
                                                        <small className="text-muted d-block mb-2" style={{ fontSize: '0.7rem' }}>
                                                            {new Date(log.created_at).toLocaleString()}
                                                        </small>
                                                    )}

                                                    {(log.has_voicemail || log.voicemail_url) ? (
                                                        <div className="mt-1">
                                                            <VoicemailPlayer logId={log.id} duration={log.voicemail_duration} fullWidth />
                                                        </div>
                                                    ) : (
                                                        <span className="badge rounded-pill bg-danger-subtle text-danger" style={{ fontSize: '0.62rem' }}>
                                                            Missed call
                                                        </span>
                                                    )}
                                                </div>
                                            ))
                                        ) : (
                                            <div className="p-4 text-center text-muted">
                                                <i className="bi bi-telephone-check fs-2 mb-2 d-block opacity-50"></i>
                                                <p className="mb-0 small">No missed calls or voicemails</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* --- SEPARATE NOTIFICATIONS BELL & DROPDOWN --- */}
                        <div className="position-relative" onClick={(e) => e.stopPropagation()}>
                            <button
                                type="button"
                                className="bg-light rounded-circle border-0 position-relative d-flex align-items-center justify-content-center"
                                style={{ cursor: 'pointer', transition: '0.2s', width: '38px', height: '38px' }}
                                title="Notifications"
                                onClick={() => {
                                    setShowNotifications(!showNotifications);
                                    setShowMissedCalls(false);
                                    setShowQbDropdown(false);
                                }}
                            >
                                <i className="bi bi-bell fs-5 text-muted"></i>
                                {unreadCount > 0 && (
                                    <span
                                        className="position-absolute badge rounded-pill bg-primary border border-light"
                                        style={{ top: '-4px', right: '-6px', fontSize: '0.62rem' }}
                                    >
                                        {unreadCount}
                                    </span>
                                )}
                            </button>

                            {showNotifications && (
                                <div
                                    className="position-absolute end-0 mt-2 shadow-lg border rounded-3 bg-white overflow-hidden dropdown-3d topbar-dropdown"
                                    style={{ width: '320px', zIndex: 1100, top: '100%' }}
                                >
                                    <div className="p-3 border-bottom d-flex justify-content-between align-items-center bg-light">
                                        <h6 className="mb-0 fw-bold small text-dark">Notifications</h6>
                                        {unreadCount > 0 && (
                                            <span
                                                className="text-primary small fw-semibold"
                                                style={{ cursor: 'pointer', fontSize: '0.75rem' }}
                                                onClick={markAllRead}
                                            >
                                                Mark all as read
                                            </span>
                                        )}
                                    </div>

                                    <div style={{ maxHeight: '340px', overflowY: 'auto' }}>
                                        {notifications.length > 0 ? (
                                            notifications.map((n) => (
                                                <div
                                                    key={n.id}
                                                    onClick={() => handleNotificationClick(n)}
                                                    className={`p-3 border-bottom d-flex gap-3 ${!n.read ? 'bg-light' : ''}`}
                                                    style={{ transition: '0.2s', cursor: 'pointer' }}
                                                >
                                                    <div
                                                        className={`rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 ${!n.read ? 'bg-primary text-white' : 'bg-secondary-subtle text-muted'}`}
                                                        style={{ width: '36px', height: '36px' }}
                                                    >
                                                        <i className={`bi bi-${n.type === 'appointment' ? 'calendar-event' : 'file-earmark-plus'}`}></i>
                                                    </div>
                                                    <div className="flex-grow-1 overflow-hidden">
                                                        <div className="d-flex justify-content-between align-items-center gap-2">
                                                            <p className={`mb-0 small text-truncate ${!n.read ? 'fw-bold text-dark' : 'text-muted'}`}>{n.title}</p>
                                                            <span className="text-muted flex-shrink-0" style={{ fontSize: '0.7rem' }}>{n.time}</span>
                                                        </div>
                                                        <p className="mb-0 text-muted small text-truncate" style={{ fontSize: '0.75rem' }}>{n.msg}</p>
                                                    </div>
                                                    {!n.read && <div className="bg-primary rounded-circle mt-2 flex-shrink-0" style={{ width: '8px', height: '8px' }}></div>}
                                                </div>
                                            ))
                                        ) : (
                                            <div className="p-4 text-center text-muted">
                                                <i className="bi bi-bell-slash fs-2 mb-2 d-block opacity-50"></i>
                                                <p className="mb-0 small">No notifications yet</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                    </div>
                </header>

                <div className="p-3 p-md-4">
                    <Outlet />
                </div>
            </main>

            {/* STYLES */}
            <style>{`
                .admin-sidebar {
                    width: 260px;
                    min-height: 100vh;
                    position: fixed;
                    top: 0;
                    left: 0;
                    z-index: 1040;
                    transition: transform 0.3s ease-in-out;
                }

                .admin-main-wrapper {
                    margin-left: 260px;
                    width: calc(100% - 260px);
                    transition: all 0.3s ease-in-out;
                }

                .mobile-backdrop {
                    position: fixed;
                    top: 0;
                    left: 0;
                    right: 0;
                    bottom: 0;
                    background-color: rgba(0, 0, 0, 0.4);
                    z-index: 1030;
                }

                .dropdown-3d {
                    animation: fadeIn 0.2s ease-in-out;
                }

                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(-8px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                @media (max-width: 767.98px) {
                    .admin-sidebar {
                        transform: translateX(-100%);
                    }

                    .admin-sidebar.mobile-open {
                        transform: translateX(0);
                    }

                    .admin-main-wrapper {
                        margin-left: 0;
                        width: 100%;
                    }

                    .topbar-dropdown {
                        position: fixed !important;
                        top: 60px !important;
                        left: 10px !important;
                        right: 10px !important;
                        width: auto !important;
                        max-width: 100% !important;
                    }
                }
            `}</style>
        </div>
    );
};

export default AdminLayout;