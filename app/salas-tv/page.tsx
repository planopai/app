"use client";

/**
 * Salas do Memorial (/salas-tv) — 23/12/2026: pelo controle Positivo (infravermelho), sem o PC do Memorial.
 *
 * Cada sala tem o PAINEL de fora e a TV de dentro. O app chama o ar.php (api.../ar.php), que manda o botão
 * pela nuvem da Positivo para o controle da sala — o mesmo caminho dos ares.
 * - O infravermelho só aperta botões: não informa se a TV está ligada. A tela mostra o ÚLTIMO botão apertado.
 * - "Ligar" = botão power (pergunta antes, porque o mesmo botão desliga) + abrir as homenagens, se a TV tiver
 *   o atalho configurado (abrir_tecla no ar.php, ex.: Button Mapper na TV). O abrir é repetido algumas vezes,
 *   porque a TV pode demorar para carregar.
 * - "Controle" abre os botões essenciais para mexer na mão.
 * - TVs que ainda não têm controle Positivo aparecem como "Em breve".
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    IconAlertTriangle,
    IconArrowBackUp,
    IconArrowsExchange,
    IconChevronDown,
    IconChevronLeft,
    IconChevronRight,
    IconChevronUp,
    IconDeviceRemote,
    IconDeviceTv,
    IconHome,
    IconLoader2,
    IconPower,
    IconVolume,
    IconVolume2,
    IconVolume3,
    IconX,
} from "@tabler/icons-react";

const API = "https://api.planoassistencialintegrado.com.br/ar.php";

/** As 3 salas e as 2 TVs de cada uma (nomes iguais aos do ar.php). */
const SALAS = [
    { sala: "SALA 01", painel: "PAINEL 01", dentro: "SALA 01" },
    { sala: "SALA 02", painel: "PAINEL 02", dentro: "SALA 02" },
    { sala: "SALA 03", painel: "PAINEL 03", dentro: "SALA 03" },
];

type TvServidor = { tv: string; sala: string; papel: string; ultima_tecla: string | null; em: string | null; abrir_tecla?: string | null };
type Tecla =
    | "power" | "volume_up" | "volume_down" | "mute" | "input" | "homepage" | "ok" | "back" | "menu"
    | "navigate_up" | "navigate_down" | "navigate_left" | "navigate_right" | "channel_up" | "channel_down";

const ROTULO: Record<string, string> = {
    power: "Liga / Desliga", ligar: "Ligar", abrir: "Abrir homenagens", volume_up: "Volume +", volume_down: "Volume −",
    mute: "Mudo", input: "Entrada", homepage: "Início", ok: "OK", back: "Voltar", menu: "Menu",
    navigate_up: "Seta ▲", navigate_down: "Seta ▼", navigate_left: "Seta ◀", navigate_right: "Seta ▶",
    channel_up: "Canal +", channel_down: "Canal −",
};
/** Segundos depois do power em que o app repete o "abrir homenagens" (a TV pode demorar a carregar). */
const ABRIR_DEPOIS = [12, 30, 60];

const BTN_BASE =
    "inline-flex min-h-[52px] items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-[15px] font-extrabold transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50";
const BTN_PRIM = `${BTN_BASE} bg-[#313C55] text-white hover:bg-[#232B40] dark:bg-[#F2CB3F] dark:text-[#313C55] dark:hover:bg-[#E4BC30]`;
const BTN_SEC = `${BTN_BASE} border border-[#C9D1DE] bg-[#FFFFFF] text-[#313C55] hover:bg-[#EEF2F7] dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:bg-white/8`;
const BTN_PERIGO = `${BTN_BASE} border border-[#F1B5AE] bg-[#FFFFFF] text-[#B42318] hover:bg-[#FDECEA] dark:border-[#FF9C92]/40 dark:bg-transparent dark:text-[#FF9C92] dark:hover:bg-[#FF9C92]/10`;
const BTN_MINI =
    "inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[13px] font-extrabold transition disabled:cursor-not-allowed disabled:opacity-50";

async function chamar(params: Record<string, string>): Promise<any> {
    const res = await fetch(`${API}?${new URLSearchParams(params).toString()}`, { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.ok === false) throw new Error(json?.erro || `Falha (${res.status}).`);
    return json;
}

function hora(dt: string | null | undefined) {
    if (!dt) return "";
    const [d, h] = dt.split(" ");
    const hoje = new Date();
    const hojeStr = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(hoje.getDate()).padStart(2, "0")}`;
    const hhmm = (h || "").slice(0, 5);
    if (d === hojeStr) return hhmm;
    const [, m, dia] = d.split("-");
    return `${dia}/${m} ${hhmm}`;
}

/* ============================== janelas ============================== */

function Janela({ children, onFechar, rotulo }: { children: React.ReactNode; onFechar: () => void; rotulo: string }) {
    const [montado, setMontado] = useState(false);
    useEffect(() => {
        setMontado(true);
        const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
        window.addEventListener("keydown", esc);
        return () => window.removeEventListener("keydown", esc);
    }, [onFechar]);
    if (!montado) return null;
    return createPortal(
        <div data-pai-overlay className="fixed inset-0 z-[70] flex items-end justify-center bg-[rgba(49,60,85,0.45)] lg:items-center" onClick={onFechar}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={rotulo}
                className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[#FFFFFF] p-6 shadow-xl dark:bg-[#232B3F] lg:rounded-3xl"
                style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
                onClick={(e) => e.stopPropagation()}
            >
                {children}
            </div>
        </div>,
        document.body,
    );
}

function Confirmar({ titulo, texto, sim, onSim, onNao }: { titulo: string; texto: string; sim: string; onSim: () => void; onNao: () => void }) {
    return (
        <Janela onFechar={onNao} rotulo={titulo}>
            <h2 className="text-[20px] font-extrabold text-[#313C55] dark:text-white">{titulo}</h2>
            <p className="mt-2 text-[15px] text-[#5B6478] dark:text-[#AEB9CF]">{texto}</p>
            <div className="mt-6 flex gap-3 lg:justify-end">
                <button type="button" className={`${BTN_SEC} flex-1 lg:flex-none`} onClick={onNao}>
                    Cancelar
                </button>
                <button type="button" className={`${BTN_PRIM} flex-1 lg:flex-none`} onClick={onSim}>
                    <IconPower size={18} stroke={2} /> {sim}
                </button>
            </div>
        </Janela>
    );
}

function Controle({
    tv,
    papel,
    ocupado,
    onTecla,
    onFechar,
}: {
    tv: string;
    papel: string;
    ocupado: string | null;
    onTecla: (t: Tecla) => void;
    onFechar: () => void;
}) {
    const B = (t: Tecla, conteudo: React.ReactNode, cls = BTN_SEC) => (
        <button type="button" className={cls} disabled={!!ocupado} onClick={() => onTecla(t)} aria-label={ROTULO[t]}>
            {ocupado === t ? <IconLoader2 size={18} className="animate-spin" /> : conteudo}
        </button>
    );
    const sec = "mt-5 text-[11px] font-extrabold uppercase tracking-[.1em] text-[#7A8396] dark:text-[#AEB9CF]";
    return (
        <Janela onFechar={onFechar} rotulo={`Controle ${tv}`}>
            <div className="flex items-start justify-between gap-3">
                <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-[.08em] text-[#7A8396] dark:text-[#AEB9CF]">
                        Controle · {papel === "painel" ? "Painel de fora" : "TV de dentro"}
                    </div>
                    <h2 className="text-[22px] font-black text-[#313C55] dark:text-white">{tv}</h2>
                </div>
                <button type="button" aria-label="Fechar" className="grid size-11 place-items-center rounded-xl bg-[#F1F4F9] text-[#5B6478] dark:bg-white/8 dark:text-white" onClick={onFechar}>
                    <IconX size={20} />
                </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
                {B("power", <><IconPower size={18} stroke={2} /> Liga / Desliga</>, BTN_PERIGO)}
                {B("homepage", <><IconHome size={18} stroke={2} /> Início</>)}
            </div>

            <div className={sec}>Som</div>
            <div className="mt-2 grid grid-cols-3 gap-3">
                {B("volume_down", <><IconVolume2 size={18} stroke={2} /> Vol −</>)}
                {B("mute", <><IconVolume3 size={18} stroke={2} /> Mudo</>)}
                {B("volume_up", <><IconVolume size={18} stroke={2} /> Vol +</>)}
            </div>

            <div className={sec}>Navegar</div>
            <div className="mx-auto mt-2 grid w-fit grid-cols-[64px_64px_64px] gap-2">
                <span />
                {B("navigate_up", <IconChevronUp size={22} stroke={2.4} />)}
                <span />
                {B("navigate_left", <IconChevronLeft size={22} stroke={2.4} />)}
                {B("ok", "OK", BTN_PRIM)}
                {B("navigate_right", <IconChevronRight size={22} stroke={2.4} />)}
                <span />
                {B("navigate_down", <IconChevronDown size={22} stroke={2.4} />)}
                <span />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
                {B("back", <><IconArrowBackUp size={18} stroke={2} /> Voltar</>)}
                {B("input", <><IconArrowsExchange size={18} stroke={2} /> Entrada</>)}
            </div>
            <p className="mt-4 text-center text-[12px] text-[#7A8396] dark:text-[#AEB9CF]">
                Cada toque aperta o botão no controle da sala. Liga / Desliga é o mesmo botão.
            </p>
        </Janela>
    );
}

/* ============================== cartões ============================== */

function CartaoEmBreve({ nome, papel }: { nome: string; papel: string }) {
    return (
        <section className="rounded-3xl border-2 border-dashed border-[#CBD3E0] p-4 opacity-90 dark:border-[#33415f] sm:p-5">
            <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.08em] text-[#7A8396] dark:text-[#AEB9CF]">
                <IconDeviceTv size={14} stroke={2} /> {papel === "painel" ? "Painel de fora" : "TV de dentro"}
            </div>
            <h3 className="mt-0.5 text-[22px] font-black tracking-wide text-[#9AA3B2]">{nome}</h3>
            <span className="mt-2 inline-block rounded-full bg-[#F1F4F9] px-2.5 py-0.5 text-[11px] font-extrabold text-[#7A8396] dark:bg-white/6">Em breve</span>
            <p className="mt-2 text-[13px] text-[#9AA3B2]">Aguardando o controle Positivo desta sala.</p>
        </section>
    );
}

function CartaoTV({
    t,
    status,
    ocupado,
    onLigar,
    onControle,
}: {
    t: TvServidor;
    status: string | null;
    ocupado: boolean;
    onLigar: () => void;
    onControle: () => void;
}) {
    const dentro = t.papel === "dentro";
    return (
        <section className={`flex flex-col gap-3 rounded-3xl border-2 bg-[#FFFFFF] p-4 dark:bg-[#232B3F] sm:p-5 ${ocupado ? "border-[#F2CB3F] dark:border-[#F2CB3F]/60" : "border-[#E3E8F0] dark:border-white/12"}`}>
            <div>
                <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.08em] text-[#7A8396] dark:text-[#AEB9CF]">
                    <IconDeviceTv size={14} stroke={2} /> {dentro ? "TV de dentro" : "Painel de fora"}
                </div>
                <h3 className="mt-0.5 truncate text-[22px] font-black tracking-wide text-[#313C55] dark:text-white">{t.tv}</h3>
            </div>

            {status ? (
                <div className="flex items-start gap-2 rounded-xl bg-[#FCF3CC] px-3 py-2.5 text-[14px] font-semibold text-[#313C55] dark:bg-[#F2CB3F]/16 dark:text-[#F2CB3F]">
                    <IconLoader2 size={18} className="mt-0.5 shrink-0 animate-spin" /> {status}
                </div>
            ) : (
                <div className="rounded-xl bg-[#F1F4F9] px-3 py-2.5 text-[13px] font-semibold text-[#5B6478] dark:bg-white/6 dark:text-[#AEB9CF]">
                    {t.ultima_tecla ? `Último: ${ROTULO[t.ultima_tecla] || t.ultima_tecla} · ${hora(t.em)}` : "Nenhum comando enviado ainda"}
                </div>
            )}

            <div className="mt-auto grid grid-cols-[1.6fr_1fr] gap-3">
                <button type="button" className={BTN_PRIM} disabled={ocupado} onClick={onLigar}>
                    <IconPower size={19} stroke={2.2} /> Ligar
                </button>
                <button type="button" className={BTN_SEC} onClick={onControle}>
                    <IconDeviceRemote size={18} stroke={2} /> Controle
                </button>
            </div>
            <p className="-mt-1 text-center text-[12px] text-[#7A8396] dark:text-[#AEB9CF]">
                {t.abrir_tecla ? "Ligar = liga a TV e abre as homenagens" : "Ligar = liga a TV"}
            </p>
        </section>
    );
}

/* ============================== página ============================== */

export default function SalasTvPage() {
    const [tvs, setTvs] = useState<TvServidor[] | null>(null);
    const [erro, setErro] = useState("");
    const [aviso, setAviso] = useState("");
    const [status, setStatus] = useState<Record<string, string>>({});
    const [teclaOcupada, setTeclaOcupada] = useState<string | null>(null);
    const [controle, setControle] = useState<TvServidor | null>(null);
    const [confirmar, setConfirmar] = useState<{ titulo: string; texto: string; sim: string; nomes: string[] } | null>(null);
    const timers = useRef<number[]>([]);
    useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

    const carregar = useCallback(async () => {
        try {
            const j = await chamar({ acao: "tv_listar", _: String(Date.now()) });
            setTvs(j.tvs || []);
            setErro("");
        } catch (e) {
            setErro(e instanceof Error ? e.message : "Não foi possível carregar.");
        }
    }, []);
    useEffect(() => {
        carregar();
        const id = window.setInterval(() => document.visibilityState === "visible" && carregar(), 30000);
        return () => window.clearInterval(id);
    }, [carregar]);

    const apertar = useCallback(async (tv: string, tecla: string) => {
        await chamar({ acao: "tv_tecla", tv, tecla });
    }, []);

    /** Ligar: power + (se a TV tiver o atalho) abrir as homenagens repetido algumas vezes. */
    const ligar = useCallback(
        async (nomes: string[]) => {
            setAviso("");
            for (const nome of nomes) {
                const t = tvs?.find((x) => x.tv === nome);
                if (!t) continue;
                setStatus((s) => ({ ...s, [nome]: "Ligando…" }));
                try {
                    await apertar(nome, "power");
                } catch (e) {
                    setStatus((s) => ({ ...s, [nome]: "" }));
                    setAviso(`${nome}: ${e instanceof Error ? e.message : "não foi possível ligar."}`);
                    continue;
                }
                const abrir = t.abrir_tecla;
                if (!abrir) {
                    setStatus((s) => ({ ...s, [nome]: "" }));
                    continue;
                }
                setStatus((s) => ({ ...s, [nome]: "Ligado · abrindo as homenagens…" }));
                ABRIR_DEPOIS.forEach((seg, i) => {
                    const id = window.setTimeout(async () => {
                        try {
                            await apertar(nome, abrir);
                        } catch {
                            /* a próxima tentativa cobre */
                        }
                        if (i === ABRIR_DEPOIS.length - 1) {
                            setStatus((s) => ({ ...s, [nome]: "" }));
                            carregar();
                        }
                    }, seg * 1000);
                    timers.current.push(id);
                });
            }
            carregar();
        },
        [tvs, apertar, carregar],
    );

    const teclaControle = useCallback(
        async (t: Tecla) => {
            if (!controle) return;
            setTeclaOcupada(t);
            setAviso("");
            try {
                await apertar(controle.tv, t);
            } catch (e) {
                setAviso(`${controle.tv}: ${e instanceof Error ? e.message : "não foi possível enviar."}`);
            } finally {
                setTeclaOcupada(null);
                carregar();
            }
        },
        [controle, apertar, carregar],
    );

    const fecharControle = useCallback(() => setControle(null), []);
    const fecharConfirmar = useCallback(() => setConfirmar(null), []);
    const porNome = (n: string) => tvs?.find((t) => t.tv === n);

    return (
        <main className="min-h-full bg-[#F6F8FB] px-4 pb-28 pt-5 dark:bg-[#161C2A] lg:px-8 lg:pb-10 lg:pt-8">
            <div className="mx-auto max-w-[1360px]">
                <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <h1 className="text-[24px] font-extrabold text-[#313C55] dark:text-white lg:text-[28px]">Salas do Memorial</h1>
                        <p className="mt-1 text-[14px] text-[#5B6478] dark:text-[#AEB9CF]">O painel de fora e a TV de dentro de cada sala — pelo controle Positivo.</p>
                    </div>
                    <div className="inline-flex items-center gap-2 self-start rounded-full bg-[#EAF1FB] px-3.5 py-2 text-[13px] font-extrabold text-[#313C55] dark:bg-[#00AEEC]/14 dark:text-[#7FD3F5] sm:self-auto">
                        <IconDeviceRemote size={16} stroke={2.2} /> Controle infravermelho · não depende do PC
                    </div>
                </header>

                {(erro || aviso) && (
                    <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl border border-[#F1B5AE] bg-[#FDECEA] px-4 py-3 text-[14px] font-semibold text-[#B42318] dark:border-[#FF9C92]/30 dark:bg-[#FF9C92]/10 dark:text-[#FF9C92]">
                        <span className="flex items-start gap-2">
                            <IconAlertTriangle size={18} className="mt-0.5 shrink-0" /> {aviso || erro}
                        </span>
                        {aviso && (
                            <button type="button" aria-label="Fechar aviso" className="-m-2 grid size-11 shrink-0 place-items-center" onClick={() => setAviso("")}>
                                <IconX size={18} />
                            </button>
                        )}
                    </div>
                )}

                {!tvs && !erro && (
                    <div className="mt-10 flex items-center justify-center gap-2 text-[15px] text-[#5B6478] dark:text-[#AEB9CF]">
                        <IconLoader2 size={20} className="animate-spin" /> Carregando as TVs…
                    </div>
                )}

                {tvs && (
                    <div className="mt-5 grid gap-6 lg:mt-6 xl:grid-cols-3 xl:gap-5">
                        {SALAS.map((s) => {
                            const painel = porNome(s.painel);
                            const dentro = porNome(s.dentro);
                            const ativas = [painel, dentro].filter(Boolean) as TvServidor[];
                            return (
                                <div key={s.sala} className="flex flex-col gap-3">
                                    <div className="flex min-h-[44px] items-center justify-between gap-3 px-1">
                                        <h2 className="text-[13px] font-extrabold uppercase tracking-[.12em] text-[#5B6478] dark:text-[#AEB9CF]">{s.sala}</h2>
                                        {ativas.length === 2 && (
                                            <button
                                                type="button"
                                                className={`${BTN_MINI} text-[#313C55] hover:bg-[#EEF2F7] dark:text-white dark:hover:bg-white/8`}
                                                disabled={ativas.some((t) => !!status[t.tv])}
                                                onClick={() =>
                                                    setConfirmar({
                                                        titulo: `Ligar as duas da ${s.sala}?`,
                                                        texto: "O controle não sabe se as TVs já estão ligadas: se alguma estiver ligada, ela vai DESLIGAR. Confirme só com as duas desligadas.",
                                                        sim: "Ligar as duas",
                                                        nomes: ativas.map((t) => t.tv),
                                                    })
                                                }
                                            >
                                                <IconPower size={16} stroke={2} /> Ligar as duas
                                            </button>
                                        )}
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                                        {([
                                            [s.painel, "painel", painel],
                                            [s.dentro, "dentro", dentro],
                                        ] as [string, string, TvServidor | undefined][]).map(([nome, papel, t]) =>
                                            t ? (
                                                <CartaoTV
                                                    key={nome}
                                                    t={t}
                                                    status={status[nome] || null}
                                                    ocupado={!!status[nome]}
                                                    onControle={() => setControle(t)}
                                                    onLigar={() =>
                                                        setConfirmar({
                                                            titulo: `A ${nome} está desligada?`,
                                                            texto: "O controle não sabe se a TV está ligada: o mesmo botão liga e desliga. Se ela já estiver ligada, vai DESLIGAR.",
                                                            sim: "Sim, ligar",
                                                            nomes: [nome],
                                                        })
                                                    }
                                                />
                                            ) : (
                                                <CartaoEmBreve key={nome} nome={nome} papel={papel} />
                                            ),
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {confirmar && (
                <Confirmar
                    titulo={confirmar.titulo}
                    texto={confirmar.texto}
                    sim={confirmar.sim}
                    onNao={fecharConfirmar}
                    onSim={() => {
                        const nomes = confirmar.nomes;
                        setConfirmar(null);
                        void ligar(nomes);
                    }}
                />
            )}
            {controle && (
                <Controle tv={controle.tv} papel={controle.papel} ocupado={teclaOcupada} onTecla={teclaControle} onFechar={fecharControle} />
            )}
        </main>
    );
}
