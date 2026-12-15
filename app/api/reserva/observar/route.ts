/**
 * Observador da Vercel: "daqui de São Paulo, a HostGator está no ar?" (15/12/2026)
 *
 * Chamado pelo vigia do PC 1 só quando ele suspeita de queda. Consulta o termômetro pai_saude.php pelo endereço
 * origem.planoassistencialintegrado.com.br, que vai sempre direto à HostGator (sem Cloudflare, nunca ao PC).
 *
 * Resposta (estado):
 *   'ok'             PHP e banco respondendo (resposta assinada pela HostGator).
 *   'sobrecarregada' 429 (pedidos demais): está viva. NUNCA conta como queda.
 *   'falha'          sem resposta, erro de conexão, 5xx ou banco fora, nas 2 tentativas.
 *
 * Só responde a quem envia o cabeçalho X-PAI-Reserva-Key (derivado da PAI_SESSION_SECRET, que o PC também tem).
 */
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const URL_SAUDE = "https://origem.planoassistencialintegrado.com.br/pai_saude.php";

type Tentativa = { http: number | null; ms: number; motivo: string };

function chaveEsperada(segredo: string): string {
    return crypto.createHmac("sha256", segredo).update("pai-reserva-observador-v1").digest("hex");
}

function iguais(a: string, b: string): boolean {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function assinaturaSaude(segredo: string, servidor: string, ts: number, db: boolean): string {
    const k = crypto.createHmac("sha256", segredo).update("pai-saude-v1").digest("hex");
    return crypto.createHmac("sha256", k).update(`${servidor}|${ts}|${db ? "1" : "0"}`).digest("hex");
}

async function consultar(segredo: string): Promise<{ estado: "ok" | "sobrecarregada" | "falha"; t: Tentativa }> {
    const inicio = Date.now();
    const controle = new AbortController();
    const limite = setTimeout(() => controle.abort(), 5000);
    try {
        const r = await fetch(`${URL_SAUDE}?_ts=${Date.now()}`, { cache: "no-store", signal: controle.signal });
        const ms = Date.now() - inicio;
        if (r.status === 429) return { estado: "sobrecarregada", t: { http: 429, ms, motivo: "pedidos demais (viva)" } };
        const j = (await r.json().catch(() => null)) as
            | { ok?: unknown; db?: unknown; servidor?: unknown; ts?: unknown; assinatura?: unknown }
            | null;
        if (!j) return { estado: "falha", t: { http: r.status, ms, motivo: "resposta sem JSON" } };
        const servidor = typeof j.servidor === "string" ? j.servidor : "";
        const ts = Number(j.ts);
        const db = j.db === true;
        if (!/hostgator/i.test(servidor)) return { estado: "falha", t: { http: r.status, ms, motivo: `respondeu outro servidor: ${servidor.slice(0, 40)}` } };
        if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return { estado: "falha", t: { http: r.status, ms, motivo: "resposta velha" } };
        const assinatura = typeof j.assinatura === "string" ? j.assinatura : "";
        if (assinatura && !iguais(assinaturaSaude(segredo, servidor, ts, db), assinatura.toLowerCase())) {
            return { estado: "falha", t: { http: r.status, ms, motivo: "assinatura invalida" } };
        }
        if (r.status === 200 && j.ok === true && db) return { estado: "ok", t: { http: 200, ms, motivo: "ok" } };
        return { estado: "falha", t: { http: r.status, ms, motivo: db ? `http ${r.status}` : "banco fora" } };
    } catch (e) {
        const ms = Date.now() - inicio;
        const motivo = (e as Error)?.name === "AbortError" ? "sem resposta em 5 s" : "erro de conexao";
        return { estado: "falha", t: { http: null, ms, motivo } };
    } finally {
        clearTimeout(limite);
    }
}

export async function GET(req: NextRequest) {
    const segredo = process.env.PAI_SESSION_SECRET || "";
    const recebida = req.headers.get("x-pai-reserva-key") || "";
    if (segredo.length < 16 || !iguais(chaveEsperada(segredo), recebida)) {
        return NextResponse.json({ erro: true }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    const tentativas: Tentativa[] = [];
    let estado: "ok" | "sobrecarregada" | "falha" = "falha";
    for (let i = 0; i < 2; i++) {
        const r = await consultar(segredo);
        tentativas.push(r.t);
        estado = r.estado;
        if (estado !== "falha") break;
        if (i === 0) await new Promise((ok) => setTimeout(ok, 3000));
    }

    return NextResponse.json(
        { observador: "vercel", regiao: process.env.VERCEL_REGION || null, estado, tentativas, em: new Date().toISOString() },
        { headers: { "Cache-Control": "no-store" } },
    );
}
