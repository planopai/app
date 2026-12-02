"use client";

/**
 * Contatos frequentes da "Nova conversa" pelo WhatsApp (27/10/2026): favoritos (estrela, valem para a equipe toda) no
 * topo e, abaixo, os mais conversados dos últimos 90 dias, com busca por nome, empresa ou número. Tocar num contato
 * preenche celular, nome, tipo e empresa. Clientes só aparecem nos mais conversados e na busca para a Gestão.
 * Servidor: aurora_09.php (contatos, favorito).
 * 01/12/2026: ListaContatos — tela "Contatos" do Messenger (botão no topo, ao lado da Nova conversa): todos os contatos
 * salvos, com busca, filtros, colunas ordenáveis e paginação; tocar abre a conversa. Servidor: aurora_30.php.
 * 01/12/2026 (2): a tela não rolava (h-full sem altura definida no pai) — agora tem a mesma altura do Messenger e rola
 * sozinha; paginação numerada (50 por página) no lugar do "Carregar mais" e barra de letras A–Z (# = nome que não começa
 * com letra), que filtra pela inicial do nome.
 * 02/12/2026: lápis em cada linha da tela Contatos para editar o nome salvo sem abrir a conversa (aurora_30.php, renomear).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { IconPencil, IconStar, IconStarFilled } from "@tabler/icons-react";
import { apiJson, API_BASE } from "@/components/messenger/api";

export type ContatoFrequente = { id: number; nome: string; telefone: string; tipo: string; empresa: string | null; favorito: boolean; conversas: number; ultima: string | null };
type Lista = { favoritos: ContatoFrequente[]; frequentes: ContatoFrequente[]; busca: ContatoFrequente[]; tem_favorito: boolean };

const TIPO_NOME: Record<string, string> = { cliente: "Cliente", fornecedor: "Fornecedor", prestador: "Prestador", parceiro: "Parceiro", publico: "Público" };

/** 5577999998888 → (77) 99999-8888 */
export function telefoneBonito(t: string) {
    const d = t.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return t;
}

export default function ContatosFrequentes({ onEscolher }: { onEscolher: (c: ContatoFrequente) => void }) {
    const [q, setQ] = useState("");
    const [dados, setDados] = useState<Lista | null>(null);
    const [erro, setErro] = useState("");
    const [aberto, setAberto] = useState(true);

    async function carregar(busca: string) {
        try {
            const u = new URL(`${API_BASE}/aurora_09.php`);
            u.searchParams.set("action", "contatos");
            if (busca.trim().length >= 2) u.searchParams.set("q", busca.trim());
            u.searchParams.set("_", String(Date.now()));
            const r = await apiJson(u.toString());
            setDados(r.dados as Lista);
            setErro("");
        } catch (e: any) {
            setErro(e?.message || "Não foi possível carregar os contatos.");
        }
    }

    useEffect(() => {
        const t = setTimeout(() => {
            carregar(q);
        }, q ? 350 : 0);
        return () => clearTimeout(t);
    }, [q]);

    async function estrela(c: ContatoFrequente) {
        try {
            await apiJson(`${API_BASE}/aurora_09.php?action=favorito`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ contato_id: c.id, favorito: !c.favorito }),
            });
            await carregar(q);
        } catch (e: any) {
            setErro(e?.message || "Não foi possível marcar.");
        }
    }

    const linha = (c: ContatoFrequente) => (
        <li key={c.id} className="flex items-center gap-1 border-b border-[#E3E8F0] last:border-0 dark:border-white/10">
            <button type="button" onClick={() => onEscolher(c)} className="flex min-h-[48px] min-w-0 flex-1 flex-col items-start justify-center px-2 py-1.5 text-left hover:bg-[#F6F8FB] dark:hover:bg-white/5">
                <span className="w-full truncate text-[15px] font-extrabold">{c.nome || telefoneBonito(c.telefone)}</span>
                <span className="w-full truncate text-[12.5px] text-[#5B6478] dark:text-[#AEB9CF]">
                    {[TIPO_NOME[c.tipo] || "Cliente", c.empresa, c.nome ? telefoneBonito(c.telefone) : null].filter(Boolean).join(" · ")}
                </span>
            </button>
            {dados?.tem_favorito && (
                <button type="button" onClick={() => estrela(c)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center" aria-label={c.favorito ? "Tirar dos frequentes" : "Marcar como frequente"} title={c.favorito ? "Tirar dos frequentes" : "Marcar como frequente"}>
                    {c.favorito ? <IconStarFilled size={20} className="text-[#E4BC30]" /> : <IconStar size={20} className="text-[#8A93A6]" />}
                </button>
            )}
        </li>
    );

    const titulo = (t: string) => <div className="px-2 pb-1 pt-2 text-[11.5px] font-extrabold uppercase tracking-wider text-[#5B6478] dark:text-[#AEB9CF]">{t}</div>;
    const buscando = q.trim().length >= 2;
    const vazio = dados && !buscando && !dados.favoritos.length && !dados.frequentes.length;

    return (
        <div className="rounded-xl border border-[#E1E5EC] dark:border-white/15">
            <div className="flex items-center gap-2 px-3 pt-2">
                <span className="flex-1 text-xs font-extrabold uppercase tracking-wider text-[#5B6478] dark:text-[#AEB9CF]">Contatos frequentes</span>
                <button type="button" onClick={() => setAberto((v) => !v)} className="text-[13px] font-extrabold text-[#3D6A99] dark:text-[#A9BED6]">{aberto ? "esconder" : "mostrar"}</button>
            </div>
            {aberto && (
                <div className="px-1 pb-2">
                    <div className="px-2 pt-2">
                        <input className="h-11 w-full rounded-xl bg-[#F1F4F8] px-3.5 text-[16px] outline-none focus:ring-2 focus:ring-[#3D6A99]/30 dark:bg-[#1C2334]" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, empresa ou número" aria-label="Buscar contato" />
                    </div>
                    {erro && <p className="mx-2 mb-0 mt-2 text-[13px] font-bold text-[#B42318] dark:text-[#FF9C92]">{erro}</p>}
                    {!dados && !erro && <p className="mx-2 mb-0 mt-2 text-[13px] text-[#6B7488] dark:text-[#AEB9CF]">Carregando…</p>}
                    {dados && (
                        <div className="max-h-[240px] overflow-auto">
                            {buscando ? (
                                <>
                                    {titulo("Resultado da busca")}
                                    {dados.busca.length ? <ul className="m-0 list-none p-0">{dados.busca.map(linha)}</ul> : <p className="mx-2 my-1 text-[13px] text-[#6B7488] dark:text-[#AEB9CF]">Nenhum contato encontrado. Digite o celular abaixo para falar com um número novo.</p>}
                                </>
                            ) : (
                                <>
                                    {dados.favoritos.length > 0 && (<>{titulo("Favoritos")}<ul className="m-0 list-none p-0">{dados.favoritos.map(linha)}</ul></>)}
                                    {dados.frequentes.length > 0 && (<>{titulo("Mais conversados (90 dias)")}<ul className="m-0 list-none p-0">{dados.frequentes.map(linha)}</ul></>)}
                                    {vazio && <p className="mx-2 my-1 text-[13px] text-[#6B7488] dark:text-[#AEB9CF]">Ainda não há contatos frequentes. Busque pelo nome ou digite o celular abaixo.</p>}
                                </>
                            )}
                            {!dados.tem_favorito && <p className="mx-2 mb-0 mt-1 text-[12.5px] text-[#8A5A00] dark:text-[#F7E39A]">A estrela de favorito aparece depois de rodar o SQL dos contatos frequentes.</p>}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ===== Tela "Contatos" do Messenger (01/12/2026) =====

export type ContatoLista = {
    id: number; nome: string; salvo: boolean; nome_salvo?: string | null; nome_whatsapp?: string | null; telefone: string; canal: string; tipo: string; empresa: string | null; favorito: boolean;
    criado_em: string | null; conversa_id: number | null; ultima: string | null; situacao: string; em_aberto: boolean; pode_abrir: boolean;
};
type Ordem = "nome" | "telefone" | "tipo" | "empresa" | "ultima" | "criado";
const CANAL_NOME: Record<string, string> = { whatsapp: "WhatsApp", site: "Site", facebook: "Facebook", instagram: "Instagram" };
const URL_CONTATOS = `${API_BASE}/aurora_30.php`;

function dataCurta(iso: string | null) {
    if (!iso) return "—";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

/** Tela cheia dentro do Messenger. onEscolher recebe o contato tocado; quem chama decide se abre a conversa ou a Nova conversa. */
export function ListaContatos({ onVoltar, onEscolher }: { onVoltar: () => void; onEscolher: (c: ContatoLista) => void }) {
    const [q, setQ] = useState("");
    const [tipo, setTipo] = useState("");
    const [canal, setCanal] = useState("");
    const [favoritos, setFavoritos] = useState(false);
    const [salvos, setSalvos] = useState(false);
    const [letra, setLetra] = useState("");
    const [ordem, setOrdem] = useState<Ordem>("nome");
    const [dir, setDir] = useState<"asc" | "desc">("asc");
    const [lista, setLista] = useState<ContatoLista[]>([]);
    const [total, setTotal] = useState(0);
    const [pagina, setPagina] = useState(1);
    const [porPagina, setPorPagina] = useState(50);
    const rolagem = useRef<HTMLDivElement>(null);
    const [carregando, setCarregando] = useState(false);
    const [erro, setErro] = useState("");
    const [aviso, setAviso] = useState("");
    const pedido = useRef(0);
    // 02/12/2026: edição do nome salvo
    const [editando, setEditando] = useState<ContatoLista | null>(null);
    const [nomeEdit, setNomeEdit] = useState("");
    const [salvando, setSalvando] = useState(false);
    const [erroEdit, setErroEdit] = useState("");

    const carregar = useCallback(async (pag: number) => {
        const meu = ++pedido.current;
        setCarregando(true);
        try {
            const u = new URL(URL_CONTATOS);
            u.searchParams.set("action", "contatos");
            if (q.trim().length >= 2) u.searchParams.set("q", q.trim());
            if (tipo) u.searchParams.set("tipo", tipo);
            if (canal) u.searchParams.set("canal", canal);
            if (favoritos) u.searchParams.set("favoritos", "1");
            if (salvos) u.searchParams.set("salvos", "1");
            if (letra) u.searchParams.set("letra", letra);
            u.searchParams.set("ordem", ordem);
            u.searchParams.set("dir", dir);
            u.searchParams.set("pagina", String(pag));
            u.searchParams.set("_", String(Date.now()));
            const r = await apiJson(u.toString());
            if (meu !== pedido.current) return;
            const d = r.dados as { contatos: ContatoLista[]; total: number; pagina: number; por_pagina?: number };
            setLista(d.contatos);
            setTotal(d.total);
            setPagina(pag);
            if (d.por_pagina) setPorPagina(d.por_pagina);
            rolagem.current?.scrollTo({ top: 0 });
            setErro("");
        } catch (e: any) {
            if (meu === pedido.current) setErro(e?.message || "Não foi possível carregar os contatos.");
        } finally {
            if (meu === pedido.current) setCarregando(false);
        }
    }, [q, tipo, canal, favoritos, salvos, letra, ordem, dir]);

    useEffect(() => {
        const t = setTimeout(() => carregar(1), q ? 350 : 0);
        return () => clearTimeout(t);
    }, [carregar, q]);

    useEffect(() => {
        const esc = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            if (editando) setEditando(null);
            else onVoltar();
        };
        window.addEventListener("keydown", esc);
        return () => window.removeEventListener("keydown", esc);
    }, [onVoltar, editando]);

    const ordenar = (o: Ordem) => {
        if (o === ordem) setDir((d) => (d === "asc" ? "desc" : "asc"));
        else {
            setOrdem(o);
            setDir(o === "ultima" || o === "criado" ? "desc" : "asc");
        }
    };

    async function estrela(c: ContatoLista) {
        try {
            await apiJson(`${API_BASE}/aurora_09.php?action=favorito`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ contato_id: c.id, favorito: !c.favorito }),
            });
            setLista((l) => l.map((x) => (x.id === c.id ? { ...x, favorito: !c.favorito } : x)));
        } catch (e: any) {
            setErro(e?.message || "Não foi possível marcar.");
        }
    }

    const abrirEdicao = (c: ContatoLista) => {
        setAviso("");
        setErroEdit("");
        setNomeEdit(c.nome_salvo || c.nome_whatsapp || c.nome || "");
        setEditando(c);
    };

    async function salvarNome(nome: string) {
        if (!editando) return;
        setSalvando(true);
        setErroEdit("");
        try {
            const r = await apiJson(`${URL_CONTATOS}?action=renomear`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ contato_id: editando.id, nome: nome.trim() }),
            });
            setEditando(null);
            setAviso(r?.msg || "Nome do contato salvo.");
            await carregar(pagina);
        } catch (e: any) {
            setErroEdit(e?.message || "Não foi possível salvar o nome.");
        } finally {
            setSalvando(false);
        }
    }

    const tocar = (c: ContatoLista) => {
        setAviso("");
        if (c.pode_abrir && c.conversa_id) return onEscolher(c);
        if (c.em_aberto) return setAviso(`${c.nome || telefoneBonito(c.telefone)}: ${c.situacao}. Peça a transferência a quem está atendendo.`);
        if (!c.telefone || c.telefone.length < 10) return setAviso(`${c.nome || "Este contato"} veio pelo ${CANAL_NOME[c.canal] || c.canal} e não tem celular salvo: não dá para abrir uma conversa pelo WhatsApp.`);
        onEscolher(c);
    };

    const cab = (o: Ordem, t: string, extra = "") => (
        <button type="button" onClick={() => ordenar(o)} className={`flex items-center gap-1 text-left uppercase tracking-wider ${ordem === o ? "text-[#313C55] dark:text-white" : ""} ${extra}`} aria-label={`Ordenar por ${t}`}>
            {t}<span className="text-[10px]">{ordem === o ? (dir === "asc" ? "▲" : "▼") : ""}</span>
        </button>
    );
    const pilula = (ativo: boolean) => `h-11 rounded-full border px-4 text-sm font-extrabold ${ativo ? "border-[#313C55] bg-[#313C55] text-white dark:border-[#3D6A99] dark:bg-[#3D6A99]" : "border-[#C9D1DE] bg-white text-[#313C55] dark:border-white/25 dark:bg-[#232B3F] dark:text-white"}`;
    const selectCls = "h-11 rounded-xl border border-[#E1E5EC] bg-white px-3 text-sm font-bold text-[#313C55] dark:border-white/12 dark:bg-[#232B3F] dark:text-white";
    const grade = "md:grid-cols-[36px_minmax(0,1.5fr)_150px_110px_minmax(0,1fr)_100px_minmax(0,1fr)_40px]";
    const paginas = Math.max(1, Math.ceil(total / porPagina));
    // números de página: a primeira, a última e duas de cada lado da atual
    const numeros: (number | "…")[] = [];
    for (let n = 1; n <= paginas; n++) {
        if (n === 1 || n === paginas || Math.abs(n - pagina) <= 2) numeros.push(n);
        else if (numeros[numeros.length - 1] !== "…") numeros.push("…");
    }
    const irPara = (n: number) => n >= 1 && n <= paginas && n !== pagina && !carregando && carregar(n);
    const btnPag = (ativo: boolean) => `flex h-10 min-w-[40px] items-center justify-center rounded-xl border px-2 text-sm font-extrabold disabled:opacity-40 ${ativo ? "border-[#313C55] bg-[#313C55] text-white dark:border-[#3D6A99] dark:bg-[#3D6A99]" : "border-[#C9D1DE] bg-white text-[#313C55] dark:border-white/25 dark:bg-[#232B3F] dark:text-white"}`;
    const paginacao = paginas > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 p-3">
            <button type="button" onClick={() => irPara(pagina - 1)} disabled={pagina <= 1 || carregando} className={btnPag(false)} aria-label="Página anterior">‹ Anterior</button>
            {numeros.map((n, i) => n === "…"
                ? <span key={`r${i}`} className="px-1 text-sm font-bold text-[#8A93A6]">…</span>
                : <button key={n} type="button" onClick={() => irPara(n)} disabled={carregando} className={btnPag(n === pagina)} aria-label={`Página ${n}`} aria-current={n === pagina ? "page" : undefined}>{n}</button>)}
            <button type="button" onClick={() => irPara(pagina + 1)} disabled={pagina >= paginas || carregando} className={btnPag(false)} aria-label="Próxima página">Próxima ›</button>
            <span className="w-full text-center text-[12.5px] text-[#5B6478] dark:text-[#AEB9CF]">Página {pagina} de {paginas} · {((pagina - 1) * porPagina + 1).toLocaleString("pt-BR")}–{Math.min(pagina * porPagina, total).toLocaleString("pt-BR")} de {total.toLocaleString("pt-BR")}</span>
        </div>
    );

    return (
        <div ref={rolagem} className="h-[calc(100dvh-var(--header-height)-4.25rem-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain bg-[#F4F6F9] p-4 text-[#313C55] md:h-[calc(100dvh-var(--header-height))] md:p-8 dark:bg-[#1C2334] dark:text-white">
            <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
                <div className="flex items-center gap-4">
                    <div className="hidden h-14 w-14 flex-none items-center justify-center rounded-[18px] bg-[#313C55] text-white md:flex dark:bg-[#3D6A99]">
                        <svg viewBox="0 0 24 24" className="h-[26px] w-[26px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                    </div>
                    <div className="min-w-0 flex-1">
                        <h1 className="m-0 text-2xl font-extrabold md:text-[32px]">Contatos</h1>
                        <p className="mt-1 text-[15px] text-[#5B6478] dark:text-[#AEB9CF]">{total.toLocaleString("pt-BR")} contato{total === 1 ? "" : "s"}. Toque para abrir a conversa.</p>
                    </div>
                    <button type="button" onClick={onVoltar} className="flex h-11 items-center rounded-xl border border-[#C9D1DE] bg-white px-4 text-sm font-bold dark:border-white/25 dark:bg-[#232B3F]">Voltar ao Messenger</button>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                    <label className="flex h-11 min-w-[240px] flex-1 items-center gap-2.5 rounded-xl bg-white px-3.5 text-[#5B6478] dark:bg-[#232B3F] dark:text-[#AEB9CF]">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, empresa ou número" aria-label="Buscar contato" className="min-w-0 flex-1 bg-transparent text-[16px] text-[#313C55] outline-none dark:text-white" />
                    </label>
                    <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={selectCls} aria-label="Tipo de contato">
                        <option value="">Todos os tipos</option>
                        {Object.entries(TIPO_NOME).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                    </select>
                    <select value={canal} onChange={(e) => setCanal(e.target.value)} className={selectCls} aria-label="Canal">
                        <option value="">Todos os canais</option>
                        {Object.entries(CANAL_NOME).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                    </select>
                    <button type="button" onClick={() => setFavoritos((v) => !v)} className={pilula(favoritos)}>★ Favoritos</button>
                    <button type="button" onClick={() => setSalvos((v) => !v)} className={pilula(salvos)}>Com nome salvo</button>
                </div>
                {/* barra de letras: filtra pela inicial do nome (# = não começa com letra) */}
                <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="group" aria-label="Filtrar pela inicial do nome">
                    {["", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""), "#"].map((l) => (
                        <button key={l || "todas"} type="button" onClick={() => setLetra(l)} aria-pressed={letra === l}
                            className={`h-10 flex-none rounded-lg px-2.5 text-sm font-extrabold ${l === "" ? "min-w-[64px]" : "min-w-[36px]"} ${letra === l ? "bg-[#313C55] text-white dark:bg-[#3D6A99]" : "bg-white text-[#313C55] hover:bg-[#E9EDF3] dark:bg-[#232B3F] dark:text-white dark:hover:bg-white/10"}`}>
                            {l || "Todas"}
                        </button>
                    ))}
                </div>
                {/* no celular as colunas viram estes botões de ordem */}
                <div className="flex flex-wrap gap-2 text-[12px] font-extrabold text-[#5B6478] md:hidden dark:text-[#AEB9CF]">
                    <span className="self-center uppercase tracking-wider">Ordenar:</span>
                    {([["nome", "Nome"], ["ultima", "Última conversa"], ["tipo", "Tipo"], ["empresa", "Empresa"]] as [Ordem, string][]).map(([o, t]) => (
                        <button key={o} type="button" onClick={() => ordenar(o)} className={`rounded-full border px-3 py-1.5 ${ordem === o ? "border-[#313C55] bg-[#313C55] text-white dark:border-[#3D6A99] dark:bg-[#3D6A99]" : "border-[#C9D1DE] bg-white dark:border-white/25 dark:bg-[#232B3F]"}`}>
                            {t}{ordem === o ? (dir === "asc" ? " ▲" : " ▼") : ""}
                        </button>
                    ))}
                </div>
                {erro && <div className="rounded-xl border border-[#B42318] bg-[#FDECEA] px-4 py-2 text-sm font-bold text-[#B42318] dark:border-[#FF9C92]/60 dark:bg-[#FF9C92]/15 dark:text-[#FF9C92]">{erro}</div>}
                {aviso && (
                    <div className="flex items-center gap-3 rounded-xl border border-[#C9A21E] bg-[#FBF0C9] px-4 py-2 text-sm font-bold text-[#5C4600]">
                        <span className="flex-1">{aviso}</span>
                        <button type="button" onClick={() => setAviso("")} aria-label="Fechar aviso" className="text-lg leading-none">×</button>
                    </div>
                )}
                <div className="overflow-hidden rounded-2xl border border-[#E1E5EC] bg-white dark:border-white/12 dark:bg-[#232B3F]">
                    <div className={`sticky top-0 z-10 hidden ${grade} gap-3 bg-[#F6F8FB] px-4 py-2.5 text-[11px] font-extrabold text-[#5B6478] md:grid dark:bg-[#1C2334] dark:text-[#AEB9CF]`}>
                        <span />
                        {cab("nome", "Nome")}{cab("telefone", "Telefone")}{cab("tipo", "Tipo")}{cab("empresa", "Empresa")}{cab("ultima", "Última conversa")}
                        <span className="uppercase tracking-wider">Situação</span>
                        <span />
                    </div>
                    {lista.map((c) => (
                        <div key={c.id} className={`grid grid-cols-[36px_minmax(0,1fr)_40px] items-center gap-x-3 border-b border-[#EEF0F3] px-4 py-2 last:border-0 hover:bg-[#F6F8FB] ${grade} dark:border-white/10 dark:hover:bg-white/5`}>
                            <button type="button" onClick={() => estrela(c)} className="flex h-9 w-9 items-center justify-center" aria-label={c.favorito ? "Tirar dos favoritos" : "Marcar como favorito"} title={c.favorito ? "Tirar dos favoritos" : "Marcar como favorito"}>
                                {c.favorito ? <IconStarFilled size={19} className="text-[#E4BC30]" /> : <IconStar size={19} className="text-[#8A93A6]" />}
                            </button>
                            <button type="button" onClick={() => tocar(c)} className="col-span-1 grid min-h-[48px] min-w-0 items-center gap-x-3 text-left md:col-span-6 md:grid-cols-[minmax(0,1.5fr)_150px_110px_minmax(0,1fr)_100px_minmax(0,1fr)]">
                                <span className="min-w-0">
                                    <span className="block truncate text-[15px] font-extrabold">{c.nome || telefoneBonito(c.telefone) || "Sem nome"}</span>
                                    <span className="block truncate text-[12.5px] text-[#5B6478] md:hidden dark:text-[#AEB9CF]">
                                        {[TIPO_NOME[c.tipo] || "Cliente", c.empresa, c.nome ? telefoneBonito(c.telefone) : null, c.ultima ? `última ${dataCurta(c.ultima)}` : null, c.situacao || null].filter(Boolean).join(" · ")}
                                    </span>
                                    {c.canal !== "whatsapp" && <span className="hidden text-[12px] text-[#5B6478] md:block dark:text-[#AEB9CF]">{CANAL_NOME[c.canal] || c.canal}</span>}
                                </span>
                                <span className="hidden truncate text-[14px] md:block">{c.telefone ? telefoneBonito(c.telefone) : "—"}</span>
                                <span className="hidden truncate text-[14px] md:block">{TIPO_NOME[c.tipo] || "Cliente"}</span>
                                <span className="hidden truncate text-[14px] md:block">{c.empresa || "—"}</span>
                                <span className="hidden text-[14px] md:block">{dataCurta(c.ultima)}</span>
                                <span className={`hidden truncate text-[13px] font-bold md:block ${c.em_aberto ? "text-[#3D6A99] dark:text-[#A9BED6]" : "text-[#5B6478] dark:text-[#AEB9CF]"}`}>{c.situacao || (c.conversa_id ? "Encerrada" : "Sem conversa")}</span>
                            </button>
                            <button type="button" onClick={() => abrirEdicao(c)} className="flex h-10 w-10 items-center justify-center rounded-lg text-[#5B6478] hover:bg-[#E9EDF3] dark:text-[#AEB9CF] dark:hover:bg-white/10" aria-label={`Editar nome de ${c.nome || telefoneBonito(c.telefone)}`} title="Editar nome">
                                <IconPencil size={18} stroke={1.8} />
                            </button>
                        </div>
                    ))}
                    {!carregando && lista.length === 0 && !erro && <p className="m-0 px-4 py-6 text-center text-[14px] text-[#6B7488] dark:text-[#AEB9CF]">Nenhum contato encontrado com esses filtros.</p>}
                    {carregando && <p className="m-0 px-4 py-4 text-center text-[14px] text-[#6B7488] dark:text-[#AEB9CF]">Carregando…</p>}
                    {paginacao}
                </div>
            </div>
            {editando && (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4" onClick={() => !salvando && setEditando(null)}>
                    <form
                        role="dialog" aria-modal="true" aria-labelledby="editar-contato-titulo"
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={(e) => { e.preventDefault(); if (!salvando) salvarNome(nomeEdit); }}
                        className="w-full max-w-[440px] rounded-t-2xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[#313C55] shadow-xl md:rounded-2xl md:pb-5 dark:bg-[#232B3F] dark:text-white"
                    >
                        <h2 id="editar-contato-titulo" className="m-0 text-lg font-extrabold">Editar nome do contato</h2>
                        <p className="mb-0 mt-1 text-[13.5px] text-[#5B6478] dark:text-[#AEB9CF]">
                            {[editando.telefone ? telefoneBonito(editando.telefone) : null, editando.nome_whatsapp ? `no WhatsApp: ${editando.nome_whatsapp}` : null].filter(Boolean).join(" · ") || "Contato sem telefone"}
                        </p>
                        <input
                            autoFocus value={nomeEdit} onChange={(e) => setNomeEdit(e.target.value)} maxLength={150} aria-label="Nome do contato" placeholder="Nome do contato"
                            className="mt-4 h-12 w-full rounded-xl border border-[#C9D1DE] bg-white px-3.5 text-[16px] outline-none focus:ring-2 focus:ring-[#3D6A99]/30 dark:border-white/25 dark:bg-[#1C2334]"
                        />
                        {erroEdit && <p className="mb-0 mt-2 text-[13px] font-bold text-[#B42318] dark:text-[#FF9C92]">{erroEdit}</p>}
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            {editando.salvo && (
                                <button type="button" disabled={salvando} onClick={() => salvarNome("")} className="mr-auto h-11 rounded-xl px-3 text-sm font-bold text-[#B42318] hover:bg-[#FDECEA] disabled:opacity-50 dark:text-[#FF9C92] dark:hover:bg-white/10" title="Volta a mostrar o nome do WhatsApp">
                                    Remover nome salvo
                                </button>
                            )}
                            <button type="button" disabled={salvando} onClick={() => setEditando(null)} className="ml-auto h-11 rounded-xl border border-[#C9D1DE] bg-white px-4 text-sm font-bold disabled:opacity-50 dark:border-white/25 dark:bg-[#232B3F]">Cancelar</button>
                            <button type="submit" disabled={salvando || !nomeEdit.trim()} className="h-11 rounded-xl bg-[#313C55] px-5 text-sm font-extrabold text-white disabled:opacity-50 dark:bg-[#3D6A99]">{salvando ? "Salvando…" : "Salvar"}</button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
