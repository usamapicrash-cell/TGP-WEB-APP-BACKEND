import React, { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { logOut } from '../store';
import api from '../api/axios';
import { useCall } from '../context/CallingContext';
import VoicemailPlayer from '../components/VoicemailPlayer';
import GlobalSearch from '../components/GlobalSearch';
import PushNotificationManager from '../components/PushNotificationManager';
import { removePushToken } from '../utils/pushNotifications';

const NAVY = '#34497e';
const COLLAPSE_KEY = 'tgp_sidebar_collapsed';
// Notifications jo bell open karte waqt "seen" ho gayi (is browser mein) — badge ke liye
const NOTIF_SEEN_KEY = 'tgp_notif_seen_ids';
const MAX_SEEN_IDS = 200;

const readCollapsed = () => {
    try {
        return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch (e) {
        return false;
    }
};

const readSeenIds = () => {
    try {
        const raw = localStorage.getItem(NOTIF_SEEN_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
};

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
    const [showGlobalSearch, setShowGlobalSearch] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [seenNotifIds, setSeenNotifIds] = useState(readSeenIds);
    const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
    const [isCollapsed, setIsCollapsed] = useState(readCollapsed);
    const [faviconError, setFaviconError] = useState(false);

    // Glaziers Chat: unread messages (glazier ki taraf se) ki ginti — sidebar badge ke liye
    const [chatUnread, setChatUnread] = useState(0);

    // QuickBooks Status & Dropdown States
    const [isQbConnected, setIsQbConnected] = useState(false);
    const [showQbDropdown, setShowQbDropdown] = useState(false);
    const [qbLoading, setQbLoading] = useState(false);

    const getApiBaseUrl = () => {
        if (api.defaults?.baseURL) return api.defaults.baseURL;
        if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) {
            return import.meta.env.VITE_API_BASE_URL;
        }
        return 'https://backend.theglasspeople.com/api';
    };

    const apiBaseUrl = getApiBaseUrl();

    const fetchQbStatus = async () => {
        try {
            const response = await api.get('/quickbooks/status');
            setIsQbConnected(response.data?.connected || false);
        } catch (error) {
            console.warn("QuickBooks status check skipped/failed:", error?.response?.status || error.message);
            setIsQbConnected(false);
        }
    };

    const fetchNotifications = async () => {
        try {
            const response = await api.get('/notifications');
            setNotifications(response.data || []);
        } catch (error) {
            console.error("Failed to fetch notifications", error);
        }
    };

    useEffect(() => {
        fetchNotifications();
        fetchQbStatus();
        const interval = setInterval(() => {
            fetchNotifications();
        }, 30000);
        return () => clearInterval(interval);
    }, []);

    // Chat unread ginti: shuru mein, har 15 sec (tab samne ho to), aur jab Messages page "chat:read" event bheje
    useEffect(() => {
        const loadChatUnread = async () => {
            try {
                const res = await api.get('/chat/unread-count');
                setChatUnread(Number(res.data?.count) || 0);
            } catch (e) { /* ignore */ }
        };
        loadChatUnread();
        const id = setInterval(() => {
            if (document.visibilityState === 'visible') loadChatUnread();
        }, 15000);
        const onVisible = () => { if (document.visibilityState === 'visible') loadChatUnread(); };
        window.addEventListener('chat:read', loadChatUnread);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            clearInterval(id);
            window.removeEventListener('chat:read', loadChatUnread);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, []);

    useEffect(() => {
        try {
            localStorage.setItem(COLLAPSE_KEY, isCollapsed ? '1' : '0');
        } catch (e) { /* ignore */ }
    }, [isCollapsed]);

    // "Seen" notification ids ko browser mein yaad rakho taaki refresh par badge wapas na aaye
    useEffect(() => {
        try {
            localStorage.setItem(NOTIF_SEEN_KEY, JSON.stringify(seenNotifIds));
        } catch (e) { /* ignore */ }
    }, [seenNotifIds]);

    // Dropdown khula ho to jitni bhi unread notifications hain (nayi aane wali bhi) unhein "seen" mark karo
    useEffect(() => {
        if (!showNotifications) return;
        const unseenIds = notifications
            .filter((n) => !n.read && !seenNotifIds.includes(n.id))
            .map((n) => n.id);
        if (unseenIds.length === 0) return;
        setSeenNotifIds((prev) => Array.from(new Set([...prev, ...unseenIds])).slice(-MAX_SEEN_IDS));
    }, [showNotifications, notifications, seenNotifIds]);

    useEffect(() => {
        if (!showMissedCalls) dismissSeenMissedCalls();
    }, [showMissedCalls]);

    // Close all dropdowns on outside click
    useEffect(() => {
        const closeDropdowns = () => {
            setShowNotifications(false);
            setShowMissedCalls(false);
            setShowQbDropdown(false);
            setShowGlobalSearch(false);
        };
        window.addEventListener('click', closeDropdowns);
        return () => window.removeEventListener('click', closeDropdowns);
    }, []);

    useEffect(() => {
        if (isMobileSidebarOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [isMobileSidebarOpen]);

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

        // Types can be: lead, web_lead, appointment, appointment_status, etc. Match loosely, fall back to the title.
        const kind = `${n.type || ''} ${n.title || ''}`.toLowerCase();
        if (kind.includes('appointment')) navigate('/admin/appointments');
        else if (kind.includes('lead')) navigate(n.lead_id ? `/admin/leads/${n.lead_id}` : '/admin/leads');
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
            // Is browser ka push token hatao taaki logout ke baad is device par alerts na aayen
            await removePushToken();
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
        { label: 'Dashboard', icon: 'grid-1x2', activeIcon: 'grid-1x2-fill', path: '/admin/dashboard', group: 'MAIN' },
        { label: 'Leads & Quotes', icon: 'file-earmark-text', activeIcon: 'file-earmark-text-fill', path: '/admin/leads', group: 'MAIN' },
        { label: 'Work Orders', icon: 'briefcase', activeIcon: 'briefcase-fill', path: '/admin/work-orders', group: 'MAIN' },
        { label: 'Calendar', icon: 'calendar3', activeIcon: 'calendar3', path: '/admin/calendar', group: 'MAIN' },
        { label: 'Purchase Order', icon: 'cart-check', activeIcon: 'cart-check-fill', path: '/admin/purchase-order', group: 'OPERATIONS' },
        { label: 'Glaziers', icon: 'person-badge', activeIcon: 'person-badge-fill', path: '/admin/glaziers', group: 'OPERATIONS' },
        { label: 'Suppliers', icon: 'truck', activeIcon: 'truck', path: '/admin/suppliers', group: 'OPERATIONS' },
        { label: 'Glaziers Chat', icon: 'chat-dots', activeIcon: 'chat-dots-fill', path: '/admin/messages', group: 'COMMUNICATION' },
        { label: 'Dialer', icon: 'telephone', activeIcon: 'telephone-fill', path: '/admin/dialer', group: 'COMMUNICATION' },
        { label: 'Profile', icon: 'person-circle', activeIcon: 'person-circle', path: '/admin/profile', group: 'ACCOUNT' },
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
        if (!lastSegment || lastSegment === 'admin') return 'Dashboard';
        return lastSegment.replace(/-/g, ' ');
    };

    const currentNavItem = navItems.find(item => checkIsActive(item.path));
    const pageTitle = currentNavItem ? currentNavItem.label : getFallbackTitle();

    // unreadCount: asal mein unread notifications (dropdown ke blue highlight + "Mark all as read" ke liye)
    const unreadCount = notifications.filter(n => !n.read).length;
    // badgeCount: bell par dikhne wala number — sirf wo unread jo abhi tak dropdown mein dekhi nahi gayin
    const badgeCount = notifications.filter(n => !n.read && !seenNotifIds.includes(n.id)).length;

    const userNameText = typeof user?.name === 'string' && user.name.trim()
        ? user.name
        : 'Alice Admin';

    const userRoleText = typeof user?.role === 'string'
        ? user.role
        : (user?.role?.name || 'Administrator');

    const userInitials = userNameText
        .split(' ')
        .filter(Boolean)
        .map(n => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'AA';

    useEffect(() => {
        setIsMobileSidebarOpen(false);
        setShowGlobalSearch(false);
    }, [location.pathname]);

    const groupedNav = [
        { title: 'Overview', items: navItems.filter(i => i.group === 'MAIN') },
        { title: 'Operations', items: navItems.filter(i => i.group === 'OPERATIONS') },
        { title: 'Communication', items: navItems.filter(i => i.group === 'COMMUNICATION') },
        { title: 'Settings', items: navItems.filter(i => i.group === 'ACCOUNT') },
    ];

    const showLabels = !isCollapsed || isMobileSidebarOpen;

    return (
        <div className="tgp-layout-root">

            {/* FIREBASE PUSH: permission prompt, token sync, foreground toast */}
            <PushNotificationManager
                onIncoming={(payload) => {
                    fetchNotifications();
                    // Doosray components (jaise CallingContext) is event par missed calls refresh kar sakte hain
                    window.dispatchEvent(new CustomEvent('tgp:push-incoming', { detail: payload }));
                }}
            />

            {/* MOBILE OVERLAY BACKDROP */}
            {isMobileSidebarOpen && (
                <div
                    className="tgp-mobile-backdrop d-lg-none"
                    onClick={() => setIsMobileSidebarOpen(false)}
                />
            )}

            {/* SIDEBAR */}
            <aside className={`tgp-sidebar ${isCollapsed ? 'is-collapsed' : ''} ${isMobileSidebarOpen ? 'mobile-open' : ''}`}>

                {/* Edge toggle */}
                <button
                    type="button"
                    className="tgp-edge-toggle d-none d-lg-flex"
                    onClick={() => setIsCollapsed(!isCollapsed)}
                    title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                >
                    <i className={`bi bi-chevron-${isCollapsed ? 'right' : 'left'}`}></i>
                </button>

                {/* BRAND HEADER */}
                <div className="tgp-sidebar-header">
                    <Link to="/admin/dashboard" className="tgp-brand text-decoration-none">
                        <div className="tgp-brand-logo">
                            {!faviconError ? (
                                <img
                                    src="/favicon.png"
                                    alt="The Glass People"
                                    className="tgp-brand-img"
                                    onError={() => setFaviconError(true)}
                                />
                            ) : (
                                <i className="bi bi-layers-half"></i>
                            )}
                        </div>
                        {showLabels && (
                            <div className="tgp-brand-text">
                                <span className="tgp-brand-name">The Glass People</span>
                                <span className="tgp-brand-sub">Admin workspace</span>
                            </div>
                        )}
                    </Link>

                    <button
                        type="button"
                        className="tgp-mobile-close d-lg-none"
                        onClick={() => setIsMobileSidebarOpen(false)}
                        aria-label="Close menu"
                    >
                        <i className="bi bi-x-lg"></i>
                    </button>
                </div>

                {/* NAVIGATION LINKS */}
                <nav className="tgp-sidebar-nav">
                    {groupedNav.map((section) => (
                        <div key={section.title} className="tgp-nav-section">
                            {showLabels ? (
                                <div className="tgp-nav-section-title">{section.title}</div>
                            ) : (
                                <div className="tgp-nav-divider" />
                            )}
                            {section.items.map((item) => {
                                const isActive = checkIsActive(item.path);
                                const navBadgeCount =
                                    item.path === '/admin/dialer' ? unreadMissedCount :
                                    item.path === '/admin/messages' ? chatUnread : 0;
                                const showBadge = navBadgeCount > 0;
                                return (
                                    <Link
                                        key={item.path}
                                        to={item.path}
                                        title={!showLabels ? item.label : ''}
                                        className={`tgp-nav-link ${isActive ? 'active' : ''}`}
                                    >
                                        <span className="tgp-nav-icon">
                                            <i className={`bi bi-${isActive ? item.activeIcon : item.icon}`}></i>
                                            {showBadge && !showLabels && <span className="tgp-nav-pip"></span>}
                                        </span>
                                        {showLabels && (
                                            <span className="tgp-nav-label">{item.label}</span>
                                        )}
                                        {showLabels && showBadge && (
                                            <span className="tgp-nav-badge">{navBadgeCount > 99 ? '99+' : navBadgeCount}</span>
                                        )}
                                    </Link>
                                );
                            })}
                        </div>
                    ))}
                </nav>

                {/* SIDEBAR FOOTER */}
                <div className="tgp-sidebar-footer">
                    <Link
                        to="/admin/profile"
                        className="tgp-user-card text-decoration-none"
                        title={userNameText}
                    >
                        <div className="tgp-user-avatar">
                            {userInitials}
                            <span className="tgp-online-indicator"></span>
                        </div>
                        {showLabels && (
                            <div className="tgp-user-info">
                                <div className="tgp-user-name">{userNameText}</div>
                                <div className="tgp-user-role">{userRoleText}</div>
                            </div>
                        )}
                    </Link>

                    <button
                        type="button"
                        onClick={handleLogout}
                        className="tgp-logout-btn"
                        title="Logout"
                        aria-label="Logout"
                    >
                        <i className="bi bi-box-arrow-right"></i>
                    </button>
                </div>
            </aside>

            {/* MAIN CONTENT AREA */}
            <main className={`tgp-main-wrapper ${isCollapsed ? 'sidebar-collapsed' : ''}`}>

                {/* TOPBAR HEADER */}
                <header className="tgp-topbar">
                    <div className="d-flex align-items-center gap-3 overflow-hidden flex-shrink-0">
                        <button
                            type="button"
                            className="tgp-hamburger-btn d-lg-none"
                            onClick={() => setIsMobileSidebarOpen(true)}
                            aria-label="Open navigation"
                        >
                            <i className="bi bi-list"></i>
                        </button>

                        <div className="overflow-hidden">
                            <h1 className="tgp-page-title text-truncate">{pageTitle}</h1>
                        </div>
                    </div>

                    {/* --- GLOBAL SEARCH --- */}
                    <GlobalSearch
                        isOpen={showGlobalSearch}
                        onOpenChange={(val) => {
                            setShowGlobalSearch(val);
                            if (val) {
                                setShowQbDropdown(false);
                                setShowMissedCalls(false);
                                setShowNotifications(false);
                            }
                        }}
                    />

                    <div className="d-flex align-items-center gap-2 gap-sm-3 flex-shrink-0">

                        {/* --- QUICKBOOKS STATUS & DROPDOWN --- */}
                        <div className="position-relative" onClick={(e) => e.stopPropagation()}>
                            <button
                                type="button"
                                className={`tgp-qb-pill ${isQbConnected ? 'connected' : 'disconnected'}`}
                                onClick={() => {
                                    setShowQbDropdown(!showQbDropdown);
                                    setShowMissedCalls(false);
                                    setShowNotifications(false);
                                    setShowGlobalSearch(false);
                                }}
                            >
                                <span className={`tgp-status-dot ${isQbConnected ? 'bg-success' : 'bg-danger'}`}></span>
                                <span className="d-none d-sm-inline">QB: {isQbConnected ? 'Connected' : 'Action Required'}</span>
                                <span className="d-inline d-sm-none">QB</span>
                                <i className={`bi bi-chevron-${showQbDropdown ? 'up' : 'down'}`} style={{ fontSize: '0.68rem' }}></i>
                            </button>

                            {showQbDropdown && (
                                <div className="tgp-dropdown tgp-topbar-dropdown" style={{ width: '290px' }}>
                                    <div className="d-flex align-items-center gap-2 border-bottom pb-2 mb-3">
                                        <div className="tgp-dropdown-icon-box bg-success-subtle text-success">
                                            <i className="bi bi-journal-text fs-5"></i>
                                        </div>
                                        <div>
                                            <h6 className="fw-bold mb-0 text-dark" style={{ fontSize: '0.88rem' }}>QuickBooks Online</h6>
                                            <small className="text-muted" style={{ fontSize: '0.72rem' }}>Invoice & Payment Sync</small>
                                        </div>
                                    </div>

                                    {isQbConnected ? (
                                        <div>
                                            <div className="alert alert-success border-0 p-2 mb-2 d-flex align-items-center gap-2" style={{ borderRadius: '10px', fontSize: '0.78rem' }}>
                                                <i className="bi bi-check-circle-fill text-success fs-6"></i>
                                                <span>Your QuickBooks account is active and synced.</span>
                                            </div>
                                            <button
                                                className="d-none btn btn-outline-danger btn-sm w-100 fw-semibold py-2 d-flex align-items-center justify-content-center gap-2"
                                                style={{ borderRadius: '10px' }}
                                                onClick={handleQbDisconnect}
                                                disabled={qbLoading}
                                            >
                                                {qbLoading && <span className="spinner-border spinner-border-sm" role="status"></span>}
                                                Disconnect QuickBooks
                                            </button>
                                        </div>
                                    ) : (
                                        <div>
                                            <div className="alert alert-warning border-0 p-2 mb-3 d-flex align-items-center gap-2" style={{ borderRadius: '10px', fontSize: '0.78rem' }}>
                                                <i className="bi bi-exclamation-triangle-fill text-warning fs-6"></i>
                                                <span>Token expired or disconnected. Re-authenticate to resume sync.</span>
                                            </div>
                                            <a
                                                href={`${apiBaseUrl}/quickbooks/connect`}
                                                className="btn btn-success btn-sm w-100 fw-semibold py-2 d-flex align-items-center justify-content-center gap-2 text-decoration-none"
                                                style={{ backgroundColor: '#2ca01c', border: 'none', borderRadius: '10px' }}
                                            >
                                                <i className="bi bi-plug-fill"></i> Connect QuickBooks
                                            </a>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* --- MISSED CALLS & VOICEMAILS --- */}
                        <div className="position-relative" onClick={(e) => e.stopPropagation()}>
                            <button
                                type="button"
                                className="tgp-icon-btn"
                                title="Missed Calls & Voicemails"
                                onClick={() => {
                                    const willOpen = !showMissedCalls;
                                    setShowMissedCalls(willOpen);
                                    setShowNotifications(false);
                                    setShowQbDropdown(false);
                                    setShowGlobalSearch(false);
                                    if (willOpen && unreadMissedCount > 0) {
                                        markMissedCallsSeen();
                                    }
                                }}
                            >
                                <i className="bi bi-telephone-x"></i>
                                {unreadMissedCount > 0 && (
                                    <span className="tgp-badge bg-danger">{unreadMissedCount}</span>
                                )}
                            </button>

                            {showMissedCalls && (
                                <div className="tgp-dropdown tgp-topbar-dropdown p-0 overflow-hidden" style={{ width: '335px' }}>
                                    <div className="p-3 border-bottom d-flex justify-content-between align-items-center" style={{ backgroundColor: '#f8fafc' }}>
                                        <h6 className="mb-0 fw-bold small text-dark">Missed Calls & Voicemails</h6>
                                        <button
                                            type="button"
                                            className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                                            style={{ fontSize: '0.74rem', color: NAVY }}
                                            onClick={() => {
                                                setShowMissedCalls(false);
                                                navigate('/admin/dialer');
                                            }}
                                        >
                                            Open Dialer →
                                        </button>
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

                        {/* --- NOTIFICATIONS BELL --- */}
                        <div className="position-relative" onClick={(e) => e.stopPropagation()}>
                            <button
                                type="button"
                                className="tgp-icon-btn"
                                title="Notifications"
                                onClick={() => {
                                    setShowNotifications(!showNotifications);
                                    setShowMissedCalls(false);
                                    setShowQbDropdown(false);
                                    setShowGlobalSearch(false);
                                }}
                            >
                                <i className="bi bi-bell"></i>
                                {badgeCount > 0 && (
                                    <span className="tgp-badge" style={{ backgroundColor: NAVY }}>{badgeCount > 99 ? '99+' : badgeCount}</span>
                                )}
                            </button>

                            {showNotifications && (
                                <div className="tgp-dropdown tgp-topbar-dropdown p-0 overflow-hidden" style={{ width: '325px' }}>
                                    <div className="p-3 border-bottom d-flex justify-content-between align-items-center" style={{ backgroundColor: '#f8fafc' }}>
                                        <h6 className="mb-0 fw-bold small text-dark">Notifications</h6>
                                        {unreadCount > 0 && (
                                            <span
                                                className="small fw-semibold"
                                                style={{ cursor: 'pointer', fontSize: '0.74rem', color: NAVY }}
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
                                                    className="p-3 border-bottom d-flex gap-3 tgp-notif-item"
                                                    style={{ backgroundColor: !n.read ? '#f4f7fc' : '#fff', cursor: 'pointer' }}
                                                >
                                                    <div
                                                        className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                                                        style={{
                                                            width: '36px',
                                                            height: '36px',
                                                            backgroundColor: !n.read ? NAVY : '#f1f5f9',
                                                            color: !n.read ? '#fff' : '#64748b'
                                                        }}
                                                    >
                                                        <i className={`bi bi-${n.type === 'appointment' ? 'calendar-event' : 'file-earmark-plus'}`}></i>
                                                    </div>
                                                    <div className="flex-grow-1 overflow-hidden">
                                                        <div className="d-flex justify-content-between align-items-center gap-2">
                                                            <p className={`mb-0 small text-truncate ${!n.read ? 'fw-bold text-dark' : 'text-muted'}`}>{n.title}</p>
                                                            <span className="text-muted flex-shrink-0" style={{ fontSize: '0.7rem' }}>{n.time}</span>
                                                        </div>
                                                        <p className="mb-0 text-muted small text-truncatew" style={{ fontSize: '0.75rem' }}>{n.msg}</p>
                                                    </div>
                                                    {!n.read && (
                                                        <div className="rounded-circle mt-2 flex-shrink-0" style={{ width: '8px', height: '8px', backgroundColor: NAVY }}></div>
                                                    )}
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

                {/* PAGE OUTLET */}
                <div className="tgp-content-body">
                    <Outlet />
                </div>
            </main>

            {/* THEME-MATCHED STYLES */}
            <style>{`
                :root {
                    --tgp-navy: #34497e;
                    --tgp-navy-dark: #283863;
                    --tgp-navy-soft: rgba(43, 58, 103, 0.08);
                    --tgp-bg: #f8f9fa;
                    --tgp-border: #eef1f5;
                    --tgp-text-main: #393a3d;
                    --tgp-text-muted: #64748b;
                    --tgp-sidebar-w: 248px;
                    --tgp-sidebar-collapsed-w: 76px;
                }

                .tgp-layout-root {
                    display: flex;
                    min-height: 100vh;
                    background-color: var(--tgp-bg);
                    color: var(--tgp-text-main);
                }

                /* ===== SIDEBAR SHELL ===== */
                .tgp-sidebar {
                    width: var(--tgp-sidebar-w);
                    height: 100vh;
                    height: 100dvh;
                    position: fixed;
                    top: 0;
                    left: 0;
                    z-index: 1045;
                    background-color: #ffffff;
                    border-right: 1px solid var(--tgp-border);
                    display: flex;
                    flex-direction: column;
                    transition: width 0.25s cubic-bezier(0.4, 0, 0.2, 1), transform 0.28s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .tgp-sidebar.is-collapsed { width: var(--tgp-sidebar-collapsed-w); }

                .tgp-edge-toggle {
                    position: absolute;
                    top: 78px;
                    right: -12px;
                    width: 24px;
                    height: 24px;
                    border-radius: 50%;
                    border: 1px solid #dfe5ee;
                    background: #ffffff;
                    color: #64748b;
                    align-items: center;
                    justify-content: center;
                    font-size: 0.62rem;
                    padding: 0;
                    cursor: pointer;
                    z-index: 5;
                    box-shadow: 0 2px 8px rgba(16, 24, 40, 0.12);
                    transition: background-color 0.15s ease, color 0.15s ease, transform 0.15s ease;
                }
                .tgp-edge-toggle:hover {
                    background: var(--tgp-navy);
                    color: #ffffff;
                    border-color: var(--tgp-navy);
                    transform: scale(1.08);
                }

                /* ===== BRAND HEADER ===== */
                .tgp-sidebar-header {
                    height: 64px;
                    padding: 0 16px;
                    border-bottom: 1px solid var(--tgp-border);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-shrink: 0;
                }
                .tgp-sidebar.is-collapsed .tgp-sidebar-header { padding: 0; justify-content: center; }

                .tgp-brand { display: flex; align-items: center; gap: 11px; overflow: hidden; min-width: 0; }
                .tgp-brand-logo {
                    width: 38px;
                    height: 38px;
                    border-radius: 12px;
                    background: linear-gradient(135deg, var(--tgp-navy) 0%, #4a64a3 100%);
                    color: #ffffff;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1.1rem;
                    flex-shrink: 0;
                    overflow: hidden;
                    box-shadow: 0 4px 12px rgba(52, 73, 126, 0.25);
                    padding: 4px;
                }
                .tgp-brand-img { width: 100%; height: 100%; object-fit: cover; display: block; }
                .tgp-brand-text { display: flex; flex-direction: column; line-height: 1.15; overflow: hidden; }
                .tgp-brand-name { font-size: 0.95rem; font-weight: 800; color: var(--tgp-navy); letter-spacing: -0.02em; white-space: nowrap; }
                .tgp-brand-sub { font-size: 0.66rem; font-weight: 600; color: #94a3b8; letter-spacing: 0.02em; }

                .tgp-mobile-close {
                    width: 34px; height: 34px; border-radius: 10px; border: 1.5px solid #e5e9f0; background: #fff;
                    color: var(--tgp-text-main); display: flex; align-items: center; justify-content: center;
                }

                /* ===== NAVIGATION ===== */
                .tgp-sidebar-nav {
                    flex: 1;
                    min-height: 0;
                    overflow-y: auto;
                    overflow-x: hidden;
                    padding: 8px 10px;
                    scrollbar-width: none;
                }
                .tgp-sidebar-nav::-webkit-scrollbar { display: none; }

                .tgp-nav-section { margin-bottom: 4px; }
                .tgp-nav-section-title {
                    font-size: 0.62rem;
                    font-weight: 700;
                    letter-spacing: 0.1em;
                    color: #94a3b8;
                    padding: 8px 12px 4px;
                    text-transform: uppercase;
                }
                .tgp-nav-divider { height: 1px; background: var(--tgp-border); margin: 8px 12px; }

                .tgp-nav-link {
                    display: flex;
                    align-items: center;
                    gap: 11px;
                    height: 40px;
                    padding: 0 12px;
                    margin-bottom: 5px;
                    border-radius: 12px;
                    text-decoration: none;
                    font-size: 0.82rem;
                    font-weight: 600;
                    color: #52606d;
                    transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
                    position: relative;
                }
                .tgp-sidebar.is-collapsed .tgp-nav-link { justify-content: center; padding: 0; height: 42px; }

                .tgp-nav-icon {
                    position: relative;
                    font-size: 1.02rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 20px;
                    color: #7b8794;
                    transition: color 0.15s ease;
                    flex-shrink: 0;
                }
                .tgp-nav-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; }

                .tgp-nav-link:hover { background-color: var(--tgp-navy-soft); color: var(--tgp-navy); }
                .tgp-nav-link:hover .tgp-nav-icon { color: var(--tgp-navy); }

                .tgp-nav-link.active {
                    background: var(--tgp-navy);
                    color: #ffffff;
                    box-shadow: 0 6px 14px rgba(52, 73, 126, 0.28);
                }
                .tgp-nav-link.active .tgp-nav-icon { color: #ffffff; }

                .tgp-nav-badge {
                    min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: #d52b1e; color: #fff;
                    font-size: 0.64rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;
                }
                .tgp-nav-pip {
                    position: absolute; top: -3px; right: -4px; width: 9px; height: 9px; border-radius: 50%;
                    background: #d52b1e; border: 2px solid #fff;
                }

                /* ===== SIDEBAR FOOTER ===== */
                .tgp-sidebar-footer {
                    padding: 10px;
                    border-top: 1px solid var(--tgp-border);
                    flex-shrink: 0;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }
                .tgp-sidebar.is-collapsed .tgp-sidebar-footer { flex-direction: column; padding: 10px 0; }

                .tgp-user-card {
                    flex: 1;
                    min-width: 0;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    padding: 6px 8px;
                    border-radius: 12px;
                    transition: background-color 0.15s ease;
                }
                .tgp-sidebar.is-collapsed .tgp-user-card { flex: none; padding: 4px; }
                .tgp-user-card:hover { background-color: var(--tgp-navy-soft); }

                .tgp-user-avatar {
                    width: 36px;
                    height: 36px;
                    border-radius: 50%;
                    background-color: var(--tgp-navy-soft);
                    color: var(--tgp-navy);
                    font-weight: 700;
                    font-size: 0.78rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    position: relative;
                    flex-shrink: 0;
                }
                .tgp-online-indicator {
                    width: 10px; height: 10px; border-radius: 50%; background-color: #2ca01c; border: 2px solid #ffffff;
                    position: absolute; bottom: -1px; right: -1px;
                }
                .tgp-user-info { overflow: hidden; line-height: 1.2; min-width: 0; }
                .tgp-user-name { font-size: 0.8rem; font-weight: 700; color: var(--tgp-text-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .tgp-user-role { font-size: 0.68rem; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-transform: capitalize; }

                .tgp-logout-btn {
                    width: 36px;
                    height: 36px;
                    flex-shrink: 0;
                    border-radius: 11px;
                    border: 1.5px solid #e5e9f0;
                    background-color: #ffffff;
                    color: #d52b1e;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 1rem;
                    cursor: pointer;
                    transition: background-color 0.15s ease, border-color 0.15s ease;
                }
                .tgp-logout-btn:hover { background-color: #fde8e6; border-color: #f5c2bd; }

                /* ===== MAIN WRAPPER & TOPBAR ===== */
                .tgp-main-wrapper {
                    margin-left: var(--tgp-sidebar-w);
                    width: calc(100% - var(--tgp-sidebar-w));
                    min-height: 100vh;
                    display: flex;
                    flex-direction: column;
                    transition: margin-left 0.25s cubic-bezier(0.4, 0, 0.2, 1), width 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .tgp-main-wrapper.sidebar-collapsed {
                    margin-left: var(--tgp-sidebar-collapsed-w);
                    width: calc(100% - var(--tgp-sidebar-collapsed-w));
                }

                .tgp-topbar {
                    height: 64px;
                    padding: 0 24px;
                    background-color: rgba(255, 255, 255, 0.92);
                    backdrop-filter: blur(8px);
                    border-bottom: 1px solid var(--tgp-border);
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 14px;
                    position: sticky;
                    top: 0;
                    z-index: 1020;
                }
                .tgp-page-title { font-size: 1rem; font-weight: 800; color: var(--tgp-text-main); margin: 0; letter-spacing: -0.01em; text-transform: uppercase; }

                .tgp-hamburger-btn {
                    width: 38px; height: 38px; border-radius: 12px; border: 1.5px solid #e5e9f0; background-color: #ffffff;
                    color: var(--tgp-text-main); display: flex; align-items: center; justify-content: center; font-size: 1.35rem; flex-shrink: 0;
                }

                /* TOPBAR CONTROLS */
                .tgp-qb-pill {
                    height: 36px; padding: 0 14px; border-radius: 999px; font-size: 0.76rem; font-weight: 600;
                    display: flex; align-items: center; gap: 7px; border: 1px solid transparent; transition: all 0.18s ease; cursor: pointer;
                }
                .tgp-qb-pill.connected { background-color: #e8f6e6; color: #15803d; border-color: #cfeccb; }
                .tgp-qb-pill.connected:hover { background-color: #dcf0d9; }
                .tgp-qb-pill.disconnected { background-color: #fde8e6; color: #b91c1c; border-color: #f5c2bd; }
                .tgp-status-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }

                .tgp-icon-btn {
                    width: 38px; height: 38px; border-radius: 12px; border: 1.5px solid #e5e9f0; background-color: #ffffff; color: #52606d;
                    display: flex; align-items: center; justify-content: center; font-size: 1.05rem; position: relative; cursor: pointer;
                    transition: all 0.15s ease;
                }
                .tgp-icon-btn:hover { background-color: var(--tgp-navy-soft); color: var(--tgp-navy); }
                .tgp-badge {
                    position: absolute; top: -6px; right: -6px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
                    color: #ffffff; font-size: 0.62rem; font-weight: 700; display: flex; align-items: center; justify-content: center;
                    border: 2px solid #ffffff;
                }

                .tgp-dropdown {
                    position: absolute; right: 0; top: calc(100% + 10px); background-color: #ffffff; border: 1px solid var(--tgp-border);
                    border-radius: 16px; padding: 14px; box-shadow: 0 14px 34px rgba(16, 24, 40, 0.16); z-index: 1100;
                    animation: tgpDropFade 0.15s ease-out;
                }
                .tgp-dropdown-icon-box { width: 36px; height: 36px; border-radius: 12px; display: flex; align-items: center; justify-content: center; }
                .tgp-notif-item:hover { background-color: #f6f8fb !important; }
                @keyframes tgpDropFade { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }

                .tgp-content-body { padding: 20px 24px; flex: 1; min-width: 0; }

                .tgp-mobile-backdrop {
                    position: fixed; inset: 0; background-color: rgba(15, 23, 42, 0.45); backdrop-filter: blur(2px);
                    z-index: 1040; animation: tgpBackdropFade 0.2s ease;
                }
                @keyframes tgpBackdropFade { from { opacity: 0; } to { opacity: 1; } }

                /* Chhoti height: section titles chhupa do taaki scroll na aaye */
                @media (min-width: 992px) and (max-height: 760px) {
                    .tgp-nav-section { padding-top: 4px; margin-bottom: 0; border-top: 1px solid var(--tgp-border); }
                    .tgp-nav-section:first-child { border-top: 0; padding-top: 0; }
                    .tgp-nav-link { height: 38px; }
                }

                /* ===== RESPONSIVE ===== */
                @media (max-width: 991.98px) {
                    .tgp-sidebar {
                        width: 270px !important;
                        transform: translateX(-100%);
                        box-shadow: none;
                    }
                    .tgp-sidebar.mobile-open { transform: translateX(0); box-shadow: 8px 0 30px rgba(15, 23, 42, 0.18); }
                    .tgp-sidebar.is-collapsed .tgp-sidebar-header { padding: 0 16px; justify-content: space-between; }
                    .tgp-sidebar.is-collapsed .tgp-nav-link { justify-content: flex-start; padding: 0 12px; height: 40px; }
                    .tgp-sidebar.is-collapsed .tgp-sidebar-footer { flex-direction: row; padding: 10px; }
                    .tgp-sidebar.is-collapsed .tgp-user-card { flex: 1; padding: 6px 8px; }

                    .tgp-main-wrapper,
                    .tgp-main-wrapper.sidebar-collapsed { margin-left: 0; width: 100%; }
                    .tgp-topbar { padding: 0 16px; height: 62px; }
                    .tgp-content-body { padding: 16px; }
                }

                @media (max-width: 575.98px) {
                    .tgp-page-title { font-size: 0.95rem; display:none; }
                    .tgp-topbar-dropdown {
                        position: fixed !important; top: 66px !important; left: 12px !important; right: 12px !important;
                        width: auto !important; max-width: none !important;
                    }
                }
            `}</style>
        </div>
    );
};

export default AdminLayout;