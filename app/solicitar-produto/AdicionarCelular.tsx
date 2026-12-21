"use client";

/**
 * Solicitar Produto no CELULAR (21/12/2026): adicionar produtos sem o teclado atrapalhar.
 *
 *  - BotaoAdicionarProduto: o campo de busca da tela vira um botão; o toque abre a busca em tela cheia já com o teclado.
 *  - BuscaProdutosCelular: busca no topo e resultados ocupando o espaço até o teclado (a altura acompanha a área visível
 *    da tela com o teclado aberto). Tocar no produto fecha o teclado e abre a JanelaQuantidade.
 *  - JanelaQuantidade: número grande com − e +; tocar no número abre o teclado numérico; observação opcional; OK grava.
 *    Depois do OK a busca volta limpa e com o teclado aberto para o próximo produto.
 *  - ItensCelular: a lista da tela, o último item primeiro, com − e + em cada linha (no 1, o − vira lixeira).
 *  - "Pronto" (ou o botão Voltar do celular) fecha a busca e volta para a tela da requisição (não sai da tela).
 *
 * As regras são as da página (page.tsx): quem grava é onGravar, que devolve a mensagem de erro ou "".
 * No computador nada disto aparece: a tela continua como antes.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

export type ProdutoCel = { id: number; nome: string; codigo_barras?: string | null; categoria_nome?: string | null; classificacao_nome?: string | null };
export type ItemCel = { local_id: string; produto_id: number; produto_nome: string; codigo_barras?: string | null; quantidade: string; observacao: string };

const CINZA = "text-[#5B6478] dark:text-[#AEB9CF]";

function semAcento(s: string) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
function numero(v: unknown) {
    const n = Number(String(v ?? "").replace(",", "."));
    return Number.isFinite(n) ? n : 0;
}
function fmt(n: number) {
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000).replace(".", ",");
}
/** Só números, com uma vírgula decimal. */
function limparQtd(v: string) {
    const t = v.replace(/\./g, ",").replace(/[^\d,]/g, "");
    const i = t.indexOf(",");
    return i < 0 ? t.slice(0, 7) : (t.slice(0, i + 1) + t.slice(i + 1).replace(/,/g, "")).slice(0, 10);
}

/** Altura e topo da área visível (com o teclado aberto, a tela "encolhe"); sem suporte, a janela inteira. */
function useAreaVisivel(ativa: boolean) {
    const [area, setArea] = useState<{ h: number; top: number } | null>(null);
    useEffect(() => {
        if (!ativa || typeof window === "undefined") return;
        const vv = window.visualViewport;
        const sync = () => setArea(vv ? { h: vv.height, top: vv.offsetTop } : { h: window.innerHeight, top: 0 });
        sync();
        vv?.addEventListener("resize", sync);
        vv?.addEventListener("scroll", sync);
        window.addEventListener("resize", sync);
        return () => {
            vv?.removeEventListener("resize", sync);
            vv?.removeEventListener("scroll", sync);
            window.removeEventListener("resize", sync);
        };
    }, [ativa]);
    return area;
}

function NoCorpo({ children }: { children: React.ReactNode }) {
    const [ok, setOk] = useState(false);
    useEffect(() => setOk(true), []);
    return ok ? createPortal(children, document.body) : null;
}

/* ------------------------------------------------------------------ botão da tela */

export function BotaoAdicionarProduto({ onAbrir, desativado }: { onAbrir: () => void; desativado?: boolean }) {
    return (
        <button
            type="button"
            onClick={onAbrir}
            disabled={desativado}
            className="flex h-14 w-full items-center gap-2.5 rounded-2xl border-2 border-dashed border-[#3D6A99] bg-white px-4 text-left text-[16px] font-extrabold text-[#3D6A99] active:bg-[#E9EFF6] disabled:opacity-50 dark:bg-[#232B3F] dark:text-[#9CC0E6]"
        >
            <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7.5" />
                <path d="m20.5 20.5-4-4" />
            </svg>
            Toque para adicionar produto
        </button>
    );
}

/* ------------------------------------------------------------------ lista da tela */

export function ItensCelular({ itens, onMudarQtd, onRemover, onEditar }: {
    itens: ItemCel[];
    onMudarQtd: (localId: string, qtd: string) => void;
    onRemover: (localId: string) => void;
    onEditar: (item: ItemCel) => void;
}) {
    if (!itens.length) {
        return (
            <div className={`rounded-2xl border border-dashed border-[#C9D1DE] px-4 py-5 text-center text-sm ${CINZA} dark:border-white/[0.16]`}>
                Nenhum item ainda. O primeiro produto define o tipo da requisição.
            </div>
        );
    }
    const lista = [...itens].reverse(); // o último adicionado primeiro
    return (
        <div>
            <div className={`mb-1.5 text-[11px] font-extrabold uppercase tracking-[.08em] ${CINZA}`}>Na lista · {itens.length} {itens.length === 1 ? "item" : "itens"}</div>
            <div className="overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white dark:border-white/[0.12] dark:bg-[#232B3F]">
                {lista.map((i) => {
                    const q = numero(i.quantidade);
                    return (
                        <div key={i.local_id} className="flex items-center gap-2 border-b border-[#EEF1F5] px-3 py-2.5 last:border-b-0 dark:border-white/[0.08]">
                            <button type="button" onClick={() => onEditar(i)} className="min-w-0 flex-1 text-left">
                                <span className="block text-[15px] font-extrabold leading-tight text-[#313C55] dark:text-white">{i.produto_nome}</span>
                                <span className={`block truncate text-[12.5px] ${CINZA}`}>{i.observacao ? `obs: ${i.observacao}` : i.codigo_barras || "Sem código"}</span>
                            </button>
                            <div className="flex h-11 shrink-0 items-center overflow-hidden rounded-xl border-[1.5px] border-[#C9D1DE] dark:border-white/25">
                                {q <= 1 ? (
                                    <button type="button" aria-label={`Tirar ${i.produto_nome}`} onClick={() => onRemover(i.local_id)} className="grid h-11 w-11 place-items-center bg-[#F6F8FB] text-[#B42318] dark:bg-white/[0.06] dark:text-[#FF9C92]">
                                        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
                                        </svg>
                                    </button>
                                ) : (
                                    <button type="button" aria-label={`Diminuir ${i.produto_nome}`} onClick={() => onMudarQtd(i.local_id, fmt(Math.max(1, Math.ceil(q) - 1)))} className="grid h-11 w-11 place-items-center bg-[#F6F8FB] text-2xl font-extrabold text-[#313C55] dark:bg-white/[0.06] dark:text-white">
                                        −
                                    </button>
                                )}
                                <button type="button" onClick={() => onEditar(i)} className="min-w-[42px] px-1 text-center text-[17px] font-black tabular-nums text-[#313C55] dark:text-white">
                                    {fmt(q)}
                                </button>
                                <button type="button" aria-label={`Aumentar ${i.produto_nome}`} onClick={() => onMudarQtd(i.local_id, fmt(Math.floor(q) + 1))} className="grid h-11 w-11 place-items-center bg-[#F6F8FB] text-2xl font-extrabold text-[#313C55] dark:bg-white/[0.06] dark:text-white">
                                    +
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/* ------------------------------------------------------------------ janela da quantidade */

export function JanelaQuantidade({ produto, detalhe, inicial, obsInicial, editando, onVoltar, onOk }: {
    produto: ProdutoCel;
    detalhe: string;
    inicial: string;
    obsInicial: string;
    editando: boolean;
    onVoltar: () => void;
    /** devolve a mensagem de erro, ou "" se gravou */
    onOk: (qtd: string, obs: string) => string;
}) {
    const [qtd, setQtd] = useState(inicial || "1");
    const [obs, setObs] = useState(obsInicial || "");
    const [comObs, setComObs] = useState(!!obsInicial);
    const [erro, setErro] = useState("");
    const n = numero(qtd);
    const confirmar = () => {
        const e = onOk(qtd || "0", obs);
        if (e) setErro(e);
    };
    return (
        <NoCorpo>
        <div className="fixed inset-0 z-[95] flex items-end justify-center" role="dialog" aria-modal="true" aria-label={`Quantidade de ${produto.nome}`}>
            <button type="button" aria-label="Voltar" onClick={onVoltar} className="absolute inset-0 bg-[#1F2638]/55" />
            <div className="relative w-full max-w-[560px] rounded-t-[26px] bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 text-[#313C55] dark:bg-[#232B3F] dark:text-white">
                <div className="mx-auto mb-3 h-[5px] w-11 rounded-full bg-[#C9D1DE]" />
                <div className="text-[18px] font-black leading-tight">{produto.nome}</div>
                {detalhe ? <div className={`mt-0.5 text-[12.5px] font-bold ${CINZA}`}>{detalhe}</div> : null}
                <div className="my-4 flex items-center justify-center gap-4">
                    <button type="button" aria-label="Diminuir" onClick={() => setQtd(fmt(Math.max(1, Math.ceil(n) - 1)))} className="grid size-[68px] place-items-center rounded-[20px] bg-[#E9EFF6] text-[40px] font-extrabold text-[#1E3A5C] active:bg-[#D7E2EE] dark:bg-white/10 dark:text-white">
                        −
                    </button>
                    <input
                        aria-label="Quantidade"
                        inputMode="decimal"
                        value={qtd}
                        onChange={(e) => setQtd(limparQtd(e.target.value))}
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-[110px] border-b-[3px] border-[#313C55] bg-transparent text-center text-[54px] font-black leading-tight tabular-nums text-[#313C55] outline-none dark:border-white dark:text-white"
                    />
                    <button type="button" aria-label="Aumentar" onClick={() => setQtd(fmt(Math.floor(n) + 1))} className="grid size-[68px] place-items-center rounded-[20px] bg-[#E9EFF6] text-[40px] font-extrabold text-[#1E3A5C] active:bg-[#D7E2EE] dark:bg-white/10 dark:text-white">
                        +
                    </button>
                </div>
                <div className={`text-center text-[12.5px] font-bold ${CINZA}`}>toque no número para digitar</div>
                {comObs ? (
                    <input
                        value={obs}
                        onChange={(e) => setObs(e.target.value.slice(0, 200))}
                        placeholder="Observação (opcional)"
                        className="mt-3 h-12 w-full rounded-xl border border-transparent bg-[#F1F4F8] px-3.5 text-[16px] outline-none focus:border-[#3D6A99] dark:bg-[#1C2334]"
                    />
                ) : (
                    <button type="button" onClick={() => setComObs(true)} className="mx-auto mt-2 block py-1.5 text-[14px] font-black text-[#3D6A99] dark:text-[#9CC0E6]">
                        + Observação (opcional)
                    </button>
                )}
                {erro ? <div role="alert" className="mt-3 rounded-xl border border-[#B42318] bg-[#FDECEA] px-3 py-2 text-[13.5px] font-bold text-[#B42318]">{erro}</div> : null}
                <div className="mt-4 flex gap-2.5">
                    <button type="button" onClick={onVoltar} className="h-[52px] w-[34%] rounded-2xl border-[1.5px] border-[#C9D1DE] bg-white text-[16px] font-extrabold text-[#313C55] dark:border-white/25 dark:bg-[#232B3F] dark:text-white">
                        Voltar
                    </button>
                    <button type="button" onClick={confirmar} disabled={!(n > 0)} className="h-[52px] flex-1 rounded-2xl bg-[#F2CB3F] text-[16px] font-black text-[#313C55] disabled:opacity-50">
                        {editando ? "Salvar" : "OK"} · {fmt(n)} {n === 1 ? "unidade" : "unidades"}
                    </button>
                </div>
            </div>
        </div>
        </NoCorpo>
    );
}

/* ------------------------------------------------------------------ busca em tela cheia */

export type BuscaCelularApi = { abrir: () => void };

export function BuscaProdutosCelular({ apiRef, produtos, itens, estoque, detalhe, tipoLabel, onGravar, onDesfazer }: {
    apiRef: React.MutableRefObject<BuscaCelularApi | null>;
    produtos: ProdutoCel[];
    itens: ItemCel[];
    estoque: (produtoId: number) => number;
    detalhe: (produtoId: number) => string;
    tipoLabel: string;
    onGravar: (produtoId: number, qtd: string, obs: string) => string;
    onDesfazer: () => void;
}) {
    const [aberta, setAberta] = useState(false);
    const [q, setQ] = useState("");
    const [escolhido, setEscolhido] = useState<ProdutoCel | null>(null);
    const [aviso, setAviso] = useState("");
    const campo = useRef<HTMLInputElement>(null);
    const historico = useRef(false);
    const area = useAreaVisivel(aberta);

    const fechar = useCallback(() => {
        setEscolhido(null);
        setAberta(false);
        setQ("");
        setAviso("");
    }, []);

    // Abre já com o teclado: o foco precisa acontecer no próprio toque (iPhone), por isso o flushSync.
    apiRef.current = {
        abrir: () => {
            flushSync(() => setAberta(true));
            campo.current?.focus();
            try {
                window.history.pushState({ paiBuscaProduto: 1 }, "");
                historico.current = true;
            } catch {
                historico.current = false;
            }
        },
    };

    // Botão Voltar do celular: fecha a busca (ou a janela da quantidade) em vez de sair da tela.
    useEffect(() => {
        if (!aberta) return;
        const onPop = () => {
            historico.current = false;
            fechar();
        };
        window.addEventListener("popstate", onPop);
        return () => window.removeEventListener("popstate", onPop);
    }, [aberta, fechar]);

    const sair = () => {
        if (historico.current) window.history.back(); // o popstate fecha
        else fechar();
    };

    // Nada rola atrás da busca.
    useEffect(() => {
        if (!aberta) return;
        const antes = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = antes;
        };
    }, [aberta]);

    useEffect(() => {
        if (!aviso) return;
        const t = window.setTimeout(() => setAviso(""), 4000);
        return () => window.clearTimeout(t);
    }, [aviso]);

    const naLista = useMemo(() => new Map(itens.map((i) => [i.produto_id, i])), [itens]);

    const resultados = useMemo(() => {
        const t = semAcento(q);
        const base = !t
            ? [...produtos].sort((a, b) => Number(naLista.has(b.id)) - Number(naLista.has(a.id)) || a.nome.localeCompare(b.nome, "pt-BR"))
            : produtos.filter((p) => semAcento(`${p.nome} ${p.codigo_barras || ""} ${p.categoria_nome || ""} ${p.classificacao_nome || ""}`).includes(t));
        return base.slice(0, 60);
    }, [produtos, q, naLista]);

    const escolher = (p: ProdutoCel) => {
        campo.current?.blur(); // fecha o teclado
        setAviso("");
        setEscolhido(p);
    };

    const gravar = (qtd: string, obs: string) => {
        if (!escolhido) return "";
        const erro = onGravar(escolhido.id, qtd, obs);
        if (erro) return erro;
        const nome = escolhido.nome;
        const jaEstava = naLista.has(escolhido.id);
        flushSync(() => {
            setEscolhido(null);
            setQ("");
        });
        campo.current?.focus(); // de volta à busca, com o teclado
        setAviso(`✓ ${nome} · ${fmt(numero(qtd))} ${jaEstava ? "(quantidade alterada)" : "adicionado"}`);
        return "";
    };

    const item = escolhido ? naLista.get(escolhido.id) : undefined;

    // O portal fica sempre montado: assim, ao abrir, o campo já existe no mesmo toque e o teclado abre (iPhone).
    return (
        <NoCorpo>
            {aberta ? (
            <>
            <div
                className="fixed inset-x-0 z-[90] flex flex-col bg-white text-[#313C55] dark:bg-[#161C2A] dark:text-white"
                style={area ? { top: area.top, height: area.h } : { top: 0, bottom: 0 }}
                role="dialog"
                aria-modal="true"
                aria-label="Adicionar produto"
            >
                <div className="flex items-center gap-2 border-b border-[#E3E8F0] px-3 pb-2.5 pt-[calc(0.6rem+env(safe-area-inset-top))] dark:border-white/[0.12]">
                    <div className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl border-2 border-[#3D6A99] bg-white px-3 dark:bg-[#232B3F]">
                        <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-[#5B6478]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
                            <circle cx="11" cy="11" r="7.5" />
                            <path d="m20.5 20.5-4-4" />
                        </svg>
                        <input
                            ref={campo}
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            placeholder={itens.length ? "Buscar o próximo produto" : "Buscar por nome ou código"}
                            enterKeyHint="search"
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            className="h-full min-w-0 flex-1 bg-transparent text-[16px] font-bold outline-none placeholder:font-semibold placeholder:text-[#8A93A6]"
                        />
                        {q ? (
                            <button type="button" aria-label="Limpar a busca" onClick={() => (setQ(""), campo.current?.focus())} className="grid size-8 place-items-center text-[#6B7488]">
                                ✕
                            </button>
                        ) : null}
                    </div>
                    {/* 21/12/2026: "Pronto" (e não "Fechar"): volta para a tela da requisição, onde a lista é conferida e enviada. */}
                    <button type="button" onClick={sair} className="h-12 px-2 text-[15px] font-black text-[#3D6A99] dark:text-[#9CC0E6]">
                        Pronto
                    </button>
                </div>
                <div className="flex items-center justify-between border-b border-[#E3E8F0] bg-[#F6F8FB] px-3.5 py-1.5 text-[12.5px] font-extrabold dark:border-white/[0.12] dark:bg-[#1C2334]">
                    <span className={CINZA}>{tipoLabel ? <>Só produtos de <b className="text-[#313C55] dark:text-white">{tipoLabel}</b></> : "O primeiro produto define o tipo"}</span>
                    <span className="text-[#3D6A99] dark:text-[#9CC0E6]">Na lista: {itens.length}</span>
                </div>
                <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    {resultados.length ? (
                        resultados.map((p) => {
                            const ja = naLista.get(p.id);
                            return (
                                <button key={p.id} type="button" onClick={() => escolher(p)} className="flex min-h-[60px] w-full items-center gap-2.5 border-b border-[#EEF1F5] px-3.5 py-2 text-left active:bg-[#F1F4F8] dark:border-white/[0.08] dark:active:bg-white/[0.06]">
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[15px] font-extrabold leading-tight">{p.nome}</span>
                                        <span className={`block truncate text-[12.5px] ${CINZA}`}>
                                            Estoque {fmt(estoque(p.id))}
                                            {p.codigo_barras ? ` · CB ${p.codigo_barras}` : ""}
                                        </span>
                                    </span>
                                    {ja ? (
                                        <span className="shrink-0 rounded-[10px] border-[1.5px] border-[#B3CE52] bg-[#EEF5D6] px-2 py-1 text-[12px] font-black text-[#2F4207]">✓ {fmt(numero(ja.quantidade))} na lista</span>
                                    ) : (
                                        <span className="shrink-0 text-[22px] font-extrabold text-[#AEB9CF]" aria-hidden="true">›</span>
                                    )}
                                </button>
                            );
                        })
                    ) : (
                        <div className={`px-4 py-8 text-center text-sm ${CINZA}`}>{q ? "Nenhum produto com esse nome ou código." : "Nenhum produto com saldo para este tipo."}</div>
                    )}
                </div>
                {aviso ? (
                    <div role="status" className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-2xl bg-[#313C55] px-4 py-3 text-[14px] font-bold text-white shadow-xl">
                        <span className="min-w-0 flex-1">{aviso}</span>
                        <button
                            type="button"
                            onClick={() => {
                                onDesfazer();
                                setAviso("");
                                campo.current?.focus();
                            }}
                            className="shrink-0 font-black text-[#F2CB3F]"
                        >
                            Desfazer
                        </button>
                    </div>
                ) : null}
            </div>
            {escolhido ? (
                <JanelaQuantidade
                    produto={escolhido}
                    detalhe={detalhe(escolhido.id)}
                    inicial={item ? fmt(numero(item.quantidade)) : "1"}
                    obsInicial={item?.observacao || ""}
                    editando={!!item}
                    onVoltar={() => {
                        setEscolhido(null);
                        campo.current?.focus();
                    }}
                    onOk={gravar}
                />
            ) : null}
            </>
            ) : null}
        </NoCorpo>
    );
}
