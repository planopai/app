/**
 * O sistema trocou de servidor desde o login? (09/12/2026)
 * Chamado a cada 20 s pelo VigiaServidor. Se o servidor do login (cookie pai_servidor) for diferente do
 * servidor ativo, responde mudou=true e atualiza o cookie (15/12/2026: sem logout; a sessão é recriada pelo login assinado).
 * Logins feitos antes desta versão (sem o cookie) só passam a ser acompanhados: ninguém é deslogado por isso.
 */
import { NextRequest, NextResponse } from "next/server";
import { COOKIE_SERVIDOR, servidorAtivo } from "@/lib/servidor-ativo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
    const logado = req.cookies.get("pai_auth")?.value === "1";
    const doLogin = req.cookies.get(COOKIE_SERVIDOR)?.value || "";
    const atual = logado ? await servidorAtivo() : null;

    const mudou = Boolean(logado && atual && doLogin && doLogin !== atual);
    const res = NextResponse.json({ ok: true, mudou, atual });
    res.headers.set("Cache-Control", "no-store");

    // 15/12/2026: também atualiza quando o servidor mudou (a sessão é recriada pelo login assinado; ninguém sai)
    if (logado && atual && doLogin !== atual) {
        res.cookies.set(COOKIE_SERVIDOR, atual, {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/",
            domain: ".planoassistencialintegrado.com.br",
            maxAge: 60 * 60 * 24,
        });
    }
    return res;
}
