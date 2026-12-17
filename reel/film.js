/* Film: draws a reel's frames on a 1080x1920 canvas from a plan (shots with camera moves and grades, captions, a title
   on the drop, an end card) and records them with the music into one video, in the browser.

   plan = {photo: n => url, grades: {name: {con, sat, warm, tint, lift, gamma, shadows, vig}},
           shots: [{at: [bar, beat], p, c0: [cx, cy, zoom], c1: [...], grade}],
           captions: [{from: [bar, beat], to: [bar, beat], text}],
           title: {from, to, text}, end: {at: bar, bg: shot-like, title, sub, credit}}
   music = the result of Folk.score() (times, at(), hits, gate, end). */
(function () {
  'use strict';
  const W = 1080, H = 1920;
  const SERIF = 'italic 400 62px Lora, Georgia, serif', BIG = '160px Anton, Impact, sans-serif';
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c };
  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('could not load ' + src)); i.src = src });
  const ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u) };

  // colour grade on 0..1 RGB, as reel/tale.py grade(): warmth, tint, saturation, contrast, gamma, a cast pushed into the shadows, lift
  function grade(img, { con = 1, sat = 1, warm = 0, tint = 0, lift = 0, gamma = 1, shadows = [0, 0, 0] } = {}) {
    const c = mk(img.naturalWidth || img.width, img.naturalHeight || img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, kr = 1 + warm * 0.12, kg = 1 + warm * 0.03 + tint * 0.05, kb = 1 - warm * 0.12;
    const lut = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const v = Math.min(1, Math.max(0, (i / 1023 - 0.5) * con + 0.5)); lut[i] = Math.pow(v, gamma) }
    const f = v => lut[Math.max(0, Math.min(1023, Math.round(v * 1023)))];
    for (let i = 0; i < p.length; i += 4) {
      let r = p[i] / 255 * kr, g = p[i + 1] / 255 * kg, b = p[i + 2] / 255 * kb; const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
      const sh = Math.pow(1 - Math.min(1, Math.max(0, l)), 2);
      r = f(r); g = f(g); b = f(b); r += sh * shadows[0]; g += sh * shadows[1]; b += sh * shadows[2];
      p[i] = 255 * (lift + r * (1 - lift)); p[i + 1] = 255 * (lift + g * (1 - lift)); p[i + 2] = 255 * (lift + b * (1 - lift));
    }
    x.putImageData(d, 0, 0); return c;
  }

  function vignette() {                      // alpha = how much each pixel darkens at vig = 1
    const s = 4, c = mk(W / s, H / s), x = c.getContext('2d'), d = x.createImageData(c.width, c.height);
    for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < c.width; xx++) {
      const r = Math.hypot((xx / c.width - 0.5) * W / H, yy / c.height - 0.5), a = Math.pow(Math.min(1, Math.max(0, (r - 0.25) / 0.45)), 1.6);
      d.data[(yy * c.width + xx) * 4 + 3] = Math.round(a * 255);
    }
    x.putImageData(d, 0, 0); return c;
  }

  const dims = img => [img.videoWidth || img.naturalWidth || img.width || W, img.videoHeight || img.naturalHeight || img.height || H];
  function cam(img, cx, cy, z) {             // a 9:16 window centred at (cx, cy) of the photo/video, zoom z >= 1: source rectangle
    const [w, h] = dims(img), [ww0, wh0] = w / h > W / H ? [h * W / H, h] : [w, w * H / W], ww = ww0 / z, wh = wh0 / z;
    return [Math.min(Math.max(cx * w - ww / 2, 0), w - ww), Math.min(Math.max(cy * h - wh / 2, 0), h - wh), ww, wh];
  }
  function filterStr(g) {
    if (!g || g.none) return 'none';
    const parts = [];
    if (g.con && g.con !== 1) parts.push(`contrast(${g.con.toFixed(2)})`);
    if (g.sat !== undefined && g.sat !== 1) parts.push(`saturate(${g.sat.toFixed(2)})`);
    if (g.warm && g.warm > 0) parts.push(`sepia(${Math.min(0.45, g.warm * 0.4).toFixed(2)})`);
    if (g.gamma && g.gamma !== 1) parts.push(`brightness(${(2 - g.gamma).toFixed(2)})`);
    return parts.length ? parts.join(' ') : 'none';
  }
  function texturedPaper(bg, speckle, alpha) {
    const c = mk(W, H), x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    let s = 1337; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 };
    for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${speckle},${(rnd() * alpha).toFixed(3)})`; x.fillRect(rnd() * W, rnd() * H, 3, 3) }
    return c;
  }

  function wrap(x, text, maxw) {
    const out = []; let cur = '';
    for (const w of text.split(/\s+/)) { const t = (cur + ' ' + w).trim(); if (x.measureText(t).width <= maxw || !cur) cur = t; else { out.push(cur); cur = w } }
    if (cur) out.push(cur); return out;
  }
  function text(x, lines, font, size, yc, color, shadow = true) {
    x.save(); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color;
    if (shadow) { x.shadowColor = 'rgba(0,0,0,0.7)'; x.shadowBlur = 18; x.shadowOffsetX = 3; x.shadowOffsetY = 4 }
    const lh = size * 1.22; let y = yc - lh * (lines.length - 1) / 2;
    for (const ln of lines) { x.fillText(ln, W / 2, y); y += lh }
    x.restore();
  }

  const paint = () => new Promise(r => { let d = false; const f = () => { if (!d) { d = true; setTimeout(r, 0) } }; requestAnimationFrame(f); setTimeout(f, 60) });   // let the page repaint
  async function prepare(plan, music, { onStep } = {}) {
    await Promise.all([document.fonts.load(SERIF), document.fonts.load(BIG), document.fonts.load('400 28px Inter'), document.fonts.load('600 44px Caveat'), document.fonts.load('italic 400 46px Lora')]).catch(() => {});
    const raw = {}, src = {}, thumbOf = {}, at = (b, beat = 0) => music.at(b, beat);
    const needIds = new Set([plan.end.bg.p]);
    plan.shots.forEach(s => { needIds.add(s.p); if (s.collage) s.collage.forEach(q => needIds.add(q)) });
    for (const p of needIds) {
      const m = plan.image ? plan.image(p) : await load(plan.photo(p));
      raw[p] = m;
      thumbOf[p] = m && m.kind === 'video' ? (m.thumb || m.video) : m;
    }
    const pairs = new Set([`${plan.end.bg.p}|${plan.end.bg.grade}`]);
    plan.shots.forEach(s => {
      pairs.add(`${s.p}|${s.grade}`);
      if (s.collage) s.collage.forEach(q => pairs.add(`${q}|${s.grade}`));
    });
    const keys = [...pairs];
    for (let i = 0; i < keys.length; i++) {
      const [p, g] = keys[i].split('|'), m = raw[p], gs = plan.grades[g];
      if (m && m.kind === 'video') src[keys[i]] = m.video;
      else src[keys[i]] = gs && gs.none ? m : grade(m, gs);
      if (onStep) { onStep(i + 1, keys.length); await paint() }
    }
    const shots = plan.shots.map(s => {
      const m = raw[s.p], isVid = !!(m && m.kind === 'video');
      const a = s.aSec != null ? s.aSec : at(...s.at);
      return {
        ...s, a,
        src: src[s.p + '|' + s.grade],
        fallback: isVid ? (m.thumb || null) : null,
        hasAudio: isVid ? !!m.hasAudio : false,
        filter: isVid && !plan.pure ? filterStr(plan.grades[s.grade]) : 'none',
        srcs: s.collage ? s.collage.map(q => ({ src: src[q + '|' + s.grade], fallback: raw[q] && raw[q].kind === 'video' ? raw[q].thumb : null, filter: raw[q] && raw[q].kind === 'video' && !plan.pure ? filterStr(plan.grades[s.grade]) : 'none', trimStart: raw[q] && raw[q].kind === 'video' ? (raw[q].trimStart || 0) : 0, trimLen: raw[q] && raw[q].kind === 'video' ? (raw[q].trimLen || 4) : 0, clipOffset: s.clipOffset || 0 })) : null,
        vig: plan.grades[s.grade].vig || 0,
        plain: !!plan.pure,
      };
    });
    const endAt = plan.end.atSec != null ? plan.end.atSec : at(plan.end.at);
    shots.forEach((s, i) => s.b = s.bSec != null ? s.bSec : (i + 1 < shots.length ? shots[i + 1].a : endAt));
    const caps = (plan.captions || []).map(c => ({ a: at(...c.from), b: at(...c.to), text: c.text }));
    const chapters = (plan.chapters || []).map(c => ({ a: at(...c.from), b: at(...c.to), num: c.num, tag: c.tag }));
    const ttl = plan.title && { a: at(...plan.title.from), b: at(...plan.title.to), text: plan.title.text };
    // end card: the background photo blurred and darkened, title, subtitle, credits
    const e = plan.end, ebRaw = raw[e.bg.p], eb = ebRaw && ebRaw.kind === 'video' ? grade(ebRaw.thumb, plan.grades[e.bg.grade] || {}) : src[e.bg.p + '|' + e.bg.grade];
    const card = mk(W, H), cx = card.getContext('2d');
    if (e.plain) { cx.fillStyle = '#0b0b0b'; cx.fillRect(0, 0, W, H) }   // no photo behind the words: the photos are never blurred or darkened
    else { const [sx, sy, sw, sh] = cam(eb, ...e.bg.c), small = mk(W / 12, H / 12), sx2 = small.getContext('2d'); sx2.imageSmoothingQuality = 'high'; sx2.drawImage(eb, sx, sy, sw, sh, 0, 0, small.width, small.height);
      cx.imageSmoothingQuality = 'high'; cx.drawImage(small, 0, 0, W, H); cx.fillStyle = 'rgba(0,0,0,0.72)'; cx.fillRect(0, 0, W, H) }
    let ts = 150; const tf = () => `${ts}px Anton, Impact, sans-serif`; cx.font = tf();
    while (cx.measureText(e.title).width > W * 0.86 && ts > 100) { ts -= 6; cx.font = tf() }   // one line if it can be
    const tl = wrap(cx, e.title, W * 0.86), extra = (tl.length - 1) * ts * 1.22;                // else the lines below move down
    text(cx, tl, cx.font, ts, 720 - extra / 4, 'rgb(255,236,200)');
    cx.font = 'italic 400 46px Lora, Georgia, serif'; const sl = wrap(cx, e.sub, W * 0.84); text(cx, sl, cx.font, 46, 880 + extra * 0.75 + (sl.length - 1) * 28, 'rgb(240,230,215)');
    cx.font = '400 28px Inter, sans-serif'; const cl = wrap(cx, e.credit, W * 0.86); text(cx, cl, cx.font, 28 * 1.1, 1060 + extra * 0.75 + (sl.length - 1) * 56 + cl.length * 17, '#d0c8bc', false);
    const tpl = plan.template || 'classic';
    const paper = tpl === 'polaroid' ? texturedPaper('#ece3d4', '0,0,0', 0.05) : tpl === 'editorial' ? texturedPaper('#f5f1ea', '40,30,20', 0.02) : null;
    return { shots, caps, chapters, ttl, card, endAt, vig: vignette(), music, flash: plan.flash !== false && !plan.pure, template: tpl, paper, pure: !!plan.pure };
  }

  // a zoom under 1 asks for more than a 9:16 window holds: the whole photo, on a soft blurred copy of itself (as Instagram shows wide photos)
  const SOFT = new WeakMap();
  function soft(img) {
    if (SOFT.has(img)) return SOFT.get(img);
    const [sx, sy, sw, sh] = cam(img, 0.5, 0.5, 1), a = mk(W / 24, H / 24), ax = a.getContext('2d'); ax.imageSmoothingQuality = 'high'; ax.drawImage(img, sx, sy, sw, sh, 0, 0, a.width, a.height);
    const b = mk(W / 4, H / 4), bx = b.getContext('2d'); bx.imageSmoothingQuality = 'high'; bx.drawImage(a, 0, 0, b.width, b.height); bx.fillStyle = 'rgba(0,0,0,0.38)'; bx.fillRect(0, 0, b.width, b.height);
    SOFT.set(img, b); return b;
  }
  function drawable(src, fallback) {
    if (src && src.tagName === 'VIDEO' && src.readyState < 2 && fallback) return fallback;
    return src;
  }
  function drawCropped(x, img, filter, cx, cy, z, dx, dy, dw, dh, plain = false) {
    const [w, h] = dims(img);
    x.save();
    x.imageSmoothingQuality = 'high';
    if (filter && filter !== 'none' && 'filter' in x) x.filter = filter;
    if (dx === 0 && dy === 0 && dw === W && dh === H && z < 1) {
      const [ww0, wh0] = w / h > W / H ? [h * W / H, h] : [w, w * H / W], ww = ww0 / z, wh = wh0 / z;
      if (ww > w + 0.5 || wh > h + 0.5) {
        const pw = W * Math.min(1, w / ww), ph = H * Math.min(1, h / wh);
        x.filter = 'none';
        if (plain) { x.fillStyle = '#000'; x.fillRect(0, 0, W, H) } else x.drawImage(soft(img), 0, 0, W, H);
        if (filter && filter !== 'none' && 'filter' in x) x.filter = filter;
        x.drawImage(img, 0, 0, w, h, (W - pw) / 2, (H - ph) / 2, pw, ph);
        x.restore(); return;
      }
    }
    const r = Math.max(dw / w, dh / h), vw = dw / r / Math.max(1, z), vh = dh / r / Math.max(1, z);
    const sx = Math.min(Math.max(cx * w - vw / 2, 0), w - vw), sy = Math.min(Math.max(cy * h - vh / 2, 0), h - vh);
    x.drawImage(img, sx, sy, vw, vh, dx, dy, dw, dh);
    x.restore();
  }
  function shotFrame(x, s, t, R) {
    const span = Math.max(0.05, s.b - s.a), u = ease((t - s.a) / span);
    const [x0, y0, z0] = s.c0, [x1, y1, z1] = s.c1;
    let z = z0 * Math.pow(z1 / z0, u);
    const tpl = R ? R.template : 'classic';
    if (tpl === 'dump') { const pu = Math.min(1, Math.max(0, (t - s.a) / 0.22)); z *= 1 + 0.08 * (1 - pu) * (1 - pu) }
    const cx = x0 + (x1 - x0) * u, cy = y0 + (y1 - y0) * u;
    const img = drawable(s.src, s.fallback);

    if (tpl === 'collage' && s.srcs && s.srcs.length >= 2) {
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      if (s.srcs.length === 2) {
        drawCropped(x, drawable(s.srcs[0].src, s.srcs[0].fallback), s.srcs[0].filter, cx, cy, z, 0, 0, W, 954, s.plain);
        drawCropped(x, drawable(s.srcs[1].src, s.srcs[1].fallback), s.srcs[1].filter, 0.5, 0.5, 1 + 0.08 * u, 0, 966, W, 954, s.plain);
      } else {
        const hs = [0, 645, 1290];
        s.srcs.slice(0, 3).forEach((item, k) => {
          const rev = Math.min(1, Math.max(0, ((t - s.a) - k * Math.min(0.22, span * 0.22)) / 0.14));
          if (rev <= 0) return;
          x.save(); x.globalAlpha *= rev;
          drawCropped(x, drawable(item.src, item.fallback), item.filter, k === 0 ? cx : 0.5, k === 0 ? cy : 0.5, 1 + 0.07 * u, 0, hs[k], W, 630, s.plain);
          x.restore();
        });
      }
      return;
    }
    if (tpl === 'polaroid') {
      if (R && R.paper) x.drawImage(R.paper, 0, 0);
      const pw = 800, ph = 820, cw = 876, ch = 1020, deg = s.tilt || -3;
      x.save(); x.translate(W / 2, H / 2 - 40); x.rotate(deg * Math.PI / 180);
      x.shadowColor = 'rgba(0,0,0,0.34)'; x.shadowBlur = 42; x.shadowOffsetY = 18;
      x.fillStyle = '#fdfcf8'; x.fillRect(-cw / 2, -ch / 2, cw, ch);
      x.shadowColor = 'transparent';
      drawCropped(x, img, s.filter, cx, cy, z, -pw / 2, -ch / 2 + 38, pw, ph, true);
      if (s.stamp) { x.fillStyle = '#2b2118'; x.font = '600 44px Caveat, cursive'; x.textAlign = 'center'; x.fillText(s.stamp, 0, ch / 2 - 48) }
      x.restore();
      return;
    }
    if (tpl === 'editorial') {
      if (R && R.paper) x.drawImage(R.paper, 0, 0);
      const fw = 936, fh = 1170, fx = (W - fw) / 2, fy = 310;
      x.save(); x.shadowColor = 'rgba(0,0,0,0.12)'; x.shadowBlur = 28; x.shadowOffsetY = 12;
      x.fillStyle = '#e5dfd3'; x.fillRect(fx - 2, fy - 2, fw + 4, fh + 4); x.shadowColor = 'transparent';
      drawCropped(x, img, s.filter, cx, cy, z, fx, fy, fw, fh, true);
      x.fillStyle = '#5c534a'; x.font = '600 24px Inter, sans-serif'; x.textAlign = 'left';
      x.fillText(s.stamp || '', fx, fy + fh + 44);
      x.textAlign = 'right'; x.fillText('REAL ARCHIVE', fx + fw, fy + fh + 44);
      x.restore();
      return;
    }
    if (tpl === 'film35') {
      x.fillStyle = '#0d0b0a'; x.fillRect(0, 0, W, H);
      const jx = Math.sin(t * 11.3) * 2.5, jy = Math.cos(t * 7.9) * 2;
      x.save(); x.beginPath();
      if (x.roundRect) x.roundRect(34, 34, W - 68, H - 68, 28); else x.rect(34, 34, W - 68, H - 68);
      x.clip();
      drawCropped(x, img, s.filter, cx, cy, z, jx, jy, W, H, s.plain);
      x.restore();
      return;
    }
    drawCropped(x, img, s.filter, cx, cy, z, 0, 0, W, H, s.plain);
  }

  function draw(x, R, t) {                   // one frame at time t (seconds)
    const { shots, caps, chapters, ttl, card, endAt, vig, music, template: tpl } = R, B = music.beat, tc = t + 0.5 / 30;
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    const si = shots.findIndex(s => tc < s.b);
    const s = si >= 0 ? shots[si] : shots[shots.length - 1];
    const vigOf = s => { if (s.vig && tpl !== 'editorial' && tpl !== 'polaroid') { x.globalAlpha = s.vig; x.drawImage(vig, 0, 0, W, H); x.globalAlpha = 1 } };
    if (tc >= endAt) {                       // the end card, crossfading in over one beat
      const k = Math.min(1, (tc - endAt) / B); const last = shots[shots.length - 1];
      if (k < 1) { shotFrame(x, last, t, R); vigOf(last) } x.globalAlpha = k; x.drawImage(card, 0, 0); x.globalAlpha = 1;
    } else {
      if (tpl === 'editorial' && si > 0 && t - s.a < 0.28) {
        const prev = shots[si - 1], k = Math.min(1, Math.max(0, (t - s.a) / 0.28));
        shotFrame(x, prev, t, R);
        x.save(); x.globalAlpha = k; shotFrame(x, s, t, R); x.restore();
      } else { shotFrame(x, s, t, R); vigOf(s) }
    }
    if (tc < endAt) {
      if (tpl === 'dump' && s.stamp) {
        x.save(); x.font = '600 26px ui-monospace, monospace';
        const tw = x.measureText(s.stamp).width + 36;
        x.fillStyle = 'rgba(0,0,0,0.58)';
        if (x.roundRect) { x.beginPath(); x.roundRect(48, 250, tw, 46, 23); x.fill() } else x.fillRect(48, 250, tw, 46);
        x.fillStyle = '#fff'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(s.stamp, 66, 273);
        x.restore();
      }
      if (tpl === 'film35' && s.stamp) {
        x.save(); x.font = '700 34px ui-monospace, monospace'; x.textAlign = 'right';
        x.shadowColor = 'rgba(255,110,20,0.85)'; x.shadowBlur = 12; x.fillStyle = '#ff9642';
        x.fillText(s.stamp, W - 74, H - 240); x.restore();
      }
    }
    if (music.gate && tc >= music.gate[0] && tc < music.gate[1]) { x.fillStyle = '#000'; x.fillRect(0, 0, W, H) }   // the silent beat: black
    x.globalCompositeOperation = 'lighter';
    if (R.flash !== false) for (const [tf, amt] of music.hits) { const d = tc - tf; if (d >= 0 && d < 0.14) { const v = Math.round(amt * (1 - Math.max(0, t - tf) / 0.14)); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, W, H) } }
    x.globalCompositeOperation = 'source-over';
    if (chapters && chapters.length) for (const ch of chapters) if (t >= ch.a && t < ch.b) {
      const o = Math.min(1, (t - ch.a) / 0.18, (ch.b - t) / 0.22);
      x.save(); x.globalAlpha = o; x.fillStyle = 'rgba(255,255,255,0.92)'; x.font = '150px Anton, Impact, sans-serif'; x.textAlign = 'left';
      x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 22; x.fillText(ch.num, 64, 380);
      x.font = '700 28px Inter, sans-serif'; x.fillStyle = '#ffd34d'; x.fillText(ch.tag, 68, 430);
      x.restore();
    }
    for (const c of caps) if (t >= c.a && t < c.b) {
      const o = Math.min(1, (t - c.a) / 0.25, (c.b - t) / 0.25); x.globalAlpha = o;
      if (tpl === 'editorial' || tpl === 'polaroid') {
        const yCap = tpl === 'editorial' ? 1620 : 1490;
        text(x, wrap(x, c.text, W * 0.84), SERIF, 54, yCap, '#1c1814', false);
      } else {
        const g = x.createLinearGradient(0, 1120, 0, 1460); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, 'rgba(0,0,0,0.42)'); g.addColorStop(0.65, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g; x.fillRect(0, 1120, W, 340); x.font = SERIF; text(x, wrap(x, c.text, W * 0.84), SERIF, 62, 1290, 'rgb(255,250,240)');
      }
      x.globalAlpha = 1;
    }
    if (ttl && t >= ttl.a && t < ttl.b) { x.globalAlpha = Math.min(1, (ttl.b - t) / 0.25); x.font = BIG; text(x, wrap(x, ttl.text, W * 0.9), BIG, 160, 1330, 'rgb(255,236,200)'); x.globalAlpha = 1 }
    const fade = music.fade || 2.5;
    if (t > music.end - fade) { x.fillStyle = `rgba(0,0,0,${Math.min(1, 1 - (music.end - t) / fade)})`; x.fillRect(0, 0, W, H) }
  }

  // Sound & Video Sync. Phones allow sound only when it starts from a tap, and making the music takes seconds, so unlock() runs inside the
  // tap: it resumes an audio context and plays a silent clip on an <audio> element, which may then play again later.
  let AC0 = null, EL = null;
  const MEDIA_SRC = new WeakMap();
  const SILENT = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQgAAAAAAAAAAAAAAA==';
  function unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (_) {}   // Safari 17+: Web Audio ignores the silent switch too
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && (!AC0 || AC0.state === 'closed')) AC0 = new AC();
    if (AC0) {
      if (AC0.state !== 'running') AC0.resume().catch(() => {});
      const b = AC0.createBuffer(1, 1, AC0.sampleRate), s = AC0.createBufferSource(); s.buffer = b; s.connect(AC0.destination); s.start();
    }
    if (!EL) { EL = new Audio(); EL.preload = 'auto'; EL.setAttribute('playsinline', '') }
    if (EL.paused) { EL.src = SILENT; EL.play().catch(() => {}) }
    return AC0;
  }
  const wavURL = m => m._url || (m._url = URL.createObjectURL(window.Synth.wav(m)));
  function bufferOf(ac, m) {
    const buf = ac.createBuffer(2, m.L.length, window.Synth.SR);   // the context resamples if the device runs at another rate
    buf.copyToChannel(m.L, 0); buf.copyToChannel(m.R, 1); return buf;
  }
  function shotVideos(s) {
    if (!s) return [];
    const out = [];
    if (s.src && s.src.tagName === 'VIDEO') out.push({ v: s.src, trimStart: s.trimStart, trimLen: s.trimLen, clipOffset: s.clipOffset, a: s.a });
    if (s.srcs) s.srcs.forEach(q => { if (q.src && q.src.tagName === 'VIDEO' && !out.some(o => o.v === q.src)) out.push({ v: q.src, trimStart: q.trimStart, trimLen: q.trimLen, clipOffset: q.clipOffset, a: s.a }) });
    return out;
  }
  function activeVideos(R, t) {
    const tc = t + 0.5 / 30, cur = R.shots.find(s => tc < s.b), next = R.shots.find(s => s.a > tc && s.a - tc < 0.7);
    return { cur, next, curVids: tc < R.endAt ? shotVideos(cur) : [] };
  }
  function syncVideos(R, t, playing, vids) {
    const { cur, next, curVids } = activeVideos(R, t);
    const keep = new Set();
    const targetTime = (item, at) => {
      const len = Math.max(0.5, item.trimLen || item.v.duration || 4);
      return (item.trimStart || 0) + (((item.clipOffset || 0) + Math.max(0, at - item.a)) % len);
    };
    curVids.forEach(item => {
      const v = item.v, want = targetTime(item, t); keep.add(v);
      if (Math.abs(v.currentTime - want) > (playing ? 0.35 : 0.06)) { try { v.currentTime = want } catch (_) {} }
      if (playing && v.paused) v.play().catch(() => {});
      else if (!playing && !v.paused) v.pause();
    });
    if (playing && next) shotVideos(next).forEach(item => {
      if (keep.has(item.v)) return;
      const nv = item.v, want = targetTime(item, next.a); keep.add(nv);
      if (!nv.paused) nv.pause();
      if (Math.abs(nv.currentTime - want) > 0.25) { try { nv.currentTime = want } catch (_) {} }
    });
    for (const v of vids) if (!keep.has(v) && !v.paused) v.pause();
    return cur;
  }
  function seekPreview(canvas, R, t) {
    const x = canvas.getContext('2d'), vids = new Set(R.shots.flatMap(shotVideos).map(o => o.v));
    const cur = syncVideos(R, t, false, vids);
    draw(x, R, t);
    if (t < R.endAt) shotVideos(cur).forEach(({ v }) => {
      v.addEventListener('seeked', () => draw(x, R, t), { once: true });
    });
  }
  // the frame loop: clock() gives seconds since the music started (null before it starts)
  function loop(x, R, clock, { onTime, signal, onFrame } = {}) {
    return new Promise(done => {
      const tick = () => {
        if (signal && signal.aborted) { done(); return }
        const t = clock();
        if (t !== null) {
          const ct = Math.max(0, Math.min(t, R.music.end - 1e-3));
          if (onFrame) onFrame(ct);
          draw(x, R, ct);
          if (onTime) onTime(t);
        }
        if (t !== null && t >= R.music.end) done(); else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  // play the reel on a canvas with its music, from `from` seconds; record = true records it (always from the start).
  // Resolves with {blob, type} or null. seek(t) moves a reel that is playing; it returns false if it cannot (then play again from t).
  let SEEK = null;
  function seek(t) { return SEEK ? (SEEK(t), true) : false }
  async function play(canvas, R, { record = false, onTime, signal, from = 0, auto = false, audioMode = 'music' } = {}) {
    const x = canvas.getContext('2d'), m = R.music; unlock(); from = record ? 0 : Math.max(0, Math.min(from, m.end - 0.05));
    const vids = [...new Set(R.shots.flatMap(s => [s.src, ...(s.srcs || []).map(q => q.src)]).filter(v => v && v.tagName === 'VIDEO'))];
    const mixClips = vids.length > 0 && (audioMode === 'duck' || audioMode === 'original');
    vids.forEach(v => { v.muted = !mixClips; v.volume = 1 });
    syncVideos(R, from, false, vids);
    draw(x, R, from);
    if (!record && !mixClips) {              // through the <audio> element; its clock, smoothed between its updates
      let ok = true;
      try { if (EL.src !== wavURL(m)) EL.src = wavURL(m); EL.currentTime = from; await EL.play(); if (Math.abs(EL.currentTime - from) > 0.3) EL.currentTime = from } catch (e) { if (auto) throw e; ok = false }
      if (ok) {
        let base = -1, at = 0;
        const clock = () => { const ct = EL.currentTime, now = performance.now(); if (ct !== base) { base = ct; at = now } return EL.ended ? m.end : EL.paused ? ct : base + (now - at) / 1000 };
        SEEK = t => { EL.currentTime = Math.max(0, Math.min(t, m.end - 0.05)); base = -1; syncVideos(R, t, true, vids) };
        try { await loop(x, R, clock, { onTime, signal, onFrame: ct => syncVideos(R, ct, true, vids) }) }
        finally { SEEK = null; EL.pause(); vids.forEach(v => v.pause()) }
        return null;
      }
    }
    const ac = AC0; if (!ac) throw new Error('This browser cannot play sound.');
    if (ac.state !== 'running') await ac.resume();
    const musicGain = ac.createGain(), masterOut = ac.createGain();
    musicGain.gain.value = (m.silent || (mixClips && audioMode === 'original')) ? 0 : 1;
    musicGain.connect(masterOut);
    masterOut.connect(ac.destination);
    let srcN = null;
    if (!m.silent && m.L && m.L.length) {
      srcN = ac.createBufferSource(); srcN.buffer = bufferOf(ac, m); srcN.connect(musicGain);
    }
    const vidGains = new Map();
    if (mixClips) {
      vids.forEach(v => {
        let node = MEDIA_SRC.get(v);
        if (!node) { try { node = ac.createMediaElementSource(v); MEDIA_SRC.set(v, node) } catch (_) {} }
        if (node) {
          try { node.disconnect() } catch (_) {}
          const g = ac.createGain(); g.gain.value = 0;
          node.connect(g); g.connect(masterOut); vidGains.set(v, g);
        }
      });
    }
    let rec = null, parts = [], type = null;
    if (record) {
      type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
      if (!type) throw new Error('This browser cannot record video.');
      const dest = ac.createMediaStreamDestination(); masterOut.connect(dest);
      const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6, audioBitsPerSecond: 192000 }); rec.ondataavailable = e => { if (e.data.size) parts.push(e.data) };
      rec.start(1000);
    }
    let t0 = ac.currentTime + 0.15 - from;
    if (srcN) srcN.start(t0 + from, from);
    const onFrame = ct => {
      const cur = syncVideos(R, ct, true, vids);
      if (mixClips) {
        const actItem = ct < R.endAt ? shotVideos(cur)[0] : null;
        const activeVid = actItem ? actItem.v : null;
        const vidAud = !!(activeVid && cur.hasAudio);
        const wantMusic = m.silent ? 0 : audioMode === 'original' ? (activeVid ? 0 : 0.25) : (vidAud ? 0.26 : 1);
        musicGain.gain.setTargetAtTime(wantMusic, ac.currentTime, 0.04);
        vidGains.forEach((g, v) => g.gain.setTargetAtTime(v === activeVid ? 1 : 0, ac.currentTime, 0.02));
      }
    };
    if (!record && mixClips) {
      SEEK = t => {
        t0 = ac.currentTime - Math.max(0, Math.min(t, m.end - 0.05));
        if (srcN) { try { srcN.stop() } catch (_) {} srcN = ac.createBufferSource(); srcN.buffer = bufferOf(ac, m); srcN.connect(musicGain); srcN.start(ac.currentTime, Math.max(0, Math.min(t, m.end - 0.05))) }
        syncVideos(R, t, true, vids);
      };
    }
    try { await loop(x, R, () => ac.currentTime - t0, { onTime, signal, onFrame }) }
    finally {
      SEEK = null;
      if (srcN) try { srcN.stop() } catch (_) {}
      vids.forEach(v => { v.pause(); v.muted = true });
      try { masterOut.disconnect() } catch (_) {}
    }
    let out = null;
    if (rec) { await new Promise(ok => { rec.onstop = ok; rec.stop() }); out = { blob: new Blob(parts, { type: type.split(';')[0] }), type: type.split(';')[0] } }
    return out;
  }

  window.Film = { W, H, prepare, draw, play, seek, seekPreview, unlock, grade, cam, get audio() { return EL }, get context() { return AC0 } };
})();
