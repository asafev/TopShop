/**
 * Persona check probe (pc/1): the readings agent-personas' check compares with each persona's markers.
 *
 * Runs the Browser Use engine record once, and keeps two page-side watches for the whole visit:
 *   scan   Browser Use's per-step DOM scan: querySelectorAll('iframe') then ('*') from an injected (URL-less) caller,
 *          within 50 ms, the same test as ATM's lib/scan-watch.js
 *   hl     any data-browser-use-* attribute or #browser-use-debug-highlights element that appears in the page
 *
 * The result is published three ways, so any reader can take it: window.__personaCheck, the page text (a line
 * "PC: <base64url JSON>"), and the URL hash (#pc=<base64url JSON>, replaced with history.replaceState, no navigation).
 * Plain values go out with their salted marks, so the reader recomputes and compares them itself.
 */

import { ENGINE_VERSION, collectEngineRecord, evaluateBrowserUse, personaOf } from './browserUseEngine.js';

export const PC_VERSION = 'pc/1';

const SCAN_KEY = '__pcScan';
const PAIR_WINDOW_MS = 50;
const CALLER_FRAME = 2;  // 0 "Error", 1 this wrapper, 2 whoever called querySelectorAll
const INJECTED_FRAME = /^\s*at (?:[^(]* \()?<anonymous>:\d+:\d+\)?$/;
const HL_ATTR = /^data-browser-use/;
const HL_IDS = ['browser-use-debug-highlights'];

/** The same salted FNV-1a as browserUseEngine.js and ATM's mark(). */
export function mark(kind, value) {
  const s = ENGINE_VERSION + '|' + kind + '|' + value;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
}

/** Installs the scan watch; call it as early as possible. Returns the shared state. */
export function installScanWatch() {
  if (window[SCAN_KEY]) return window[SCAN_KEY];
  const state = { iframeAt: 0, hit: false, at: null, scans: 0, onChange: null };
  Object.defineProperty(window, SCAN_KEY, { value: state });
  const native = Document.prototype.querySelectorAll;
  Document.prototype.querySelectorAll = function querySelectorAll(selector) {
    try {
      if (!state.hit && (selector === 'iframe' || selector === '*')) {
        const frames = (new Error().stack || '').split('\n');
        if (INJECTED_FRAME.test(frames[CALLER_FRAME] || '')) {
          const now = performance.now();
          state.scans++;
          if (selector === 'iframe') state.iframeAt = now;
          else if (state.iframeAt && now - state.iframeAt < PAIR_WINDOW_MS) {
            state.hit = true;
            state.at = Math.round(now);
            if (state.onChange) setTimeout(state.onChange, 0);
          }
        }
      }
    } catch (e) { /* never break the page */ }
    return native.apply(this, arguments);
  };
  return state;
}

/** Watches for Browser Use's highlight attributes and container; calls onChange when a new one appears. */
export function watchHighlights(onChange) {
  const seen = new Set();
  const note = (name) => { if (!seen.has(name)) { seen.add(name); onChange(); } };
  const scanEl = (el) => {
    if (!el || el.nodeType !== 1) return;
    for (const a of el.attributes || []) if (HL_ATTR.test(a.name)) note(a.name);
    if (HL_IDS.indexOf(el.id) >= 0) note('#' + el.id);
  };
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes' && HL_ATTR.test(m.attributeName || '')) note(m.attributeName);
      for (const n of m.addedNodes || []) {
        scanEl(n);
        if (n.querySelectorAll) for (const c of n.querySelectorAll('*')) scanEl(c);
      }
    }
  });
  mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
  return seen;
}

/** ATM's Browser Use Cloud pixel probe (lib.rs detect_browser_use_cloud), run on every platform here: the hash only. */
export function atmPixelHash() {
  try {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!g) return '-';
    const vs = g.createShader(g.VERTEX_SHADER);
    g.shaderSource(vs, 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0,1);}');
    g.compileShader(vs);
    const fs = g.createShader(g.FRAGMENT_SHADER);
    g.shaderSource(fs, 'precision mediump float;varying vec2 v;void main(){gl_FragColor=vec4(sin(v.x*7.3),'
      + 'cos(v.y*5.1),fract(v.x*v.y*13.7),1);}');
    g.compileShader(fs);
    const pr = g.createProgram(); g.attachShader(pr, vs); g.attachShader(pr, fs); g.linkProgram(pr); g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 0, 1]), g.STATIC_DRAW);
    const l = g.getAttribLocation(pr, 'p');
    g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
    g.drawArrays(g.TRIANGLES, 0, 3);
    const px = new Uint8Array(16384); g.readPixels(0, 0, 64, 64, g.RGBA, g.UNSIGNED_BYTE, px);
    const s = Array.prototype.join.call(px, ',');
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    const lc = g.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext();
    return ('0000000' + (h >>> 0).toString(16)).slice(-8);
  } catch (e) {
    return 'e';
  }
}

/** base64url of UTF-8 JSON. */
export function encode(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The compact reading: short keys, plain values beside their marks. */
export function summarize(record, verdict, extra) {
  const m = {};
  for (const x of verdict.markers || []) {
    const v = x.value === null || x.value === undefined ? null : String(x.value);
    m[x.id] = v === null ? null : [v, mark(x.id, v), x.matched === true];
  }
  const l3 = (verdict.rules || []).find((r) => r.id === 'BU-L3-1');
  const vp = (verdict.rules || []).find((r) => r.id === 'GL-VP-1');
  return {
    v: PC_VERSION, e: ENGINE_VERSION, plat: navigator.platform, persona: personaOf(record), verdict: verdict.verdict,
    l3: l3 ? l3.result : null, glvp: vp ? vp.result : null, m, px: extra.px,
    wd: navigator.webdriver === true, sw: extra.scan, hl: extra.hl, done: extra.done,
  };
}
