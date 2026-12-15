"use client";

import React, { useState } from "react";
import "../estoque/components/estoque.css";
import { Janela } from "../estoque/components/ui/Janela";
import { imprimirEtiquetas, valorBRL, type EtqDeposito } from "@/lib/etiquetas";

// Etiquetas de depósito da Entrada de Mercadoria (15/12/2026): ao concluir uma entrada (ou pelo botão "Etiquetas"
// da entrada já lançada) abre esta janela com uma etiqueta por unidade; a quantidade pode ser ajustada antes de imprimir.

export type LinhaEtiqueta = { k: string; nome: string; codigo: string; valor: number | null; qtd: number };

export function JanelaImprimirDeposito({
    m,
    titulo = "Etiquetas de depósito",
    sub,
    linhas,
    aoFechar,
}: {
    m: boolean;
    titulo?: string;
    sub?: string;
    linhas: LinhaEtiqueta[];
    aoFechar: () => void;
}) {
    const [qtd, setQtd] = useState<Record<string, string>>(() => Object.fromEntries(linhas.map((l) => [l.k, String(l.qtd)])));
    const [erro, setErro] = useState("");
    const [busy, setBusy] = useState(false);
    const n = (k: string) => Math.max(0, Math.min(500, parseInt(qtd[k] || "0", 10) || 0));
    const total = linhas.reduce((a, l) => a + (l.codigo ? n(l.k) : 0), 0);
    const semCodigo = linhas.filter((l) => !l.codigo);

    const imprimir = async () => {
        const itens: EtqDeposito[] = [];
        for (const l of linhas) {
            if (!l.codigo) continue;
            for (let i = 0; i < n(l.k); i++) itens.push({ nome: l.nome, codigo: l.codigo, valor: l.valor });
        }
        if (!itens.length) return setErro("Nenhuma etiqueta para imprimir.");
        setErro("");
        setBusy(true);
        try {
            await imprimirEtiquetas("deposito", itens);
        } catch (e: unknown) {
            setErro(e instanceof Error ? e.message : "Não foi possível abrir a impressão.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Janela
            m={m}
            titulo={titulo}
            sub={sub ?? "Uma etiqueta por unidade · 80 × 40 mm na Elgin"}
            aoFechar={aoFechar}
            rodape={
                <>
                    <button type="button" className="btn" onClick={aoFechar}>
                        Fechar
                    </button>
                    <button type="button" className="btn pri" onClick={() => void imprimir()} disabled={busy || total === 0}>
                        {total === 1 ? "Imprimir 1 etiqueta" : `Imprimir ${total} etiquetas`}
                    </button>
                </>
            }
        >
            {erro ? (
                <div className="msg-err" role="alert">
                    {erro}
                </div>
            ) : null}
            {semCodigo.length ? (
                <div className="msg-err" role="status">
                    Sem código de barras no cadastro (não sai etiqueta): {semCodigo.map((l) => l.nome).join(", ")}.
                </div>
            ) : null}
            <span className="itb">
                <span className="ih">
                    <span>Produto</span>
                    <span style={{ textAlign: "right" }}>Etiquetas</span>
                </span>
                {linhas.map((l) => (
                    <span className="ir" key={l.k} style={{ alignItems: "center" }}>
                        <span className="itn">
                            {l.nome}
                            <span className="sm" style={{ display: "block" }}>
                                {l.codigo || "sem código"}
                                {l.valor != null ? ` · ${valorBRL(l.valor)}` : ""}
                            </span>
                        </span>
                        <input
                            className="inp numi"
                            inputMode="numeric"
                            aria-label={`Etiquetas de ${l.nome}`}
                            value={qtd[l.k] ?? ""}
                            disabled={!l.codigo}
                            onChange={(e) => setQtd((q) => ({ ...q, [l.k]: e.target.value.replace(/\D/g, "").slice(0, 3) }))}
                            style={{ width: "72px", textAlign: "right" }}
                        />
                    </span>
                ))}
            </span>
            <p className="sm" style={{ margin: 0 }}>
                Na janela de impressão, escolha a Elgin L42 e deixe as margens em &quot;Nenhuma&quot;.
            </p>
        </Janela>
    );
}
