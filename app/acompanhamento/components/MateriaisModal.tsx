"use client";

import React, { useEffect, useMemo, useState } from "react";
import Modal from "./Modal";
import type { MateriaisState, Registro } from "./types";
import { LOGIN_ABSOLUTE } from "./constants";

type ApiOk<T> = { sucesso: 1; data?: T; msg?: string; need_login?: 0 };
type ApiErr = { erro: 1; msg?: string; need_login?: 1 };

type SubItem = {
    id: number | string;
    item_id: number | string;
    nome: string;
    ativo: number | boolean;
    ordem: number | string;
};

type Item = {
    id: number | string;
    categoria_id: number | string;
    nome: string;
    ativo: number | boolean;
    ordem: number | string;
    subitens?: SubItem[];
};

type Categoria = {
    id: number | string;
    nome: string;
    ativo: number | boolean;
    ordem: number | string;
    itens?: Item[];
};

/**
 * ✅ Endpoint base da API (PHP)
 */
const ENDPOINT = "https://api.planoassistencialintegrado.com.br";

// ✅ ajuste se seu arquivo PHP tiver outro nome
const PHP_FILE = "materiais_admin.php";

function asBool(v: any) {
    return v === true || v === 1 || v === "1" || String(v).toLowerCase() === "true";
}
function toInt(v: any, def = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : def;
}
function byOrderThenName(a: { ordem?: any; nome?: any }, b: { ordem?: any; nome?: any }) {
    const ao = toInt(a.ordem, 0);
    const bo = toInt(b.ordem, 0);
    if (ao !== bo) return ao - bo;
    return String(a.nome ?? "").localeCompare(String(b.nome ?? ""), "pt-BR", { sensitivity: "base" });
}

type DynMat = Record<
    string,
    {
        checked: boolean;
        qtd: number;
        nome?: string;
        categoria_id?: any;
        item_id?: any;
        tipo?: "item" | "subitem" | "extra";
        raw_id?: any;
    }
>;

/* Extras da assistência (21/12/2026): o que a família pede além do pacote (cadeira, bebedouro, tenda...).
   Produtos ativos da categoria de estoque ASSISTÊNCIA. Ficam no materiais_json com a chave "extra:<produto_id>";
   ao salvar o atendimento, a OS da família recebe uma linha por extra (valor do cadastro, ajustável na OS). */
type ExtraProduto = { id: number; nome: string; valor: number; codigo?: string };
type ExtraNaOs = { produto_id: number; quantidade: number; valor_unitario: number; valor_final: number; numero_os: string; os_status: string };
const OS_API = `${ENDPOINT}/os_principal.php`;
const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function makeKey(tipo: "item" | "subitem", id: number | string) {
    return `${tipo}:${String(id)}`;
}

function normalizeMateriaisForSave(input: MateriaisState): DynMat {
    const src = ((input || {}) as any) as DynMat;
    const out: DynMat = {};

    for (const [key, value] of Object.entries(src)) {
        if (!value?.checked) continue;

        const qtd = Math.max(1, toInt(value?.qtd ?? 1, 1));

        out[key] = {
            checked: true,
            qtd,
            nome: value?.nome,
            categoria_id: value?.categoria_id,
            item_id: value?.item_id,
            tipo: value?.tipo,
            raw_id: value?.raw_id,
        };
    }

    return out;
}

function buildMateriaisJson(input: MateriaisState): string {
    try {
        return JSON.stringify(normalizeMateriaisForSave(input));
    } catch {
        return "{}";
    }
}

export default function MateriaisModal({
    open,
    setOpen,
    materiais,
    setMateriais,
    setWizardData,
    atendimentoId,
}: {
    atendimentoId?: number | string | null;
    open: boolean;
    setOpen: (b: boolean) => void;
    materiais: MateriaisState;
    setMateriais: React.Dispatch<React.SetStateAction<MateriaisState>>;
    setWizardData: React.Dispatch<React.SetStateAction<Registro>>;
}) {
    // ✅ Agora direto no PHP do domínio da API (sem passar por /api/php do Next)
    const endpoint = useMemo(() => `${ENDPOINT}/${PHP_FILE}`, []);

    const [loading, setLoading] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);
    const [needLogin, setNeedLogin] = useState(false);

    const [cats, setCats] = useState<Categoria[]>([]);
    const [catId, setCatId] = useState<string>("");

    const mat = (materiais || {}) as any as DynMat;

    // Extras da assistência: lista de produtos (preço do cadastro) e o que já está na OS da família
    const [extras, setExtras] = useState<ExtraProduto[]>([]);
    const [extrasNaOs, setExtrasNaOs] = useState<ExtraNaOs[]>([]);
    const [extrasErro, setExtrasErro] = useState<string | null>(null);
    useEffect(() => {
        if (!open) return;
        const ctrl = new AbortController();
        (async () => {
            setExtrasErro(null);
            try {
                const qs = new URLSearchParams({ extras_assistencia: "1", _: String(Date.now()) });
                const idNum = Number(atendimentoId);
                if (atendimentoId != null && Number.isFinite(idNum) && idNum > 0) qs.set("atendimento_id", String(idNum));
                const r = await fetch(`${OS_API}?${qs.toString()}`, { credentials: "include", cache: "no-store", signal: ctrl.signal });
                const j = await r.json().catch(() => null);
                if (!r.ok || !j || j.erro || j.sucesso === false) throw new Error(j?.msg || "Não foi possível carregar os extras.");
                setExtras(Array.isArray(j.dados?.produtos) ? j.dados.produtos : []);
                setExtrasNaOs(Array.isArray(j.dados?.na_os) ? j.dados.na_os : []);
            } catch (e: any) {
                if (e?.name === "AbortError") return;
                setExtras([]);
                setExtrasNaOs([]);
                setExtrasErro(e?.message || "Não foi possível carregar os extras.");
            }
        })();
        return () => ctrl.abort();
    }, [open, atendimentoId]);

    function qtdExtra(id: number) {
        const st = mat[`extra:${id}`];
        return st?.checked ? Math.max(0, toInt(st.qtd, 0)) : 0;
    }
    function mudarExtra(p: ExtraProduto, qtd: number) {
        const q = Math.max(0, Math.min(9999, Math.round(qtd)));
        const key = `extra:${p.id}`;
        setMateriais((prev) => {
            const atual = { ...(((prev || {}) as any) as DynMat) };
            if (q <= 0) delete atual[key];
            else atual[key] = { checked: true, qtd: q, nome: p.nome, tipo: "extra", raw_id: p.id };
            return atual as any;
        });
    }
    const totalExtras = useMemo(
        () => extras.reduce((t, p) => t + qtdExtra(p.id) * (Number(p.valor) || 0), 0),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [extras, mat]
    );

    // carrega árvore ao abrir
    useEffect(() => {
        if (!open) return;

        const ctrl = new AbortController();
        setNeedLogin(false);

        (async () => {
            setLoading(true);
            setMsg(null);

            try {
                // ✅ como agora é URL absoluta, não precisa de window.location.origin
                const url = new URL(endpoint);
                url.searchParams.set("op", "list");
                url.searchParams.set("all", "0");
                url.searchParams.set("_nocache", String(Date.now()));

                const r = await fetch(url.toString(), {
                    method: "GET",
                    credentials: "include",
                    cache: "no-store",
                    signal: ctrl.signal,
                });

                // ✅ se o servidor responder 401, não derruba a SPA: só mostra mensagem
                if (r.status === 401) {
                    setNeedLogin(true);
                    setMsg("Sessão expirada. Faça login novamente.");
                    setCats([]);
                    setCatId("");
                    return;
                }

                const json = (await r.json().catch(() => null)) as ApiOk<Categoria[]> | ApiErr | null;
                if (!json) throw new Error("Resposta inválida do servidor.");

                if ((json as any)?.need_login) {
                    setNeedLogin(true);
                    setMsg((json as any)?.msg || "Sessão expirada. Faça login novamente.");
                    setCats([]);
                    setCatId("");
                    return;
                }

                if (!r.ok || (json as any)?.erro) throw new Error((json as any)?.msg || "Erro ao listar materiais.");

                const data = (json as ApiOk<Categoria[]>)?.data ?? [];

                const sane = (Array.isArray(data) ? data : [])
                    .filter((c) => asBool(c.ativo))
                    .map((c) => ({
                        ...c,
                        itens: (c.itens ?? [])
                            .filter((i) => asBool(i.ativo))
                            .map((i) => ({
                                ...i,
                                subitens: (i.subitens ?? []).filter((s) => asBool(s.ativo)).sort(byOrderThenName),
                            }))
                            .sort(byOrderThenName),
                    }))
                    .sort(byOrderThenName);

                setCats(sane);

                setCatId((prev) => {
                    if (prev && sane.some((c) => String(c.id) === String(prev))) return prev;
                    return sane[0] ? String(sane[0].id) : "";
                });
            } catch (e: any) {
                if (e?.name === "AbortError") return;
                setCats([]);
                setCatId("");
                setMsg(e?.message || "Falha ao carregar.");
            } finally {
                setLoading(false);
            }
        })();

        return () => ctrl.abort();
    }, [open, endpoint]);

    const selectedCat = useMemo(() => cats.find((c) => String(c.id) === String(catId)) ?? null, [cats, catId]);
    const items = useMemo(() => selectedCat?.itens ?? [], [selectedCat]);

    const selectedCount = useMemo(() => {
        let n = 0;
        for (const v of Object.values(mat)) if (v?.checked) n++;
        return n;
    }, [mat]);

    function toggleSelection(payload: {
        key: string;
        checked: boolean;
        nome: string;
        qtd?: number;
        categoria_id?: any;
        item_id?: any;
        tipo: "item" | "subitem";
        raw_id: any;
    }) {
        setMateriais((prev) => {
            const p = ((prev || {}) as any) as DynMat;
            const prevQtd = toInt(p?.[payload.key]?.qtd ?? payload.qtd ?? 0, 0);

            const checked = payload.checked;
            const qtd = checked ? Math.max(1, prevQtd || 1) : 0;

            return {
                ...(p || {}),
                [payload.key]: {
                    checked,
                    qtd,
                    nome: payload.nome,
                    categoria_id: payload.categoria_id,
                    item_id: payload.item_id,
                    tipo: payload.tipo,
                    raw_id: payload.raw_id,
                },
            } as any;
        });
    }

    function setQty(
        key: string,
        nome: string,
        categoria_id: any,
        item_id: any,
        tipo: "item" | "subitem",
        raw_id: any,
        qtdVal: any
    ) {
        const qtd = Math.max(1, toInt(qtdVal, 1));
        setMateriais((prev) => {
            const p = ((prev || {}) as any) as DynMat;
            return {
                ...(p || {}),
                [key]: { checked: true, qtd, nome, categoria_id, item_id, tipo, raw_id },
            } as any;
        });
    }

    return (
        <Modal open={open} onClose={() => setOpen(false)} ariaLabel="Materiais" maxWidth={680}>
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h3 className="text-lg font-semibold">Materiais para Assistência</h3>
                    <p className="text-xs text-[#5B6478] dark:text-[#AEB9CF]">
                        Selecione a categoria e marque os itens com quantidade. Selecionados: {selectedCount}
                    </p>
                </div>

                <button className="rounded-md border px-3 py-2 text-xs hover:bg-[#EEF2F7] dark:hover:bg-white/10 border-[#E3E8F0] dark:border-white/[0.12]" onClick={() => setOpen(false)}>
                    Fechar
                </button>
            </div>

            {msg ? (
                <div
                    className={`mt-3 rounded-md border px-3 py-2 text-sm border-[#E3E8F0] dark:border-white/[0.12] ${needLogin ? "border-[#F2CB3F] bg-[#FCF3CC] dark:bg-[#F2CB3F]/15 text-[#313C55] dark:text-white" : "border-[#B42318]/40 dark:border-[#FF9C92]/40 bg-[#FDECEA] dark:bg-[#FF9C92]/15 text-[#B42318] dark:text-[#FF9C92]"
                        }`}
                >
                    {msg}
                    {needLogin ? (
                        <div className="mt-2">
                            <button
                                className="rounded-md bg-[#313C55] dark:bg-[#F2CB3F] px-3 py-2 text-xs text-white dark:text-[#313C55] hover:bg-[#232B40] dark:hover:bg-[#E4BC30]"
                                onClick={() => (window.location.href = LOGIN_ABSOLUTE)}
                            >
                                Ir para login
                            </button>
                        </div>
                    ) : null}
                </div>
            ) : null}

            <div className="mt-4 grid gap-3">
                {/* SELECT CATEGORIAS */}
                <div className="grid gap-1">
                    <label className="text-sm font-medium">Categoria</label>
                    <select
                        className="w-full rounded-md border px-3 py-2 text-sm disabled:opacity-60 border-[#E3E8F0] dark:border-white/[0.12]"
                        value={catId}
                        onChange={(e) => setCatId(e.target.value)}
                        disabled={loading || cats.length === 0 || needLogin}
                    >
                        {cats.length === 0 ? <option value="">Nenhuma categoria</option> : null}
                        {cats.map((c) => (
                            <option key={String(c.id)} value={String(c.id)}>
                                {c.nome}
                            </option>
                        ))}
                    </select>
                </div>

                {/* LISTA DE ITENS/SUBITENS */}
                <div className="rounded-lg border p-3 border-[#E3E8F0] dark:border-white/[0.12]">
                    {loading ? (
                        <div className="text-sm text-[#5B6478] dark:text-[#AEB9CF]">Carregando itens…</div>
                    ) : needLogin ? (
                        <div className="text-sm text-[#5B6478] dark:text-[#AEB9CF]">Faça login para carregar os materiais.</div>
                    ) : items.length === 0 ? (
                        <div className="text-sm text-[#5B6478] dark:text-[#AEB9CF]">Esta categoria não tem itens.</div>
                    ) : (
                        <div className="space-y-3">
                            {items.map((it) => {
                                const hasSubs = (it.subitens ?? []).length > 0;

                                // Se tiver subitens: renderiza subitens
                                if (hasSubs) {
                                    return (
                                        <div key={`itemwrap:${String(it.id)}`} className="rounded-md border p-2 border-[#E3E8F0] dark:border-white/[0.12]">
                                            <div className="text-sm font-medium">{it.nome}</div>

                                            <div className="mt-2 space-y-2 pl-2">
                                                {(it.subitens ?? []).map((s) => {
                                                    const key = makeKey("subitem", s.id);
                                                    const state = mat[key] ?? { checked: false, qtd: 0 };

                                                    return (
                                                        <div key={key} className="flex items-center justify-between gap-3">
                                                            <label className="inline-flex items-center gap-2">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={!!state.checked}
                                                                    onChange={(e) =>
                                                                        toggleSelection({
                                                                            key,
                                                                            checked: e.target.checked,
                                                                            nome: s.nome,
                                                                            categoria_id: it.categoria_id,
                                                                            item_id: s.item_id,
                                                                            tipo: "subitem",
                                                                            raw_id: s.id,
                                                                        })
                                                                    }
                                                                />
                                                                <span className="text-sm">{s.nome}</span>
                                                            </label>

                                                            <input
                                                                type="number"
                                                                min={1}
                                                                inputMode="numeric"
                                                                className="w-28 rounded-md border px-2 py-1 text-sm disabled:opacity-50 border-[#E3E8F0] dark:border-white/[0.12]"
                                                                disabled={!state.checked}
                                                                value={state.checked ? String(state.qtd ?? 1) : ""}
                                                                onChange={(e) =>
                                                                    setQty(key, s.nome, it.categoria_id, s.item_id, "subitem", s.id, e.target.value)
                                                                }
                                                                placeholder="Qtd"
                                                            />
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                }

                                // Sem subitens: item é selecionável
                                const key = makeKey("item", it.id);
                                const state = mat[key] ?? { checked: false, qtd: 0 };

                                return (
                                    <div key={key} className="flex items-center justify-between gap-3">
                                        <label className="inline-flex items-center gap-2">
                                            <input
                                                type="checkbox"
                                                checked={!!state.checked}
                                                onChange={(e) =>
                                                    toggleSelection({
                                                        key,
                                                        checked: e.target.checked,
                                                        nome: it.nome,
                                                        categoria_id: it.categoria_id,
                                                        item_id: it.id,
                                                        tipo: "item",
                                                        raw_id: it.id,
                                                    })
                                                }
                                            />
                                            <span className="text-sm">{it.nome}</span>
                                        </label>

                                        <input
                                            type="number"
                                            min={1}
                                            inputMode="numeric"
                                            className="w-28 rounded-md border px-2 py-1 text-sm disabled:opacity-50 border-[#E3E8F0] dark:border-white/[0.12]"
                                            disabled={!state.checked}
                                            value={state.checked ? String(state.qtd ?? 1) : ""}
                                            onChange={(e) => setQty(key, it.nome, it.categoria_id, it.id, "item", it.id, e.target.value)}
                                            placeholder="Qtd"
                                        />
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* EXTRAS PEDIDOS PELA FAMÍLIA */}
                {extras.length > 0 || extrasErro ? (
                    <div className="rounded-md border p-3 border-[#E3E8F0] dark:border-white/[0.12]">
                        <div className="flex items-baseline justify-between gap-2">
                            <div className="text-sm font-semibold">Extras pedidos pela família</div>
                            {totalExtras > 0 ? <div className="text-sm font-semibold">{brl(totalExtras)}</div> : null}
                        </div>
                        <p className="mt-0.5 text-xs text-[#5B6478] dark:text-[#AEB9CF]">
                            Entram na OS da família quando o atendimento for salvo. O valor pode ser ajustado na OS.
                        </p>
                        {extrasErro ? <div className="mt-2 text-xs text-[#B42318] dark:text-[#FF9C92]">{extrasErro}</div> : null}
                        <div className="mt-2 divide-y divide-[#E3E8F0] dark:divide-white/[0.08]">
                            {extras.map((p) => {
                                const q = qtdExtra(p.id);
                                const naOs = extrasNaOs.find((x) => Number(x.produto_id) === Number(p.id));
                                return (
                                    <div key={`extra:${p.id}`} className="flex items-center justify-between gap-3 py-2">
                                        <div className="min-w-0">
                                            <div className={`text-sm ${q > 0 ? "font-semibold" : ""}`}>{p.nome}</div>
                                            <div className="text-xs text-[#5B6478] dark:text-[#AEB9CF]">
                                                {brl(p.valor)} cada
                                                {naOs ? ` · na OS ${naOs.numero_os}: ${naOs.quantidade} × ${brl(naOs.valor_unitario)}` : ""}
                                            </div>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1">
                                            <button
                                                type="button"
                                                aria-label={`Menos ${p.nome}`}
                                                className="h-9 w-9 rounded-md border text-lg leading-none disabled:opacity-40 border-[#E3E8F0] dark:border-white/[0.12] hover:bg-[#EEF2F7] dark:hover:bg-white/10"
                                                disabled={q <= 0}
                                                onClick={() => mudarExtra(p, q - 1)}
                                            >
                                                −
                                            </button>
                                            <input
                                                type="number"
                                                min={0}
                                                inputMode="numeric"
                                                aria-label={`Quantidade de ${p.nome}`}
                                                className="h-9 w-14 rounded-md border px-1 text-center text-sm border-[#E3E8F0] dark:border-white/[0.12] bg-transparent"
                                                value={q > 0 ? String(q) : ""}
                                                placeholder="0"
                                                onChange={(e) => mudarExtra(p, toInt(e.target.value, 0))}
                                            />
                                            <button
                                                type="button"
                                                aria-label={`Mais ${p.nome}`}
                                                className="h-9 w-9 rounded-md border text-lg leading-none border-[#E3E8F0] dark:border-white/[0.12] hover:bg-[#EEF2F7] dark:hover:bg-white/10"
                                                onClick={() => mudarExtra(p, q + 1)}
                                            >
                                                +
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : null}

                {/* BOTÕES */}
                <div className="mt-1 flex justify-end gap-2">
                    <button className="rounded-md border px-3 py-2 text-sm hover:bg-[#EEF2F7] dark:hover:bg-white/10 border-[#E3E8F0] dark:border-white/[0.12]" onClick={() => setOpen(false)}>
                        Cancelar
                    </button>

                    <button
                        className="rounded-md bg-[#313C55] dark:bg-[#F2CB3F] px-3 py-2 text-sm text-white dark:text-[#313C55] hover:bg-[#232B40] dark:hover:bg-[#E4BC30] disabled:opacity-60"
                        disabled={needLogin}
                        onClick={() => {
                            const materiaisJson = buildMateriaisJson(materiais);

                            setWizardData((d) => ({
                                ...(d as any),

                                // ✅ Mantém o objeto usado pelo front.
                                materiais,

                                // ✅ Campo que o informativo.php salva no banco.
                                materiais_json: materiaisJson,

                                // ✅ Escopo especial para o page.tsx:
                                // quando o próximo "Salvar" do Wizard acontecer,
                                // o backend deve validar/salvar somente materiais_json,
                                // e não a aba Itens inteira.
                                _wizard_restrict_ids: ["materiais_json"],
                                _wizard_modal_restrict_ids: ["materiais_json"],
                                _wizard_modal_scope: "materiais",
                                _wizard_modal_dirty_at: Date.now(),
                            } as Registro));

                            setOpen(false);
                        }}
                    >
                        Salvar Materiais
                    </button>
                </div>
            </div>
        </Modal>
    );
}
