// Installable app: registers the service worker (sw.js, offline play) and reports installs
// and launches from the home screen to analytics.
(function () {
    const track = (name, params) => { if (typeof gtag === 'function') gtag('event', name, params || {}); };

    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Service worker not registered:', error));
        });
    }

    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (standalone && !sessionStorage.getItem('quindici.pwaLaunch')) {
        sessionStorage.setItem('quindici.pwaLaunch', '1');
        track('pwa_launch', { page: location.pathname });
    }
    window.addEventListener('appinstalled', () => track('pwa_installed', { page: location.pathname }));
})();
