const wait = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r('timeout'), ms))]);

const LIE_TARGETS = [
    'Navigator.hardwareConcurrency', 'Navigator.deviceMemory', 'Navigator.userAgent', 'Navigator.platform',
    'Navigator.languages', 'Navigator.webdriver', 'Navigator.plugins', 'Navigator.maxTouchPoints',
    'Navigator.userAgentData', 'Screen.width', 'Screen.height', 'Screen.availHeight', 'Screen.colorDepth',
    'Performance.memory', 'WebGLRenderingContext.getParameter', 'WebGL2RenderingContext.getParameter',
    'HTMLCanvasElement.toDataURL', 'CanvasRenderingContext2D.getImageData', 'CanvasRenderingContext2D.measureText',
    'OffscreenCanvas.convertToBlob', 'AudioBuffer.getChannelData', 'AnalyserNode.getFloatFrequencyData',
    'Element.getBoundingClientRect', 'Element.getClientRects', 'Date.getTimezoneOffset',
    'NavigatorUAData.getHighEntropyValues', 'Permissions.query', 'MediaDevices.enumerateDevices',
    'SpeechSynthesis.getVoices', 'HTMLElement.offsetWidth', 'Document.hasFocus',
];

// Shared with the worker through toString, so it may only use its arguments and globals.
function lieChecks(fn, proto, isGetter, otherToString) {
    const bad = [];
    const t = (name, f) => { try { if (f()) bad.push(name); } catch (e) { bad.push(name + '!'); } };
    const throwsType = f => { try { f(); return false; } catch (e) { return e instanceof TypeError; } };
    t('names', () => Object.getOwnPropertyNames(fn).sort().join() !== 'length,name');
    t('proto', () => 'prototype' in fn);
    t('new', () => !throwsType(() => new fn()));
    t('ext', () => !throwsType(() => { class X extends fn {} return X; }));
    t('call', () => fn !== Function.prototype.toString && !throwsType(() => {
        const r = isGetter ? fn.call(proto) : fn.apply(proto);
        if (r && typeof r.then === 'function') { r.catch(() => {}); throw new TypeError('async'); }
    }));
    t('args', () => !throwsType(() => fn.arguments));
    t('str', () => !/^function (get |set )?[\w$]*\(\) \{\s*\[native code\]\s*\}$/
        .test(Function.prototype.toString.call(fn)));
    if (otherToString) t('xstr', () => !/\[native code\]/.test(otherToString.call(fn)));
    t('frame', () => {
        try { Object.create(fn).toString(); return true; } catch (e) {
            return !/at Function\.toString /.test(String(e.stack).split('\n')[1] || '');
        }
    });
    t('cycle', () => {
        const p = Object.getPrototypeOf(fn);
        try { Object.setPrototypeOf(fn, Object.create(fn)).toString(); return true; } catch (e) {
            return !/Cyclic __proto__/.test(e.message);
        } finally { Object.setPrototypeOf(fn, p); }
    });
    t('def', () => {
        Object.defineProperty(fn, '', { configurable: true });
        return !Reflect.deleteProperty(fn, '');
    });
    return bad;
}

function resolve(path, root) {
    const [cls, prop] = path.split('.');
    const C = root[cls];
    if (!C || !C.prototype) return null;
    const d = Object.getOwnPropertyDescriptor(C.prototype, prop);
    if (!d) return { missing: true };
    return { fn: d.get || d.value, proto: C.prototype, isGetter: !!d.get };
}

function workerLies() {
    const targets = ['WorkerNavigator.hardwareConcurrency', 'WorkerNavigator.deviceMemory',
        'WorkerNavigator.userAgent', 'WorkerNavigator.platform', 'WorkerNavigator.languages',
        'OffscreenCanvasRenderingContext2D.getImageData', 'Function.toString'];
    const src = lieChecks.toString() + resolve.toString() + `
        const out = [];
        for (const p of ${JSON.stringify(targets)}) {
            const r = resolve(p, self);
            if (!r || r.missing || typeof r.fn !== 'function') continue;
            const bad = lieChecks(r.fn, r.proto, r.isGetter, null);
            if (bad.length) out.push(p + ':' + bad.join('/'));
        }
        postMessage(out);`;
    return new Promise(res => {
        try {
            const u = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
            const w = new Worker(u);
            w.onmessage = e => { res(e.data); w.terminate(); URL.revokeObjectURL(u); };
            w.onerror = () => res('err');
        } catch (e) { res('x:' + e.name); }
    });
}

async function lies() {
    const f = document.createElement('iframe');
    f.style.display = 'none';
    document.body.appendChild(f);
    const otherToString = f.contentWindow.Function.prototype.toString;
    const out = [];
    let checked = 0;
    for (const p of LIE_TARGETS) {
        const r = resolve(p, window);
        if (!r || r.missing || typeof r.fn !== 'function') continue;
        checked++;
        const bad = lieChecks(r.fn, r.proto, r.isGetter, otherToString);
        if (bad.length) out.push(p + ':' + bad.join('/'));
    }
    const own = [Object.getOwnPropertyNames(navigator).length, Object.getOwnPropertyNames(screen).length];
    let webdriverRead = 'throws';
    try { webdriverRead = String(Navigator.prototype.webdriver); } catch (e) {}
    const freshKeys = new Set(Object.getOwnPropertyNames(f.contentWindow));
    const litter = Object.getOwnPropertyNames(window).filter(n => !freshKeys.has(n) && !/^\d+$/.test(n));
    f.remove();
    const worker = await wait(workerLies(), 3000);
    return { checked, n: out.length, lies: out, worker, own: own.join(','), webdriverRead,
        litter: litter.length + ':' + litter.slice(0, 12).join(',') };
}

// x86 produces the negative default NaN, ARM the positive one: the CPU behind a rewritten architecture hint.
async function cpuArch() {
    const f = new Float32Array(1);
    f[0] = Infinity;
    f[0] -= f[0];
    const b = new Uint8Array(f.buffer)[3];
    const cpu = b === 255 ? 'x86' : b === 127 ? 'arm' : String(b);
    let ua = '-';
    try { ua = (await navigator.userAgentData.getHighEntropyValues(['architecture'])).architecture; } catch (e) {}
    return { nanByte: b, cpu, ua, mismatch: ua !== '-' && ua !== '' && ua !== cpu };
}

function featureHoles() {
    const n = navigator, w = window;
    const has = {
        share: 'share' in n, canShare: 'canShare' in n, contentIndex: 'ContentIndex' in w,
        contacts: 'ContactsManager' in w, downlinkMax: !!(w.NetworkInformation && 'downlinkMax' in
            NetworkInformation.prototype), eyeDropper: 'EyeDropper' in w, hid: 'hid' in n, serial: 'serial' in n,
        usb: 'usb' in n, bluetooth: 'bluetooth' in n, badge: 'setAppBadge' in n, barcode: 'BarcodeDetector' in w,
        screens: 'getScreenDetails' in w, idle: 'IdleDetector' in w, docPip: 'documentPictureInPicture' in w,
        wco: 'windowControlsOverlay' in n, vkb: 'virtualKeyboard' in n, ink: 'ink' in n,
        scheduling: 'scheduling' in n, xr: 'xr' in n, presentation: 'presentation' in n,
    };
    const el = document.createElement('div');
    el.style.backgroundColor = 'ActiveText';
    document.body.appendChild(el);
    const activeText = getComputedStyle(el).backgroundColor;
    el.remove();
    let uaPlatform = '-';
    try { uaPlatform = n.userAgentData.platform; } catch (e) {}
    const off = Object.keys(has).filter(k => !has[k]);
    return { off: off.join(','), activeText, uaPlatformEmpty: uaPlatform === '' };
}

// The OS's own UI fonts, read through CSS system keywords: a spoofed platform keeps the host's fonts.
function systemFonts() {
    const kinds = ['caption', 'icon', 'menu', 'message-box', 'small-caption', 'status-bar'];
    const el = document.createElement('div');
    document.body.appendChild(el);
    const out = {};
    for (const k of kinds) {
        el.style.font = k;
        const s = getComputedStyle(el);
        out[k] = s.fontFamily + ' ' + s.fontSize;
    }
    el.remove();
    return [...new Set(Object.values(out))].join(' | ');
}

function screenVsMedia() {
    const s = screen;
    return {
        w: matchMedia('(device-width: ' + s.width + 'px)').matches,
        h: matchMedia('(device-height: ' + s.height + 'px)').matches,
        dpr: matchMedia('(resolution: ' + devicePixelRatio + 'dppx)').matches,
    };
}

async function noise() {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const x = c.getContext('2d', { willReadFrequently: true });
    const img = x.createImageData(8, 8);
    for (let i = 0; i < img.data.length; i++) img.data[i] = i % 4 === 3 ? 255 : (i * 37 + 11) % 256;
    x.putImageData(img, 0, 0);
    const back = x.getImageData(0, 0, 8, 8).data;
    const roundTrip = back.every((v, i) => v === img.data[i]);
    x.font = '7px serif';
    x.fillText('Wq', 0, 7);
    const a = x.getImageData(0, 0, 8, 8).data.join(), b = x.getImageData(0, 0, 8, 8).data.join();
    x.clearRect(0, 0, 8, 8);
    const cleared = Math.max(...x.getImageData(0, 0, 8, 8).data) === 0;
    const m = x.measureText('');
    const mInt = ['actualBoundingBoxAscent', 'actualBoundingBoxDescent', 'actualBoundingBoxLeft',
        'actualBoundingBoxRight', 'fontBoundingBoxAscent', 'fontBoundingBoxDescent']
        .every(k => typeof m[k] !== 'number' || Number.isInteger(m[k]));
    let audio = '-';
    try {
        const ctx = new OfflineAudioContext(1, 128, 44100);
        const an = ctx.createAnalyser();
        const arr = new Float32Array(an.frequencyBinCount);
        an.getFloatFrequencyData(arr);
        const buf = ctx.createBuffer(1, 64, 44100);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < 64; i++) ch[i] = Math.sin(i / 3);
        const copy = new Float32Array(64);
        buf.copyFromChannel(copy, 0);
        audio = [new Set(arr).size === 1 && arr[0] === -Infinity, copy.every((v, i) => v === ch[i])].join(',');
    } catch (e) { audio = 'x:' + e.name; }
    const d1 = document.createElement('div'), d2 = document.createElement('div');
    for (const d of [d1, d2]) {
        d.style.cssText = 'position:absolute;left:-999px;top:0;width:33.3px;height:7.7px;transform:rotate(7deg)';
        document.body.appendChild(d);
    }
    const r1 = d1.getBoundingClientRect(), r2 = d2.getBoundingClientRect();
    const rect = Math.abs(r1.right - r1.left - r1.width) < 1e-9 && r1.width === r2.width && r1.height === r2.height;
    d1.remove();
    d2.remove();
    return { roundTrip, stable: a === b, cleared, mInt, audio, rect };
}

async function webGpu() {
    if (!navigator.gpu) return 'none';
    const a = await wait(navigator.gpu.requestAdapter(), 2500);
    if (!a || a === 'timeout') return String(a);
    const i = a.info || {};
    return { fallback: a.isFallbackAdapter === true || i.isFallbackAdapter === true, vendor: i.vendor,
        arch: i.architecture, device: i.device, desc: (i.description || '').slice(0, 40), feats: a.features.size };
}

function engine() {
    let fixed = -1;
    try { (-1).toFixed(-1); } catch (e) { fixed = e.message.length; }
    return { fixed, evalLen: eval.toString().length, capture: typeof Error.captureStackTrace };
}

async function quotaTwice() {
    let a = '-', b = '-';
    try { a = (await navigator.storage.estimate()).quota; } catch (e) {}
    const wts = navigator.webkitTemporaryStorage;
    if (wts) b = await wait(new Promise(r => wts.queryUsageAndQuota((u, q) => r(q), () => r('err'))), 1500);
    return { estimate: a, webkit: b, same: b === '-' || a === b };
}

// Inspector attached to a worker (Playwright and Puppeteer auto-attach) serialises the logged error's stack.
function workerInspector() {
    const src = `let hit = 0; const e = new Error();
        Object.defineProperty(e, 'stack', { get() { hit++; return ''; } });
        console.debug(e); setTimeout(() => postMessage(hit), 50);`;
    return new Promise(res => {
        try {
            const u = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
            const w = new Worker(u);
            w.onmessage = e => { res(e.data); w.terminate(); URL.revokeObjectURL(u); };
            w.onerror = () => res('err');
        } catch (e) { res('x:' + e.name); }
    });
}

const AUTOMATION_STACK = new RegExp(['pptr:', '__puppeteer_evaluation_script__', 'UtilityScript', '__playwright',
    'getNodeForIndex', 'waitForStableDom', 'injectedScript', 'chrome-extension://', 'ElementHandle', 'evaluateHandle',
    'callFunction \\(<anonymous', 'evaluateJavascriptFunction', 'pollForNode', 'at <anonymous>:\\d+:\\d+']
    .join('|').replace(/\//g, '\\/'));

// Agents that read the page through scripts call these from their own evaluated code; the stack names it.
async function readTraps() {
    const hits = new Set();
    let calls = 0;
    const restore = [];
    const hook = (obj, name) => {
        const orig = obj[name];
        if (typeof orig !== 'function') return;
        obj[name] = function (...args) {
            calls++;
            const s = new Error().stack || '';
            if (AUTOMATION_STACK.test(s)) hits.add(name + '@' + (s.match(AUTOMATION_STACK) || [''])[0]);
            return orig.apply(this, args);
        };
        restore.push(() => { obj[name] = orig; });
    };
    hook(Document.prototype, 'querySelectorAll');
    hook(Element.prototype, 'querySelectorAll');
    hook(Document.prototype, 'evaluate');
    hook(Document.prototype, 'createTreeWalker');
    hook(Document.prototype, 'elementFromPoint');
    hook(window, 'getComputedStyle');
    hook(Document.prototype, 'getElementById');
    hook(Document.prototype, 'getElementsByTagName');
    hook(Storage.prototype, 'getItem');
    if (window.XMLSerializer) hook(XMLSerializer.prototype, 'serializeToString');
    await new Promise(r => setTimeout(r, 4000));
    restore.forEach(f => f());
    const res = performance.getEntriesByType('resource').some(r => /pptr:|__playwright/.test(r.name));
    const inspector = await wait(workerInspector(), 1500);
    return { calls, hits: [...hits].join(',') || 'none', resources: res, inspector };
}

// DataDome's variant: an attached console listener reads the logged error's stack, which runs the iframe's hook.
function consoleLeak() {
    const f = document.createElement('iframe');
    f.style.display = 'none';
    document.body.appendChild(f);
    const w = f.contentWindow, mark = 'atm-leak';
    let hit = 0;
    for (const m of ['debug', 'log', 'table']) {
        const prev = w.Error.prepareStackTrace;
        w.Error.prepareStackTrace = () => mark;
        const e = new w.Error();
        try { w.console[m](e); } catch (x) {}
        w.Error.prepareStackTrace = prev;
        try { if (e.stack === mark) hit++; } catch (x) {}
    }
    const cdc = String(w.RegExp['$&'] || '');
    f.remove();
    return { hit, cdc: /[a-z]{3}_[a-z]{22}_(Array|Symbol|Promise)/i.test(cdc) };
}

const AGENT_GLOBALS = ['__pwInitScripts', '__playwright__binding__', '__playwright__binding__controller__',
    '__pwWebSocketDispatch', '__playwright_builtins__', '__playwright_snapshot_streamer', '__stagehandV3__',
    'objectToInspect', 'wptagentGetInteractivePeriods', 'fSCInitialize', '$xwalk_asyncScriptInfo', 'cefQuery',
    'RunPerfTest', '_cordovaNative', '__SIGMA__', '__cursorDialogConfig', '__manusOriginalPostMessage',
    '__FELLOU_TAB_ID__', 'FELLOU_PARTITION', 'globalDomDepthMap', 'globalOneTimeIncrementElements',
    'GlobalSkyvernFrameIndex', '__REACT_DEVTOOLS_GLOBAL_HOOK__', 'setImmediate', 'process', 'global', 'Buffer'];

// Each value below is fixed by how the box built and launched Chrome, not by a page or a user preference.
async function vendorExtra() {
    const out = {};
    out.globals = AGENT_GLOBALS.filter(n => n in window).join(',') || 'none';
    out.anonFns = Object.getOwnPropertyNames(window).filter(n => {
        try { const v = window[n]; return typeof v === 'function' && v.name === '' && 'prototype' in v; }
        catch (e) { return false; }
    }).slice(0, 8).join(',') || 'none';
    const tail = Object.getOwnPropertyNames(window).slice(-300);
    out.cdcKeys = tail.filter(n => /(Array|Symbol|Promise)$/.test(n) && n.length > 20).length;
    let clone = '';
    try { postMessage(navigator.plugins, '*'); clone = 'no-throw'; } catch (e) { clone = e.message; }
    out.pluginClone = clone === "Failed to execute 'postMessage' on 'Window': PluginArray object could not be cloned."
        ? 'native' : clone.slice(0, 60);
    out.pluginWrap = navigator.plugins.item(859523698994125) === null;
    const sx = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'screenX');
    out.screenXPatched = !!(sx && sx.get && /clientX/.test(Function.prototype.toString.call(sx.get)));
    const f = document.createElement('iframe');
    f.style.display = 'none';
    document.body.appendChild(f);
    out.frameView = f.contentWindow === f.contentDocument.defaultView;
    const cw = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    out.frameGetterNative = /\[native code\]/.test(f.contentWindow.Function.prototype.toString.call(cw.get));
    f.remove();
    out.eol = new Blob(['\n'], { endings: 'native' }).size;
    const sb = document.createElement('div');
    sb.style.cssText = 'all:unset;position:absolute;left:-999px;width:60px;height:60px;overflow:scroll';
    document.body.appendChild(sb);
    out.scrollbar = sb.offsetWidth - sb.clientWidth;
    const c = document.createElement('div');
    document.body.appendChild(c);
    out.sysColors = ['VisitedText', 'HighlightText', 'Highlight', 'ButtonFace', 'Canvas', 'AccentColor']
        .map(k => { c.style.color = k; return getComputedStyle(c).color.replace(/rgba?\(|\)| /g, ''); }).join('|');
    c.id = 'pplx-agent-0_0-overlay-stop-button';
    const cs = getComputedStyle(c);
    out.comet = /FK Grotesk/.test(cs.fontFamily) || cs.zIndex === '2147483647';
    out.arc = getComputedStyle(document.documentElement).getPropertyValue('--arc-palette-title') !== '';
    c.remove();
    sb.remove();
    out.cpuPerf = 'cpuPerformance' in navigator ? navigator.cpuPerformance : '-';
    try { out.bt = navigator.bluetooth ? await wait(navigator.bluetooth.getAvailability(), 800) : '-'; }
    catch (e) { out.bt = 'x:' + e.name; }
    out.agentPing = await new Promise(res => {
        const h = e => { if (e.data && e.data.type === '__agentActionResult__') { res('answered'); } };
        addEventListener('message', h);
        postMessage({ type: '__agentAction__', action: 'ping' }, '*');
        setTimeout(() => { removeEventListener('message', h); res('silent'); }, 300);
    });
    return out;
}

export const VENDOR_MARKERS = [
    { key: 'lies', ms: 5000, run: lies },
    { key: 'arch', ms: 1000, run: cpuArch },
    { key: 'holes', ms: 500, run: featureHoles },
    { key: 'sysf', ms: 500, run: systemFonts },
    { key: 'scrmq', ms: 300, run: screenVsMedia },
    { key: 'noise', ms: 1500, run: noise },
    { key: 'wgpu', ms: 3000, run: webGpu },
    { key: 'eng', ms: 300, run: engine },
    { key: 'quo2', ms: 2000, run: quotaTwice },
    { key: 'cdp2', ms: 1000, run: consoleLeak },
    { key: 'vx', ms: 2500, run: vendorExtra },
    { key: 'traps', ms: 6000, run: readTraps },
];
