// Read at load with no interaction: added DOM, navigation, the frame-scheme policy and header rewrites.
const r2 = v => Math.round(v * 100) / 100;
const wait = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r('t'), ms))]);

function frameOrigins() {
    const out = [];
    for (let i = 0; i < window.length; i++) {
        try { out.push(window[i].location.href.slice(0, 60)); } catch (e) { out.push('cross-origin'); }
    }
    return out;
}

export function domCensus(authored) {
    const all = [...document.querySelectorAll('*')];
    const foreign = all.filter(el => !authored.has(el));
    const desc = (el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return [el.tagName.toLowerCase(),
            [...el.attributes].map(a => a.name + (a.value.length < 30 ? '=' + a.value : '')).join(' '),
            el.parentElement ? el.parentElement.tagName.toLowerCase() : '-',
            cs.display + '/' + cs.visibility + '/' + cs.position + '/' + cs.zIndex,
            [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(','),
            el.shadowRoot ? 'open-shadow' : ''];
    };
    const customProps = (el) => {
        const cs = getComputedStyle(el);
        const out = [];
        for (let i = 0; i < cs.length; i++) {
            if (cs[i].startsWith('--')) out.push(cs[i] + ':' + cs.getPropertyValue(cs[i]).slice(0, 30));
        }
        return out;
    };
    const onHandlers = (o) => {
        const out = [];
        for (const k in o) {
            if (!k.startsWith('on')) continue;
            try { if (o[k] !== null && o[k] !== undefined) out.push(k); } catch (e) { out.push(k + ':x'); }
        }
        return out;
    };
    let topLayer;
    try {
        const sel = ':popover-open, dialog[open], :modal, :fullscreen';
        topLayer = [...document.querySelectorAll(sel)].map(e => e.tagName);
    } catch (e) { topLayer = ['x']; }
    return {
        total: all.length,
        foreign: foreign.slice(0, 20).map(desc),
        html: [...document.documentElement.attributes].map(a => a.name + '=' + a.value.slice(0, 40)),
        body: [...document.body.attributes].map(a => a.name + '=' + a.value.slice(0, 40)),
        head: [...document.head.children].map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '')
            + (e.getAttribute('src') ? '[' + e.getAttribute('src').slice(0, 50) + ']' : '')),
        htmlKids: [...document.documentElement.children].map(e => e.tagName.toLowerCase()),
        cssVars: customProps(document.documentElement).concat(customProps(document.body)).slice(0, 20),
        sheets: [document.styleSheets.length, document.adoptedStyleSheets.length,
            [...document.styleSheets].map(s => (s.href || 'inline') + ':' + (s.ownerNode ? s.ownerNode.tagName : '-'))
                .slice(0, 8)],
        fonts: [...document.fonts].map(f => f.family + ':' + f.status).slice(0, 10),
        frames: [window.length, frameOrigins()],
        topLayer,
        handlers: { window: onHandlers(window), document: onHandlers(document) },
        doc: [document.title, document.dir, document.designMode, document.compatMode, document.characterSet],
    };
}

export function navigationFacts() {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const a = window.navigation && navigation.activation;
    return {
        perf: [nav.type, nav.redirectCount, nav.nextHopProtocol, nav.deliveryType, Math.round(nav.activationStart || 0),
            nav.transferSize, nav.encodedBodySize, nav.renderBlockingStatus, (nav.serverTiming || []).length],
        api: a ? [a.navigationType, a.from ? a.from.url.slice(0, 60) : '-', a.entry ? a.entry.index : '-',
            navigation.entries().length, navigation.canGoBack] : '-',
        doc: [history.length, window.name.slice(0, 40), window.opener ? 'opener' : '-', document.referrer.slice(0, 60),
            document.wasDiscarded, document.prerendering, document.hidden, document.hasFocus(),
            navigator.userActivation
                ? [navigator.userActivation.hasBeenActive, navigator.userActivation.isActive] : '-'],
        win: [screenX, screenY, outerWidth, outerHeight, innerWidth, innerHeight,
            window.visualViewport ? r2(visualViewport.scale) : '-',
            locationbar.visible, toolbar.visible, menubar.visible, statusbar.visible, personalbar.visible],
    };
}

// Each frame posts back only if the browser let it load and run; a URL-blocklist policy leaves it silent.
export async function schemePolicy() {
    const token = Math.random().toString(36).slice(2);
    const got = {};
    const onMsg = (e) => { if (e.data && e.data.t === token) got[e.data.k] = 'ran'; };
    window.addEventListener('message', onMsg);
    const page = (k) => '<script>parent.postMessage({t:"' + token + '",k:"' + k + '"},"*")<\/script>';
    const frames = [];
    const add = (k, set) => {
        const f = document.createElement('iframe');
        f.style.cssText = 'position:absolute;left:-9999px;width:10px;height:10px';
        f.addEventListener('load', () => { if (!got[k]) got[k] = 'loaded-silent'; });
        set(f);
        document.body.appendChild(f);
        frames.push(f);
    };
    add('data', f => { f.src = 'data:text/html,' + encodeURIComponent(page('data')); });
    const blobUrl = URL.createObjectURL(new Blob([page('blob')], { type: 'text/html' }));
    add('blob', f => { f.src = blobUrl; });
    add('srcdoc', f => { f.srcdoc = page('srcdoc'); });
    add('about', f => { f.src = 'about:blank'; });
    const img = (k, src) => new Promise((res) => {
        const i = new Image();
        i.onload = () => res(k + ':ok');
        i.onerror = () => res(k + ':err');
        i.src = src;
    });
    const pixel = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const imgs = await wait(Promise.all([img('dataImg', 'data:image/gif;base64,' + pixel),
        img('blobImg', URL.createObjectURL(new Blob([Uint8Array.from(atob(pixel), c => c.charCodeAt(0))],
            { type: 'image/gif' })))]), 2000);
    await new Promise(r => setTimeout(r, 1500));
    let about = '-';
    try { about = frames[3].contentDocument ? 'same-origin' : 'none'; } catch (e) { about = 'blocked:' + e.name; }
    const errPages = frames.map((f, i) => {
        try { return f.contentWindow.location.href.slice(0, 30); } catch (e) {
            return ['data', 'blob', 'srcdoc', 'about'][i] + ':xo';
        }
    });
    frames.forEach(f => f.remove());
    URL.revokeObjectURL(blobUrl);
    window.removeEventListener('message', onMsg);
    return { frames: ['data', 'blob', 'srcdoc', 'about'].map(k => k + ':' + (got[k] || 'none')).join(' '), about,
        hrefs: errPages, imgs };
}

// A page-set Accept-Language and a custom header, echoed back: a rule below the page overwrites or strips them.
export async function headerRewrite() {
    const sent = 'zz-ZZ,zz;q=0.5';
    const r = await wait(fetch('https://httpbin.org/headers', {
        cache: 'no-store', credentials: 'omit', headers: { 'Accept-Language': sent, 'X-Probe': 'p1' },
    }).then(x => x.json()), 4000);
    if (r === 't' || !r || !r.headers) return 't';
    const h = r.headers;
    return { al: h['Accept-Language'] === sent ? 'page-value' : 'REWRITTEN:' + h['Accept-Language'],
        custom: h['X-Probe'] === 'p1' ? 'kept' : 'MISSING', names: Object.keys(h).sort().join(',') };
}

// A path an extension exposes as web-accessible loads; any other path fails the same as an absent extension.
const EXT_PATHS = [
    ['gejiddohjgogedgjnonbofjigllpkmbf', 'inline/injected/webauthn-listeners.js'],
    ['eodeblenlkegldegaflkbnhfldmbkbcn', 'manifest.json'],
    ['eodeblenlkegldegaflkbnhfldmbkbcn', 'background.js'],
    ['dodocdanjgikleekfmjiconpjgpmnokm', 'manifest.json'],
    ['dodocdanjgikleekfmjiconpjgpmnokm', 'rules.json'],
    ['gfpjhnkhdbfaghpcokfdfjkkibbbpmhd', 'inline/injected/webauthn-listeners.js'],
    ['aeblfdkhhhdcdjpifhhbdiojplfjncoa', 'inline/injected/webauthn-listeners.js'],
];

export async function extensionResources() {
    const one = ([id, path]) => wait(fetch('chrome-extension://' + id + '/' + path, { cache: 'no-store' })
        .then(r => 'ok' + r.status, e => e.name), 1500);
    const res = await Promise.all(EXT_PATHS.map(one));
    return EXT_PATHS.map(([id, path], i) => id.slice(0, 6) + '/' + path.split('/').pop() + ':' + res[i]);
}
