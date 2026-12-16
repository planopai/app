"use client";

// Etiquetas (15/12/2026) — Requisições e Estoque › Estoque › Etiquetas (chave etiquetas).
// Três etiquetas aprovadas no canvas "Etiquetas de produtos PAI":
//   Showroom de urnas (cartão 75 × 135 mm, 4 por folha A4, frente e verso) · Mostruário (roupas e coroas, 80 × 40 mm)
//   · Depósito (80 × 40 mm). Os textos (nome de vitrine, variação, frase e linha) vêm do catálogo (catalogo_produto),
//   lidos pelo etiquetas_01.php. A impressão abre a janela do navegador (lib/etiquetas.ts).

import React, { useCallback, useEffect, useMemo, useState } from "react";
import "../estoque/components/estoque.css";
import { useIsMobile } from "@/hooks/use-mobile";
import { Ic } from "../estoque/components/ui/Icones";
import { CampoBusca, useBuscaLista, type OpcaoBusca } from "../estoque/components/ui/BuscaLista";
import { Segmentado } from "../estoque/components/ui/Controles";
import { BarcodeScannerModal } from "../estoque/components/ui/LeitorCodigo";
import { applyCacheBuster } from "../estoque/components/versao";
import { documentoEtiquetas, imprimirEtiquetas, valorBRL, type EtqDeposito, type EtqMostruario, type EtqShowroom, type TipoEtiqueta } from "@/lib/etiquetas";

const URL_ETQ = "https://api.planoassistencialintegrado.com.br/etiquetas_01.php";

type ProdEtq = {
    id: number;
    nome_estoque: string;
    nome_vitrine: string;
    nome: string;
    variacao: string;
    frase: string;
    linha: string;
    fabricante: string;
    categoria: string;
    urna: boolean;
    codigo_barras: string;
    valor: number | null;
    saldo: number;
};
type ItemFila = { id: number; q: string };

const TIPOS: Array<{ k: TipoEtiqueta; l: string; d: string }> = [
    { k: "showroom", l: "Showroom de urnas", d: "Cartão com cordão, frente e verso · 4 por folha A4 na impressora comum" },
    { k: "mostruario", l: "Mostruário", d: "Roupas e coroas · adesiva 80 × 40 mm na Elgin" },
    { k: "deposito", l: "Depósito", d: "Nome do estoque, valor e código · adesiva 80 × 40 mm na Elgin" },
];

function paraEtiqueta(tipo: TipoEtiqueta, p: ProdEtq): EtqDeposito | EtqMostruario | EtqShowroom {
    if (tipo === "deposito") return { nome: p.nome_estoque, codigo: p.codigo_barras, valor: p.valor };
    if (tipo === "mostruario") return { nome: p.nome, variacao: p.variacao, frase: p.frase, codigo: p.codigo_barras };
    return { nome: p.nome, linha: p.linha, frase: p.frase, codigo: p.codigo_barras, fabricante: p.fabricante };
}

/** O que falta no cadastro para a etiqueta sair completa. */
function faltas(tipo: TipoEtiqueta, p: ProdEtq): string[] {
    const f: string[] = [];
    if (!p.codigo_barras) f.push("código de barras");
    if (tipo === "deposito" && p.valor == null) f.push("valor");
    if (tipo !== "deposito" && !p.nome_vitrine) f.push("nome de vitrine (usa o automático)");
    if (tipo !== "deposito" && !p.frase) f.push("frase");
    if (tipo === "mostruario" && !p.variacao) f.push("variação");
    if (tipo === "showroom" && !p.linha) f.push("linha");
    return f;
}

function Previa({ tipo, itens }: { tipo: TipoEtiqueta; itens: Array<EtqDeposito | EtqMostruario | EtqShowroom> }) {
    const html = useMemo(
        // Só na prévia: um contorno tracejado separa cada etiqueta/folha (não vai para a impressão).
        () => documentoEtiquetas(tipo, itens).replace("</style>", "@media screen{.pg{outline:1px dashed #C9D1DC;outline-offset:-1px}}</style>"),
        [tipo, itens],
    );
    // 80 × 40 mm = 302 × 151 px; folha do showroom 210 × 288 mm = 794 × 1089 px. Mostra todas as etiquetas da fila, uma embaixo da outra
    // (no showroom: cada folha de frentes seguida da folha de versos).
    const [w, h, esc] = tipo === "showroom" ? [794, 1089, 0.42] : [302, 151, 1.4]; // folha de 210 × 288 mm (lib/etiquetas.ts)
    const paginas = tipo === "showroom" ? Math.ceil(itens.length / 4) * 2 : itens.length;
    const alturaTotal = h * Math.max(1, paginas);
    const visivel = Math.min(alturaTotal * esc, tipo === "showroom" ? h * esc : 151 * 1.4 * 3 + 8);
    return (
        <div style={{ width: `${w * esc + (alturaTotal * esc > visivel ? 12 : 0)}px`, height: `${visivel}px`, overflowY: alturaTotal * esc > visivel ? "auto" : "hidden", overflowX: "hidden", borderRadius: "8px", boxShadow: "0 0 0 1px var(--line, #E3E8F0)", background: "#fff", flex: "none" }}>
            <div style={{ width: `${w * esc}px`, height: `${alturaTotal * esc}px`, overflow: "hidden" }}>
                <iframe title="Prévia das etiquetas" srcDoc={html} scrolling="no" style={{ width: `${w}px`, height: `${alturaTotal}px`, border: 0, transform: `scale(${esc})`, transformOrigin: "0 0", pointerEvents: "none" }} />
            </div>
        </div>
    );
}

export default function Page() {
    const m = useIsMobile();
    const [tipo, setTipo] = useState<TipoEtiqueta>("showroom");
    const [prods, setProds] = useState<ProdEtq[]>([]);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState("");
    const [msg, setMsg] = useState("");
    const [filas, setFilas] = useState<Record<TipoEtiqueta, ItemFila[]>>({ showroom: [], mostruario: [], deposito: [] });
    const [sel, setSel] = useState<number | null>(null);
    const [scan, setScan] = useState(false);
    const [busy, setBusy] = useState(false);

    const carregar = useCallback(async () => {
        setCarregando(true);
        setErro("");
        try {
            const u = new URL(URL_ETQ);
            u.searchParams.set("lista", "1");
            applyCacheBuster(u);
            const r = await fetch(u.toString(), { cache: "no-store", credentials: "include" });
            const j = await r.json().catch(() => null);
            if (!j || j.erro) throw new Error(j?.msg || `Não foi possível carregar os produtos (${r.status}).`);
            setProds(j.dados.produtos || []);
        } catch (e: unknown) {
            setErro(e instanceof Error ? e.message : "Não foi possível carregar os produtos.");
        } finally {
            setCarregando(false);
        }
    }, []);
    useEffect(() => {
        void carregar();
    }, [carregar]);

    const porId = useMemo(() => new Map(prods.map((p) => [p.id, p])), [prods]);
    const doTipo = useMemo(() => prods.filter((p) => (tipo === "showroom" ? p.urna : tipo === "mostruario" ? !p.urna : true)), [prods, tipo]);
    const opcoes: OpcaoBusca[] = useMemo(
        () =>
            doTipo.map((p) => ({
                id: p.id,
                n: tipo === "deposito" ? p.nome_estoque : `${p.nome}${p.variacao ? ` · ${p.variacao}` : ""}`,
                busca: `${p.nome_estoque} ${p.codigo_barras}`,
                info: `${tipo === "deposito" ? "" : `${p.nome_estoque} · `}saldo ${Math.round(p.saldo)}`,
            })),
        [doTipo, tipo],
    );

    const fila = filas[tipo];
    const adicionar = (id: number) => {
        setFilas((f) => {
            const at = f[tipo];
            const ja = at.find((i) => i.id === id);
            const nova = ja ? at.map((i) => (i.id === id ? { ...i, q: String(Math.min(500, (parseInt(i.q, 10) || 0) + 1)) } : i)) : [...at, { id, q: "1" }];
            return { ...f, [tipo]: nova };
        });
        setSel(null);
        setErro("");
    };
    const busca = useBuscaLista(opcoes, sel, (id) => {
        if (id != null) adicionar(Number(id));
    });
    const lerCodigo = (codigo: string) => {
        setScan(false);
        const p = doTipo.find((x) => x.codigo_barras === codigo.trim());
        if (!p) return setErro(`Código ${codigo} não encontrado${tipo === "showroom" ? " entre as urnas" : tipo === "mostruario" ? " entre roupas e coroas" : ""}.`);
        adicionar(p.id);
    };
    const mudarQ = (id: number, v: string) => setFilas((f) => ({ ...f, [tipo]: f[tipo].map((i) => (i.id === id ? { ...i, q: v.replace(/\D/g, "").slice(0, 3) } : i)) }));
    const tirar = (id: number) => setFilas((f) => ({ ...f, [tipo]: f[tipo].filter((i) => i.id !== id) }));
    const qtd = (i: ItemFila) => Math.max(0, Math.min(500, parseInt(i.q, 10) || 0));

    const linhas = fila.map((i) => ({ i, p: porId.get(i.id) })).filter((x): x is { i: ItemFila; p: ProdEtq } => !!x.p);
    const total = linhas.reduce((a, x) => a + (x.p.codigo_barras ? qtd(x.i) : 0), 0);
    // Tudo o que vai para a impressora, na ordem da fila (a prévia mostra o mesmo; até 200 para não pesar a tela).
    const itensFila = useMemo(() => {
        const out: Array<EtqDeposito | EtqMostruario | EtqShowroom> = [];
        for (const { i, p } of linhas) {
            if (!p.codigo_barras) continue;
            for (let k = 0; k < qtd(i); k++) out.push(paraEtiqueta(tipo, p));
        }
        return out;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fila, porId, tipo]);
    const itensPrevia = useMemo(() => itensFila.slice(0, 200), [itensFila]);

    const imprimir = async () => {
        const itens = itensFila;
        if (!itens.length) return setErro("Nenhuma etiqueta para imprimir.");
        setBusy(true);
        setErro("");
        try {
            await imprimirEtiquetas(tipo, itens);
            setMsg(tipo === "showroom" ? `${itens.length} ${itens.length === 1 ? "cartão" : "cartões"} enviados para a impressão (${Math.ceil(itens.length / 4) * 2} páginas A4, frente e verso).` : `${itens.length} ${itens.length === 1 ? "etiqueta enviada" : "etiquetas enviadas"} para a impressão.`);
        } catch (e: unknown) {
            setErro(e instanceof Error ? e.message : "Não foi possível abrir a impressão.");
        } finally {
            setBusy(false);
        }
    };

    const t = TIPOS.find((x) => x.k === tipo)!;

    const corpo = (
        <>
            <Segmentado opcoes={TIPOS.map((x) => ({ l: x.l, on: x.k === tipo, go: () => (setTipo(x.k), setSel(null), setErro("")) }))} />
            <p className="sm" style={{ margin: 0 }}>
                {t.d}
            </p>
            {erro ? (
                <div className="msg-err" role="alert">
                    {erro}
                </div>
            ) : null}
            {msg ? (
                <div className="msg-ok" role="status" style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span style={{ flex: "1" }}>{msg}</span>
                    <button type="button" className="lnk" onClick={() => setMsg("")}>
                        Fechar
                    </button>
                </div>
            ) : null}
            {carregando && !prods.length ? <div className="sm">Carregando produtos…</div> : null}

            <div>
                <p className="flbl">Produto</p>
                <CampoBusca b={busca} rotulo="Produto" placeholder={tipo === "showroom" ? "Digite o nome ou o código da urna" : "Digite o nome ou o código"} m={m} aoLer={() => setScan(true)} />
            </div>

            <div style={{ display: "flex", gap: m ? "16px" : "24px", alignItems: "flex-start", flexDirection: m ? "column" : "row" }}>
                <div style={{ flex: "1", minWidth: 0, width: "100%" }}>
                    {linhas.length ? (
                        <span className="itb">
                            <span className="ih">
                                <span>Na fila</span>
                                <span style={{ textAlign: "right" }}>{tipo === "showroom" ? "Cartões" : "Etiquetas"}</span>
                            </span>
                            {linhas.map(({ i, p }) => {
                                const f = faltas(tipo, p);
                                return (
                                    <span className="ir" key={p.id} style={{ alignItems: "center", gap: "8px" }}>
                                        <span className="itn">
                                            {tipo === "deposito" ? p.nome_estoque : p.nome}
                                            <span className="sm" style={{ display: "block" }}>
                                                {tipo === "deposito"
                                                    ? `${p.codigo_barras || "sem código"} · ${p.valor != null ? valorBRL(p.valor) : "sem valor"}`
                                                    : [tipo === "showroom" && p.linha ? `Linha ${p.linha}` : "", tipo === "mostruario" ? p.variacao : "", p.frase ? `“${p.frase}”` : "", p.codigo_barras].filter(Boolean).join(" · ")}
                                            </span>
                                            {f.length ? (
                                                <span className="sm" style={{ display: "block", color: "var(--warn, #9A6B00)" }}>
                                                    Falta no catálogo: {f.join(", ")}
                                                </span>
                                            ) : null}
                                        </span>
                                        <input className="inp numi" inputMode="numeric" aria-label={`Quantidade de ${p.nome}`} value={i.q} disabled={!p.codigo_barras} onChange={(e) => mudarQ(p.id, e.target.value)} style={{ width: "64px", textAlign: "right" }} />
                                        <button type="button" className="btn sq" onClick={() => tirar(p.id)} aria-label={`Tirar ${p.nome} da fila`}>
                                            <Ic n="lixeira" />
                                        </button>
                                    </span>
                                );
                            })}
                        </span>
                    ) : (
                        <p className="sm" style={{ margin: 0 }}>
                            Escolha os produtos acima ou leia o código de barras. Cada um entra na fila com 1 {tipo === "showroom" ? "cartão" : "etiqueta"}.
                        </p>
                    )}
                </div>
                {itensPrevia.length ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", alignItems: m ? "flex-start" : "flex-end" }}>
                        <p className="flbl" style={{ margin: 0 }}>
                            Prévia · {tipo === "showroom" ? `${itensPrevia.length} ${itensPrevia.length === 1 ? "cartão" : "cartões"}, frentes e versos` : `${itensPrevia.length} ${itensPrevia.length === 1 ? "etiqueta" : "etiquetas"}`}
                            {itensFila.length > itensPrevia.length ? ` (mostrando ${itensPrevia.length} de ${itensFila.length})` : ""}
                        </p>
                        <Previa tipo={tipo} itens={itensPrevia} />
                    </div>
                ) : null}
            </div>

            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end" }}>
                <span className="sm" style={{ flex: "1", minWidth: "220px" }}>
                    {tipo === "showroom" ? "Impressora comum, papel A4 grosso, frente e verso pela borda longa. No Safari, desmarque “Imprimir cabeçalhos e rodapés”." : "Escolha a Elgin L42 e deixe as margens em “Nenhuma”. No Safari, desmarque “Imprimir cabeçalhos e rodapés”."}
                </span>
                {linhas.length ? (
                    <button type="button" className="btn" onClick={() => setFilas((f) => ({ ...f, [tipo]: [] }))}>
                        Limpar fila
                    </button>
                ) : null}
                <button type="button" className="btn pri" onClick={() => void imprimir()} disabled={busy || total === 0}>
                    <Ic n="etiqueta" />
                    {total === 0 ? "Imprimir" : tipo === "showroom" ? `Imprimir ${total} ${total === 1 ? "cartão" : "cartões"}` : `Imprimir ${total} ${total === 1 ? "etiqueta" : "etiquetas"}`}
                </button>
            </div>
            <BarcodeScannerModal open={scan} title="Ler código de barras" onClose={() => setScan(false)} onDetected={lerCodigo} />
        </>
    );

    return (
        <main className={m ? "estq m [contain:inline-size]" : "estq [contain:inline-size]"} style={{ minHeight: "100dvh", background: "var(--page)" }}>
            {m ? (
                <>
                    <div style={{ padding: "16px 16px 8px", display: "flex", alignItems: "center", gap: "8px" }}>
                        <h1 style={{ margin: 0, flex: "1", fontSize: "24px", fontWeight: 800, lineHeight: 1.15 }}>Etiquetas</h1>
                        <button type="button" className="btn sq" onClick={() => void carregar()} aria-label="Atualizar">
                            <Ic n="atualizar" />
                        </button>
                    </div>
                    <div style={{ padding: "12px 16px 20px", display: "flex", flexDirection: "column", gap: "12px" }}>{corpo}</div>
                </>
            ) : (
                <div style={{ padding: "28px 40px 48px", boxSizing: "border-box" }}>
                    <div style={{ maxWidth: "1160px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "16px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                            <h1 style={{ margin: "0", flex: "1", minWidth: "240px", fontSize: "28px", fontWeight: "800" }}>Etiquetas</h1>
                            <button type="button" className="btn" onClick={() => void carregar()} aria-label="Atualizar" style={{ width: "44px", padding: "0" }}>
                                <Ic n="atualizar" />
                            </button>
                        </div>
                        {corpo}
                    </div>
                </div>
            )}
        </main>
    );
}
