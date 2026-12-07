"use client";

/**
 * Contador de não lidas do Messenger para o MENU (barra do computador e barra de baixo do celular).
 *
 * Como usar no componente do menu, ao lado do item Messenger:
 *     import ContadorMenu from "@/components/messenger/ContadorMenu";
 *     ... <span>Messenger</span> <ContadorMenu />
 *
 * Usa a mesma conexão de tempo real da tela (tempoReal.ts): não abre uma segunda conexão.
 * No app instalado, também mostra o número no ícone (onde o aparelho permite).
 *
 * 07/12/2026 — UMA consulta compartilhada para a página inteira.
 *   Antes, cada lugar que usava useNaoLidas() (menu, barra do celular, tela inicial...) consultava o servidor
 *   por conta própria: o log da API mostrou o nao_lidas_total pedido 3 a 5 vezes no mesmo segundo.
 *   Agora todos leem o mesmo valor, buscado uma vez só. O que a função devolve e quando atualiza não mudou:
 *   - na abertura, nos eventos do Messenger (mensagem, leitura, conversa, mensagem_apagada) e ao marcar como lida;
 *   - a cada 30 s com a aba visível (antes também com a aba escondida; agora atualiza ao voltar para a aba);
 *   - se o servidor responder 401 (login vencido), 429 ou 503 (servidor cheio), espera antes de tentar de novo.
 */
import React, { useEffect, useState } from "react";
import { msgGet } from "./api";
import { ouvir, ouvirSeguranca } from "./tempoReal";

export type NaoLidas = { total: number; fila: number; grupos_com_novas: number; carregado?: boolean };

/* ------------------------------------------------------------------ */
/* Consulta compartilhada (um único valor para todos os componentes)   */
/* ------------------------------------------------------------------ */

const INTERVALO_MS = 30_000; // atualização de segurança (igual ao de antes)
const JUNTAR_MS = 600; // junta vários eventos seguidos numa consulta (igual ao de antes)
const REUSO_MS = 3_000; // quem chega logo depois de uma consulta usa o resultado dela
const ESPERA_LOGIN_MS = 60_000; // 401: login vencido
const ESPERA_SERVIDOR_MS = 30_000; // 429 / 5xx: servidor cheio ou fora

type Assinante = (n: NaoLidas) => void;

const loja = {
    valor: { total: 0, fila: 0, grupos_com_novas: 0 } as NaoLidas,
    assinantes: new Set<Assinante>(),
    emAndamento: null as Promise<void> | null,
    ultimaBusca: 0,
    esperarAte: 0,
    timerJuntar: null as ReturnType<typeof setTimeout> | null,
    intervalo: null as ReturnType<typeof setInterval> | null,
    desligar: null as (() => void) | null,
};

function avisarTodos() {
    loja.assinantes.forEach((f) => {
        try {
            f(loja.valor);
        } catch {
            /* um componente com erro não atrapalha os outros */
        }
    });
}

function esperaPorErro(e: any): number {
    const status = Number(e?.status || 0);
    const msg = String(e?.message || "");
    if (status === 401 || /sess[aã]o expirada/i.test(msg)) return ESPERA_LOGIN_MS;
    if (status === 429 || status >= 500) return ESPERA_SERVIDOR_MS;
    return 0;
}

function abaEscondida(): boolean {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/** Busca o total no servidor uma vez só, mesmo que vários componentes peçam ao mesmo tempo. */
function buscarAgora(): Promise<void> {
    if (loja.emAndamento) return loja.emAndamento;
    if (Date.now() < loja.esperarAte) return Promise.resolve();
    loja.emAndamento = (async () => {
        try {
            const d = await msgGet<NaoLidas>("nao_lidas_total", {}, false);
            loja.valor = { ...d, carregado: true };
            avisarTodos();
            const nav: any = typeof navigator !== "undefined" ? navigator : null;
            if (nav?.setAppBadge) (d.total > 0 ? nav.setAppBadge(d.total) : nav.clearAppBadge?.())?.catch?.(() => {});
        } catch (e) {
            /* sem sessão ou sem permissão: fica como está (zerado no início) */
            const espera = esperaPorErro(e);
            if (espera) loja.esperarAte = Date.now() + espera;
        } finally {
            loja.ultimaBusca = Date.now();
            loja.emAndamento = null;
        }
    })();
    return loja.emAndamento;
}

/** Junta pedidos seguidos (eventos, marcar como lida) numa consulta só. */
function agendarBusca(ms: number = JUNTAR_MS) {
    if (loja.timerJuntar) clearTimeout(loja.timerJuntar);
    loja.timerJuntar = setTimeout(() => {
        loja.timerJuntar = null;
        void buscarAgora();
    }, ms);
}

function aoMarcarLida() {
    agendarBusca();
}

function aoMudarVisibilidade() {
    // voltou para a aba: atualiza na hora (se não consultou agora há pouco)
    if (!abaEscondida() && Date.now() - loja.ultimaBusca > REUSO_MS) void buscarAgora();
}

/** Liga as consultas quando o primeiro componente aparece. */
function ligar() {
    const pararEventos = ouvir((e) => {
        if (["mensagem", "leitura", "conversa", "mensagem_apagada"].includes(e.nome)) agendarBusca();
    });
    const pararSeguranca = ouvirSeguranca((ativo) => {
        if (loja.intervalo) clearInterval(loja.intervalo);
        loja.intervalo = ativo
            ? setInterval(() => {
                  if (!abaEscondida()) void buscarAgora();
              }, INTERVALO_MS)
            : null;
    });
    window.addEventListener("messenger:lida", aoMarcarLida);
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    loja.desligar = () => {
        pararEventos();
        pararSeguranca();
        if (loja.intervalo) clearInterval(loja.intervalo);
        loja.intervalo = null;
        if (loja.timerJuntar) clearTimeout(loja.timerJuntar);
        loja.timerJuntar = null;
        window.removeEventListener("messenger:lida", aoMarcarLida);
        document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
}

/** Desliga quando o último componente sai da tela. */
function desligarSeNinguem() {
    if (loja.assinantes.size === 0 && loja.desligar) {
        loja.desligar();
        loja.desligar = null;
    }
}

/* ------------------------------------------------------------------ */

/** `ativo = false` não consulta nada (ex.: usuário sem a página messenger). */
export function useNaoLidas(ativo: boolean = true): NaoLidas {
    const [n, setN] = useState<NaoLidas>(() => loja.valor);
    useEffect(() => {
        if (!ativo) return;
        const assinante: Assinante = (v) => setN(v);
        loja.assinantes.add(assinante);
        if (!loja.desligar) ligar();
        // já tem um valor recente? usa ele; senão busca (uma vez só, mesmo com vários componentes)
        if (loja.valor.carregado) setN(loja.valor);
        if (!loja.valor.carregado || Date.now() - loja.ultimaBusca > REUSO_MS) void buscarAgora();
        return () => {
            loja.assinantes.delete(assinante);
            desligarSeNinguem();
        };
    }, [ativo]);
    return n;
}

export default function ContadorMenu({ className = "" }: { className?: string }) {
    const { total, fila } = useNaoLidas();
    const valor = total + fila;
    if (valor <= 0) return null;
    return (
        <span
            className={`inline-flex min-w-[22px] items-center justify-center rounded-full bg-[#F2CB3F] px-2 text-xs font-extrabold text-[#313C55] ${className}`}
            aria-label={`${valor} mensagens não lidas`}
        >
            {valor > 99 ? "99+" : valor}
        </span>
    );
}
