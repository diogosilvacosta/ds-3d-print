// DS3D Gestão - app de telemóvel (instala-se a partir do Safari: Partilhar > Adicionar ao ecrã principal)
const SB_URL = "https://wxwdvixxcrduzneqjfwo.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind4d2R2aXh4Y3JkdXpuZXFqZndvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyMTg0MDEsImV4cCI6MjA4Nzc5NDQwMX0.WKs7b9PMec_AxbU2TThK_TdiyhN8pamiUFN1H2z36aM";
const db = supabase.createClient(SB_URL, SB_KEY);

const MBWAY = "911 780 404";
const LINK_AVALIACAO = "https://g.page/r/Caa63r_Gu1qdEBM/review";
const EST_ENC = { por_confirmar: "Por confirmar", confirmada: "Falta sinal", sinal_pago: "Sinal pago", cancelada: "Cancelada" };
const EST_ORC = { novo: "Novo", analise: "Em análise", respondido: "Respondido", concluido: "Concluído" };

let encomendas = [];
let orcamentos = [];
const $ = id => document.getElementById(id);

// ─── utilitários ───
function esc(s) { const d = document.createElement("div"); d.textContent = String(s ?? ""); return d.innerHTML; }
const eur = n => Number(n || 0).toFixed(2).replace(".", ",") + " €";
const quando = iso => {
    if (!iso) return "";
    const d = new Date(iso), min = Math.round((Date.now() - d) / 60000);
    if (min < 1) return "agora mesmo";
    if (min < 60) return `há ${min} min`;
    if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
    return d.toLocaleDateString("pt-PT", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
};
function numeroWa(c) {
    let d = String(c || "").replace(/[^\d+]/g, "");
    if (d.startsWith("00")) d = "+" + d.slice(2);
    if (d.replace("+", "").length < 9) return "";
    return d.startsWith("+") ? d.slice(1) : (d.startsWith("351") ? d : "351" + d);
}
const linkWa = (num, msg) => `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
const primeiroNome = n => String(n || "").trim().split(/\s+/)[0] || "";
const sinalDe = e => e.sinal_valor != null ? Number(e.sinal_valor) : Math.ceil(Number(e.total || 0) * 0.5);
let toastT;
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2600); }

const ehIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalada = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

function mostrarDicaInstalar(el) {
    if (instalada || !ehIOS) return;
    el.innerHTML = `<strong>Instala a app para teres notificações:</strong> no Safari carrega em <i class="fas fa-arrow-up-from-bracket"></i> Partilhar e depois em <b>Adicionar ao ecrã principal</b>. Abre a app pelo ícone novo.`;
    el.hidden = false;
}

// ─── entrar / sair ───
async function arrancar() {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" }).catch(() => {});
    const { data: { session } } = await db.auth.getSession();
    if (!session) {
        $("ecra-login").hidden = false;
        mostrarDicaInstalar($("dica-instalar-login"));
        return;
    }
    $("ecra-app").hidden = false;
    mostrarDicaInstalar($("dica-instalar"));
    abrirSeparador((location.hash || "#encomendas").slice(1));
    await carregar();
    verificarNotificacoes();
    if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
}

$("form-login").addEventListener("submit", async e => {
    e.preventDefault();
    const u = $("l-user").value.trim().toLowerCase();
    const email = u.includes("@") ? u : `${u}@ds3dprint.com`;
    const { error } = await db.auth.signInWithPassword({ email, password: $("l-pass").value });
    if (error) { $("l-erro").textContent = "Utilizador ou password errados."; return; }
    location.reload();
});
$("btn-sair").addEventListener("click", async () => { await db.auth.signOut(); location.reload(); });

// ─── dados ───
async function carregar() {
    $("btn-atualizar").classList.add("a-girar");
    const [enc, orc] = await Promise.all([
        db.from("encomendas_site").select("id, created_at, codigo, origem, peca_nome, quantidade, total, link, notion_page, cliente_nome, cliente_contacto, estado, sinal_valor, sinal_pago_em").order("created_at", { ascending: false }).limit(60),
        db.from("pedidos_orcamento").select("*").order("created_at", { ascending: false }).limit(60),
    ]);
    $("btn-atualizar").classList.remove("a-girar");
    if (enc.error || orc.error) {
        if ((enc.error || orc.error).code === "PGRST301") { await db.auth.signOut(); location.reload(); return; }
        toast("Sem ligação. Tenta outra vez.");
        return;
    }
    encomendas = enc.data || [];
    orcamentos = orc.data || [];
    desenhar();
}

function desenhar() {
    const porConfirmar = encomendas.filter(e => e.estado === "por_confirmar" && !velha(e)).length;
    const faltaSinal = encomendas.filter(e => e.estado === "confirmada");
    const orcNovos = orcamentos.filter(o => (o.estado || "novo") === "novo").length;
    $("resumo").innerHTML = `
        <div class="quente"><strong>${porConfirmar}</strong><span>encomendas por confirmar</span></div>
        <div class="dinheiro"><strong>${faltaSinal.length}</strong><span>à espera do sinal (${eur(faltaSinal.reduce((s, e) => s + sinalDe(e), 0))})</span></div>
        <div><strong>${orcNovos}</strong><span>orçamentos novos</span></div>`;
    $("n-enc").textContent = porConfirmar + faltaSinal.length || "";
    $("n-orc").textContent = orcNovos || "";
    desenharEncomendas();
    desenharOrcamentos();
}

const velha = e => e.estado === "por_confirmar" && Date.now() - new Date(e.created_at) > 48 * 3600 * 1000;

function desenharEncomendas() {
    if (!encomendas.length) { $("lista-encomendas").innerHTML = `<p class="vazio"><i class="fas fa-box-open"></i>Ainda não há encomendas pelo site.</p>`; return; }
    $("lista-encomendas").innerHTML = encomendas.map(e => {
        const num = numeroWa(e.cliente_contacto);
        const sinal = sinalDe(e);
        let principal = "";
        if (e.estado === "por_confirmar") principal = `<button class="btn btn-forte" data-acao="confirmar" data-id="${e.id}"><i class="fas fa-check"></i> Confirmar</button>`;
        else if (e.estado === "confirmada") principal = (num ? `<button class="btn btn-forte" data-acao="pedir-sinal" data-id="${e.id}"><i class="fas fa-euro-sign"></i> Pedir sinal ${eur(sinal)}</button>` : "")
            + `<button class="btn" data-acao="sinal-pago" data-id="${e.id}"><i class="fas fa-circle-check"></i> Sinal recebido</button>`;
        const nota = e.estado === "por_confirmar"
            ? (velha(e) ? "Mais de 48 h sem mensagem: provavelmente não é a sério." : `Espera pela mensagem com o código ${esc(e.codigo)} no WhatsApp.`)
            : e.estado === "sinal_pago" ? `Sinal de ${eur(sinal)} recebido. Podes imprimir.` : "";
        return `
        <article class="cartao ${velha(e) || e.estado === "cancelada" ? "apagado" : ""}">
            <div class="cartao-topo">
                <h3>${esc(e.peca_nome)}</h3>
                <span class="etiqueta ${e.estado}">${EST_ENC[e.estado] || e.estado}</span>
            </div>
            <div class="valor">${eur(e.total)}<small>${e.quantidade} un. · sinal ${eur(sinal)}</small></div>
            <p class="meta">${e.cliente_nome ? `<b>${esc(e.cliente_nome)}</b> · ${esc(e.cliente_contacto || "")}<br>` : "Sem contacto (encomenda antiga)<br>"}
               Código <b>${esc(e.codigo)}</b> · ${e.origem === "stand" ? "Stand de Natal" : "Site"} · ${quando(e.created_at)}</p>
            ${nota ? `<p class="nota">${nota}</p>` : ""}
            <div class="acoes">
                ${principal}
                ${num && e.estado !== "cancelada" ? `<a class="btn btn-verde" href="${linkWa(num, `Olá ${primeiroNome(e.cliente_nome)}! Daqui é o Diogo da DS 3D PRINT. Vi a tua encomenda no site: ${e.peca_nome} (código ${e.codigo}). Queres avançar?`)}" target="_blank" rel="noopener"><i class="fab fa-whatsapp"></i> WhatsApp</a>` : ""}
                ${/^https:\/\/ds3dprint\.com\//.test(e.link || "") ? `<a class="btn" href="${esc(e.link)}" target="_blank" rel="noopener"><i class="fas fa-eye"></i> Artigo</a>` : ""}
                ${/^https:\/\/(app\.)?notion\.(so|com)\//.test(e.notion_page || "") ? `<a class="btn" href="${esc(e.notion_page)}" target="_blank" rel="noopener"><i class="fas fa-book"></i> Notion</a>` : ""}
                ${["por_confirmar", "confirmada"].includes(e.estado) ? `<button class="btn btn-apagar" data-acao="cancelar" data-id="${e.id}">Cancelar</button>` : ""}
            </div>
        </article>`;
    }).join("");
}

function desenharOrcamentos() {
    if (!orcamentos.length) { $("lista-orcamentos").innerHTML = `<p class="vazio"><i class="fas fa-file-lines"></i>Ainda não há pedidos de orçamento.</p>`; return; }
    $("lista-orcamentos").innerHTML = orcamentos.map(o => {
        const est = o.estado || "novo";
        const num = numeroWa(o.contacto);
        return `
        <article class="cartao ${est === "concluido" ? "apagado" : ""}">
            <div class="cartao-topo">
                <h3>${esc(o.nome)}</h3>
                <span class="etiqueta ${est}">${EST_ORC[est] || est}</span>
            </div>
            <p class="meta">${esc(o.contacto || "")}${o.email ? " · " + esc(o.email) : ""}<br>
               ${esc(o.material || "Sem preferência")} · Qtd ${esc(o.quantidade || 1)} · ${quando(o.created_at)}</p>
            ${o.descricao ? `<div class="desc">${esc(o.descricao)}</div>` : ""}
            <div class="acoes">
                ${num ? `<a class="btn btn-verde" href="${linkWa(num, `Olá ${primeiroNome(o.nome)}! Daqui é o Diogo da DS 3D PRINT. Recebi o teu pedido de orçamento.`)}" target="_blank" rel="noopener"><i class="fab fa-whatsapp"></i> Responder</a>` : ""}
                ${o.ficheiro_path ? `<button class="btn" data-acao="ficheiro" data-path="${esc(o.ficheiro_path)}"><i class="fas fa-download"></i> Ficheiro 3D</button>` : ""}
                ${num ? `<button class="btn" data-acao="opiniao-orc" data-id="${o.id}"><i class="fas fa-star"></i> ${o.opiniao_pedida_em ? "Opinião pedida" : "Pedir opinião"}</button>` : ""}
            </div>
            <select data-acao="estado-orc" data-id="${o.id}" aria-label="Estado do pedido">
                ${Object.entries(EST_ORC).map(([k, v]) => `<option value="${k}" ${est === k ? "selected" : ""}>${v}</option>`).join("")}
            </select>
        </article>`;
    }).join("");
}

// ─── ações ───
async function mudarEncomenda(id, estado) {
    const e = encomendas.find(x => x.id === id);
    const agora = new Date().toISOString();
    const extra = estado === "confirmada" ? { confirmada_em: agora } : estado === "sinal_pago" ? { sinal_pago_em: agora, sinal_valor: sinalDe(e) } : {};
    const { error } = await db.from("encomendas_site").update({ estado, ...extra }).eq("id", id);
    if (error) { toast("Não deu para guardar."); return; }
    toast({ confirmada: "Confirmada. Agora pede o sinal.", sinal_pago: "Sinal registado. Podes imprimir!", cancelada: "Encomenda cancelada." }[estado]);
    await carregar();
}

function mensagemSinal(e) {
    const sinal = sinalDe(e);
    return `Olá ${primeiroNome(e.cliente_nome)}! A tua encomenda está confirmada 🙌\n\n🛠️ ${e.peca_nome}\n🔢 Qtd: ${e.quantidade}\n💰 Total: ${eur(e.total)}\n\nPara começarmos, pedimos um sinal de 50%: *${eur(sinal)}* por MB Way para o *${MBWAY}* (DS 3D PRINT).\nNa descrição do MB Way escreve o código *${e.codigo}*.\n\nO restante (${eur(Number(e.total || 0) - sinal)}) pagas na entrega. Obrigado!\nDiogo, DS 3D PRINT`;
}

function mensagemOpiniao(nome) {
    const p = primeiroNome(nome);
    return `Olá${p ? " " + p : ""}! 😊 Obrigado por escolheres a DS 3D PRINT.\n\nSe gostaste da tua peça, podes deixar-nos uma avaliação no Google? Demora 30 segundos e ajuda muito um negócio pequeno como o nosso ⭐\n\n${LINK_AVALIACAO}\n\nObrigado!\nDiogo, DS 3D PRINT`;
}

document.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-acao]");
    if (!b || b.tagName === "SELECT") return;
    const id = b.dataset.id;
    switch (b.dataset.acao) {
        case "confirmar": return mudarEncomenda(id, "confirmada");
        case "sinal-pago": return mudarEncomenda(id, "sinal_pago");
        case "cancelar": if (confirm("Cancelar esta encomenda?")) return mudarEncomenda(id, "cancelada"); return;
        case "pedir-sinal": {
            const e = encomendas.find(x => x.id === id);
            window.open(linkWa(numeroWa(e.cliente_contacto), mensagemSinal(e)), "_blank", "noopener");
            return;
        }
        case "ficheiro": {
            const { data, error } = await db.storage.from("orcamentos").createSignedUrl(b.dataset.path, 600);
            if (error || !data) { toast("Não deu para abrir o ficheiro."); return; }
            window.open(data.signedUrl, "_blank", "noopener");
            return;
        }
        case "opiniao-orc": {
            const o = orcamentos.find(x => x.id === id);
            window.open(linkWa(numeroWa(o.contacto), mensagemOpiniao(o.nome)), "_blank", "noopener");
            await db.from("pedidos_orcamento").update({ opiniao_pedida_em: new Date().toISOString() }).eq("id", id);
            await carregar();
            return;
        }
    }
});

document.addEventListener("change", async ev => {
    const s = ev.target.closest('select[data-acao="estado-orc"]');
    if (!s) return;
    const { error } = await db.from("pedidos_orcamento").update({ estado: s.value }).eq("id", s.dataset.id);
    toast(error ? "Não deu para guardar." : "Estado atualizado.");
    await carregar();
});

$("btn-opiniao").addEventListener("click", () => {
    const num = numeroWa($("op-tel").value);
    if (!num) { toast("Escreve um telemóvel válido."); return; }
    window.open(linkWa(num, mensagemOpiniao($("op-nome").value)), "_blank", "noopener");
    $("op-tel").value = ""; $("op-nome").value = "";
});

// ─── separadores ───
function abrirSeparador(nome) {
    if (!["encomendas", "orcamentos", "mais"].includes(nome)) nome = "encomendas";
    document.querySelectorAll(".separadores button").forEach(b => b.classList.toggle("ativo", b.dataset.sep === nome));
    document.querySelectorAll("[data-painel]").forEach(p => (p.hidden = p.dataset.painel !== nome));
    history.replaceState(null, "", "#" + nome);
}
document.querySelectorAll(".separadores button").forEach(b => b.addEventListener("click", () => { abrirSeparador(b.dataset.sep); window.scrollTo({ top: 0 }); }));
$("btn-atualizar").addEventListener("click", carregar);

// voltar a carregar quando a app volta ao ecrã, e de minuto a minuto enquanto está aberta
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !$("ecra-app").hidden) {
        carregar();
        if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    }
});
setInterval(() => { if (document.visibilityState === "visible" && !$("ecra-app").hidden) carregar(); }, 60000);
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", ev => {
    if (ev.data && ev.data.tipo === "abrir") { abrirSeparador(new URL(ev.data.url).hash.slice(1)); carregar(); }
});

// ─── notificações ───
function base64ParaBytes(b64) {
    const s = (b64 + "=".repeat((4 - b64.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

async function verificarNotificacoes() {
    const estado = $("estado-notif");
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        estado.textContent = ehIOS && !instalada
            ? "No iPhone, as notificações só funcionam com a app instalada no ecrã principal."
            : "Este navegador não suporta notificações.";
        return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub && Notification.permission === "granted") {
        estado.textContent = "Ligadas neste telemóvel. ✅";
        $("aviso-notif").hidden = true;
    } else if (Notification.permission === "denied") {
        estado.textContent = "Bloqueadas. Liga-as em Definições > Notificações > DS3D.";
    } else {
        estado.textContent = "Ainda não estão ligadas neste telemóvel.";
        $("aviso-notif").hidden = false;
    }
}

async function ligarNotificacoes() {
    try {
        if (!("PushManager" in window)) { toast(ehIOS ? "Primeiro instala a app no ecrã principal." : "Sem suporte para notificações."); return; }
        const perm = await Notification.requestPermission();
        if (perm !== "granted") { toast("Sem autorização para notificações."); verificarNotificacoes(); return; }
        const { data, error } = await db.functions.invoke("avisar-push", { body: { acao: "chave" } });
        if (error || !data || !data.chave) throw new Error("sem chave");
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaBytes(data.chave) });
        const j = sub.toJSON();
        const { error: e2 } = await db.from("push_subscricoes").upsert({
            endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
            aparelho: (ehIOS ? "iPhone" : navigator.platform || "aparelho").slice(0, 100),
        }, { onConflict: "endpoint" });
        if (e2) throw e2;
        toast("Notificações ligadas!");
        verificarNotificacoes();
    } catch (e) {
        toast("Não deu para ligar as notificações.");
        console.warn(e);
    }
}
$("btn-ligar-notif").addEventListener("click", ligarNotificacoes);
$("btn-notif-ligar2").addEventListener("click", ligarNotificacoes);
$("btn-notif-teste").addEventListener("click", async () => {
    const { data, error } = await db.functions.invoke("avisar-push", { body: { acao: "teste" } });
    if (error) { toast("O teste falhou."); return; }
    toast(data.aparelhos ? `Teste enviado para ${data.enviados} aparelho(s).` : "Ainda não há aparelhos com notificações ligadas.");
});

arrancar();
