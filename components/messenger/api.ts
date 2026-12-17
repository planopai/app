/**
 * Chamadas ao back-end do Messenger e da barra personalizável.
 * Mesmo padrão das telas do app: apiJson com cookie de sessão; 401 / need_login → login.
 */
export const API_BASE = "https://api.planoassistencialintegrado.com.br";
export const LOGIN_URL = "https://pai.planoassistencialintegrado.com.br/login";
export const MESSENGER_API = `${API_BASE}/messenger.php`;
export const BARRA_API = `${API_BASE}/barra_atalhos.php`;

/**
 * 17/12/2026 (lentidão): os POSTs do Messenger vão como "text/plain" (o conteúdo continua sendo JSON).
 * Com "application/json" o navegador fazia uma consulta extra (OPTIONS, "pré-consulta") antes de CADA envio:
 * o log da API mostrou 1.302 pré-consultas do messenger.php em 3 h, uma para cada POST.
 * O messenger.php lê o corpo como JSON sem olhar o Content-Type e recusa POST vindo de site que não é o nosso
 * (checagem de Origin), então nada muda no servidor nem na segurança.
 */
export const CABECALHO_JSON_SIMPLES = { "Content-Type": "text/plain;charset=UTF-8" };

/**
 * `redirecionar = false`: para o menu e os contadores, que rodam em todas as telas —
 * sem sessão, só falha em silêncio (quem leva ao login é a tela aberta).
 */
export async function apiJson(url: string, init?: RequestInit, redirecionar = true) {
    const res = await fetch(url, { credentials: "include", cache: "no-store", ...init });
    const json = await res.json().catch(() => null);
    if (res.status === 401 || json?.need_login) {
        if (redirecionar) window.location.href = LOGIN_URL;
        throw new Error("Sessão expirada.");
    }
    if (!res.ok || json?.erro) {
        const e: any = new Error(json?.msg || `Falha na requisição (${res.status}).`);
        e.detalhe = json;
        e.status = res.status;
        throw e;
    }
    return json;
}

function urlCom(base: string, acao: string, params: Record<string, any> = {}) {
    const u = new URL(base);
    u.searchParams.set("action", acao);
    Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && u.searchParams.set(k, String(v)));
    u.searchParams.set("_", String(Date.now()));
    return u.toString();
}

/** GET no messenger.php — devolve `dados`. */
export async function msgGet<T = any>(acao: string, params: Record<string, any> = {}, redirecionar = true): Promise<T> {
    const j = await apiJson(urlCom(MESSENGER_API, acao, params), undefined, redirecionar);
    return j.dados as T;
}

/**
 * Ações que podem passar de 100 s (limite do Cloudflare, na frente da api desde 09/12/2026).
 * Vão com `_job=1`: o servidor responde na hora com o número da tarefa, continua sozinho e a tela
 * consulta `job_status` até terminar. Para quem chama, nada muda: msgPost devolve a resposta final.
 */
const ACOES_DEMORADAS = new Set([
    "apr_analisar",
    "apr_comando_conferir",
    "apr_comando_salvar",
    "contratos_copia_atualizar",
    "ia_cenario_passo",
    "ia_cenario_avaliar",
    "ia_cenario_gerar",
    "ia_cenario_salvar",
]);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function acompanharTarefa(tarefa: string) {
    const inicio = Date.now();
    let pausa = 1500;
    while (Date.now() - inicio < 15 * 60 * 1000) {
        await esperar(pausa);
        pausa = Math.min(pausa + 500, 4000);
        let e: any;
        try {
            e = (await apiJson(urlCom(MESSENGER_API, "job_status", { id: tarefa }))).dados;
        } catch (err: any) {
            if (err?.status === 404 || err?.message === "Sessão expirada.") throw err;
            continue; // falha momentânea de rede: tenta de novo
        }
        if (e?.em_andamento) continue;
        const r = e?.resposta ?? {};
        const status = Number(e?.status || 200);
        if (status === 401 || r?.need_login) {
            window.location.href = LOGIN_URL;
            throw new Error("Sessão expirada.");
        }
        if (status >= 400 || r?.erro) {
            const erro: any = new Error(r?.msg || `Falha na requisição (${status}).`);
            erro.detalhe = r;
            erro.status = status;
            throw erro;
        }
        return r;
    }
    throw new Error("A tarefa está demorando mais que o normal. Confira o resultado daqui a alguns minutos.");
}

/** POST (corpo JSON, enviado como text/plain) no messenger.php — devolve a resposta inteira ({ erro, msg, dados }). */
export async function msgPost(acao: string, corpo: Record<string, any> = {}) {
    const demorada = ACOES_DEMORADAS.has(acao);
    const j = await apiJson(`${MESSENGER_API}?action=${encodeURIComponent(acao)}${demorada ? "&_job=1" : ""}`, {
        method: "POST",
        headers: CABECALHO_JSON_SIMPLES, // sem pré-consulta (ver CABECALHO_JSON_SIMPLES)
        body: JSON.stringify(corpo),
    });
    const tarefa = demorada ? j?.dados?._tarefa : null;
    return tarefa ? acompanharTarefa(String(tarefa)) : j; // servidor sem tarefas responde direto, como antes
}

export async function barraGet<T = any>(acao: string, params: Record<string, any> = {}, redirecionar = true): Promise<T> {
    const j = await apiJson(urlCom(BARRA_API, acao, params), undefined, redirecionar);
    return j.dados as T;
}

export async function barraPost(acao: string, corpo: Record<string, any> = {}) {
    return apiJson(`${BARRA_API}?action=${encodeURIComponent(acao)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
    });
}

/** Envia um arquivo ao R2: pede o link assinado e faz o PUT direto. Devolve a chave. */
export async function enviarArquivo(arquivo: Blob, mime: string, finalidade: "arquivo" | "miniatura" = "arquivo"): Promise<string> {
    const r = await msgPost("upload_url", { mime, tamanho_bytes: arquivo.size, finalidade });
    const d = r.dados;
    const put = await fetch(d.url_envio, { method: "PUT", headers: d.cabecalhos, body: arquivo });
    if (!put.ok) throw new Error(`Falha ao enviar o arquivo (${put.status}).`);
    return d.chave as string;
}

export function novoUuid(): string {
    if (typeof crypto !== "undefined" && (crypto as any).randomUUID) return (crypto as any).randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
}
