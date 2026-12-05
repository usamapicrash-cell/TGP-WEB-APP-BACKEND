import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../api/axios';

const ResetPassword = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();

    const [email, setEmail] = useState('');
    const [token, setToken] = useState('');
    const [password, setPassword] = useState('');
    const [passwordConfirmation, setPasswordConfirmation] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        document.title = "The Glass People | Reset Password";
        const emailParam = searchParams.get('email');
        const tokenParam = searchParams.get('token');

        if (emailParam) setEmail(emailParam);
        if (tokenParam) setToken(tokenParam);
    }, [searchParams]);

    const handleResetPassword = async (e) => {
        e.preventDefault();
        if (password !== passwordConfirmation) {
            setError('Passwords do not match');
            return;
        }

        setLoading(true);
        setError('');
        setMessage('');

        try {
            const response = await api.post('/password/reset', {
                email,
                token,
                password,
                password_confirmation: passwordConfirmation
            });

            setMessage(response.data.message || 'Password has been reset successfully!');
            setTimeout(() => {
                navigate('/login');
            }, 3000);
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to reset password. Link might be expired.');
        } finally {
            setLoading(false);
        }
    };

    const styles = {
        wrapper: { backgroundColor: '#f8f9fa', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' },
        card: { border: 'none', borderRadius: '20px', boxShadow: 'rgb(201 216 231) 0px 4px 20px', width: '100%', maxWidth: '450px' },
        iconCircle: { width: '56px', height: '56px', backgroundColor: '#eff4f9', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' },
        button: { backgroundColor: '#34497e', borderColor: '#34497e', fontWeight: '500', borderRadius: '8px' },
        inputGroup: { borderRadius: '8px', overflow: 'hidden' }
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

                    <h2 className="text-center fw-bold mb-1 fs-5">Set New Password</h2>
                    <p className="text-center text-muted mb-3 fs-15 fw-light">Please enter your new password below</p>

                    {message && <div className="alert alert-success py-2 small">{message}</div>}
                    {error && <div className="alert alert-danger py-2 small">{error}</div>}

                    <form onSubmit={handleResetPassword}>
                        <div className="mb-3">
                            <input 
                                type="email" 
                                className="form-control form-control-lg bg-light" 
                                value={email} 
                                readOnly 
                                style={{ fontSize: '0.95rem', border: '1px solid #dee2e6', borderRadius: '8px' }}
                            />
                        </div>

                        <div className="mb-3 position-relative">
                            <div className="input-group" style={styles.inputGroup}>
                                <input 
                                    type={showPassword ? "text" : "password"} 
                                    className="form-control form-control-lg bg-light" 
                                    placeholder="New Password"
                                    style={{ fontSize: '0.95rem', border: '1px solid #dee2e6' }}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required 
                                />
                            </div>
                        </div>

                        <div className="mb-4 position-relative">
                            <div className="input-group" style={styles.inputGroup}>
                                <input 
                                    type={showPassword ? "text" : "password"} 
                                    className="form-control form-control-lg bg-light" 
                                    placeholder="Confirm New Password"
                                    style={{ fontSize: '0.95rem', border: '1px solid #dee2e6' }}
                                    value={passwordConfirmation}
                                    onChange={(e) => setPasswordConfirmation(e.target.value)}
                                    required 
                                />
                            </div>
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
                                'Reset Password'
                            )}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
};

export default ResetPassword;