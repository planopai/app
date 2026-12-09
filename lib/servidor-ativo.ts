/**
 * Servidor que está atendendo o sistema agora: HostGator ou PC 1 (reserva). (09/12/2026)
 *
 * Pergunta ao pai_quem_sou.php, que existe nos dois servidores e responde o próprio nome com uma
 * assinatura (mesma chave do pai_session). Usado para levar a equipe ao login quando o sistema troca de
 * servidor: a sessão do PHP (PHPSESSID) de um servidor não vale no outro.
 * Em qualquer dúvida (sem resposta, assinatura errada, resposta velha) devolve null e ninguém é deslogado.
 */
import crypto from "crypto";

export const COOKIE_SERVIDOR = "pai_servidor";
const URL_QUEM_SOU = "https://api.planoassistencialintegrado.com.br/pai_quem_sou.php";

let guardado: { valor: string; em: number } | null = null;

function assinaturaValida(servidor: string, ts: number, assinatura: string): boolean {
    const segredo = process.env.PAI_SESSION_SECRET;
    if (!segredo) return true; // sem a chave na Vercel não dá para conferir; o nome ainda é validado abaixo
    if (!/^[0-9a-f]{64}$/i.test(assinatura)) return false;
    const esperado = crypto.createHmac("sha256", segredo).update(`pai-quem-sou-v1|${servidor}|${ts}`).digest("hex");
    try {
        return crypto.timingSafeEqual(Buffer.from(esperado, "hex"), Buffer.from(assinatura.toLowerCase(), "hex"));
    } catch {
        return false;
    }
}

/** Nome do servidor ativo, ou null se não for possível saber com segurança. Guarda por até `maxIdadeMs`. */
export async function servidorAtivo(maxIdadeMs = 10_000): Promise<string | null> {
    if (guardado && Date.now() - guardado.em < maxIdadeMs) return guardado.valor;
    const controle = new AbortController();
    const limite = setTimeout(() => controle.abort(), 4000);
    try {
        const r = await fetch(`${URL_QUEM_SOU}?_ts=${Date.now()}`, { cache: "no-store", signal: controle.signal });
        if (!r.ok) return null;
        const j = (await r.json().catch(() => null)) as { servidor?: unknown; ts?: unknown; assinatura?: unknown } | null;
        const servidor = typeof j?.servidor === "string" ? j.servidor.trim() : "";
        const ts = Number(j?.ts);
        const assinatura = typeof j?.assinatura === "string" ? j.assinatura : "";
        if (!/^[A-Za-z0-9._-]{1,80}$/.test(servidor)) return null;
        if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return null;
        if (!assinaturaValida(servidor, ts, assinatura)) return null;
        guardado = { valor: servidor, em: Date.now() };
        return servidor;
    } catch {
        return null;
    } finally {
        clearTimeout(limite);
    }
}
