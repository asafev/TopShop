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

export const MARKERS = [
    { key: 'realms', ms: 15000, run: realms },
    { key: 'memt', ms: 1500, run: memoryTruth },
    { key: 'flood2', ms: 1500, run: floodFresh },
    { key: 'gpum', ms: 5000, run: gpuMedia },
    { key: 'vmt', ms: 1500, run: vmTruth },
    { key: 'born', ms: 500, run: bornStamps },
];
