"use client";

/**
 * Ar Condicionados (/ar-condicionado) — mapa da planta do Memorial, estilo futurista.
 * Cada ar é clicável: toca para ligar/desligar; quando ligado, ajusta a temperatura ali mesmo.
 * Ar 02 ainda não existe: aparece desenhado como "Em breve".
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

/** Posição de cada ar na planta. */
const POS: Record<string, React.CSSProperties> = {
    "Ar 04": { top: 66, left: 16 },
    "Ar 03": { top: 244, left: 16 },
    "Ar 01": { top: 66, right: 16 },
    "Ar 02": { top: 244, right: 16 },
};
const ORDEM = ["Ar 04", "Ar 03", "Ar 01", "Ar 02"];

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
    const existe = (n: string) => !!porNome(n);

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
        <div className="mx-auto w-full max-w-[760px] px-4 py-6">
            <div className="mb-4 flex items-center gap-3">
                <span className="inline-block size-[10px] rounded-full bg-[#2fe3c6] shadow-[0_0_8px_#2fe3c6]" />
                <div className="min-w-0">
                    <h1 className="text-[20px] font-extrabold leading-tight text-[#313C55] dark:text-white">Ar Condicionados</h1>
                    <p className="text-[13px] text-[#6B7482] dark:text-white/60">Planta do Memorial — toque num ar para ligar ou desligar.</p>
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
                <div className="mb-4 rounded-xl border border-[#F1B5AE] bg-[#FDECEA] px-4 py-3 text-[14px] text-[#B42318]">
                    {erro}
                </div>
            )}

            {/* Legenda */}
            <div className="mb-3 flex flex-wrap gap-4 px-1 text-[12px] text-[#7d93b8]">
                <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-[#2fe3a0]" /> ligado</span>
                <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-[#44557a]" /> desligado</span>
                <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full border border-dashed border-[#6b7fa6]" /> em breve</span>
            </div>

            {/* Planta */}
            <div
                className="relative h-[460px] rounded-2xl border-[1.5px] border-[#27e0d6]"
                style={{
                    background:
                        "repeating-linear-gradient(0deg,transparent,transparent 33px,#10203a 33px,#10203a 34px),repeating-linear-gradient(90deg,transparent,transparent 33px,#10203a 33px,#10203a 34px),#0c1a30",
                    boxShadow: "0 0 22px rgba(39,224,214,.12) inset",
                }}
            >
                {/* Entrada principal */}
                <div className="absolute left-1/2 top-[-9px] h-4 w-[150px] -translate-x-1/2 rounded bg-[#0b1220] border-[1.5px] border-[#27e0d6]" />
                <div className="absolute left-1/2 top-3 -translate-x-1/2 text-[10px] uppercase tracking-[.14em] text-[#8fb4c9]">Entrada Principal</div>

                {/* Portas laterais */}
                <div className="absolute left-[-8px] bottom-[80px] h-[60px] w-4 rounded bg-[#0b1220] border-[1.5px] border-[#27e0d6]" />
                <div className="absolute right-[-8px] bottom-[80px] h-[60px] w-4 rounded bg-[#0b1220] border-[1.5px] border-[#27e0d6]" />

                {/* Ares */}
                {carregando ? (
                    <div className="absolute inset-0 flex items-center justify-center gap-2 text-[#8fb4c9]">
                        <IconLoader2 size={18} className="animate-spin" /> Carregando…
                    </div>
                ) : (
                    ORDEM.map((nome) => {
                        const a = porNome(nome);
                        const soon = !a; // Ar 02 ainda não existe
                        const busy = ocupado === nome;
                        const on = !!a?.ligado;
                        const temp = a?.temp || 23;
                        const borda = soon ? "1.5px dashed #6b7fa6" : on ? "1.5px solid #2fe3a0" : "1.5px solid #3a4e73";
                        const fundo = on ? "#0f2e2a" : "#0e2039";
                        const dot = soon ? "#6b7fa6" : on ? "#2fe3a0" : "#44557a";
                        return (
                            <div
                                key={nome}
                                className="absolute w-[148px] rounded-xl p-2.5"
                                style={{ ...POS[nome], border: borda, background: fundo, boxShadow: on ? "0 0 16px rgba(47,227,160,.35)" : "none" }}
                            >
                                <button
                                    onClick={() => a && toggle(a)}
                                    disabled={soon || busy}
                                    className="flex w-full items-center gap-2 text-left disabled:cursor-default"
                                    title={soon ? "Ainda não instalado" : on ? "Desligar" : "Ligar"}
                                >
                                    <span
                                        className="inline-block size-[10px] shrink-0 rounded-full"
                                        style={{ background: dot, boxShadow: on ? `0 0 7px ${dot}` : "none" }}
                                    />
                                    <span className="text-[15px] font-extrabold text-[#e4edff]">{nome}</span>
                                    {busy && <IconLoader2 size={14} className="ml-auto animate-spin text-[#8fb4c9]" />}
                                </button>
                                <div className="mt-1 pl-[18px] text-[11px] font-bold" style={{ color: soon ? "#8aa0c4" : on ? "#8ff5d2" : "#9db2d6" }}>
                                    {soon ? "Em breve" : on ? "Ligado" : "Desligado"}
                                </div>

                                {/* Controle de temperatura (só quando ligado) */}
                                {on && !soon && (
                                    <div className="mt-2 flex items-center justify-between rounded-lg bg-[#0a2420] px-1.5 py-1">
                                        <button
                                            onClick={() => a && ajustarTemp(a, -1)}
                                            disabled={busy || temp <= MIN_T}
                                            className="flex size-7 items-center justify-center rounded-md bg-[#123c36] text-[#8ff5d2] disabled:opacity-40"
                                            aria-label="Diminuir temperatura"
                                        >
                                            <IconMinus size={15} />
                                        </button>
                                        <span className="text-[14px] font-extrabold text-[#bff7e4]">{temp}°C</span>
                                        <button
                                            onClick={() => a && ajustarTemp(a, +1)}
                                            disabled={busy || temp >= MAX_T}
                                            className="flex size-7 items-center justify-center rounded-md bg-[#123c36] text-[#8ff5d2] disabled:opacity-40"
                                            aria-label="Aumentar temperatura"
                                        >
                                            <IconPlus size={15} />
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}

                {/* Salas */}
                <div className="absolute bottom-4 left-[130px] right-[130px] flex gap-2.5">
                    {["Sala 03", "Sala 02", "Sala 01"].map((s) => (
                        <div key={s} className="flex-1 rounded-lg border border-[#2a4a6b] bg-[#0e2039] py-2 text-center text-[12px] font-bold text-[#9fc7da]">
                            {s}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
