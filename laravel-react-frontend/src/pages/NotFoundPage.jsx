import React from 'react';
import { useNavigate } from 'react-router-dom';

const STYLES = `
.tgp-nf {
    min-height: 100vh; display: flex; align-items: center; justify-content: center;
    padding: 24px; background: linear-gradient(160deg, #f4f6fb 0%, #eaeef7 100%);
    font-family: inherit;
}
.tgp-nf-card {
    width: 100%; max-width: 440px; text-align: center; padding: 40px 32px 32px;
    background: #fff; border: 1px solid #e8ecf4; border-radius: 20px;
    box-shadow: 0 20px 50px rgba(43, 58, 103, .10);
}
.tgp-nf-icon {
    width: 64px; height: 64px; margin: 0 auto 18px; border-radius: 18px;
    display: flex; align-items: center; justify-content: center;
    background: #eef1fa; color: #2b3a67; font-size: 1.7rem;
}
.tgp-nf-code {
    margin: 0; font-size: 4.5rem; font-weight: 800; line-height: 1; letter-spacing: -2px;
    background: linear-gradient(135deg, #2b3a67, #4d66b3); -webkit-background-clip: text;
    background-clip: text; color: transparent;
}
.tgp-nf-title { margin: 10px 0 6px; font-size: 1.25rem; font-weight: 700; color: #0f172a; }
.tgp-nf-text { margin: 0 0 24px; font-size: .92rem; color: #64748b; line-height: 1.5; }
.tgp-nf-actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
.tgp-nf-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    padding: 10px 20px; border-radius: 10px; font-size: .9rem; font-weight: 600;
    cursor: pointer; border: 1px solid transparent; font-family: inherit;
    transition: background .15s, transform .05s, box-shadow .15s;
}
.tgp-nf-btn:active { transform: translateY(1px); }
.tgp-nf-btn:focus-visible { outline: 3px solid rgba(43, 58, 103, .25); outline-offset: 2px; }
.tgp-nf-primary { background: #2b3a67; color: #fff; box-shadow: 0 6px 16px rgba(43, 58, 103, .25); }
.tgp-nf-primary:hover { background: #34497e; }
.tgp-nf-ghost { background: #fff; color: #334155; border-color: #e2e8f0; }
.tgp-nf-ghost:hover { background: #f8fafc; }
@media (max-width: 480px) {
    .tgp-nf-card { padding: 32px 20px 24px; border-radius: 16px; }
    .tgp-nf-code { font-size: 3.6rem; }
    .tgp-nf-btn { flex: 1 1 100%; }
}
`;

const NotFoundPage = () => {
    const navigate = useNavigate();

    return (
        <div className="tgp-nf">
            <style>{STYLES}</style>
            <div className="tgp-nf-card" role="main">
                <div className="tgp-nf-icon"><i className="bi bi-compass"></i></div>
                <h1 className="tgp-nf-code">404</h1>
                <h2 className="tgp-nf-title">Page not found</h2>
                <p className="tgp-nf-text">
                    The page you are looking for doesn't exist or may have been moved.
                </p>
                <div className="tgp-nf-actions">
                    <button type="button" className="tgp-nf-btn tgp-nf-ghost" onClick={() => navigate(-1)}>
                        <i className="bi bi-arrow-left"></i> Go back
                    </button>
                    <button type="button" className="tgp-nf-btn tgp-nf-primary" onClick={() => navigate('/')}>
                        <i className="bi bi-house"></i> Back to home
                    </button>
                </div>
            </div>
        </div>
    );
};

export default NotFoundPage;