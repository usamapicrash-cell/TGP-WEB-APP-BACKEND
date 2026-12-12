import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { logOut } from '../../store';
import api from '../../api/axios';
import { notify } from '../../utils/notifier';

const roleText = (role) => {
    if (!role) return 'Glazier';
    if (typeof role === 'string') return role;
    return role.name || 'Glazier';
};

const PasswordInput = ({ id, label, value, onChange, autoComplete }) => {
    const [show, setShow] = useState(false);
    return (
        <div className="gp-field">
            <label htmlFor={id} className="gp-label">{label}</label>
            <div className="gp-input-wrap">
                <i className="bi bi-lock gp-input-icon"></i>
                <input
                    id={id}
                    type={show ? 'text' : 'password'}
                    className="gp-input"
                    value={value}
                    onChange={onChange}
                    autoComplete={autoComplete}
                    required
                />
                <button
                    type="button"
                    className="gp-eye"
                    onClick={() => setShow((s) => !s)}
                    aria-label={show ? 'Hide password' : 'Show password'}
                >
                    <i className={`bi ${show ? 'bi-eye-slash' : 'bi-eye'}`}></i>
                </button>
            </div>
        </div>
    );
};

const GlazierProfile = () => {
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const [pageLoading, setPageLoading] = useState(true);
    const [loading, setLoading] = useState(false);
    const [passLoading, setPassLoading] = useState(false);

    const [profileData, setProfileData] = useState({ name: '', email: '', role: 'Glazier' });
    const [savedName, setSavedName] = useState('');
    const [passwordData, setPasswordData] = useState({ current_password: '', new_password: '', confirm_password: '' });

    useEffect(() => {
        const fetchProfile = async () => {
            try {
                const res = await api.get('/user');
                setProfileData({
                    name: res.data.name || '',
                    email: res.data.email || '',
                    role: roleText(res.data.role),
                });
                setSavedName(res.data.name || '');
            } catch (err) {
                notify.error('Failed to load profile data');
            } finally {
                setPageLoading(false);
            }
        };
        fetchProfile();
    }, []);

    const handleProfileUpdate = async (e) => {
        e.preventDefault();
        const name = profileData.name.trim();
        if (!name) return;
        setLoading(true);
        try {
            await api.put('/user/profile-update', { name });
            setSavedName(name);
            setProfileData((p) => ({ ...p, name }));
            notify.success('Profile updated');
        } catch (err) {
            notify.error(err.response?.data?.message || 'Update failed');
        } finally {
            setLoading(false);
        }
    };

    const newPass = passwordData.new_password;
    const passTooShort = newPass.length > 0 && newPass.length < 8;
    const passMismatch = passwordData.confirm_password.length > 0 && newPass !== passwordData.confirm_password;

    const handlePasswordChange = async (e) => {
        e.preventDefault();
        if (newPass.length < 8) {
            notify.error('New password must be at least 8 characters');
            return;
        }
        if (newPass !== passwordData.confirm_password) {
            notify.error('Passwords do not match');
            return;
        }
        setPassLoading(true);
        try {
            await api.put('/user/password-update', passwordData);
            notify.success('Password updated');
            setPasswordData({ current_password: '', new_password: '', confirm_password: '' });
        } catch (err) {
            notify.error(err.response?.data?.message || 'Failed to update password');
        } finally {
            setPassLoading(false);
        }
    };

    // same logout as the layout: tell the server, clear the store, go to login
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

    const initials = (profileData.name || 'G')
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

    const nameChanged = profileData.name.trim() !== savedName.trim() && profileData.name.trim().length > 0;

    return (
        <div className="gp-page">
            {/* ---------- Profile hero ---------- */}
            <section className="gp-hero">
                <div className="gp-avatar">{pageLoading ? <span className="gp-skel-circle" /> : initials}</div>
                <div className="gp-hero-text">
                    <h2 className="gp-name" title={profileData.name}>{pageLoading ? 'Loading…' : profileData.name || 'Glazier'}</h2>
                    <div className="gp-role"><i className="bi bi-patch-check-fill"></i> {profileData.role}</div>
                    {profileData.email && (
                        <div className="gp-email" title={profileData.email}><i className="bi bi-envelope"></i> {profileData.email}</div>
                    )}
                </div>
            </section>

            <div className="gp-grid">
                {/* ---------- Personal details ---------- */}
                <section className="gp-card">
                    <div className="gp-card-head">
                        <span className="gp-card-icon"><i className="bi bi-person"></i></span>
                        <div>
                            <h3 className="gp-card-title">Personal details</h3>
                            <p className="gp-card-sub">Your name as the team sees it</p>
                        </div>
                    </div>
                    <form onSubmit={handleProfileUpdate}>
                        <div className="gp-field">
                            <label htmlFor="gp-name" className="gp-label">Full name</label>
                            <div className="gp-input-wrap">
                                <i className="bi bi-person gp-input-icon"></i>
                                <input
                                    id="gp-name"
                                    type="text"
                                    className="gp-input"
                                    value={profileData.name}
                                    onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                                    autoComplete="name"
                                    required
                                />
                            </div>
                        </div>
                        <div className="gp-field">
                            <label htmlFor="gp-email" className="gp-label">Email address</label>
                            <div className="gp-input-wrap locked">
                                <i className="bi bi-envelope gp-input-icon"></i>
                                <input id="gp-email" type="email" className="gp-input" value={profileData.email} disabled />
                                <i className="bi bi-lock-fill gp-lock" title="Ask an admin to change your email"></i>
                            </div>
                            <span className="gp-hint">Ask an admin if your email needs to change.</span>
                        </div>
                        <button type="submit" className="gp-btn primary" disabled={loading || !nameChanged}>
                            {loading ? <span className="spinner-border spinner-border-sm"></span> : <><i className="bi bi-check2"></i> Save changes</>}
                        </button>
                    </form>
                </section>

                {/* ---------- Security ---------- */}
                <section className="gp-card">
                    <div className="gp-card-head">
                        <span className="gp-card-icon red"><i className="bi bi-shield-lock"></i></span>
                        <div>
                            <h3 className="gp-card-title">Password</h3>
                            <p className="gp-card-sub">Use at least 8 characters</p>
                        </div>
                    </div>
                    <form onSubmit={handlePasswordChange}>
                        <PasswordInput
                            id="gp-current"
                            label="Current password"
                            value={passwordData.current_password}
                            onChange={(e) => setPasswordData({ ...passwordData, current_password: e.target.value })}
                            autoComplete="current-password"
                        />
                        <PasswordInput
                            id="gp-new"
                            label="New password"
                            value={passwordData.new_password}
                            onChange={(e) => setPasswordData({ ...passwordData, new_password: e.target.value })}
                            autoComplete="new-password"
                        />
                        {passTooShort && <div className="gp-error"><i className="bi bi-exclamation-circle"></i> At least 8 characters</div>}
                        <PasswordInput
                            id="gp-confirm"
                            label="Confirm new password"
                            value={passwordData.confirm_password}
                            onChange={(e) => setPasswordData({ ...passwordData, confirm_password: e.target.value })}
                            autoComplete="new-password"
                        />
                        {passMismatch && <div className="gp-error"><i className="bi bi-exclamation-circle"></i> Passwords do not match</div>}
                        <button type="submit" className="gp-btn outline-danger" disabled={passLoading}>
                            {passLoading ? <span className="spinner-border spinner-border-sm"></span> : <><i className="bi bi-key"></i> Change password</>}
                        </button>
                    </form>
                </section>
            </div>

            {/* ---------- Logout ---------- */}
            <button type="button" onClick={handleLogout} className="gp-logout">
                <span className="gp-logout-icon"><i className="bi bi-box-arrow-right"></i></span>
                <span className="gp-logout-text">
                    <strong>Log out</strong>
                    <small>Sign out of the glazier app on this device</small>
                </span>
                <i className="bi bi-chevron-right gp-logout-arrow"></i>
            </button>

            <style>{`
                .gp-page { --gp-navy: #34497e; --gp-text: #2f3542; --gp-muted: #8a94a6; --gp-border: #eef1f5; color: var(--gp-text); display: flex; flex-direction: column; gap: 16px; }

                /* hero */
                .gp-hero {
                    position: relative; overflow: hidden; display: flex; align-items: center; gap: 16px;
                    padding: 22px 20px; border-radius: 24px; color: #fff;
                    background: linear-gradient(135deg, #2b3d6b 0%, #34497e 50%, #4a64a3 100%);
                    box-shadow: 0 14px 30px rgba(52,73,126,.28);
                }
                .gp-hero::after { content: ''; position: absolute; width: 260px; height: 260px; top: -120px; right: -80px; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,.18), rgba(255,255,255,0) 70%); pointer-events: none; }
                .gp-avatar {
                    position: relative; z-index: 1; width: 76px; height: 76px; border-radius: 22px; flex-shrink: 0;
                    background: #fff; color: var(--gp-navy); font-size: 1.6rem; font-weight: 800;
                    display: flex; align-items: center; justify-content: center;
                    box-shadow: 0 0 0 5px rgba(255,255,255,.18);
                }
                .gp-skel-circle { width: 30px; height: 30px; border-radius: 50%; border: 3px solid #dfe5ee; border-top-color: var(--gp-navy); animation: gpSpin .8s linear infinite; }
                .gp-hero-text { position: relative; z-index: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
                .gp-name { font-size: 1.3rem; font-weight: 800; margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .gp-role { display: inline-flex; align-items: center; gap: 6px; width: fit-content; padding: 3px 10px; border-radius: 999px; background: rgba(255,255,255,.16); font-size: .76rem; font-weight: 600; text-transform: capitalize; }
                .gp-role i { color: #a7f3d0; }
                .gp-email { font-size: .8rem; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                .gp-email i { margin-right: 4px; }

                .gp-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
                @media (min-width: 992px) { .gp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; } }

                .gp-card { background: #fff; border: 1px solid var(--gp-border); border-radius: 22px; padding: 18px; box-shadow: 0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.05); }
                .gp-card-head { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
                .gp-card-icon { width: 40px; height: 40px; border-radius: 12px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; background: rgba(52,73,126,.10); color: var(--gp-navy); }
                .gp-card-icon.red { background: #fdecec; color: #d32f2f; }
                .gp-card-title { font-size: 1rem; font-weight: 700; margin: 0; }
                .gp-card-sub { font-size: .76rem; color: var(--gp-muted); margin: 0; }

                .gp-field { margin-bottom: 12px; }
                .gp-label { display: block; font-size: .76rem; font-weight: 600; color: #5b6575; margin-bottom: 6px; }
                .gp-input-wrap { position: relative; display: flex; align-items: center; height: 46px; border: 1px solid #e5e9f0; border-radius: 12px; background: #f8fafc; transition: border-color .15s ease, box-shadow .15s ease, background-color .15s ease; }
                .gp-input-wrap:focus-within { border-color: var(--gp-navy); background: #fff; box-shadow: 0 0 0 3px rgba(52,73,126,.10); }
                .gp-input-wrap.locked { background: #f1f4f9; }
                .gp-input-icon { position: absolute; left: 14px; color: #9aa3b2; pointer-events: none; }
                .gp-input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; padding: 0 44px 0 40px; font-size: .9rem; color: var(--gp-text); border-radius: 12px; }
                .gp-input:disabled { color: #6b7280; }
                .gp-eye { position: absolute; right: 6px; width: 36px; height: 36px; border: 0; border-radius: 10px; background: transparent; color: #9aa3b2; display: flex; align-items: center; justify-content: center; }
                .gp-eye:hover { background: #eef1f5; color: var(--gp-text); }
                .gp-lock { position: absolute; right: 14px; color: #b6bfcc; font-size: .8rem; }
                .gp-hint { display: block; font-size: .72rem; color: var(--gp-muted); margin-top: 5px; }
                .gp-error { display: flex; align-items: center; gap: 6px; font-size: .74rem; color: #c62828; margin: -6px 0 10px; }

                .gp-btn { width: 100%; height: 48px; margin-top: 6px; border-radius: 13px; font-weight: 700; font-size: .9rem; display: flex; align-items: center; justify-content: center; gap: 8px; transition: filter .15s ease, background-color .15s ease; }
                .gp-btn.primary { border: 0; background: var(--gp-navy); color: #fff; box-shadow: 0 8px 18px rgba(52,73,126,.25); }
                .gp-btn.primary:hover:not(:disabled) { filter: brightness(1.08); }
                .gp-btn.outline-danger { border: 1.5px solid #f2c2c2; background: #fff; color: #c62828; }
                .gp-btn.outline-danger:hover:not(:disabled) { background: #fdecec; }
                .gp-btn:disabled { opacity: .55; box-shadow: none; cursor: not-allowed; }

                .gp-logout {
                    width: 100%; display: flex; align-items: center; gap: 12px; padding: 14px 16px; text-align: left;
                    border: 1px solid var(--gp-border); border-radius: 18px; background: #fff; color: var(--gp-text);
                    box-shadow: 0 1px 2px rgba(16,24,40,.04); transition: background-color .15s ease;
                }
                .gp-logout:hover { background: #fff7f7; }
                .gp-logout-icon { width: 40px; height: 40px; border-radius: 12px; background: #fdecec; color: #d32f2f; display: flex; align-items: center; justify-content: center; font-size: 1.1rem; flex-shrink: 0; }
                .gp-logout-text { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
                .gp-logout-text strong { color: #c62828; font-size: .92rem; }
                .gp-logout-text small { color: var(--gp-muted); font-size: .74rem; }
                .gp-logout-arrow { color: #b6bfcc; }

                @keyframes gpSpin { to { transform: rotate(360deg); } }
                @media (max-width: 400px) {
                    .gp-hero { padding: 18px 16px; gap: 12px; }
                    .gp-avatar { width: 62px; height: 62px; font-size: 1.3rem; border-radius: 18px; }
                    .gp-name { font-size: 1.12rem; }
                }
            `}</style>
        </div>
    );
};

export default GlazierProfile;