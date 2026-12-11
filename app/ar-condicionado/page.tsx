"use client";

/**
 * Ar Condicionados (/ar-condicionado) — liga, desliga e ajusta a temperatura dos ares do Memorial.
 *
 * O app não fala com os controles: chama o ar.php (api.planoassistencialintegrado.com.br/ar.php),
 * que loga na nuvem da Positivo e manda o comando de infravermelho. O status mostrado é o ÚLTIMO
 * comando enviado por aqui (o infravermelho é de mão única: não dá para ler o estado real do ar).
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconAirConditioning, IconLoader2, IconPower, IconRefresh, IconSnowflake } from "@tabler/icons-react";

const API = "https://api.planoassistencialintegrado.com.br/ar.php";

type Ar = { nome: string; ligado: boolean | null; temp: number | null };

async function chamar(params: Record<string, string>): Promise<any> {
    const q = new URLSearchParams(params).toString();
    const res = await fetch(`${API}?${q}`, { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.ok === false) throw new Error(json?.erro || `Falha (${res.status}).`);
    return json;
}

const TEMPS = Array.from({ length: 15 }, (_, i) => 16 + i); // 16..30

const BTN_BASE =
    "inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-[15px] font-extrabold transition disabled:cursor-not-allowed disabled:opacity-50";
const BTN_LIGAR = `${BTN_BASE} bg-[#B3CE52] text-[#313C55] hover:bg-[#A3BE45]`;
const BTN_DESLIGAR = `${BTN_BASE} border border-[#C9D1DE] bg-white text-[#5B6478] hover:bg-[#EEF2F7] dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:bg-white/10`;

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

    async function acao(nome: string, params: Record<string, string>) {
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

    return (
        <div className="mx-auto w-full max-w-3xl px-4 py-6">
            <div className="mb-5 flex items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-xl bg-[#E9EFF6] dark:bg-[#3D6A99]/20">
                    <IconAirConditioning size={24} className="text-[#313C55] dark:text-white" />
                </div>
                <div className="min-w-0">
                    <h1 className="text-[22px] font-extrabold leading-tight text-[#313C55] dark:text-white">Ar Condicionados</h1>
                    <p className="text-[13px] text-[#6B7482] dark:text-white/60">Ligar, desligar e ajustar a temperatura dos ares do Memorial.</p>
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
                <div className="mb-4 rounded-xl border border-[#F1B5AE] bg-[#FDECEA] px-4 py-3 text-[14px] text-[#B42318] dark:border-[#FF9C92]/40 dark:bg-[#FF9C92]/10 dark:text-[#FF9C92]">
                    {erro}
                </div>
            )}

            {carregando ? (
                <div className="flex items-center gap-2 py-10 text-[#6B7482] dark:text-white/60">
                    <IconLoader2 size={18} className="animate-spin" /> Carregando…
                </div>
            ) : (
                <div className="space-y-3">
                    {ares.map((a) => {
                        const busy = ocupado === a.nome;
                        const ligado = a.ligado === true;
                        return (
                            <div key={a.nome} className="rounded-2xl border border-[#E6E9F0] bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]">
                                <div className="mb-3 flex items-center gap-3">
                                    <div className="text-[16px] font-extrabold text-[#313C55] dark:text-white">{a.nome}</div>
                                    {busy ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF2F7] px-3 py-1 text-[12px] font-bold text-[#5B6478] dark:bg-white/10 dark:text-white/70">
                                            <IconLoader2 size={13} className="animate-spin" /> enviando…
                                        </span>
                                    ) : ligado ? (
                                        <span className="rounded-full bg-[#EAF3E0] px-3 py-1 text-[12px] font-bold text-[#4D6B14] dark:bg-[#B3CE52]/15 dark:text-[#C9E08A]">
                                            Ligado{a.temp ? ` · ${a.temp}°C` : ""}
                                        </span>
                                    ) : a.ligado === false ? (
                                        <span className="rounded-full bg-[#ECEEF2] px-3 py-1 text-[12px] font-bold text-[#6B7280] dark:bg-white/10 dark:text-white/60">Desligado</span>
                                    ) : (
                                        <span className="rounded-full bg-[#ECEEF2] px-3 py-1 text-[12px] font-bold text-[#9AA3B2] dark:bg-white/10 dark:text-white/50">Sem registro</span>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        className={BTN_LIGAR}
                                        disabled={busy}
                                        onClick={() => acao(a.nome, { acao: "ligar", temp: String(a.temp || 23) })}
                                    >
                                        <IconPower size={18} /> Ligar
                                    </button>
                                    <button className={BTN_DESLIGAR} disabled={busy} onClick={() => acao(a.nome, { acao: "desligar" })}>
                                        Desligar
                                    </button>
                                    <div className="ml-1 flex items-center gap-2">
                                        <IconSnowflake size={18} className="text-[#3D6A99]" />
                                        <select
                                            value={a.temp ?? 23}
                                            disabled={busy}
                                            onChange={(e) => acao(a.nome, { acao: "temp", temp: e.target.value })}
                                            className="min-h-[44px] rounded-xl border-0 bg-[#3D6A99] px-3 text-[15px] font-extrabold text-white disabled:opacity-50"
                                            title="Temperatura"
                                        >
                                            {TEMPS.map((t) => (
                                                <option key={t} value={t}>
                                                    {t}°C
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
