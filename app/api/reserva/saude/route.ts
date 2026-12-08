/**
 * O servidor principal (HostGator) está respondendo? (08/12/2026)
 * Usado pela faixa do modo reserva para avisar "o servidor principal voltou".
 * Consulta leve: sem login, o PHP só responde "precisa de login" (401). Qualquer resposta < 500 em até 5 s = no ar.
 */
import { NextRequest, NextResponse } from "next/server";
import { exigirSessao, semCache } from "@/lib/reserva/reserva";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
    const sessao = exigirSessao(req);
    if (sessao instanceof NextResponse) return sessao;

    const controle = new AbortController();
    const limite = setTimeout(() => controle.abort(), 5000);
    let noAr = false;
    try {
        const r = await fetch("https://api.planoassistencialintegrado.com.br/informativo.php?me=1", {
            cache: "no-store",
            signal: controle.signal,
        });
        noAr = r.status < 500 && r.status !== 429;
    } catch {
        noAr = false;
    } finally {
        clearTimeout(limite);
    }
    return semCache(NextResponse.json({ erro: false, principal_no_ar: noAr }));
}
