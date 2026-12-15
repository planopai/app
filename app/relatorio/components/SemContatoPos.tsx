"use client";

/**
 * Pós-atendimento: registrar que não conseguiu falar com a família (15/12/2026, avaliação 2027).
 * Cada tentativa fica em aval_pos_contato pelo rh_avaliacao_01.php (pos_contato / pos_sem_contato). A tentativa vira
 * pendência para quem abriu o atendimento (Meus indicadores) e conta na qualidade do preenchimento dele.
 */

import React, { useCallback, useEffect, useState } from "react";

const URL_API = "https://api.planoassistencialintegrado.com.br/rh_avaliacao_01.php";

type Tentativa = { id: number; motivo: string; observacao: string | null; criado_em: string; usuario: string | null };

export default function SemContatoPos({ atendimentoId }: { atendimentoId: string }) {
    const [tentativas, setTentativas] = useState<Tentativa[]>([]);
    const [motivos, setMotivos] = useState<Record<string, string>>({});
    const [motivo, setMotivo] = useState("");
    const [obs, setObs] = useState("");
    const [aberto, setAberto] = useState(false);
    const [salvando, setSalvando] = useState(false);
    const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

    const carregar = useCallback(async () => {
        if (!atendimentoId) return;
        try {
            const r = await fetch(`${URL_API}?action=pos_contato&atendimento_id=${encodeURIComponent(atendimentoId)}&_=${Date.now()}`, { cache: "no-store", credentials: "include" });
            const j = await r.json();
            if (!j?.erro && j?.dados) {
                setTentativas(Array.isArray(j.dados.tentativas) ? j.dados.tentativas : []);
                setMotivos(j.dados.motivos || {});
            }
        } catch {
            /* sem a lista */
        }
    }, [atendimentoId]);

    useEffect(() => {
        void carregar();
    }, [carregar]);

    async function registrar() {
        if (!motivo) return setMsg({ ok: false, texto: "Escolha o motivo." });
        if (motivo === "outro" && !obs.trim()) return setMsg({ ok: false, texto: "Descreva o motivo." });
        setSalvando(true);
        setMsg(null);
        try {
            const r = await fetch(`${URL_API}?action=pos_sem_contato`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ atendimento_id: Number(atendimentoId), motivo, observacao: obs.trim() }),
            });
            const j = await r.json().catch(() => null);
            if (!j || j.erro) throw new Error(j?.msg || "Não foi possível registrar.");
            setMsg({ ok: true, texto: j.msg });
            setMotivo("");
            setObs("");
            setAberto(false);
            await carregar();
        } catch (e: any) {
            setMsg({ ok: false, texto: e?.message || "Não foi possível registrar." });
        } finally {
            setSalvando(false);
        }
    }

    const dataHora = (s: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)} às ${s.slice(11, 16)}` : "");

    return (
        <div className="mb-4 rounded-xl border border-[#E3E8F0] p-3 text-sm dark:border-white/[0.12]">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#313C55] dark:text-white">Não conseguiu falar com a família?</span>
                {!aberto ? (
                    <button
                        type="button"
                        onClick={() => setAberto(true)}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#C9D1DE] px-3 font-semibold text-[#313C55] hover:bg-[#EEF2F7] dark:border-white/25 dark:text-white dark:hover:bg-white/10"
                    >
                        Registrar tentativa sem contato
                    </button>
                ) : null}
            </div>
            {aberto ? (
                <div className="mt-3 flex flex-col gap-2">
                    <select
                        value={motivo}
                        onChange={(e) => setMotivo(e.target.value)}
                        className="h-12 w-full rounded-xl border-0 bg-[#F1F4F8] px-3 text-[16px] text-[#313C55] outline-none focus:ring-2 focus:ring-[#3D6A99]/30 dark:bg-[#1C2334] dark:text-white"
                    >
                        <option value="">Motivo</option>
                        {Object.entries(motivos).map(([k, v]) => (
                            <option key={k} value={k}>
                                {v}
                            </option>
                        ))}
                    </select>
                    <input
                        value={obs}
                        onChange={(e) => setObs(e.target.value)}
                        maxLength={255}
                        placeholder="Observação (opcional)"
                        className="h-12 w-full rounded-xl border-0 bg-[#F1F4F8] px-3 text-[16px] text-[#313C55] outline-none focus:ring-2 focus:ring-[#3D6A99]/30 dark:bg-[#1C2334] dark:text-white"
                    />
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setAberto(false)}
                            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-[#C9D1DE] px-3 font-semibold dark:border-white/25 sm:flex-none"
                        >
                            Voltar
                        </button>
                        <button
                            type="button"
                            disabled={salvando}
                            onClick={() => void registrar()}
                            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-[#313C55] px-4 font-semibold text-white hover:bg-[#232B40] disabled:opacity-50 dark:bg-[#F2CB3F] dark:text-[#313C55] sm:flex-none"
                        >
                            {salvando ? "Registrando..." : "Registrar"}
                        </button>
                    </div>
                </div>
            ) : null}
            {msg ? <p className={`mt-2 ${msg.ok ? "text-[#3F5A0A] dark:text-[#CFE38A]" : "text-[#B42318] dark:text-[#FF9C92]"}`}>{msg.texto}</p> : null}
            {tentativas.length ? (
                <ul className="mt-2 space-y-1 text-[13px] text-[#5B6478] dark:text-[#AEB9CF]">
                    {tentativas.map((t) => (
                        <li key={t.id}>
                            {dataHora(t.criado_em)} · {motivos[t.motivo] || t.motivo}
                            {t.observacao ? ` · ${t.observacao}` : ""}
                            {t.usuario ? ` · ${t.usuario}` : ""}
                        </li>
                    ))}
                </ul>
            ) : null}
        </div>
    );
}
