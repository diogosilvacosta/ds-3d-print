// DS 3D PRINT — interface dos configuradores. O produto vem de <main data-produto="...">.
import { construir, glbDaPeca, mf3DaPeca, lerLogotipo } from '/assets/pecas.js';
import { zipStore } from '/personalizar/gerador.js';
import { PRECOS } from '/assets/precos.js';

const SB_URL = 'https://wxwdvixxcrduzneqjfwo.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind4d2R2aXh4Y3JkdXpuZXFqZndvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyMTg0MDEsImV4cCI6MjA4Nzc5NDQwMX0.WKs7b9PMec_AxbU2TThK_TdiyhN8pamiUFN1H2z36aM';
const WHATSAPP = '351911780404';
const FONTES = [
  { id: 'fredoka', nome: 'Redonda', css: '700 "Fredoka"' }, { id: 'pacifico', nome: 'Manuscrita', css: '400 "Pacifico"' },
  { id: 'lobster', nome: 'Clássica', css: '400 "Lobster"' }, { id: 'baloo', nome: 'Gordinha', css: '800 "Baloo 2"' },
  { id: 'righteous', nome: 'Moderna', css: '400 "Righteous"' }, { id: 'bebas', nome: 'Maiúsculas', css: '400 "Bebas Neue"' },
];
const CORES = [
  { nome: 'Branco', hex: '#eeeeea' }, { nome: 'Preto', hex: '#1d1d1f' }, { nome: 'Cinza', hex: '#8a8a8d' }, { nome: 'Vermelho', hex: '#c8231c' },
  { nome: 'Laranja', hex: '#f07a1a' }, { nome: 'Amarelo', hex: '#f2c418' }, { nome: 'Verde', hex: '#2e9b48' }, { nome: 'Azul', hex: '#1f3f9a' },
  { nome: 'Azul-claro', hex: '#4aa8e8' }, { nome: 'Rosa', hex: '#ef7fb0' }, { nome: 'Roxo', hex: '#7442b8' }, { nome: 'Dourado', hex: '#c9a14a', metal: 0.55, rough: 0.38 },
];
const txt = (id, rot, max, valor) => ({ t: 'texto', id, rot, max, valor });
const seg = (id, rot, op, valor) => ({ t: 'seg', id, rot, op, valor });
const PRODUTOS = {
  'placas-de-porta': { nome: 'Placa de porta', campos: [txt('texto', 'Nome', 18, 'Sofia'), txt('texto2', 'Segunda linha (opcional)', 28, 'bate antes de entrar'),
    seg('forma', 'Formato', { retangulo: 'Retângulo', oval: 'Oval', redonda: 'Redonda', contorno: 'Contorno das letras' }, 'retangulo'),
    { t: 'fonte', valor: 'fredoka' }, { t: 'largura', min: 100, max: 300, passo: 5, valor: 180 },
    seg('fixacao', 'Como prende', { adesivo: 'Fita adesiva', parafusos: 'Furos para parafusos' }, 'adesivo')], base: 'Rosa', letras: 'Branco' },
  'topos-de-bolo': { nome: 'Topo de bolo', campos: [txt('texto', 'Primeira linha', 18, 'Parabéns'), txt('texto2', 'Segunda linha (opcional)', 18, 'Leonor'),
    { t: 'fonte', valor: 'pacifico' }, { t: 'largura', min: 90, max: 200, passo: 5, valor: 150 }], base: 'Branco', letras: 'Dourado' },
  'letreiros': { nome: 'Letreiro', campos: [txt('texto', 'Texto do letreiro', 20, 'A Tua Loja'), txt('texto2', 'Segunda linha (opcional)', 32, ''),
    seg('forma', 'Estilo', { placa: 'Placa com letras', contorno: 'Contorno das letras' }, 'contorno'),
    { t: 'fonte', valor: 'righteous' }, { t: 'largura', min: 200, max: 1000, passo: 10, valor: 600 }, seg('luz', 'Luz', { nao: 'Sem luz', sim: 'Com luz' }, 'nao')], base: 'Preto', letras: 'Vermelho' },
  'bases-funko': { nome: 'Base para Funko Pop', campos: [txt('texto', 'Nome na base', 18, 'Diogo'), { ...txt('boneco', 'Qual é o boneco? (opcional)', 60, ''), dica: 'Ex.: nome e número da caixa', soTexto: true },
    seg('forma', 'Formato', { redonda: 'Redonda', hexagono: 'Hexágono', retangulo: 'Retângulo' }, 'redonda'),
    { t: 'fonte', valor: 'bebas' }, { t: 'largura', min: 70, max: 140, passo: 5, valor: 90 }], base: 'Preto', letras: 'Dourado' },
  'empresas': { nome: 'Brinde', campos: [seg('tipo', 'Brinde', { 'porta-chaves': 'Porta-chaves', iman: 'Íman', 'base-copo': 'Base de copo', placa: 'Placa' }, 'porta-chaves'),
    { t: 'logo' }, seg('cores', 'Cores do logótipo', { 1: '1 cor', 2: '2 cores', 3: '3 cores' }, '1'), { t: 'largura', min: 30, max: 80, passo: 1, valor: 50 }], base: 'Preto', letras: 'Branco' },
};
const TAMANHOS = { 'porta-chaves': [30, 80, 50], iman: [30, 90, 55], 'base-copo': [80, 110, 95], placa: [80, 250, 150] };

const raiz = document.querySelector('main[data-produto]'), produto = raiz.dataset.produto, D = PRODUTOS[produto], empresas = produto === 'empresas';
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...filhos) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v); e.append(...filhos); return e; };
const abertoEm = Date.now();
const st = { base: D.base, letras: D.letras }, atualizar = [];
let logo = null, logoFicheiro = null, logoImg = null, exemplo = true, detalhe = 60, inverter = false;

// ---------------------------------------------------------------- controlos (os valores do link têm prioridade)
const q = new URLSearchParams(location.search), F = $('controlos');
function grupo(rot, corpo, para) { const f = el(para ? 'div' : 'fieldset'); f.append(para ? el('label', { className: 'rot', htmlFor: para, textContent: rot }) : el('legend', { textContent: rot }), corpo); F.append(f); return f; }
function botoes(classe, id, lista, ao) { // lista: [[valor, texto, enfeite]]
  const g = el('div', { className: classe });
  lista.forEach(([v, t, enfeite]) => { const b = el('button', { type: 'button', textContent: t }); if (enfeite) enfeite(b); b.onclick = () => { st[id] = v; sync(); ao(v); }; atualizar.push(() => b.setAttribute('aria-pressed', String(st[id] === v))); g.append(b); });
  return g;
}
for (const c of D.campos) {
  if (c.t === 'texto') {
    st[c.id] = q.has(c.id) ? q.get(c.id).slice(0, c.max) : c.valor;
    const i = el('input', { type: 'text', id: 'f-' + c.id, maxLength: c.max, value: st[c.id], spellcheck: false, placeholder: c.dica || '', autocomplete: 'off' });
    i.oninput = () => { st[c.id] = i.value; sync(); if (!c.soTexto) regen(); }; grupo(c.rot, i, 'f-' + c.id);
  } else if (c.t === 'seg') {
    st[c.id] = q.get(c.id) in c.op ? q.get(c.id) : c.valor;
    grupo(c.rot, botoes('cr-seg', c.id, Object.entries(c.op), (v) => { if (c.id === 'tipo') ajustarTamanho(true); regen(); }));
  } else if (c.t === 'fonte') {
    st.fonte = FONTES.some(f => f.id === q.get('fonte')) ? q.get('fonte') : c.valor;
    grupo('Letra', botoes('cr-letras', 'fonte', FONTES.map(f => [f.id, '', (b) => { b.style.font = f.css.replace(/^(\d+) /, '$1 20px ') + ', sans-serif'; b.setAttribute('aria-label', 'Letra ' + f.nome); atualizar.push(() => { b.textContent = (st.texto.trim() || 'Nome').split(/\s+/)[0].slice(0, 9); }); }]), regen));
  } else if (c.t === 'largura') {
    const n = +q.get('largura'); st.largura = n >= c.min && n <= c.max ? n : c.valor;
    const i = el('input', { type: 'range', id: 'f-largura', min: c.min, max: c.max, step: c.passo }), o = el('output', { htmlFor: 'f-largura' }); i.value = st.largura;
    i.oninput = () => { st.largura = +i.value; sync(); regen(); }; atualizar.push(() => { o.textContent = tam(st.largura); });
    grupo(produto === 'empresas' ? 'Tamanho' : 'Largura', el('div', { className: 'cr-barra' }, i, o), 'f-largura');
  } else if (c.t === 'logo') montarLogo();
}
const cores = (id, rot) => { const c = CORES.find(x => x.nome === q.get(id)); if (c) st[id] = c.nome; return grupo(rot, botoes('cr-cores', id, CORES.map(x => [x.nome, '', (b) => { b.style.background = x.hex; b.title = x.nome; b.setAttribute('aria-label', x.nome); }]), pintar)); };
cores('base', 'Cor da base'); const gLetras = cores('letras', empresas ? 'Cor do logótipo' : 'Cor das letras');
if (empresas) atualizar.push(() => { gLetras.hidden = st.cores !== '1'; });

function ajustarTamanho(repor) { const [a, b, v] = TAMANHOS[st.tipo], i = $('f-largura'); i.min = a; i.max = b; if (repor || st.largura < a || st.largura > b) st.largura = v; i.value = st.largura; sync(); }
function tam(mm) { return mm >= 200 ? (mm / 10).toLocaleString('pt-PT', { maximumFractionDigits: mm >= 400 ? 0 : 1 }) + ' cm' : Math.round(mm) + ' mm'; }

function montarLogo() {
  const inp = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml' }), info = el('span', { innerHTML: '<strong>Carrega o teu logótipo</strong><br><small>PNG, JPG, WebP ou SVG, até 10 MB. De preferência com fundo liso ou transparente.</small>' });
  const cx = el('label', { className: 'cr-logo' }, inp, info), al = el('input', { type: 'range', min: 15, max: 200, value: 60, id: 'f-detalhe' });
  const usar = async (f) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type) || f.size > 10 * 1024 * 1024) { aviso('Usa uma imagem PNG, JPG, WebP ou SVG até 10 MB.'); return; }
    try { logoImg = await imagem(URL.createObjectURL(f)); logoFicheiro = f; exemplo = false; info.replaceChildren(el('strong', { textContent: f.name }), el('br'), el('small', { textContent: 'Carrega para trocar' })); reler(); } catch { aviso('Não consegui abrir essa imagem. Experimenta em PNG.'); }
  };
  inp.onchange = () => usar(inp.files[0]);
  cx.ondragover = (e) => { e.preventDefault(); cx.classList.add('sobre'); }; cx.ondragleave = () => cx.classList.remove('sobre');
  cx.ondrop = (e) => { e.preventDefault(); cx.classList.remove('sobre'); usar(e.dataTransfer.files[0]); };
  const g = el('fieldset', {}, el('legend', { textContent: 'O teu logótipo' }), cx, el('p', { className: 'cr-nota', textContent: 'A imagem fica no teu aparelho. Só a recebemos se enviares o pedido.' })); F.append(g);
  al.oninput = () => { detalhe = 215 - al.value; reler(); }; al.value = 155;
  const inv = el('button', { type: 'button', className: 'cr-leve', textContent: 'Trocar fundo e desenho' }); inv.onclick = () => { inverter = !inverter; inv.setAttribute('aria-pressed', String(inverter)); reler(); };
  grupo('Detalhe apanhado da imagem', el('div', { className: 'cr-barra' }, al, inv), 'f-detalhe');
  imagem('/assets/logo-512.png').then(i => { if (exemplo) { logoImg = i; reler(); } }).catch(() => aviso('Carrega o teu logótipo para veres o brinde.'));
}
function imagem(src) { return new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = src; }); }
function reler() { if (!logoImg) return; try { logo = lerLogotipo(logoImg, { limiar: detalhe, inverter }); regen(); } catch (e) { logo = null; ultimo = null; aviso(e.message); } }

// ---------------------------------------------------------------- peça 3D
const mv = $('mv'), cor = (n) => CORES.find(c => c.nome === n), aviso = (t) => { $('aviso').textContent = t; };
let ultimo = null, blobUrl = null, timer = null, vez = 0;
function sync() { atualizar.forEach(f => f()); preco(); }
function regen() {
  clearTimeout(timer); const minha = ++vez; $('ocupado').hidden = false;
  timer = setTimeout(async () => {
    try {
      const f = FONTES.find(x => x.id === st.fonte);
      if (empresas && !logo) return;
      if (f) await document.fonts.load(f.css.replace(/^(\d+) /, '$1 40px '), (st.texto || '') + (st.texto2 || '') || 'A');
      await new Promise(r => setTimeout(r)); if (minha !== vez) return;
      const r = construir({ ...st, produto, fonte: f && f.css, cores: +st.cores || 1, logo });
      ultimo = { r, est: { ...st } }; pintar();
      const m = r.medidas; $('mL').textContent = tam(m.largura); $('mA').textContent = tam(m.altura); $('mE').textContent = m.espessura.toLocaleString('pt-PT', { maximumFractionDigits: 1 }) + ' mm';
      aviso(r.solta ? 'Este texto fica em mais do que uma parte. Experimenta outra letra ou o formato de placa.' : empresas && exemplo ? 'Exemplo com o nosso logótipo. Carrega o teu para o veres na peça.' : produto === 'letreiros' && m.largura > 320 ? 'Letreiros deste tamanho são impressos em partes e montados por nós.' : '');
    } catch (e) { if (minha === vez) { ultimo = null; aviso(e.message); } } finally { if (minha === vez) $('ocupado').hidden = true; }
  }, 200);
}
const paleta = () => ({ base: cor(st.base), letras: cor(st.letras) });
function pintar() {
  if (!ultimo) return;
  ultimo.est.base = st.base; ultimo.est.letras = st.letras;
  const antes = blobUrl; blobUrl = URL.createObjectURL(new Blob([glbDaPeca(ultimo.r, paleta())], { type: 'model/gltf-binary' }));
  const luz = st.luz === 'sim'; mv.exposure = luz ? 0.45 : 1.05; mv.parentElement.classList.toggle('noite', luz);
  mv.src = blobUrl; if (antes) setTimeout(() => URL.revokeObjectURL(antes), 4000);
}

// ---------------------------------------------------------------- preço e quantidade
const euro = (v) => v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const qtd = () => Math.min(9999, Math.max(1, parseInt($('qtd').value, 10) || 1));
function precoUnit() {
  const p = PRECOS[produto];
  if (empresas) { const t = p[st.tipo], n = qtd(), deg = [100, 50, 25].find(x => n >= x); return deg ? t[deg] : null; }
  if (produto === 'letreiros') return p.porCm == null || (st.luz === 'sim' && p.luzPorCm == null) ? null : Math.ceil(st.largura / 10 * (p.porCm + (st.luz === 'sim' ? p.luzPorCm : 0)));
  return p;
}
function preco() { const u = precoUnit(), n = qtd(); $('preco').textContent = u == null ? 'Preço por orçamento' : n > 1 ? `${euro(u)} cada · ${euro(u * n)}` : euro(u); }
$('qtd').oninput = () => { sync(); };
document.querySelectorAll('[data-qtd]').forEach(b => { b.onclick = () => { $('qtd').value = b.dataset.qtd; sync(); }; atualizar.push(() => b.setAttribute('aria-pressed', String(+b.dataset.qtd === qtd()))); });

// ---------------------------------------------------------------- pedido
const opcao = (id) => D.campos.find(c => c.id === id)?.op[st[id]];
function resumo() {
  const m = ultimo.r.medidas, nome = empresas ? 'Brinde: ' + opcao('tipo') : D.nome, L = [];
  if (st.texto) L.push(`"${st.texto.trim()}${st.texto2 && st.texto2.trim() ? ' / ' + st.texto2.trim() : ''}"`);
  if (st.fonte) L.push('letra ' + FONTES.find(f => f.id === st.fonte).nome);
  if (st.forma) L.push(opcao('forma').toLowerCase()); if (st.fixacao) L.push(opcao('fixacao').toLowerCase()); if (st.luz) L.push(opcao('luz').toLowerCase());
  if (st.boneco && st.boneco.trim()) L.push('boneco: ' + st.boneco.trim());
  L.push(empresas ? `base ${st.base} / logótipo ${st.cores === '1' ? st.letras : opcao('cores')}` : `base ${st.base} / letras ${st.letras}`);
  L.push(`${tam(m.largura)} × ${tam(m.altura)} × ${m.espessura.toFixed(1).replace('.', ',')} mm`, 'quantidade ' + qtd());
  return `${nome} · ${L.join(' · ')}`;
}
function link() { const p = new URLSearchParams(); for (const [k, v] of Object.entries(st)) if (v !== '' && k !== 'boneco') p.set(k, v); return `${location.origin}/${produto}/?${p}`; }
$('copiar').onclick = async () => { try { await navigator.clipboard.writeText(link()); $('copiar').textContent = 'Link copiado'; } catch { prompt('Copia este link:', link()); } setTimeout(() => { $('copiar').textContent = 'Copiar link'; }, 2500); };

function telemovelValido(t) { let d = String(t).replace(/[^0-9+]/g, ''); if (d.startsWith('00')) d = '+' + d.slice(2); if (d.startsWith('+351')) d = d.slice(4); return d.startsWith('+') ? d.length >= 9 && d.length <= 16 : /^[23]\d{8}$/.test(d) || /^9[1236]\d{7}$/.test(d); }
async function enviar(corpo, ficheiro, ext) {
  const cab = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY };
  const path = `pedidos/ped_${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}.${ext}`; // formato exigido pelas regras do Supabase
  const up = await fetch(`${SB_URL}/storage/v1/object/orcamentos/${path}`, { method: 'POST', headers: { ...cab, 'Content-Type': 'application/octet-stream', 'x-upsert': 'false' }, body: ficheiro });
  if (!up.ok) throw new Error('ficheiro ' + up.status);
  const ins = await fetch(`${SB_URL}/rest/v1/pedidos_orcamento`, { method: 'POST', headers: { ...cab, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ ...corpo, ficheiro_path: path }) });
  if (!ins.ok) throw new Error('pedido ' + ins.status);
}
function fim(titulo, texto, msg, correu) {
  $('pedido').hidden = correu; $('fim').hidden = false; $('fimTitulo').textContent = titulo; $('fimTexto').textContent = texto; $('outro').hidden = !correu;
  $('wa').href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`; $('fim').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
$('form').onsubmit = async (e) => {
  e.preventDefault(); const erro = (t, id) => { $('estado').textContent = t; $('estado').classList.add('erro'); if (id) $(id).focus(); };
  const nome = $('nome').value.trim(), tel = $('tel').value.trim(), email = $('email').value.trim(), emp = $('empresa')?.value.trim();
  if (!ultimo) return erro('Corrige primeiro a peça: vê o aviso por baixo da imagem.');
  if (empresas && exemplo) return erro('Carrega primeiro o teu logótipo.');
  if (nome.length < 2) return erro('Escreve o teu nome.', 'nome');
  if (!telemovelValido(tel)) return erro('Confirma o número de telefone.', 'tel');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro('O email não parece válido.', 'email');
  const r = resumo(), extra = empresas ? '' : `\n\nVer/alterar: ${link()}`, u = precoUnit();
  if ($('website').value || Date.now() - abertoEm < 3000) return; // robôs
  $('enviar').disabled = true; $('estado').classList.remove('erro'); $('estado').textContent = 'A enviar o pedido…';
  try {
    const mf = mf3DaPeca(ultimo.r, paleta(), D.nome); let f = mf, ext = '3mf';
    if (empresas) { const x = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' }[logoFicheiro.type]; f = zipStore([{ name: 'brinde.3mf', data: mf }, { name: 'logotipo.' + x, data: new Uint8Array(await logoFicheiro.arrayBuffer()) }]); ext = 'zip'; }
    const obs = $('obs').value.trim();
    await enviar({ nome, contacto: tel, email: email || null, material: `PLA · ${st.base} / ${empresas && st.cores !== '1' ? opcao('cores') : st.letras}`.slice(0, 40), quantidade: qtd(),
      descricao: (`${r}${u != null ? `\nPreço mostrado no site: ${euro(u)} cada, total ${euro(u * qtd())}` : ''}${emp ? `\n\nEmpresa: ${emp}` : ''}${obs ? `\n\nNotas: ${obs}` : ''}${extra}`).slice(0, 3000) }, f, ext);
    $('estado').textContent = ''; fim('Pedido recebido!', `Obrigado, ${nome.split(' ')[0]}! Respondemos com a confirmação do preço e do prazo.`, `Olá DS 3D PRINT! Acabei de pedir no site: ${r}`, true);
  } catch (err) {
    console.error(err); erro('Não foi possível enviar agora. Tenta outra vez ou manda por WhatsApp.');
    fim('Envia por WhatsApp', 'Os detalhes da peça já vão escritos na mensagem.' + (empresas ? ' Junta só o teu logótipo.' : ''), `Olá DS 3D PRINT! Quero encomendar: ${r}${extra}`, false);
  } finally { $('enviar').disabled = false; }
};
$('outro').onclick = () => { $('fim').hidden = true; $('pedido').hidden = false; };
if (empresas) ajustarTamanho(!q.has('largura'));
sync(); regen();
