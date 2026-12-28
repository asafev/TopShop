// Marker registry: each entry is one load-time reading; add a marker by appending { key, ms, run } here.
const wait = (p, ms) => Promise.race([Promise.resolve(p), new Promise(r => setTimeout(() => r('t'), ms))]);
const VERSION = new URL(import.meta.url).search;

const FACTS_SRC = `(async () => {
  const n = self.navigator, ua = n.userAgentData;
  let gl = '-';
  try {
    const c = new OffscreenCanvas(1, 1).getContext('webgl');
    const d = c && c.getExtension('WEBGL_debug_renderer_info');
    gl = d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : '-';
  } catch (e) { gl = 'x'; }
  let hi = '-';
  try {
    hi = ua ? (await ua.getHighEntropyValues(['platformVersion', 'architecture'])).platformVersion : '-';
  } catch (e) {}
  return [n.hardwareConcurrency, n.deviceMemory, n.userAgent, n.platform, (n.languages || []).join(','),
    Intl.DateTimeFormat().resolvedOptions().timeZone, ua ? ua.platform : '-', hi, gl.slice(0, 60)];
})()`;

function mainFacts() {
    return new Function('return ' + FACTS_SRC)();
}

function dedicated() {
    const blob = new Blob(['(' + 'async () => postMessage(await ' + FACTS_SRC + ')' + ')()'],
        { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    return new Promise((res) => {
        const w = new Worker(url);
        w.onmessage = (e) => { res(e.data); w.terminate(); URL.revokeObjectURL(url); };
        w.onerror = (e) => res('x:' + (e.message || 'error'));
    });
}

function shared() {
    if (!window.SharedWorker) return '-';
    const blob = new Blob(['onconnect = async (c) => c.ports[0].postMessage(await ' + FACTS_SRC + ');'],
        { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    return new Promise((res) => {
        const w = new SharedWorker(url);
        w.port.onmessage = (e) => { res(e.data); URL.revokeObjectURL(url); };
        w.onerror = () => res('x');
    });
}

async function service() {
    if (!navigator.serviceWorker) return '-';
    const scope = new URL('./sw-scope/', import.meta.url).href;
    const reg = await navigator.serviceWorker.register(new URL('./sw-probe.js' + VERSION, import.meta.url), { scope });
    try {
        const sw = reg.installing || reg.waiting || reg.active;
        if (sw.state !== 'activated') {
            await new Promise(r => sw.addEventListener('statechange', () => sw.state === 'activated' && r()));
        }
        const ch = new MessageChannel();
        const got = new Promise(r => { ch.port1.onmessage = (e) => r(e.data); });
        sw.postMessage('facts', [ch.port2]);
        return await got;
    } finally { reg.unregister(); }
}

function frame() {
    const f = document.createElement('iframe');
    f.style.display = 'none';
    document.body.appendChild(f);
    try { return f.contentWindow.Function('return ' + FACTS_SRC)(); } finally { setTimeout(() => f.remove(), 3000); }
}

const LABELS = ['cores', 'mem', 'ua', 'platform', 'langs', 'tz', 'uaPlatform', 'platformVersion', 'gl'];

async function realms() {
    const main = await mainFacts();
    const out = { main: main.slice(0, 2).concat(main.slice(5)) };
    const others = { dw: dedicated, sw: shared, svc: service, ifr: frame };
    const diffs = [];
    for (const [k, f] of Object.entries(others)) {
        let v;
        try { v = await wait(f(), 4000); } catch (e) { v = 'x:' + e.name; }
        if (!Array.isArray(v)) { out[k] = v; continue; }
        const d = LABELS.filter((l, i) => String(v[i]) !== String(main[i])).map(l => l + '=' + v[LABELS.indexOf(l)]);
        out[k] = d.length ? d : 'same';
        diffs.push(...d.map(x => k + ':' + x));
    }
    out.diffs = diffs.length;
    return out;
}

// V8 sizes the heap from the same RAM read as deviceMemory: deviceMemory >= 16 means >= 12 GB, so a 4096+96 MiB heap.
async function memoryTruth() {
    const pm = performance.memory, dm = navigator.deviceMemory;
    const lim = pm ? pm.jsHeapSizeLimit : -1;
    const g = Object.getOwnPropertyDescriptor(Navigator.prototype, 'deviceMemory');
    const native = g && g.get ? /\[native code\]/.test(Function.prototype.toString.call(g.get)) : 'none';
    const own = Object.getOwnPropertyNames(navigator).length;
    let bits = '-';
    try { bits = (await navigator.userAgentData.getHighEntropyValues(['bitness'])).bitness; } catch (e) {}
    const exact = lim > 0 && lim % 1000000 !== 0;
    const impliedMiB = lim > 0 ? Math.round(lim / 1048576) - 96 : -1;
    return { lim, dm, bits, exact, impliedOldMiB: impliedMiB, contradiction: bits === '64' && dm >= 16 && lim > 0
        && lim < 4395630592, getterNative: native, navOwn: own };
}

function floodFresh() {
    const f = document.createElement('iframe');
    f.style.display = 'none';
    document.body.appendChild(f);
    try {
        const h = f.contentWindow.history;
        let n = 0;
        for (let i = 1; i <= 260; i++) {
            h.replaceState({ fp: i }, '');
            if (h.state && h.state.fp === i) n = i;
        }
        return n;
    } catch (e) { return 'x:' + e.name; } finally { f.remove(); }
}

async function gpuMedia() {
    const out = {};
    try {
        const a = navigator.gpu ? await navigator.gpu.requestAdapter() : undefined;
        out.adapter = a === undefined ? '-' : a === null ? 'null'
            : [a.info ? a.info.vendor + '/' + a.info.architecture : '?', a.isFallbackAdapter];
    } catch (e) { out.adapter = 'x:' + e.name; }
    try {
        const c = { codec: 'avc1.42E01E', codedWidth: 1920, codedHeight: 1080,
            hardwareAcceleration: 'prefer-hardware' };
        out.hwDec = window.VideoDecoder ? (await VideoDecoder.isConfigSupported(c)).supported : '-';
        const e = { codec: 'avc1.42E01E', width: 1280, height: 720, hardwareAcceleration: 'prefer-hardware' };
        out.hwEnc = window.VideoEncoder ? (await VideoEncoder.isConfigSupported(e)).supported : '-';
    } catch (x) { out.hw = 'x:' + x.name; }
    try {
        const d = await navigator.mediaDevices.enumerateDevices();
        out.devices = d.map(x => x.kind[5] + (x.deviceId ? 'i' : '')).join('');
    } catch (e) { out.devices = 'x:' + e.name; }
    try {
        const ac = new AudioContext();
        out.audio = [ac.sampleRate, ac.baseLatency, ac.destination.maxChannelCount, ac.sinkId === '' ? 'default' : '?'];
        ac.close();
    } catch (e) { out.audio = 'x:' + e.name; }
    out.screen = [screen.isExtended, matchMedia('(dynamic-range: high)').matches,
        matchMedia('(prefers-reduced-motion: reduce)').matches, matchMedia('(forced-colors: active)').matches];
    return out;
}

function vmTruth() {
    let gl = 'none';
    try {
        const c = new OffscreenCanvas(1, 1).getContext('webgl');
        const d = c && c.getExtension('WEBGL_debug_renderer_info');
        gl = d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : c ? 'masked' : 'none';
    } catch (e) { gl = 'x:' + e.name; }
    const soft = /SwiftShader|Basic Render|llvmpipe|softpipe/i.test(gl) ? 'soft'
        : /none|masked|^x:/.test(gl) ? gl : 'hw';
    const hc = navigator.hardwareConcurrency, dm = navigator.deviceMemory;
    return { soft, hc, dm, bigNoGpu: soft === 'soft' && (hc >= 12 || dm >= 16) };
}

// An imported cookie jar (Grok's Chrome cookie import) brings cookies but not localStorage, so their ages split.
function bornStamps() {
    const now = Date.now();
    const ck = (document.cookie.match(/(?:^|; )ap_born=(\d+)/) || [])[1];
    let ls = null;
    try { ls = localStorage.getItem('ap_born'); } catch (e) { ls = 'x'; }
    const age = (v) => v && /^\d+$/.test(v) ? Math.round((now - +v) / 3600000) : null;
    if (!ck) document.cookie = 'ap_born=' + now + '; max-age=31536000; path=/; SameSite=Lax; Secure';
    try { if (!ls) localStorage.setItem('ap_born', String(now)); } catch (e) {}
    return { cookieH: age(ck), localH: age(ls), split: !!ck && !ls };
}

const DEPTH_SRC = `(() => {
    let n = 0;
    const f = () => { n++; f(); };
    try { f(); } catch (e) { return n; }
    return -1;
})()`;
const DEPTH3_SRC = `(() => {
    let n = 0;
    function f(a, b, c) { n++; return f(a + 1, b, c) + 1; }
    try { f(0, 1, 2); } catch (e) { return n; }
    return -1;
})()`;

// A fresh realm entered from a timer gives an exact depth, fixed by the build and --stack-size, not by RAM.
function freshDepth(src) {
    return new Promise(r => setTimeout(() => {
        const f = document.createElement('iframe');
        f.style.display = 'none';
        document.body.appendChild(f);
        try { r(new f.contentWindow.Function('return ' + src)()); } catch (e) { r('x:' + e.name); }
        f.remove();
    }, 0));
}

async function stackDepth() {
    const arrow = [await freshDepth(DEPTH_SRC), await freshDepth(DEPTH_SRC)];
    const args3 = await freshDepth(DEPTH3_SRC);
    const inWorker = async (src) => {
        try {
            const u = URL.createObjectURL(new Blob(['postMessage(' + src + ')'], { type: 'text/javascript' }));
            const w = new Worker(u);
            const v = await wait(new Promise(r => { w.onmessage = e => r(e.data); w.onerror = () => r('err'); }), 3000);
            w.terminate();
            URL.revokeObjectURL(u);
            return v;
        } catch (e) { return 'x:' + e.name; }
    };
    const worker = await inWorker(DEPTH_SRC);
    const wArgs3 = await inWorker(DEPTH3_SRC);
    // Same function, two threads: stock Chrome gives the worker less stack than the page; Grok's box gives it more.
    const ratio = typeof wArgs3 === 'number' && args3 > 0 ? Math.round(wArgs3 / args3 * 100) / 100 : '-';
    return { arrow, args3, worker, wArgs3, ratio, workerDeeper: ratio > 1, limit: Error.stackTraceLimit };
}

// The offer lists what the build can code and the host candidates show the box's interfaces; no STUN, no prompt.
async function sdpOffer() {
    if (!window.RTCPeerConnection) return '-';
    const pc = new RTCPeerConnection({ iceServers: [] });
    try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
        pc.addTransceiver('video', { direction: 'recvonly' });
        const cands = [];
        pc.onicecandidate = e => { if (e.candidate) cands.push(e.candidate.candidate); };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        const done = new Promise(r => {
            pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r();
        });
        await wait(done, 2500);
        const lines = offer.sdp.split('\r\n');
        const sections = offer.sdp.split('\r\nm=').slice(1);
        const names = (sec) => [...new Set(sec.split('\r\n').filter(l => l.startsWith('a=rtpmap:'))
            .map(l => l.split(' ')[1].split('/')[0]))];
        const codecs = lines.filter(l => l.startsWith('a=rtpmap:')).map(l => l.split(' ')[1].split('/')[0]);
        const video = names(sections.find(x => x.startsWith('video')) || '');
        const audio = names(sections.find(x => x.startsWith('audio')) || '');
        const h264 = lines.filter(l => /profile-level-id=/.test(l)).map(l => l.match(/profile-level-id=(\w+)/)[1]);
        const kinds = cands.map(c => {
            const a = c.split(' ');
            const ip = a[4] || '';
            return (a[2] || '?')[0] + (ip.endsWith('.local') ? 'm' : ip.includes(':') ? '6' : '4') + (a[7] || '?')[0];
        });
        return { n: codecs.length, video: video.join(','), audio: audio.join(','),
            h264: [...new Set(h264)].join(','), ext: lines.filter(l => l.startsWith('a=extmap:')).length,
            cand: kinds.join(' '),
            hash: fnv(codecs.join('|') + '#' + h264.join('|')) };
    } catch (e) { return 'x:' + e.name; } finally { pc.close(); }
}

async function clientHints() {
    const d = navigator.userAgentData;
    if (!d) return '-';
    let v = {};
    try {
        v = await d.getHighEntropyValues(['fullVersionList', 'model', 'wow64', 'formFactors', 'architecture',
            'bitness', 'platformVersion']);
    } catch (e) { return 'x:' + e.name; }
    const major = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1];
    const brands = d.brands.map(b => b.brand + '/' + b.version).join(',');
    const full = (v.fullVersionList || []).map(b => b.brand + '/' + b.version).join(',');
    const chMajor = ((v.fullVersionList || []).find(b => /Chrome|Chromium/.test(b.brand)) || {}).version;
    return { brands, full, arch: v.architecture + v.bitness, wow64: v.wow64, ff: (v.formFactors || []).join('+'),
        model: v.model, pv: v.platformVersion, uaMismatch: !!(major && chMajor && chMajor.split('.')[0] !== major) };
}

// The limits and extensions come from the real backend; the persona rewrites only the renderer string.
function glBackend() {
    const c = document.createElement('canvas').getContext('webgl');
    if (!c) return 'none';
    const d = c.getExtension('WEBGL_debug_renderer_info');
    const ren = d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'masked';
    const p = (k) => c.getParameter(c[k]);
    const lim = [p('MAX_VERTEX_UNIFORM_VECTORS'), p('MAX_FRAGMENT_UNIFORM_VECTORS'), p('MAX_VARYING_VECTORS'),
        p('MAX_TEXTURE_SIZE'), p('MAX_RENDERBUFFER_SIZE'), [...p('ALIASED_POINT_SIZE_RANGE')].join('-'),
        [...p('ALIASED_LINE_WIDTH_RANGE')].join('-'), p('MAX_VERTEX_ATTRIBS'), p('MAX_COMBINED_TEXTURE_IMAGE_UNITS')];
    const ext = c.getSupportedExtensions() || [];
    const shown = ren.replace(/^ANGLE \(/, '').slice(0, 26);
    return { lim: lim.join(','), ext: ext.length, extHash: fnv(ext.join(',')), shown };
}

// A missing font falls back to the generic, so it is installed if it moves the width off any generic.
function osFonts() {
    const list = ['Segoe UI', 'Segoe UI Variable Text', 'Segoe Print', 'Segoe Script', 'MV Boli', 'Segoe UI Emoji',
        'Marlett', 'Calibri', 'Cambria', 'Consolas', 'Candara', 'Gabriola', 'Bahnschrift', 'Ink Free', 'Sitka Text',
        'Nirmala UI', 'Ebrima', 'Yu Gothic', 'Malgun Gothic', 'Microsoft YaHei', 'Arial', 'Times New Roman',
        'Courier New', 'DejaVu Sans', 'Liberation Sans', 'Noto Sans', 'Ubuntu', 'Cantarell', 'Helvetica Neue', 'Menlo'];
    const ctx = document.createElement('canvas').getContext('2d');
    const w = (f) => { ctx.font = '40px ' + f; return ctx.measureText('mmmmmlli1WQ@#').width; };
    const base = ['monospace', 'serif', 'sans-serif'].map(g => [g, w(g)]);
    const has = list.filter(f => base.some(([g, v]) => w(`"${f}", ${g}`) !== v));
    return { n: has.length, missing: list.filter(f => !has.includes(f)).join('|'), hash: fnv(has.join('|')) };
}

// Holds 3.5 GB blocks until a commit fails: RAM plus page file, which no persona layer rewrites.
// Opt-in: it can push a small VM into paging for minutes.
function commitCeiling() {
    if (!/[?&]mem=1/.test(location.search)) return 'off (add &mem=1)';
    const held = [];
    let err = 'none';
    try {
        while (held.length < 4) held.push(new WebAssembly.Memory({ initial: 57344 }));
    } catch (e) { err = e.name; }
    const gb = held.length * 3.5;
    held.length = 0;
    const dm = navigator.deviceMemory;
    return { gb, err, dm, contradiction: dm >= 16 && gb < 10.5 };
}

// How the product launched and shows its browser: bars, focus and window geometry are set by the box, not a page.
function windowShape() {
    const bars = ['locationbar', 'menubar', 'personalbar', 'scrollbars', 'statusbar', 'toolbar']
        .map(b => (window[b] && window[b].visible ? 1 : 0)).join('');
    const modes = ['browser', 'standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay', 'picture-in-picture']
        .filter(m => matchMedia('(display-mode: ' + m + ')').matches).join('|');
    const s = screen;
    return {
        bars, modes, focus: document.hasFocus(), vis: document.visibilityState, hist: history.length,
        opener: !!window.opener, ref: document.referrer ? 'y' : 'n', name: window.name ? 'y' : 'n',
        scr: [s.width, s.height, s.availWidth, s.availHeight, s.availLeft, s.availTop, s.colorDepth].join(','),
        win: [outerWidth, outerHeight, innerWidth, innerHeight, screenX, screenY, devicePixelRatio].join(','),
        chromeUi: [outerWidth - innerWidth, outerHeight - innerHeight].join(','),
    };
}

function fnv(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(16);
}

const { VENDOR_MARKERS } = await import('./vendorProbes.js' + VERSION);
const { BOX_MARKERS } = await import('./boxProbes.js' + VERSION);

export const MARKERS = [
    { key: 'realms', ms: 15000, run: realms },
    { key: 'memt', ms: 1500, run: memoryTruth },
    { key: 'flood2', ms: 1500, run: floodFresh },
    { key: 'gpum', ms: 5000, run: gpuMedia },
    { key: 'vmt', ms: 1500, run: vmTruth },
    { key: 'born', ms: 500, run: bornStamps },
    { key: 'stk', ms: 6000, run: stackDepth },
    { key: 'sdp', ms: 4000, run: sdpOffer },
    { key: 'uach', ms: 1500, run: clientHints },
    { key: 'glb', ms: 1500, run: glBackend },
    { key: 'osf', ms: 1500, run: osFonts },
    { key: 'memc', ms: 4000, run: commitCeiling },
    { key: 'win', ms: 500, run: windowShape },
    ...VENDOR_MARKERS,
    ...BOX_MARKERS,
];
