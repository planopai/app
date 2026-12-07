/**
 * Interruptor de TESTE do modo reserva (07/12/2026). Vale só para o navegador que abrir este endereço.
 *   /api/reserva/simular?ligar=1 → este navegador passa a agir como se a HostGator estivesse fora do ar:
 *                                   o login entra em contingência e o Quadro lê da cópia no Supabase.
 *   /api/reserva/simular?ligar=0 → desliga e pede login normal de novo.
 * Não muda nada para os outros aparelhos nem para a HostGator.
 */
import { NextRequest, NextResponse } from "next/server";
import { COOKIE_SIMULAR } from "@/lib/reserva/reserva";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
    const ligar = req.nextUrl.searchParams.get("ligar") === "1";
    const destino = new URL("/login", req.url);
    destino.searchParams.set("next", "/quadro-acompanhamento");
    const res = NextResponse.redirect(destino);
    res.headers.set("Cache-Control", "no-store");
    const seguro = process.env.NODE_ENV === "production";

    if (ligar) {
        res.cookies.set(COOKIE_SIMULAR, "1", { path: "/", httpOnly: false, sameSite: "lax", secure: seguro, maxAge: 4 * 60 * 60 });
    } else {
        res.cookies.set(COOKIE_SIMULAR, "", { path: "/", maxAge: 0 });
    }
    // Sai do login atual nos dois sentidos: ligado → entra de novo em contingência; desligado → entra normal.
    const dominio = { path: "/", domain: ".planoassistencialintegrado.com.br", maxAge: 0 };
    res.cookies.set("pai_session", "", dominio);
    res.cookies.set("pai_auth", "", dominio);
    return res;
}
