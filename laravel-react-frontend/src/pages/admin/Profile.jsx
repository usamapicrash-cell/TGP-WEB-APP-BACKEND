import React, { useState, useEffect, useMemo } from 'react';
import api from '../../api/axios';
import { notify } from '../../utils/notifier';

const BRAND_BLUE = 'var(--primary-blue, #0077c5)';
const BRAND_NAVY = '#34497e';
const BRAND_TINT = 'rgba(43, 58, 103, 0.08)';
const DARK_TEXT = '#393a3d';
const GREEN = '#2ca01c';
const RED = '#d52b1e';

const getInitials = (name) =>
    (name || '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0].toUpperCase())
        .join('') || 'A';

// 0-4 score + label + color
const passwordStrength = (pw) => {
    if (!pw) return { score: 0, label: '', color: '#e5e9f0' };
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    const map = [
        { label: 'Too weak', color: RED },
        { label: 'Weak', color: RED },
        { label: 'Fair', color: '#ed6a10' },
        { label: 'Good', color: '#7cb518' },
        { label: 'Strong', color: GREEN },
    ];
    return { score, ...map[score] };
};

const STAT_ITEMS = [
    { key: 'totalLeads', label: 'Total leads', icon: 'bi-funnel', color: BRAND_NAVY },
    { key: 'wonLeads', label: 'Won leads', icon: 'bi-trophy', color: GREEN },
    { key: 'completedJobs', label: 'Jobs completed', icon: 'bi-check2-circle', color: '#0aa2c0' },
];

const PasswordField = ({ label, value, onChange, show, onToggle, autoComplete, className = '' }) => (
    <div className={className}>
        <label className="pf-label">{label}</label>
        <div className="pf-input-wrap">
            <i className="bi bi-lock pf-input-icon"></i>
            <input
                type={show ? 'text' : 'password'}
                className="pf-input"
                value={value}
                onChange={onChange}
                autoComplete={autoComplete}
                required
            />
            <button type="button" className="pf-eye" onClick={onToggle} tabIndex={-1} title={show ? 'Hide' : 'Show'}>
                <i className={`bi ${show ? 'bi-eye-slash' : 'bi-eye'}`}></i>
            </button>
        </div>
    </div>
);

const AdminProfile = () => {
    const [loading, setLoading] = useState(false);
    const [passLoading, setPassLoading] = useState(false);
    const [pageLoading, setPageLoading] = useState(true);
    const [stats, setStats] = useState({ totalLeads: 0, wonLeads: 0, completedJobs: 0 });

    const [profileData, setProfileData] = useState({ name: '', email: '' });
    const [savedName, setSavedName] = useState('');
    const [passwordData, setPasswordData] = useState({ current_password: '', new_password: '', confirm_password: '' });
    const [show, setShow] = useState({ current: false, next: false, confirm: false });

    useEffect(() => {
        fetchProfileAndStats();
    }, []);

    const fetchProfileAndStats = async () => {
        try {
            const [profileRes, statsRes] = await Promise.all([
                api.get('/user'),
                api.get('/admin/dashboard-stats'),
            ]);
            setProfileData({ name: profileRes.data.name, email: profileRes.data.email });
            setSavedName(profileRes.data.name);
            setStats(statsRes.data);
        } catch (err) {
            notify.error('Failed to load profile data');
        } finally {
            setPageLoading(false);
        }
    };

    const handleProfileUpdate = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            await api.put('/user/profile-update', profileData);
            setSavedName(profileData.name);
            notify.success('Profile updated successfully!');
        } catch (err) {
            notify.error(err.response?.data?.message || 'Update failed');
        } finally {
            setLoading(false);
        }
    };

    const handlePasswordChange = async (e) => {
        e.preventDefault();
        if (passwordData.new_password !== passwordData.confirm_password) {
            return notify.error('Passwords do not match!');
        }
        setPassLoading(true);
        try {
            await api.put('/user/password-update', passwordData);
            notify.success('Password changed successfully!');
            setPasswordData({ current_password: '', new_password: '', confirm_password: '' });
            setShow({ current: false, next: false, confirm: false });
        } catch (err) {
            notify.error(err.response?.data?.message || 'Password update failed');
        } finally {
            setPassLoading(false);
        }
    };

    const nameChanged = profileData.name.trim() !== '' && profileData.name !== savedName;
    const strength = useMemo(() => passwordStrength(passwordData.new_password), [passwordData.new_password]);
    const confirmTyped = passwordData.confirm_password.length > 0;
    const passwordsMatch = confirmTyped && passwordData.new_password === passwordData.confirm_password;
    const canSubmitPassword =
        passwordData.current_password && passwordData.new_password && passwordsMatch && !passLoading;

    return (
        <div className="pf-page container-fluid px-3 py-3 px-md-0">
            {/* ---------------- Page header ---------------- */}
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
                <div>
                    <h5 className="fw-bold mb-0" style={{ color: DARK_TEXT }}>My Profile</h5>
                    <p className="text-muted mb-0" style={{ fontSize: '.75rem' }}>
                        Manage your account settings and view your performance
                    </p>
                </div>
                <span className="pf-chip"><i className="bi bi-shield-check"></i> Administrator</span>
            </div>

            {/* ---------------- Hero: identity + stats ---------------- */}
            <div className="pf-card pf-hero mb-3">
                <div className="pf-hero-id">
                    <div className="pf-avatar">{getInitials(savedName || profileData.name)}</div>
                    <div className="overflow-hidden">
                        {pageLoading ? (
                            <>
                                <div className="skeleton-box mb-2" style={{ width: '140px', height: '16px' }} />
                                {/*<div className="skeleton-box" style={{ width: '190px', height: '12px' }} />*/}
                            </>
                        ) : (
                            <>
                                <div className="pf-hero-name text-truncate">{savedName || 'Admin'}</div>
                                <div className="pf-hero-email text-truncate">
                                    <i className="bi bi-envelope"></i> {profileData.email}
                                </div>
                            </>
                        )}
                    </div>
                </div>

                <div className="pf-stats">
                    {STAT_ITEMS.map((s) => (
                        <div className="pf-stat" key={s.key}>
                            <span className="pf-stat-icon" style={{ backgroundColor: `${s.color}15`, color: s.color }}>
                                <i className={`bi ${s.icon}`}></i>
                            </span>
                            <div>
                                <div className="pf-stat-value">
                                    {pageLoading ? <span className="skeleton-box d-inline-block" style={{ width: '28px', height: '16px' }} /> : stats[s.key] ?? 0}
                                </div>
                                <div className="pf-stat-label">{s.label}</div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="row g-3">
                {/* ---------------- Personal info ---------------- */}
                <div className="col-12 col-lg-6">
                    <div className="pf-card h-100">
                        <div className="pf-card-head">
                            <span className="pf-head-icon"><i className="bi bi-person"></i></span>
                            <div>
                                <div className="pf-card-title">Personal information</div>
                                <div className="pf-card-sub">Your name is shown across the admin panel</div>
                            </div>
                        </div>

                        <form onSubmit={handleProfileUpdate} className="pf-card-body">
                            <div className="mb-3">
                                <label className="pf-label">Full name</label>
                                <div className="pf-input-wrap">
                                    <i className="bi bi-person pf-input-icon"></i>
                                    <input
                                        type="text"
                                        className="pf-input"
                                        value={profileData.name}
                                        onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="mb-4">
                                <label className="pf-label">Email address</label>
                                <div className="pf-input-wrap disabled">
                                    <i className="bi bi-envelope pf-input-icon"></i>
                                    <input type="email" className="pf-input" value={profileData.email} disabled />
                                    <span className="pf-lock" title="Email cannot be changed"><i className="bi bi-lock-fill"></i></span>
                                </div>
                                <div className="pf-help">Email cannot be changed. Contact support if you need to update it.</div>
                            </div>

                            <button
                                className="pf-btn pf-btn-primary"
                                disabled={loading || !nameChanged}
                            >
                                {loading ? (
                                    <span className="spinner-border spinner-border-sm"></span>
                                ) : (
                                    <><i className="bi bi-check2"></i> Save name</>
                                )}
                            </button>
                        </form>
                    </div>
                </div>

                {/* ---------------- Security ---------------- */}
                <div className="col-12 col-lg-6">
                    <div className="pf-card h-100">
                        <div className="pf-card-head">
                            <span className="pf-head-icon danger"><i className="bi bi-shield-lock"></i></span>
                            <div>
                                <div className="pf-card-title">Security</div>
                                <div className="pf-card-sub">Use a strong password you don't use elsewhere</div>
                            </div>
                        </div>

                        <form onSubmit={handlePasswordChange} className="pf-card-body">
                            <PasswordField
                                className="mb-3"
                                label="Current password"
                                value={passwordData.current_password}
                                onChange={(e) => setPasswordData({ ...passwordData, current_password: e.target.value })}
                                show={show.current}
                                onToggle={() => setShow((s) => ({ ...s, current: !s.current }))}
                                autoComplete="current-password"
                            />

                            <div className="row g-3 mb-2">
                                <PasswordField
                                    className="col-md-6"
                                    label="New password"
                                    value={passwordData.new_password}
                                    onChange={(e) => setPasswordData({ ...passwordData, new_password: e.target.value })}
                                    show={show.next}
                                    onToggle={() => setShow((s) => ({ ...s, next: !s.next }))}
                                    autoComplete="new-password"
                                />
                                <PasswordField
                                    className="col-md-6"
                                    label="Confirm new"
                                    value={passwordData.confirm_password}
                                    onChange={(e) => setPasswordData({ ...passwordData, confirm_password: e.target.value })}
                                    show={show.confirm}
                                    onToggle={() => setShow((s) => ({ ...s, confirm: !s.confirm }))}
                                    autoComplete="new-password"
                                />
                            </div>

                            {/* Strength + match feedback */}
                            <div className="pf-strength mb-1">
                                {[0, 1, 2, 3].map((i) => (
                                    <span
                                        key={i}
                                        className="pf-strength-seg"
                                        style={{ backgroundColor: i < strength.score ? strength.color : '#e5e9f0' }}
                                    />
                                ))}
                            </div>
                            <div className="d-flex justify-content-between mb-3" style={{ minHeight: '18px' }}>
                                <span className="pf-help" style={{ color: strength.color }}>
                                    {passwordData.new_password ? strength.label : 'Use 8+ characters with letters, numbers and symbols'}
                                </span>
                                {confirmTyped && (
                                    <span className="pf-help" style={{ color: passwordsMatch ? GREEN : RED }}>
                                        <i className={`bi ${passwordsMatch ? 'bi-check-circle-fill' : 'bi-exclamation-circle'} me-1`}></i>
                                        {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                                    </span>
                                )}
                            </div>

                            <button className="pf-btn pf-btn-danger" disabled={!canSubmitPassword}>
                                {passLoading ? (
                                    <span className="spinner-border spinner-border-sm"></span>
                                ) : (
                                    <><i className="bi bi-key"></i> Update password</>
                                )}
                            </button>
                        </form>
                    </div>
                </div>
            </div>

            <style>{`
                .pf-page { 
                    // background-color: #f8f9fa; 
                    min-height: 100%; }

                /* ===== Cards ===== */
                .pf-card {
                    background: #fff; border: 1px solid #eef1f5; border-radius: 18px;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05);
                    overflow: hidden;
                }
                .pf-card-head {
                    display: flex; align-items: center; gap: 12px; padding: 14px 20px; border-bottom: 1px solid #eef1f5;
                }
                .pf-card-body { padding: 20px; }
                .pf-card-title { font-weight: 700; font-size: .95rem; color: ${DARK_TEXT}; line-height: 1.1; }
                .pf-card-sub { font-size: .72rem; color: #94a3b8; margin-top: 2px; }
                .pf-head-icon {
                    width: 36px; height: 36px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_TINT}; color: ${BRAND_BLUE}; font-size: 1.05rem; flex-shrink: 0;
                }
                .pf-head-icon.danger { background: #fde8e6; color: ${RED}; }

                /* ===== Chip ===== */
                .pf-chip {
                    display: inline-flex; align-items: center; gap: 8px;
                    padding: 4px 12px; border-radius: 999px; font-size: .75rem; font-weight: 600;
                    background: ${BRAND_TINT}; color: ${BRAND_NAVY}; border: 1px solid rgba(43,58,103,.15);
                }

                /* ===== Hero ===== */
                .pf-hero {
                    display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap;
                    padding: 18px 22px;
                }
                .pf-hero-id { display: flex; align-items: center; gap: 16px; min-width: 0; }
                .pf-avatar {
                    width: 60px; height: 60px; border-radius: 50%; flex-shrink: 0;
                    display: inline-flex; align-items: center; justify-content: center;
                    background: ${BRAND_NAVY}; color: #fff; font-weight: 700; font-size: 1.2rem; letter-spacing: .02em;
                    box-shadow: 0 0 0 4px ${BRAND_TINT};
                }
                .pf-hero-name { font-weight: 700; font-size: 1.15rem; color: ${DARK_TEXT}; line-height: 1.2; }
                .pf-hero-email { font-size: .8rem; color: #7b8794; margin-top: 2px; }
                .pf-hero-email i { color: #94a3b8; margin-right: 4px; }

                .pf-stats { display: flex; gap: 12px; flex-wrap: wrap; }
                .pf-stat {
                    display: flex; align-items: center; gap: 12px; min-width: 150px;
                    padding: 10px 16px; background: #f8fafc; border: 1px solid #eef1f5; border-radius: 14px;
                }
                .pf-stat-icon {
                    width: 38px; height: 38px; border-radius: 12px; font-size: 1.1rem;
                    display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
                }
                .pf-stat-value { font-size: 1.3rem; font-weight: 700; color: ${DARK_TEXT}; line-height: 1.1; }
                .pf-stat-label { font-size: .7rem; color: #94a3b8; font-weight: 600; margin-top: 1px; }

                /* ===== Form ===== */
                .pf-label {
                    display: block; margin-bottom: 6px; font-size: .68rem; font-weight: 700;
                    letter-spacing: .08em; text-transform: uppercase; color: #94a3b8;
                }
                .pf-input-wrap {
                    position: relative; display: flex; align-items: center; height: 44px; padding: 0 12px; gap: 10px;
                    background: #f8fafc; border: 1.5px solid #e5e9f0; border-radius: 12px;
                    transition: border-color .2s ease, box-shadow .2s ease, background-color .2s ease;
                }
                .pf-input-wrap:focus-within { border-color: ${BRAND_BLUE}; background: #fff; box-shadow: 0 0 0 3px ${BRAND_TINT}; }
                .pf-input-wrap.disabled { background: #f1f3f5; }
                .pf-input-icon { color: #94a3b8; font-size: .95rem; flex-shrink: 0; }
                .pf-input {
                    flex: 1; min-width: 0; border: 0; outline: 0; background: transparent;
                    font-size: .88rem; color: ${DARK_TEXT};
                }
                .pf-input:disabled { color: #7b8794; cursor: not-allowed; }
                .pf-eye, .pf-lock {
                    border: 0; background: transparent; color: #94a3b8; width: 30px; height: 30px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
                }
                .pf-eye:hover { background: #e9edf3; color: ${DARK_TEXT}; }
                .pf-help { font-size: .7rem; color: #94a3b8; margin-top: 6px; }

                /* ===== Strength meter ===== */
                .pf-strength { display: flex; gap: 6px; margin-top: 10px; }
                .pf-strength-seg { flex: 1; height: 4px; border-radius: 4px; transition: background-color .2s ease; }
                .pf-strength + div .pf-help { margin-top: 0; }

                /* ===== Buttons ===== */
                .pf-btn {
                    width: 100%; height: 46px; border: 0; border-radius: 14px; color: #fff;
                    font-weight: 700; font-size: .92rem; letter-spacing: .02em;
                    display: flex; align-items: center; justify-content: center; gap: 8px;
                    box-shadow: 0 6px 14px rgba(16,24,40,.14);
                    transition: transform .1s ease, filter .15s ease, background-color .2s ease;
                }
                .pf-btn-primary { background-color: ${BRAND_NAVY}; }
                .pf-btn-danger { background-color: ${RED}; }
                .pf-btn:hover:not(:disabled) { filter: brightness(1.08); }
                .pf-btn:active:not(:disabled) { transform: scale(.98); }
                .pf-btn:disabled { background-color: #cbd5e1; box-shadow: none; cursor: not-allowed; }

                .skeleton-box {
                    border-radius: 6px;
                    background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%);
                    background-size: 200% 100%;
                    animation: shimmer 1.4s infinite;
                }
                @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                @media (max-width: 767.98px) {
                    .pf-hero { padding: 16px; }
                    .pf-stats { width: 100%; }
                    .pf-stat { flex: 1; min-width: 0; padding: 10px; gap: 8px; }
                    .pf-stat-icon { display: none; }
                    .pf-card-body { padding: 16px; }
                }
            `}</style>
        </div>
    );
};

export default AdminProfile;