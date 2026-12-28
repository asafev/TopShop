// Persona witnesses (record key `cross`): the same facts through realms and subsystems a device persona may miss.
const _wait = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r('t'), ms))]);
const _ms = t => Math.round(performance.now() - t);

function fnv(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
}
function fnvBytes(a) {
    let h = 0x811c9dc5;
    for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
}

const WIN_FONTS = ['Segoe UI', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Segoe Fluent Icons', 'Segoe MDL2 Assets',
    'Calibri', 'Cambria', 'Consolas', 'Bahnschrift', 'Ink Free', 'Gadugi', 'Malgun Gothic', 'Microsoft YaHei',
    'Yu Gothic', 'Sitka Text', 'Candara', 'Franklin Gothic Medium', 'Marlett', 'Leelawadee UI', 'Nirmala UI',
    'Javanese Text', 'MV Boli', 'Ebrima', 'Segoe Print', 'Segoe Script', 'Constantia', 'Corbel'];
const LINUX_FONTS = ['DejaVu Sans', 'DejaVu Serif', 'DejaVu Sans Mono', 'Liberation Sans', 'Liberation Serif',
    'Liberation Mono', 'Noto Sans', 'Noto Serif', 'Noto Color Emoji', 'Noto Sans CJK SC', 'Ubuntu', 'Cantarell',
    'FreeSans', 'FreeSerif', 'Nimbus Sans', 'Nimbus Roman', 'Droid Sans', 'Bitstream Vera Sans', 'Carlito', 'Caladea',
    'Arimo', 'Tinos', 'Cousine', 'Lato', 'Open Sans', 'Roboto', 'Source Code Pro', 'Hack', 'WenQuanYi Micro Hei'];
const MAC_FONTS = ['Helvetica Neue', 'Menlo', 'Monaco', 'Apple Color Emoji', 'SF Pro', 'Geneva', 'Lucida Grande'];
const TEXT = 'The quick brown fox 0123456789 WMIiw';

const NAV_JS =
    'const n=navigator,u=n.userAgentData;' +
    'const hev=u?u.getHighEntropyValues(["platformVersion","architecture","bitness","model","wow64","formFactors"])' +
    ':Promise.resolve({});';
const WORKER_JS = NAV_JS +
    'let fonts="-";try{const c=new OffscreenCanvas(10,10).getContext("2d"),T="' + TEXT + '";' +
    'const w=f=>{c.font=f;return c.measureText(T).width};const b=["monospace","serif","sans-serif"].map(x=>[x,w("20px "+x)]);' +
    'const has=f=>b.some(([x,bw])=>w("20px \\""+f+"\\","+x)!==bw);' +
    'fonts=[' + JSON.stringify(WIN_FONTS.slice(0, 8)) + '.filter(has),' + JSON.stringify(LINUX_FONTS.slice(0, 10)) +
    '.filter(has),w("20px sans-serif"),w("20px system-ui")]}catch(e){fonts="x"}' +
    'let gl="-";try{const g=new OffscreenCanvas(1,1).getContext("webgl"),d=g.getExtension("WEBGL_debug_renderer_info");' +
    'gl=[g.getParameter(d.UNMASKED_VENDOR_WEBGL),g.getParameter(d.UNMASKED_RENDERER_WEBGL)]}catch(e){gl="x"}' +
    'const gp=n.gpu?n.gpu.requestAdapter().then(a=>a?[a.info.vendor,a.info.architecture,a.isFallbackAdapter]:"none")' +
    '.catch(()=>"x"):Promise.resolve("-");' +
    'Promise.all([hev,gp]).then(([h,g])=>postMessage({nav:[n.userAgent,n.platform,u?u.platform:"-",h.platformVersion,' +
    'h.architecture,h.bitness,n.hardwareConcurrency,n.deviceMemory],lang:[n.language,n.languages.join(",")],' +
    'tz:[Intl.DateTimeFormat().resolvedOptions().timeZone,new Date().getTimezoneOffset()],fonts,gl,gpu:g,' +
    'share:typeof n.share,conn:n.connection?[n.connection.effectiveType,n.connection.rtt,n.connection.downlink]:"-"}))';

function viaWorker(src, ms) {
    return _wait(new Promise((res) => {
        try {
            const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
            const w = new Worker(url);
            w.onmessage = (e) => { res(e.data); w.terminate(); URL.revokeObjectURL(url); };
            w.onerror = (e) => res('x ' + (e.message || ''));
        } catch (e) { res('x ' + e); }
    }), ms);
}

async function navRealm(win) {
    const n = win.navigator, u = n.userAgentData;
    const h = u ? await u.getHighEntropyValues(['platformVersion', 'architecture', 'bitness', 'model', 'wow64',
        'formFactors']) : {};
    return {
        nav: [n.userAgent, n.platform, u ? u.platform : '-', h.platformVersion, h.architecture, h.bitness,
            n.hardwareConcurrency, n.deviceMemory],
        more: [n.vendor, n.oscpu, n.maxTouchPoints, n.pdfViewerEnabled, n.webdriver, h.model, h.wow64,
            (h.formFactors || []).join(',')],
        lang: [n.language, n.languages.join(',')],
        tz: [win.Intl.DateTimeFormat().resolvedOptions().timeZone, new win.Date().getTimezoneOffset()],
        scr: [win.screen.width, win.screen.height, win.screen.availWidth, win.screen.availHeight,
            win.screen.availLeft, win.screen.availTop, win.screen.colorDepth, win.devicePixelRatio],
    };
}

function canvasFonts(list) {
    const c = document.createElement('canvas').getContext('2d');
    const w = (f) => { c.font = f; return c.measureText(TEXT).width; };
    const base = ['monospace', 'serif', 'sans-serif'].map(b => [b, w('20px ' + b)]);
    const has = f => base.some(([b, bw]) => w('20px "' + f + '",' + b) !== bw);
    return list.filter(has);
}

function domFonts(list) {
    const box = document.createElement('span');
    box.style.cssText = 'position:absolute;left:-9999px;top:0;font-size:40px;white-space:nowrap';
    box.textContent = 'mmmmmmmmmmlli WMIiw 0123';
    document.body.appendChild(box);
    const width = (fam) => { box.style.fontFamily = fam; return box.getBoundingClientRect().width; };
    const base = ['monospace', 'serif', 'sans-serif'].map(b => [b, width(b)]);
    const has = f => base.some(([b, bw]) => width('"' + f + '",' + b) !== bw);
    const r = list.filter(has);
    box.remove();
    return r;
}

function genericWidths() {
    const c = document.createElement('canvas').getContext('2d');
    return ['sans-serif', 'serif', 'monospace', 'system-ui', 'cursive', 'fantasy', 'math', 'emoji'].map((f) => {
        c.font = '20px ' + f; return Math.round(c.measureText(TEXT).width * 1000) / 1000;
    });
}

function sysFonts() {
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:-9999px;top:0';
    document.body.appendChild(d);
    const r = ['menu', 'caption', 'message-box', 'status-bar', 'small-caption', 'icon'].map((f) => {
        d.style.font = f; const s = getComputedStyle(d); return s.fontFamily + ' ' + s.fontSize;
    });
    d.remove();
    return r;
}

function textRaster() {
    const c = document.createElement('canvas');
    c.width = 320; c.height = 60;
    const x = c.getContext('2d', { willReadFrequently: true });
    const out = {};
    for (const f of ['sans-serif', 'serif', 'monospace', 'system-ui']) {
        x.clearRect(0, 0, 320, 60);
        x.fillStyle = '#000';
        x.font = '22px ' + f;
        x.fillText('Hamburgefonstiv 0Oo &@', 2, 36);
        const p = x.getImageData(0, 0, 320, 60).data;
        let on = 0, partial = 0, coloured = 0;
        for (let i = 0; i < p.length; i += 4) {
            if (!p[i + 3]) continue;
            on++;
            if (p[i + 3] < 255) partial++;
            if (p[i] !== p[i + 1] || p[i + 1] !== p[i + 2]) coloured++;
        }
        out[f] = [on, partial, coloured, fnvBytes(p)];
    }
    return out;
}

function emoji() {
    const c = document.createElement('canvas');
    c.width = c.height = 80;
    const x = c.getContext('2d', { willReadFrequently: true });
    const out = [];
    for (const ch of ['\u{1F600}', '\u{1F44D}\u{1F3FD}', '\u{1F1EE}\u{1F1F1}']) {
        x.clearRect(0, 0, 80, 80);
        x.font = '60px sans-serif';
        x.textBaseline = 'top';
        x.fillText(ch, 4, 4);
        const p = x.getImageData(0, 0, 80, 80).data;
        let a = 0, R = 0, G = 0, B = 0;
        for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) { a++; R += p[i]; G += p[i + 1]; B += p[i + 2]; }
        out.push([Math.round(x.measureText(ch).width * 100) / 100, a,
            a && Math.round(R / a), a && Math.round(G / a), a && Math.round(B / a), fnvBytes(p)]);
    }
    return out;
}

function glInfo(kind) {
    const c = document.createElement('canvas');
    const g = c.getContext(kind);
    if (!g) return '-';
    const di = g.getExtension('WEBGL_debug_renderer_info');
    const ds = g.getExtension('WEBGL_debug_shaders');
    const xl = (type, src) => {
        if (!ds) return '-';
        const s = g.createShader(type);
        g.shaderSource(s, src);
        g.compileShader(s);
        return (ds.getTranslatedShaderSource(s) || '').replace(/\s+/g, ' ').slice(0, 90);
    };
    const P = (k) => { const v = g.getParameter(k); return v && v.length !== undefined ? [...v] : v; };
    const hp = g.getShaderPrecisionFormat(g.FRAGMENT_SHADER, g.HIGH_FLOAT);
    const mp = g.getShaderPrecisionFormat(g.FRAGMENT_SHADER, g.MEDIUM_FLOAT);
    const ext = g.getSupportedExtensions();
    return {
        vendor: di ? g.getParameter(di.UNMASKED_VENDOR_WEBGL) : '-',
        renderer: di ? g.getParameter(di.UNMASKED_RENDERER_WEBGL) : '-',
        ver: [g.getParameter(g.VERSION), g.getParameter(g.SHADING_LANGUAGE_VERSION)],
        lim: [P(g.MAX_TEXTURE_SIZE), P(g.MAX_CUBE_MAP_TEXTURE_SIZE), P(g.MAX_RENDERBUFFER_SIZE),
            P(g.MAX_VERTEX_UNIFORM_VECTORS), P(g.MAX_FRAGMENT_UNIFORM_VECTORS), P(g.MAX_VARYING_VECTORS),
            P(g.MAX_VERTEX_ATTRIBS), P(g.MAX_TEXTURE_IMAGE_UNITS), P(g.MAX_VERTEX_TEXTURE_IMAGE_UNITS),
            P(g.MAX_COMBINED_TEXTURE_IMAGE_UNITS), P(g.MAX_VIEWPORT_DIMS), P(g.ALIASED_LINE_WIDTH_RANGE),
            P(g.ALIASED_POINT_SIZE_RANGE), P(g.SAMPLES), P(g.SUBPIXEL_BITS)],
        lim2: kind === 'webgl2' ? [P(g.MAX_SAMPLES), P(g.MAX_3D_TEXTURE_SIZE), P(g.MAX_ARRAY_TEXTURE_LAYERS),
            P(g.MAX_UNIFORM_BLOCK_SIZE), P(g.MAX_COLOR_ATTACHMENTS), P(g.MAX_DRAW_BUFFERS),
            P(g.MAX_ELEMENT_INDEX), P(g.MAX_SERVER_WAIT_TIMEOUT), P(g.MAX_TEXTURE_LOD_BIAS)] : '-',
        prec: [hp.rangeMin, hp.rangeMax, hp.precision, mp.rangeMin, mp.rangeMax, mp.precision],
        ext: [ext.length, fnv(ext.join(','))],
        extList: ext.join(','),
        attrs: (() => { const a = g.getContextAttributes(); return [a.antialias, a.desynchronized, a.powerPreference]; })(),
        xlv: xl(g.VERTEX_SHADER, 'attribute vec4 p;void main(){gl_Position=p;}'),
        xlf: xl(g.FRAGMENT_SHADER, 'precision mediump float;void main(){gl_FragColor=vec4(sin(1.0),cos(1.0),0.5,1.0);}'),
    };
}

// A shaded, blended triangle exercises the rasteriser itself; software rasterisers differ in the low bits.
function glRaster() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
    if (!g) return '-';
    const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); return o; };
    const pr = g.createProgram();
    g.attachShader(pr, sh(g.VERTEX_SHADER,
        'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.0,1.0);}'));
    g.attachShader(pr, sh(g.FRAGMENT_SHADER,
        'precision highp float;varying vec2 v;void main(){float a=sin(v.x*37.0)*cos(v.y*23.0);' +
        'gl_FragColor=vec4(fract(a*43758.5453),abs(v.x),exp(v.y)*0.3,0.8);}'));
    g.linkProgram(pr);
    g.useProgram(pr);
    const b = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, b);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-0.9, -0.8, 0.85, -0.6, 0.1, 0.93]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(pr, 'p');
    g.enableVertexAttribArray(loc);
    g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    g.enable(g.BLEND);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    g.clearColor(0.1, 0.2, 0.3, 1);
    g.clear(g.COLOR_BUFFER_BIT);
    g.drawArrays(g.TRIANGLES, 0, 3);
    const px = new Uint8Array(64 * 64 * 4);
    g.readPixels(0, 0, 64, 64, g.RGBA, g.UNSIGNED_BYTE, px);
    let edge = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) edge++;
    return [fnvBytes(px), edge, [...px.slice(32 * 256 + 128, 32 * 256 + 136)]];
}

async function webgpu() {
    if (!navigator.gpu) return '-';
    const a = await navigator.gpu.requestAdapter();
    if (!a) return 'none';
    const i = a.info || {};
    const l = a.limits;
    return {
        info: [i.vendor, i.architecture, i.device, i.description, a.isFallbackAdapter, i.subgroupMinSize,
            i.subgroupMaxSize],
        feats: [...a.features].sort().join(','),
        lim: [l.maxTextureDimension2D, l.maxBufferSize, l.maxStorageBufferBindingSize, l.maxComputeWorkgroupSizeX,
            l.maxComputeInvocationsPerWorkgroup, l.maxBindGroups],
        fmt: navigator.gpu.getPreferredCanvasFormat(),
    };
}

async function media() {
    const v = document.createElement('video');
    const types = ['video/mp4; codecs="avc1.42E01E"', 'video/mp4; codecs="avc1.640028"', 'video/mp4; codecs="hvc1.1.6.L93.B0"',
        'video/mp4; codecs="av01.0.05M.08"', 'video/webm; codecs="vp9"', 'video/webm; codecs="vp8"',
        'video/mp4; codecs="dvh1.05.06"', 'audio/mp4; codecs="mp4a.40.2"', 'audio/mp4; codecs="ac-3"',
        'audio/mp4; codecs="ec-3"', 'audio/webm; codecs="opus"', 'audio/flac', 'video/x-matroska'];
    const support = types.map(t => (window.MediaSource && MediaSource.isTypeSupported(t) ? 'M' : '-')
        + ({ probably: 'p', maybe: 'm' }[v.canPlayType(t)] || '-')).join(' ');
    const dec = async (type, ct) => {
        const q = await navigator.mediaCapabilities.decodingInfo({ type,
            video: { contentType: ct, width: 1920, height: 1080, bitrate: 5e6, framerate: 30 } });
        return (q.supported ? 'S' : '-') + (q.smooth ? 's' : '-') + (q.powerEfficient ? 'P' : '-');
    };
    const caps = navigator.mediaCapabilities ? [await dec('media-source', 'video/mp4; codecs="avc1.640028"'),
        await dec('media-source', 'video/mp4; codecs="hvc1.1.6.L93.B0"'),
        await dec('media-source', 'video/webm; codecs="vp09.00.10.08"'),
        await dec('media-source', 'video/mp4; codecs="av01.0.08M.08"')].join(' ') : '-';
    let wc = '-';
    if (window.VideoDecoder) {
        const s = async (codec) => (await VideoDecoder.isConfigSupported({ codec, hardwareAcceleration: 'prefer-hardware',
            codedWidth: 1920, codedHeight: 1080 })).supported ? 1 : 0;
        wc = [await s('avc1.640028'), await s('hev1.1.6.L93.B0'), await s('vp09.00.10.08'), await s('av01.0.08M.08')].join('');
    }
    const drm = [];
    for (const ks of ['com.widevine.alpha', 'com.microsoft.playready.recommendation', 'org.w3.clearkey']) {
        try {
            await _wait(navigator.requestMediaKeySystemAccess(ks, [{ initDataTypes: ['cenc'],
                videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }] }]), 800);
            drm.push(ks.split('.')[1][0]);
        } catch (e) { /* not offered */ }
    }
    return { support, caps, wc, drm: drm.join('') };
}

async function audio() {
    const C = window.AudioContext;
    if (!C) return '-';
    const out = {};
    for (const [k, hint] of [['i', 'interactive'], ['p', 'playback']]) {
        let ctx;
        try {
            ctx = new C({ latencyHint: hint, sinkId: { type: 'none' } });
            out[k] = [ctx.sampleRate, Math.round(ctx.baseLatency * ctx.sampleRate), ctx.destination.maxChannelCount];
        } catch (e) { out[k] = 'x'; }
        if (ctx) ctx.close();
    }
    const o = new OfflineAudioContext(1, 4410, 44100);
    const osc = o.createOscillator(), comp = o.createDynamicsCompressor();
    osc.type = 'triangle';
    osc.frequency.value = 10000;
    osc.connect(comp);
    comp.connect(o.destination);
    osc.start(0);
    const buf = await o.startRendering();
    const d = buf.getChannelData(0);
    let s = 0;
    for (let i = 4000; i < 4410; i++) s += Math.abs(d[i]);
    out.off = s.toFixed(10);
    return out;
}

async function voices() {
    const s = window.speechSynthesis;
    if (!s) return '-';
    if (!s.getVoices().length) {
        await _wait(new Promise(r => s.addEventListener('voiceschanged', r, { once: true })), 2500);
    }
    const v = s.getVoices();
    return { n: v.length, local: v.filter(x => x.localService).map(x => x.name + (x.default ? '(d)' : '') +
        (x.voiceURI !== x.name ? '[' + x.voiceURI + ']' : '') + '/' + x.lang),
    remote: v.filter(x => !x.localService).length, langs: [...new Set(v.map(x => x.lang))].length };
}

async function webauthn() {
    const P = window.PublicKeyCredential;
    if (!P) return '-';
    const timed = async (f) => {
        const t = performance.now();
        try { const v = await _wait(f(), 3000); return [v, _ms(t)]; } catch (e) { return ['x', _ms(t)]; }
    };
    const uv = [];
    for (let i = 0; i < 3; i++) uv.push(await timed(() => P.isUserVerifyingPlatformAuthenticatorAvailable()));
    const cm = P.isConditionalMediationAvailable ? await timed(() => P.isConditionalMediationAvailable()) : '-';
    const cc = P.getClientCapabilities ? await timed(async () => {
        const c = await P.getClientCapabilities();
        return Object.keys(c).sort().filter(k => c[k]).map(k => k.replace('extension:', 'x:')).join(',');
    }) : '-';
    return { uv, cm, cc };
}

const NATIVE_TARGETS = [
    ['Navigator.prototype', 'userAgent'], ['Navigator.prototype', 'platform'], ['Navigator.prototype', 'languages'],
    ['Navigator.prototype', 'hardwareConcurrency'], ['Navigator.prototype', 'deviceMemory'],
    ['Navigator.prototype', 'webdriver'], ['Navigator.prototype', 'userAgentData'], ['Navigator.prototype', 'plugins'],
    ['Screen.prototype', 'width'], ['Screen.prototype', 'height'], ['Screen.prototype', 'availHeight'],
    ['NavigatorUAData.prototype', 'platform'], ['NavigatorUAData.prototype', 'getHighEntropyValues'],
    ['WebGLRenderingContext.prototype', 'getParameter'], ['WebGL2RenderingContext.prototype', 'getParameter'],
    ['WebGLRenderingContext.prototype', 'getSupportedExtensions'], ['WebGLRenderingContext.prototype', 'readPixels'],
    ['HTMLCanvasElement.prototype', 'toDataURL'], ['CanvasRenderingContext2D.prototype', 'getImageData'],
    ['CanvasRenderingContext2D.prototype', 'measureText'], ['SpeechSynthesis.prototype', 'getVoices'],
    ['Intl.DateTimeFormat.prototype', 'resolvedOptions'], ['Date.prototype', 'getTimezoneOffset'],
    ['PublicKeyCredential', 'isUserVerifyingPlatformAuthenticatorAvailable'], ['Element.prototype', 'getBoundingClientRect'],
    ['GPU.prototype', 'requestAdapter'], ['AudioBuffer.prototype', 'getChannelData'], ['window', 'matchMedia'],
    ['Function.prototype', 'toString'], ['Permissions.prototype', 'query'], ['MediaDevices.prototype', 'enumerateDevices'],
];

function integrity() {
    const bad = [];
    const nativeRe = /^function [\w$]*\(\) \{\s*\[native code\]\s*\}$/;
    for (const [path, prop] of NATIVE_TARGETS) {
        let o = window;
        for (const k of path.split('.')) o = o === window && k === 'window' ? window : (o ? o[k] : undefined);
        if (!o) continue;
        const d = Object.getOwnPropertyDescriptor(o, prop);
        if (!d) { bad.push(path + '.' + prop + ':nodesc'); continue; }
        const f = d.get || d.value;
        if (typeof f !== 'function') continue;
        let s;
        try { s = Function.prototype.toString.call(f); } catch (e) { bad.push(path + '.' + prop + ':throws'); continue; }
        const shape = s.replace(/^function (get |set )?/, 'function ');
        if (!nativeRe.test(shape)) bad.push(path + '.' + prop + ':src:' + fnv(s));
        if (f.hasOwnProperty('prototype')) bad.push(path + '.' + prop + ':proto');
        if (f.name !== (d.get ? 'get ' + prop : prop)) bad.push(path + '.' + prop + ':name=' + f.name);
    }
    const own = {
        navigator: Object.getOwnPropertyNames(navigator), screen: Object.getOwnPropertyNames(screen),
        window: Object.getOwnPropertyNames(window).filter(k => /^(cdc_|\$cdc|__|_sand|sand|grok|webdriver|domAutomation)/i.test(k)),
    };
    let proxyTell = '-';
    try { proxyTell = String(Object.getPrototypeOf(navigator) === Navigator.prototype) + '/' +
        String(navigator instanceof Navigator); } catch (e) { proxyTell = 'x'; }
    return { bad, own, proxyTell };
}

function mediaScreen() {
    const probe = (feat, from, to, unit) => {
        let lo = from, hi = to;
        if (!matchMedia('(min-' + feat + ':' + lo + unit + ')').matches) return '<' + from;
        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (matchMedia('(min-' + feat + ':' + mid + unit + ')').matches) lo = mid; else hi = mid - 1;
        }
        return lo;
    };
    const mm = ['(pointer:fine)', '(pointer:coarse)', '(hover:hover)', '(any-pointer:coarse)', '(any-hover:hover)',
        '(prefers-color-scheme:dark)', '(forced-colors:active)', '(prefers-contrast:more)', '(dynamic-range:high)',
        '(color-gamut:p3)', '(color-gamut:rec2020)', '(update:fast)', '(prefers-reduced-motion:reduce)',
        '(prefers-reduced-transparency:reduce)', '(inverted-colors:inverted)', '(scripting:enabled)',
        '(display-mode:browser)', '(overflow-block:scroll)'].map(q => matchMedia(q).matches ? 1 : 0).join('');
    return {
        dev: [probe('device-width', 1, 20000, 'px'), probe('device-height', 1, 20000, 'px'),
            probe('resolution', 1, 2000, 'dpi') / 96, probe('color', 1, 16, '')],
        win: [probe('width', 1, 20000, 'px'), probe('height', 1, 20000, 'px'), innerWidth, innerHeight],
        geo: [screenX, screenY, outerWidth, outerHeight, outerWidth - innerWidth, outerHeight - innerHeight],
        mm,
    };
}

function apis() {
    const n = navigator;
    const has = {
        share: 'share' in n, canShare: 'canShare' in n, barcode: 'BarcodeDetector' in window,
        face: 'FaceDetector' in window, textDet: 'TextDetector' in window, eyeDropper: 'EyeDropper' in window,
        localFonts: 'queryLocalFonts' in window, screenDetails: 'getScreenDetails' in window,
        wco: 'windowControlsOverlay' in n, ink: 'ink' in n, vkb: 'virtualKeyboard' in n,
        docPip: 'documentPictureInPicture' in window, serial: 'serial' in n, hid: 'hid' in n, usb: 'usb' in n,
        bt: 'bluetooth' in n, nfc: 'NDEFReader' in window, contacts: 'contacts' in n, idle: 'IdleDetector' in window,
        badge: 'setAppBadge' in n, launchQueue: 'launchQueue' in window, speechRec: 'webkitSpeechRecognition' in window,
        xr: 'xr' in n, presentation: 'presentation' in n, wakeLock: 'wakeLock' in n, smartCard: 'SmartCardResourceManager' in window,
        directSockets: 'TCPSocket' in window, handwriting: 'createHandwritingRecognizer' in n, devicePosture: 'devicePosture' in n,
        ai: ['ai', 'LanguageModel', 'Summarizer', 'Translator', 'LanguageDetector', 'Writer', 'Rewriter', 'Proofreader']
            .filter(k => k in window || k in n).join(','),
    };
    return Object.entries(has).map(([k, v]) => (v === true ? '+' : v === false ? '-' : '') + k + (typeof v === 'string' ? '=' + v : ''))
        .join(' ');
}

async function apiValues() {
    const n = navigator;
    const r = {};
    const v = async (k, f, ms = 800) => { try { r[k] = await _wait(Promise.resolve().then(f), ms); } catch (e) { r[k] = 'x'; } };
    await v('bt', () => n.bluetooth ? n.bluetooth.getAvailability() : '-');
    await v('bat', async () => { if (!n.getBattery) return '-'; const b = await n.getBattery();
        return [b.charging, b.level, b.chargingTime, b.dischargingTime]; });
    await v('quota', async () => { const e = await n.storage.estimate(); return Math.round(e.quota / 1048576); });
    await v('persisted', () => n.storage.persisted());
    await v('conn', () => n.connection ? [n.connection.effectiveType, n.connection.rtt, n.connection.downlink,
        n.connection.saveData, n.connection.type] : '-');
    await v('heap', () => performance.memory ? [performance.memory.jsHeapSizeLimit] : '-');
    await v('devices', async () => (await n.mediaDevices.enumerateDevices()).map(d => d.kind[0] + (d.deviceId ? '' : '0'))
        .join(''));
    await v('perm', async () => {
        const out = [];
        for (const name of ['notifications', 'geolocation', 'camera', 'microphone', 'clipboard-read', 'midi',
            'local-fonts', 'window-management']) {
            try { out.push(name[0] + name[1] + ':' + (await n.permissions.query({ name })).state[0]); } catch (e) {
                out.push(name[0] + name[1] + ':e');
            }
        }
        return out.join(' ') + ' N:' + (window.Notification ? Notification.permission[0] : '-');
    });
    await v('kb', async () => {
        if (!n.keyboard) return '-';
        const m = await n.keyboard.getLayoutMap();
        return [m.size, ['KeyQ', 'KeyA', 'KeyZ', 'Semicolon', 'Backquote', 'IntlBackslash', 'Quote', 'BracketLeft']
            .map(k => m.get(k) || '_').join('')];
    });
    await v('plugins', () => [...n.plugins].map(p => p.name).join('|'));
    await v('mime', () => [...n.mimeTypes].map(m => m.type).join(','));
    await v('chrome', () => window.chrome ? Object.keys(window.chrome).join(',') : 'none');
    await v('focus', () => [document.hasFocus(), document.visibilityState, history.length,
        n.userActivation ? [n.userActivation.hasBeenActive, n.userActivation.isActive] : '-']);
    await v('scroll', () => {
        const d = document.createElement('div');
        d.style.cssText = 'width:100px;height:100px;overflow:scroll;position:absolute;top:-999px';
        document.body.appendChild(d);
        const s = [d.offsetWidth - d.clientWidth, d.offsetHeight - d.clientHeight];
        d.remove();
        return s;
    });
    await v('intl', () => {
        const o = Intl.DateTimeFormat().resolvedOptions();
        return [o.locale, o.calendar, o.numberingSystem, o.hourCycle, new Date(0).toString().slice(25),
            (1234567.891).toLocaleString(), new Intl.DisplayNames(['en'], { type: 'region' }).of('IL')];
    });
    return r;
}

// A credential field invites a password manager to decorate it; only what it adds to the DOM is read.
async function passwordManager() {
    const f = document.createElement('form');
    f.style.cssText = 'position:absolute;left:-9999px;top:0';
    f.innerHTML = '<input type="email" name="email" autocomplete="username">'
        + '<input type="password" name="password" autocomplete="current-password">';
    document.body.appendChild(f);
    await new Promise(r => setTimeout(r, 1500));
    const tags = new Set(), attrs = new Set();
    const re = /^data-(com-onepassword|1p|op-|lp|dashlane|bwautofill|bitwarden|keeper|np-)/;
    for (const el of document.querySelectorAll('*')) {
        if (el.tagName.includes('-')) tags.add(el.tagName.toLowerCase());
        for (const a of el.attributes) if (re.test(a.name)) attrs.add(a.name);
    }
    for (const el of f.querySelectorAll('input')) for (const a of el.attributes) {
        if (!['type', 'name', 'autocomplete'].includes(a.name)) attrs.add('input@' + a.name);
    }
    const shadowHosts = [...document.querySelectorAll('*')].filter(e => e.shadowRoot).map(e => e.tagName.toLowerCase());
    f.remove();
    return { tags: [...tags], attrs: [...attrs], shadowHosts, htmlKids: [...document.documentElement.children]
        .map(e => e.tagName.toLowerCase()), htmlAttrs: [...document.documentElement.attributes].map(a => a.name) };
}

// What the network stack sent, echoed back: a header rewritten below the page disagrees with the page's navigator.
async function sentHeaders() {
    const r = await _wait(fetch('https://httpbin.org/headers', { cache: 'no-store', credentials: 'omit' })
        .then(x => x.json()), 3000);
    if (r === 't' || !r || !r.headers) return 't';
    const h = r.headers, n = navigator;
    return {
        al: h['Accept-Language'] || '-',
        ua: h['User-Agent'] === n.userAgent ? '=' : h['User-Agent'],
        chPlat: h['Sec-Ch-Ua-Platform'] || '-',
        chUa: h['Sec-Ch-Ua'] || '-',
        names: Object.keys(h).sort().join(','),
    };
}

const NATIVE_SRC = /^function [^(]*\(\) \{\s*\[native code\]\s*\}$/;
const isNative = (f) => {
    try { return NATIVE_SRC.test(Function.prototype.toString.call(f)); } catch (e) { return false; }
};
const srcOf = (f, max) => {
    try { return Function.prototype.toString.call(f).slice(0, max); } catch (e) { return 'x ' + e; }
};

// Every function reachable from a global, its prototype and the live navigator objects, whose source is not native.
function sweep() {
    const found = [];
    const seen = new Set();
    const visit = (owner, label) => {
        if (!owner || seen.has(owner)) return;
        seen.add(owner);
        let names;
        try { names = Object.getOwnPropertyNames(owner); } catch (e) { return; }
        for (const k of names) {
            let d;
            try { d = Object.getOwnPropertyDescriptor(owner, k); } catch (e) { continue; }
            if (!d) continue;
            for (const [kind, f] of [['v', d.value], ['g', d.get], ['s', d.set]]) {
                if (typeof f !== 'function' || isNative(f)) continue;
                found.push([label + '.' + k + (kind === 'v' ? '' : ':' + kind), f.name, f.length, fnv(srcOf(f, 1e6)),
                    srcOf(f, 160)]);
            }
        }
    };
    for (const k of Object.getOwnPropertyNames(window)) {
        let v;
        try { v = window[k]; } catch (e) { continue; }
        if (typeof v === 'function' && /^[A-Z]/.test(k)) { visit(v, k); visit(v.prototype, k + '.prototype'); }
    }
    visit(window, 'window');
    const n = navigator;
    for (const [k, o] of [['navigator', n], ['credentials', n.credentials], ['mediaDevices', n.mediaDevices],
        ['permissions', n.permissions], ['userAgentData', n.userAgentData], ['gpu', n.gpu], ['document', document],
        ['Intl', Intl], ['Math', Math], ['JSON', JSON], ['Reflect', Reflect], ['console', console]]) visit(o, k);
    return { n: found.length, fns: found.slice(0, 60) };
}

function webauthnSource() {
    const P = window.PublicKeyCredential, C = window.CredentialsContainer;
    const out = {};
    const take = (label, f) => {
        if (typeof f !== 'function') { out[label] = '-'; return; }
        out[label] = isNative(f) ? 'native' : { name: f.name, len: f.length, own: Object.getOwnPropertyNames(f),
            src: srcOf(f, 1500) };
    };
    if (P) {
        for (const k of ['isUserVerifyingPlatformAuthenticatorAvailable', 'isConditionalMediationAvailable',
            'getClientCapabilities', 'parseCreationOptionsFromJSON', 'parseRequestOptionsFromJSON', 'signalUnknownCredential',
            'signalAllAcceptedCredentials', 'signalCurrentUserDetails']) {
            const d = Object.getOwnPropertyDescriptor(P, k);
            out[k + '.desc'] = d ? [d.writable, d.enumerable, d.configurable, d.get ? 'get' : 'value'] : '-';
            take(k, P[k]);
        }
        take('PublicKeyCredential', P);
        out.keys = Object.getOwnPropertyNames(P).join(',');
    }
    if (C) for (const k of ['get', 'create', 'store', 'preventSilentAccess']) take('cc.' + k, C.prototype[k]);
    out.credOwn = navigator.credentials ? Object.getOwnPropertyNames(navigator.credentials) : '-';
    return out;
}

// An Error whose `stack` getter fires when logged means something is serialising console arguments (a CDP client).
function cdpConsole() {
    let hits = 0;
    const e = new Error('probe');
    Object.defineProperty(e, 'stack', { configurable: true, get() { hits++; return ''; } });
    console.debug(e);
    return hits;
}

const SELF_FILE = import.meta.url;
// Siblings load with this module's own query, so one ?v= on the page refreshes every probe file past the CDN cache.
const sibling = (f) => import(new URL('./' + f + new URL(import.meta.url).search, import.meta.url).href);
async function siblings() {
    const [flags, op, reg] = await Promise.all(['flagProbes.js', 'operatorProbes.js', 'markers.js'].map(sibling));
    return { ...flags, ...op, ...reg };
}

// V8 call sites at this point: the frames above us belong to whoever called into our getter or hook.
function stackHere() {
    const prev = Error.prepareStackTrace;
    let cs = [];
    try {
        Error.prepareStackTrace = (e, s) => s;
        const holder = {};
        Error.captureStackTrace(holder);
        cs = holder.stack || [];
    } catch (e) { cs = []; } finally { Error.prepareStackTrace = prev; }
    return cs.slice(1, 9).map((c) => {
        const file = c.getScriptNameOrSourceURL() || c.getFileName() || (c.isEval() ? 'eval:' + c.getEvalOrigin() : '');
        return [c.getFunctionName() || c.getMethodName() || '?', file === SELF_FILE ? 'self' : (file || '(none)'),
            c.getLineNumber(), c.getColumnNumber(), (c.isNative() ? 'N' : '') + (c.isAsync() ? 'A' : '')
            + (c.isToplevel() ? 'T' : '') + (c.isConstructor() ? 'C' : '')];
    });
}
const foreign = (frames) => frames.some(f => f[1] !== 'self' && !String(f[1]).startsWith(location.origin)
    && !(f[1] === '(none)' && f[2] === null));
const foreignOnly = (frames) => frames.filter(f => f[1] !== 'self' && !String(f[1]).startsWith(location.origin)
    && !(f[1] === '(none)' && f[2] === null));
const ORIG_STRINGIFY = JSON.stringify;

function summarize(v) {
    try {
        if (v instanceof Event) return 'Event:' + v.type + ':' + (v.detail !== undefined ? ORIG_STRINGIFY(v.detail) : '')
            .slice(0, 200);
        if (typeof v === 'object' && v !== null) return ORIG_STRINGIFY(v).slice(0, 300);
        return String(v).slice(0, 200);
    } catch (e) { return 'unserialisable:' + Object.prototype.toString.call(v); }
}

async function shimProbe() {
    const out = { calls: [], msgs: [], traps: {} };
    const onMsg = (e) => out.msgs.length < 20 && out.msgs.push([e.origin, e.source === window ? 'self' : String(e.source),
        summarize(e.data)]);
    window.addEventListener('message', onMsg, true);
    const restore = [];
    let busy = false;
    const hook = (obj, key, label) => {
        const orig = obj && obj[key];
        if (typeof orig !== 'function') return;
        const wrapped = function (...a) {
            if (!busy) {
                busy = true;
                try {
                    const fr = stackHere();
                    if (foreign(fr) && out.calls.length < 25) out.calls.push([label, summarize(a[0]), foreignOnly(fr)]);
                } finally { busy = false; }
            }
            return orig.apply(this, a);
        };
        try { obj[key] = wrapped; restore.push(() => { obj[key] = orig; }); } catch (e) { /* frozen */ }
    };
    hook(window, 'postMessage', 'postMessage');
    hook(EventTarget.prototype, 'dispatchEvent', 'dispatchEvent');
    hook(EventTarget.prototype, 'addEventListener', 'addEventListener');
    hook(window, 'fetch', 'fetch');
    hook(MessagePort.prototype, 'postMessage', 'port.postMessage');
    hook(Promise, 'resolve', 'Promise.resolve');
    hook(Promise.prototype, 'then', 'Promise.then');
    hook(JSON, 'stringify', 'JSON.stringify');
    hook(JSON, 'parse', 'JSON.parse');
    hook(Object, 'freeze', 'Object.freeze');
    hook(crypto, 'getRandomValues', 'crypto.getRandomValues');
    hook(crypto, 'randomUUID', 'crypto.randomUUID');
    const P = window.PublicKeyCredential;
    const run = async (label, f) => {
        const t = performance.now();
        try { out.traps[label] = ['ok', summarize(await _wait(f(), 2000)), _ms(t)]; } catch (e) {
            out.traps[label] = ['err', (e && e.name) + ':' + String(e && e.message).slice(0, 100), _ms(t)];
        }
    };
    const trapOpts = (tag) => {
        const o = {};
        for (const k of ['publicKey', 'mediation', 'signal', 'password', 'identity', 'otp', 'federated', 'digital']) {
            Object.defineProperty(o, k, { enumerable: true, get() {
                out.traps[tag + '.order'] = (out.traps[tag + '.order'] || '') + k[0] + k[1];
                const fr = foreignOnly(stackHere());
                if (fr.length) (out.traps[tag + '.frames'] = out.traps[tag + '.frames'] || []).push([k, fr]);
                if (k === 'publicKey') throw new Error('trap-' + tag);
                return undefined;
            } });
        }
        return o;
    };
    try {
        if (P) {
            await run('isUVPAA', () => P.isUserVerifyingPlatformAuthenticatorAvailable());
            if (P.getClientCapabilities) await run('caps', () => P.getClientCapabilities());
            if (P.isConditionalMediationAvailable) await run('condMed', () => P.isConditionalMediationAvailable());
            await run('isUVPAA.bound', () => P.isUserVerifyingPlatformAuthenticatorAvailable.call(undefined));
            await run('isUVPAA.new', async () => { try { return new P.isUserVerifyingPlatformAuthenticatorAvailable(); }
                catch (e) { return 'throws:' + e.name; } });
        }
        if (navigator.credentials) {
            await run('get', () => navigator.credentials.get(trapOpts('get')));
            await run('create', () => navigator.credentials.create(trapOpts('create')));
        }
        await new Promise(r => setTimeout(r, 400));
    } finally {
        restore.reverse().forEach(f => f());
        window.removeEventListener('message', onMsg, true);
    }
    return out;
}

function injectionTraces() {
    const f = document.createElement('iframe');
    f.style.display = 'none';
    document.body.appendChild(f);
    const fresh = new Set(Object.getOwnPropertyNames(f.contentWindow));
    const ifrExtra = Object.getOwnPropertyNames(f.contentWindow).length;
    f.remove();
    const extra = Object.getOwnPropertyNames(window).filter(k => !fresh.has(k));
    const symbols = Object.getOwnPropertySymbols(window).map(s => s.toString());
    const res = performance.getEntriesByType('resource').map(e => e.name)
        .filter(n => !n.startsWith(location.origin)).map(n => n.slice(0, 120));
    const scripts = [...document.scripts].map(s => (s.src ? s.src.replace(location.origin, '') : 'inline:'
        + fnv(s.textContent)) + (s.type ? ':' + s.type : ''));
    const docKeys = Object.getOwnPropertyNames(document);
    const proto = Object.getPrototypeOf(window) === Window.prototype ? '' : 'window-proto-changed';
    return { extra, ifrExtra, symbols, res, scripts, docKeys, proto, stackLimit: Error.stackTraceLimit,
        pst: typeof Error.prepareStackTrace };
}

// The page's WebAuthn statics may be a password manager's shim; a fresh realm still holds the browser's own.
async function nativeWebauthn() {
    const f = document.createElement('iframe');
    f.style.display = 'none';
    document.body.appendChild(f);
    try {
        const P = f.contentWindow.PublicKeyCredential;
        if (!P) return '-';
        const out = { native: [isNative(P.isUserVerifyingPlatformAuthenticatorAvailable),
            isNative(P.getClientCapabilities || (() => 0))] };
        const timed = async (fn) => {
            const t = performance.now();
            try { return [await _wait(fn(), 4000), _ms(t)]; } catch (e) { return ['x ' + e.name, _ms(t)]; }
        };
        out.uv = [];
        for (let i = 0; i < 3; i++) out.uv.push(await timed(() => P.isUserVerifyingPlatformAuthenticatorAvailable.call(P)));
        out.cm = await timed(() => P.isConditionalMediationAvailable.call(P));
        out.cc = await timed(async () => {
            const c = await P.getClientCapabilities.call(P);
            return Object.keys(c).sort().filter(k => c[k]).map(k => k.replace('extension:', 'x:')).join(',');
        });
        return out;
    } finally { f.remove(); }
}

function sentryIds() {
    const m = window._sentryDebugIds;
    if (!m) return '-';
    return Object.entries(m).slice(0, 8).map(([stack, id]) => {
        const url = (String(stack).match(/(chrome-extension|https?):\/\/[^\s):]+/) || ['?'])[0];
        return [url, id];
    });
}

// The page's own source says which elements it authored; anything else in the live DOM was added by someone else.
async function authoredCensus(domCensus) {
    const src = await fetch(location.href, { cache: 'force-cache', credentials: 'same-origin' }).then(r => r.text());
    const parsed = new DOMParser().parseFromString(src, 'text/html');
    const budget = {};
    for (const el of parsed.querySelectorAll('*')) budget[el.tagName] = (budget[el.tagName] || 0) + 1;
    const authored = new Set();
    for (const el of document.querySelectorAll('*')) {
        if (budget[el.tagName] > 0) { budget[el.tagName]--; authored.add(el); }
    }
    return domCensus(authored);
}

export async function collectCore() {
    const { collectFlags, domCensus, navigationFacts, schemePolicy, headerRewrite, extensionResources, MARKERS }
        = await siblings();
    const out = { rv: 16, core: 1, ms: {} };
    await step(out, 'main', () => navRealm(window), 1500);
    await step(out, 'nav2', navigationFacts, 300);
    await step(out, 'dom', () => authoredCensus(domCensus), 1000);
    await step(out, 'policy', schemePolicy, 5000);
    await step(out, 'hrw', headerRewrite, 4500);
    await step(out, 'ext', extensionResources, 2500);
    await step(out, 'flags', collectFlags, 30000);
    for (const m of MARKERS) await step(out, m.key, m.run, m.ms);
    await step(out, 'integ', integrity, 500);
    await step(out, 'wsrc', webauthnSource, 500);
    await step(out, 'sweep', sweep, 3000);
    await step(out, 'inj', injectionTraces, 500);
    await step(out, 'shim', shimProbe, 12000);
    await step(out, 'nwa', nativeWebauthn, 15000);
    await step(out, 'sentry', sentryIds, 100);
    await step(out, 'cdp', cdpConsole, 200);
    await step(out, 'notif', async () => [window.Notification ? Notification.permission : '-',
        (await navigator.permissions.query({ name: 'notifications' })).state], 1000);
    await step(out, 'gl', () => { const g = glInfo('webgl'); return [g.renderer, g.xlv]; }, 1000);
    await step(out, 'quota', async () => Math.round((await navigator.storage.estimate()).quota / 1048576), 1000);
    return out;
}

async function step(out, key, f, ms) {
    const t = performance.now();
    try { out[key] = await _wait(Promise.resolve().then(f), ms); } catch (e) { out[key] = 'x ' + (e && e.message); }
    out.ms[key] = _ms(t);
}

export async function collectPersona() {
    const { collectFlags, domCensus, navigationFacts, schemePolicy, headerRewrite, extensionResources, MARKERS }
        = await siblings();
    const out = { rv: 16, ms: {} };
    await step(out, 'main', () => navRealm(window), 1500);
    await step(out, 'nav2', navigationFacts, 300);
    await step(out, 'dom', () => authoredCensus(domCensus), 1000);
    await step(out, 'policy', schemePolicy, 5000);
    await step(out, 'hrw', headerRewrite, 4500);
    await step(out, 'ext', extensionResources, 2500);
    await step(out, 'flags', collectFlags, 30000);
    for (const m of MARKERS) await step(out, m.key, m.run, m.ms);
    await step(out, 'ifr', async () => {
        const f = document.createElement('iframe');
        f.style.display = 'none';
        document.body.appendChild(f);
        try { return await navRealm(f.contentWindow); } finally { f.remove(); }
    }, 1500);
    await step(out, 'wk', () => viaWorker(WORKER_JS, 3000), 3100);
    await step(out, 'integ', integrity, 500);
    await step(out, 'wsrc', webauthnSource, 500);
    await step(out, 'sweep', sweep, 3000);
    await step(out, 'inj', injectionTraces, 500);
    await step(out, 'shim', shimProbe, 12000);
    await step(out, 'nwa', nativeWebauthn, 15000);
    await step(out, 'sentry', sentryIds, 100);
    await step(out, 'cdp', cdpConsole, 200);
    await step(out, 'notif', async () => [window.Notification ? Notification.permission : '-',
        (await navigator.permissions.query({ name: 'notifications' })).state], 1000);
    await step(out, 'mq', mediaScreen, 500);
    await step(out, 'fc', () => ({ win: canvasFonts(WIN_FONTS), linux: canvasFonts(LINUX_FONTS),
        mac: canvasFonts(MAC_FONTS) }), 1500);
    await step(out, 'fd', () => ({ win: domFonts(WIN_FONTS), linux: domFonts(LINUX_FONTS), mac: domFonts(MAC_FONTS) }), 2000);
    await step(out, 'fg', genericWidths, 300);
    await step(out, 'sf', sysFonts, 300);
    await step(out, 'tr', textRaster, 1000);
    await step(out, 'emo', emoji, 1000);
    await step(out, 'gl1', () => glInfo('webgl'), 1500);
    await step(out, 'gl2', () => glInfo('webgl2'), 1500);
    await step(out, 'glr', glRaster, 1500);
    await step(out, 'gpu', webgpu, 2000);
    await step(out, 'med', media, 4000);
    await step(out, 'au', audio, 2000);
    await step(out, 'api', apis, 300);
    await step(out, 'apv', apiValues, 6000);
    await step(out, 'wa', webauthn, 6000);
    await step(out, 'vo', voices, 3000);
    await step(out, 'pm', passwordManager, 3000);
    await step(out, 'hdr', sentHeaders, 3500);
    return out;
}
