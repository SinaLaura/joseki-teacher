// Joseki – a tiny, dependency-free runtime: a template with {{bindings}}, <sc-if> and <sc-for>,
// rendered from Component.renderVals() and patched into the live DOM (so CSS animations keep running).
const UNLOCK_ALL = true; // set to false to unlock the joseki one after another
const STORE = 'joseki.learned';
const BEST_STORE = 'joseki.best'; // Joseki survival mode: most corners survived

class DCLogic {
  constructor(props) { this.props = props || {}; this.state = {}; this._render = null; }
  setState(p) {
    Object.assign(this.state, typeof p === 'function' ? p(this.state) : p);
    if (p && p.learned) { try { localStorage.setItem(STORE, JSON.stringify(this.state.learned)); } catch (e) { /* private mode */ } }
    if (p && 'survBest' in p) { try { localStorage.setItem(BEST_STORE, JSON.stringify(this.state.survBest)); } catch (e) { /* private mode */ } }
    if (this._render) this._render();
  }
}

const MUST = /\{\{\s*([\w.$]+)\s*\}\}/g;
const ONE = /^\s*\{\{\s*([\w.$]+)\s*\}\}\s*$/;
const get = (scope, path) => { let v = scope; for (const k of path.split('.')) { if (v == null) return undefined; v = v[k]; } return v; };
const interp = (str, scope) => str.replace(MUST, (m, p) => { const v = get(scope, p); return v == null || v === false ? '' : String(v); });

function build(node, scope, parent, path, inLoop) {
  if (node.nodeType === 3) { parent.appendChild(document.createTextNode(interp(node.nodeValue, scope))); return; }
  if (node.nodeType !== 1) return;
  const tag = node.tagName.toLowerCase();
  if (tag === 'sc-if') {
    if (get(scope, node.getAttribute('value').match(ONE)[1])) node.childNodes.forEach((c, i) => build(c, scope, parent, path + '.' + i, inLoop));
    return;
  }
  if (tag === 'sc-for') {
    const list = get(scope, node.getAttribute('list').match(ONE)[1]) || [], as = node.getAttribute('as');
    list.forEach((item, n) => { const sc = Object.create(scope); sc[as] = item; node.childNodes.forEach((c, i) => build(c, sc, parent, path + '.' + i, true)); });
    return;
  }
  const el = document.createElement(tag);
  let ident = '';
  for (const a of node.attributes) {
    if (/^on/i.test(a.name) && ONE.test(a.value)) { const fn = get(scope, a.value.match(ONE)[1]); el[a.name.toLowerCase()] = typeof fn === 'function' ? fn : null; continue; }
    const v = interp(a.value, scope);
    el.setAttribute(a.name, v);
    if (a.name === 'style' || a.name === 'aria-label') ident += v;
  }
  el.__k = inLoop ? path + '#' + ident : path;
  node.childNodes.forEach((c, i) => build(c, scope, el, path + '.' + i, false));
  parent.appendChild(el);
}

function patch(o, n) {
  if (o.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
  for (const a of n.attributes) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
  for (const a of [...o.attributes]) if (!n.hasAttribute(a.name)) o.removeAttribute(a.name);
  o.onclick = n.onclick;
  morphChildren(o, n);
}

function morphChildren(oldP, newP) {
  const olds = [...oldP.childNodes], byKey = new Map(), texts = [];
  olds.forEach(o => { if (o.__k !== undefined) { if (!byKey.has(o.__k)) byKey.set(o.__k, []); byKey.get(o.__k).push(o); } else if (o.nodeType === 3) texts.push(o); });
  let ti = 0;
  const result = [...newP.childNodes].map(n => {
    let m = null;
    if (n.__k !== undefined) { const arr = byKey.get(n.__k); if (arr && arr.length) m = arr.shift(); }
    else if (n.nodeType === 3 && ti < texts.length) m = texts[ti++];
    if (m) { patch(m, n); return m; }
    return n;
  });
  const keep = new Set(result);
  olds.forEach(o => { if (!keep.has(o)) o.remove(); });
  let ref = oldP.firstChild;
  result.forEach(nd => { if (nd === ref) ref = ref.nextSibling; else oldP.insertBefore(nd, ref); });
}

function mount(root, Comp) {
  const comp = new Comp({}), tpl = document.getElementById('tpl');
  if (location.search.includes('reset')) { try { localStorage.removeItem(STORE); localStorage.removeItem(BEST_STORE); localStorage.removeItem('joseki.mix'); } catch (e) { /* ignore */ } }
  try { const saved = JSON.parse(localStorage.getItem(STORE) || 'null'); if (saved) comp.state.learned = saved; } catch (e) { /* ignore */ }
  try { const best = JSON.parse(localStorage.getItem(BEST_STORE) || '0'); if (best > 0) comp.state.survBest = best; } catch (e) { /* ignore */ }
  const draw = () => {
    const vals = comp.renderVals(), tmp = document.createElement('div');
    tpl.content.childNodes.forEach((n, i) => build(n, vals, tmp, String(i), false));
    morphChildren(root, tmp);
    // the version label only shows on the joseki overview
    const ver = document.getElementById('ver');
    if (ver) ver.style.display = comp.state.screen === 'menu' ? '' : 'none';
  };
  comp._render = draw;
  draw();
}

const MIN_H = 790; // the tallest screen (a lesson with a two-line title) needs about this much room (in design pixels)
function fit() {
  const el = document.getElementById('fit');
  const iw = window.innerWidth, ih = window.innerHeight;
  const s = Math.min(iw / 390, ih / MIN_H, 2.4);
  el.style.height = (ih / s).toFixed(1) + 'px';
  el.style.transform = 'translate(' + ((iw - 390 * s) / 2).toFixed(1) + 'px,0) scale(' + s.toFixed(4) + ')';
}


class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { wk: 0, screen: 'menu', review: false, watchOnly: false, elim: [], flash: null, tries: 0, rd: null, sadLast: false, dir: 0, dirSet: false, jid: 'j33', learned: {}, stage: 0, intro: true, n: 1, t: 0, round: 0, w: 1, q: 0, answered: null, pts: 0, msg: '', kind: '', wrong: null };
    // Design canvas only: the boards pass start-at to open the app on a fixed screen.
    if (props && props.startAt) Object.assign(this.state, this.preset(props.startAt));
  }
  data() {
    const B = (c, r) => ({ c: c, r: r, w: false }), W = (c, r) => ({ c: c, r: r, w: true });
    return {
      j33: {
        d: 2, title: 'Star point: 3-3 invasion', short: '3-3 invasion', sub: 'Invade, block, crawl, extend', tint: '#ffe3dc',
        seq: [B(4, 4), W(3, 3), B(3, 4), W(4, 3), B(5, 4), W(6, 2)],
        why: 'White takes the corner and lives small. Black gets a strong wall.',
        tc: 'Invade the {c} corner.',
        tryW: 'White is invading Black\u2019s corner.',
        tryP: { 2: 'Block on the side you want to build.', 4: 'Extend.' },
        tb: { 2: 'White invades at 3-3. Block on the side you want to build.', 4: 'White crawls along the edge. Extend.' },
        tw: { 1: 'Invade at 3-3 in the {c} corner.', 3: 'Crawl along the edge.', 5: 'Slide with a knight\u2019s move.' },
        go: ['Play the star point.', 'Invade at 3-3.', 'Block on the side you want to build.', 'Crawl along the edge.', 'Extend.', 'Slide with a knight\u2019s move.'],
        did: ['Black played the star point.', 'White invaded at 3-3.', 'Black blocked.', 'White crawled along the edge.', 'Black extended.', 'White slid with a knight\u2019s move.'],
        ex: ['Black plays the star point.', 'White invades at 3-3 and has just enough room to live.', 'Black blocks on the side where they want to build.', 'White crawls along the edge to make room for eyes.', 'Black extends and keeps a strong wall.', 'White slides with a knight\u2019s move to settle the corner.'],
        qs: [
          { shown: 2, opts: [{ c: 5, r: 3 }, { c: 3, r: 4 }, { c: 2, r: 4 }], ok: 1, p: 'White invaded at 3-3.' },
          { shown: 4, opts: [{ c: 6, r: 5 }, { c: 5, r: 4 }, { c: 3, r: 6 }], ok: 1, p: 'White crawled along the edge.' }
        ]
      },
      j44: {
        d: 1, title: 'Star point: low approach', short: 'Low approach', sub: 'Approach, extension, slide', tint: '#e9ebf1',
        seq: [B(4, 4), W(6, 3), B(3, 6), W(4, 2), B(3, 3), W(9, 3)],
        why: 'A classic: White approaches, Black builds a base and extends.',
        tc: 'Approach the {c} corner.',
        tryW: 'White approaches Black\u2019s corner.',
        tryP: { 2: 'Extend low to the other side.', 4: 'Take the 3-3 point.' },
        tb: { 2: 'White approaches low. Extend low to the other side.', 4: 'White slides to the 2nd line. Take the 3-3 point.' },
        tw: { 1: 'Approach low in the {c} corner.', 3: 'Slide to the 2nd line.', 5: 'Extend along the edge.' },
        go: ['Play the star point.', 'Approach low.', 'Extend low to the other side.', 'Slide to the 2nd line.', 'Take the 3-3 point.', 'Extend along the edge.'],
        did: ['Black played the star point.', 'White approached low.', 'Black extended low to the other side.', 'White slid to the 2nd line.', 'Black took the 3-3 point.', 'White extended along the edge.'],
        ex: ['Black plays the star point.', 'White approaches low, a knight\u2019s move away on the 3rd line.', 'Black extends low to the other side, also a knight\u2019s move.', 'White slides onto the 2nd line.', 'Black takes the 3-3 point.', 'White extends along the edge.'],
        qs: [
          { shown: 2, opts: [{ c: 5, r: 4 }, { c: 3, r: 6 }, { c: 7, r: 3 }], ok: 1, p: 'White made a low approach.' },
          { shown: 4, opts: [{ c: 3, r: 3 }, { c: 5, r: 3 }, { c: 4, r: 6 }], ok: 0, p: 'White slid to the 2nd line.' }
        ]
      },
      j34: {
        d: 0, title: '3-4 point: small knight approach', short: 'Small knight approach', sub: 'Kick, stand, extend', tint: '#dff3e7',
        seq: [B(3, 4), W(5, 3), B(4, 3), W(5, 4), B(3, 6), W(9, 3)],
        why: 'Black kicks, so White settles on top and Black keeps sente.',
        fp: 'Play the 3-4 point in the {c} corner.',
        tc: 'Approach the 3-4 point in the {c} corner.',
        tryW: 'White approaches Black\u2019s corner.',
        tryP: { 2: 'Kick.', 4: 'Extend.' },
        tb: { 2: 'White approaches with a small knight\u2019s move. Kick.', 4: 'White stands. Extend.' },
        tw: { 1: 'Approach with a small knight\u2019s move in the {c} corner.', 3: 'Stand.', 5: 'Extend three spaces.' },
        go: ['Play the 3-4 point.', 'Approach with a small knight\u2019s move.', 'Kick.', 'Stand.', 'Extend.', 'Extend three spaces.'],
        did: ['Black played the 3-4 point.', 'White made a small knight approach.', 'Black kicked.', 'White stood.', 'Black extended.', 'White extended three spaces.'],
        ex: ['Black plays the 3-4 point.', 'White approaches with a small knight\u2019s move.', 'Black kicks.', 'White stands.', 'Black extends and keeps sente.', 'White extends three spaces along the edge.'],
        qs: [
          { shown: 2, opts: [{ c: 5, r: 2 }, { c: 4, r: 3 }, { c: 6, r: 4 }], ok: 1, p: 'White made a small knight approach.' },
          { shown: 4, opts: [{ c: 3, r: 6 }, { c: 6, r: 5 }, { c: 5, r: 5 }], ok: 0, p: 'White stood.' }
        ]
      },
      j34h: {
        d: 0, title: '3-4 point: high approach', short: 'High approach', sub: 'Attach, hane, draw back', tint: '#fbefd6',
        seq: [B(3, 4), W(5, 4), B(5, 3), W(6, 3), B(4, 3), W(6, 4), B(3, 6), W(10, 4)],
        why: 'Black takes the corner, White takes the outside.',
        fp: 'Play the 3-4 point in the {c} corner.',
        tc: 'Approach high in the {c} corner.',
        tryW: 'White makes a high approach.',
        tryP: { 2: 'Attach underneath.', 4: 'Draw back.', 6: 'Jump one space along the side.' },
        tb: { 2: 'White approaches high. Attach underneath.', 4: 'White plays a hane. Draw back.', 6: 'White connects solidly. Jump one space along the side.' },
        tw: { 1: 'Approach high in the {c} corner.', 3: 'Hane.', 5: 'Connect solidly.', 7: 'Extend three spaces.' },
        go: ['Play the 3-4 point.', 'Approach high.', 'Attach underneath.', 'Hane.', 'Draw back.', 'Connect solidly.', 'Jump one space along the side.', 'Extend three spaces.'],
        did: ['Black played the 3-4 point.', 'White approached high.', 'Black attached underneath.', 'White played a hane.', 'Black drew back.', 'White connected solidly.', 'Black jumped one space along the side.', 'White extended three spaces.'],
        ex: ['Black plays the 3-4 point.', 'White approaches high, one space away on the 4th line.', 'Black attaches underneath to protect the corner.', 'White plays a hane and takes the outside.', 'Black draws back and secures the corner.', 'White connects solidly so Black can’t cut.', 'Black jumps one space and takes the side too.', 'White extends three spaces and settles.'],
        qs: [
          { shown: 2, opts: [{ c: 4, r: 2 }, { c: 6, r: 5 }, { c: 5, r: 3 }], ok: 2, p: 'White made a high approach.' },
          { shown: 4, opts: [{ c: 4, r: 3 }, { c: 4, r: 4 }, { c: 7, r: 4 }], ok: 0, p: 'White played a hane.' },
          { shown: 6, opts: [{ c: 5, r: 6 }, { c: 3, r: 6 }, { c: 2, r: 5 }], ok: 1, p: 'White connected solidly.' }
        ]
      }
    };
  }
  seq(dir) { const q = this.data()[this.state.jid].seq; return dir ? q.map(m => ({ c: m.r, r: m.c, w: m.w })) : q; }
  mkSched() {
    const out = [];
    let pm = -1, pw = null, run = 0;
    for (let i = 0; i < 16; i++) {
      let m, w;
      do { m = 1 + Math.floor(Math.random() * 3); w = Math.random() < 0.5; } while ((m === pm && w === pw) || (w === pw && run >= 2));
      run = w === pw ? run + 1 : 1; pm = m; pw = w;
      // A both-colors corner is never also a white corner: the stones are only swapped when the player
      // practises White alone. Joseki texts name the real colors, so swapping in a both corner would mismatch.
      const b = i > 0 && Math.random() < 0.2;
      out.push({ mode: m, white: w && !b, both: b });
    }
    return out;
  }
  preset(name) {
    const lesson = (o) => Object.assign({ screen: 'lesson', intro: false, review: false }, o);
    const wrong = { c: 5, r: 5 };
    const P = {
      start: { screen: 'start' },
      'train-help': lesson({ jid: 'j44', stage: 3, t: 1, help: true, clean: 0, sched: [{ mode: 1, white: false }, { mode: 2, white: true }, { mode: 3, white: false, both: true }] }),
      'train-help-white': lesson({ jid: 'j44', stage: 3, t: 1, help: true, clean: 0, sched: [{ mode: 2, white: true }, { mode: 3, white: false, both: true }, { mode: 1, white: false }] }),
      'train-help-both': lesson({ jid: 'j44', stage: 3, t: 1, help: true, clean: 0, sched: [{ mode: 3, white: false, both: true }, { mode: 1, white: false }, { mode: 2, white: true }] }),
      'menu-progress': { screen: 'menu', learned: { j33: true } },
      picker: { screen: 'picker' },
      'intro-try': lesson({ stage: 0, intro: true }),
      'intro-watch': lesson({ stage: 1, intro: true, pts: 1 }),
      'intro-decide': lesson({ stage: 2, intro: true, pts: 2 }),
      'intro-transfer': lesson({ stage: 3, intro: true, pts: 3 }),
      try: lesson({ stage: 0, n: 1 }),
      'try-wrong': lesson({ stage: 0, n: 1, wrong: wrong, wk: 1, tries: 1, sadLast: true, kind: 'bad', msg: 'Not quite. Try again.' }),
      'try-hint': lesson({ stage: 0, n: 1, wrong: wrong, wk: 1, tries: 2, sadLast: true, kind: 'bad', msg: 'This is the spot.' }),
      watch: lesson({ stage: 1, w: 3, pts: 1 }),
      decide: lesson({ stage: 2, q: 0, pts: 2, ph: 0 }),
      'decide-wrong': lesson({ stage: 2, q: 0, pts: 2, flash: 0, elim: [0], wk: 1, kind: 'bad', msg: 'Not quite. Try again.' }),
      transfer: lesson({ stage: 3, t: 2, pts: 5, clean: 1 }),
      'transfer-web': lesson({ stage: 3, t: 6, pts: 8, clean: 1 }),
      result: { screen: 'result', pts: 10, learned: { j33: true } }
    };
    return P[name] || {};
  }
  stepBtn(i, st) {
    if (this.props.row === 'strip') return 'flex:1;min-width:0;height:44px;padding:0 0 2px;border:0;border-radius:0;box-shadow:none;background:transparent;font-family:\'Patrick Hand\',Nunito,sans-serif;font-size:19px;color:' + (i === st ? '#fff' : (i < st ? '#3b3f58' : '#9a9eb8'));
    const F = "font-family:'Patrick Hand',Nunito,sans-serif;";
    if (this.props.variant === 'b') {
      return 'flex:1;min-width:0;height:34px;padding:0 2px;' + F + 'font-size:17px;box-sizing:border-box;border:2px solid ' + (i > st ? '#aeb2c6' : '#4b4f6e') + ';border-width:2px 2.6px 2.2px 2.3px;border-radius:15px 18px 16px 17px/17px 15px 18px 16px;' + (i === st ? 'background:#4b4f6e;color:#fff' : (i < st ? 'background:transparent;color:#3b3f58' : 'background:transparent;color:#868a9c'));
    }
    return 'flex:1;min-width:0;height:38px;padding:0 0 6px;border:0;border-radius:0;box-shadow:none;' + F + 'font-size:21px;line-height:1;box-sizing:border-box;background:' + (i === st ? 'url(data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMDAgMTIiIHByZXNlcnZlQXNwZWN0UmF0aW89Im5vbmUiPjxwYXRoIGQ9Ik0xIDYuNkMyNSA1LjYgNjIgNS40IDk5IDEuNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjNGI0ZjZlIiBzdHJva2Utd2lkdGg9IjIuMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBvcGFjaXR5PSIuOTIiLz48cGF0aCBkPSJNNSA3LjRDMzQgNi42IDY0IDYgOTAgMy4yIiBmaWxsPSJub25lIiBzdHJva2U9IiM0YjRmNmUiIHN0cm9rZS13aWR0aD0iLjkiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgb3BhY2l0eT0iLjUiLz48cGF0aCBkPSJNNyAxMC42QzMwIDkuOCA2NiAxMC40IDk5LjUgNS40IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YjRmNmUiIHN0cm9rZS13aWR0aD0iMS44IiBzdHJva2UtbGluZWNhcD0icm91bmQiIG9wYWNpdHk9Ii44NSIvPjxwYXRoIGQ9Ik0xMiAxMS40QzQyIDEwLjYgNzAgMTAuNCA5MSA3LjIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzRiNGY2ZSIgc3Ryb2tlLXdpZHRoPSIuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBvcGFjaXR5PSIuNDUiLz48L3N2Zz4=) center bottom/76% 10px no-repeat' : 'transparent') + ';color:' + (i === st ? '#2d3042' : (i < st ? '#6b6f8c' : '#b3b7ca'));
  }
  pline(x0, x1, y, col, w, seed) {
    const R = (k) => { const v = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
    const f = (v) => Math.round(v * 10) / 10;
    const n = Math.max(2, Math.round((x1 - x0) / 40)), pts = [[x0, y + R(1) * 0.5]];
    for (let i = 1; i <= n; i++) pts.push([x0 + (x1 - x0) * i / n, y + R(i + 2) * 0.9]);
    let d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
    for (let i = 1; i < pts.length; i++) d += 'Q' + f((pts[i - 1][0] + pts[i][0]) / 2) + ' ' + f(pts[i - 1][1] + R(i + 9) * 0.7) + ' ' + f(pts[i][0]) + ' ' + f(pts[i][1]);
    return '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round"/><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + f(w * 0.4) + '" opacity=".45" stroke-linecap="round" transform="translate(.6 .7)"/>';
  }
  knot(x, y, r, col, fill, seed) {
    const R = (k) => { const v = Math.sin(k * 7.13 + seed * 3.7) * 9137.31; return (v - Math.floor(v)) * 2 - 1; };
    const f = (v) => Math.round(v * 10) / 10;
    let d = '';
    for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI * 2 + 0.4, rr = r + R(k % 8) * 0.6; d += (k ? 'L' : 'M') + f(x + rr * Math.cos(a)) + ' ' + f(y + rr * Math.sin(a)); }
    return '<path d="' + d + '" fill="' + fill + '" stroke="' + col + '" stroke-width="1.6" stroke-linejoin="round"/>';
  }
  stripBg(st) {
    const D = '#4b4f6e', w = 338 / 4;
    let g = '<defs><pattern id="h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(55)"><line x1="0" y1="0" x2="0" y2="6" stroke="#9a9eb8" stroke-width="1" opacity=".6"/></pattern></defs>';
    for (let i = 0; i < 4; i++) {
      const x = 1 + i * w;
      if (i < st) g += '<path d="M' + (x + 3) + ' 6Q' + (x + w / 2) + ' 4.5 ' + (x + w - 1) + ' 5.5L' + (x + w - 2) + ' 38Q' + (x + w / 2) + ' 39.5 ' + (x + 2) + ' 38.5Z" fill="url(#h)"/>';
      if (i === st) g += '<path d="M' + (x + 2) + ' 5.5Q' + (x + w / 2) + ' 3.8 ' + (x + w - 1.5) + ' 6L' + (x + w - 2.5) + ' 38.5Q' + (x + w / 2) + ' 40.2 ' + (x + 1.5) + ' 37.5Z" fill="' + D + '"/>';
    }
    g += '<path d="M14 4Q170 1.5 326 4.5Q338 5 338.5 16L338 29Q337.5 40 325 40Q170 42.5 14 39.5Q2 39 1.5 28L1.8 15Q2.2 4.2 14 4Z" fill="none" stroke="' + D + '" stroke-width="2.2" stroke-linejoin="round"/><path d="M15 5.5Q170 3.3 325 6" fill="none" stroke="' + D + '" stroke-width=".7" opacity=".4"/>';
    [[85.2, 84.1], [170.6, 168.4], [253.9, 255.6]].forEach(a => { g += '<path d="M' + a[0] + ' 4.5L' + a[1] + ' 39.5" stroke="' + D + '" stroke-width="1.8" stroke-linecap="round"/>'; });
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 44">' + g + '</svg>') + ')';
  }
  threadRowBg(sx, st) {
    const D = '#4b4f6e', L = '#c9ccd9', X = [14, 72, 132, 190];
    const g = this.pline(4, this.props.hd !== 'cur' ? 328 : 264, 44, L, 2.2, 4);
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 70">' + g + '</svg>') + ')';
  }
  inkBg() {
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 70">' + this.pline(4, 416, 44, '#4b4f6e', 1.8, 3) + '</svg>') + ')';
  }
  demoStep() {
    // Canvas-only helper: does the next sensible thing so the flow can be clicked through.
    const s = this.state, v = this.renderVals();
    if (s.screen === 'menu') return v.josekiList[0].act();
    if (s.screen === 'start') return v.begin();
    if (s.screen === 'result') return v.resultAction();
    if (s.screen !== 'lesson') return;
    if (s.intro) return v.startStage();
    if (v.showNext) return v.nextAction();
    const st = s.stage;
    if (st === 2) { const ok = this.data()[s.jid].qs[s.q].ok; return v.options[ok].pick(); }
    if (st === 0 || st === 3) {
      const key = st === 3 ? 't' : 'n', sched = s.sched || [{ mode: 1, white: false }];
      const mode = st === 3 ? sched[s.round % sched.length].mode : 0;
      const m = this.tf(this.seq(s.dir)[s[key]], mode);
      const cell = v.cells.find(c => c.label === 'Point column ' + m.c + ', row ' + m.r);
      if (cell) cell.tap();
    }
  }
  optBg(seed) {
    const R = (k) => { const v = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
    const f = (v) => Math.round(v * 10) / 10;
    const P = [];
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2 + 0.5, rr = 13.4 + R(k) * 0.45; P.push([17 + rr * Math.cos(a), 17 + rr * Math.sin(a)]); }
    const mid = (i) => { const p = P[i % 14], q = P[(i + 1) % 14]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
    let d = 'M' + f(mid(0)[0]) + ' ' + f(mid(0)[1]);
    for (let i = 1; i <= 14; i++) { const c = P[i % 14], m = mid(i); d += 'Q' + f(c[0]) + ' ' + f(c[1]) + ' ' + f(m[0]) + ' ' + f(m[1]); }
    let h = '';
    for (let k = 0; k < 7; k++) { const o = -6 + k * 5.2 + R(20 + k) * 0.8; h += '<path d="M' + f(o) + ' 34L' + f(o + 20) + ' 0" stroke="#8d91ab" stroke-width=".9" stroke-linecap="round" opacity=".55"/>'; }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><defs><clipPath id="c"><circle cx="17" cy="17" r="12.6"/></clipPath></defs><g clip-path="url(#c)">' + h + '</g><path d="' + d + 'Z" fill="none" stroke="#4b4f6e" stroke-width="1.5" stroke-linejoin="round" opacity=".8"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  todoMark(done, seed) {
    const R = (k) => { const v = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
    const f = (v) => Math.round(v * 10) / 10;
    let d = '';
    for (let k = 0; k <= 15; k++) { const a = -1.9 + k / 14 * Math.PI * 2.08, r = 11 + R(k) * 0.6; d += (k ? 'L' : 'M') + f(15 + r * Math.cos(a)) + ' ' + f(15 + r * Math.sin(a)); }
    let g = '<path d="' + d + '" fill="none" stroke="#4b4f6e" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';
    if (done) g += '<path d="M8.5 15.5Q11 17.5 13.5 21.5Q18 10 26.5 4.5" fill="none" stroke="#3f8f5f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30">' + g + '</svg>') + ')';
  }
  turnerBg() {
    // dog-ear: the corner of the page folded up, the next page showing underneath
    const D = '#4b4f6e', f = (x) => Math.round(x * 10) / 10;
    const rn = (n) => { const x = Math.sin(n * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const p1 = [132, 70], p2 = [70, 132], tip = [86 + rn(1) * 1.5, 85 + rn(2) * 1.5];
    const mid = (a, b, bow) => [f((a[0] + b[0]) / 2 + bow), f((a[1] + b[1]) / 2 + bow)];
    const c1 = mid(p1, tip, 1.2), c2 = mid(tip, p2, 1.2);
    let g = '<path d="M' + p1.join(' ') + 'L132 132L' + p2.join(' ') + 'Z" fill="#ebe4d2"/>';
    g += '<path d="M' + p1.join(' ') + 'Q' + c1.join(' ') + ' ' + tip.join(' ') + 'Q' + c2.join(' ') + ' ' + p2.join(' ') + 'Z" fill="#fffdf7"/>';
    for (let k = 0; k < 5; k++) { const t = 0.2 + k * 0.15, a = [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]; g += '<path d="M' + f(a[0] - 2.5) + ' ' + f(a[1] - 2.5) + 'L' + f(a[0] - 8 - rn(k + 20) * 3) + ' ' + f(a[1] - 8 - rn(k + 30) * 3) + '" stroke="#8d91ab" stroke-width=".8" stroke-linecap="round" opacity=".5"/>'; }
    const edge = (a, c, b, w, op, dx) => '<path d="M' + f(a[0] + dx) + ' ' + f(a[1] + dx) + 'Q' + f(c[0] + dx) + ' ' + f(c[1] + dx) + ' ' + f(b[0] + dx) + ' ' + f(b[1] + dx) + '" fill="none" stroke="' + D + '" stroke-width="' + w + '" stroke-linecap="round" opacity="' + op + '"/>';
    g += edge(p1, c1, tip, 1.8, 0.9, 0) + edge(p1, c1, tip, 0.7, 0.4, 0.7) + edge(tip, c2, p2, 1.6, 0.9, 0) + edge(tip, c2, p2, 0.7, 0.4, 0.7);
    g += edge([p1[0] + 1, p1[1] - 0.5], mid(p1, p2, 0.6), [p2[0] - 0.5, p2[1] + 1], 1.1, 0.6, 0);
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 132">' + g + '</svg>') + ')';
  }
  // Joseki survival: an index card drawn in pencil (crooked sides that overshoot a little, a faint shadow line)
  cardBg(seed, op, stretch) {
    op = op || .78;
    const D = '#4b4f6e', f = (x) => Math.round(x * 10) / 10;
    const rn = (n) => { const x = Math.sin((n + seed) * 47.3 + 2.1) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const c = [[6 + rn(1), 7 + rn(2)], [155 + rn(3), 5 + rn(4)], [156 + rn(5), 205 + rn(6)], [5 + rn(7), 206 + rn(8)]];
    let g = '<path d="M' + c.map(p => f(p[0]) + ' ' + f(p[1])).join(' L') + 'Z" fill="#fffdf6"/>';
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      const s0 = [a[0] - ux * (2 + rn(10 + k)), a[1] - uy * (2 + rn(10 + k))], s1 = [b[0] + ux * (1.5 + rn(20 + k)), b[1] + uy * (1.5 + rn(20 + k))];
      const m = [(s0[0] + s1[0]) / 2 - uy * rn(30 + k) * 3, (s0[1] + s1[1]) / 2 + ux * rn(30 + k) * 3];
      g += '<path d="M' + f(s0[0]) + ' ' + f(s0[1]) + 'Q' + f(m[0]) + ' ' + f(m[1]) + ' ' + f(s1[0]) + ' ' + f(s1[1]) + '" fill="none" stroke="' + D + '" stroke-width="' + f(1.5 + rn(40 + k) * 0.6) + '" stroke-linecap="round" opacity="' + op + '"/>';
    }
    g += '<path d="M10 209Q80 207.5 158 208M159 10Q160 110 159.5 207" fill="none" stroke="' + D + '" stroke-width="2.4" stroke-linecap="round" opacity="' + f(op * .2) + '"/>';
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 162 212"' + (stretch ? ' preserveAspectRatio="none"' : '') + '>' + g + '</svg>') + ')';
  }
  // Joseki survival: her own spider, a little rounder and plainer than the sensei: light body, dot eyes, eight curved
  // legs. When the thread breaks she lies on her back, legs up, eyes closed.
  survSpider(dead) {
    const D = '#4b4f6e', F = '#2d3042', f = (x) => Math.round(x * 10) / 10;
    let sd = dead ? 9 : 4; const R = () => { sd = sd * 16807 % 2147483647; return (sd - 1) / 2147483646; };
    let g = '';
    [-1, 1].forEach(sg => { for (let i = 0; i < 4; i++) { const sx = 32 + sg * 8, sy = 30 + i * 3, kx = 32 + sg * (20 + i * 1.5), ky = 21 + i * 7, ex = 32 + sg * (25 + (i % 2) * 3), ey = 29 + i * 9; g += '<path d="M' + sx + ' ' + sy + 'Q' + f(kx + (R() - .5) * 2) + ' ' + ky + ' ' + ex + ' ' + ey + '" fill="none" stroke="' + D + '" stroke-width="1.7" stroke-linecap="round"/>'; } });
    const n = 9, a0 = R() * 6.28, pts = [];
    for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, rr = 11 * (1 + (R() - .5) * .08); pts.push([32 + Math.cos(a) * rr, 33 + Math.sin(a) * rr]); }
    let d = 'M' + f((pts[n - 1][0] + pts[0][0]) / 2) + ' ' + f((pts[n - 1][1] + pts[0][1]) / 2);
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; d += 'Q' + f(p[0]) + ' ' + f(p[1]) + ' ' + f((p[0] + q[0]) / 2) + ' ' + f((p[1] + q[1]) / 2); }
    g += '<path d="' + d + 'Z" fill="#c9ccd9" stroke="' + D + '" stroke-width="1.6"/>';
    const face = dead
      ? '<path d="M26.5 31.5Q28 33 29.5 31.5M34.5 31.5Q36 33 37.5 31.5" fill="none" stroke="' + F + '" stroke-width="1.3" stroke-linecap="round"/><path d="M29 37.5Q30.5 36.5 32 37.6Q33.5 38.6 35 37.4" fill="none" stroke="' + F + '" stroke-width="1.2" stroke-linecap="round"/>'
      : '<circle cx="28" cy="31.5" r="1.6" fill="' + F + '"/><circle cx="36" cy="31.5" r="1.6" fill="' + F + '"/><path d="M28.5 36Q32 39.5 35.5 36" fill="none" stroke="' + F + '" stroke-width="1.3" stroke-linecap="round"/>';
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + (dead ? '<g transform="rotate(180 32 34)">' + g + '</g>' : g) + face + '</svg>') + ')';
  }
  // Joseki survival: a very faint prison wall behind the page and the play screens. No lines: the paper a touch cooler,
  // soft blotches like old plaster, two faint damp patches and a few tiny chipped spots.
  survWallBg() {
    if (this._wallBg) return this._wallBg;
    let sd = 97; const R = () => { sd = sd * 16807 % 2147483647; return (sd - 1) / 2147483646; }, f = (v) => v.toFixed(1), W = 390, H = 844;
    let o = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><defs>'
      + '<filter id="b" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 .29  0 0 0 0 .31  0 0 0 0 .43  0 0 0 .3 -.125"/></filter>'
      + '<radialGradient id="d"><stop offset="0" stop-color="#6d6a5c" stop-opacity=".035"/><stop offset="1" stop-color="#6d6a5c" stop-opacity="0"/></radialGradient>'
      + '<radialGradient id="v" cx="50%" cy="45%" r="75%"><stop offset=".6" stop-color="#4b4f6e" stop-opacity="0"/><stop offset="1" stop-color="#4b4f6e" stop-opacity=".03"/></radialGradient></defs>'
      + '<rect width="' + W + '" height="' + H + '" fill="#f4f0e6"/><rect width="' + W + '" height="' + H + '" filter="url(#b)"/>'
      + '<ellipse cx="62" cy="' + f(590 + R() * 60) + '" rx="120" ry="70" fill="url(#d)"/><ellipse cx="350" cy="' + f(180 + R() * 60) + '" rx="90" ry="140" fill="url(#d)"/>';
    for (let i = 0; i < 12; i++) {
      const x = 12 + R() * (W - 24), y = 14 + R() * (H - 28), r = .7 + R() * 1.4;
      o += '<ellipse cx="' + f(x) + '" cy="' + f(y) + '" rx="' + f(r * (1 + R() * .5)) + '" ry="' + f(r) + '" fill="#4b4f6e" opacity=".08"/><ellipse cx="' + f(x + r * .5) + '" cy="' + f(y + r * .6) + '" rx="' + f(r * .9) + '" ry="' + f(r * .5) + '" fill="#fffdf6" opacity=".45"/>';
    }
    this._wallBg = this.svgUrl(o + '<rect width="' + W + '" height="' + H + '" fill="url(#v)"/></svg>');
    return this._wallBg;
  }
  // Joseki survival: the finished joseki drawn like a sketch on paper (as on the design canvas): crooked pencil lines that
  // fade out on the open sides (see-through, so it sits on any paper), firm real edges, wobbly double-outlined stones,
  // star points where a real board has them. Used on the survival sheet and the "You could have played:" cards.
  sketchBoardBg(id, S) {
    const key = id + '|' + S; this._sk = this._sk || {}; if (this._sk[key]) return this._sk[key];
    const P = '#4b4f6e', f = (v) => v.toFixed(1), seq = this.data()[id].seq;
    let sd = 11 + id.length * 7 + id.charCodeAt(1); const R = () => { sd = sd * 16807 % 2147483647; return (sd - 1) / 2147483646; };
    const ln = (x1, y1, x2, y2, w, op) => '<path d="M' + f(x1) + ' ' + f(y1) + 'Q' + f((x1 + x2) / 2 + (R() - .5) * 1.8) + ' ' + f((y1 + y2) / 2 + (R() - .5) * 1.8) + ' ' + f(x2) + ' ' + f(y2) + '" fill="none" stroke="' + P + '" stroke-width="' + (w * (.75 + R() * .5)).toFixed(2) + '" stroke-linecap="round" opacity="' + op + '"/>';
    const blob = (x, y, r, j) => { const n = 9, pts = [], a0 = R() * 6.28; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283, rr = r * (1 + (R() - .5) * j); pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); } let d = 'M' + f((pts[n - 1][0] + pts[0][0]) / 2) + ' ' + f((pts[n - 1][1] + pts[0][1]) / 2); for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; d += 'Q' + f(a[0]) + ' ' + f(a[1]) + ' ' + f((a[0] + b[0]) / 2) + ' ' + f((a[1] + b[1]) / 2); } return d + 'Z'; };
    const n = Math.max.apply(null, seq.map(m => Math.max(m.c, m.r))) + 1, pad = S * .1, g = (S - pad) / (n - .2);
    let o = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + S + ' ' + S + '"><defs><linearGradient id="fh"><stop offset=".72" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="fv" x2="0" y2="1"><stop offset=".72" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="mh"><rect width="' + S + '" height="' + S + '" fill="url(#fh)"/></mask><mask id="mv"><rect width="' + S + '" height="' + S + '" fill="url(#fv)"/></mask></defs><g mask="url(#mh)"><g mask="url(#mv)">';
    for (let i = 0; i < n; i++) { const p = pad + i * g, e = i === 0; o += ln(e ? pad - 4 : pad, p, S - R() * g * .6, p + (R() - .5), e ? 2 : 1, e ? .9 : .6) + ln(p, e ? pad - 4 : pad, p + (R() - .5), S - R() * g * .6, e ? 2 : 1, e ? .9 : .6); }
    o += '</g></g>';
    [4, 10, 16].filter(a => a <= n).forEach(a => [4, 10, 16].filter(b => b <= n).forEach(b => { o += '<circle cx="' + f(pad + (a - 1) * g) + '" cy="' + f(pad + (b - 1) * g) + '" r="' + f(g * .12) + '" fill="' + P + '" opacity=".6"/>'; }));
    seq.forEach((m) => { const x = pad + (m.c - 1) * g, y = pad + (m.r - 1) * g, r = g * .45; o += '<path d="' + blob(x, y, r, .1) + '" fill="' + (m.w ? '#fffdf7' : P) + '" stroke="' + P + '" stroke-width="' + f(r * .14) + '"/><path d="' + blob(x + (R() - .5), y + (R() - .5), r * 1.06, .12) + '" fill="none" stroke="' + P + '" stroke-width="' + f(r * .06) + '" opacity=".5"/>'; });
    this._sk[key] = this.svgUrl(o + '</svg>');
    return this._sk[key];
  }
  // Joseki survival: the taped sheet, drawn at its real size like on the design canvas: paper, four thin light pencil
  // sides that hardly overshoot, and a faint shadow along the bottom and right edge.
  survSheetBg(W, H) {
    const key = W + 'x' + H; this._sh = this._sh || {}; if (this._sh[key]) return this._sh[key];
    let sd = 41; const R = () => { sd = sd * 16807 % 2147483647; return (sd - 1) / 2147483646; }, f = (v) => v.toFixed(1);
    const ln = (x1, y1, x2, y2, w, op) => '<path d="M' + f(x1) + ' ' + f(y1) + 'Q' + f((x1 + x2) / 2 + (R() - .5) * 1.8) + ' ' + f((y1 + y2) / 2 + (R() - .5) * 1.8) + ' ' + f(x2) + ' ' + f(y2) + '" fill="none" stroke="#4b4f6e" stroke-width="' + (w * (.75 + R() * .5)).toFixed(2) + '" stroke-linecap="round" opacity="' + op + '"/>';
    const o = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '"><path d="M6 7 L' + (W - 4) + ' 5 L' + (W - 3) + ' ' + (H - 5) + ' L5 ' + (H - 4) + 'Z" fill="#fffdf6"/>'
      + ln(3, 7, W - 2, 5, 1.3, .42) + ln(W - 4, 3, W - 3, H - 3, 1.3, .42) + ln(W - 1, H - 5, 4, H - 4, 1.3, .42) + ln(5, H - 2, 6, 4, 1.3, .42)
      + ln(10, H - 1, W - 2, H - 2, 2.2, .084) + ln(W - 1, 10, W, H - 3, 2.2, .084) + '</svg>';
    this._sh[key] = this.svgUrl(o);
    return this._sh[key];
  }
  // Joseki survival music, made in the browser (no audio files): a broken music box plays a slow minor lullaby now and
  // then, slightly out of tune, over a very quiet low hum and the odd water drip, like a basement cell. It follows the
  // phone's volume and silent switch. musicStart on a tap (browsers only allow sound after one), musicStop fades out,
  // musicFall: the music box winds down with one last low note when the thread breaks.
  musicStart() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    let m = this._mu;
    if (!m) {
      const ctx = new AC(), master = ctx.createGain(), wet = ctx.createDelay(1), fb = ctx.createGain(), tone = ctx.createBiquadFilter();
      master.gain.value = 0; master.connect(ctx.destination);
      wet.delayTime.value = .31; fb.gain.value = .32; tone.type = 'lowpass'; tone.frequency.value = 1800;
      wet.connect(tone); tone.connect(fb); fb.connect(wet); tone.connect(master);
      m = this._mu = { ctx: ctx, master: master, wet: wet, timers: [], on: false };
      document.addEventListener('visibilitychange', () => { if (!this._mu) return; if (document.hidden) this._mu.ctx.suspend(); else if (this._mu.on) this._mu.ctx.resume(); });
    }
    if (m.ctx.state !== 'running') m.ctx.resume();
    if (m.on) return;
    m.on = true;
    const ctx = m.ctx, now = ctx.currentTime;
    m.master.gain.cancelScheduledValues(now); m.master.gain.setValueAtTime(m.master.gain.value, now); m.master.gain.linearRampToValueAtTime(.9, now + 2.5);
    // the hum: two low, slightly detuned tones through a soft filter, slowly breathing
    const hum = ctx.createGain(), lp = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lfoG = ctx.createGain();
    hum.gain.value = .035; lp.type = 'lowpass'; lp.frequency.value = 220; lfo.frequency.value = .07; lfoG.gain.value = .015;
    lfo.connect(lfoG); lfoG.connect(hum.gain); hum.connect(lp); lp.connect(m.master);
    m.hum = [55, 82.6, 110.4].map((fq, i) => { const o = ctx.createOscillator(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = fq; o.detune.value = (i - 1) * 7; o.connect(hum); o.start(); return o; });
    lfo.start(); m.hum.push(lfo); m.humGain = hum;
    const later = (ms, fn) => { const h = setTimeout(() => { if (m.on) fn(); }, ms); m.timers.push(h); };
    const note = (midi, t, vol) => { // one music box note: a bright, slightly inharmonic ping that rings out
      const fq = 440 * Math.pow(2, (midi - 69) / 12), g = ctx.createGain(), det = (Math.random() - .5) * 45;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0005, t + 1.8);
      [[1, 1], [2.01, .35], [3.02, .12], [4.17, .05]].forEach(([k, a]) => { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = fq * k; o.detune.value = det; og.gain.value = a; o.connect(og); og.connect(g); o.start(t); o.stop(t + 2); });
      g.connect(m.master); g.connect(m.wet);
    };
    const tunes = [[69, 72, 76, 74, 72, 71, 69], [76, 77, 76, 72, 69, 68, 69], [72, 71, 69, 64, 65, 64], [69, 72, 71, 69, 68, 69, 76, 74]];
    let ti = 0;
    const phrase = () => { // a phrase, a little uneven in time, like a worn-out spring
      const tune = tunes[ti++ % tunes.length]; let t = ctx.currentTime + .1, step = .5;
      tune.forEach((n, i) => { note(n, t, .05 * (1 - i * .04)); t += step * (.9 + Math.random() * .25); step *= 1.02; });
      later((t - ctx.currentTime) * 1000 + 5000 + Math.random() * 6000, phrase);
    };
    const drip = () => { // a drop of water somewhere in the dark
      const t = ctx.currentTime + .02, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(1500 + Math.random() * 700, t); o.frequency.exponentialRampToValueAtTime(700, t + .05);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.028, t + .004); g.gain.exponentialRampToValueAtTime(.0005, t + .16);
      o.connect(g); g.connect(m.master); g.connect(m.wet); o.start(t); o.stop(t + .2);
      later(4000 + Math.random() * 7000, drip);
    };
    later(1500, phrase); later(3000, drip);
  }
  musicStop(sec) {
    const m = this._mu; if (!m || !m.on) return;
    m.on = false; m.timers.forEach(clearTimeout); m.timers = [];
    const t = m.ctx.currentTime, d = sec == null ? 1.2 : sec;
    m.master.gain.cancelScheduledValues(t); m.master.gain.setValueAtTime(m.master.gain.value, t); m.master.gain.linearRampToValueAtTime(0, t + d);
    const hum = m.hum; m.hum = null; setTimeout(() => { (hum || []).forEach(o => { try { o.stop(); } catch (e) { /* already stopped */ } }); }, d * 1000 + 100);
  }
  musicFall() {
    const m = this._mu; if (!m || !m.on) return;
    m.timers.forEach(clearTimeout); m.timers = [];
    const ctx = m.ctx, t = ctx.currentTime;
    // the spring runs down: three slow, sagging notes and a last low one
    [[69, 0, .045], [68, .55, .04], [65, 1.25, .035], [57, 2.2, .05]].forEach(([n, dt, v]) => {
      const fq = 440 * Math.pow(2, (n - 69) / 12), g = ctx.createGain(), o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.setValueAtTime(fq, t + dt); o.frequency.linearRampToValueAtTime(fq * .97, t + dt + 1.5);
      g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(v, t + dt + .006); g.gain.exponentialRampToValueAtTime(.0005, t + dt + 2.2);
      o.connect(g); g.connect(m.master); g.connect(m.wet); o.start(t + dt); o.stop(t + dt + 2.4);
    });
    if (m.humGain) { m.humGain.gain.setValueAtTime(m.humGain.gain.value, t); m.humGain.gain.linearRampToValueAtTime(0, t + 4); }
    setTimeout(() => { if (this._mu === m && this.state.dead) this.musicStop(1.5); }, 4200);
  }
  svgUrl(svg) { return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')'; }
  // Joseki survival: tally marks in pencil, four strokes and one across for every five corners
  tallyW(n) { return n > 0 ? Math.ceil(n / 5) * 34 + 4 : 0; }
  tallyBg(n) {
    const D = '#4b4f6e', f = (x) => Math.round(x * 10) / 10;
    const rn = (k) => { const x = Math.sin(k * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const ln = (x1, y1, x2, y2, k) => '<path d="M' + f(x1) + ' ' + f(y1) + 'Q' + f((x1 + x2) / 2 + rn(k) * 1.6) + ' ' + f((y1 + y2) / 2 + rn(k + 50) * 1.6) + ' ' + f(x2) + ' ' + f(y2) + '" fill="none" stroke="' + D + '" stroke-width="' + f(1.6 + rn(k + 90) * 0.5) + '" stroke-linecap="round" opacity=".85"/>';
    let g = '';
    for (let i = 0; i < n; i++) {
      const x0 = 6 + Math.floor(i / 5) * 34, k = i % 5;
      g += k < 4 ? ln(x0 + k * 6 + rn(i) * 0.8, 5 + rn(i + 7), x0 + k * 6 + rn(i + 3) * 1.6, 25 + rn(i + 9), i) : ln(x0 - 4, 21 + rn(i), x0 + 23, 8 + rn(i + 4), i);
    }
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + this.tallyW(n) + ' 30">' + g + '</svg>') + ')';
  }
  // Joseki survival: up to four random finished joseki for one run (all of them when there are four or fewer)
  survPick(learned) {
    const all = ['j33', 'j44', 'j34', 'j34h'].filter(id => learned && learned[id]);
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = all[i]; all[i] = all[j]; all[j] = t; }
    return all.slice(0, 4).sort((a, b) => ['j33', 'j44', 'j34', 'j34h'].indexOf(a) - ['j33', 'j44', 'j34', 'j34h'].indexOf(b));
  }
  survCorners() { const s = this.state; if (!s.mix) return 0; const L = this.data()[s.jid].seq.length; return s.round + (s.t >= L ? 1 : 0); }
  tickBox(on, seed) {
    const D = '#4b4f6e', f = (x) => Math.round(x * 10) / 10;
    const rn = (n) => { const x = Math.sin((n + seed) * 61.7 + 4.3) * 43758.5453; return x - Math.floor(x) - 0.5; };
    // a small square drawn in pencil: four slightly crooked sides that overshoot a little at the corners
    const c = [[6 + rn(1), 7 + rn(2)], [27 + rn(3), 6 + rn(4)], [28 + rn(5), 28 + rn(6)], [7 + rn(7), 27.5 + rn(8)]];
    let g = '';
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      const s0 = [a[0] - ux * (0.8 + rn(10 + k)), a[1] - uy * (0.8 + rn(10 + k))], s1 = [b[0] + ux * (1.2 + rn(20 + k)), b[1] + uy * (1.2 + rn(20 + k))];
      const m = [(s0[0] + s1[0]) / 2 - uy * rn(30 + k) * 1.6, (s0[1] + s1[1]) / 2 + ux * rn(30 + k) * 1.6];
      g += '<path d="M' + f(s0[0]) + ' ' + f(s0[1]) + 'Q' + f(m[0]) + ' ' + f(m[1]) + ' ' + f(s1[0]) + ' ' + f(s1[1]) + '" fill="none" stroke="' + D + '" stroke-width="' + f(1.5 + rn(40 + k) * 0.5) + '" stroke-linecap="round" opacity=".85"/>';
    }
    // the tick: one quick pencil stroke, drawn in when the box is ticked
    if (on) g += '<path d="M9.5 17.5Q12.5 20 15 25.5Q20 12 31 3.5" pathLength="100" fill="none" stroke="' + D + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="100" stroke-dashoffset="100"><animate attributeName="stroke-dashoffset" from="100" to="0" dur=".35s" fill="freeze"/></path>';
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34">' + g + '</svg>') + ')';
  }
  // Train freely: every ticked joseki in both mirror images is a line; a move is right if it continues a line
  // that fits all stones so far. The computer picks at random among the lines still possible.
  mixLines(mode, played) {
    const D = this.data(), out = [];
    this.state.mix.set.forEach(id => [0, 1].forEach(dir => {
      const q = D[id].seq.map(m => this.tf(dir ? { c: m.r, r: m.c, w: m.w } : m, mode));
      if (q.length > played.length && played.every((m, i) => q[i].c === m.c && q[i].r === m.r)) out.push({ jid: id, dir: dir, q: q });
    }));
    return out;
  }
  mixPlayed(mode) { const s = this.state; return this.seq(s.dir).slice(0, s.t).map(m => this.tf(m, mode)); }
  mixSched(set) {
    const out = [];
    let pm = -1, pj = null;
    for (let i = 0; i < 16; i++) {
      let m, j;
      do { m = 1 + Math.floor(Math.random() * 3); } while (m === pm);
      do { j = set[Math.floor(Math.random() * set.length)]; } while (set.length > 1 && j === pj);
      pm = m; pj = j;
      out.push({ mode: m, white: Math.random() < 0.5, jid: j });
    }
    return out;
  }
  mixCorner(sched, round) { const c = sched[round % sched.length]; return { jid: c.jid, dir: Math.random() < 0.5 ? 1 : 0, dirSet: true }; }
  quizTick() {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30"><path d="M8.5 15.5Q11 17.5 13.5 21.5Q18 10 26.5 4.5" pathLength="100" fill="none" stroke="#3f8f5f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="100" stroke-dashoffset="100"><animate attributeName="stroke-dashoffset" from="100" to="0" dur=".35s" fill="freeze"/></path></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  stoneFaces() {
    // Faces on the stones are switched off for now; set to true (or pass faces="1" on a board) to bring them back.
    return !!this.props.faces;
  }
  dirInit(jid, userWhite) {
    if (userWhite === 'both') return { dir: 0, dirSet: false };
    const J = this.data()[jid], opp = J.seq[J.d].w !== userWhite;
    return { dir: opp && Math.random() < 0.5 ? 1 : 0, dirSet: opp };
  }
  // Lines drawn from the corner: as many as the joseki needs, with at least one empty line
  // between its outermost stone (or Pick answer spot) and the open side of the board.
  gridN(jid) {
    // Survival: during play the board fits the largest joseki of the run; on "Which joseki did you play?" it shows only
    // the lines the played joseki needs, so the small board is not crowded.
    if (!jid && this.state.mix && !this.state.quiz) return Math.max.apply(null, this.state.mix.set.map(id => this.gridN(id)));
    const J = this.data()[jid || this.state.jid];
    const pts = J.seq.concat(...J.qs.map(q => q.opts));
    return Math.max(7, Math.max.apply(null, pts.map(m => Math.max(m.c, m.r))) + 1);
  }
  tf(m, mode) {
    const M = this.gridN() + 1;
    if (mode === 1) return { c: M - m.c, r: M - m.r, w: m.w };
    if (mode === 2) return { c: m.c, r: M - m.r, w: m.w };
    if (mode === 3) return { c: M - m.c, r: m.r, w: m.w };
    return m;
  }
  web(state) {
    const c = state === 0 ? '#b3b7ca' : '#4b4f6e';
    const f = (v) => Math.round(v * 10) / 10;
    const mk = (seed) => (n) => { const x = Math.sin((n + seed) * 91.7 + 17.3) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const smooth = (pts) => { let d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]); for (let i = 1; i < pts.length - 1; i++) { const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; d += 'Q' + f(pts[i][0]) + ' ' + f(pts[i][1]) + ' ' + f(m[0]) + ' ' + f(m[1]); } const l = pts[pts.length - 1]; return d + 'L' + f(l[0]) + ' ' + f(l[1]); };
    let inner;
    if (state === 2) {
      const rn = mk(11), n = 7, rings = 2, ang = [], len = [];
      for (let k = 0; k < n; k++) { ang.push((k * 360 / n - 90 + rn(k) * 8) * Math.PI / 180); len.push(12.4 + rn(k + 10) * 2.2); }
      let sp = '';
      for (let k = 0; k < n; k++) { const e = [Math.cos(ang[k]) * len[k], Math.sin(ang[k]) * len[k]]; sp += 'M' + f(rn(k + 20) * 0.5) + ' ' + f(rn(k + 30) * 0.5) + 'Q' + f(e[0] * 0.5 + rn(k + 40) * 1.2) + ' ' + f(e[1] * 0.5 + rn(k + 50) * 1.2) + ' ' + f(e[0]) + ' ' + f(e[1]); }
      let rg = '';
      for (let q = 0; q < rings; q++) {
        const r = (q + 1) / rings * 0.88; let d = '';
        for (let k = 0; k < n; k++) {
          const j = (k + 1) % n;
          const a = [Math.cos(ang[k]) * len[k] * r * (1 + rn(q * 13 + k) * 0.06), Math.sin(ang[k]) * len[k] * r * (1 + rn(q * 13 + k + 60) * 0.06)];
          const b = [Math.cos(ang[j]) * len[j] * r * (1 + rn(q * 13 + j) * 0.06), Math.sin(ang[j]) * len[j] * r * (1 + rn(q * 13 + j + 60) * 0.06)];
          const m = [(a[0] + b[0]) / 2 * 0.88 + rn(q * 7 + k) * 0.5, (a[1] + b[1]) / 2 * 0.88 + rn(q * 7 + k + 20) * 0.5];
          d += (k === 0 ? 'M' + f(a[0]) + ' ' + f(a[1]) : '') + 'Q' + f(m[0]) + ' ' + f(m[1]) + ' ' + f(b[0]) + ' ' + f(b[1]);
        }
        rg += '<path d="' + d + '" stroke-width="' + (0.95 - q * 0.08) + '" opacity="' + (0.9 - q * 0.05) + '"/>';
      }
      inner = '<g fill="none" stroke="' + c + '" stroke-linecap="round" stroke-linejoin="round"><path d="' + sp + '" stroke-width="1.2"/>' + rg + '</g>';
    } else {
      const rn = mk(1), pts = [], N = 45;
      for (let i = 0; i <= N; i++) {
        const a = i * 0.78 + rn(i) * 0.5, r = 5.2 + 3.2 * Math.sin(i * 0.55 + 1) + rn(i + 40) * 1.6;
        pts.push([Math.sin(i * 0.31 + 2) * 2.2 + Math.cos(a) * r * 1.05, Math.cos(i * 0.27 + 1) * 2.2 + Math.sin(a) * r * 0.95]);
      }
      const tail = 'M' + f(pts[N][0]) + ' ' + f(pts[N][1]) + 'Q' + f(pts[N][0] + 4) + ' ' + f(pts[N][1] + 3) + ' ' + f(pts[N][0] + 7) + ' ' + f(pts[N][1] + 2.5);
      inner = '<g fill="none" stroke="' + c + '" stroke-linecap="round" stroke-linejoin="round"><path d="' + smooth(pts) + '" stroke-width="1.15"/><path d="' + smooth(pts.map(p => [p[0] + 0.5, p[1] + 0.4])) + '" stroke-width=".5" opacity=".5"/><path d="' + tail + '" stroke-width="1"/></g>';
    }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 32 32">' + inner + '</svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  sketch(jid) {
    const L = '#7a7e9c', D = '#4b4f6e', P = '#c9ccd9';
    const st = (c, w) => ' fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"';
    const sp = (x, y, k, fill) => {
      const r = 7 * k;
      const lg = this.legs(x, y, r);
      return '<path d="' + lg + '"' + st(D, 1.4) + '/><circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + (fill ? '#fff' : '#c9ccd9') + '" stroke="' + D + '" stroke-width="1.5"/>' +
        '<circle cx="' + (x - r * 0.38) + '" cy="' + (y - r * 0.1) + '" r="' + (1.1 * k) + '" fill="' + D + '"/><circle cx="' + (x + r * 0.38) + '" cy="' + (y - r * 0.1) + '" r="' + (1.1 * k) + '" fill="' + D + '"/>' +
        '<path d="M' + (x - r * 0.25) + ' ' + (y + r * 0.35) + 'Q' + x + ' ' + (y + r * 0.6) + ' ' + (x + r * 0.25) + ' ' + (y + r * 0.35) + '"' + st(D, 1) + '/>';
    };
    const hand = (pts, w, col, seed) => {
      const R = (k) => { const v = Math.sin(k * 12.9898 + seed * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
      const f = (v) => Math.round(v * 10) / 10, L2 = [], R2 = [];
      pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let dx = b[0] - a[0], dy = b[1] - a[1]; const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
        const t = i / (pts.length - 1), ww = w * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88))) * (0.85 + 0.3 * (R(i) + 1) / 2) / 2;
        const jx = p[0] + R(i + 20) * 0.35, jy = p[1] + R(i + 30) * 0.35;
        L2.push([jx - dy * ww, jy + dx * ww]); R2.push([jx + dy * ww, jy - dx * ww]);
      });
      const path = (q) => { let d = ''; for (let i = 1; i < q.length; i++) { const m = [(q[i - 1][0] + q[i][0]) / 2, (q[i - 1][1] + q[i][1]) / 2]; d += 'Q' + f(q[i - 1][0]) + ' ' + f(q[i - 1][1]) + ' ' + f(m[0]) + ' ' + f(m[1]); } const z = q[q.length - 1]; return d + 'L' + f(z[0]) + ' ' + f(z[1]); };
      const Rr = R2.slice().reverse();
      return '<path d="M' + f(L2[0][0]) + ' ' + f(L2[0][1]) + path(L2) + 'L' + f(Rr[0][0]) + ' ' + f(Rr[0][1]) + path(Rr) + 'Z" fill="' + col + '"/>';
    };
    let g = '';
    if (jid === 'j33') {
      g += '<path d="M9 8Q10 40 8.5 91Q50 92 66 90.5"' + st(P, 2) + '/>';
      g += '<path d="M10 66Q14 70 12 76M10 76Q18 78 24 74M10 86Q22 86 26 80Q28 74 24 70"' + st(L, 1.1) + '/>';
      g += sp(21, 78, 0.8, true);
      g += '<path d="M80 12Q82 40 79 88"' + st(L, 2.2) + '/><path d="M74 24Q80 22 86 25M74 40Q80 38 86 41M74 56Q80 54 86 57M74 72Q80 70 86 73"' + st(L, 1.2) + '/>';
      g += sp(106, 50, 1.25, false);
      g += '<path d="M92 50Q86 50 85 50" stroke-dasharray="2 3"' + st(L, 1.2) + '/>';
    } else if (jid === 'j44') {
      // ground: one gently bent stroke, like in the other two sketches
      g += '<path d="M8 90.5Q58 86.5 124 91.5"' + st(P, 2) + '/>';
      g += sp(20, 22, 0.75, true);
      g += '<path d="M30 30Q40 40 46 52" stroke-dasharray="2 4"' + st(L, 1.3) + '/>';
      // the base: a loose little web, arcs that don't quite meet the ground, a slanted spoke
      g += hand([[43.5, 83], [47, 74.5], [55, 68.8], [63, 67.6], [71.5, 69.6], [78.5, 76], [80.8, 82.6]], 1.25, L, 11);
      g += hand([[50.5, 82.2], [53.5, 76.6], [61.5, 73.4], [69, 75.2], [73.6, 81.4]], 1.05, L, 13);
      g += hand([[62.4, 69.2], [62.9, 75.5], [62.2, 82.4]], 1, L, 17) + hand([[54, 71.5], [57.2, 77], [58.4, 82]], 0.8, L, 19) + hand([[71, 72], [68.4, 77.4], [67.4, 82.3]], 0.8, L, 23);
      g += sp(62, 64, 1.1, false);
      g += '<path d="M78 66Q100 62 124 66"' + st(L, 1.6) + ' stroke-dasharray="5 4"/><circle cx="124" cy="66" r="2.6" fill="' + L + '"/>';
    } else if (jid === 'j34h') {
      // Black tucked into the corner under a small web; White outside, standing on a fence it has built
      g += '<path d="M123 8Q122 40 123.5 91Q96 92 70 90.5"' + st(P, 2) + '/>';
      g += hand([[122.5, 52], [111, 57], [101.5, 68.5], [96.5, 90]], 1.2, L, 31) + hand([[122.8, 68], [114.5, 72], [109.5, 81], [108.6, 90]], 1, L, 37);
      g += hand([[122.6, 89], [113, 76.5], [104, 62]], 0.8, L, 41);
      g += sp(110, 79, 0.9, false);
      g += '<path d="M14 66Q46 62.5 82 65.5"' + st(L, 2.2) + '/><path d="M22 58Q23 66 21.5 73M38 57Q37 64 38.5 72M54 56.5Q55.5 64 54 71.5M70 57.5Q69 65 70.5 72.5"' + st(L, 1.2) + '/>';
      g += sp(46, 48, 1.15, true);
      g += '<path d="M62 42Q76 34 90 44" stroke-dasharray="2 3"' + st(P, 1.4) + '/>';
    } else {
      g += '<path d="M6 74Q60 70 112 76"' + st(L, 1.6) + '/>';
      g += sp(26, 58, 1, false);
      g += '<path d="M36 70Q40 73 46 72M38 64Q43 65 47 62"' + st(L, 1.2) + '/><path d="M2 50Q6 48 8 51M2 60Q7 60 9 62"' + st(P, 1.4) + '/>';
      g += sp(76, 50, 0.85, true);
      g += '<path d="M64 62Q76 74 90 62" stroke-dasharray="2 3"' + st(P, 1.4) + '/>';
      g += '<path d="M116 80V22" ' + st(D, 1.6) + '/><path d="M116 22Q124 20 128 26Q122 30 116 32Z" fill="' + P + '" stroke="' + D + '" stroke-width="1.3" stroke-linejoin="round"/>';
    }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 100">' + g + '</svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  legs(x, y, r) {
    // classic sketch legs, but each leg ends at its own length so the tips do not line up
    const defs = [[-0.2, -1.1, 1.8, 0.05], [0.5, -0.5, 2.2, -0.12], [0.7, 0.4, 2.05, 0.1], [0.3, 1.1, 1.6, -0.05]];
    let d = '';
    [-1, 1].forEach(sd => {
      defs.forEach((a, i) => {
        const w = i % 2 === 0 ? 1 : (sd === 1 ? 1.06 : 0.94);
        const ex = a[2] * w;
        d += 'M' + (x + sd * r * 0.8).toFixed(1) + ' ' + (y + a[0] * r * 0.5).toFixed(1) + 'Q' + (x + sd * r * ex * 0.85).toFixed(1) + ' ' + (y + a[1] * r * 1.1).toFixed(1) + ' ' + (x + sd * r * ex).toFixed(1) + ' ' + (y + a[1] * r * 1.5 + a[3] * r).toFixed(1);
      });
    });
    return d;
  }
  sketchSpider() {
    const D = '#4b4f6e', r = 8.4, k = 1.2;
    const lg = this.legs(0, 0, r);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -22 48 44"><path d="' + lg + '" fill="none" stroke="' + D + '" stroke-width="1.5" stroke-linecap="round"/><circle r="' + r + '" fill="#fff" stroke="' + D + '" stroke-width="1.6"/><circle cx="' + (-r * 0.38) + '" cy="' + (-r * 0.1) + '" r="1.3" fill="' + D + '"/><circle cx="' + (r * 0.38) + '" cy="' + (-r * 0.1) + '" r="1.3" fill="' + D + '"/><path d="M' + (-r * 0.25) + ' ' + (r * 0.35) + 'Q0 ' + (r * 0.62) + ' ' + (r * 0.25) + ' ' + (r * 0.35) + '" fill="none" stroke="' + D + '" stroke-width="1.1" stroke-linecap="round"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  boardBg(E, N) {
    N = N || 9;
    const S = 36 + (N - 1) * 38, Z = S - 18;
    // E = [top, bottom, right, left] edge present. Every line is a pencil stroke: a little crooked, with uneven pressure;
    // where the board continues, lines just stop at slightly different lengths, the pencil lifting off.
    const rn = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const f = (v) => v.toFixed(1);
    const pen = (hor, p, a, b, n, col, w, op, liftA, liftB) => {
      const N = Math.max(6, Math.round((b - a) / 22)), bow = rn(n + 1) * 2.2, L = [], R = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, along = a + (b - a) * t;
        const off = bow * 4 * t * (1 - t) + rn(n + 10 + i) * 0.7 + Math.sin(t * 9 + n) * 0.35;
        let ww = w * (0.8 + 0.35 * (rn(n + 40 + i) + 0.5));
        const ea = Math.min(1, t * (b - a) / 9), eb = Math.min(1, (1 - t) * (b - a) / 9);
        if (liftA) ww *= 0.25 + 0.75 * ea; else ww *= 0.6 + 0.4 * ea;
        if (liftB) ww *= 0.25 + 0.75 * eb; else ww *= 0.6 + 0.4 * eb;
        const q = p + off;
        L.push(hor ? [along, q - ww / 2] : [q - ww / 2, along]);
        R.push(hor ? [along, q + ww / 2] : [q + ww / 2, along]);
      }
      const path = (pts) => { let d = ''; for (let i = 1; i < pts.length; i++) { const m = [(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2]; d += 'Q' + f(pts[i - 1][0]) + ' ' + f(pts[i - 1][1]) + ' ' + f(m[0]) + ' ' + f(m[1]); } const z = pts[pts.length - 1]; return d + 'L' + f(z[0]) + ' ' + f(z[1]); };
      const Rr = R.slice().reverse();
      return '<path d="M' + f(L[0][0]) + ' ' + f(L[0][1]) + path(L) + 'L' + f(Rr[0][0]) + ' ' + f(Rr[0][1]) + path(Rr) + 'Z" fill="' + col + '" opacity="' + f(op) + '"/>';
    };
    const endA = (open, n) => open ? 18 - (7 + (rn(n) + 0.5) * 11) : 18 + rn(n) * 1.5;
    const endB = (open, n) => open ? Z + (7 + (rn(n) + 0.5) * 11) : Z + rn(n) * 1.5;
    let g = '';
    for (let k = 0; k < N; k++) {
      const p = 18 + k * 38;
      if (!(k === 0 && E[0]) && !(k === N - 1 && E[1])) g += pen(true, p, endA(!E[3], k + 60), endB(!E[2], k + 61), k * 4, '#7a7e9c', 1.1, 0.5 + (rn(k * 5 + 41) + 0.5) * 0.3, !E[3], !E[2]);
      if (!(k === 0 && E[3]) && !(k === N - 1 && E[2])) g += pen(false, p, endA(!E[0], k + 70), endB(!E[1], k + 71), k * 4 + 50, '#7a7e9c', 1.1, 0.5 + (rn(k * 5 + 43) + 0.5) * 0.3, !E[0], !E[1]);
    }
    // the real edges: a firm stroke that runs a little past the corner, plus a lighter second pass
    const ed = (hor, p, n) => {
      const sA = hor ? E[3] : E[0], sB = hor ? E[2] : E[1];
      const a = sA ? 18 - (4 + (rn(n + 3) + 0.5) * 4) : endA(true, n + 4), b = sB ? Z + (4 + (rn(n + 5) + 0.5) * 4) : endB(true, n + 6);
      return pen(hor, p, a, b, n, '#4b4f6e', 2.7, 0.92, true, true) + pen(hor, p + 1.4, a + 5, b - 9, n + 9, '#4b4f6e', 1, 0.4, true, true);
    };
    // star points: a soft pencil dot, a few small overlapping strokes, on every point where a real 19x19 board has one
    // (lines 4, 10 and 16 counted from each real edge) that lies inside the part of the board shown
    const stars = (lo, hi) => lo ? [4, 10, 16].filter(l => l <= N) : (hi ? [4, 10, 16].map(l => N - l + 1).filter(c => c >= 1) : []);
    stars(E[3], E[2]).forEach((hc, ci) => stars(E[0], E[1]).forEach((hr, ri) => {
      const hx = 18 + (hc - 1) * 38, hy = 18 + (hr - 1) * 38, o = (ci * 3 + ri) * 37;
      let d = '';
      for (let k = 0; k <= 22; k++) { const t = k / 22, a0 = t * Math.PI * 2 * 2.2 + rn(400 + o), r0 = 1.2 + 3.4 * Math.sin(Math.PI * Math.min(1, t * 1.25)) + rn(k + 410 + o) * 0.4; d += (k ? 'L' : 'M') + f(hx + Math.cos(a0) * r0) + ' ' + f(hy + Math.sin(a0) * r0); }
      g += '<circle cx="' + f(hx + rn(420 + o) * 0.4) + '" cy="' + f(hy + rn(421 + o) * 0.4) + '" r="4" fill="#4b4f6e" opacity=".25"/><path d="' + d + '" fill="none" stroke="#4b4f6e" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/>';
    }));
    if (E[0]) g += ed(true, 18, 101);
    if (E[1]) g += ed(true, Z, 111);
    if (E[2]) g += ed(false, Z, 121);
    if (E[3]) g += ed(false, 18, 131);
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + S + ' ' + S + '">' + g + '</svg>') + ')';
  }


  thumbBg(id) {
    const J = this.data()[id], f = (v) => v.toFixed(1);
    const rn = (n) => { const x = Math.sin(n * 77.7 + 5.5) * 43758.5453; return x - Math.floor(x) - 0.5; };
    // crop: from the corner edges to one line beyond the outermost stone, nothing else
    const cmax = Math.max.apply(null, J.seq.map(m => m.c)) + 1, rmax = Math.max.apply(null, J.seq.map(m => m.r)) + 1;
    const n = Math.max(cmax, rmax) - 1, cell = 40 / n, x0 = 5 + (40 - (cmax - 1) * cell) / 2, y0 = 5 + (40 - (rmax - 1) * cell) / 2;
    const px = (c) => x0 + (c - 1) * cell, py = (r) => y0 + (r - 1) * cell;
    let g = '<path d="M' + f(px(1)) + ' ' + f(py(1) + 0.4) + 'L' + f(px(cmax) + 3) + ' ' + f(py(1) - 0.3) + 'M' + f(px(1) + 0.4) + ' ' + f(py(1)) + 'L' + f(px(1) - 0.3) + ' ' + f(py(rmax) + 3) + '" fill="none" stroke="#4b4f6e" stroke-width="1.7" stroke-linecap="round"/>';
    for (let k = 2; k <= rmax; k++) g += '<path d="M' + f(px(1)) + ' ' + f(py(k) + rn(k) * 0.4) + 'L' + f(px(cmax) + 2 + rn(k + 20)) + ' ' + f(py(k) + rn(k + 10) * 0.4) + '" fill="none" stroke="#7a7e9c" stroke-width=".7" opacity=".6" stroke-linecap="round"/>';
    for (let k = 2; k <= cmax; k++) g += '<path d="M' + f(px(k) + rn(k + 30) * 0.4) + ' ' + f(py(1)) + 'L' + f(px(k) + rn(k + 40) * 0.4) + ' ' + f(py(rmax) + 2 + rn(k + 50)) + '" fill="none" stroke="#7a7e9c" stroke-width=".7" opacity=".6" stroke-linecap="round"/>';
    const sr = Math.min(2.8, cell * 0.44);
    // star points where a real board has them (lines 4, 10, 16 from the corner)
    [4, 10, 16].filter(c => c <= cmax).forEach(c => [4, 10, 16].filter(r => r <= rmax).forEach(r => { g += '<circle cx="' + f(px(c)) + '" cy="' + f(py(r)) + '" r="' + f(Math.max(0.7, cell * 0.12)) + '" fill="#4b4f6e" opacity=".55"/>'; }));
    J.seq.forEach((m, i) => {
      g += '<circle cx="' + f(px(m.c) + rn(i + 60) * 0.3) + '" cy="' + f(py(m.r) + rn(i + 70) * 0.3) + '" r="' + f(sr) + '" fill="' + (m.w ? '#fbf8ee' : '#4b4f6e') + '" stroke="#4b4f6e" stroke-width=".9"/>';
    });
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50">' + g + '</svg>') + ')';
  }
  scribbleBg(seed) {
    const rn = (n) => { const x = Math.sin((n + seed) * 53.7 + 9.1) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const f = (v) => v.toFixed(1);
    const loop = (r0, grow, a0, n, amp, off) => {
      let d = '', prev = null;
      for (let k = 0; k <= n; k++) {
        const a = a0 + k * (Math.PI * 2.25 / n), rr = r0 + grow * k / n + rn(k + off) * amp;
        const pt = [17 + Math.cos(a) * rr, 17 + Math.sin(a) * rr];
        if (!prev) d += 'M' + f(pt[0]) + ' ' + f(pt[1]); else d += 'Q' + f(prev[0]) + ' ' + f(prev[1]) + ' ' + f((prev[0] + pt[0]) / 2) + ' ' + f((prev[1] + pt[1]) / 2);
        prev = pt;
      }
      return d;
    };
    const h = [0, 1, 2, 3].map(k => 'M' + f(9 + k * 5 + rn(40 + k) * 2) + ' ' + f(24 + rn(50 + k) * 1.5) + 'L' + f(15 + k * 5 + rn(60 + k) * 2) + ' ' + f(10 + rn(70 + k) * 1.5)).join('');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><path d="' + h + '" fill="none" stroke="#7a7e9c" stroke-width=".8" opacity=".4" stroke-linecap="round"/><path d="' + loop(13.6, 1.8, -0.9, 12, 0.9, 0) + '" fill="none" stroke="#2d3042" stroke-width="1.9" stroke-linecap="round" opacity=".9"/><path d="' + loop(14.4, -1.2, 0.5, 11, 0.8, 20) + '" fill="none" stroke="#4b4f6e" stroke-width=".9" stroke-linecap="round" opacity=".55"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ') center/38px 38px no-repeat';
  }
  ringBg(color, dashed, fill, seed, big) {
    const rn = (n) => { const x = Math.sin((n + seed) * 91.3 + 3.1) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const f = (v) => v.toFixed(1);
    const blob = (r, amp, off) => {
      const pts = [];
      for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + off, rr = r + rn(k + off * 10) * amp; pts.push([17 + Math.cos(a) * rr, 17 + Math.sin(a) * rr]); }
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let d = 'M' + f(mid(pts[9], pts[0])[0]) + ' ' + f(mid(pts[9], pts[0])[1]);
      for (let k = 0; k < 10; k++) { const m = mid(pts[k], pts[(k + 1) % 10]); d += 'Q' + f(pts[k][0]) + ' ' + f(pts[k][1]) + ' ' + f(m[0]) + ' ' + f(m[1]); }
      return d + 'Z';
    };
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><path d="' + blob(14.6, 1, 0) + '" fill="' + fill + '"/><path d="' + blob(14.6, 1, 0) + '" fill="none" stroke="' + color + '" stroke-width="1.9" stroke-linecap="round"' + (dashed ? ' stroke-dasharray="4 3"' : '') + '/><path d="' + blob(14, 1.2, 0.5) + '" fill="none" stroke="' + color + '" stroke-width=".8" opacity=".5" stroke-linecap="round"' + (dashed ? ' stroke-dasharray="3 4"' : '') + '/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ') center/' + (big ? '48px 48px' : '34px 34px') + ' no-repeat';
  }
  stoneBg(white, seed, sad, noFace) {
    const rn = (n) => { const x = Math.sin((n + seed) * 91.3 + 7.7) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const f = (v) => v.toFixed(1);
    const blob = (r, amp, off) => {
      const pts = [];
      for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + off, rr = r + rn(k + off * 10) * amp; pts.push([17 + Math.cos(a) * rr, 17 + Math.sin(a) * rr]); }
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let d = 'M' + f(mid(pts[9], pts[0])[0]) + ' ' + f(mid(pts[9], pts[0])[1]);
      for (let k = 0; k < 10; k++) { const m = mid(pts[k], pts[(k + 1) % 10]); d += 'Q' + f(pts[k][0]) + ' ' + f(pts[k][1]) + ' ' + f(m[0]) + ' ' + f(m[1]); }
      return d + 'Z';
    };
    const ink = '#4b4f6e', fc = white ? '#4b4f6e' : '#f3f4f8';
    const o1 = blob(15, 1.1, 0), o2 = blob(14.4, 1.3, 0.5);
    let g = '<defs><clipPath id="c"><path d="' + o1 + '"/></clipPath></defs><path d="' + o1 + '" fill="' + (white ? '#fff' : ink) + '"/>';
    g += '<path d="' + o1 + '" fill="none" stroke="' + ink + '" stroke-width="2.1" stroke-linejoin="round" opacity=".95"/><path d="' + o2 + '" fill="none" stroke="' + (white ? '#868a9c' : '#a2a6bd') + '" stroke-width="0.9" opacity=".6" stroke-linecap="round"/>';
    if (!noFace) {
      const ex = [12 + rn(1) * 1.2, 22 + rn(2) * 1.2], ey = [15 + rn(3) * 1, 15 + rn(4) * 1], arcs = seed % 2 === 0;
      [0, 1].forEach(k => {
        if (arcs) g += '<path d="M' + f(ex[k] - 2.3) + ' ' + f(ey[k] + 1) + 'Q' + f(ex[k] + rn(5 + k) * 0.8) + ' ' + f(ey[k] - 2.8) + ' ' + f(ex[k] + 2.3) + ' ' + f(ey[k] + 0.8) + '" fill="none" stroke="' + fc + '" stroke-width="' + f(1.3 + rn(8 + k) * 0.5) + '" stroke-linecap="round"/>';
        else g += '<path d="M' + f(ex[k] - 1.5) + ' ' + f(ey[k]) + 'Q' + f(ex[k] - 1.3) + ' ' + f(ey[k] - 1.8) + ' ' + f(ex[k]) + ' ' + f(ey[k] - 1.5) + 'Q' + f(ex[k] + 1.6) + ' ' + f(ey[k] - 1.3) + ' ' + f(ex[k] + 1.5) + ' ' + f(ey[k] + 0.3) + 'Q' + f(ex[k] + 1.2) + ' ' + f(ey[k] + 1.7) + ' ' + f(ex[k] - 0.2) + ' ' + f(ey[k] + 1.5) + 'Q' + f(ex[k] - 1.6) + ' ' + f(ey[k] + 1.3) + ' ' + f(ex[k] - 1.5) + ' ' + f(ey[k]) + 'Z" fill="' + fc + '" stroke="' + fc + '" stroke-width=".5"/>';
      });
      const mx = 17 + rn(9) * 1, my = 20.4 + rn(10) * 0.8;
      const m = sad ? 'M' + f(mx - 3.4) + ' ' + f(my + 2.2) + 'Q' + f(mx + rn(11) * 0.8) + ' ' + f(my + 2 + rn(12) * 0.6) + ' ' + f(mx + 3.6) + ' ' + f(my + 2.5) : 'M' + f(mx - 3.8) + ' ' + f(my) + 'Q' + f(mx) + ' ' + f(my + 4) + ' ' + f(mx + 3.6) + ' ' + f(my + 0.2);
      g += '<path d="' + m + '" fill="none" stroke="' + fc + '" stroke-width="1.5" stroke-linecap="round"/><path d="' + m.replace('M', 'M0.5 0.7 M').replace('M0.5 0.7 ', '') + '" fill="none" stroke="' + fc + '" stroke-width=".6" opacity=".6" transform="translate(.4 .5)"/>';
    }
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34">' + g + '</svg>') + ') center/34px 34px no-repeat';
  }
  strokeBg(seed, k) {
    const rn = (n) => { const x = Math.sin((n + seed) * 91.3 + 7.7) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const f = (v) => v.toFixed(1);
    const x0 = 3 + rn(1) * 3, y0 = 30.5 + rn(2) * 3, x3 = 31 + rn(3) * 3, y3 = 3.5 + rn(4) * 3;
    const dx = x3 - x0, dy = y3 - y0, len = Math.sqrt(dx * dx + dy * dy), nx = -dy / len, ny = dx / len;
    const bow = (rn(5) < 0 ? -1 : 1) * (0.3 + Math.abs(rn(5)) * 1.2);
    const N = 14, c = [], L = [], R = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, wob = Math.sin(t * 6 + seed) * 0.3 + Math.sin(t * 13 + seed * 2) * 0.12;
      const off = bow * 4 * t * (1 - t) + wob * Math.sin(Math.PI * t);
      const px = x0 + dx * t + nx * off, py = y0 + dy * t + ny * off;
      const w = 0.4 + 0.45 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.05)), 0.6) + 0.1 * Math.sin(t * 7 + seed);
      c.push([px, py]); L.push([px + nx * w, py + ny * w]); R.push([px - nx * w, py - ny * w]);
    }
    const sm = (pts, first) => { let d = ''; for (let i = 0; i < pts.length - 1; i++) { const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; d += (i === 0 && first ? 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]) : '') + 'Q' + f(pts[i][0]) + ' ' + f(pts[i][1]) + ' ' + f(m[0]) + ' ' + f(m[1]); } return d + 'L' + f(pts[pts.length - 1][0]) + ' ' + f(pts[pts.length - 1][1]); };
    const shape = sm(L, true) + sm(R.slice().reverse(), false).replace(/^/, '') + 'Z';
    const center = sm(c, true);
    const stroke = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><defs><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="34" height="34"><path d="' + center + '" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-dasharray="70" stroke-dashoffset="70"><animate attributeName="stroke-dashoffset" from="70" to="0" begin="0.2s" dur="0.45s" fill="freeze"/></path></mask></defs><path d="' + shape + '" fill="#c4513f" opacity=".92" mask="url(#m)"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(stroke.replace('<defs>', '<!--' + k + '--><defs>')) + ') center/34px 34px no-repeat';
  }
  hintBg(seed) {
    const rn = (n) => { const x = Math.sin((n + seed) * 91.3 + 7.7) * 43758.5453; return x - Math.floor(x) - 0.5; };
    const f = (v) => v.toFixed(1);
    const pts = [];
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + 0.3, rr = 14.5 + rn(k) * 1.1; pts.push([17 + Math.cos(a) * rr, 17 + Math.sin(a) * rr]); }
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let d = 'M' + f(mid(pts[9], pts[0])[0]) + ' ' + f(mid(pts[9], pts[0])[1]);
    for (let k = 0; k < 10; k++) { const m = mid(pts[k], pts[(k + 1) % 10]); d += 'Q' + f(pts[k][0]) + ' ' + f(pts[k][1]) + ' ' + f(m[0]) + ' ' + f(m[1]); }
    d += 'Z';
    let g = '<defs><clipPath id="h"><path d="' + d + '"/></clipPath></defs>';
    g += '<path d="' + d + '" pathLength="100" fill="none" stroke="#7a7e9c" stroke-width="1.2" stroke-linecap="round" opacity=".7" stroke-dasharray="100" stroke-dashoffset="100"><animate attributeName="stroke-dashoffset" from="100" to="0" begin="1.35s" dur="0.6s" fill="freeze"/></path>';
    g += '<g clip-path="url(#h)">';
    for (let k = 0; k < 7; k++) {
      const off = -8 + k * 5 + rn(20 + k) * 1.2, len = 40;
      g += '<path d="M' + f(off) + ' ' + f(34) + 'L' + f(off + 22 + rn(30 + k)) + ' ' + f(-2) + '" fill="none" stroke="#8d91ab" stroke-width="0.8" stroke-linecap="round" opacity=".45" stroke-dasharray="46" stroke-dashoffset="46"><animate attributeName="stroke-dashoffset" from="46" to="0" begin="' + (1.8 + k * 0.08).toFixed(2) + 's" dur="0.12s" fill="freeze"/></path>';
    }
    g += '</g>';
    return 'url(data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34">' + g + '</svg>') + ') center/34px 34px no-repeat';
  }
  arrowBg() {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 40"><path d="M6 3Q24 6 26 22Q27 29 24 33" fill="none" stroke="#4b4f6e" stroke-width="1.8" stroke-linecap="round"/><path d="M17 29L24 34.5L28.5 26.5" fill="none" stroke="#4b4f6e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 5Q23 8.5 24.6 22" fill="none" stroke="#7a7e9c" stroke-width=".8" opacity=".6" stroke-linecap="round"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  threadBg() {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 6 22"><path d="M3 0Q4.6 3 2.6 6T3.4 12T2.7 17T3 22" fill="none" stroke="#4b4f6e" stroke-width="1.5" stroke-linecap="round"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  linkBg(on) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 8"><path d="M0.5 4.1L11.5 3.9" fill="none" stroke="' + (on ? '#4b4f6e' : '#aeb2c6') + '" stroke-width="1.8" stroke-linecap="round"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  barSvg(dark) {
    const d1 = 'M2 4.7C34 3.1 70 5.8 118 4.3S196 2.7 244 4.6S312 5.6 340 3.7';
    const d2 = 'M5 5.1C52 3.9 92 5.3 142 4.5S228 3.4 284 4.9S326 4.1 338 4.5';
    const d3 = 'M30 3.6C70 4.6 104 3.4 150 3.9';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 342 8"><path d="' + d1 + '" fill="none" stroke="' + (dark ? '#4b4f6e' : '#c9ccd9') + '" stroke-width="' + (dark ? 2.7 : 2.5) + '" stroke-linecap="round"/><path d="' + d2 + '" fill="none" stroke="' + (dark ? '#7a7e9c' : '#aeb2c6') + '" stroke-width="1.1" stroke-linecap="round" opacity=".75"/><path d="' + d3 + '" fill="none" stroke="' + (dark ? '#4b4f6e' : '#aeb2c6') + '" stroke-width=".8" stroke-linecap="round" opacity=".5"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  trackBg() {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 6" preserveAspectRatio="none"><path d="M2 3Q40 1.6 80 3.2T160 2.8T240 3.3T298 3" fill="none" stroke="#c9ccd9" stroke-width="2.6" stroke-linecap="round"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  thinker() {
    const half = '<path d="M10 -6Q20 -16 25 -8M13 -1Q22 -6 26 4M13 5Q21 8 25 15M9 10Q15 17 18 24" fill="none" stroke="#3a3a4c" stroke-width="3" stroke-linecap="round"/>';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-27 -44 94 71">' + half + '<g transform="scale(-1 1)">' + half + '</g><circle r="15" fill="#3a3a4c"/>' +
      '<circle cx="-6.5" cy="-1" r="4.4" fill="#fff"/><circle cx="6.5" cy="-1" r="4.4" fill="#fff"/><circle cx="-4.5" cy="-3" r="2.5" fill="#23232f"/><circle cx="8.5" cy="-3" r="2.5" fill="#23232f"/><circle cx="-3.6" cy="-4" r="1" fill="#fff"/><circle cx="9.4" cy="-4" r="1" fill="#fff"/>' +
      '<path d="M-10.5 -8.5Q-6.5 -10.5 -3 -9M3 -10Q7 -11.5 10.5 -8" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>' +
      '<ellipse cx="-11.5" cy="5.5" rx="2.8" ry="1.8" fill="#f2a29b"/><ellipse cx="11.5" cy="5.5" rx="2.8" ry="1.8" fill="#f2a29b"/><path d="M-2.5 7.5Q0 6.5 3 8" fill="none" stroke="#23232f" stroke-width="1.4" stroke-linecap="round"/>' +
      '<circle cx="21" cy="-17" r="2.2" fill="#c9ccd9"/><circle cx="27" cy="-24" r="3.2" fill="#c9ccd9"/><ellipse cx="45" cy="-31" rx="14" ry="9.5" fill="#eceef3" stroke="#c9ccd9" stroke-width="1.5"/><circle cx="39" cy="-31" r="1.8" fill="#4b4f6e"/><circle cx="45" cy="-31" r="1.8" fill="#4b4f6e"/><circle cx="51" cy="-31" r="1.8" fill="#4b4f6e"/></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  spider(white, sad, opt) {
    opt = opt || {};
    const th = opt.thread || 0;
    const leg = '#3a3a4c', body = white ? '#fffdf7' : '#3a3a4c', ol = white ? ' stroke="#3a3a4c" stroke-width="1.6"' : '';
    const half = opt.cute ? '<path d="M9 -3Q17 -6 20 4Q21 12 20 21M10 4Q19 5 24 12Q25 17 25 21M6 8Q10 11 12 16L12 21" fill="none" stroke="' + leg + '" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>' : '<path d="M10 -6Q20 -16 25 -8M13 -1Q22 -6 26 4M13 5Q21 8 25 15M9 10Q15 17 18 24" fill="none" stroke="' + leg + '" stroke-width="3" stroke-linecap="round"/>';
    const eyeStroke = white ? ' stroke="#3a3a4c" stroke-width="1"' : '';
    const mouth = sad ? 'M-3 8.5Q0 5 3 8.5' : 'M-3 5.5Q0 9 3 5.5';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 54 ' + (54 + th) + '">' + (th ? '<path d="M27 0V' + (th + 14) + '" stroke="#3a3a4c" stroke-width="1.6" stroke-linecap="round"/>' : '') + '<g transform="translate(27 ' + (27 + th) + ')' + (opt.bare ? ' scale(1.13)' : '') + '">' + (opt.bare ? '' : half + '<g transform="scale(-1 1)">' + half + '</g>') + '<circle r="15" fill="' + body + '"' + ol + '/>' +
      '<circle cx="-6.5" cy="-1" r="4.4" fill="#fff"' + eyeStroke + '/><circle cx="6.5" cy="-1" r="4.4" fill="#fff"' + eyeStroke + '/><circle cx="-6" cy="0" r="2.5" fill="#23232f"/><circle cx="7" cy="0" r="2.5" fill="#23232f"/><circle cx="-5" cy="-1" r="1" fill="#fff"/><circle cx="8" cy="-1" r="1" fill="#fff"/>' +
      '<ellipse cx="-11.5" cy="5.5" rx="2.8" ry="1.8" fill="#f2a29b"/><ellipse cx="11.5" cy="5.5" rx="2.8" ry="1.8" fill="#f2a29b"/><path d="' + mouth + '" fill="none" stroke="#23232f" stroke-width="1.4" stroke-linecap="round"/></g></svg>';
    return 'url(data:image/svg+xml;base64,' + btoa(svg) + ')';
  }
  mk(c, r, kind, label, o) {
    o = o || {};
    const x = 18 + (c - 1) * 38 - 17, y = 18 + (r - 1) * 38 - 17;
    let mouth = 'display:none';
    let s = 'position:absolute;width:34px;height:34px;border-radius:17px;box-sizing:border-box;left:' + x + 'px;top:' + y + 'px;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:800;';
    let eyes = 'display:none';
    if (kind === 'b' || kind === 'w') {
      const col = kind === 'w' ? '#4b4f6e' : '#fff';
      s += 'background:' + this.stoneBg(kind === 'w', c * 7 + r * 3, !!o.sad, !this.stoneFaces()) + ';border-radius:0;';
      eyes = 'position:absolute;left:9px;top:11px;width:4px;height:4px;border-radius:2px;background:' + col + ';box-shadow:12px 0 0 ' + col + ';animation:blink 4s ' + (((c * 7 + r * 3) % 30) / 10) + 's infinite;';
      mouth = o.sad ? 'position:absolute;left:12px;top:22px;width:10px;height:5px;box-sizing:border-box;border-top:2px solid ' + col + ';border-radius:10px 10px 0 0;' : 'position:absolute;left:12px;top:19px;width:10px;height:5px;box-sizing:border-box;border-bottom:2px solid ' + col + ';border-radius:0 0 10px 10px;';
      eyes = 'display:none'; mouth = 'display:none';
      if (o.anim) s += 'animation:' + o.anim + ';';
    } else if (kind === 'mark') s = 'position:absolute;pointer-events:none;width:48px;height:48px;left:' + (x - 7) + 'px;top:' + (y - 7) + 'px;background:' + this.ringBg('#c4513f', false, 'rgba(0,0,0,0)', c * 3 + r, true) + ';';
    else if (kind === 'opt') s += 'border-radius:0;background:' + this.ringBg('#4b4f6e', true, 'rgba(255,255,255,.6)', c + r) + ';';
    else if (kind === 'optb') s += 'border-radius:0;opacity:.4;background:' + this.stoneBg(false, 1, false, true) + ';';
    else if (kind === 'optw') s += 'border-radius:0;opacity:.55;background:' + this.stoneBg(true, 1, false, true) + ';';
    else if (kind === 'ok') s += 'border-radius:0;background:' + this.ringBg('#2f9e6a', false, 'rgba(47,158,106,.35)', c + r) + ';';
    else if (kind === 'bad' || kind === 'wrong') s += 'border-radius:0;background:' + this.stoneBg(!!o.white, c + r, false, true) + ';' + (o.stay ? '' : 'animation:' + (o.k % 2 ? 'fade' : 'fade2') + ' .35s .95s forwards;');
    else if (kind === 'strike') s += 'border-radius:0;pointer-events:none;background:' + this.strokeBg(c + r, o.k) + ';' + (o.stay ? '' : 'animation:' + (o.k % 2 ? 'fade' : 'fade2') + ' .35s .95s forwards;');
    else if (kind === 'q') s += 'pointer-events:none;border-radius:0;font-family:\'Patrick Hand\',Nunito,sans-serif;font-weight:400;font-size:24px;line-height:1;color:#4b4f6e;--rot:' + ((c * 7 + r * 3) % 3 - 1) * 6 + 'deg;transform:rotate(var(--rot));padding-bottom:2px;';
    else if (kind === 'hint') s += 'border-radius:0;pointer-events:none;background:' + this.hintBg(c * 3 + r) + ';';
    else if (kind === 'ghost') s += 'border-radius:0;background:' + this.scribbleBg(c * 5 + r) + ';';
    if (o.anim && kind !== 'b' && kind !== 'w') s += 'animation:' + o.anim + ';';
    return { style: s, eyes: eyes, mouth: mouth, label: label || '', num: o.num && (kind === 'b' || kind === 'w') ? String(o.num) : '', numStyle: o.num && (kind === 'b' || kind === 'w') ? 'position:absolute;right:-6px;top:-10px;z-index:2;font-family:\'Patrick Hand\',Nunito,sans-serif;font-size:15px;line-height:1;color:#4b4f6e;background:#faf6ec;padding:0 2px;border-radius:4px' : 'display:none' };
  }
  tap(key, mode, par, c, r) {
    if (this.state.mix && key === 't') {
      if (this.state.dead) return;
      const n0 = this.state.t, played = this.mixPlayed(mode), lines = this.mixLines(mode, played), fit = lines.filter(l => l.q[n0].c === c && l.q[n0].r === r);
      if (played.some(m => m.c === c && m.r === r)) return;
      if (n0 >= this.data()[this.state.jid].seq.length || (par !== 2 && n0 % 2 !== par)) return; // not the player's turn
      if (fit.length) { const l = fit[Math.floor(Math.random() * fit.length)]; Object.assign(this.state, { jid: l.jid, dir: l.dir, dirSet: true }); }
      else {
        // Joseki survival: one move that isn't a joseki move ends the run. The thread breaks, and the board
        // shows the joseki moves that would have fitted (every line still possible).
        const ids = [], spots = [];
        lines.forEach(l => { if (!ids.includes(l.jid)) ids.push(l.jid); const q = l.q[n0]; if (!spots.some(p => p.c === q.c && p.r === q.r)) spots.push({ c: q.c, r: q.r }); });
        this.musicFall();
        this.setState({ dead: { ids: ids, spots: spots }, deadShow: false, survBest: Math.max(this.state.survBest || 0, this.survCorners()), wk: (this.state.wk || 0) + 1, wrong: { c: c, r: r }, msg: '', kind: '', tries: 0 });
        return;
      }
    }
    const s = this.state, J = this.data()[s.jid];
    const mk = (dir) => this.seq(dir).map(m => this.tf(m, mode));
    const seq = mk(s.dir);
    const n = s[key];
    if (n >= J.seq.length || (par !== 2 && n % 2 !== par)) return;
    if (seq.slice(0, n).some(m => m.c === c && m.r === r)) return;
    let ok = seq[n].c === c && seq[n].r === r, dir = s.dir;
    if (!ok && n === J.d && !s.dirSet) { const alt = mk(1 - s.dir)[n]; if (alt.c === c && alt.r === r) { ok = true; dir = 1 - s.dir; } }
    if (!ok) {
      const tries = s.tries + 1;
      const rd0 = key === 't' && s.rd && s.rd.r === s.round ? s.rd : { r: s.round, p: 0, bad: false };
      const lose = key === 't' && !rd0.bad;
      this.setState(Object.assign({ help: key === 't' ? true : s.help, wk: (s.wk || 0) + 1, tries: tries, wrong: { c: c, r: r }, kind: 'bad', msg: tries >= 2 ? 'Try the sketched spot.' : (s.mix ? 'That’s not one of your joseki.' : 'Not quite. Try again.') }, key === 't' ? { rd: { r: s.round, p: 0, bad: true }, pts: s.pts - (lose ? rd0.p : 0) } : {}));
      setTimeout(() => { const w = this.state.wrong; if (w && w.c === c && w.r === r) this.setState({ wrong: null }); }, 1400);
      return;
    }
    const first = s.tries === 0;
    const rd1 = key === 't' && s.rd && s.rd.r === s.round ? s.rd : { r: s.round, p: 0, bad: false };
    const gain = first && !rd1.bad ? 1 : 0;
    const upd = { dir: dir, dirSet: s.dirSet || n === J.d, tries: 0, sadLast: !first, wrong: null, msg: first ? 'Correct!' : 'Got it.', kind: 'ok', pts: s.pts + gain };
    if (key === 't') upd.rd = { r: s.round, p: rd1.p + gain, bad: rd1.bad };
    upd[key] = n + 1;
    this.setState(upd);
  }
  // One pending timer per name (White's auto move, the Pick steps, the stage intro). A new key replaces the old
  // timer and stopTimer cancels it, so a timer never fires into a state it wasn't set for, and the same step
  // (e.g. White's first move after restarting Try) is always armed again.
  later(name, key, ms, fn) {
    const T = this._tm || (this._tm = {});
    if (T[name] && T[name].key === key) return;
    if (T[name]) clearTimeout(T[name].h);
    T[name] = { key: key, h: setTimeout(() => { T[name] = null; fn(); }, ms) };
  }
  stopTimer(name) { const T = this._tm; if (T && T[name]) { clearTimeout(T[name].h); T[name] = null; } }
  tagline() {
    // Shown at the top of the joseki overview. A new line is picked each time the overview opens,
    // never the same one twice in a row.
    const lines = [
      'Learn joseki from an eight-legged master (me)',
      'Spin your way through joseki',
      "I'm your friendly neighborhood joseki master",
      'Weaving your way to better Go',
      "Don't get tangled in joseki",
      'Welcome to my web of joseki wisdom',
      'The corner is my domain'
    ];
    if (this.state.screen === 'menu' && this._lastScreen !== 'menu' && this._lastScreen !== 'mix') {
      let k;
      do { k = Math.floor(Math.random() * lines.length); } while (k === this._tag);
      this._tag = k;
    }
    this._lastScreen = this.state.screen;
    return lines[this._tag || 0];
  }
  renderVals() {
    const tagline = this.tagline();
    const s = this.state, st = s.stage, J = this.data()[s.jid], seq = this.seq(st === 0 || st === 3 ? s.dir : 0);
    const sched = s.sched || [{ mode: 1, white: false }];
    const rnd = sched[s.round % sched.length];
    const corners = ['top-left', 'bottom-right', 'bottom-left', 'top-right'];
    const mode = st === 3 ? rnd.mode : 0;
    const cornerName = corners[mode];
    const key = st === 3 ? 't' : 'n';
    const nn = s[key];
    const goal = 10;
    const both = st === 3 && !s.review && !!rnd.both;
    const white = st === 3 && !s.review && !!rnd.white && !both;
    const par = both ? 2 : (white ? 1 : 0);
    const thr = (this.props.row || 'thread') === 'thread';
    const cornerBad = st === 3 && !!(s.rd && s.rd.r === s.round && s.rd.bad);
    const cleanNow = st === 3 && !s.review && s.t >= J.seq.length && !cornerBad;
    const cleanTot = st === 3 ? (s.clean || 0) + (cleanNow ? 1 : 0) : 0;
    const passed = thr ? cleanTot >= 3 : s.pts >= 10;
    const autoWait = s.screen === 'lesson' && !s.intro && (st === 0 || st === 3) && nn < J.seq.length && par !== 2 && nn % 2 !== par && !s.wrong;
    const ak = [s.jid, st, s.round, nn, s.review].join('|');
    if (autoWait) this.later('auto', ak, 1200, () => { const t = this.state, k2 = t.stage === 3 ? 't' : 'n'; if ([t.jid, t.stage, t.round, t[k2], t.review].join('|') === ak && !t.intro && t.screen === 'lesson') { if (t.mix && k2 === 't') { const ls = this.mixLines(mode, this.mixPlayed(mode)); const l = ls[Math.floor(Math.random() * ls.length)]; if (l) Object.assign(this.state, { jid: l.jid, dir: l.dir }); } this.setState({ [k2]: t[k2] + 1 }); } }); else this.stopTimer('auto');
    const stagesL = ['Try', 'Learn', 'Pick', 'Train'];
    const rvStart = (stg) => () => this.setState(Object.assign({ screen: 'lesson', review: true, stage: stg, intro: false, n: 1, t: 0, round: 0, w: 1, q: 0, ph: 0, answered: null, elim: [], flash: null, pts: 0, msg: '', kind: '', wrong: null, tries: 0, rd: null, sadLast: false }, this.dirInit(s.jid, false)));
    const stages = stagesL.map((l, i) => ({
      act: s.review ? rvStart(i) : () => { const sc = this.mkSched(); this.setState(Object.assign({ review: false, stage: i, intro: true, n: 1, t: 1, round: 0, sched: sc, w: 1, q: 0, ph: 0, answered: null, elim: [], flash: null, msg: '', kind: '', wrong: null, tries: 0, rd: null, sadLast: false }, this.dirInit(s.jid, i === 3 && sc[0].white))); }, cursor: 'pointer',
      label: l,
      btn: this.stepBtn(i, st),
      hasLink: this.props.variant === 'b' && i < 3,
      link: 'flex:none;width:12px;height:8px;background:' + this.linkBg(i < st) + ' center/12px 8px no-repeat'
    }));
    const pips = [];
    const passedNow = !s.review && passed;
    const barPct = s.screen === 'result' ? 88 : Math.max(0, Math.min(100, s.pts / (s.review ? ({ 0: 2, 2: 3, 3: 3 }[st] || 3) : 16) * 100));
    const webOn = !s.review && barPct > 62.6;
    for (let i = 0; i < goal; i++) {
      const on = i < s.pts;
      pips.push({ style: 'flex:1;min-width:0;height:16px;border-radius:8px;' + (on ? 'background:' + (passedNow ? '#2f9e6a' : '#4b4f6e') + ';' + (i === s.pts - 1 ? 'animation:pop .45s ease-out;' : '') : 'background:#eceef3;') });
    }
    const E = { 'top-left': [1, 0, 0, 1], 'bottom-right': [0, 1, 1, 0], 'bottom-left': [0, 1, 0, 1], 'top-right': [1, 0, 1, 0] }[cornerName];
    const eb = 'position:absolute;background:#6b4f1d;border-radius:2px;';
    const edges = [
      E[0] ? { style: eb + 'left:16px;top:16px;width:308px;height:4px' } : null,
      E[1] ? { style: eb + 'left:16px;top:320px;width:308px;height:4px' } : null,
      E[2] ? { style: eb + 'left:320px;top:16px;width:4px;height:308px' } : null,
      E[3] ? { style: eb + 'left:16px;top:16px;width:4px;height:308px' } : null
    ].filter(Boolean);
    const gN = this.gridN(), gS = 36 + (gN - 1) * 38, L = J.seq.length;
    // The board is laid out on a 38 px grid of gN lines and then scaled to the usual 340 px.
    const boardStyle = 'width:' + gS + 'px;height:' + gS + 'px;zoom:' + (340 / gS).toFixed(4) + ';position:relative;flex:none;background:' + this.boardBg(E, gN) + ' center/' + gS + 'px ' + gS + 'px no-repeat';
    const gridStyle0 = 'position:absolute;left:18px;top:18px;width:304px;height:304px;box-sizing:border-box;border:1px solid #a98a4e;background-image:linear-gradient(#a98a4e 1px,transparent 1px),linear-gradient(90deg,#a98a4e 1px,transparent 1px);background-size:38px 38px';
    let showQuiz = false, quizItems = [], showMore = false, moreAction = null, items = [], cells = [], prompt = '', showNext = false, nextLabel = '', nextAction = null, showOptions = false, options = [];
    const mkCells = () => {
      const out = [];
      for (let r = 1; r <= gN; r++) for (let c = 1; c <= gN; c++) {
        out.push({ label: 'Point column ' + c + ', row ' + r, tap: () => this.tap(key, mode, par, c, r), style: 'position:absolute;border:0;background:transparent;padding:0;width:38px;height:38px;left:' + (18 + (c - 1) * 38 - 19) + 'px;top:' + (18 + (r - 1) * 38 - 19) + 'px' });
      }
      return out;
    };
    let swap = false;
    // Joseki texts (fp, tc, tb, tw, ex, tryP) always name the real colors. When the stones are shown swapped
    // (player practises White but sees Black), the words Black/White are swapped too, so text and stones match.
    // both colours: the first two instructions name the colour once ("Approach low as White."), then plain instructions
    const asCol = (i, col) => J.go[i].replace(/\.$/, '') + ' as ' + col + '.';
    const say = (t) => !t ? t : (swap ? t.replace(/\b(Black|White|black|white)\b/g, (w) => ({ Black: 'White', White: 'Black', black: 'white', white: 'black' })[w]) : t);
    const stoneItems = (list, sadIdx, hopIdx, numbered) => list.map((m, i) => this.mk(m.c, m.r, m.w !== swap ? 'w' : 'b', '', { num: numbered ? i + 1 : 0, sad: i === sadIdx, anim: i === list.length - 1 || i === hopIdx ? (i === hopIdx && s.kind === 'ok' ? 'drop .4s ease-out, hop .5s ease-in-out .45s 2' : (i === list.length - 1 ? 'drop .4s ease-out' : '')) : '' }));
    const enter = (stage) => ({ w: 1, ph: 0, help: false, went: Object.assign({}, s.went, { [stage - 1]: true }), exiting: false, clean: 0, elim: [], flash: null, tries: 0, rd: null, sadLast: false, stage: stage, intro: true, msg: '', kind: '', wrong: null });
    const mixNext = (extra) => this.setState(Object.assign({ quiz: null, tries: 0, rd: null, sadLast: false, t: 1, clean: cleanTot, help: cornerBad, round: s.round + 1, msg: '', kind: '', wrong: null }, this.mixCorner(sched, s.round + 1), extra || {}));
    if (st === 0 || st === 3) {
      swap = white;
      const list = seq.slice(0, nn).map(m => this.tf(m, mode));
      const lastUser = par === 2 || nn % 2 !== par ? nn - 1 : nn - 2;
      items = stoneItems(list, s.sadLast ? lastUser : -1, s.kind === 'ok' && !s.sadLast ? lastUser : -1);
      if (s.wrong && !list.some(m => m.c === s.wrong.c && m.r === s.wrong.r)) { const ww = seq[Math.min(nn, seq.length - 1)].w !== swap; items.push(this.mk(s.wrong.c, s.wrong.r, 'wrong', '', { white: ww, k: s.wk, stay: !!s.dead }), this.mk(s.wrong.c, s.wrong.r, 'strike', '', { k: s.wk, stay: !!s.dead })); }
      if (s.dead) s.dead.spots.forEach(p => items.push(this.mk(p.c, p.r, 'hint', '', { anim: 'fadein .5s ease .5s both' })));
      if (nn < L && !s.dead) cells = mkCells();
      if (s.tries >= 2 && nn < L && (par === 2 || nn % 2 === par)) { const g = this.tf(seq[nn], mode); items.push(this.mk(g.c, g.r, 'hint')); }
      const T = st === 3;
      const nextCorner = corners[1 + ((s.round + 1) % 3)];
      const waiting = nn < L && par !== 2 && nn % 2 !== par;
      if (s.mix && s.dead) prompt = s.deadShow ? 'You could have played:' : '';
      else if (waiting) prompt = 'White is thinking …';
      else if (T && both && nn < L) prompt = nn === 0 ? say(J.fp || 'Play the star point in the {c} corner.').replace('{c}', cornerName) : (nn === 1 ? (J.go ? asCol(1, 'White') : say(J.tc).replace('{c}', cornerName)) : (s.help && J.go ? (nn === 2 ? asCol(2, 'Black') : J.go[nn]) : (s.help && J.ex[nn] ? say(J.ex[nn]) : (nn % 2 === 0 ? 'Black\u2019s turn.' : 'White\u2019s turn.'))));
      else if (T && nn < L && s.mix) prompt = say(J.did[nn - 1]) + (nn === (white ? 1 : 2) ? '\nHow do you want to respond?' : '');
      else if (s.mix) prompt = s.quiz ? 'Which joseki did you play?' : '';
      else if (T && nn < L) prompt = nn < 2 ? say(white ? J.tc : (J.fp || 'Play the star point in the {c} corner.')).replace('{c}', cornerName) : (s.help && J.go ? say(J.did[nn - 1]) + '\n' + J.go[nn] : (s.help ? (say((white ? J.tw[nn] : J.tb[nn]) || J.ex[nn]) || 'Black\u2019s turn.').replace('{c}', cornerName) : 'Black\u2019s turn.'));
      else if (white && nn % 2 === 1) prompt = say(J.tw[nn]).replace('{c}', cornerName);
      else if (nn === 0) prompt = say(J.fp || 'Play the star point in the {c} corner.').replace('{c}', cornerName);
      else if (nn < L) prompt = (nn === 2 && st === 0 ? say(J.tryW) + '\n' : '') + say(J.tryP[nn] || 'Black\u2019s turn.');
      else if (!T) prompt = 'That\u2019s it!';
      else if (s.review) prompt = 'Done!';
      else prompt = thr ? '' : (passed ? 'Joseki passed!' : '');
      if (s.mix && s.dead) {
        // the spider falls first; then the board shrinks to the top and the joseki that would have fitted appear
        const dk = s.round + '|' + s.wk;
        if (!s.deadShow) this.later('dead', dk, 800, () => { const t = this.state; if (t.screen === 'lesson' && t.dead && t.round + '|' + t.wk === dk) this.setState({ deadShow: true }); });
        else {
          showQuiz = true;
          quizItems = s.dead.ids.map((id, k) => ({ name: this.data()[id].title, style: 'position:relative;border:0;padding:14px 10px 0;margin:0 5px;box-sizing:border-box;width:160px;height:210px;display:flex;flex-direction:column;align-items:center;cursor:pointer;transform:rotate(' + [-3, 3, -2, 2][k % 4] + 'deg);background:' + this.cardBg(k * 7 + 5) + ' center/160px 210px no-repeat',
            pic: 'width:128px;height:128px;flex:none;background:' + this.sketchBoardBg(id, 128) + ' center/128px 128px no-repeat',
            nameStyle: "font-family:'Patrick Hand',Nunito,sans-serif;font-size:19px;line-height:1.08;margin-top:6px;color:#2d3042;text-align:center",
            mark: 'display:none',
            act: () => { this.musicStop(); this.setState({ screen: 'start', jid: id, pts: 0, review: false, mix: null, dead: null, deadShow: false, msg: '', kind: '', wrong: null, tries: 0 }); } }));
        }
      }
      if (nn >= L && !s.dead) {
        showNext = true;
        if (s.review) { nextLabel = 'Done'; nextAction = () => this.setState({ screen: 'picker', msg: '', kind: '', wrong: null, tries: 0, rd: null, sadLast: false }); }
        else if (!T) { nextLabel = 'Continue'; nextAction = () => this.setState(enter(1)); }
        else if (s.mix) {
          showNext = !!(s.quiz && s.quiz.ok);
          nextLabel = 'Keep surviving'; nextAction = () => mixNext();
          const qk = s.round + '|' + s.jid;
          if (!s.quiz && s.screen === 'lesson') this.later('quiz', qk, 1100, () => { const t = this.state; if (t.screen === 'lesson' && t.mix && !t.quiz && t.round + '|' + t.jid === qk) this.setState({ quiz: { wrong: [], ok: false } }); });
          if (s.quiz) {
            // every ticked joseki whose moves are exactly the ones on the board counts as right
            const played = list, fits = s.mix.set.filter(id => [0, 1].some(dir => { const q = this.data()[id].seq.map(m => this.tf(dir ? { c: m.r, r: m.c, w: m.w } : m, mode)); return q.length === played.length && q.every((m, i) => m.c === played[i].c && m.r === played[i].r); }));
            showQuiz = true;
            quizItems = s.mix.set.map((id, k) => ({ id, k })).filter(o => !s.quiz.ok || o.id === s.quiz.ok).map(({ id, k }) => { // after the right pick only that joseki stays
              const bad = s.quiz.wrong.includes(id), good = s.quiz.ok === id;
              // index cards like on the survival page: 2x2 with room between them; after the right pick that card
              // alone stays, a little larger, with a green tick on its corner
              const W = good ? 180 : 150, H = good ? 196 : 170;
              return { name: this.data()[id].short, style: 'position:relative;border:0;padding:' + (good ? 18 : 14) + 'px 8px 0;margin:0 10px;box-sizing:border-box;width:' + W + 'px;height:' + H + 'px;display:flex;flex-direction:column;align-items:center;cursor:pointer;transition:width .4s ease,height .4s ease;transform:rotate(' + (good ? -2 : [-2, 2, 1.5, -1.5][k % 4]) + 'deg);background:' + this.cardBg(k * 11 + 3) + ' center/100% 100% no-repeat',
                pic: 'width:' + (good ? 152 : 128) + 'px;height:' + (good ? 115 : 97) + 'px;flex:none;background:' + this.sketch(id) + ' center/contain no-repeat;' + (bad ? 'opacity:.35' : ''),
                nameStyle: "font-family:'Patrick Hand',Nunito,sans-serif;font-size:" + (good ? 21 : 18) + "px;line-height:1.05;text-align:center;margin-top:" + (good ? 8 : 6) + "px;color:" + (bad ? '#9a9eb8' : '#2d3042'),
                mark: bad ? 'position:absolute;inset:12px 10px;pointer-events:none;background:' + this.strokeBg(k * 5 + 3, 'q' + k).replace(/ center\/34px 34px no-repeat$/, ' center/100% 100% no-repeat') : (good ? 'position:absolute;right:-14px;top:-16px;width:48px;height:48px;pointer-events:none;background:' + this.quizTick() + ' center/48px no-repeat' : 'display:none'),
                act: () => { const q = this.state.quiz; if (!q || q.ok || q.wrong.includes(id)) return; this.setState({ quiz: fits.includes(id) ? { wrong: q.wrong, ok: id } : { wrong: q.wrong.concat(id), ok: false } }); } };
            });
          }
        }
        else if (passed && thr) { nextLabel = 'Done'; nextAction = () => { if (this.state.exiting) return; this.setState({ exiting: true }); setTimeout(() => this.state.exiting && this.state.screen === 'lesson' && this.setState({ exiting: false, screen: 'result', msg: '', kind: '', wrong: null, learned: Object.assign({}, this.state.learned, { [s.jid]: true }) }), 1900); }; showMore = true; moreAction = () => this.setState(Object.assign({ tries: 0, rd: null, sadLast: false, t: 1, clean: cleanTot, help: cornerBad, round: s.round + 1, msg: '', kind: '', wrong: null, learned: Object.assign({}, s.learned, { [s.jid]: true }) }, this.dirInit(s.jid, sched[(s.round + 1) % sched.length].both ? 'both' : sched[(s.round + 1) % sched.length].white))); }
        else if (passed) { nextLabel = 'See result'; nextAction = () => this.setState({ screen: 'result', msg: '', kind: '', wrong: null, learned: Object.assign({}, s.learned, { [s.jid]: true }) }); showMore = true; moreAction = () => this.setState(Object.assign({ tries: 0, rd: null, sadLast: false, t: 1, clean: cleanTot, help: cornerBad, round: s.round + 1, msg: '', kind: '', wrong: null, learned: Object.assign({}, s.learned, { [s.jid]: true }) }, this.dirInit(s.jid, sched[(s.round + 1) % sched.length].both ? 'both' : sched[(s.round + 1) % sched.length].white))); }
        else { nextLabel = 'Next corner'; nextAction = () => this.setState(Object.assign({ tries: 0, rd: null, sadLast: false, t: 1, clean: cleanTot, help: cornerBad, round: s.round + 1, msg: '', kind: '', wrong: null }, this.dirInit(s.jid, sched[(s.round + 1) % sched.length].both ? 'both' : sched[(s.round + 1) % sched.length].white))); }
      }
    } else if (st === 1) {
      items = stoneItems(seq.slice(0, s.w));
      const ex = J.ex;
      prompt = s.w === 0 ? '' : ex[s.w - 1];
      showNext = true;
      nextLabel = s.w < L ? 'Next' : (s.review ? 'Done' : 'Continue');
      nextAction = () => s.w < L ? this.setState({ w: s.w + 1 }) : s.review ? this.setState({ screen: 'picker', w: 1 }) : this.setState(Object.assign(enter(2), { q: 0, answered: null, pts: s.pts + 1 }));
    } else {
      const qs = J.qs;
      const q = qs[s.q];
      swap = false; const ansW = !!seq[q.shown].w;
      // Step by step: "White is thinking …" (ph 0), White's stone drops in (ph 1), then the answer spots (ph 2).
      // The first question says "How should Black respond?" once White's stone is down.
      // After an answer the next question starts by itself (adv), with White already thinking.
      // After the last answer White plays the joseki's last move (ph 3), then "Good." ends Pick (ph 4).
      const ph = s.ph == null ? 2 : s.ph;
      const last = s.q >= qs.length - 1, done = s.answered !== null;
      const adv = done && !last;
      const fin = done && last && !!seq[q.shown + 1] && !!seq[q.shown + 1].w;
      const pk = [s.jid, s.q, s.review, ph, done].join('|');
      const phRun = s.screen === 'lesson' && !s.intro && (ph < 2 || adv || (fin && ph < 4));
      if (phRun) this.later('ph', pk, adv || (fin && ph === 2) ? (s.kind === 'bad' ? 2200 : 1400) : (ph === 0 ? 1200 : 1000), () => { const t = this.state; if (t.screen === 'lesson' && t.stage === 2 && !t.intro && [t.jid, t.q, t.review, t.ph, t.answered !== null].join('|') === pk) this.setState(adv ? { q: t.q + 1, ph: 1, answered: null, elim: [], flash: null, msg: '', kind: '' } : (fin ? (ph === 2 ? { ph: 3, msg: '', kind: '' } : { ph: 4 }) : { ph: ph + 1 })); }); else this.stopTimer('ph');
      const endIn = fin && ph >= 3;
      items = stoneItems(seq.slice(0, ph < 1 ? q.shown - 1 : (endIn ? q.shown + 2 : q.shown)), -1).map((it, i) => ({ ...it, style: it.style.replace(/animation:[^;]*;/, '') + (i === (endIn ? q.shown + 1 : q.shown - 1) ? 'animation:drop .4s ease-out both;' : '') }));
      prompt = ph < 1 || adv || (fin && ph === 2) ? 'White is thinking …' : (s.q === 0 && !done ? 'How should Black respond?' : '');
      const spotIn = s.elim.length === 0 && s.answered === null;
      const L = ['A', 'B', 'C'];
      q.opts.forEach((o, i) => {
        if (s.flash === i) { items.push(this.mk(o.c, o.r, 'bad', '', { k: s.wk, white: ansW }), this.mk(o.c, o.r, 'strike', '', { k: s.wk })); return; }
        if (endIn) return;
        if (s.answered !== null) { if (i === q.ok) items.push(this.mk(o.c, o.r, ansW ? 'w' : 'b', '', { anim: 'drop .4s ease-out, hop .5s ease-in-out .45s 2' })); return; }
        if (s.elim.includes(i) || ph < 2) return;
        items.push(this.mk(o.c, o.r, 'optb', '', { anim: spotIn ? 'dropb .4s ease-out both' : '' }), this.mk(o.c, o.r, 'q', '?', { anim: spotIn ? 'dropr .4s ease-out both' : '' }));
      });
      showOptions = true;
      options = L.map((l, i) => {
        const sw = false;
        let bg = sw ? '#fff' : '#2d3042', fg = sw ? '#2d3042' : '#fff', bd2 = sw ? '#d3d6e2' : '#2d3042', op = 1;
        if (s.elim.includes(i)) { bg = '#ffe3dc'; fg = '#a8402a'; bd2 = '#d9553b'; op = 0.45; }
        else if (s.answered !== null) { if (i === q.ok) { bg = '#dff3e7'; fg = '#1f6b45'; bd2 = '#2f9e6a'; } else op = 0.45; }
        return { l: l, style: 'height:52px;border-radius:26px;border:2px solid ' + bd2 + ';background:' + bg + ';color:' + fg + ';font-size:18px;font-weight:800;opacity:' + op,
          pick: () => {
            if (s.answered !== null || s.elim.includes(i)) return;
            if (i === q.ok) { this.setState({ answered: i, pts: s.pts + (s.elim.length === 0 ? 1 : 0), msg: s.elim.length === 0 ? 'Correct!' : 'Got it.', kind: 'ok' }); return; }
            const elim = s.elim.concat(i);
            this.setState(elim.length >= 2 ? { wk: (s.wk || 0) + 1, elim: elim, flash: i, answered: q.ok, msg: 'This is the spot.', kind: 'bad' } : { wk: (s.wk || 0) + 1, elim: elim, flash: i, msg: 'Not quite. Try again.', kind: 'bad' });
            setTimeout(() => { if (this.state.flash === i) this.setState({ flash: null }); }, 1400);
          } };
      });
      showOptions = false;
      q.opts.forEach((o, i) => {
        if (s.answered !== null || s.elim.includes(i) || ph < 2) return;
        cells.push({ label: 'Option ' + L[i], tap: options[i].pick, style: 'position:absolute;border:0;background:transparent;padding:0;width:38px;height:38px;left:' + (18 + (o.c - 1) * 38 - 19) + 'px;top:' + (18 + (o.r - 1) * 38 - 19) + 'px' });
      });
      if (s.answered !== null) {
        showNext = true;
        showNext = !adv && (!fin || ph >= 4);
        nextLabel = 'Good.';
        nextAction = () => s.q < qs.length - 1 ? this.setState({ q: s.q + 1, ph: 0, answered: null, elim: [], flash: null, msg: '', kind: '' }) : (s.review ? this.setState({ screen: 'picker', q: 0, answered: null, elim: [], flash: null, msg: '', kind: '' }) : this.setState((() => { const sc = this.mkSched(); return Object.assign(enter(3), { t: 1, round: 0, sched: sc }, this.dirInit(s.jid, sc[0].white)); })()));
      }
    }
    const intros = [
      { t: 'Try', d: 'Try to find the joseki.', b: 'Start' },
      { t: 'Learn', d: 'Remember the shape.', b: 'Start' },
      { t: 'Pick', d: 'Find the right move.', b: 'Start' },
      { t: 'Train', d: s.review ? 'A quick refresh.' : (thr ? 'Play three clean corners.' : 'Fill the bar.'), b: 'Start' }
    ];
    const msgBg = s.kind === 'ok' ? '#dff3e7' : (s.kind === 'bad' ? '#ffe3dc' : 'transparent');
    const msgFg = s.kind === 'ok' ? '#1f6b45' : '#a8402a';
    const fresh = { mix: null, ph: 0, help: false, went: {}, clean: 0, exiting: false, tries: 0, rd: null, sadLast: false, screen: 'lesson', review: false, stage: 0, intro: true, n: 1, t: 0, round: 0, w: 1, q: 0, answered: null, pts: 0, msg: '', kind: '', wrong: null };
    const chip = (k) => 'flex:none;border:1.6px solid currentColor;border-radius:14px 10px 13px 9px/10px 13px 9px 14px;padding:3px 10px;font-size:12px;font-weight:800;' + ({ g: 'background:#dff3e7;color:#1f6b45', p: 'background:#e9ebf1;color:#3f4366', b: 'background:#e6eaf2;color:#2d4f8f', x: 'background:#eceef3;color:#6e7285' })[k];
    const card = (o) => 'background:#fffdf7;border:2px solid #4b4f6e;border-width:2px 2.8px 2.4px 2.2px;border-radius:26px 20px 28px 22px/22px 28px 20px 26px;padding:16px;box-shadow:2px 3px 0 rgba(75,79,110,.22);display:flex;flex-direction:column;gap:12px;opacity:' + o;
    const btn = (on) => 'height:46px;border:0;border-radius:23px;font-size:15px;font-weight:800;' + (on ? 'background:#4b4f6e;color:#fff' : 'background:#eceef3;color:#868a9c');
    const inLesson = s.screen === 'lesson';
    // Stage intro as a short pause on the play screen: after 1.5 s (or a tap) the stage starts by itself.
    const pv = inLesson && s.intro && (this.props.intro || 'board') === 'board';
    const ik = s.jid + '|' + s.stage + '|' + s.review;
    if (pv) this.later('intro', ik, 2500, () => { const t = this.state; if (t.screen === 'lesson' && t.intro && t.jid + '|' + t.stage + '|' + t.review === ik) this.setState({ intro: false }); }); else this.stopTimer('intro');
    if (!inLesson || st !== 2) this.stopTimer('ph');
    const big = this.props.hd !== 'cur', tz = big ? 24 : 22;
    const TX = big ? [228, 278, 328] : [204, 234, 264], KX = big ? [16, 86, 160, 198] : [14, 72, 132, 178];
    let sxPos = KX[st];
    const exiting = !!s.exiting;
    // Train: she sits on the tangle of the corner being played (the first one as soon as Train starts),
    // stays on it while its web is spun, then moves on to the next tangle with the next corner.
    // Extra corners ("One more corner") keep her on the last tangle.
    if (st === 3) sxPos = exiting ? 440 : TX[Math.min(cleanNow ? cleanTot - 1 : cleanTot, 2)];
    const hangLen = ({ menu: 100, mix: 100, picker: 50, start: 40, result: 110 })[s.screen] || 60;
    const survSet = s.survSet && s.survSet.length ? s.survSet : this.survPick(s.learned).slice(0, 4), survNow = this.survCorners(), survT = survSet.length <= 2 ? 140 : 112; // two joseki: larger pictures
    const survPlay = inLesson && !!s.mix, fell = survPlay && !!s.dead;
    return {
      isThread: thr && !s.mix, isStrip: this.props.row === 'strip',
      stageRowStyle: thr ? 'display:none' : (this.props.row === 'strip' ? 'display:flex;align-items:stretch;height:44px;flex:none;margin-top:14px;background:' + this.stripBg(st) + ' center/340px 44px no-repeat' : 'display:flex;align-items:center;margin-top:14px;flex:none'),
      threadBox: 'position:relative;width:340px;height:70px;flex:none;margin-top:' + ((this.props.hd || 'x') === 'x' ? 52 : 56) + 'px;background:' + this.threadRowBg(sxPos, st) + ' left top/420px 70px no-repeat',
      threadWalker: 'position:absolute;z-index:2;pointer-events:none;top:' + (big ? 16 : 22) + 'px;width:' + (big ? 56 : 44) + 'px;height:' + (big ? 56 : 44) + 'px;transition:left ' + (exiting ? '1.8s ease-in' : '.6s ease') + ';left:' + (sxPos - (big ? 28 : 22)) + 'px;background:' + this.sketchSpider() + ' center/' + (big ? 62 : 48) + 'px no-repeat',
      threadInk: 'position:absolute;left:0;top:0;height:70px;overflow:hidden;width:' + sxPos + 'px;transition:width ' + (exiting ? '1.8s ease-in' : '.6s ease') + ';background:' + this.inkBg() + ' left top/420px 70px no-repeat',
      threadKnots: KX.slice(0, 3).map((x, i) => ({ label: ['Try', 'Learn', 'Pick'][i], act: stages[i].act, style: 'position:absolute;z-index:1;border:0;padding:0;margin:0;cursor:pointer;background-color:transparent;top:' + ((big ? 30 : 33) - 10) + 'px;width:' + (tz + 20) + 'px;height:' + (tz + 20) + 'px;left:' + (x - tz / 2 - 10) + 'px;background:' + this.web(s.went && s.went[i] ? 2 : (i <= st ? 1 : 0)) + ' center/' + tz + 'px no-repeat' + (s.went && s.went[i] ? ';animation:pop .5s ease-out' : '') })),
      threadLabels: ['Try', 'Learn', 'Pick', 'Train'].map((t, i) => ({ t: t, act: stages[i].act, style: 'position:absolute;top:' + (big ? -26 : -18) + 'px;height:34px;padding:0 4px 3px;border:0;background:' + (i === st ? 'url(data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMDAgMTIiIHByZXNlcnZlQXNwZWN0UmF0aW89Im5vbmUiPjxwYXRoIGQ9Ik0xIDYuNkMyNSA1LjYgNjIgNS40IDk5IDEuNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjNGI0ZjZlIiBzdHJva2Utd2lkdGg9IjIuMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBvcGFjaXR5PSIuOTIiLz48cGF0aCBkPSJNNSA3LjRDMzQgNi42IDY0IDYgOTAgMy4yIiBmaWxsPSJub25lIiBzdHJva2U9IiM0YjRmNmUiIHN0cm9rZS13aWR0aD0iLjkiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgb3BhY2l0eT0iLjUiLz48cGF0aCBkPSJNNyAxMC42QzMwIDkuOCA2NiAxMC40IDk5LjUgNS40IiBmaWxsPSJub25lIiBzdHJva2U9IiM0YjRmNmUiIHN0cm9rZS13aWR0aD0iMS44IiBzdHJva2UtbGluZWNhcD0icm91bmQiIG9wYWNpdHk9Ii44NSIvPjxwYXRoIGQ9Ik0xMiAxMS40QzQyIDEwLjYgNzAgMTAuNCA5MSA3LjIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzRiNGY2ZSIgc3Ryb2tlLXdpZHRoPSIuOCIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBvcGFjaXR5PSIuNDUiLz48L3N2Zz4=) center bottom/90% 7px no-repeat' : 'transparent') + ';font-family:\'Patrick Hand\',Nunito,sans-serif;line-height:1;font-size:' + (big ? (i === st ? 26 : 21) : (i === st ? 20 : 16)) + 'px;color:' + (i === st ? '#2d3042' : (i < st ? '#6b6f8c' : '#b3b7ca')) + ';' + (i === 0 ? 'left:-4px' : (i === 3 ? (big ? 'left:234px;transform:translateX(-50%)' : 'left:182px') : 'left:' + KX[i] + 'px;transform:translateX(-50%)')) })),
      threadTangles: TX.map((x, i) => ({ act: stages[3].act, style: 'position:absolute;z-index:1;border:0;padding:0;margin:0;cursor:pointer;background-color:transparent;top:' + ((big ? 30 : 33) - 10) + 'px;width:' + (tz + 20) + 'px;height:' + (tz + 20) + 'px;left:' + (x - tz / 2 - 10) + 'px;background:' + this.web(i < cleanTot ? 2 : 0) + ' center/' + tz + 'px no-repeat' + (i < cleanTot ? ';animation:pop .5s ease-out' : '') })),
      rappelBox: thr ? 'position:absolute;z-index:2;pointer-events:none;top:0;left:calc(50% - 45px);width:90px;display:flex;flex-direction:column;align-items:center;transform-origin:45px 0;animation:swing 3s ease-in-out 2.8s infinite' : 'display:none',
      rappelThread: 'width:6px;background:' + this.threadBg() + ' center top/6px 22px repeat-y;height:370px;animation:rp 2.8s ease-in-out',
      rappelSpider: 'flex:none;width:90px;height:90px;margin-top:-44px;background:' + this.sketchSpider() + ' center/104px no-repeat',
      resultWebs: [0, 1, 2].map(() => ({ style: 'width:30px;height:30px;background:' + this.web(2) + ' center/30px no-repeat' })),
      barWrap: thr ? 'display:none' : 'height:44px;display:flex;align-items:center;flex:none',
      resultTextStyle: thr ? 'display:none' : 'font-size:16px;line-height:1.5;color:#5a5f74;max-width:300px',
      resultWrap: 'position:relative;height:100%;box-sizing:border-box;padding:' + (thr ? '0' : '56px') + ' 28px 40px;display:flex;flex-direction:column;align-items:center;justify-content:' + (thr ? 'flex-start' : 'center') + ';text-align:center;gap:16px',
      hdCur: this.props.hd === 'cur', hdX: (this.props.hd || 'x') === 'x', hdY: this.props.hd === 'y',
      headTitle: s.mix ? '' : s.review ? 'Review · ' + J.short : J.title,
      headThumb: 'width:46px;height:46px;flex:none;background:' + this.thumbBg(s.jid) + ' center/46px 46px no-repeat',
      preview: inLesson && s.intro && (this.props.intro || 'board') === 'board', noPreview: !(inLesson && s.intro && (this.props.intro || 'board') === 'board'),
      quizWrap: 'width:340px;flex:none;align-self:center;margin:16px 0 6px;display:flex;flex-wrap:wrap;justify-content:center;gap:14px 0;animation:fadein .5s ease .35s both',
      showQuiz, quizItems, quizWhyOn: !!(showQuiz && s.quiz && s.quiz.ok), quizWhy: showQuiz && s.quiz && s.quiz.ok ? this.data()[s.quiz.ok].why : '',
      quizWhyStyle: 'width:320px;flex:none;align-self:center;margin:4px 0 0;font-size:16px;line-height:1.5;color:#5a5f74;text-align:center;animation:fadein .5s ease .3s both',
      promptBox: 'display:flex;flex:none;transition:height .5s ease;height:' + (s.mix && showQuiz ? 32 : 76) + 'px;margin-bottom:' + (s.mix ? (showQuiz ? '0;' : '12px;') + 'align-items:flex-start' : '24px;align-items:flex-end'),
      lessonBody: 'position:relative;flex:1;min-height:0;display:flex;flex-direction:column;' + (s.mix ? 'justify-content:flex-start;padding-top:48px' : 'justify-content:center;justify-content:safe center'),
      boardWrap: 'flex:none;display:flex;justify-content:center;align-items:flex-start;transition:opacity .4s,height .5s ease;' + (s.mix ? 'height:' + (showQuiz ? (s.dead ? 204 : 120) : 340) + 'px;' + (showQuiz ? 'order:-1;margin-bottom:16px;' : '') : '') + (inLesson && s.intro && (this.props.intro || 'board') === 'board' ? 'opacity:0' : ''),
      introLine: ['Try to find the joseki.', 'Learn how it\u2019s played.', 'Pick the right move.', 'Train until it sticks.'][st] || '',
      introWord: (['Try to find the joseki.', 'Learn how it\u2019s played.', 'Pick the right move.', 'Train until it sticks.'][st] || '').split(' ')[0], introRest: (['Try to find the joseki.', 'Learn how it\u2019s played.', 'Pick the right move.', 'Train until it sticks.'][st] || '').split(' ').slice(1).join(' '),
      introCalm: this.props.intro === 'calm', introBtn: this.props.intro !== 'calm',
      isDemo: !!this.props.demo, demoNext: () => this.demoStep(),
      backTurnerStyle: 'position:absolute;left:0;bottom:0;z-index:3;width:132px;height:132px;padding:0;border:0;box-shadow:none;border-radius:0;transform:scaleX(-1);background:' + this.turnerBg() + ' right bottom/132px 132px no-repeat',
      // the joseki of this run, drawn on one sheet of paper taped to the page: it reads as this run's list, not as buttons
      survBox: 'position:relative;width:334px;flex:none;margin:22px 0 22px;pointer-events:none;height:' + (Math.ceil(survSet.length / 2) * (survT + 66) + 36) + 'px',
      survSheet: 'position:absolute;inset:0;transform:rotate(-1.2deg);background:' + this.survSheetBg(334, Math.ceil(survSet.length / 2) * (survT + 66) + 36) + ' center/100% 100% no-repeat',
      survTapeA: 'position:absolute;left:-14px;top:-4px;width:64px;height:20px;transform:rotate(-32deg);background:rgba(214,206,182,.55);box-shadow:0 0 0 .5px rgba(75,79,110,.12)',
      survTapeB: 'position:absolute;right:-16px;bottom:-4px;width:64px;height:20px;transform:rotate(-28deg);background:rgba(214,206,182,.55);box-shadow:0 0 0 .5px rgba(75,79,110,.12)',
      survAria: survSet.map(id => this.data()[id].title).join(', '),
      survCards: survSet.map((id, k) => ({ name: this.data()[id].short,
        cardStyle: 'position:absolute;left:' + (survSet.length === 3 && k === 2 ? 92 : (survT > 112 ? (k % 2 ? 167 : 7) : (k % 2 ? 166 : 18))) + 'px;top:' + (Math.floor(k / 2) * (survT + 66) + 22) + 'px;width:' + (survT > 112 ? 160 : 150) + 'px;box-sizing:border-box;padding:6px 8px 0;display:flex;flex-direction:column;align-items:center;transform:rotate(-1.2deg)',
        thumbStyle: 'width:' + survT + 'px;height:' + survT + 'px;flex:none;opacity:.8;background:' + this.sketchBoardBg(id, survT) + ' center/' + survT + 'px ' + survT + 'px no-repeat',
        nameStyle: "margin-top:6px;font-family:'Patrick Hand',Nunito,sans-serif;font-size:18px;line-height:1.05;color:#4b4f6e;text-align:center" })),
      hasBest: (s.survBest || 0) >= 1,
      bestTally: 'width:' + Math.max(this.tallyW(s.survBest || 0), 1) + 'px;height:30px;flex:none;margin:4px 0 0 -4px;background:' + ((s.survBest || 0) > 0 ? this.tallyBg(s.survBest) + ' left center/' + this.tallyW(s.survBest) + 'px 30px no-repeat' : 'none'),
      bestAria: (s.survBest || 0) + ' corners',
      survTally: !(inLesson && s.mix) ? 'display:none' : 'position:absolute;left:24px;top:92px;z-index:2;pointer-events:none;height:30px;width:' + this.tallyW(survNow) + 'px;' + (survNow > 0 ? 'background:' + this.tallyBg(survNow) + ' left center/' + this.tallyW(survNow) + 'px 30px no-repeat' : ''),
      survTallyAria: survNow + ' corners survived',
      mixStart: () => { this.musicStart(); const set = survSet; const sc = this.mixSched(set); this.setState(Object.assign({ screen: 'lesson', mix: { set: set }, survSet: set, dead: null, deadShow: false, quiz: null, review: false, stage: 3, intro: false, t: 1, round: 0, sched: sc, clean: 0, went: {}, help: false, exiting: false, pts: 0, n: 1, w: 1, q: 0, ph: 0, answered: null, elim: [], flash: null, msg: '', kind: '', wrong: null, tries: 0, rd: null, sadLast: false }, this.mixCorner(sc, 0))); },
      isMixPage: s.screen === 'mix' || !!s.turn,
      menuPage: 'position:absolute;inset:0;z-index:4;background:url(data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMDAiIGhlaWdodD0iMjAwIj48ZmlsdGVyIGlkPSJuIj48ZmVUdXJidWxlbmNlIHR5cGU9ImZyYWN0YWxOb2lzZSIgYmFzZUZyZXF1ZW5jeT0iLjkiIG51bU9jdGF2ZXM9IjIiIHNlZWQ9IjQiLz48ZmVDb2xvck1hdHJpeCB2YWx1ZXM9IjAgMCAwIDAgLjQ1ICAwIDAgMCAwIC40ICAwIDAgMCAwIC4zICAwIDAgMCAuMDkgMCIvPjwvZmlsdGVyPjxyZWN0IHdpZHRoPSIyMDAiIGhlaWdodD0iMjAwIiBmaWx0ZXI9InVybCgjbikiLz48L3N2Zz4=) #f8f4e9;transform-origin:0 100%;' + (s.turn === 'off' ? 'animation:pgoff .65s ease-in forwards;box-shadow:3px 2px 10px rgba(75,79,110,.18)' : (s.turn === 'on' ? 'animation:pgon .6s ease-out both;box-shadow:3px 2px 10px rgba(75,79,110,.18)' : '')),
      toMix: () => { if (s.turn || s.climb) return; this.musicStart(); this.setState({ turn: 'off', climb: true }); setTimeout(() => this.setState({ screen: 'mix', turn: null, climb: false, survSet: this.survPick(this.state.learned) }), 650); },
      mixBack: () => { if (s.turn || s.climb) return; this.musicStop(); this.setState({ climb: true }); setTimeout(() => { this.setState({ screen: 'menu', turn: 'on', climb: false }); setTimeout(() => this.setState({ turn: null }), 600); }, 450); },
      // Test switch for the owner only: three faint dots bottom left on the base open a slip with reset · half · full.
      // reset: nothing done, record wiped; half: the first two joseki done; full: all four done and a record of 3 corners.
      wallStyle: 'position:absolute;inset:0;z-index:-1;pointer-events:none;transition:opacity .4s ease;background:' + this.survWallBg() + ' center/100% 100% no-repeat;opacity:' + (s.screen === 'mix' || !!s.turn || survPlay ? 1 : 0),
      testOpen: !!s.testOpen,
      testToggle: () => this.setState({ testOpen: !s.testOpen }),
      testDots: 'position:absolute;left:10px;bottom:6px;z-index:5;width:44px;height:30px;padding:0;border:0;opacity:.7;background:' + this.svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 8"><circle cx="4" cy="4.2" r="1.5" fill="#b9bccb"/><circle cx="12" cy="3.6" r="1.4" fill="#b9bccb"/><circle cx="20" cy="4.4" r="1.5" fill="#b9bccb"/></svg>') + ' center/24px 8px no-repeat',
      testSlip: 'position:absolute;left:14px;bottom:46px;z-index:5;width:210px;height:52px;box-sizing:border-box;padding:6px 14px 8px;display:flex;justify-content:space-between;align-items:center;transform:rotate(-1.5deg);animation:fadein .25s ease;background:' + this.svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 52" preserveAspectRatio="none"><path d="M4 6L206 3L207 47Q150 50 100 46Q50 50 3 48Z" fill="#fffdf6"/><path d="M3 6.4Q100 4.2 207 3M206 2Q207.5 25 207 47M4 5Q2.6 27 3 48M207 47Q150 50 100 46Q50 50 3 48" fill="none" stroke="#4b4f6e" stroke-width="1.1" stroke-linecap="round" opacity=".4"/></svg>') + ' center/100% 100% no-repeat',
      testModes: (() => {
        const all = ['j33', 'j44', 'j34', 'j34h'], n = all.filter(k => s.learned && s.learned[k]).length;
        const cur = n === 0 && !s.survBest ? 'reset' : (n === 2 && s.learned.j33 && s.learned.j44 ? 'half' : (n === 4 ? 'full' : ''));
        const set = { reset: [], half: ['j33', 'j44'], full: all };
        return ['reset', 'half', 'full'].map(t => ({ t: t,
          act: () => this.setState({ testOpen: false, learned: set[t].reduce((o, k) => Object.assign(o, { [k]: true }), {}), survBest: t === 'full' ? 3 : 0, survSet: null, mix: null, dead: null }),
          style: "border:0;padding:0 4px 4px;font-family:'Patrick Hand',Nunito,sans-serif;font-size:20px;line-height:1.1;color:" + (t === cur ? '#2d3042' : '#8a8ea6') + ';background:' + (t === cur ? this.svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 6" preserveAspectRatio="none"><path d="M1 3.6C22 2.4 58 3.4 99 1.8" fill="none" stroke="#4b4f6e" stroke-width="1.6" stroke-linecap="round"/></svg>') + ' left bottom/100% 6px no-repeat' : 'none') }));
      })(),
      turnerStyle: (Object.keys(s.learned || {}).filter(k => s.learned[k]).length < 2 ? 'display:none;' : '') + 'position:absolute;right:0;bottom:0;z-index:3;width:132px;height:132px;padding:0;border:0;box-shadow:none;border-radius:0;background:' + this.turnerBg() + ' right bottom/132px 132px no-repeat',
      tagline, vA: this.props.variant !== 'b', pkClass: this.props.variant === 'b' ? 'pkb' : 'pk', ruleStyle: 'height:8px;flex:none;margin:8px 0;background:' + this.trackBg() + ' center/100% 6px no-repeat',
      isMenu: s.screen === 'menu', isPicker: s.screen === 'picker', isStart: s.screen === 'start', isIntro: inLesson && s.intro && (this.props.intro || 'board') !== 'board', isLesson: inLesson && (!s.intro || (this.props.intro || 'board') === 'board'), isResult: s.screen === 'result',
      stepsInfo: [{ t: 'Try', txt: 'font-size:17px;font-weight:800;color:#2d3042', dot: 'width:22px;height:22px;box-sizing:border-box;border-radius:11px;background:#fff;border:4px solid ' + '#c9ccd9' }, { t: 'Learn', txt: 'font-size:17px;font-weight:700;color:#868a9c', dot: 'width:22px;height:22px;box-sizing:border-box;border-radius:11px;background:#fff;border:4px solid ' + '#c9ccd9' }, { t: 'Pick', txt: 'font-size:17px;font-weight:700;color:#868a9c', dot: 'width:22px;height:22px;box-sizing:border-box;border-radius:11px;background:#fff;border:4px solid ' + '#c9ccd9' }, { t: 'Train', txt: 'font-size:17px;font-weight:700;color:#868a9c', dot: 'width:26px;height:26px;box-sizing:border-box;border-radius:13px;background:#fff;border:4px solid ' + '#4b4f6e' }],
      begin: () => this.setState(Object.assign({}, fresh, this.dirInit(s.jid, false))),
      toMenu: () => this.setState({ survBest: Math.max(s.survBest || 0, s.dead ? 0 : this.survCorners()), dead: null, deadShow: false, screen: s.mix && s.screen === 'lesson' ? 'mix' : (s.review ? 'picker' : 'menu'), exiting: false, msg: '', kind: '', wrong: null, tries: 0, rd: null, sadLast: false }),
      toMenuFromPicker: () => this.setState({ screen: 'menu', review: false }),
      pickerList: ['Try', 'Learn', 'Pick', 'Train'].map((label, stg) => ({ label: label, dot: 'width:30px;height:30px;flex:none;background:' + this.web(2) + ' center/30px no-repeat', rowStyle: (this.props.variant === 'b' ? 'display:flex;align-items:center;gap:16px;padding:0 18px;margin-bottom:12px;background:#fffdf7;border:2px solid #4b4f6e;border-width:2px 2.7px 2.4px 2.2px;border-radius:26px 20px 28px 22px/22px 28px 20px 26px;' : 'display:flex;align-items:center;gap:18px;padding:6px 0;') + 'width:100%;height:64px;background-color:' + (this.props.variant === 'b' ? '#fffdf7' : 'transparent') + ';font-family:\'Patrick Hand\',Nunito,sans-serif;font-size:30px;color:#2d3042;', act: rvStart(stg) })),
      startStage: () => this.setState({ intro: false }),
      introTitle: intros[st].t, introText: intros[st].d, introButton: intros[st].b,
      lessonTitle: s.review ? 'Review' : J.short, josekiTitle: J.title,
      sideStyle: 'flex:none;width:26px;height:26px;border-radius:13px;box-sizing:border-box;margin-top:1px;' + (st === 1 ? 'display:none' : (white ? 'background:#fff;border:2px solid #2d3042' : 'background:#2d3042')),
      hangStyle: survPlay ? 'position:absolute;z-index:6;pointer-events:none;top:0;bottom:0;right:28px;width:54px;display:flex;flex-direction:column;align-items:center' : (s.screen !== 'menu' && s.screen !== 'mix' ? 'display:none' : 'position:absolute;z-index:6;pointer-events:none;' + (s.climb ? 'top:-170px;transition:top .45s ease-in;' : 'top:0;') + 'right:28px;width:54px;display:flex;flex-direction:column;align-items:center;transform-origin:27px 0;animation:swing 2.4s ease-in-out infinite'),
      threadStyle: 'width:6px;background:' + this.threadBg() + ' center top/6px 22px repeat-y;height:' + (fell ? 22 : hangLen) + 'px;' + (survPlay ? '' : 'animation:' + (s.screen === 'mix' ? 'm' : 'l') + hangLen + ' ' + (s.screen === 'mix' ? '1.4s' : '2.2s') + ' ease-out'),
      bugStyle: survPlay || s.screen === 'mix' ? 'flex:none;width:54px;height:54px;margin-top:-22px;background:' + this.survSpider(fell) + ' center/54px no-repeat' + (survPlay ? ';position:absolute;left:0;margin:0;transition:top 1.5s cubic-bezier(.5,0,.9,.6),transform 1.5s ease-in;top:' + (fell ? 'calc(100% - 84px);transform:translateX(-6px) rotate(-8deg)' : (hangLen - 22) + 'px;transform:none') : '') : 'flex:none;width:54px;height:54px;margin-top:-17px;background:' + this.sketchSpider() + ' center/64px no-repeat',
      josekiWhy: J.why, thinkSpider: 'width:100%;max-width:330px;height:220px;flex:none;background:' + this.sketch(s.jid) + ' center/contain no-repeat',
      logoSpider: 'width:44px;height:44px;margin:-5px;background:' + this.sketchSpider() + ' center/52px no-repeat', heroSpider: 'width:130px;height:130px;margin:-10px;animation:drop .5s ease-out;background:' + this.sketchSpider() + ' center/150px no-repeat', resultSpider: thr ? 'display:none' : 'width:150px;height:150px;background:' + this.sketchSpider() + ' center/170px no-repeat;animation:hop .6s ease-in-out 2',
      barBox: (st === 1 || thr) ? 'display:none' : 'position:relative;height:44px;width:100%;background:' + this.barSvg(false) + ' left 29px/342px 8px no-repeat',
      barFill: 'position:absolute;left:0;top:29px;height:8px;overflow:hidden;background:' + this.barSvg(true) + ' left top/342px 8px no-repeat;transition:width .5s ease;width:' + barPct + '%',
      markerStyle: s.review ? 'display:none' : 'position:absolute;left:calc(62.5% - 13px);top:20px;width:26px;height:26px;background:' + this.web(webOn ? 2 : (!s.review && s.pts >= 10 ? 1 : 0)) + ' center/26px no-repeat' + (webOn ? ';animation:pop .5s ease-out' : ''),
      walkerStyle: 'position:absolute;top:17px;width:32px;height:32px;transition:left .5s ease;left:calc(' + barPct + '% - 16px);background:' + this.sketchSpider() + ' center/34px no-repeat', gridStyle: 'display:none', edges: [], boardStyle: boardStyle + (s.mix ? ';transform-origin:50% 0;transition:transform .5s ease;transform:scale(' + (showQuiz ? (s.dead ? 0.6 : 0.353) : 1) + ')' : ''),
                  josekiList: ['j33', 'j44', 'j34', 'j34h'].map((id, k, arr) => {
        const nextOpen = arr.find(x => !s.learned[x]), isDone = !!s.learned[id], isNext = id === nextOpen;
        const D = this.data()[id], done = !!s.learned[id], open = UNLOCK_ALL || k === 0 || !!s.learned[arr[k - 1]];
        return { thumb: this.thumbBg(id), name: D.title, sub: open ? D.sub : 'After ' + this.data()[arr[k - 1]].short, tint: D.tint,
          chip: done ? 'Learned' : (open ? 'New' : 'Locked'), chipStyle: chip(done ? 'g' : (open ? 'p' : 'x')), markStyle: 'width:32px;height:32px;flex:none;' + ((isDone || isNext) ? 'background:' + this.todoMark(isDone, k + 3) + ' center/32px no-repeat' : ''),
          aria: D.title + (isDone ? ', done' : (isNext ? ', to do' : '')),
          todoStyle: isNext && !isDone ? 'flex:none;font-family:\'Patrick Hand\',Nunito,sans-serif;font-size:19px;color:#6b6f8c;transform:rotate(-8deg);margin-right:-14px;margin-top:-14px;color:#c9772f' : 'display:none',
          rowStyle: (this.props.variant === 'b' ? 'display:flex;flex-direction:column;padding:16px 18px 10px;margin-bottom:16px;background:#fffdf7;border:2px solid #4b4f6e;border-width:2px 2.7px 2.4px 2.2px;border-radius:26px 20px 28px 22px/22px 28px 20px 26px;' : 'display:flex;align-items:center;gap:14px;width:100%;padding:10px 0;background:transparent;font-family:inherit;') + 'opacity:' + (open ? 1 : 0.55),
          btn: done ? 'Review' : (open ? 'Start' : 'Locked'), btnStyle: btn(open), hasWatch: false, btn2Style: '', watch: () => this.setState({ screen: 'lesson', jid: id, review: true, watchOnly: true, stage: 1, intro: false, w: 1, q: 0, answered: null, pts: 0, msg: '', kind: '', wrong: null, tries: 0, rd: null, sadLast: false }),
          act: !open ? () => {} : () => this.setState({ screen: 'start', jid: id, pts: 0, review: false }) };
      }),
      shownPrompt: s.kind === 'bad' && s.msg ? s.msg : prompt, stages, prompt, stones: items, cells, showMore: showMore && !(inLesson && s.intro), moreAction, showNext: showNext && !(inLesson && s.intro), nextLabel, nextAction, showOptions, options,
      promptStyle: 'flex:1;box-sizing:border-box;font-family:\'Patrick Hand\',Nunito,sans-serif;font-size:26px;font-weight:400;line-height:1.15;border-radius:14px;white-space:pre-line;' + (s.kind === 'bad' && s.msg ? 'flex:none;width:fit-content;min-height:0;color:#b5483a;padding-bottom:2px;background:url(data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMDAgMTAiIHByZXNlcnZlQXNwZWN0UmF0aW89Im5vbmUiPjxwYXRoIGQ9Ik0xIDVDMTQgMyAyMiA3LjQgMzggNC42UzYyIDYuOCA3OCAzLjggOTYgNS40IDk5LjUgMy4yIiBmaWxsPSJub25lIiBzdHJva2U9IiNkOTU1M2IiIHN0cm9rZS13aWR0aD0iMS44IiBzdHJva2UtbGluZWNhcD0icm91bmQiLz48cGF0aCBkPSJNNiA3LjZDMzAgNi40IDYwIDguMiA5MiA2LjIiIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2Q5NTUzYiIgc3Ryb2tlLXdpZHRoPSIuOSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBvcGFjaXR5PSIuNTUiLz48L3N2Zz4=) left bottom/100% 9px no-repeat;' : '') + ((st === 0 || st === 3) && nn < J.seq.length && par !== 2 && nn % 2 !== par ? 'animation:pulse 1.1s ease-in-out infinite;color:#7a7e90;' : ''),
      msg: s.msg, msgStyle: 'min-height:44px;box-sizing:border-box;border-radius:16px 12px 18px 13px/13px 18px 12px 16px;' + (s.msg ? 'border:1.8px solid ' + (s.kind === 'ok' ? '#2f9e6a' : '#d9553b') + ';' : '') + 'padding:' + (s.msg ? '10px 14px' : '0') + ';font-size:14px;font-weight:700;line-height:1.35;background:' + msgBg + ';color:' + msgFg,
      resultTitle: thr ? 'Well spun.' : (s.review ? 'Review done!' : 'Passed!'),
      resultText: s.review ? 'Refreshed.' : J.title,
      resultButton: 'Back to base',
      resultAction: () => this.setState({ screen: 'menu' })
    };
  }
}

// Above the version label: the app label, linking to the owner's website. The version label links to the repository.
{
  const home = document.createElement('a');
  home.href = 'https://sinalaura.github.io/';
  home.target = '_blank';
  home.rel = 'noopener';
  home.textContent = 'ankabuti applications';
  document.getElementById('ver').appendChild(home);
  document.getElementById('ver').appendChild(document.createElement('br'));
  const a = document.createElement('a');
  a.href = 'https://github.com/SinaLaura/joseki-teacher';
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = window.JOSEKI_VERSION || 'dev';
  document.getElementById('ver').appendChild(a);
}
window.addEventListener('resize', fit);
fit();
document.fonts && document.fonts.ready.then(() => {});
mount(document.getElementById('app'), Component);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
