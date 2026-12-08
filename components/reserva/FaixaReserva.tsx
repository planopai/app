"use client";

import { useEffect, useState } from "react";
import { modoReservaAtivo } from "@/lib/reserva/cliente";

/**
 * Faixa das telas que funcionam com o servidor principal fora do ar. Some fora do modo reserva.
 * 08/12/2026: a cada minuto pergunta se o servidor principal voltou e, se voltou, mostra o botão para voltar.
 */
export default function FaixaReserva() {
  const [ativo, setAtivo] = useState(false);
  const [hora, setHora] = useState<string | null>(null);
  const [voltou, setVoltou] = useState(false);

  useEffect(() => {
    if (!modoReservaAtivo()) return;
    setAtivo(true);
    let cancel = false;
    const carregar = async () => {
      try {
        const r = await fetch(`/api/reserva/status?_ts=${Date.now()}`, { cache: "no-store" });
        const j = await r.json().catch(() => null);
        const em = j?.sincronizado_em ? new Date(j.sincronizado_em) : null;
        if (!cancel && em && !isNaN(em.getTime())) {
          setHora(em.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
        }
      } catch { /* sem hora: mostra só o aviso */ }
      try {
        const r = await fetch(`/api/reserva/saude?_ts=${Date.now()}`, { cache: "no-store" });
        const j = await r.json().catch(() => null);
        if (!cancel) setVoltou(j?.principal_no_ar === true);
      } catch { /* continua em reserva */ }
    };
    void carregar();
    const t = setInterval(carregar, 60000);
    return () => { cancel = true; clearInterval(t); };
  }, []);

  if (!ativo) return null;

  if (voltou) {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#7BC79A] bg-[#E6F6EC] px-4 py-3 text-sm font-semibold text-[#14532D] dark:border-[#2F6B45] dark:bg-[#12301F] dark:text-[#9BE3B5]">
        <span className="flex-1">
          O servidor principal voltou. Entre de novo para usar o app completo — as ações guardadas neste aparelho serão enviadas.
        </span>
        <a href="/api/reserva/simular?ligar=0" className="rounded-lg bg-[#14532D] px-3 py-1.5 text-white dark:bg-[#2F6B45]">
          Voltar ao normal
        </a>
      </div>
    );
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[#F5C451] bg-[#FFF4D6] px-4 py-3 text-sm font-semibold text-[#6B4E00] dark:border-[#8A6A1A] dark:bg-[#3A2E10] dark:text-[#FFD877]">
      <span className="flex-1">
        Servidor principal fora do ar — exibindo dados de reserva{hora ? ` (atualizados às ${hora})` : ""}.
        As ações registradas ficam guardadas neste aparelho e são enviadas quando o servidor voltar.
      </span>
      <a href="/api/reserva/simular?ligar=0" className="underline">Voltar ao normal</a>
    </div>
  );
}
