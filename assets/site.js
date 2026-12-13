// DS 3D PRINT - script do site publico
const SB_URL = "https://wxwdvixxcrduzneqjfwo.supabase.co";
// Chave "anon": publica por natureza. A seguranca vem das regras (RLS) do Supabase.
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind4d2R2aXh4Y3JkdXpuZXFqZndvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyMTg0MDEsImV4cCI6MjA4Nzc5NDQwMX0.WKs7b9PMec_AxbU2TThK_TdiyhN8pamiUFN1H2z36aM";
const WHATSAPP = "351911780404";
// Se a biblioteca do Supabase (CDN) nao carregar, o site continua a funcionar sem catalogo
const _supabase = (typeof supabase !== 'undefined') ? supabase.createClient(SB_URL, SB_KEY) : null;

let allPecas = [];
let catAtiva = 'Todas';

// ── UTILITARIOS ──
// Escapa texto antes de o meter no HTML (evita que um nome com aspas ou <...> parta a pagina)
function esc(v) {
    return String(v ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// So aceita URLs http(s) para imagens
function safeUrl(u) {
    const s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
}
// So aceita cores CSS simples (#hex, rgb(), nomes)
function safeColor(c, fallback) {
    const s = String(c || '').trim();
    return /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(s) ? s : fallback;
}
// Miniaturas: cada foto do catalogo tem uma versao pequena em fotos_pecas/min/<nome>.
// Os cartoes usam a pequena; se ainda nao existir, a imagem volta sozinha para a grande.
const FOTOS_BASE = SB_URL + '/storage/v1/object/public/fotos_pecas/';
function miniatura(u) {
    return (u.startsWith(FOTOS_BASE) && !u.startsWith(FOTOS_BASE + 'min/')) ? FOTOS_BASE + 'min/' + u.slice(FOTOS_BASE.length) : u;
}
function imgFoto(u, alt, carregarJa) {
    const fonte = carregarJa ? `src="${esc(miniatura(u))}"` : `data-src="${esc(miniatura(u))}"`;
    return `<img ${fonte} data-full="${esc(u)}" loading="lazy" decoding="async" alt="${alt}" onerror="if(this.dataset.full&&this.src!==this.dataset.full){this.src=this.dataset.full}">`;
}
// as fotos 2, 3, 4... de cada artigo so descarregam quando o cliente passa para elas
function carregarFotosCartao(car) {
    if (!car || car.dataset.carregado) return;
    car.dataset.carregado = '1';
    car.querySelectorAll('img[data-src]').forEach(img => { img.src = img.dataset.src; img.removeAttribute('data-src'); });
}
document.addEventListener('scroll', (ev) => {
    const t = ev.target;
    if (t && t.classList && t.classList.contains('card-carousel')) carregarFotosCartao(t);
}, true);

function euro(v) {
    return (Number(v) || 0).toFixed(2).replace('.', ',') + '€';
}
function waLink(texto) {
    return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`;
}
function limitarQtd(v) {
    const n = parseInt(v, 10);
    if (!Number.isFinite(n) || n < 1) return 1;
    return Math.min(n, 999);
}

// ── BANNER TIPO TELEJORNAL ── (configurado no painel: admin-site.html)
// Aceita o formato antigo ({texto, velocidade...}) e o novo ({itens: [...], etiqueta, ritmo...}).
function bannerItens(cfg) {
    if (Array.isArray(cfg.itens) && cfg.itens.length) return cfg.itens.map(t => String(t).trim()).filter(Boolean);
    return String(cfg.texto || '').split(/\n+/).map(t => t.trim()).filter(t => t && t !== '.');
}

function montarTicker(el, cfg) {
    const itens = bannerItens(cfg);
    if (!itens.length) { el.hidden = true; return; }
    const pxs = 25 + (Number(cfg.ritmo) || 4) * 15; // velocidade em px/s (ritmo 1 = lento, 10 = rapido)
    const etiqueta = String(cfg.etiqueta ?? 'Novidades').trim();
    const lista = itens.map(t => `<span class="ticker-item">${esc(t)}</span>`).join('');
    el.style.setProperty('--tk-fundo', safeColor(cfg.corFundo, '#e8352a'));
    el.style.setProperty('--tk-texto', safeColor(cfg.corTexto, '#ffffff'));
    el.style.setProperty('--tk-tamanho', Math.min(24, Math.max(11, Number(cfg.tamanho) || 14)) + 'px');
    if (cfg.fonte && /^[\w\s'",-]+$/.test(cfg.fonte)) el.style.setProperty('--tk-fonte', cfg.fonte);
    el.innerHTML = `
        ${etiqueta ? `<span class="ticker-etiqueta"><span class="ticker-ponto"></span>${esc(etiqueta)}</span>` : ''}
        <div class="ticker-janela">
            <div class="ticker-faixa"><div class="ticker-grupo">${lista}</div><div class="ticker-grupo" aria-hidden="true">${lista}</div></div>
        </div>`;
    el.hidden = false;
    const faixa = el.querySelector('.ticker-faixa');
    const ajustar = () => {
        const grupo = el.querySelector('.ticker-grupo');
        const janela = el.querySelector('.ticker-janela');
        // repete as noticias ate encherem o ecra, para nunca haver espaco vazio
        let n = 0;
        while (grupo.scrollWidth < janela.clientWidth && n++ < 10) grupo.insertAdjacentHTML('beforeend', lista);
        faixa.lastElementChild.innerHTML = grupo.innerHTML;
        faixa.style.animationDuration = (grupo.scrollWidth / pxs) + 's';
    };
    ajustar();
    window.addEventListener('resize', () => { clearTimeout(window.__tkT); window.__tkT = setTimeout(ajustar, 200); });
}

async function loadBanner() {
    if (!_supabase) return;
    try {
        const { data } = await _supabase.from('config_site').select('*').eq('chave', 'banner').single();
        if (!data || !data.ativo || !data.valor) return;
        let cfg;
        try { cfg = JSON.parse(data.valor); } catch (e) { cfg = { texto: data.valor }; }
        if (typeof cfg !== 'object' || cfg === null) cfg = { texto: String(cfg) };
        montarTicker(document.getElementById('site-banner'), cfg);
    } catch (e) {
        console.warn('Banner indisponivel', e);
    }
}

// ── MATERIAIS ──
const materiaisFallback = [
    { nome: 'PLA', cor: '#4fc3f7', desc: 'Material base. Ideal para decoração, protótipos e peças gerais.' },
    { nome: 'PLA+', cor: '#81c784', desc: 'Mais resistente que o PLA. Excelente acabamento e durabilidade.' },
    { nome: 'PETG', cor: '#ffb74d', desc: 'Resistente ao calor e impacto. Perfeito para peças funcionais.' },
    { nome: 'TPU', cor: '#f06292', desc: 'Material flexível. Ideal para protetores, juntas e acessórios.' },
    { nome: 'ABS', cor: '#9575cd', desc: 'Alta resistência mecânica e ao calor. Para uso mais exigente.' },
];

async function loadMateriais() {
    let lista = materiaisFallback;
    try {
        if (!_supabase) throw new Error('sem supabase');
        const { data } = await _supabase.from('filamentos').select('*');
        if (data && data.length > 0) lista = data;
    } catch (e) { /* fica o fallback */ }
    document.getElementById('materiais-grid').innerHTML = lista.map(m => `
        <div class="mat-card">
            <div class="mat-swatch" style="background:${safeColor(m.cor || m.color, '#444')}"></div>
            <div class="mat-name">${esc(m.nome || m.name || m.tipo || 'Filamento')}</div>
            <div class="mat-desc">${esc(m.desc || m.descricao || m.description || 'Filamento de qualidade para impressão 3D.')}</div>
        </div>`).join('');
}

// ── CATÁLOGO ──
function erroCatalogo() {
    document.getElementById('stat-pecas').textContent = '50+';
    document.getElementById('products-grid').innerHTML = `
        <div class="empty-state">
            <i class="fas fa-plug-circle-exclamation"></i>
            <p>Não conseguimos carregar o catálogo neste momento.<br>Fala connosco e enviamos-te as fotos e preços!</p>
            <a class="btn-primary" href="${waLink('Olá! Gostava de ver o vosso catálogo.')}" target="_blank" rel="noopener">
                <i class="fab fa-whatsapp"></i> Pedir catálogo no WhatsApp
            </a>
        </div>`;
}

async function loadCatalogo() {
    let data, error;
    try {
        if (!_supabase) throw new Error('Biblioteca Supabase nao carregou');
        ({ data, error } = await _supabase.from('pecas_portfolio').select('*').order('created_at', { ascending: false }));
    } catch (e) { error = e; }
    if (error || !Array.isArray(data)) {
        console.error('Catalogo indisponivel', error);
        erroCatalogo();
        return;
    }
    allPecas = data;
    document.getElementById('stat-pecas').textContent = data.length + '+';

    // Categorias
    const cats = [...new Set(data.map(p => p.categoria || 'Geral'))].sort();
    document.getElementById('cat-pills').innerHTML =
        `<button class="cat-pill active" data-cat="Todas">Todas</button>` +
        cats.map(c => `<button class="cat-pill" data-cat="${esc(c)}">${esc(c)}</button>`).join('');

    // Destaques
    const dest = data.filter(p => p.destaque);
    if (dest.length > 0) {
        document.getElementById('destaque-section').style.display = 'block';
        document.getElementById('destaque-row').innerHTML = dest.map(p => buildCard(p, true)).join('');
    }

    renderPecas();
    preencherMural(data);

    // link partilhado para um produto (#produto-ID) abre logo a janela
    const m = location.hash.match(/^#produto-(.+)$/);
    if (m) abrirProduto(decodeURIComponent(m[1]));
}

// mural do topo: fotos reais do catalogo (destaques primeiro), a deslizar
function preencherMural(pecas) {
    const fotos = [];
    const ordem = [...pecas.filter(p => p.destaque), ...pecas.filter(p => !p.destaque)];
    for (const p of ordem) {
        const u = safeUrl(String(p.foto_url || '').split(',')[0]);
        if (u) fotos.push({ u, nome: p.nome_peca || '' });
        if (fotos.length >= 12) break;
    }
    if (fotos.length < 4) return;
    const colA = fotos.filter((_, i) => i % 2 === 0), colB = fotos.filter((_, i) => i % 2 === 1);
    const html = (lista) => {
        const imgs = lista.map(f => imgFoto(f.u, '', true)).join('');
        return imgs + imgs; // duplicado para o ciclo ser continuo
    };
    document.getElementById('mural-a').innerHTML = html(colA);
    document.getElementById('mural-b').innerHTML = html(colB);
}

function renderPecas() {
    const termo = document.getElementById('search-input').value.toLowerCase().trim();
    const sort = document.getElementById('sort-select').value;
    let list = allPecas.filter(p => {
        const matchCat = catAtiva === 'Todas' || (p.categoria || 'Geral') === catAtiva;
        const matchQ = String(p.nome_peca || '').toLowerCase().includes(termo);
        return matchCat && matchQ;
    });
    if (sort === 'crescente') list.sort((a, b) => (Number(a.preco_sugerido) || 0) - (Number(b.preco_sugerido) || 0));
    else if (sort === 'decrescente') list.sort((a, b) => (Number(b.preco_sugerido) || 0) - (Number(a.preco_sugerido) || 0));
    const grid = document.getElementById('products-grid');
    if (list.length === 0) {
        grid.innerHTML = '<div class="empty-state"><i class="fas fa-search"></i><p>Nenhum produto encontrado.</p></div>';
        return;
    }
    grid.innerHTML = list.map(p => buildCard(p, false)).join('');
}

function buildCard(p, small) {
    const fotos = String(p.foto_url || '').split(',').map(safeUrl).filter(Boolean);
    const id = (small ? 'dest-' : '') + String(p.id).replace(/[^a-zA-Z0-9_-]/g, '');
    const nome = esc(p.nome_peca || 'Peça');
    const multiArrows = fotos.length > 1 ? `
        <div class="card-arrows">
            <button class="arrow-btn" data-slide="${id}" data-dir="-1" aria-label="Foto anterior"><i class="fas fa-chevron-left"></i></button>
            <button class="arrow-btn" data-slide="${id}" data-dir="1" aria-label="Foto seguinte"><i class="fas fa-chevron-right"></i></button>
        </div>` : '';
    return `
    <div class="card">
        <div class="card-img-wrap" data-abrir="${esc(p.id)}">
            <div class="card-carousel" id="car-${id}">
                ${fotos.map((url, i) => imgFoto(url, nome, i === 0)).join('')}
            </div>
            ${multiArrows}
            ${p.destaque ? '<div class="badge-destaque">⭐ Destaque</div>' : ''}
        </div>
        <div class="card-body">
            <span class="card-cat">${esc(p.categoria || 'Geral')}</span>
            <div class="card-name" data-abrir="${esc(p.id)}">${nome}</div>
            <div class="card-price">${euro(p.preco_sugerido)}</div>
            <div class="card-order">
                <input type="number" id="qty-${id}" value="1" min="1" max="999" class="qty-input" aria-label="Quantidade">
                <button class="btn-order" data-encomendar="${esc(p.id)}" data-qty="qty-${id}">
                    <i class="fab fa-whatsapp"></i> Encomendar
                </button>
            </div>
        </div>
    </div>`;
}

function slideCard(id, dir) {
    const car = document.getElementById('car-' + id);
    if (!car) return;
    carregarFotosCartao(car);
    car.scrollBy({ left: car.offsetWidth * dir, behavior: 'smooth' });
}

function encomendar(pecaId, qtyInputId) {
    const p = allPecas.find(x => String(x.id) === String(pecaId));
    if (!p) return;
    const input = document.getElementById(qtyInputId);
    const qty = limitarQtd(input && input.value);
    if (input) input.value = qty;
    pedirContacto(p, qty);
}

// Antes de abrir o WhatsApp pedimos nome e telemovel: se a pessoa nao chegar a
// enviar a mensagem, o contacto fica guardado e a encomenda nao se perde.
function pedirContacto(p, qty) {
    let dlg = document.getElementById('dlg-contacto');
    if (!dlg) {
        dlg = document.createElement('div');
        dlg.id = 'dlg-contacto';
        dlg.className = 'dlg-contacto';
        dlg.setAttribute('role', 'dialog');
        dlg.setAttribute('aria-modal', 'true');
        dlg.setAttribute('aria-labelledby', 'dc-titulo');
        dlg.innerHTML = `
            <div class="dc-fundo" data-fechar></div>
            <form class="dc-caixa" novalidate>
                <button type="button" class="dc-fechar" data-fechar aria-label="Fechar">×</button>
                <h3 id="dc-titulo">Quase feito</h3>
                <p class="dc-artigo" id="dc-artigo"></p>
                <label>O teu nome<input type="text" id="dc-nome" autocomplete="name" maxlength="80" required></label>
                <label>Telemóvel<input type="tel" id="dc-tel" autocomplete="tel" inputmode="tel" maxlength="20" placeholder="9XX XXX XXX" required></label>
                <p class="dc-erro" id="dc-erro" role="alert"></p>
                <button type="submit" class="btn-order dc-enviar"><i class="fab fa-whatsapp"></i> Continuar no WhatsApp</button>
                <p class="dc-sinal" id="dc-sinal"></p>
                <p class="dc-nota">Usamos o contacto só para falar contigo sobre esta encomenda.</p>
            </form>`;
        document.body.appendChild(dlg);
        dlg.addEventListener('click', e => { if (e.target.closest('[data-fechar]')) fecharContacto(); });
        dlg.addEventListener('keydown', e => { if (e.key === 'Escape') fecharContacto(); });
    }
    let guardado = {};
    try { guardado = JSON.parse(localStorage.getItem('ds_cliente') || '{}'); } catch (e) {}
    dlg.querySelector('#dc-nome').value = guardado.nome || '';
    dlg.querySelector('#dc-tel').value = guardado.tel || '';
    dlg.querySelector('#dc-erro').textContent = '';
    const totalArt = qty * (Number(p.preco_sugerido) || 0);
    dlg.querySelector('#dc-artigo').textContent = `${p.nome_peca} · ${qty} un. · ${euro(totalArt)}`;
    dlg.querySelector('#dc-sinal').innerHTML = `<i class="fas fa-circle-info"></i> Depois de confirmarmos contigo, pedimos um sinal de 50% (${euro(Math.ceil(totalArt * 0.5))}) por MB Way para começarmos a tua peça.`;
    dlg.querySelector('form').onsubmit = e => {
        e.preventDefault();
        const nome = dlg.querySelector('#dc-nome').value.trim();
        const tel = dlg.querySelector('#dc-tel').value.trim();
        if (nome.length < 2) { dlg.querySelector('#dc-erro').textContent = 'Escreve o teu nome.'; dlg.querySelector('#dc-nome').focus(); return; }
        if (!telemovelValido(tel)) { dlg.querySelector('#dc-erro').textContent = 'Esse número não parece válido. Escreve o teu telemóvel verdadeiro (9 dígitos, começa por 9).'; dlg.querySelector('#dc-tel').focus(); return; }
        try { localStorage.setItem('ds_cliente', JSON.stringify({ nome, tel })); } catch (err) {}
        fecharContacto();
        abrirWhatsappEncomenda(p, qty, nome, tel);
    };
    dlg.hidden = false;
    document.body.classList.add('dc-aberto');
    setTimeout(() => dlg.querySelector(guardado.nome ? '.dc-enviar' : '#dc-nome').focus(), 50);
}

// mesmas regras que a base de dados (privado.telemovel_valido)
function telemovelValido(t) {
    let d = String(t || '').replace(/[^0-9+]/g, '');
    if (d.startsWith('00')) d = '+' + d.slice(2);
    if (d.startsWith('+351')) d = d.slice(4);
    if (d.startsWith('+')) return d.length >= 9 && d.length <= 16;
    if (!/^9[1236]\d{7}$/.test(d)) return false;
    if (/^9[1236](\d)\1{6}$/.test(d)) return false;
    return !['912345678','923456789','912345679','987654321','913456789','961234567','931234567','921234567','911234567'].includes(d);
}

function fecharContacto() {
    const dlg = document.getElementById('dlg-contacto');
    if (dlg) dlg.hidden = true;
    document.body.classList.remove('dc-aberto');
}

function abrirWhatsappEncomenda(p, qty, nome, tel) {
    const preco = Number(p.preco_sugerido) || 0;
    const codigo = novoCodigo();
    const link = `https://ds3dprint.com/#produto-${p.id}`;
    const stand = noStand();
    const msg = stand
        ? `Olá! Sou ${nome}, estou no vosso stand do Mercado de Natal e quero encomendar:\n\n🛠️ *${p.nome_peca}*\n🔢 Qtd: ${qty}\n💰 Total: ${euro(qty * preco)}\n💳 Sinal (50%): ${euro(Math.ceil(qty * preco * 0.5))}\n🔗 ${link}\n\n📍 Levanto: no stand / em casa (apaga o que não interessa)\n\n(código ${codigo})`
        : `Olá! Sou ${nome} e quero encomendar:\n\n🛠️ *${p.nome_peca}*\n🔢 Qtd: ${qty}\n💰 Total: ${euro(qty * preco)}\n💳 Sinal (50%): ${euro(Math.ceil(qty * preco * 0.5))}\n🔗 ${link}\n\n(código ${codigo})`;
    // registar primeiro (guarda o contacto) e abrir o WhatsApp no mesmo clique
    registarEncomenda(p.id, qty, codigo, stand ? 'stand' : 'site', nome, tel);
    window.open(waLink(msg), '_blank', 'noopener');
}

// codigo curto para ligar a mensagem do WhatsApp ao registo da encomenda (sem 0/O/1/I para nao confundir)
function novoCodigo() {
    const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const n = new Uint32Array(5);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(n) : n.forEach((_, i) => n[i] = Math.random() * 1e9);
    return Array.from(n, x => letras[x % letras.length]).join('');
}

// guarda a encomenda no sistema (cria o cartao no Notion e avisa no Telegram); nunca bloqueia o cliente
function registarEncomenda(pecaId, quantidade, codigo, origem, nome, tel) {
    if (!_supabase) return;
    _supabase.from('encomendas_site').insert({ peca_id: pecaId, quantidade, codigo, origem: origem || 'site', cliente_nome: nome || null, cliente_contacto: tel || null })
        .then(({ error }) => { if (error) console.warn('Registo da encomenda falhou', error.message); });
}

function setCat(cat, btn) {
    document.querySelectorAll('.cat-pill').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    catAtiva = cat;
    renderPecas();
}

// Cliques do catalogo (categorias, setas, encomendar) - sem onclick no HTML
document.addEventListener('click', (ev) => {
    const pill = ev.target.closest('.cat-pill[data-cat]');
    if (pill) { setCat(pill.dataset.cat, pill); return; }
    const seta = ev.target.closest('[data-slide]');
    if (seta) { slideCard(seta.dataset.slide, Number(seta.dataset.dir)); return; }
    const abrir = ev.target.closest('[data-abrir]');
    if (abrir) { abrirProduto(abrir.dataset.abrir); return; }
    if (ev.target.closest('[data-fechar]')) { fecharProduto(); return; }
    const enc = ev.target.closest('[data-encomendar]');
    if (enc) { encomendar(enc.dataset.encomendar, enc.dataset.qty); }
});
document.addEventListener('change', (ev) => {
    if (ev.target.classList && ev.target.classList.contains('qty-input')) {
        ev.target.value = limitarQtd(ev.target.value);
    }
});

// ── REELS DO INSTAGRAM ── (lista gerida no painel: admin-site.html)
function normalizarReel(u) {
    const m = String(u || '').trim().match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(reel|p)\/([\w-]+)/i);
    return m ? `https://www.instagram.com/${m[1].toLowerCase()}/${m[2]}/` : null;
}

async function loadReels() {
    if (!_supabase) return;
    let lista = [];
    try {
        const { data } = await _supabase.from('config_site').select('ativo, valor').eq('chave', 'reels').maybeSingle();
        if (data && data.ativo) lista = JSON.parse(data.valor || '[]').map(normalizarReel).filter(Boolean).slice(0, 12);
    } catch (e) { return; }
    if (!lista.length) return;

    const row = document.getElementById('reels-row');
    row.innerHTML = lista.map(u => `
        <blockquote class="instagram-media" data-instgrm-permalink="${esc(u)}" data-instgrm-version="14">
            <a class="reel-espera" href="${esc(u)}" target="_blank" rel="noopener"><i class="fab fa-instagram"></i>Ver no Instagram</a>
        </blockquote>`).join('');
    document.getElementById('instagram').hidden = false;

    // o script do Instagram (pesado) so carrega quando a secao esta perto do ecra
    const carregar = () => {
        if (window.instgrm) { window.instgrm.Embeds.process(); return; }
        const sc = document.createElement('script');
        sc.src = 'https://www.instagram.com/embed.js';
        sc.async = true;
        sc.onload = () => window.instgrm && window.instgrm.Embeds.process();
        document.body.appendChild(sc);
    };
    if ('IntersectionObserver' in window) {
        const obs = new IntersectionObserver((e) => {
            if (e.some(x => x.isIntersecting)) { obs.disconnect(); carregar(); }
        }, { rootMargin: '600px 0px' });
        obs.observe(row);
    } else carregar();
}

// ── JANELA DE PRODUTO ──
let produtoAberto = null;
let focoAntes = null;

function abrirProduto(id) {
    const p = allPecas.find(x => String(x.id) === String(id));
    if (!p) return;
    produtoAberto = p;
    const fotos = String(p.foto_url || '').split(',').map(safeUrl).filter(Boolean);
    const img = document.getElementById('pm-img');
    img.src = fotos[0] || '/assets/logo.webp';
    img.alt = p.nome_peca || '';
    document.getElementById('pm-cat').textContent = p.categoria || 'Geral';
    document.getElementById('pm-nome').textContent = p.nome_peca || 'Peça';
    document.getElementById('pm-preco').textContent = euro(p.preco_sugerido);
    document.getElementById('pm-qtd').value = 1;
    const mini = document.getElementById('pm-miniaturas');
    mini.innerHTML = fotos.length > 1 ? fotos.map((u, i) =>
        `<button type="button" class="${i === 0 ? 'ativa' : ''}" data-foto="${esc(u)}" aria-label="Foto ${i + 1}">${imgFoto(u, '', true)}</button>`).join('') : '';
    const modal = document.getElementById('produto-modal');
    focoAntes = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-aberto');
    modal.querySelector('.pm-fechar').focus();
    try { history.replaceState(null, '', '#produto-' + p.id); } catch (e) {}
}

function fecharProduto() {
    const modal = document.getElementById('produto-modal');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-aberto');
    produtoAberto = null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    if (focoAntes && focoAntes.focus) focoAntes.focus();
}

document.getElementById('pm-miniaturas').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-foto]');
    if (!b) return;
    document.getElementById('pm-img').src = b.dataset.foto;
    document.querySelectorAll('#pm-miniaturas button').forEach(x => x.classList.toggle('ativa', x === b));
});
document.getElementById('pm-encomendar').addEventListener('click', () => {
    if (produtoAberto) encomendar(produtoAberto.id, 'pm-qtd');
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fecharProduto(); });

// ── ANIMACOES AO FAZER SCROLL ──
(function () {
    if (!('IntersectionObserver' in window)) return;
    document.documentElement.classList.add('js-anim');
    const obs = new IntersectionObserver((entradas) => {
        entradas.forEach(e => {
            if (e.isIntersecting) { e.target.classList.add('visivel'); obs.unobserve(e.target); }
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.reveal').forEach(el => obs.observe(el));
})();

// ── FORMULÁRIO DE ORÇAMENTO ──
const ORC_EXTENSOES = ['stl', 'obj', '3mf', 'step', 'stp', 'zip'];
const ORC_MAX_MB = 50;
const orcAbertoEm = Date.now();

function orcFicheiroEscolhido() {
    const input = document.getElementById('orc-file');
    const label = document.getElementById('orc-file-label');
    const texto = document.getElementById('orc-file-text');
    const file = input.files[0];
    if (!file) {
        label.classList.remove('has-file');
        texto.innerHTML = 'Anexa o teu ficheiro 3D (opcional)<br><small>STL, OBJ, 3MF, STEP ou ZIP — máx. 50 MB</small>';
        return;
    }
    label.classList.add('has-file');
    texto.innerHTML = `📎 ${esc(file.name)} <br><small>${(file.size / 1024 / 1024).toFixed(1)} MB — clica para trocar</small>`;
}

function orcFeedback(tipo, msg) {
    const fb = document.getElementById('orc-feedback');
    fb.className = 'orc-feedback ' + tipo;
    fb.innerHTML = msg;
}

function orcLimpar() {
    ['orc-nome', 'orc-contacto', 'orc-email', 'orc-desc'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('orc-qtd').value = 1;
    document.getElementById('orc-rgpd').checked = false;
    document.getElementById('orc-file').value = '';
    orcFicheiroEscolhido();
}

async function submeterOrcamento() {
    const nome = document.getElementById('orc-nome').value.trim().slice(0, 100);
    const contacto = document.getElementById('orc-contacto').value.trim().slice(0, 30);
    const email = document.getElementById('orc-email').value.trim().slice(0, 200);
    const material = document.getElementById('orc-material').value;
    const quantidade = Math.min(Math.max(parseInt(document.getElementById('orc-qtd').value, 10) || 1, 1), 10000);
    const descricao = document.getElementById('orc-desc').value.trim().slice(0, 3000);
    const rgpd = document.getElementById('orc-rgpd').checked;
    const file = document.getElementById('orc-file').files[0];
    const btn = document.getElementById('orc-btn');

    // Anti-spam: campo escondido (so bots o preenchem) ou envio em menos de 3 segundos
    const hp = document.getElementById('orc-website');
    if ((hp && hp.value) || Date.now() - orcAbertoEm < 3000) {
        orcFeedback('ok', '✅ <strong>Pedido enviado com sucesso!</strong>');
        orcLimpar();
        return;
    }

    if (!nome || !contacto || !descricao) {
        orcFeedback('err', 'Preenche o nome, o telemóvel e a descrição da peça.');
        return;
    }
    if (contacto.replace(/\D/g, '').length < 9) {
        orcFeedback('err', 'Confirma o número de telemóvel (pelo menos 9 dígitos).');
        return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        orcFeedback('err', 'O email não parece válido. Corrige-o ou deixa em branco.');
        return;
    }
    if (!rgpd) {
        orcFeedback('err', 'É preciso aceitares a Política de Privacidade para enviarmos o pedido.');
        return;
    }
    let ext = null;
    if (file) {
        ext = file.name.split('.').pop().toLowerCase();
        if (!ORC_EXTENSOES.includes(ext)) {
            orcFeedback('err', 'Formato não suportado. Usa STL, OBJ, 3MF, STEP ou ZIP.');
            return;
        }
        if (file.size > ORC_MAX_MB * 1024 * 1024) {
            orcFeedback('err', `O ficheiro é maior que ${ORC_MAX_MB} MB. Comprime-o em ZIP ou envia por WhatsApp.`);
            return;
        }
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> A enviar...';

    try {
        if (!_supabase) throw new Error('Biblioteca Supabase nao carregou');
        let ficheiroPath = null;
        if (file) {
            ficheiroPath = `pedidos/ped_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
            const { error: upError } = await _supabase.storage.from('orcamentos').upload(ficheiroPath, file);
            if (upError) throw upError;
        }

        const { error: insError } = await _supabase.from('pedidos_orcamento').insert({
            nome, contacto,
            email: email || null,
            material, quantidade, descricao,
            ficheiro_path: ficheiroPath
        });
        if (insError) throw insError;

        orcFeedback('ok', '✅ <strong>Pedido enviado com sucesso!</strong><br>Vamos analisar e respondemos em breve por WhatsApp' + (email ? ' ou email' : '') + '. Obrigado!');
        btn.innerHTML = '<i class="fas fa-check"></i> Enviado';
        orcLimpar();
        setTimeout(() => { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Enviar Pedido'; }, 4000);
    } catch (e) {
        console.error(e);
        const resumo = `Olá! Quero pedir orçamento:\n\nNome: ${nome}\nMaterial: ${material}\nQtd: ${quantidade}\n\n${descricao}`;
        orcFeedback('err', `Não foi possível enviar o pedido. Tenta novamente ou <a href="${waLink(resumo)}" target="_blank" rel="noopener" style="color:#fff;">envia por WhatsApp</a> (o texto já vai preenchido).`);
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-paper-plane"></i> Enviar Pedido';
    }
}

// ── NAV MOBILE ──
function toggleMenu() {
    document.getElementById('mobile-menu').classList.toggle('open');
}
function closeMenu() {
    document.getElementById('mobile-menu').classList.remove('open');
}

// ── WA FAB ──
setTimeout(() => document.getElementById('wa-fab').classList.add('show'), 1800);

// ── ACTIVE NAV ON SCROLL ──
const sections = ['catalogo', 'instagram', 'orcamento', 'como-funciona', 'materiais', 'faq', 'contacto'];
let scrollTick = false;
window.addEventListener('scroll', () => {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(() => {
        let cur = '';
        sections.forEach(id => {
            const el = document.getElementById(id);
            if (el && window.scrollY >= el.offsetTop - 100) cur = id;
        });
        document.querySelectorAll('.nav-links a').forEach(a => {
            a.classList.toggle('active', a.getAttribute('href') === '#' + cur);
        });
        scrollTick = false;
    });
}, { passive: true });

// ── EVENTS ──
document.getElementById('search-input').addEventListener('input', renderPecas);
document.getElementById('sort-select').addEventListener('change', renderPecas);

// ── INIT ──
loadBanner();
loadCatalogo();
loadReels();
loadMateriais();


// ─── STAND DE NATAL ───
// Quem le o QR do stand chega a /natal (-> /?origem=stand#catalogo). Guardamos isso
// durante 12 horas para as encomendas ficarem marcadas como "stand".
function noStand() {
    try {
        const t = Number(localStorage.getItem('ds_stand') || 0);
        return t && Date.now() - t < 12 * 3600 * 1000;
    } catch (e) { return false; }
}
(function iniciarStand() {
    const q = new URLSearchParams(location.search);
    const veioDoQr = q.get('origem') === 'stand';
    if (veioDoQr) {
        try { localStorage.setItem('ds_stand', String(Date.now())); } catch (e) {}
        history.replaceState(null, '', location.pathname + location.hash);
    }
    if (!noStand()) return;
    const faixa = document.createElement('div');
    faixa.className = 'faixa-stand';
    faixa.innerHTML = '<span class="faixa-stand-icone" aria-hidden="true">🎄</span>'
        + '<p><strong>Estás no nosso stand do Mercado de Natal.</strong> Escolhe a peça, carrega em <em>Encomendar</em> e envia a mensagem: levantas aqui no stand ou entregamos em casa.</p>'
        + '<button type="button" aria-label="Fechar aviso">×</button>';
    faixa.querySelector('button').onclick = () => faixa.remove();
    const cat = document.getElementById('catalogo');
    if (cat) cat.insertBefore(faixa, cat.firstChild);
    // as fotos de cima carregam depois e empurram a pagina: voltar a apontar ao catalogo
    if (veioDoQr) setTimeout(() => faixa.scrollIntoView({ behavior: 'smooth', block: 'start' }), 1200);
})();
