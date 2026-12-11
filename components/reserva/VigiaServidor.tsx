"use client";

import { useEffect, useState } from "react";

/**
 * Vigia da troca de servidor (09/12/2026).
 * Quando o sistema passa da HostGator para o PC reserva (ou volta), a sessão do PHP não vale no outro
 * servidor e as telas davam erro de carregamento. Este vigia percebe a troca e leva a pessoa ao login.
 * Para não deslogar ninguém por um engano de um instante, a troca precisa ser vista 2 vezes seguidas.
 */
export default function VigiaServidor() {
  const [aviso, setAviso] = useState(false);

  useEffect(() => {
    if (location.pathname.startsWith("/login")) return;
    let parado = false;
    let suspeitas = 0;
    let rechecagem: ReturnType<typeof setTimeout> | null = null;

    const conferir = async () => {
      if (parado || document.visibilityState === "hidden" || navigator.onLine === false) return;
      if (location.pathname.startsWith("/login")) return;
      try {
        const r = await fetch(`/api/auth/servidor?_ts=${Date.now()}`, { cache: "no-store", credentials: "same-origin" });
        const j = await r.json().catch(() => null);
        if (j?.mudou === true) {
          suspeitas += 1;
          if (suspeitas < 2) {
            if (rechecagem) clearTimeout(rechecagem);
            rechecagem = setTimeout(() => void conferir(), 5000);
            return;
          }
          parado = true;
          setAviso(true);
          try {
            await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
          } catch { /* segue para o login mesmo assim */ }
          setTimeout(() => {
            location.href = "/login?motivo=troca";
          }, 3000);
        } else {
          suspeitas = 0;
        }
      } catch { /* sem resposta: não faz nada */ }
    };

    const aoVoltar = () => void conferir();
    // 11/12/2026 (lentidão): 20 s → 60 s. A troca de servidor é rara; voltar à aba também confere na hora.
    const intervalo = setInterval(conferir, 60000);
    window.addEventListener("focus", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    void conferir();
    return () => {
      parado = true;
      clearInterval(intervalo);
      if (rechecagem) clearTimeout(rechecagem);
      window.removeEventListener("focus", aoVoltar);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, []);

  if (!aviso) return null;
  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      style={{
        position: "fixed", inset: 0, zIndex: 2147483646, background: "rgba(49,60,85,0.96)", color: "#fff",
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
        padding: 24, textAlign: "center",
      }}
    >
      <p style={{ fontSize: 20, fontWeight: 800, margin: "0 0 10px" }}>O sistema trocou de servidor</p>
      <p style={{ fontSize: 15, maxWidth: 360, lineHeight: 1.45, margin: 0 }}>
        Para continuar funcionando sem parar, o PAI passou para outro servidor. Você será levado ao login:
        entre novamente com o seu usuário e senha.
      </p>
    </div>
  );
}
