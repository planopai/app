/** Histórico das fases de um atendimento em modo reserva (07/12/2026): como historico_sepultamentos.php?log=1&id=. */
import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase-server";
import { comoMysql, exigirSessao, semCache } from "@/lib/reserva/reserva";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
    const sessao = exigirSessao(req);
    if (sessao instanceof NextResponse) return sessao;

    const id = Number(req.nextUrl.searchParams.get("id") || 0);
    if (!Number.isInteger(id) || id <= 0) {
        return semCache(NextResponse.json({ erro: true, msg: "Atendimento inválido." }, { status: 400 }));
    }

    const { data, error } = await supabase
        .schema("pai")
        .from("historico_sepultamentos")
        .select("*")
        .eq("sepultamento_id", id)
        .order("datahora", { ascending: true })
        .limit(500);

    if (error) {
        return semCache(NextResponse.json({ erro: true, msg: "Reserva indisponível: " + error.message }, { status: 503 }));
    }
    return semCache(NextResponse.json((data ?? []).map(comoMysql)));
}
