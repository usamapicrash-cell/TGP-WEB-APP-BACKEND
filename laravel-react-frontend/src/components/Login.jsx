import { useState, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { setCredentials } from '../store';
import api from '../api/axios';

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    // --- Forgot Password States ---
    const [isForgotMode, setIsForgotMode] = useState(false);
    const [forgotEmail, setForgotEmail] = useState('');
    const [forgotLoading, setForgotLoading] = useState(false);
    const [forgotMessage, setForgotMessage] = useState('');
    const [forgotError, setForgotError] = useState('');
    
    const { isAuthenticated, user } = useSelector((state) => state.auth);
    const dispatch = useDispatch();
    const navigate = useNavigate();

    useEffect(() => {
        document.title = "The Glass People | Login";
        if (isAuthenticated && user) {
            if (user.role.name === 'admin') navigate('/admin/dashboard');
            else if (user.role.name === 'executive') navigate('/executive/dashboard');
            else navigate('/glazier/dashboard');
        }
    }, [isAuthenticated, user, navigate]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            const response = await api.post('/login', { email, password });
            const { user, token } = response.data;
            dispatch(setCredentials({ user, token }));
        } catch (err) {
            setError(err.response?.data?.message || 'Invalid login credentials');
        } finally {
            setLoading(false);
        }
    };

    const handleForgotPassword = async (e) => {
        e.preventDefault();
        setForgotLoading(true);
        setForgotMessage('');
        setForgotError('');

        try {
            const response = await api.post('/password/email', { email: forgotEmail });
            setForgotMessage(response.data.message || 'Password reset link sent to your email.');
            setForgotEmail('');
        } catch (err) {
            setForgotError(err.response?.data?.message || 'Failed to send reset link. Please check the email.');
        } finally {
            setForgotLoading(false);
        }
    };

    const styles = {
        wrapper: { backgroundColor: '#f8f9fa', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' },
        card: { border: 'none', borderRadius: '20px', boxShadow: 'rgb(201 216 231) 0px 4px 20px', width: '100%', maxWidth: '450px' },
        iconCircle: { width: '56px', height: '56px', backgroundColor: '#eff4f9', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' },
        button: { backgroundColor: '#34497e', borderColor: '#34497e', fontWeight: '500', borderRadius: '8px' },
        link: { color: '#4a90e2', textDecoration: 'none', fontSize: '0.85rem', cursor: 'pointer' },
        inputGroup: { borderRadius: '8px', overflow: 'hidden' },
        eyeBtn: { position: 'absolute', right: '15px', top: '50% transform: translateY(-50%)', background: 'transparent', zIndex: 999, border: 'none' }
    };

    return (
        <div style={styles.wrapper}>
            <div className="card" style={styles.card}>
                <div className="card-body p-4">
                    <div style={styles.iconCircle}>
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="#3c5a9a" xmlns="http://www.w3.org/2000/svg">
                            <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/>
                        </svg>
                    </div>

                    <h2 className="text-center fw-bold mb-1 fs-5">
                        {isForgotMode ? 'Reset Password' : 'Welcome Back'}
                    </h2>
                    <p className="text-center text-muted mb-3 fs-15 fw-light">
                        {isForgotMode ? 'Enter your email to receive a reset link' : 'Sign in to The Glass People platform'}
                    </p>
                    
                    {!isForgotMode ? (
                        <>
                            {error && <div className="alert alert-danger py-2 small">{error}</div>}

                            <form onSubmit={handleSubmit}>
                                <div className="mb-3">
                                    <input 
                                        type="email" 
                                        className="form-control form-control-lg bg-light" 
                                        placeholder="Email Address"
                                        style={{ fontSize: '0.95rem', border: '1px solid #dee2e6', borderRadius: '8px' }}
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        required 
                                    />
                                </div>
                                
                                <div className="mb-2 position-relative">
                                    <div className="input-group" style={styles.inputGroup}>
                                        <input 
                                            type={showPassword ? "text" : "password"} 
                                            className="form-control form-control-lg bg-light" 
                                            placeholder="Password"
                                            style={{ fontSize: '0.95rem', border: '1px solid #dee2e6' }}
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            required 
                                        />
                                        <button 
                                            type="button"
                                            onClick={() => setShowPassword(!showPassword)}
                                            className="position-absolute end-0 top-50 translate-middle-y border-0 bg-transparent pe-3"
                                            style={{ zIndex: 10 }}
                                        >
                                            <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'} text-muted`}></i>
                                        </button>
                                    </div>
                                </div>

                                {/* Forgot Password Link neatly aligned to the right */}
                                <div className="d-flex justify-content-end mb-4">
                                    <span 
                                        style={styles.link} 
                                        onClick={() => { 
                                            setIsForgotMode(true); 
                                            setForgotMessage(''); 
                                            setForgotError(''); 
                                        }}
                                    >
                                        Forgot Password?
                                    </span>
                                </div>

                                <button 
                                    type="submit" 
                                    className="btn btn-primary w-100 py-2 mb-3"
                                    style={styles.button}
                                    disabled={loading}
                                >
                                    {loading ? (
                                        <div className="spinner-border spinner-border-sm" role="status">
                                            <span className="visually-hidden">Loading...</span>
                                        </div>
                                    ) : (
                                        'Sign In'
                                    )}
                                </button>
                            </form>
                        </>
                    ) : (
                        <>
                            {forgotMessage && <div className="alert alert-success py-2 small">{forgotMessage}</div>}
                            {forgotError && <div className="alert alert-danger py-2 small">{forgotError}</div>}

                            <form onSubmit={handleForgotPassword}>
                                <div className="mb-4">
                                    <input 
                                        type="email" 
                                        className="form-control form-control-lg bg-light" 
                                        placeholder="Enter your registered email"
                                        style={{ fontSize: '0.95rem', border: '1px solid #dee2e6', borderRadius: '8px' }}
                                        value={forgotEmail}
                                        onChange={(e) => setForgotEmail(e.target.value)}
                                        required 
                                    />
                                </div>

                                <button 
                                    type="submit" 
                                    className="btn btn-primary w-100 py-2 mb-3"
                                    style={styles.button}
                                    disabled={forgotLoading}
                                >
                                    {forgotLoading ? (
                                        <div className="spinner-border spinner-border-sm" role="status">
                                            <span className="visually-hidden">Loading...</span>
                                        </div>
                                    ) : (
                                        'Send Reset Link'
                                    )}
                                </button>

                                <div className="text-center">
                                    <span 
                                        style={styles.link} 
                                        onClick={() => setIsForgotMode(false)}
                                    >
                                        <i className="bi bi-arrow-left me-1"></i> Back to Sign In
                                    </span>
                                </div>
                            </form>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default Login;