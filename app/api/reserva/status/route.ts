/** Quando foi a última cópia HostGator → Supabase (para a faixa do modo reserva mostrar "dados de HH:MM"). */
import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase-server";
import { exigirSessao, semCache } from "@/lib/reserva/reserva";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
    const sessao = exigirSessao(req);
    if (sessao instanceof NextResponse) return sessao;

    const { data, error } = await supabase
        .schema("pai")
        .from("sync_state")
        .select("sincronizado_em")
        .eq("tabela", "sepultamentos")
        .maybeSingle();

    if (error) {
        return semCache(NextResponse.json({ erro: true, msg: error.message }, { status: 503 }));
    }
    return semCache(NextResponse.json({ erro: false, sincronizado_em: data?.sincronizado_em ?? null }));
}
