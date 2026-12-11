"use client";

/**
 * Ar Condicionados (/ar-condicionado) — mini-mapa do Memorial + lista de ares.
 * Segue o tema do app: claro (fundo branco, contornos escuros) e escuro (visual neon).
 * O mapinha orienta a posição; a lista liga/desliga e ajusta a temperatura. Ar 02 = "Em breve".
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

const CANTO: Record<string, React.CSSProperties> = {
    "Ar 04": { top: 14, left: 16 },
    "Ar 01": { top: 14, right: 16 },
    "Ar 03": { bottom: 14, left: 16 },
    "Ar 02": { bottom: 14, right: 16 },
};
const ORDEM = ["Ar 04", "Ar 01", "Ar 03", "Ar 02"];

const GRID = "repeating-linear-gradient(0deg,transparent,transparent 26px,rgba(120,140,170,.14) 26px,rgba(120,140,170,.14) 27px),repeating-linear-gradient(90deg,transparent,transparent 26px,rgba(120,140,170,.14) 26px,rgba(120,140,170,.14) 27px)";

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

    // classes por estado (claro / escuro)
    const dotCls = (on: boolean, soon: boolean) =>
        soon
            ? "border border-dashed border-[#9AA3B2] dark:border-[#6b7fa6]"
            : on
              ? "bg-[#3FBF7F] dark:bg-[#2fe3a0] shadow-[0_0_7px_#3FBF7F] dark:shadow-[0_0_7px_#2fe3a0]"
              : "bg-[#A3ACBD] dark:bg-[#44557a]";
    const sttCls = (on: boolean, soon: boolean) =>
        soon ? "text-[#9AA3B2] dark:text-[#8aa0c4]" : on ? "text-[#2E8B5B] dark:text-[#8ff5d2]" : "text-[#5B6478] dark:text-[#9db2d6]";
    const cardCls = (on: boolean, soon: boolean) =>
        on
            ? "bg-[#EAF7F0] border-[#9FD9BE] dark:bg-[#0f2e2a] dark:border-[#2fe3a0]"
            : soon
              ? "bg-white border-dashed border-[#CBD3E0] dark:bg-[#0e2039] dark:border-[#33415f]"
              : "bg-white border-[#E6E9F0] dark:bg-[#0e2039] dark:border-[#2a3a57]";

    return (
        <div className="mx-auto w-full max-w-[560px] px-4 py-6">
            {/* Cabeçalho */}
            <div className="mb-4 flex items-center gap-3">
                <span className="inline-block size-[10px] rounded-full bg-[#3FBF7F] shadow-[0_0_8px_#3FBF7F] dark:bg-[#2fe3c6] dark:shadow-[0_0_8px_#2fe3c6]" />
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

            {erro && <div className="mb-4 rounded-xl border border-[#F1B5AE] bg-[#FDECEA] px-4 py-3 text-[14px] text-[#B42318]">{erro}</div>}

            {/* Painel: mini-mapa + lista */}
            <div className="rounded-2xl border bg-white p-3 border-[#D4DAE4] dark:border-[#27e0d6] dark:bg-[#0c1a30] dark:shadow-[0_0_18px_rgba(39,224,214,.12)_inset]">
                {/* Legenda */}
                <div className="mb-2 flex flex-wrap gap-4 px-1 text-[12px] text-[#6B7482] dark:text-[#7d93b8]">
                    <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-[#3FBF7F] dark:bg-[#2fe3a0]" /> ligado</span>
                    <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-[#A3ACBD] dark:bg-[#44557a]" /> desligado</span>
                    <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full border border-dashed border-[#9AA3B2] dark:border-[#6b7fa6]" /> em breve</span>
                </div>

                {/* Mini-mapa */}
                <div className="relative mb-3 h-[132px] rounded-xl border bg-white border-[#313C55]/60 dark:border-[#27e0d6] dark:bg-[#0c1a30]" style={{ backgroundImage: GRID }}>
                    <div className="absolute left-1/2 top-1.5 -translate-x-1/2 text-[9px] uppercase tracking-[.14em] text-[#6B7482] dark:text-[#8fb4c9]">Entrada</div>
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[8px] uppercase tracking-[.1em] text-[#9AA3B2] dark:text-[#5a7089]">Memorial</div>
                    <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[8px] uppercase tracking-[.1em] text-[#9AA3B2] dark:text-[#5a7089]">Salas 03 · 02 · 01</div>
                    {ORDEM.map((nome) => {
                        const a = porNome(nome);
                        const soon = !a;
                        const on = !!a?.ligado;
                        const num = nome.replace(/\D/g, "");
                        return (
                            <div key={nome} className="absolute flex flex-col items-center" style={CANTO[nome]}>
                                <span className={`size-[18px] rounded-full ${dotCls(on, soon)}`} />
                                <span className={`mt-0.5 text-[9px] font-bold ${sttCls(on, soon)}`}>{num}</span>
                            </div>
                        );
                    })}
                </div>

                {/* Lista */}
                {carregando ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-[#6B7482] dark:text-[#8fb4c9]">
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
                            return (
                                <div key={nome} className={`rounded-xl border p-3 ${cardCls(on, soon)}`}>
                                    <div className="flex items-center gap-2.5">
                                        <span className={`inline-block size-[11px] shrink-0 rounded-full ${dotCls(on, soon)}`} />
                                        <div className="min-w-0">
                                            <div className="text-[15px] font-extrabold text-[#313C55] dark:text-[#e4edff]">{nome}</div>
                                            <div className={`text-[11px] font-bold ${sttCls(on, soon)}`}>
                                                {soon ? "Em breve" : busy ? "enviando…" : on ? `Ligado${temp ? ` · ${temp}°C` : ""}` : "Desligado"}
                                            </div>
                                        </div>
                                        {!soon && (
                                            <button
                                                onClick={() => a && toggle(a)}
                                                disabled={busy}
                                                role="switch"
                                                aria-checked={on}
                                                aria-label={on ? `Desligar ${nome}` : `Ligar ${nome}`}
                                                className={`ml-auto inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full p-[3px] transition disabled:opacity-50 ${on ? "justify-end bg-[#3FBF7F] dark:bg-[#2fe3a0]" : "justify-start bg-[#C9D1DE] dark:bg-[#334063]"}`}
                                            >
                                                {busy ? (
                                                    <IconLoader2 size={18} className="animate-spin text-white" />
                                                ) : (
                                                    <span className={`size-[20px] rounded-full ${on ? "bg-white dark:bg-[#06281f]" : "bg-white dark:bg-[#aab6d0]"}`} />
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    {on && !soon && (
                                        <div className="mt-2.5 flex items-center justify-between rounded-lg bg-[#EFF4F2] px-2 py-1.5 dark:bg-[#0a2420]">
                                            <span className="text-[11px] font-bold text-[#5B6478] dark:text-[#6fae99]">Temperatura</span>
                                            <div className="flex items-center gap-3">
                                                <button onClick={() => a && ajustarTemp(a, -1)} disabled={busy || temp <= MIN_T} className="flex size-8 items-center justify-center rounded-md bg-[#E3EAE7] text-[#2E8B5B] disabled:opacity-40 dark:bg-[#123c36] dark:text-[#8ff5d2]" aria-label="Diminuir">
                                                    <IconMinus size={16} />
                                                </button>
                                                <span className="min-w-[46px] text-center text-[16px] font-extrabold text-[#1F7A52] dark:text-[#bff7e4]">{temp}°C</span>
                                                <button onClick={() => a && ajustarTemp(a, +1)} disabled={busy || temp >= MAX_T} className="flex size-8 items-center justify-center rounded-md bg-[#E3EAE7] text-[#2E8B5B] disabled:opacity-40 dark:bg-[#123c36] dark:text-[#8ff5d2]" aria-label="Aumentar">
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
