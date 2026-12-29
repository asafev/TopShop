// Service-worker realm for the marker registry: answers one message with the navigator facts seen here.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', async (e) => {
    if (e.data === 'hdr') {
        let h;
        try {
            h = (await (await fetch('https://httpbin.org/headers', { cache: 'no-store', credentials: 'omit' }))
                .json()).headers;
        } catch (x) { h = 'x:' + x.name; }
        e.ports[0].postMessage(h);
        return;
    }
    const n = self.navigator, ua = n.userAgentData;
    let gl = '-';
    try {
        const c = new OffscreenCanvas(1, 1).getContext('webgl');
        const d = c && c.getExtension('WEBGL_debug_renderer_info');
        gl = d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : '-';
    } catch (x) { gl = 'x'; }
    let hi = '-';
    try { hi = ua ? (await ua.getHighEntropyValues(['platformVersion'])).platformVersion : '-'; } catch (x) { hi = 'x'; }
    e.ports[0].postMessage([n.hardwareConcurrency, n.deviceMemory, n.userAgent, n.platform,
        (n.languages || []).join(','), Intl.DateTimeFormat().resolvedOptions().timeZone, ua ? ua.platform : '-', hi,
        gl.slice(0, 60)]);
});
