// Launch-flag and policy tells: values a stock, user-run Chrome never shows unless its launcher or admin changed them.
const wait = (p, ms) => Promise.race([Promise.resolve(p), new Promise(r => setTimeout(() => r('t'), ms))]);
const fnv = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(16);
};
const tryv = (f) => { try { return f(); } catch (e) { return 'x:' + e.name; } };

const PERMS = ['geolocation', 'notifications', 'camera', 'microphone', 'clipboard-read', 'clipboard-write', 'midi',
    'background-sync', 'background-fetch', 'periodic-background-sync', 'persistent-storage', 'push', 'local-fonts',
    'window-management', 'storage-access', 'top-level-storage-access', 'idle-detection', 'screen-wake-lock',
    'accelerometer', 'gyroscope', 'magnetometer', 'ambient-light-sensor', 'payment-handler', 'display-capture', 'nfc',
    'speaker-selection', 'captured-surface-control', 'keyboard-lock', 'pointer-lock', 'system-wake-lock',
    'web-app-installation', 'local-network-access', 'local-network', 'loopback-network', 'fullscreen',
    'automatic-fullscreen', 'web-printing', 'smart-card', 'handwriting-recognition'];

async function permissions() {
    const out = {};
    await Promise.all(PERMS.map(async (name) => {
        try {
            const s = await wait(navigator.permissions.query(name === 'push'
                ? { name, userVisibleOnly: true } : { name }), 1500);
            out[name] = s === 't' ? 't' : s.state[0];
        } catch (e) { out[name] = '-'; }
    }));
    return PERMS.map(n => n.replace(/-/g, '').slice(0, 10) + ':' + out[n]).join(' ');
}

// Blink drops history updates past 200 per 10 s unless the launcher passed --disable-ipc-flooding-protection.
function historyFlood() {
    const keep = history.state;
    let last = -1;
    for (let i = 0; i < 260; i++) {
        try { history.replaceState({ fp: i }, ''); } catch (e) { return 'throws@' + i + ':' + e.name; }
    }
    last = history.state && history.state.fp;
    try { history.replaceState(keep, ''); } catch (e) { /* budget spent */ }
    return last;
}

function scrollbar() {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:-999px;width:100px;height:100px;overflow:scroll';
    document.body.appendChild(d);
    const w = [d.offsetWidth - d.clientWidth, d.offsetHeight - d.clientHeight];
    d.remove();
    return w.join('x');
}

async function autoplay() {
    const p = navigator.getAutoplayPolicy
        ? [tryv(() => navigator.getAutoplayPolicy('mediaelement')),
            tryv(() => navigator.getAutoplayPolicy('audiocontext'))]
        : '-';
    let state = '-';
    try {
        const ac = new AudioContext();
        state = ac.state;
        await wait(ac.close(), 500);
    } catch (e) { state = 'x:' + e.name; }
    return [p, state];
}

async function crossOrigin() {
    const r = await wait(fetch('https://example.com/', { cache: 'no-store', credentials: 'omit' })
        .then(x => 'READABLE:' + x.status, e => e.name), 3000);
    return r;
}

async function sandbox() {
    let topics = '-';
    if (document.browsingTopics) {
        topics = await wait(document.browsingTopics()
            .then(t => 'ok:' + t.length, e => e.name + ':' + e.message.slice(0, 60)), 2000);
    }
    const fp = document.featurePolicy;
    const feats = fp ? fp.allowedFeatures().sort() : [];
    const apis = ['sharedStorage', 'Fence', 'HTMLFencedFrameElement', 'attributionReporting']
        .map(k => (k in window ? 1 : 0)).join('')
        + (navigator.runAdAuction ? 1 : 0) + (navigator.joinAdInterestGroup ? 1 : 0);
    return { topics, apis, feats: [feats.length, fnv(feats.join(','))] };
}

async function ai() {
    const names = ['LanguageModel', 'Summarizer', 'Translator', 'LanguageDetector', 'Writer', 'Rewriter',
        'Proofreader'];
    const out = [];
    for (const n of names) {
        const c = window[n];
        if (!c || !c.availability) { out.push(n.slice(0, 4) + ':-'); continue; }
        const opts = n === 'Translator' ? { sourceLanguage: 'en', targetLanguage: 'es' } : {};
        const v = await wait(c.availability(opts).then(x => x, e => 'x:' + e.name), 1500);
        out.push(n.slice(0, 4) + ':' + v);
    }
    return out.join(' ');
}

async function storage() {
    const out = {};
    try {
        const e = await wait(navigator.storage.estimate(), 1500);
        out.quota = e.quota; out.usage = e.usage; out.details = Object.keys(e.usageDetails || {}).join(',');
        out.persisted = await wait(navigator.storage.persisted(), 1000);
    } catch (x) { out.err = x.name; }
    if (navigator.webkitTemporaryStorage) {
        out.wk = await wait(new Promise(res => navigator.webkitTemporaryStorage.queryUsageAndQuota(
            (u, q) => res(q), e => res('x:' + e.name))), 1500);
    }
    out.buckets = navigator.storageBuckets ? 1 : 0;
    return out;
}

const MEDIA = ['prefers-reduced-motion: reduce', 'prefers-reduced-transparency: reduce', 'prefers-contrast: more',
    'prefers-contrast: less', 'forced-colors: active', 'inverted-colors: inverted', 'prefers-color-scheme: dark',
    'pointer: fine', 'pointer: coarse', 'pointer: none', 'any-pointer: none', 'hover: hover', 'any-hover: none',
    'color-gamut: p3', 'dynamic-range: high', 'update: fast', 'scripting: enabled', 'display-mode: browser',
    'display-mode: standalone', 'display-mode: fullscreen', 'display-mode: minimal-ui',
    'display-mode: picture-in-picture',
    'prefers-reduced-data: reduce', 'monochrome'];

async function globalsPrint() {
    const { CTORS_159 } = await import(new URL('./ctorBaseline.js' + new URL(import.meta.url).search, import.meta.url).href);
    const names = Object.getOwnPropertyNames(window);
    const ctors = names.filter(n => /^[A-Z]/.test(n)).sort();
    const base = new Set(CTORS_159), have = new Set(ctors);
    return [names.length, ctors.length, fnv(ctors.join(',')),
        'missing:' + CTORS_159.filter(n => !have.has(n)).join(','),
        'extra:' + ctors.filter(n => !base.has(n)).join(',')];
}

function protocols() {
    const set = {};
    for (const e of performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation'))) {
        const k = e.nextHopProtocol || '(none)';
        set[k] = (set[k] || 0) + 1;
    }
    return set;
}

function voicesLocal() {
    return new Promise((res) => {
        const read = () => speechSynthesis.getVoices();
        let v = read();
        if (v.length) return res(v);
        speechSynthesis.addEventListener('voiceschanged', () => res(read()), { once: true });
        setTimeout(() => res(read()), 1500);
    }).then(v => [v.length, v.filter(x => x.localService).map(x => x.name.replace('Microsoft ', '').slice(0, 24)),
        v.filter(x => x.default).map(x => x.name.slice(0, 30))]);
}

export async function collectFlags() {
    const out = {};
    const run = async (k, f, ms) => { try { out[k] = await wait(f(), ms); } catch (e) { out[k] = 'x:' + e.name; } };
    await run('autoplay', autoplay, 1500);
    await run('perm', permissions, 2500);
    await run('flood', async () => historyFlood(), 1000);
    await run('scroll', async () => scrollbar(), 500);
    await run('xo', crossOrigin, 3500);
    await run('psb', sandbox, 2500);
    await run('ai', ai, 6000);
    await run('st', storage, 3000);
    await run('vo', voicesLocal, 2000);
    out.v8 = [typeof window.gc, tryv(() => { new Function('return %IsSmi(1)'); return 'natives'; }),
        tryv(() => performance.memory.jsHeapSizeLimit), navigator.deviceMemory];
    out.mq = MEDIA.filter(q => matchMedia('(' + q + ')').matches).join('|');
    out.glob = await globalsPrint();
    out.proto = protocols();
    const ua = navigator.userAgentData;
    out.ua = [ua ? ua.brands.map(b => b.brand).join('/') : '-', Object.keys(window.chrome || {}).join(','),
        navigator.pdfViewerEnabled, navigator.plugins.length, navigator.cookieEnabled, navigator.doNotTrack,
        navigator.globalPrivacyControl, crossOriginIsolated, window.originAgentCluster,
        Intl.DateTimeFormat().resolvedOptions().locale, screen.isExtended,
        screen.orientation && screen.orientation.type, devicePixelRatio];
    if (ua && ua.getHighEntropyValues) {
        out.uah = await wait(ua.getHighEntropyValues(['formFactors', 'wow64', 'bitness', 'architecture', 'model'])
            .then(h => [h.formFactors, h.wow64, h.bitness, h.architecture, h.model]), 1000);
    }
    return out;
}
