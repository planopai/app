/**
 * lib/reserva/reserva.ts — Contingência SÓ LEITURA (07/12/2026)
 *
 * O Supabase é uma cópia da HostGator (app/api/sync/hostgator, a cada poucos minutos). Quando o app está em
 * "modo reserva", algumas telas leem desta cópia em vez da HostGator. Nada é gravado no Supabase por aqui.
 *
 * Por enquanto o modo reserva só liga com o interruptor de teste (cookie pai_reserva_simular=1, ligado em
 * /api/reserva/simular?ligar=1) ou com PAI_RESERVA_ATIVA=1 na Vercel (troca automática, ainda desligada).
 */
import { NextRequest, NextResponse } from "next/server";
import { validarPaiSession, type SessaoPai } from "@/lib/pai-session";

export const COOKIE_SIMULAR = "pai_reserva_simular";

/** Sessão assinada válida (qualquer modo). Sem ela → 401. */
export function exigirSessao(req: NextRequest): SessaoPai | NextResponse {
    const sessao = validarPaiSession(req.cookies.get("pai_session")?.value);
    if (!sessao) {
        return NextResponse.json({ erro: true, msg: "Sessão expirada. Faça login novamente.", need_login: 1 }, { status: 401 });
    }
    return sessao;
}

/** Deixa os valores no mesmo formato que o PHP (MySQL) devolve: datas com espaço, booleanos como 0/1. */
export function comoMysql<T extends Record<string, any>>(linha: T): Record<string, any> {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(linha)) {
        if (typeof v === "boolean") {
            out[k] = v ? 1 : 0;
        } else if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(v)) {
            out[k] = v.slice(0, 19).replace("T", " ");
        } else {
            out[k] = v;
        }
    }
    return out;
}

export function semCache(res: NextResponse): NextResponse {
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-PAI-Reserva", "1");
    return res;
}
