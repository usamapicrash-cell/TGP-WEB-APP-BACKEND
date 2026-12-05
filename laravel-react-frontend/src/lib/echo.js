// src/lib/echo.js
// Shared Echo instance (window.Echo). Pehle OrderCommunication `window.Echo` par depend karta tha
// jo kahin set hi nahi hota tha, is liye realtime SMS kabhi nahi aata tha.
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

window.Pusher = Pusher;

export const getEcho = () => {
    if (window.Echo) return window.Echo;
    try {
        window.Echo = new Echo({
            broadcaster: 'pusher',
            key: '355c9972a93b7b6dc813',
            cluster: 'ap2',
            forceTLS: true,
            disableStats: true,
        });
    } catch (e) {
        console.error('Echo init failed:', e);
    }
    return window.Echo || null;
};