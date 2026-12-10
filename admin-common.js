const SB_URL = "https://wxwdvixxcrduzneqjfwo.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind4d2R2aXh4Y3JkdXpuZXFqZndvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIyMTg0MDEsImV4cCI6MjA4Nzc5NDQwMX0.WKs7b9PMec_AxbU2TThK_TdiyhN8pamiUFN1H2z36aM";
// NOTA: esta chave (anon) e publica por natureza - a seguranca vem das RLS policies no Supabase.
// A chave do remove.bg foi removida daqui: nunca colocar chaves privadas em ficheiros servidos ao browser.
const CHAVE_OPERACOES = "interno_stock_vendas";
const CHAVE_BANNER = "banner";
const ADMIN_EMAIL_DOMAIN = "ds3dprint.com";
const adminSupabase = supabase.createClient(SB_URL, SB_KEY);

function formatEuro(valor) {
    return `${(Number(valor) || 0).toFixed(2)} EUR`;
}

// ── AUTENTICACAO (Supabase Auth) ──────────────────────────────
// O login agora e validado no servidor. E preciso criar os utilizadores
// no Supabase: Authentication > Users > Add user
// (ex: diogo@ds3dprint.com e jessica@ds3dprint.com, com password forte).
// No campo "Utilizador" pode escrever-se so o nome (diogo) ou o email completo.

async function adminLogin() {
    const userInput = document.getElementById("user").value.trim().toLowerCase();
    const pass = document.getElementById("pass").value;

    if (!userInput || !pass) {
        alert("Preenche o utilizador e a password.");
        return false;
    }

    const email = userInput.includes("@") ? userInput : `${userInput}@${ADMIN_EMAIL_DOMAIN}`;

    const { error } = await adminSupabase.auth.signInWithPassword({ email, password: pass });

    if (error) {
        alert("Acesso negado.");
        return false;
    }

    localStorage.setItem("ds_admin_user", email.split("@")[0]);
    location.reload();
    return true;
}

async function logout() {
    await adminSupabase.auth.signOut();
    localStorage.removeItem("ds_admin_user");
    localStorage.removeItem("ds_logged"); // limpeza do sistema antigo
    location.href = "admin.html";
}

async function setupAdminPage(onReady) {
    const loginSection = document.getElementById("login-section");
    const appShell = document.getElementById("app-shell");

    const { data: { session } } = await adminSupabase.auth.getSession();

    if (!session) {
        if (loginSection) loginSection.classList.remove("hidden");
        if (appShell) appShell.classList.add("hidden");
        return;
    }

    if (loginSection) loginSection.classList.add("hidden");
    if (appShell) appShell.classList.remove("hidden");

    if (typeof onReady === "function") {
        await onReady();
    }
}

function wireLoginEnter() {
    const pass = document.getElementById("pass");
    if (!pass) return;
    pass.addEventListener("keydown", (event) => {
        if (event.key === "Enter") adminLogin();
    });
}

// ── OPERACOES / BANNER (inalterado) ───────────────────────────

async function loadOperacoesState() {
    try {
        const { data } = await adminSupabase
            .from("config_site")
            .select("*")
            .eq("chave", CHAVE_OPERACOES)
            .single();

        const raw = data && data.valor ? JSON.parse(data.valor) : {};
        return {
            stock: raw && raw.stock && typeof raw.stock === "object" ? raw.stock : {},
            movimentos: Array.isArray(raw && raw.movimentos) ? raw.movimentos : []
        };
    } catch (error) {
        return { stock: {}, movimentos: [] };
    }
}

async function saveOperacoesState(state) {
    const payload = JSON.stringify(state);
    const { error } = await adminSupabase
        .from("config_site")
        .upsert({ chave: CHAVE_OPERACOES, ativo: true, valor: payload }, { onConflict: "chave" });
    return { error };
}

async function loadBannerState() {
    try {
        const { data } = await adminSupabase
            .from("config_site")
            .select("*")
            .eq("chave", CHAVE_BANNER)
            .single();
        return data || null;
    } catch (error) {
        return null;
    }
}

async function upsertBannerState(ativo, valor) {
    return adminSupabase
        .from("config_site")
        .upsert({ chave: CHAVE_BANNER, ativo: Boolean(ativo), valor }, { onConflict: "chave" });
}

// Chave remove.bg: pedida uma vez e guardada apenas no browser do admin,
// nunca no codigo publico. (A chave antiga estava exposta - deve ser revogada
// em remove.bg e criada uma nova.)
function getRemoveBgKey() {
    let key = (localStorage.getItem("ds_removebg_key") || "").trim();
    if (!key) {
        key = (prompt("Cola a tua chave da API remove.bg (fica guardada so neste browser):") || "").trim();
        if (key) localStorage.setItem("ds_removebg_key", key);
    }
    return key;
}

function firstImage(urls) {
    return String(urls || "").split(",")[0].trim();
}

function normalizeKeywords(nome) {
    return nome.toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z\s]/g, " ")
        .split(/\s+/)
        .filter((token) => token.length >= 4);
}


// ── IMAGENS: compressao no browser antes de enviar ────────────
// Converte para WebP (ou JPEG se o browser nao suportar), com o lado maior
// limitado. Uma foto de 2-5 MB fica tipicamente com 80-200 KB.
const IMG_MAX_LADO = 1400;
const IMG_QUALIDADE = 0.82;
const IMG_CACHE = "31536000"; // 1 ano: os nomes sao unicos, por isso podem ficar em cache

async function comprimirImagem(blob, maxLado = IMG_MAX_LADO, qualidade = IMG_QUALIDADE) {
    const bmp = await createImageBitmap(blob);
    const escala = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * escala));
    const h = Math.max(1, Math.round(bmp.height * escala));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const tentar = (tipo) => new Promise((ok) => canvas.toBlob(ok, tipo, qualidade));
    let out = await tentar("image/webp");
    let ext = "webp";
    if (!out || out.type !== "image/webp") { out = await tentar("image/jpeg"); ext = "jpg"; }
    // se por acaso ficar maior que o original, fica o original
    if (blob.size && out.size >= blob.size) {
        const extOrig = (blob.type || "").split("/")[1] || "jpg";
        return { blob, ext: extOrig === "jpeg" ? "jpg" : extOrig, tipo: blob.type || "image/jpeg" };
    }
    return { blob: out, ext, tipo: out.type };
}

// Miniatura (600 px) usada nos cartoes do site; fica em fotos_pecas/min/<mesmo nome>
const MIN_LADO = 600;
const MIN_QUALIDADE = 0.78;

async function enviarMiniatura(blob, name) {
    const m = await comprimirImagem(blob, MIN_LADO, MIN_QUALIDADE);
    const { error } = await adminSupabase.storage.from("fotos_pecas")
        .upload(`min/${name}`, m.blob, { contentType: m.tipo, cacheControl: IMG_CACHE, upsert: true });
    if (error) throw error;
    return m.blob.size;
}

async function enviarFotoComprimida(blob, prefixo = "p") {
    const c = await comprimirImagem(blob);
    const name = `${prefixo}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${c.ext}`;
    const { error } = await adminSupabase.storage.from("fotos_pecas")
        .upload(name, c.blob, { contentType: c.tipo, cacheControl: IMG_CACHE, upsert: false });
    if (error) throw error;
    try { await enviarMiniatura(blob, name); } catch (e) { console.warn("Miniatura falhou", e); }
    return { url: `${SB_URL}/storage/v1/object/public/fotos_pecas/${name}`, bytes: c.blob.size };
}

function formatBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + " MB";
    return Math.round(n / 1024) + " KB";
}
