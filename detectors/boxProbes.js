// Checks derived from reading an agent box's own browser tooling: canvas edge noise and worker navigator.
const A = [0, 0, 0];
const B = [200, 120, 40];
const MID = [100, 60, 20];

function paintColumns(ctx, w, h) {
    const cols = [A, MID, B];
    for (let x = 0; x < w; x += 1) {
        const c = cols[x % 3];
        ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        ctx.fillRect(x, 0, 1, h);
    }
}

function diffColumns(data, w, h) {
    const cols = [A, MID, B];
    let changed = 0, lsbOnly = true, midOnly = true, first = '';
    for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
            const c = cols[x % 3], i = (y * w + x) * 4;
            let off = false;
            for (let k = 0; k < 3; k += 1) {
                const d = Math.abs(data[i + k] - c[k]);
                if (d) {
                    off = true;
                    if (d > 1) lsbOnly = false;
                }
            }
            if (!off) continue;
            changed += 1;
            if (x % 3 !== 1) midOnly = false;
            if (!first) first = `${x},${y}`;
        }
    }
    return { changed, lsbOnly, midOnly, first };
}

const W = 240, H = 60;

function pageEdge() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    paintColumns(ctx, W, H);
    const r = diffColumns(ctx.getImageData(0, 0, W, H).data, W, H);
    const again = diffColumns(ctx.getImageData(0, 0, W, H).data, W, H).changed;
    return { ...r, again };
}

function offscreenEdge() {
    if (typeof OffscreenCanvas === 'undefined') return 'none';
    const ctx = new OffscreenCanvas(W, H).getContext('2d');
    paintColumns(ctx, W, H);
    return diffColumns(ctx.getImageData(0, 0, W, H).data, W, H).changed;
}

function workerSide() {
    const src = `const A=${JSON.stringify(A)},B=${JSON.stringify(B)},MID=${JSON.stringify(MID)},W=${W},H=${H};` +
        paintColumns.toString() + diffColumns.toString() +
        `let edge='none';try{const ctx=new OffscreenCanvas(W,H).getContext('2d');paintColumns(ctx,W,H);` +
        `edge=diffColumns(ctx.getImageData(0,0,W,H).data,W,H).changed}catch(e){edge='err'}` +
        `postMessage({edge,hc:navigator.hardwareConcurrency,dm:navigator.deviceMemory,` +
        `plat:navigator.platform,ua:navigator.userAgent,` +
        `uap:navigator.userAgentData&&navigator.userAgentData.platform})`;
    return new Promise((resolve) => {
        let w;
        try {
            w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        } catch (e) {
            resolve('blocked');
            return;
        }
        const t = setTimeout(() => { w.terminate(); resolve('timeout'); }, 2500);
        w.onmessage = (e) => { clearTimeout(t); w.terminate(); resolve(e.data); };
        w.onerror = () => { clearTimeout(t); resolve('error'); };
    });
}

function dataUrlEdge() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    paintColumns(ctx, W, H);
    const url = c.toDataURL();
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const o = new OffscreenCanvas(W, H).getContext('2d');
            o.drawImage(img, 0, 0);
            const b = new OffscreenCanvas(W, H).getContext('2d');
            paintColumns(b, W, H);
            const x = o.getImageData(0, 0, W, H).data, y = b.getImageData(0, 0, W, H).data;
            let n = 0;
            for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) n += 1;
            resolve(n);
        };
        img.onerror = () => resolve('err');
        img.src = url;
    });
}

async function edgeNoise() {
    const page = pageEdge();
    const off = offscreenEdge();
    const [worker, viaUrl] = await Promise.all([workerSide(), dataUrlEdge()]);
    const wEdge = typeof worker === 'object' ? worker.edge : worker;
    return {
        page, off, worker: wEdge, viaUrl,
        wrapped: page.changed > 0 && page.midOnly && page.lsbOnly,
        nav: typeof worker === 'object' ? {
            hcPage: navigator.hardwareConcurrency, hcWorker: worker.hc,
            dmPage: navigator.deviceMemory, dmWorker: worker.dm,
            platPage: navigator.platform, platWorker: worker.plat,
            uaSame: worker.ua === navigator.userAgent,
            uapPage: navigator.userAgentData && navigator.userAgentData.platform, uapWorker: worker.uap,
        } : worker,
    };
}

// The box's device-screen override goes to page targets only; an out-of-process frame may show the real display.
const SCREEN_JS = 'var s=screen,w=s.width,h=s.height;parent.postMessage({fscr:K,s:[w,h,s.availWidth,s.availHeight,' +
    's.availLeft,s.availTop,s.colorDepth,devicePixelRatio],mq:[matchMedia("(device-width: "+w+"px)").matches,' +
    'matchMedia("(device-height: "+h+"px)").matches],ow:[outerWidth,outerHeight,screenX,screenY],' +
    'nav:[navigator.platform,navigator.userAgent,navigator.userAgentData&&navigator.userAgentData.platform,' +
    'navigator.hardwareConcurrency,navigator.deviceMemory,navigator.languages.join("|"),' +
    'Intl.DateTimeFormat().resolvedOptions().timeZone]},"*")';

function screenRow(win) {
    const s = win.screen, w = s.width, h = s.height;
    return {
        s: [w, h, s.availWidth, s.availHeight, s.availLeft, s.availTop, s.colorDepth, win.devicePixelRatio],
        mq: [win.matchMedia(`(device-width: ${w}px)`).matches, win.matchMedia(`(device-height: ${h}px)`).matches],
        ow: [win.outerWidth, win.outerHeight, win.screenX, win.screenY],
    };
}

// Control for S07: a page-only CDP UA override still reached these frames in Chromium 148 (workers kept real values).
function navRow() {
    const n = navigator;
    return [n.platform, n.userAgent, n.userAgentData && n.userAgentData.platform, n.hardwareConcurrency,
        n.deviceMemory, n.languages.join('|'), Intl.DateTimeFormat().resolvedOptions().timeZone];
}
const NAV_KEYS = ['plat', 'ua', 'uap', 'hc', 'dm', 'langs', 'tz'];

function frameKinds() {
    const doc = (k) => `<!doctype html><script>var K=${JSON.stringify(k)};${SCREEN_JS}<\/script>`;
    return [
        { k: 'sbx', attrs: { sandbox: 'allow-scripts', srcdoc: doc('sbx') } },
        { k: 'data', attrs: { src: 'data:text/html,' + encodeURIComponent(doc('data')) } },
        { k: 'blob', attrs: { src: URL.createObjectURL(new Blob([doc('blob')], { type: 'text/html' })) } },
        { k: 'sdoc', attrs: { srcdoc: doc('sdoc') } },
    ];
}

async function frameScreen() {
    const top = screenRow(window);
    const topNav = navRow();
    const kinds = frameKinds();
    const got = {};
    const done = new Promise((resolve) => {
        const on = (e) => {
            if (!e.data || typeof e.data.fscr !== 'string') return;
            got[e.data.fscr] = { s: e.data.s, mq: e.data.mq, ow: e.data.ow, nav: e.data.nav };
            if (Object.keys(got).length === kinds.length) resolve();
        };
        window.addEventListener('message', on);
        setTimeout(resolve, 4000);
    });
    const made = kinds.map(({ attrs }) => {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:absolute;left:-60px;top:0;width:40px;height:40px;border:0';
        for (const [a, v] of Object.entries(attrs)) f.setAttribute(a, v);
        document.body.appendChild(f);
        return f;
    });
    await done;
    made.forEach(f => f.remove());
    const split = [], navSplit = [];
    for (const { k } of kinds) {
        const r = got[k];
        if (!r) { got[k] = 'none'; continue; }
        // userAgentData and deviceMemory are secure-context only: a data: frame reads them as undefined.
        (r.nav || []).forEach((v, i) => {
            if (v !== topNav[i] && v !== undefined && v !== null) navSplit.push(k + ':' + NAV_KEYS[i] + '=' + v);
        });
        delete r.nav;
        if (r.s[0] !== top.s[0] || r.s[1] !== top.s[1]) split.push(k + ':' + r.s[0] + 'x' + r.s[1]);
        else if (String(r.s) !== String(top.s)) split.push(k + ':avail ' + r.s.slice(2, 6).join(','));
    }
    return { top, topNav, ...got, split: split.length ? split : 'same', navSplit: navSplit.length ? navSplit : 'same' };
}

const HDR_URL = 'https://httpbin.org/headers';
const HDR_JS = `fetch("${HDR_URL}",{cache:"no-store",credentials:"omit"}).then(r=>r.json()).then(j=>j.headers)` +
    '.catch(e=>"x:"+e.name)';

function hdrPick(h) {
    if (typeof h !== 'object' || !h) return h;
    return [h['User-Agent'], h['Sec-Ch-Ua-Platform'] || '-', h['Sec-Ch-Ua'] || '-', h['Accept-Language'] || '-'];
}

function hdrDedicated() {
    const src = `${HDR_JS}.then(h=>postMessage(h))`;
    return new Promise((resolve) => {
        const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        w.onmessage = (e) => { w.terminate(); resolve(e.data); };
        w.onerror = () => resolve('error');
    });
}

function hdrShared() {
    if (!window.SharedWorker) return '-';
    const src = `onconnect=(c)=>${HDR_JS}.then(h=>c.ports[0].postMessage(h))`;
    return new Promise((resolve) => {
        const w = new SharedWorker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        w.port.onmessage = (e) => resolve(e.data);
        w.onerror = () => resolve('error');
    });
}

async function hdrService() {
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
        sw.postMessage('hdr', [ch.port2]);
        return await got;
    } finally { reg.unregister(); }
}

const wait = (p, ms) => Promise.race([Promise.resolve(p), new Promise(r => setTimeout(() => r('t'), ms))]);
const VERSION = new URL(import.meta.url).search;

async function realmHeaders() {
    const page = hdrPick(await wait(new Function('return ' + HDR_JS)(), 3500));
    const out = { page };
    const diffs = [];
    const names = ['ua', 'chPlat', 'chUa', 'al'];
    for (const [k, f] of [['dw', hdrDedicated], ['shw', hdrShared], ['svc', hdrService]]) {
        let v;
        try { v = hdrPick(await wait(f(), 5000)); } catch (e) { v = 'x:' + e.name; }
        if (!Array.isArray(v) || !Array.isArray(page)) { out[k] = v; continue; }
        // Chrome's own workers send no Sec-CH-UA hints, so only a differing value counts.
        const d = names.map((l, i) => (v[i] !== page[i] && v[i] !== '-' ? l + '=' + v[i] : null)).filter(Boolean);
        out[k] = d.length ? d : 'same';
        diffs.push(...d.map(x => k + ':' + x.split('=')[0]));
    }
    out.diffs = diffs.length ? diffs : 'same';
    return out;
}

// box-audio.sh: a quarter of boxes run 44.1 kHz (machine id), the rest 48 kHz; one null sink, one null source.
async function sound() {
    const out = {};
    try {
        const ac = new AudioContext();
        out.ctx = [ac.sampleRate, ac.baseLatency, ac.outputLatency, ac.destination.maxChannelCount,
            ac.destination.channelCount, ac.state, typeof ac.sinkId === 'string' ? ac.sinkId || 'default' : '-'];
        ac.close();
    } catch (e) { out.ctx = 'x:' + e.name; }
    try {
        const d = await navigator.mediaDevices.enumerateDevices();
        const n = { audioinput: 0, audiooutput: 0, videoinput: 0 };
        d.forEach(x => { n[x.kind] = (n[x.kind] || 0) + 1; });
        out.dev = [n.audioinput, n.audiooutput, n.videoinput, d.some(x => x.deviceId) ? 'ids' : 'noids',
            d.some(x => x.label) ? 'labels' : 'nolabels', d.map(x => x.groupId ? 'g' : '-').join('')];
    } catch (e) { out.dev = 'x:' + e.name; }
    try {
        const p = await navigator.permissions.query({ name: 'microphone' });
        out.mic = p.state;
    } catch (e) { out.mic = 'x:' + e.name; }
    out.sc = Object.keys(navigator.mediaDevices.getSupportedConstraints()).length;
    out.voices = window.speechSynthesis ? speechSynthesis.getVoices().length : '-';
    return out;
}

// A sandboxed frame is out of process; a page-only screen override reaches it late (Chrome 159 mirror, 12-31):
// it loads with the real display, then a screen 'change' fires as the emulated screen arrives. Stock: no change.
function frameScreenTimeline() {
    const src = '<!doctype html><script>var s=screen,n=0,a=[s.width,s.height,s.availWidth,s.availHeight];' +
        'try{s.addEventListener("change",function(){n++})}catch(e){}' +
        'setTimeout(function(){parent.postMessage({fst:1,a:a,z:[s.width,s.height,s.availWidth,s.availHeight],n:n},"*")},' +
        '2500)<\/script>';
    return new Promise((res) => {
        const f = document.createElement('iframe');
        f.setAttribute('sandbox', 'allow-scripts');
        f.style.cssText = 'position:absolute;left:-60px;top:0;width:40px;height:40px;border:0';
        const on = (e) => {
            if (e.source !== f.contentWindow || !e.data || e.data.fst !== 1) return;
            window.removeEventListener('message', on);
            f.remove();
            const d = e.data, top = [screen.width, screen.height, screen.availWidth, screen.availHeight];
            res({ first: d.a.join('x'), last: d.z.join('x'), top: top.join('x'), change: d.n,
                verdict: d.n || d.a.join() !== d.z.join() || d.a.join() !== top.join() ? 'late-screen' : 'same' });
        };
        window.addEventListener('message', on);
        f.srcdoc = src;
        document.body.appendChild(f);
    });
}

export const BOX_MARKERS = [
    { key: 'edge', ms: 4000, run: edgeNoise },
    { key: 'fscr', ms: 5000, run: frameScreen },
    { key: 'rhdr', ms: 20000, run: realmHeaders },
    { key: 'snd', ms: 3000, run: sound },
    { key: 'fscrt', ms: 3500, run: frameScreenTimeline },
];
