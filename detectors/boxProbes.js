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

export const BOX_MARKERS = [
    { key: 'edge', ms: 4000, run: edgeNoise },
];
