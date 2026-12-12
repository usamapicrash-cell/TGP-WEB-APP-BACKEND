import React, { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { logOut } from '../store';
import api from '../api/axios';

const GlazierLayout = () => {
    const { user } = useSelector((state) => state.auth);
    const location = useLocation();
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const [showNotifications, setShowNotifications] = useState(false);
    const [showUserMenu, setShowUserMenu] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [faviconError, setFaviconError] = useState(false);

    /* ---------------- Notifications ---------------- */
    const fetchNotifications = async () => {
        try {
            const response = await api.get('/notifications');
            setNotifications(Array.isArray(response.data) ? response.data : []);
        } catch (error) {
            console.error('Failed to fetch notifications', error);
        }
    };

    useEffect(() => {
        fetchNotifications();
        const interval = setInterval(fetchNotifications, 30000); // 30s polling
        return () => clearInterval(interval);
    }, []);

    const handleNotificationClick = async (n) => {
        if (!n.read) {
            try {
                await api.patch(`/notifications/${n.id}/read`);
                setNotifications((prev) =>
                    prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
                );
            } catch (error) {
                console.error('Error marking read', error);
            }
        }
        setShowNotifications(false);
    };

    const markAllRead = async () => {
        try {
            await api.post('/notifications/mark-all-read');
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        } catch (error) {
            console.error('Error marking all read', error);
        }
    };

    /* ---------------- Logout ---------------- */
    const handleLogout = async () => {
        try {
            await api.post('/logout');
        } catch (err) {
            console.error('Server logout failed', err);
        } finally {
            dispatch(logOut());
            navigate('/login');
        }
    };

    /* ---------------- Navigation ---------------- */
    const navItems = [
        { label: 'Dashboard', short: 'Home', icon: 'grid', activeIcon: 'grid-fill', path: '/glazier/dashboard' },
        { label: 'Tasks', short: 'Tasks', icon: 'briefcase', activeIcon: 'briefcase-fill', path: '/glazier/tasks' },
        { label: 'Schedule', short: 'Schedule', icon: 'calendar-event', activeIcon: 'calendar-event-fill', path: '/glazier/schedule' },
        { label: 'Drawing', short: 'Drawing', icon: 'pencil-square', activeIcon: 'pencil-square', path: '/glazier/drawing' },
    ];
    const profileItem = { label: 'Profile', short: 'Profile', icon: 'person', activeIcon: 'person-fill', path: '/glazier/profile' };

    const isLinkActive = (item) => {
        const path = location.pathname;
        if (item.path === '/glazier/tasks' && path.includes('/glazier/job-details')) return true;
        if (path === item.path) return true;
        return item.path !== '/glazier/dashboard' && path.startsWith(`${item.path}/`);
    };

    const currentNavItem = [...navItems, profileItem].find((item) => isLinkActive(item));
    const pageTitle = currentNavItem ? currentNavItem.label : 'Dashboard';
    const unreadCount = notifications.filter((n) => !n.read).length;

    /* ---------------- User info ---------------- */
    const userName = typeof user?.name === 'string' && user.name.trim() ? user.name.trim() : 'Glazier';
    const firstName = userName.split(' ')[0];
    const initials = userName
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'G';

    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const todayText = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });

    /* ---------------- Close popups on outside click / route change ---------------- */
    useEffect(() => {
        const closeDropdowns = () => {
            setShowNotifications(false);
            setShowUserMenu(false);
        };
        window.addEventListener('click', closeDropdowns);
        return () => window.removeEventListener('click', closeDropdowns);
    }, []);

    useEffect(() => {
        setShowNotifications(false);
        setShowUserMenu(false);
    }, [location.pathname]);

    /* ---------------- Mobile bottom nav: 2 tabs · center button · 2 tabs ---------------- */
    const [homeTab, tasksTab, scheduleTab, drawingTab] = navItems;
    const bottomLeft = [homeTab, tasksTab];
    const bottomRight = [scheduleTab, profileItem];
    const centerItem = drawingTab;
    const centerActive = isLinkActive(centerItem);

    const renderBrandLogo = (size = 38) => (
        <div className="gz-brand-logo" style={{ width: size, height: size }}>
            {!faviconError ? (
                <img src="/favicon.png" alt="The Glass People" onError={() => setFaviconError(true)} />
            ) : (
                <i className="bi bi-layers-half"></i>
            )}
        </div>
    );

    const renderNotifications = () => (
        <div className="gz-dropdown gz-notif-dropdown" onClick={(e) => e.stopPropagation()}>
            <div className="gz-dropdown-head">
                <span className="gz-dropdown-title">Notifications</span>
                {unreadCount > 0 && (
                    <button type="button" className="gz-link-btn" onClick={markAllRead}>
                        Mark all as read
                    </button>
                )}
            </div>
            <div className="gz-notif-list">
                {notifications.length > 0 ? (
                    notifications.map((n) => (
                        <div
                            key={n.id}
                            onClick={() => handleNotificationClick(n)}
                            className={`gz-notif-item ${!n.read ? 'unread' : ''}`}
                        >
                            <div className="gz-notif-icon">
                                <i className="bi bi-bell-fill"></i>
                            </div>
                            <div className="gz-notif-body">
                                <div className="gz-notif-top">
                                    <span className="gz-notif-title">{n.title}</span>
                                    <span className="gz-notif-time">{n.time || ''}</span>
                                </div>
                                <div className="gz-notif-msg">{n.msg}</div>
                            </div>
                            {!n.read && <span className="gz-notif-dot"></span>}
                        </div>
                    ))
                ) : (
                    <div className="gz-empty">
                        <i className="bi bi-bell-slash"></i>
                        <span>No notifications yet</span>
                    </div>
                )}
            </div>
        </div>
    );

    const renderBell = () => (
        <button
            type="button"
            className={`gz-icon-btn ${showNotifications ? 'open' : ''}`}
            title="Notifications"
            aria-label="Notifications"
            onClick={() => {
                setShowNotifications(!showNotifications);
                setShowUserMenu(false);
            }}
        >
            <i className="bi bi-bell"></i>
            {unreadCount > 0 && <span className="gz-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </button>
    );

    return (
        <div className="gz-root">
            {/* ===================== DESKTOP SIDEBAR ===================== */}
            <aside className="gz-sidebar d-none d-md-flex">
                <div className="gz-sidebar-header">
                    <Link to="/glazier/dashboard" className="gz-brand text-decoration-none">
                        {renderBrandLogo()}
                        <div className="gz-brand-text">
                            <span className="gz-brand-name">The Glass People</span>
                            <span className="gz-brand-sub">Glazier app</span>
                        </div>
                    </Link>
                </div>

                <nav className="gz-sidebar-nav">
                    <div className="gz-nav-section-title">Workspace</div>
                    {navItems.map((item) => {
                        const isActive = isLinkActive(item);
                        return (
                            <Link
                                key={item.path}
                                to={item.path}
                                aria-current={isActive ? 'page' : undefined}
                                className={`gz-nav-link ${isActive ? 'active' : ''}`}
                            >
                                <span className="gz-nav-icon">
                                    <i className={`bi bi-${isActive ? item.activeIcon : item.icon}`}></i>
                                </span>
                                <span className="gz-nav-label">{item.label}</span>
                            </Link>
                        );
                    })}

                    <div className="gz-nav-section-title">Account</div>
                    <Link
                        to={profileItem.path}
                        aria-current={isLinkActive(profileItem) ? 'page' : undefined}
                        className={`gz-nav-link ${isLinkActive(profileItem) ? 'active' : ''}`}
                    >
                        <span className="gz-nav-icon">
                            <i className={`bi bi-${isLinkActive(profileItem) ? profileItem.activeIcon : profileItem.icon}`}></i>
                        </span>
                        <span className="gz-nav-label">{profileItem.label}</span>
                    </Link>
                </nav>

                <div className="gz-sidebar-footer">
                    <Link to="/glazier/profile" className="gz-user-card text-decoration-none" title={userName}>
                        <div className="gz-avatar">
                            {initials}
                            <span className="gz-online"></span>
                        </div>
                        <div className="gz-user-info">
                            <div className="gz-user-name">{userName}</div>
                            <div className="gz-user-role">Glazier</div>
                        </div>
                    </Link>
                    <button type="button" className="gz-logout-btn" onClick={handleLogout} title="Logout" aria-label="Logout">
                        <i className="bi bi-box-arrow-right"></i>
                    </button>
                </div>
            </aside>

            {/* ===================== MAIN ===================== */}
            <main className="gz-main">
                {/* ---------- Desktop header ---------- */}
                <header className="gz-topbar d-none d-md-flex">
                    <div className="gz-topbar-title">
                        <h1 className="gz-page-title" title={pageTitle}>{pageTitle}</h1>
                        <span className="gz-page-sub">{todayText}</span>
                    </div>

                    <div className="gz-topbar-actions">
                        <div className="position-relative" onClick={(e) => e.stopPropagation()}>
                            {renderBell()}
                            {showNotifications && renderNotifications()}
                        </div>
                        <Link to="/glazier/profile" className="gz-avatar gz-avatar-sm text-decoration-none" title={userName}>
                            {initials}
                        </Link>
                    </div>
                </header>

                {/* ---------- Mobile header (app style) ---------- */}
                <header className="gz-mobile-header d-md-none">
                    <div className="gz-mh-left" onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            className="gz-avatar gz-avatar-btn"
                            aria-label="Account menu"
                            onClick={() => {
                                setShowUserMenu(!showUserMenu);
                                setShowNotifications(false);
                            }}
                        >
                            {initials}
                            <span className="gz-online"></span>
                        </button>
                        <div className="gz-mh-text">
                            <span className="gz-mh-greeting">{greeting},</span>
                            <span className="gz-mh-name" title={userName}>{firstName}</span>
                        </div>

                        {showUserMenu && (
                            <div className="gz-dropdown gz-user-dropdown">
                                <div className="gz-user-dropdown-head">
                                    <div className="gz-avatar">{initials}</div>
                                    <div className="gz-user-info">
                                        <div className="gz-user-name">{userName}</div>
                                        <div className="gz-user-role">Glazier</div>
                                    </div>
                                </div>
                                <Link to="/glazier/profile" className="gz-menu-item" onClick={() => setShowUserMenu(false)}>
                                    <i className="bi bi-person"></i> My profile
                                </Link>
                                <button type="button" className="gz-menu-item danger" onClick={handleLogout}>
                                    <i className="bi bi-box-arrow-right"></i> Logout
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="position-relative" onClick={(e) => e.stopPropagation()}>
                        {renderBell()}
                        {showNotifications && renderNotifications()}
                    </div>
                </header>

                {/* ---------- Page content ---------- */}
                <div className="gz-content">
                    <Outlet />
                </div>
            </main>

            {/* ===================== MOBILE BOTTOM NAV ===================== */}
            <nav className="gz-bottom-nav d-md-none" aria-label="Main navigation">
                {bottomLeft.map((item) => {
                    const isActive = isLinkActive(item);
                    return (
                        <Link key={item.path} to={item.path} className={`gz-tab ${isActive ? 'active' : ''}`}>
                            <i className={`bi bi-${isActive ? item.activeIcon : item.icon}`}></i>
                            <span>{item.short}</span>
                        </Link>
                    );
                })}

                <div className="gz-tab-center-slot">
                    <Link
                        to={centerItem.path}
                        className={`gz-tab-center ${centerActive ? 'active' : ''}`}
                        aria-label={centerItem.label}
                    >
                        <i className={`bi bi-${centerItem.icon}`}></i>
                    </Link>
                    <span className={`gz-tab-center-label ${centerActive ? 'active' : ''}`}>{centerItem.short}</span>
                </div>

                {bottomRight.map((item) => {
                    const isActive = isLinkActive(item);
                    return (
                        <Link key={item.path} to={item.path} className={`gz-tab ${isActive ? 'active' : ''}`}>
                            <i className={`bi bi-${isActive ? item.activeIcon : item.icon}`}></i>
                            <span>{item.short}</span>
                        </Link>
                    );
                })}
            </nav>

            <style>{`
                :root {
                    --gz-navy: #34497e;
                    --gz-navy-dark: #283863;
                    --gz-navy-tint: rgba(52, 73, 126, 0.10);
                    --gz-bg: #f6f8fb;
                    --gz-border: #eef1f5;
                    --gz-text: #2f3542;
                    --gz-muted: #8a94a6;
                    --gz-sidebar-w: 248px;
                    --gz-bottom-h: 68px;
                }

                .gz-root { display: flex; min-height: 100vh; background: var(--gz-bg); color: var(--gz-text); }

                /* shared: one line with "..." */
                .gz-brand-name, .gz-brand-sub, .gz-nav-label, .gz-user-name, .gz-user-role,
                .gz-page-title, .gz-mh-name, .gz-notif-title {
                    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;
                }

                /* ===== Brand ===== */
                .gz-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
                .gz-brand-logo {
                    border-radius: 11px; flex-shrink: 0; overflow: hidden; padding: 4px;
                    background: linear-gradient(135deg, var(--gz-navy) 0%, #4a64a3 100%); color: #fff;
                    display: flex; align-items: center; justify-content: center; font-size: 1.05rem;
                    box-shadow: 0 4px 12px rgba(52, 73, 126, 0.25);
                }
                .gz-brand-logo img { width: 100%; height: 100%; object-fit: contain; display: block; }
                .gz-brand-text { display: flex; flex-direction: column; line-height: 1.2; min-width: 0; }
                .gz-brand-name { font-size: 0.95rem; font-weight: 700; color: var(--gz-navy); }
                .gz-brand-sub { font-size: 0.68rem; font-weight: 500; color: #94a3b8; }

                /* ===== Desktop sidebar ===== */
                .gz-sidebar {
                    position: fixed; top: 0; left: 0; z-index: 1040;
                    width: var(--gz-sidebar-w); height: 100vh; height: 100dvh;
                    flex-direction: column; background: #fff; border-right: 1px solid var(--gz-border);
                }
                .gz-sidebar-header { height: 68px; padding: 0 16px; display: flex; align-items: center; border-bottom: 1px solid var(--gz-border); flex-shrink: 0; }
                .gz-sidebar-nav { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 12px 12px; }
                .gz-nav-section-title {
                    font-size: 0.64rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase;
                    color: #a0aec0; padding: 14px 10px 6px;
                }
                .gz-nav-link {
                    position: relative; display: flex; align-items: center; gap: 12px;
                    height: 44px; padding: 0 10px; margin-bottom: 3px; border-radius: 11px;
                    text-decoration: none; font-size: 0.88rem; font-weight: 500; color: #4b5563;
                    transition: background-color .15s ease, color .15s ease;
                }
                .gz-nav-icon {
                    width: 32px; height: 32px; border-radius: 9px; flex-shrink: 0;
                    display: flex; align-items: center; justify-content: center;
                    font-size: 1rem; color: #8a94a6; transition: background-color .15s ease, color .15s ease;
                }
                .gz-nav-label { flex: 1; }
                .gz-nav-link:hover { background: #f4f6fa; color: var(--gz-text); }
                .gz-nav-link:hover .gz-nav-icon { color: var(--gz-navy); }
                .gz-nav-link.active { background: var(--gz-navy-tint); color: var(--gz-navy); font-weight: 600; }
                .gz-nav-link.active .gz-nav-icon { background: var(--gz-navy); color: #fff; box-shadow: 0 4px 10px rgba(52,73,126,.28); }
                .gz-nav-link.active::before {
                    content: ''; position: absolute; left: -12px; top: 11px; bottom: 11px; width: 3px;
                    border-radius: 0 3px 3px 0; background: var(--gz-navy);
                }
                .gz-nav-link:focus-visible { outline: 2px solid var(--gz-navy); outline-offset: 2px; }

                .gz-sidebar-footer { display: flex; align-items: center; gap: 8px; padding: 12px; border-top: 1px solid var(--gz-border); flex-shrink: 0; }
                .gz-user-card { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 11px; transition: background-color .15s ease; }
                .gz-user-card:hover { background: #f4f6fa; }
                .gz-user-info { min-width: 0; flex: 1; line-height: 1.25; }
                .gz-user-name { font-size: 0.82rem; font-weight: 600; color: var(--gz-text); }
                .gz-user-role { font-size: 0.7rem; color: #94a3b8; }
                .gz-logout-btn {
                    width: 36px; height: 36px; flex-shrink: 0; border-radius: 10px; border: 1px solid #e5e9f0;
                    background: #fff; color: #94a3b8; display: flex; align-items: center; justify-content: center;
                    transition: all .15s ease;
                }
                .gz-logout-btn:hover { background: #fdecec; border-color: #f7c9c9; color: #d52b1e; }

                /* ===== Avatar ===== */
                .gz-avatar {
                    position: relative; width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0;
                    background: var(--gz-navy-tint); color: var(--gz-navy); font-weight: 700; font-size: 0.78rem;
                    display: flex; align-items: center; justify-content: center;
                }
                .gz-avatar-sm { width: 38px; height: 38px; }
                .gz-avatar-btn { border: 0; width: 42px; height: 42px; background: linear-gradient(135deg, var(--gz-navy) 0%, #4a64a3 100%); color: #fff; font-size: 0.85rem; box-shadow: 0 4px 12px rgba(52,73,126,.25); }
                .gz-online { position: absolute; right: -1px; bottom: -1px; width: 11px; height: 11px; border-radius: 50%; background: #22c55e; border: 2px solid #fff; }

                /* ===== Main ===== */
                .gz-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
                .gz-content { flex: 1; min-width: 0; padding: 24px; }

                .gz-topbar {
                    position: sticky; top: 0; z-index: 1020; min-height: 68px; padding: 10px 24px;
                    align-items: center; justify-content: space-between; gap: 16px;
                    background: rgba(255,255,255,.94); backdrop-filter: blur(8px); border-bottom: 1px solid var(--gz-border);
                }
                .gz-topbar-title { display: flex; flex-direction: column; min-width: 0; line-height: 1.2; }
                .gz-page-title { font-size: 1.1rem; font-weight: 700; margin: 0; color: var(--gz-text); }
                .gz-page-sub { font-size: 0.74rem; color: var(--gz-muted); }
                .gz-topbar-actions { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }

                .gz-icon-btn {
                    position: relative; width: 40px; height: 40px; border-radius: 12px; border: 1px solid #e5e9f0;
                    background: #fff; color: #52606d; font-size: 1.05rem;
                    display: flex; align-items: center; justify-content: center; transition: all .15s ease;
                }
                .gz-icon-btn:hover, .gz-icon-btn.open { background: var(--gz-navy-tint); color: var(--gz-navy); border-color: transparent; }
                .gz-badge {
                    position: absolute; top: -6px; right: -6px; min-width: 18px; height: 18px; padding: 0 5px;
                    border-radius: 999px; background: #e5484d; color: #fff; font-size: 0.62rem; font-weight: 700;
                    display: flex; align-items: center; justify-content: center; border: 2px solid #fff;
                }

                /* ===== Dropdowns ===== */
                .gz-dropdown {
                    position: absolute; top: calc(100% + 10px); right: 0; z-index: 1100;
                    background: #fff; border: 1px solid var(--gz-border); border-radius: 16px;
                    box-shadow: 0 14px 34px rgba(16,24,40,.16); overflow: hidden;
                    animation: gzDrop .15s ease-out;
                }
                @keyframes gzDrop { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
                .gz-notif-dropdown { width: 340px; }
                .gz-dropdown-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid var(--gz-border); background: #f8fafc; }
                .gz-dropdown-title { font-weight: 700; font-size: 0.88rem; color: var(--gz-text); }
                .gz-link-btn { border: 0; background: none; padding: 0; color: var(--gz-navy); font-size: 0.75rem; font-weight: 600; }
                .gz-notif-list { max-height: 360px; overflow-y: auto; }
                .gz-notif-item { display: flex; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--gz-border); cursor: pointer; transition: background-color .15s ease; }
                .gz-notif-item:hover { background: #f6f8fb; }
                .gz-notif-item.unread { background: #f4f7fc; }
                .gz-notif-icon { width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: #f1f5f9; color: #64748b; }
                .gz-notif-item.unread .gz-notif-icon { background: var(--gz-navy); color: #fff; }
                .gz-notif-body { flex: 1; min-width: 0; }
                .gz-notif-top { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
                .gz-notif-title { font-size: 0.82rem; color: #64748b; }
                .gz-notif-item.unread .gz-notif-title { font-weight: 700; color: var(--gz-text); }
                .gz-notif-time { font-size: 0.7rem; color: #94a3b8; flex-shrink: 0; }
                .gz-notif-msg { font-size: 0.76rem; color: #7b8794; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
                .gz-notif-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--gz-navy); margin-top: 6px; flex-shrink: 0; }
                .gz-empty { padding: 32px 16px; text-align: center; color: #94a3b8; display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 0.82rem; }
                .gz-empty i { font-size: 1.8rem; opacity: .6; }

                .gz-user-dropdown { left: 0; right: auto; width: 230px; padding: 8px; }
                .gz-user-dropdown-head { display: flex; align-items: center; gap: 10px; padding: 8px 8px 12px; margin-bottom: 6px; border-bottom: 1px solid var(--gz-border); }
                .gz-menu-item {
                    width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 10px; border: 0; border-radius: 10px;
                    background: none; color: var(--gz-text); font-size: 0.85rem; font-weight: 500; text-decoration: none; text-align: left;
                }
                .gz-menu-item:hover { background: #f4f6fa; }
                .gz-menu-item.danger { color: #d52b1e; }
                .gz-menu-item.danger:hover { background: #fdecec; }

                /* ===== Mobile header ===== */
                .gz-mobile-header {
                    position: sticky; top: 0; z-index: 1020;
                    display: flex; align-items: center; justify-content: space-between; gap: 12px;
                    padding: 12px 16px; padding-top: calc(12px + env(safe-area-inset-top));
                    background: rgba(246,248,251,.92); backdrop-filter: blur(10px);
                }
                .gz-mh-left { position: relative; display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; }
                .gz-mh-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.2; }
                .gz-mh-greeting { font-size: 0.74rem; color: var(--gz-muted); }
                .gz-mh-name { font-size: 1.02rem; font-weight: 700; color: var(--gz-text); }

                /* ===== Mobile bottom nav ===== */
                .gz-bottom-nav {
                    position: fixed; left: 0; right: 0; bottom: 0; z-index: 1030;
                    display: flex; align-items: flex-end; justify-content: space-around;
                    height: calc(var(--gz-bottom-h) + env(safe-area-inset-bottom));
                    padding: 0 6px env(safe-area-inset-bottom);
                    background: #fff; border-radius: 22px 22px 0 0;
                    box-shadow: 0 -6px 24px rgba(16,24,40,.08);
                }
                .gz-tab {
                    flex: 1; min-width: 0; height: var(--gz-bottom-h);
                    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
                    color: #a0aab8; text-decoration: none; font-size: 0.68rem; font-weight: 600;
                    position: relative; transition: color .15s ease;
                }
                .gz-tab i { font-size: 1.25rem; line-height: 1; }
                .gz-tab span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                .gz-tab.active { color: var(--gz-navy); }
                .gz-tab.active::after {
                    content: ''; position: absolute; top: 6px; width: 20px; height: 3px; border-radius: 3px; background: var(--gz-navy);
                }
                .gz-tab-center-slot {
                    flex: 1; min-width: 0; height: var(--gz-bottom-h);
                    display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 10px;
                    position: relative;
                }
                .gz-tab-center {
                    position: absolute; top: -26px; left: 50%; transform: translateX(-50%);
                    width: 62px; height: 62px; border-radius: 50%;
                    background: linear-gradient(135deg, var(--gz-navy) 0%, #4a64a3 100%); color: #fff;
                    display: flex; align-items: center; justify-content: center; font-size: 1.45rem;
                    border: 5px solid var(--gz-bg); box-shadow: 0 8px 20px rgba(52,73,126,.35);
                    text-decoration: none; transition: transform .15s ease;
                }
                .gz-tab-center:active { transform: translateX(-50%) scale(.94); }
                .gz-tab-center.active { background: linear-gradient(135deg, var(--gz-navy-dark) 0%, var(--gz-navy) 100%); }
                .gz-tab-center-label { font-size: 0.68rem; font-weight: 600; color: #a0aab8; }
                .gz-tab-center-label.active { color: var(--gz-navy); }

                /* ===== Responsive ===== */
                @media (min-width: 768px) {
                    .gz-main { margin-left: var(--gz-sidebar-w); width: calc(100% - var(--gz-sidebar-w)); }
                }
                @media (max-width: 767.98px) {
                    .gz-main { width: 100%; }
                    .gz-content { padding: 4px 16px calc(var(--gz-bottom-h) + 32px + env(safe-area-inset-bottom)); }
                    .gz-notif-dropdown {
                        position: fixed; top: calc(70px + env(safe-area-inset-top)); left: 12px; right: 12px; width: auto;
                    }
                    .gz-notif-list { max-height: 60vh; }
                }
                @media (prefers-reduced-motion: reduce) {
                    .gz-nav-link, .gz-tab, .gz-tab-center, .gz-dropdown { transition: none !important; animation: none !important; }
                }
            `}</style>
        </div>
    );
};

export default GlazierLayout;