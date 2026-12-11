"use client";

/**
 * Ar Condicionados (/ar-condicionado) — mini-mapa do Memorial + lista de ares (modelo bom no celular).
 * O mapinha no topo orienta a posição; a lista liga/desliga e ajusta a temperatura.
 * Ar 02 ainda não existe: aparece como "Em breve".
 *
 * O app não fala com os controles: chama o ar.php (api.planoassistencialintegrado.com.br/ar.php),
 * que loga na nuvem da Positivo e manda o infravermelho. O status é o ÚLTIMO comando enviado por aqui
 * (infravermelho é de mão única: não dá para ler o estado real do aparelho).
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconLoader2, IconMinus, IconPlus, IconRefresh } from "@tabler/icons-react";

const API = "https://api.planoassistencialintegrado.com.br/ar.php";
const MIN_T = 16;
const MAX_T = 30;

type Ar = { nome: string; ligado: boolean | null; temp: number | null };

/** Posição de cada ar no mini-mapa (cantos do Memorial). */
const CANTO: Record<string, React.CSSProperties> = {
    "Ar 04": { top: 14, left: 16 },
    "Ar 01": { top: 14, right: 16 },
    "Ar 03": { bottom: 14, left: 16 },
    "Ar 02": { bottom: 14, right: 16 },
};
const ORDEM = ["Ar 04", "Ar 01", "Ar 03", "Ar 02"];

async function chamar(params: Record<string, string>): Promise<any> {
    const q = new URLSearchParams(params).toString();
    const res = await fetch(`${API}?${q}`, { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.ok === false) throw new Error(json?.erro || `Falha (${res.status}).`);
    return json;
}

export default function Page() {
    const [ares, setAres] = useState<Ar[]>([]);
    const [carregando, setCarregando] = useState(true);
    const [ocupado, setOcupado] = useState<string | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const montado = useRef(true);

    const carregar = useCallback(async () => {
        try {
            const j = await chamar({ acao: "listar" });
            if (montado.current) setAres(j.ares || []);
        } catch (e: any) {
            if (montado.current) setErro(e.message || "Não foi possível carregar.");
        } finally {
            if (montado.current) setCarregando(false);
        }
    }, []);

    useEffect(() => {
        montado.current = true;
        carregar();
        return () => {
            montado.current = false;
        };
    }, [carregar]);

    async function enviar(nome: string, params: Record<string, string>) {
        setOcupado(nome);
        setErro(null);
        try {
            const j = await chamar({ ...params, ar: nome });
            setAres((prev) => prev.map((a) => (a.nome === nome ? { ...a, ligado: j.ligado, temp: j.temp } : a)));
        } catch (e: any) {
            setErro(e.message || "Não foi possível enviar o comando.");
        } finally {
            if (montado.current) setOcupado(null);
        }
    }

    const porNome = (n: string) => ares.find((a) => a.nome === n);

    function toggle(a: Ar) {
        if (a.ligado) enviar(a.nome, { acao: "desligar" });
        else enviar(a.nome, { acao: "ligar", temp: String(a.temp || 23) });
    }
    function ajustarTemp(a: Ar, delta: number) {
        const atual = a.temp || 23;
        const nova = Math.min(MAX_T, Math.max(MIN_T, atual + delta));
        if (nova === atual) return;
        enviar(a.nome, { acao: "temp", temp: String(nova) });
    }

    return (
        <div className="mx-auto w-full max-w-[560px] px-4 py-6">
            {/* Cabeçalho */}
            <div className="mb-4 flex items-center gap-3">
                <span className="inline-block size-[10px] rounded-full bg-[#2fe3c6] shadow-[0_0_8px_#2fe3c6]" />
                <div className="min-w-0">
                    <h1 className="text-[20px] font-extrabold leading-tight text-[#313C55] dark:text-white">Ar Condicionados</h1>
                    <p className="text-[13px] text-[#6B7482] dark:text-white/60">Toque num ar para ligar ou desligar.</p>
                </div>
                <button
                    onClick={carregar}
                    className="ml-auto inline-flex size-10 items-center justify-center rounded-xl border border-[#C9D1DE] text-[#5B6478] hover:bg-[#EEF2F7] dark:border-white/20 dark:text-white dark:hover:bg-white/10"
                    aria-label="Atualizar"
                    title="Atualizar"
                >
                    <IconRefresh size={18} />
                </button>
            </div>

            {erro && (
                <div className="mb-4 rounded-xl border border-[#F1B5AE] bg-[#FDECEA] px-4 py-3 text-[14px] text-[#B42318]">{erro}</div>
            )}

            {/* Painel escuro: mini-mapa + lista */}
            <div
                className="rounded-2xl border-[1.5px] border-[#27e0d6] p-3"
                style={{ background: "#0c1a30", boxShadow: "0 0 18px rgba(39,224,214,.12) inset" }}
            >
                {/* Legenda */}
                <div className="mb-2 flex flex-wrap gap-4 px-1 text-[12px] text-[#7d93b8]">
                    <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-[#2fe3a0]" /> ligado</span>
                    <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-[#44557a]" /> desligado</span>
                    <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full border border-dashed border-[#6b7fa6]" /> em breve</span>
                </div>

                {/* Mini-mapa */}
                <div
                    className="relative mb-3 h-[132px] rounded-xl border-[1.5px] border-[#27e0d6]"
                    style={{
                        background:
                            "repeating-linear-gradient(0deg,transparent,transparent 26px,#10203a 26px,#10203a 27px),repeating-linear-gradient(90deg,transparent,transparent 26px,#10203a 26px,#10203a 27px),#0c1a30",
                    }}
                >
                    <div className="absolute left-1/2 top-1.5 -translate-x-1/2 text-[9px] uppercase tracking-[.14em] text-[#8fb4c9]">Entrada</div>
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[8px] uppercase tracking-[.1em] text-[#5a7089]">Memorial</div>
                    <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[8px] uppercase tracking-[.1em] text-[#5a7089]">Salas 03 · 02 · 01</div>
                    {ORDEM.map((nome) => {
                        const a = porNome(nome);
                        const soon = !a;
                        const on = !!a?.ligado;
                        const cor = soon ? "#6b7fa6" : on ? "#2fe3a0" : "#44557a";
                        const num = nome.replace(/\D/g, "");
                        return (
                            <div key={nome} className="absolute flex flex-col items-center" style={CANTO[nome]}>
                                <span
                                    className="size-[18px] rounded-full"
                                    style={{ background: soon ? "transparent" : on ? "#0f2e2a" : "#0e2039", border: `2px ${soon ? "dashed" : "solid"} ${cor}`, boxShadow: on ? `0 0 8px ${cor}` : "none" }}
                                />
                                <span className="mt-0.5 text-[9px] font-bold" style={{ color: cor }}>{num}</span>
                            </div>
                        );
                    })}
                </div>

                {/* Lista */}
                {carregando ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-[#8fb4c9]">
                        <IconLoader2 size={18} className="animate-spin" /> Carregando…
                    </div>
                ) : (
                    <div className="space-y-2">
                        {ORDEM.map((nome) => {
                            const a = porNome(nome);
                            const soon = !a;
                            const busy = ocupado === nome;
                            const on = !!a?.ligado;
                            const temp = a?.temp || 23;
                            const cor = soon ? "#6b7fa6" : on ? "#2fe3a0" : "#44557a";
                            return (
                                <div
                                    key={nome}
                                    className="rounded-xl p-3"
                                    style={{ background: on ? "#0f2e2a" : "#0e2039", border: `1px solid ${on ? "#2fe3a0" : soon ? "#33415f" : "#2a3a57"}` }}
                                >
                                    <div className="flex items-center gap-2.5">
                                        <span className="inline-block size-[11px] shrink-0 rounded-full" style={{ background: soon ? "transparent" : cor, border: soon ? `1.5px dashed ${cor}` : "none", boxShadow: on ? `0 0 7px ${cor}` : "none" }} />
                                        <div className="min-w-0">
                                            <div className="text-[15px] font-extrabold text-[#e4edff]">{nome}</div>
                                            <div className="text-[11px] font-bold" style={{ color: soon ? "#8aa0c4" : on ? "#8ff5d2" : "#9db2d6" }}>
                                                {soon ? "Em breve" : busy ? "enviando…" : on ? `Ligado${temp ? ` · ${temp}°C` : ""}` : "Desligado"}
                                            </div>
                                        </div>

                                        {/* Chave liga/desliga */}
                                        {!soon && (
                                            <button
                                                onClick={() => a && toggle(a)}
                                                disabled={busy}
                                                role="switch"
                                                aria-checked={on}
                                                aria-label={on ? `Desligar ${nome}` : `Ligar ${nome}`}
                                                className="ml-auto inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full p-[3px] transition disabled:opacity-50"
                                                style={{ background: on ? "#2fe3a0" : "#334063", justifyContent: on ? "flex-end" : "flex-start" }}
                                            >
                                                {busy ? (
                                                    <IconLoader2 size={18} className="animate-spin text-white" />
                                                ) : (
                                                    <span className="size-[20px] rounded-full" style={{ background: on ? "#06281f" : "#aab6d0" }} />
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    {/* Temperatura (só ligado) */}
                                    {on && !soon && (
                                        <div className="mt-2.5 flex items-center justify-between rounded-lg bg-[#0a2420] px-2 py-1.5">
                                            <span className="text-[11px] font-bold text-[#6fae99]">Temperatura</span>
                                            <div className="flex items-center gap-3">
                                                <button onClick={() => a && ajustarTemp(a, -1)} disabled={busy || temp <= MIN_T} className="flex size-8 items-center justify-center rounded-md bg-[#123c36] text-[#8ff5d2] disabled:opacity-40" aria-label="Diminuir">
                                                    <IconMinus size={16} />
                                                </button>
                                                <span className="min-w-[46px] text-center text-[16px] font-extrabold text-[#bff7e4]">{temp}°C</span>
                                                <button onClick={() => a && ajustarTemp(a, +1)} disabled={busy || temp >= MAX_T} className="flex size-8 items-center justify-center rounded-md bg-[#123c36] text-[#8ff5d2] disabled:opacity-40" aria-label="Aumentar">
                                                    <IconPlus size={16} />
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
