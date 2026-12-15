"use client";

import { useEffect } from "react";

/**
 * Vigia da troca de servidor.
 * 09/12/2026: quando o sistema passava da HostGator para o PC reserva (ou voltava), a sessão do PHP não valia no
 * outro servidor; este vigia levava a pessoa ao login.
 * 15/12/2026: os dois servidores agora recriam a sessão a partir do login assinado (pai_session), então ninguém
 * precisa entrar de novo. O vigia só confere a troca, deixa o cookie do servidor atualizado (feito pela rota
 * /api/auth/servidor) e avisa as telas com o evento "pai:servidor-trocou", para quem quiser recarregar os dados.
 * Sem tela de aviso e sem logout.
 */
export default function VigiaServidor() {
  useEffect(() => {
    if (location.pathname.startsWith("/login")) return;
    let parado = false;

    const conferir = async () => {
      if (parado || document.visibilityState === "hidden" || navigator.onLine === false) return;
      if (location.pathname.startsWith("/login")) return;
      try {
        const r = await fetch(`/api/auth/servidor?_ts=${Date.now()}`, { cache: "no-store", credentials: "same-origin" });
        const j = await r.json().catch(() => null);
        if (j?.mudou === true) {
          window.dispatchEvent(new CustomEvent("pai:servidor-trocou", { detail: { atual: j.atual ?? null } }));
        }
      } catch { /* sem resposta: não faz nada */ }
    };

    const aoVoltar = () => void conferir();
    // 14/12/2026 (lentidão): a cada 60 s (era 20 s). Voltar à aba também confere na hora.
    const intervalo = setInterval(conferir, 60000);
    window.addEventListener("focus", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    void conferir();
    return () => {
      parado = true;
      clearInterval(intervalo);
      window.removeEventListener("focus", aoVoltar);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, []);

  return null;
}
