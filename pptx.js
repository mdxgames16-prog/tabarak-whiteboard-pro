'use strict';
/* Tabarak Whiteboard — PowerPoint (.pptx) viewer.
   Renders each slide onto a canvas, on this device only: text (incl. Arabic RTL),
   pictures, tables and shapes. No animations/transitions; SmartArt and charts show
   as labelled placeholders; fonts are substituted with system fonts. */
const PPTX = (() => {
  const EMU = 9525; /* EMU per px at 96 dpi */
  const FONT = "Tahoma, 'Segoe UI', Arial, sans-serif";

  const parseXml = (s) => new DOMParser().parseFromString(s, 'application/xml');
  const kids = (n, l) => n ? [...n.children].filter(c => c.localName === l) : [];
  const kid = (n, l) => kids(n, l)[0] || null;
  const desc = (n, l) => n ? [...n.getElementsByTagNameNS('*', l)] : [];
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const emu = (v, d = 0) => (v == null ? d : +v / EMU);

  function resolvePath(baseDir, target) {
    const parts = baseDir.split('/').filter(Boolean);
    for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); }
    return parts.join('/');
  }
  const dirOf = (p) => p.slice(0, p.lastIndexOf('/'));

  async function readRels(zip, path) {
    const rp = dirOf(path) + '/_rels/' + path.slice(path.lastIndexOf('/') + 1) + '.rels';
    const f = zip.file(rp); const map = {};
    if (!f) return map;
    desc(parseXml(await f.async('text')), 'Relationship').forEach(r => {
      map[r.getAttribute('Id')] = { target: r.getAttribute('Target'), type: r.getAttribute('Type') || '' };
    });
    return map;
  }

  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff', emf: 'image/x-emf', wmf: 'image/x-wmf' };
  async function mediaUrl(zip, path) {
    const f = zip.file(path); if (!f) return null;
    const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    return 'data:' + (MIME[ext] || 'image/png') + ';base64,' + (await f.async('base64'));
  }

  /* ---------- colors ---------- */
  function hexToRgb(h) { const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function rgbCss([r, g, b]) { return `rgb(${r},${g},${b})`; }
  function applyLum([r, g, b], lumMod, lumOff, tint, shade) {
    let f = (v) => v;
    if (shade != null) f = (v) => Math.round(v * shade / 100000);
    if (tint != null) f = (v) => Math.round(v * tint / 100000 + 255 * (100000 - tint) / 100000);
    if (lumMod != null || lumOff != null) f = (v) => Math.max(0, Math.min(255, Math.round(v * (lumMod == null ? 100000 : lumMod) / 100000 + 255 * (lumOff || 0) / 100000)));
    return [f(r), f(g), f(b)];
  }
  const SCHEME_MAP = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
  function colFrom(parent, theme) {
    if (!parent) return null;
    const c = parent.children[0]; if (!c) return null;
    const t = c.localName;
    let rgb = null;
    if (t === 'srgbClr') rgb = hexToRgb(c.getAttribute('val'));
    else if (t === 'sysClr') rgb = hexToRgb(c.getAttribute('lastClr') || '000000');
    else if (t === 'schemeClr') {
      let k = c.getAttribute('val'); k = SCHEME_MAP[k] || k;
      rgb = theme && theme[k] ? hexToRgb(theme[k]) : null;
    } else if (t === 'prstClr') {
      const N = { white: 'FFFFFF', black: '000000', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', orange: 'FFA500', purple: '800080', brown: 'A52A2A', pink: 'FFC0CB', cyan: '00FFFF', magenta: 'FF00FF', navy: '000080', darkBlue: '00008B', lightGray: 'D3D3D3', darkGray: 'A9A9A9', dkBlue: '00008B', ltGray: 'D3D3D3' };
      const v = N[c.getAttribute('val')]; rgb = v ? hexToRgb(v) : [0, 0, 0];
    } else return null;
    if (!rgb) return null;
    const lumMod = kid(c, 'lumMod'), lumOff = kid(c, 'lumOff'), tint = kid(c, 'tint'), shade = kid(c, 'shade');
    rgb = applyLum(rgb, lumMod && +lumMod.getAttribute('val'), lumOff && +lumOff.getAttribute('val'), tint && +tint.getAttribute('val'), shade && +shade.getAttribute('val'));
    const alpha = kid(c, 'alpha');
    if (alpha) { const a = +alpha.getAttribute('val') / 100000; return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(2)})`; }
    return rgbCss(rgb);
  }

  /* ---------- theme ---------- */
  async function readTheme(zip, themePath) {
    const f = themePath && zip.file(themePath); const th = {};
    if (!f) return th;
    const doc = parseXml(await f.async('text'));
    const scheme = desc(doc, 'clrScheme')[0];
    if (scheme) for (const c of scheme.children) {
      const s = kid(c, 'srgbClr'), y = kid(c, 'sysClr');
      if (s) th[c.localName] = s.getAttribute('val');
      else if (y) th[c.localName] = y.getAttribute('lastClr') || '000000';
    }
    return th;
  }

  /* ---------- placeholders & list styles from layout/master ---------- */
  function collectPh(partDoc) {
    const map = {};
    desc(partDoc, 'sp').forEach(sp => {
      const ph = desc(kid(kid(sp, 'nvSpPr'), 'nvPr'), 'ph')[0]; if (!ph) return;
      const key = (ph.getAttribute('type') || 'body') + '|' + (ph.getAttribute('idx') || '');
      const xf = kid(kid(sp, 'spPr'), 'xfrm');
      if (xf && kid(xf, 'off') && kid(xf, 'ext')) map[key] = xf;
    });
    return map;
  }
  function collectTxStyles(masterDoc, theme) {
    const out = { title: {}, body: {}, other: {} };
    const txStyles = desc(masterDoc, 'txStyles')[0]; if (!txStyles) return out;
    const grab = (styleNode, into) => {
      if (!styleNode) return;
      for (let l = 1; l <= 9; l++) {
        const lp = kid(styleNode, 'lvl' + l + 'pPr'); if (!lp) continue;
        const def = kid(lp, 'defRPr');
        into[l - 1] = {
          sz: def && def.getAttribute('sz') ? +def.getAttribute('sz') / 100 : null,
          b: def ? def.getAttribute('b') === '1' : null,
          col: def ? colFrom(kid(def, 'solidFill'), theme) : null
        };
      }
    };
    grab(kid(txStyles, 'titleStyle'), out.title);
    grab(kid(txStyles, 'bodyStyle'), out.body);
    grab(kid(txStyles, 'otherStyle'), out.other);
    return out;
  }

  /* ---------- text ---------- */
  function spanHtml(txt, rPr, ctx, lvlStyle) {
    let sz = rPr && rPr.getAttribute('sz') ? +rPr.getAttribute('sz') / 100 : (lvlStyle && lvlStyle.sz) || ctx.defSz;
    let css = 'font-size:' + (sz * 96 / 72).toFixed(1) + 'px;';
    const b = rPr ? rPr.getAttribute('b') : null;
    if (b === '1' || (b == null && lvlStyle && lvlStyle.b)) css += 'font-weight:700;';
    if (rPr && rPr.getAttribute('i') === '1') css += 'font-style:italic;';
    if (rPr && ['sng', 'dbl'].includes(rPr.getAttribute('u'))) css += 'text-decoration:underline;';
    const col = (rPr && colFrom(kid(rPr, 'solidFill'), ctx.theme)) || (lvlStyle && lvlStyle.col);
    if (col) css += 'color:' + col + ';';
    const base = rPr ? +(rPr.getAttribute('baseline') || 0) : 0;
    if (base !== 0) css += 'font-size:' + (sz * 96 / 72 * 0.65).toFixed(1) + 'px;vertical-align:' + (base > 0 ? 'super' : 'sub') + ';';
    return '<span style="' + css + '">' + esc(txt) + '</span>';
  }
  function paraHtml(p, ctx, styleSet) {
    const pPr = kid(p, 'pPr');
    const lvl = pPr ? +(pPr.getAttribute('lvl') || 0) : 0;
    const lvlStyle = (styleSet && styleSet[Math.min(lvl, 8)]) || null;
    const rtl = pPr && pPr.getAttribute('rtl') === '1';
    const algn = pPr && pPr.getAttribute('algn');
    const align = { ctr: 'center', r: 'right', just: 'justify', l: 'left' }[algn] || (rtl ? 'right' : 'left');
    let bullet = '';
    if (pPr && !kid(pPr, 'buNone')) {
      const bc = kid(pPr, 'buChar'), ba = kid(pPr, 'buAutoNum');
      if (bc) bullet = bc.getAttribute('char') + ' ';
      else if (ba) { ctx.n = (ctx.n || 0) + 1; bullet = ctx.n + '. '; }
      else if (lvl > 0 || kid(pPr, 'buFont') || kid(pPr, 'buFontTx')) bullet = '• ';
    }
    let runs = '';
    for (const c of p.children) {
      if (c.localName === 'r' || c.localName === 'fld') {
        const t = kid(c, 't'); if (t) runs += spanHtml(t.textContent, kid(c, 'rPr'), ctx, lvlStyle);
      } else if (c.localName === 'br') runs += '<br/>';
    }
    if (!runs) runs = '&#160;';
    let style = 'margin:0 0 4px;text-align:' + align + ';line-height:1.25;';
    if (lvl) style += 'padding-inline-start:' + lvl * 22 + 'px;';
    const spcBef = pPr && kid(pPr, 'spcBef'), spcPts = spcBef && kid(spcBef, 'spcPts');
    if (spcPts) style += 'margin-top:' + (+spcPts.getAttribute('val') / 100 * 96 / 72).toFixed(1) + 'px;';
    return '<div dir="' + (rtl ? 'rtl' : 'ltr') + '" style="' + style + '">' + (bullet ? esc(bullet) : '') + runs + '</div>';
  }
  function txBodyHtml(txBody, ctx, styleSet) {
    return desc(txBody, 'p').filter(p => p.parentNode === txBody).map(p => paraHtml(p, ctx, styleSet)).join('');
  }

  /* ---------- shapes ---------- */
  function fillCss(spPr, ctx) {
    if (!spPr) return '';
    if (kid(spPr, 'noFill')) return '';
    const sf = kid(spPr, 'solidFill'); if (sf) { const c = colFrom(sf, ctx.theme); return c ? 'background:' + c + ';' : ''; }
    const gf = kid(spPr, 'gradFill');
    if (gf) {
      const stops = desc(gf, 'gs');
      const c1 = stops[0] && colFrom(stops[0], ctx.theme), c2 = stops[1] && colFrom(stops[1], ctx.theme);
      if (c1) return 'background:' + (c2 ? 'linear-gradient(180deg,' + c1 + ',' + c2 + ')' : c1) + ';';
    }
    return '';
  }
  function lineCss(spPr, ctx) {
    const ln = spPr && kid(spPr, 'ln'); if (!ln) return '';
    if (kid(ln, 'noFill')) return 'border:none;';
    const sf = kid(ln, 'solidFill'); const c = sf && colFrom(sf, ctx.theme);
    const w = ln.getAttribute('w') ? Math.max(1, emu(+ln.getAttribute('w'))) : 1;
    return 'border:' + w.toFixed(1) + 'px solid ' + (c || '#000') + ';box-sizing:border-box;';
  }
  function xfrmCss(xf, t) {
    const off = kid(xf, 'off'), ext = kid(xf, 'ext');
    let x = emu(off.getAttribute('x')), y = emu(off.getAttribute('y')), cx = emu(ext.getAttribute('cx')), cy = emu(ext.getAttribute('cy'));
    x = x * t.sx + t.dx; y = y * t.sy + t.dy; cx *= t.sx; cy *= t.sy;
    let tr = '';
    const rot = +(xf.getAttribute('rot') || 0) / 60000;
    const fh = xf.getAttribute('flipH') === '1', fv = xf.getAttribute('flipV') === '1';
    if (rot) tr += ' rotate(' + rot + 'deg)';
    if (fh) tr += ' scaleX(-1)'; if (fv) tr += ' scaleY(-1)';
    return 'position:absolute;left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px;width:' + Math.max(1, cx).toFixed(1) + 'px;height:' + Math.max(1, cy).toFixed(1) + 'px;' + (tr ? 'transform:' + tr + ';' : '');
  }
  const IDT = { sx: 1, sy: 1, dx: 0, dy: 0 };

  function spHtml(sp, ctx, t) {
    const nvPr = kid(kid(sp, 'nvSpPr'), 'nvPr');
    const ph = nvPr && kid(nvPr, 'ph');
    const phType = ph ? (ph.getAttribute('type') || 'body') : null;
    const phIdx = ph ? (ph.getAttribute('idx') || '') : '';
    const spPr = kid(sp, 'spPr');
    let xf = spPr && kid(spPr, 'xfrm');
    if (ph && (!xf || !kid(xf, 'off') || !kid(xf, 'ext'))) {
      const key = phType + '|' + phIdx, key2 = phType + '|';
      xf = ctx.layoutPh[key] || ctx.layoutPh[key2] || ctx.masterPh[key] || ctx.masterPh[key2] || xf;
    }
    if (!xf || !kid(xf, 'off') || !kid(xf, 'ext')) return '';
    const geom = spPr && kid(spPr, 'prstGeom');
    const prst = geom ? geom.getAttribute('prst') : 'rect';
    let css = xfrmCss(xf, t) + 'overflow:hidden;' + fillCss(spPr, ctx) + lineCss(spPr, ctx);
    if (prst === 'ellipse' || prst === 'oval') css += 'border-radius:50%;';
    else if (prst && prst.startsWith('round')) css += 'border-radius:12px;';
    const txBody = kid(sp, 'txBody');
    let inner = '';
    if (txBody) {
      const bodyPr = kid(txBody, 'bodyPr') || {};
      const anchor = bodyPr.getAttribute ? bodyPr.getAttribute('anchor') : null;
      const just = { ctr: 'center', b: 'flex-end' }[anchor] || 'flex-start';
      const lI = emu(bodyPr.getAttribute ? bodyPr.getAttribute('lIns') : 91440, 9.6), tI = emu(bodyPr.getAttribute ? bodyPr.getAttribute('tIns') : 45720, 4.8),
        rI = emu(bodyPr.getAttribute ? bodyPr.getAttribute('rIns') : 91440, 9.6), bI = emu(bodyPr.getAttribute ? bodyPr.getAttribute('bIns') : 45720, 4.8);
      const wrap = bodyPr.getAttribute && bodyPr.getAttribute('wrap') === 'none' ? 'white-space:nowrap;' : '';
      const styleSet = phType === 'title' || phType === 'ctrTitle' ? ctx.styles.title : phType === 'subTitle' ? ctx.styles.other : ctx.styles.body;
      inner = '<div style="width:100%;height:100%;display:flex;flex-direction:column;justify-content:' + just + ';padding:' + tI.toFixed(1) + 'px ' + rI.toFixed(1) + 'px ' + bI.toFixed(1) + 'px ' + lI.toFixed(1) + 'px;box-sizing:border-box;' + wrap + '">' +
        txBodyHtml(txBody, { theme: ctx.theme, defSz: ctx.defSz }, styleSet) + '</div>';
    }
    return '<div style="' + css + '">' + inner + '</div>';
  }

  function picHtml(pic, ctx, t) {
    const blipFill = kid(pic, 'blipFill'); if (!blipFill) return '';
    const blip = kid(blipFill, 'blip'); if (!blip) return '';
    const rid = blip.getAttribute('r:embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
    const url = rid && ctx.media ? ctx.media[rid] : null;
    const spPr = kid(pic, 'spPr'); const xf = spPr && kid(spPr, 'xfrm');
    if (!xf || !kid(xf, 'off') || !kid(xf, 'ext')) return '';
    const css = xfrmCss(xf, t) + 'overflow:hidden;';
    if (!url) return '<div style="' + css + 'background:#eee;border:1px dashed #999;"></div>';
    const nvPr = kid(kid(pic, 'nvPicPr'), 'nvPr');
    const isMedia = nvPr && (kid(nvPr, 'videoFile') || kid(nvPr, 'audioFile'));
    if (isMedia) return '<div style="' + css + 'background:#12304a;color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;">🎬 فيديو — يتشغّل من العرض الأصلي</div>';
    const sr = kid(blipFill, 'srcRect');
    if (sr) {
      const l = (+sr.getAttribute('l') || 0) / 100000, tp = (+sr.getAttribute('t') || 0) / 100000, r = (+sr.getAttribute('r') || 0) / 100000, b = (+sr.getAttribute('b') || 0) / 100000;
      const w = 100 / Math.max(0.01, 1 - l - r), h = 100 / Math.max(0.01, 1 - tp - b);
      return '<div style="' + css + '"><img src="' + url + '" style="position:absolute;width:' + w.toFixed(2) + '%;height:' + h.toFixed(2) + '%;left:' + (-l * w).toFixed(2) + '%;top:' + (-tp * h).toFixed(2) + '%;max-width:none;max-height:none;" /></div>';
    }
    const stretch = kid(kid(blipFill, 'stretch'), 'fillRect');
    return '<div style="' + css + '"><img src="' + url + '" style="width:100%;height:100%;object-fit:' + (stretch ? 'fill' : 'cover') + ';" />' + '</div>';
  }

  function tableHtml(gf, ctx, t) {
    const tbl = desc(gf, 'tbl')[0]; if (!tbl) return '';
    const xf = kid(kid(gf, 'xfrm'), 'off') ? kid(gf, 'xfrm') : null;
    if (!xf) return '';
    const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map(c => emu(c.getAttribute('w')));
    const rows = kids(tbl, 'tr');
    const totalW = cols.reduce((a, b) => a + b, 0) || 1;
    let html = '<table style="width:100%;height:100%;border-collapse:collapse;table-layout:fixed;">';
    rows.forEach(tr => {
      html += '<tr style="height:' + (emu(tr.getAttribute('h')) * t.sy).toFixed(1) + 'px;">';
      kids(tr, 'tc').forEach(tc => {
        if (tc.getAttribute('hMerge') === '1' || tc.getAttribute('vMerge') === '1') return;
        const span = +(tc.getAttribute('gridSpan') || 1), rsp = +(tc.getAttribute('rowSpan') || 1);
        const tcPr = kid(tc, 'tcPr');
        let st = 'border:1px solid #888;padding:4px 6px;overflow:hidden;vertical-align:top;';
        if (tcPr) {
          const sf = kid(tcPr, 'solidFill'); const c = sf && colFrom(sf, ctx.theme);
          if (c) st += 'background:' + c + ';';
          const lnL = kid(tcPr, 'lnL'), sfL = lnL && kid(lnL, 'solidFill'); const cL = sfL && colFrom(sfL, ctx.theme);
          if (cL) st += 'border-color:' + cL + ';';
        }
        html += '<td' + (span > 1 ? ' colspan="' + span + '"' : '') + (rsp > 1 ? ' rowspan="' + rsp + '"' : '') + ' style="' + st + '">' +
          txBodyHtml(kid(tc, 'txBody'), { theme: ctx.theme, defSz: ctx.defSz }, ctx.styles.body) + '</td>';
      });
      html += '</tr>';
    });
    html += '</table>';
    return '<div style="' + xfrmCss(xf, t) + '">' + html + '</div>';
  }

  function graphicFrameHtml(gf, ctx, t) {
    if (desc(gf, 'tbl').length) return tableHtml(gf, ctx, t);
    const gd = desc(gf, 'graphicData')[0];
    const uri = gd ? gd.getAttribute('uri') || '' : '';
    const xf = kid(gf, 'xfrm');
    if (!xf || !kid(xf, 'off')) return '';
    const label = uri.includes('chart') ? '📊 رسم بياني — بيظهر في ملف العرض الأصلي'
      : uri.includes('diagram') ? '🧩 مخطط SmartArt — بيظهر في ملف العرض الأصلي' : 'عنصر غير مدعوم';
    return '<div style="' + xfrmCss(xf, t) + 'background:#f3f3f3;border:2px dashed #999;color:#555;display:flex;align-items:center;justify-content:center;text-align:center;font-size:16px;padding:8px;">' + label + '</div>';
  }

  function grpHtml(grp, ctx, t) {
    const xf = kid(kid(grp, 'grpSpPr'), 'xfrm');
    let nt = t;
    if (xf && kid(xf, 'off') && kid(xf, 'ext') && kid(xf, 'chOff') && kid(xf, 'chExt')) {
      const off = kid(xf, 'off'), ext = kid(xf, 'ext'), co = kid(xf, 'chOff'), ce = kid(xf, 'chExt');
      const sx = emu(ext.getAttribute('cx')) / Math.max(1, emu(ce.getAttribute('cx'))), sy = emu(ext.getAttribute('cy')) / Math.max(1, emu(ce.getAttribute('cy')));
      nt = {
        sx: t.sx * sx, sy: t.sy * sy,
        dx: t.dx + t.sx * (emu(off.getAttribute('x')) - sx * emu(co.getAttribute('x'))),
        dy: t.dy + t.sy * (emu(off.getAttribute('y')) - sy * emu(co.getAttribute('y')))
      };
    }
    return treeHtml(grp, ctx, nt);
  }

  function treeHtml(node, ctx, t) {
    let out = '';
    if (!node) return out;
    for (const c of node.children) {
      try {
        if (c.localName === 'sp') out += spHtml(c, ctx, t);
        else if (c.localName === 'grpSp') out += grpHtml(c, ctx, t);
        else if (c.localName === 'graphicFrame') out += graphicFrameHtml(c, ctx, t);
        else if (c.localName === 'pic') out += picHtml(c, ctx, t);
      } catch (e) { ctx.skipped = (ctx.skipped || 0) + 1; }
    }
    return out;
  }

  async function slideHtml(slideDoc, ctx) {
    if (!slideDoc || !slideDoc.documentElement || slideDoc.documentElement.localName === 'parsererror') throw new Error('bad slide xml');
    /* prefetch every picture on this slide so rendering stays in z-order */
    ctx.media = {};
    try {
      for (const b of desc(slideDoc, 'blip')) {
        const rid = b.getAttribute('r:embed') || b.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
        const rel = rid && ctx.rels[rid];
        if (rel && !ctx.media[rid]) ctx.media[rid] = await mediaUrl(ctx.zip, resolvePath(ctx.dir, rel.target));
      }
    } catch (e) { /* a broken picture never blocks the slide */ }
    const cSld = kid(slideDoc.documentElement, 'cSld');
    return treeHtml(kid(cSld, 'spTree'), ctx, IDT);
  }

  async function bgCss(slideDoc, layoutDoc, masterDoc, ctx) {
    for (const [docu, rels, dir] of [[slideDoc, ctx.rels, ctx.dir], [layoutDoc, ctx.layoutRels, ctx.layoutDir], [masterDoc, ctx.masterRels, ctx.masterDir]]) {
      if (!docu) continue;
      const bg = desc(docu.documentElement, 'bg')[0]; if (!bg) continue;
      const bgPr = kid(bg, 'bgPr'); if (!bgPr) continue;
      const sf = kid(bgPr, 'solidFill'); if (sf) { const c = colFrom(sf, ctx.theme); if (c) return c; }
      const bf = kid(bgPr, 'blipFill');
      if (bf) {
        const blip = kid(bf, 'blip');
        const rid = blip && (blip.getAttribute('r:embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed'));
        const rel = rid && rels[rid];
        if (rel) { const u = await mediaUrl(ctx.zip, resolvePath(dir, rel.target)); if (u) return 'url(' + u + ') center/cover no-repeat #fff'; }
      }
      const gf = kid(bgPr, 'gradFill');
      if (gf) { const st = desc(gf, 'gs'); const c1 = st[0] && colFrom(st[0], ctx.theme), c2 = st[1] && colFrom(st[1], ctx.theme); if (c1) return c2 ? 'linear-gradient(180deg,' + c1 + ',' + c2 + ')' : c1; }
    }
    return '#ffffff';
  }

  /* ---------- open ---------- */
  async function open(blob) {
    if (!window.JSZip) throw new Error('مكتبة فك الضغط مش موجودة');
    let zip;
    try { zip = await JSZip.loadAsync(blob); }
    catch (e) { throw new Error('الملف ده مش pptx سليم (ممكن يكون صيغة ppt القديمة) — افتحه في برنامج باوربوينت واعمله «حفظ باسم» بصيغة pptx'); }
    const presFile = zip.file('ppt/presentation.xml');
    if (!presFile) throw new Error('الملف ده مش عرض بوربوينت');
    const pres = parseXml(await presFile.async('text'));
    const sldSz = desc(pres, 'sldSz')[0];
    let W = Math.round(+(sldSz && sldSz.getAttribute('cx')) / EMU) || 1280;
    let H = Math.round(+(sldSz && sldSz.getAttribute('cy')) / EMU) || 720;
    if (W < 50 || W > 4000) W = 1280; if (H < 50 || H > 4000) H = 720;
    const presRels = await readRels(zip, 'ppt/presentation.xml');
    const slidePaths = desc(pres, 'sldId').map(s => {
      const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const rel = rid && presRels[rid];
      return rel ? resolvePath('ppt', rel.target) : null;
    }).filter(Boolean);
    if (!slidePaths.length) throw new Error('مفيش شرائح في الملف ده');

    const slides = [];
    for (const path of slidePaths) {
      const f = zip.file(path); if (!f) continue;
      const doc = parseXml(await f.async('text'));
      const rels = await readRels(zip, path);
      const dir = dirOf(path);
      const layoutRel = Object.values(rels).find(r => r.type.endsWith('/slideLayout'));
      let layoutDoc = null, layoutRels = {}, layoutDir = '', masterDoc = null, masterRels = {}, masterDir = '', theme = {};
      if (layoutRel) {
        const lp = resolvePath(dir, layoutRel.target);
        const lf = zip.file(lp);
        if (lf) {
          layoutDoc = parseXml(await lf.async('text')); layoutRels = await readRels(zip, lp); layoutDir = dirOf(lp);
          const mRel = Object.values(layoutRels).find(r => r.type.endsWith('/slideMaster'));
          if (mRel) {
            const mp = resolvePath(layoutDir, mRel.target);
            const mf = zip.file(mp);
            if (mf) {
              masterDoc = parseXml(await mf.async('text')); masterRels = await readRels(zip, mp); masterDir = dirOf(mp);
              const thRel = Object.values(masterRels).find(r => r.type.endsWith('/theme'));
              if (thRel) theme = await readTheme(zip, resolvePath(masterDir, thRel.target));
            }
          }
        }
      }
      slides.push({
        doc, zip, rels, dir, layoutRels, layoutDir, masterRels, masterDir, theme,
        layoutPh: layoutDoc ? collectPh(layoutDoc) : {}, masterPh: masterDoc ? collectPh(masterDoc) : {},
        styles: masterDoc ? collectTxStyles(masterDoc, theme) : { title: {}, body: {}, other: {} },
        layoutDoc, masterDoc, bg: null, htmlCache: null
      });
    }
    if (!slides.length) throw new Error('مفيش شرائح في الملف ده');

    function noteDiv(txt) {
      const m = document.createElement('div');
      m.textContent = txt;
      m.style.cssText = 'position:absolute;left:8px;bottom:8px;z-index:3;background:rgba(255,246,205,.95);color:#7a5b00;font-size:14px;padding:4px 10px;border-radius:8px;pointer-events:none;max-width:90%;';
      return m;
    }

    /* Renders the slide as ordinary HTML (no SVG serialization), so one odd
       element can never blank the whole slide. */
    async function render(n, box) {
      const s = slides[n - 1]; if (!s || !box) return;
      const ctx = { zip, theme: s.theme, rels: s.rels, dir: s.dir, layoutRels: s.layoutRels, layoutDir: s.layoutDir, masterRels: s.masterRels, masterDir: s.masterDir, layoutPh: s.layoutPh, masterPh: s.masterPh, styles: s.styles, defSz: 18, skipped: 0 };
      if (s.bg == null) { try { s.bg = await bgCss(s.doc, s.layoutDoc, s.masterDoc, ctx); } catch (e) { s.bg = '#ffffff'; } }
      if (s.htmlCache == null) {
        try { s.htmlCache = await slideHtml(s.doc, ctx); s.skipped = ctx.skipped || 0; }
        catch (e) { s.htmlCache = ''; s.failed = true; }
      }
      const scale = (box.clientWidth || W) / W;
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:absolute;left:0;top:0;width:' + W + 'px;height:' + H + 'px;transform:scale(' + scale + ');transform-origin:0 0;overflow:hidden;background:' + s.bg + ';font-family:' + FONT + ';color:#1a1a1a;';
      const inner = document.createElement('div');
      inner.style.cssText = 'position:relative;width:100%;height:100%;';
      inner.innerHTML = s.htmlCache;
      wrap.appendChild(inner);
      if (s.failed) wrap.appendChild(noteDiv('مقدرناش نعرض الشريحة دي — لو محتاجها بالظبط، صدّر الملف PDF وضيفه من هنا'));
      else if (s.skipped) wrap.appendChild(noteDiv('في ' + s.skipped + ' عنصر في الشريحة دي معروضش'));
      box.appendChild(wrap);
    }
    return { numPages: slides.length, ratio: H / W, W, H, render };
  }

  return { open };
})();
window.PPTX = PPTX;
