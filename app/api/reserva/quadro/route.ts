/**
 * Quadro em modo reserva (07/12/2026): mesma lista do informativo.php?listar=1&ativos=1, lida da cópia no Supabase.
 * Regra de "em andamento": components/atendimentos/regrasQuadro.ts (a mesma do Quadro e do informativo.php).
 * Só leitura. Não traz homenagens nem o nome do procedimento de tanato (o Quadro funciona sem eles).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase-server";
import { atendimentoDeveFicarNoQuadro } from "@/components/atendimentos/regrasQuadro";
import { comoMysql, exigirSessao, semCache } from "@/lib/reserva/reserva";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
    const sessao = exigirSessao(req);
    if (sessao instanceof NextResponse) return sessao;

    const { data, error } = await supabase
        .schema("pai")
        .from("sepultamentos")
        .select("*")
        .is("cancelado_em", null)
        .or("material_recolhido.is.null,material_recolhido.eq.false")
        .order("id", { ascending: false })
        .limit(1000);

    if (error) {
        return semCache(NextResponse.json({ erro: true, msg: "Reserva indisponível: " + error.message }, { status: 503 }));
    }

    const lista = (data ?? []).filter((r: any) => atendimentoDeveFicarNoQuadro(r)).map(comoMysql);
    return semCache(NextResponse.json(lista));
}
