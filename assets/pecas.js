// DS 3D PRINT — geometria dos configuradores (placas, topos de bolo, letreiros, bases, brindes com logótipo)
// Usa o mesmo motor do porta-chaves: desenha-se num canvas, tiram-se os contornos e faz-se a extrusão em mm.
import { edt, contours, simplify, shapesFrom, polyArea, extrude, toGLB, to3MF } from '/personalizar/gerador.js';

const malha = () => ({ pos: [], nor: [], idx: [] });
const tela = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const fonteCss = (fonte, px) => { const m = fonte.match(/^(\d{3})?\s*(.*)$/); return `${m[1] || 400} ${px}px ${m[2]}`; };

// ---------------------------------------------------------------- grelha de trabalho (mm, origem ao centro, y para baixo)
function grelha(w, h, S) {
  const W = Math.ceil(w * S), H = Math.ceil(h * S);
  if (W * H > 16e6) throw new Error('Peça demasiado grande para pré-visualizar.');
  const campo = (f) => { const F = new Float32Array(W * H); for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i++) F[i] = f((k - W / 2) / S, (j - H / 2) / S, i); return F; };
  const formas = (F, minArea = 0.04) => shapesFrom(contours(F, W, H)
    .map(l => simplify(l.map(([x, y]) => [(x - W / 2) / S, -(y - H / 2) / S]), Math.max(0.025, 0.3 / S)))
    .filter(l => l.length >= 3 && Math.abs(polyArea(l)) > minArea));
  return { W, H, S, campo, formas };
}
const sdRet = (x, y, a, b, r) => { const dx = Math.abs(x) - a + r, dy = Math.abs(y) - b + r; return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r; };
const sdElipse = (x, y, a, b) => { const k0 = Math.hypot(x / a, y / b), k1 = Math.hypot(x / (a * a), y / (b * b)); return k1 < 1e-9 ? -Math.min(a, b) : k0 * (k0 - 1) / k1; };
const sdHex = (x, y, r) => { // hexágono com lados planos em cima e em baixo; r = distância do centro ao lado
  const kx = -0.8660254, ky = 0.5; x = Math.abs(x); y = Math.abs(y);
  const d = 2 * Math.min(kx * x + ky * y, 0); x -= d * kx; y -= d * ky;
  x -= Math.max(-0.57735 * r, Math.min(0.57735 * r, x)); y -= r;
  return Math.hypot(x, y) * Math.sign(y);
};

// ---------------------------------------------------------------- texto em várias linhas
function prepararTexto(linhas, fonte) {
  const ctx = tela(8, 8).getContext('2d'); ctx.font = fonteCss(fonte, 100);
  const cap = ctx.measureText('H').actualBoundingBoxAscent || 70;
  const L = linhas.filter(l => l.t.trim()).map(l => {
    const m = ctx.measureText(l.t.trim()), k = l.h / cap;
    return { t: l.t.trim(), k, l: m.actualBoundingBoxLeft * k, r: m.actualBoundingBoxRight * k, a: m.actualBoundingBoxAscent * k, d: m.actualBoundingBoxDescent * k };
  });
  if (!L.length) throw new Error('Escreve pelo menos uma letra.');
  const esp = 0.28 * Math.min(...linhas.filter(l => l.t.trim()).map(l => l.h));
  const w = Math.max(...L.map(l => l.l + l.r)), h = L.reduce((s, l) => s + l.a + l.d, 0) + esp * (L.length - 1);
  if (!(w > 0) || !(h > 0)) throw new Error('Essa letra não tem estes símbolos. Tenta outro texto.');
  return { w, h, L, esp, fonte };
}
// desenha com escala k (mm por unidade) centrado em (cx, cy) e devolve a máscara 0..1
function mascaraTexto(g, T, k, cx = 0, cy = 0) {
  const c = tela(g.W, g.H), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, g.W, g.H); ctx.fillStyle = '#fff'; ctx.textBaseline = 'alphabetic';
  let y = cy - T.h * k / 2;
  for (const l of T.L) {
    y += l.a * k;
    ctx.font = fonteCss(T.fonte, 100 * l.k * k * g.S);
    ctx.fillText(l.t, g.W / 2 + (cx - (l.l + l.r) * k / 2 + l.l * k) * g.S, g.H / 2 + y * g.S);
    y += (l.d + T.esp) * k;
  }
  const d = ctx.getImageData(0, 0, g.W, g.H).data, M = new Float32Array(g.W * g.H);
  for (let i = 0; i < M.length; i++) M[i] = d[4 * i] / 255;
  return M;
}
const campoDe = (M) => { const F = new Float32Array(M.length); for (let i = 0; i < F.length; i++) F[i] = 0.5 - M[i]; return F; };

// base que segue o contorno do desenho; alarga o "fecho" até tudo ficar numa só peça
function contorno(g, M, borda, fecho, extra) {
  const ins = new Uint8Array(M.length); for (let i = 0; i < M.length; i++) ins[i] = M[i] >= 0.5 ? 1 : 0;
  const D = edt(ins, g.W, g.H); let formas, F;
  for (let t = 0, rc = fecho; t < 4; t++, rc *= 1.7) {
    const dil = new Uint8Array(M.length); for (let i = 0; i < dil.length; i++) dil[i] = D[i] / g.S <= borda + rc ? 0 : 1;
    const Dc = edt(dil, g.W, g.H);
    F = new Float32Array(M.length); for (let i = 0; i < F.length; i++) F[i] = rc - Dc[i] / g.S;
    if (extra) F = extra(F);
    formas = g.formas(F, 0.5);
    if (formas.length === 1) break;
  }
  return { F, formas };
}

const caixa = (formas) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const f of formas) for (const [x, y] of f.outer) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } return { w: b - a, h: d - c, cx: (a + b) / 2, cy: (c + d) / 2 }; };
function peca(camadas, dePe) { // camadas: [{nome, cor, formas, z0, z1, luz}]
  const cx = caixa(camadas[0].formas), por = new Map(); let topo = 0;
  for (const c of camadas) {
    if (!c.formas.length) continue;
    const ch = c.cor + '|' + c.nome; if (!por.has(ch)) por.set(ch, { nome: c.nome, cor: c.cor, luz: c.luz, mesh: malha() });
    const mv = (l) => l.map(([x, y]) => [x - cx.cx, y - cx.cy]);
    extrude(c.formas.map(f => ({ outer: mv(f.outer), holes: f.holes.map(mv) })), c.z0, c.z1, por.get(ch).mesh); topo = Math.max(topo, c.z1);
  }
  return { partes: [...por.values()], dePe, solta: camadas[0].formas.length > 1, medidas: { largura: cx.w, altura: cx.h, espessura: topo } };
}

// ---------------------------------------------------------------- produtos com texto
const FORMAS_PLACA = { retangulo: 0.42, oval: 0.55, redonda: 1, contorno: 0 };
function placa(o) {
  const T = prepararTexto([{ t: o.texto, h: 10 }, { t: o.texto2 || '', h: 5 }], o.fonte);
  if (o.forma === 'contorno') return pecaContorno(T, o.largura, { borda: 5, fecho: 8, base: 4, relevo: 2 }, true);
  const w = o.largura, h = w * FORMAS_PLACA[o.forma], S = Math.min(12, 1700 / w), g = grelha(w + 4, h + 4, S);
  const sd = o.forma === 'retangulo' ? (x, y) => sdRet(x, y, w / 2, h / 2, Math.min(8, h * 0.18)) : (x, y) => sdElipse(x, y, w / 2, h / 2);
  const furos = o.fixacao === 'parafusos', fx = w / 2 - 8.5;
  const util = o.forma === 'retangulo' ? [furos ? w - 32 : w - 16, h - 14] : o.forma === 'oval' ? [furos ? w * 0.7 - 4 : w * 0.76, h * 0.52] : [w * 0.74, h * 0.46];
  const k = Math.min(util[0] / T.w, util[1] / T.h);
  const furo = (x, y) => furos ? Math.min(Math.hypot(x - fx, y), Math.hypot(x + fx, y)) : 1e3;
  return peca([
    { nome: 'Base', cor: 'base', formas: g.formas(g.campo((x, y) => Math.max(sd(x, y), 2.2 - furo(x, y)))), z0: 0, z1: 4 },
    { nome: 'Letras', cor: 'letras', formas: g.formas(g.campo((x, y) => { const d = sd(x, y); return Math.max(d + 2, -(d + 3.8)); })), z0: 4, z1: 5.6 },
    { nome: 'Letras', cor: 'letras', formas: g.formas(campoDe(mascaraTexto(g, T, k))), z0: 4, z1: 5.6 },
  ], true);
}
function pecaContorno(T, largura, c, dePe, palitos, luz) {
  const k = (largura - 2 * c.borda) / T.w, mg = c.borda + c.fecho * 5 + 3, compr = palitos || 0;
  const w = largura + 2 * mg, h = T.h * k + 2 * mg + 2 * compr, S = Math.min(11, 1900 / w, Math.sqrt(5e6 / (w * h))), g = grelha(w, h, S);
  const M = mascaraTexto(g, T, k);
  // os palitos nascem na linha mais larga, para não aparecerem ao lado de uma linha curta
  const larg = T.L.reduce((m, l) => l.l + l.r > m.l + m.r ? l : m), antes = T.L.slice(0, T.L.indexOf(larg)).reduce((t, l) => t + l.a + l.d + T.esp, 0);
  const y0 = -T.h * k / 2 + (antes + larg.a * 0.55) * k, y1 = T.h * k / 2 + c.borda + compr, px = Math.min(largura * 0.24, 45);
  const ponta = (x, y) => { const d = Math.abs(Math.abs(x) - px), afia = Math.max(0, (y - (y1 - 9)) / 9); return Math.max(d - 2.4 * (1 - 0.75 * afia), y0 - y, y - y1); };
  const extra = palitos ? (F) => { for (let j = 0, i = 0; j < g.H; j++) for (let q = 0; q < g.W; q++, i++) { const v = ponta((q - g.W / 2) / S, (j - g.H / 2) / S); if (v < F[i]) F[i] = v; } return F; } : null;
  const b = contorno(g, M, c.borda, c.fecho, extra);
  return peca([
    { nome: 'Base', cor: 'base', formas: b.formas, z0: 0, z1: c.base },
    { nome: 'Letras', cor: 'letras', formas: g.formas(campoDe(M)), z0: c.base, z1: c.base + c.relevo, luz },
  ], dePe);
}
function letreiro(o) {
  const T = prepararTexto([{ t: o.texto, h: 10 }, { t: o.texto2 || '', h: 4 }], o.fonte), w = o.largura, luz = o.luz === 'sim';
  const e = Math.max(6, Math.min(18, w * 0.022)), rel = Math.max(5, Math.min(22, w * 0.028));
  if (o.forma === 'contorno') return pecaContorno(T, w, { borda: w * 0.022, fecho: w * 0.03, base: e, relevo: rel }, true, 0, luz);
  const mg = w * 0.07, k = (w - 2 * mg) / T.w, h = T.h * k + 2 * mg, S = Math.min(11, 1800 / w, Math.sqrt(4e6 / (w * h))), g = grelha(w + 6 / S, h + 6 / S, S);
  return peca([
    { nome: 'Base', cor: 'base', formas: g.formas(g.campo((x, y) => sdRet(x, y, w / 2, h / 2, mg * 0.6))), z0: 0, z1: e },
    { nome: 'Letras', cor: 'letras', formas: g.formas(campoDe(mascaraTexto(g, T, k))), z0: e, z1: e + rel, luz },
  ], true);
}
function baseFunko(o) {
  const w = o.largura, S = 11, r = w / 2, ret = o.forma === 'retangulo', h = ret ? w * 0.86 : o.forma === 'hexagono' ? w * 0.8660254 : w, g = grelha(w + 4, h + 4, S);
  const sd = ret ? (x, y) => sdRet(x, y, r, h / 2, 7) : o.forma === 'hexagono' ? (x, y) => sdHex(x, y, h / 2) : (x, y) => Math.hypot(x, y) - r;
  const T = prepararTexto([{ t: o.texto, h: 10 }], o.fonte);
  const cyT = h * 0.335, meia = ret ? r - 7 : o.forma === 'hexagono' ? r - 7 - Math.abs(cyT + h * 0.06) * 0.57735 : Math.sqrt(Math.max(1, (r - 6) ** 2 - (cyT + h * 0.06) ** 2));
  const k = Math.min(2 * meia / T.w, h * 0.13 / T.h), lim = h * 0.2; // y a partir do qual começa a faixa do nome
  return peca([
    { nome: 'Base', cor: 'base', formas: g.formas(g.campo((x, y) => sd(x, y))), z0: 0, z1: 6 },
    { nome: 'Base', cor: 'base', formas: g.formas(g.campo((x, y) => Math.max(sd(x, y) + 4, y - lim))), z0: 6, z1: 8 },
    { nome: 'Letras', cor: 'letras', formas: g.formas(campoDe(mascaraTexto(g, T, k, 0, cyT))), z0: 6, z1: 7.4 },
  ], false);
}

// ---------------------------------------------------------------- brindes com logótipo
// separa o logótipo do fundo e agrupa-o em 1 a 3 cores
export function lerLogotipo(img, { limiar = 60, inverter = false } = {}) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height; if (!iw || !ih) throw new Error('Não consegui ler esta imagem.');
  const k = 900 / Math.max(iw, ih), W = Math.max(1, Math.round(iw * k)), H = Math.max(1, Math.round(ih * k)), c = tela(W, H), ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H).data, N = W * H; let transp = 0;
  for (let i = 0; i < N; i++) if (d[4 * i + 3] < 128) transp++;
  const usaAlfa = transp > N * 0.02, fundo = [0, 0, 0];
  if (!usaAlfa) { const cant = [0, W - 1, N - W, N - 1]; for (const q of cant) for (let t = 0; t < 3; t++) fundo[t] += d[4 * q + t] / 4; }
  const M = new Uint8Array(N); let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let i = 0; i < N; i++) {
    let v = usaAlfa ? d[4 * i + 3] >= 128 : Math.hypot(d[4 * i] - fundo[0], d[4 * i + 1] - fundo[1], d[4 * i + 2] - fundo[2]) > limiar;
    if (inverter) v = !v;
    if (v) { M[i] = 1; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < x0 || (x1 - x0) * (y1 - y0) < 100) throw new Error('Não encontrei o logótipo na imagem. Ajusta o detalhe ou usa uma imagem com fundo liso.');
  return { d, W, H, M, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function coresDe(L, n) {
  const hist = new Map();
  for (let i = 0; i < L.M.length; i += 2) if (L.M[i]) { const r = L.d[4 * i], g = L.d[4 * i + 1], b = L.d[4 * i + 2], ch = (r >> 4) << 8 | (g >> 4) << 4 | b >> 4; const e = hist.get(ch) || [0, 0, 0, 0]; e[0] += r; e[1] += g; e[2] += b; e[3]++; hist.set(ch, e); }
  const pts = [...hist.values()].map(e => [e[0] / e[3], e[1] / e[3], e[2] / e[3], e[3]]).sort((a, b) => b[3] - a[3]), tot = pts.reduce((s, p) => s + p[3], 0);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), cs = [pts[0].slice(0, 3)];
  while (cs.length < n) { let m = null, mv = 0; for (const p of pts) { if (p[3] < tot * 0.004) continue; const v = Math.min(...cs.map(q => dist(p, q))); if (v > 48 && v * Math.sqrt(p[3]) > mv) { mv = v * Math.sqrt(p[3]); m = p; } } if (!m) break; cs.push(m.slice(0, 3)); }
  for (let it = 0; it < 6; it++) { const s = cs.map(() => [0, 0, 0, 0]); for (const p of pts) { let bi = 0, bd = 1e9; cs.forEach((q, i) => { const v = dist(p, q); if (v < bd) { bd = v; bi = i; } }); if (bd > 70 && it) continue; for (let t = 0; t < 3; t++) s[bi][t] += p[t] * p[3]; s[bi][3] += p[3]; } s.forEach((e, i) => { if (e[3]) cs[i] = [e[0] / e[3], e[1] / e[3], e[2] / e[3]]; }); }
  return cs;
}
const paraHex = (c) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
function brinde(o) {
  const L = o.logo, nc = o.cores || 1, cs = nc > 1 ? coresDe(L, nc) : [[0, 0, 0]];
  const redondo = o.tipo === 'base-copo', ret = o.tipo === 'placa', chave = o.tipo === 'porta-chaves', w = o.largura, h = ret ? w * 0.6 : w;
  const util = redondo ? (() => { const a = Math.atan2(L.h, L.w), d = w - 18; return [d * Math.cos(a), d * Math.sin(a)]; })() : ret ? [w - 18, h - 18] : [w - 4, w - 4];
  const k = Math.min(util[0] / L.w, util[1] / L.h), lw = L.w * k, lh = L.h * k, mg = redondo || ret ? 2 : 28, S = Math.min(12, 1000 / w);
  const g = grelha((redondo || ret ? w : lw) + 2 * mg, (redondo || ret ? h : lh) + 2 * mg, S);
  const F = cs.map(() => new Float32Array(g.W * g.H)), M = new Float32Array(g.W * g.H), esc = 1 / (S * k);
  // cada ponto da peça é a média de uma pequena janela do logótipo (bordos suaves)
  const raio = Math.max(0, Math.min(4, Math.round(esc / 2 - 0.25))), nj = (2 * raio + 1) ** 2;
  for (let j = 0, i = 0; j < g.H; j++) for (let q = 0; q < g.W; q++, i++) {
    const u = Math.floor(L.x0 + L.w / 2 + (q - g.W / 2) * esc), v = Math.floor(L.y0 + L.h / 2 + (j - g.H / 2) * esc);
    if (u < -raio || v < -raio || u >= L.W + raio || v >= L.H + raio) continue;
    for (let b = -raio; b <= raio; b++) for (let a = -raio; a <= raio; a++) {
      const x = u + a, y = v + b; if (x < 0 || y < 0 || x >= L.W || y >= L.H) continue; const p = y * L.W + x; if (!L.M[p]) continue;
      M[i] += 1 / nj; let bi = 0; if (cs.length > 1) { let bd = 1e9; for (let t = 0; t < cs.length; t++) { const z = Math.abs(L.d[4 * p] - cs[t][0]) + Math.abs(L.d[4 * p + 1] - cs[t][1]) + Math.abs(L.d[4 * p + 2] - cs[t][2]); if (z < bd) { bd = z; bi = t; } } } F[bi][i] += 1 / nj;
    }
  }
  const suave = (A) => { const B = new Float32Array(A.length), W = g.W; for (let j = 1; j < g.H - 1; j++) for (let q = 1; q < W - 1; q++) { const i = j * W + q; B[i] = (A[i] * 4 + (A[i - 1] + A[i + 1] + A[i - W] + A[i + W]) * 2 + A[i - W - 1] + A[i - W + 1] + A[i + W - 1] + A[i + W + 1]) / 16; } return B; };
  const Ms = suave(M), alt = chave ? [3, 1.4] : redondo ? [3.6, 1] : ret ? [4, 1.6] : [2.4, 1.4];
  let base;
  if (redondo) base = g.formas(g.campo((x, y) => Math.hypot(x, y) - w / 2));
  else if (ret) base = g.formas(g.campo((x, y) => sdRet(x, y, w / 2, h / 2, 6)));
  else {
    let c = contorno(g, Ms, 2, 4);
    if (chave) { // argola no ponto mais alto da base
      let topo = -1; for (let i = 0; i < c.F.length; i++) if (c.F[i] < 0) { topo = (i / g.W) | 0; break; }
      let s = 0, n = 0; for (let q = 0; q < g.W; q++) if (c.F[(topo + 1) * g.W + q] < 0) { s += q; n++; }
      const ax = (s / Math.max(1, n) - g.W / 2) / S, ay = (topo - g.H / 2) / S - 2.6;
      const G = g.campo((x, y, i) => { const r = Math.hypot(x - ax, y - ay); return Math.max(Math.min(c.F[i], r - 4.9), 2.4 - r); }); c = { formas: g.formas(G, 0.5) };
    }
    base = c.formas;
  }
  const camadas = [{ nome: 'Base', cor: 'base', formas: base, z0: 0, z1: alt[0] }];
  if (cs.length === 1) camadas.push({ nome: 'Logótipo', cor: 'letras', formas: g.formas(campoDe(Ms), 0.12), z0: alt[0], z1: alt[0] + alt[1] });
  else F.forEach((A, i) => camadas.push({ nome: 'Logótipo cor ' + (i + 1), cor: paraHex(cs[i]), formas: g.formas(campoDe(suave(A)), 0.3), z0: alt[0], z1: alt[0] + alt[1] }));
  if (camadas.slice(1).every(c => !c.formas.length)) throw new Error('O logótipo tem traços demasiado finos para este tamanho. Aumenta o tamanho.');
  return peca(camadas, false);
}

export function construir(o) {
  switch (o.produto) {
    case 'placas-de-porta': return placa(o);
    case 'topos-de-bolo': return pecaContorno(prepararTexto([{ t: o.texto, h: 10 }, { t: o.texto2 || '', h: 7 }], o.fonte), o.largura, { borda: 3, fecho: 5, base: 2.4, relevo: 1.4 }, true, 65);
    case 'letreiros': return letreiro(o);
    case 'bases-funko': return baseFunko(o);
    case 'empresas': return brinde(o);
  }
  throw new Error('Produto desconhecido.');
}

const partesCor = (r, cores) => r.partes.map(p => { const c = cores[p.cor] || { hex: p.cor }; return { mesh: p.mesh, nome: p.nome, hex: c.hex, metal: c.metal, rough: c.rough, luz: p.luz }; });
export function glbDaPeca(r, cores) {
  const P = partesCor(r, cores);
  if (r.dePe) P.forEach(p => { // de pé, virada para a frente
    const { pos, nor, idx } = p.mesh, a = new Array(pos.length), n = new Array(nor.length);
    for (let i = 0; i < pos.length; i += 3) { a[i] = pos[i]; a[i + 1] = -pos[i + 2]; a[i + 2] = pos[i + 1]; n[i] = nor[i]; n[i + 1] = -nor[i + 2]; n[i + 2] = nor[i + 1]; }
    p.mesh = { pos: a, nor: n, idx };
  });
  return toGLB(P);
}
export const mf3DaPeca = (r, cores, titulo) => to3MF(partesCor(r, cores).map(p => ({ mesh: p.mesh, nome: p.nome.replace(/[<&"]/g, '') })), titulo);
