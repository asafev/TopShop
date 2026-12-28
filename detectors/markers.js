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
  try { hi = ua ? (await ua.getHighEntropyValues(['platformVersion', 'architecture'])).platformVersion : '-'; } catch (e) {}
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

export const MARKERS = [
    { key: 'realms', ms: 15000, run: realms },
];
