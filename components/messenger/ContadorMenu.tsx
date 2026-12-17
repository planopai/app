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
 *
 * 17/12/2026 — UMA consulta para o NAVEGADOR inteiro (todas as abas e quadros do app).
 *   O log da API (17/12, 09h–12h) mostrou o nao_lidas_total como o pedido mais feito do Messenger (1.650 em 3 h):
 *   cada aba/quadro aberto recebia o mesmo aviso da Ably e consultava o servidor ao mesmo tempo.
 *   Agora a aba que consulta primeiro marca "estou buscando" (localStorage) e repassa o resultado às outras
 *   (BroadcastChannel). As outras só esperam; se o resultado não chegar em 4 s, consultam elas mesmas.
 *   O aviso "leitura" deixou de disparar consulta: o servidor só o manda aos OUTROS participantes (quando um colega
 *   lê), e isso não muda as minhas não lidas.
 *   Sem BroadcastChannel/localStorage (navegador antigo ou modo restrito), cada aba consulta sozinha, como antes.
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

const CANAL_ABAS = "pai-messenger-naolidas"; // repasse do resultado entre abas/quadros deste navegador
const CHAVE_BUSCA = "pai.messenger.naolidas.busca"; // quando alguma aba começou a última consulta
const ESPERA_OUTRA_ABA_MS = 4_000; // outra aba está buscando: espera o resultado até aqui
const ESPALHAR_MS = 400; // atraso aleatório extra, para as abas não consultarem no mesmo milissegundo

const loja = {
    valor: { total: 0, fila: 0, grupos_com_novas: 0 } as NaoLidas,
    assinantes: new Set<Assinante>(),
    emAndamento: null as Promise<void> | null,
    ultimaBusca: 0,
    esperarAte: 0,
    timerJuntar: null as ReturnType<typeof setTimeout> | null,
    intervalo: null as ReturnType<typeof setInterval> | null,
    desligar: null as (() => void) | null,
    inicioDoValor: 0, // quando começou a consulta que gerou o valor atual (desta aba ou de outra)
    pedidoEm: 0, // desde quando esta aba precisa de um valor novo (0 = não precisa)
    timerEspera: null as ReturnType<typeof setTimeout> | null,
    canal: null as BroadcastChannel | null,
};

function uidAtual(): string {
    if (typeof document === "undefined") return "";
    const m = document.cookie.match(/(?:^|;\s*)pai_uid=([^;]*)/);
    return m ? decodeURIComponent(m[1]).trim() : "";
}

/** Outra aba começou a consultar em `em` (ms). 0 = ninguém / sem localStorage. */
function buscaDeOutraAba(): number {
    try {
        const j = JSON.parse(localStorage.getItem(CHAVE_BUSCA) || "null");
        if (!j || j.uid !== uidAtual()) return 0;
        return Number(j.em) || 0;
    } catch {
        return 0;
    }
}

function marcarBusca(em: number) {
    try {
        localStorage.setItem(CHAVE_BUSCA, JSON.stringify({ em, uid: uidAtual() }));
    } catch {
        /* sem localStorage: segue sozinha */
    }
}

/** Valor novo (desta aba ou de outra): guarda e avisa a tela, se for mais recente que o atual. */
function aplicarValor(v: NaoLidas, inicio: number, deOutraAba: boolean) {
    if (inicio < loja.inicioDoValor) return; // chegou um resultado mais velho que o que já temos
    loja.valor = { total: Number(v.total) || 0, fila: Number(v.fila) || 0, grupos_com_novas: Number(v.grupos_com_novas) || 0, carregado: true };
    loja.inicioDoValor = inicio;
    loja.ultimaBusca = Date.now();
    if (loja.pedidoEm && inicio >= loja.pedidoEm) {
        // o valor já é de depois do evento que esta aba recebeu: não precisa consultar
        loja.pedidoEm = 0;
        if (loja.timerJuntar) clearTimeout(loja.timerJuntar);
        loja.timerJuntar = null;
        if (loja.timerEspera) clearTimeout(loja.timerEspera);
        loja.timerEspera = null;
    }
    avisarTodos();
    if (!deOutraAba) {
        const nav: any = typeof navigator !== "undefined" ? navigator : null;
        const total = loja.valor.total;
        if (nav?.setAppBadge) (total > 0 ? nav.setAppBadge(total) : nav.clearAppBadge?.())?.catch?.(() => {});
        try {
            loja.canal?.postMessage({ uid: uidAtual(), valor: loja.valor, inicio });
        } catch {
            /* canal fechado */
        }
    }
}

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
    const inicio = Date.now();
    marcarBusca(inicio);
    loja.emAndamento = (async () => {
        try {
            const d = await msgGet<NaoLidas>("nao_lidas_total", {}, false);
            aplicarValor(d, inicio, false);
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

/**
 * Hora de consultar (depois de juntar os eventos): se outra aba já começou uma consulta depois do evento,
 * espera o resultado dela; senão consulta.
 */
function executarPedido() {
    const pedido = loja.pedidoEm;
    if (!pedido) return; // outra aba já mandou um valor novo
    if (loja.inicioDoValor >= pedido) {
        loja.pedidoEm = 0;
        return;
    }
    const outra = buscaDeOutraAba();
    if (loja.canal && outra >= pedido && Date.now() - outra < ESPERA_OUTRA_ABA_MS) {
        if (loja.timerEspera) clearTimeout(loja.timerEspera);
        loja.timerEspera = setTimeout(() => {
            loja.timerEspera = null;
            // o resultado da outra aba não chegou (fechou, caiu...): consulta esta mesma
            if (loja.pedidoEm && loja.inicioDoValor < loja.pedidoEm) consultarParaOPedido();
        }, ESPERA_OUTRA_ABA_MS);
        return;
    }
    consultarParaOPedido();
}

/**
 * Consulta e confere se o resultado cobre o pedido. Se a consulta que respondeu já estava em andamento ANTES do
 * evento (valor velho), consulta mais uma vez. Se deu erro, desiste, como antes (a próxima atualização resolve).
 */
function consultarParaOPedido() {
    const antes = loja.inicioDoValor;
    void buscarAgora().then(() => {
        if (!loja.pedidoEm) return;
        if (loja.inicioDoValor >= loja.pedidoEm) {
            loja.pedidoEm = 0;
            return;
        }
        const veioValor = loja.inicioDoValor > antes;
        if (veioValor && !loja.timerJuntar && !loja.timerEspera) agendarBusca();
        else if (!veioValor && !loja.timerJuntar && !loja.timerEspera) loja.pedidoEm = 0;
    });
}

/** Junta pedidos seguidos (eventos, marcar como lida) numa consulta só. */
function agendarBusca(ms: number = JUNTAR_MS) {
    if (!loja.pedidoEm) loja.pedidoEm = Date.now();
    if (loja.timerJuntar) clearTimeout(loja.timerJuntar);
    const espalhar = loja.canal ? Math.floor(Math.random() * ESPALHAR_MS) : 0;
    loja.timerJuntar = setTimeout(() => {
        loja.timerJuntar = null;
        executarPedido();
    }, ms + espalhar);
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
    // "leitura" não entra: o servidor só manda esse aviso quando um COLEGA lê, e isso não muda as minhas não lidas.
    const pararEventos = ouvir((e) => {
        if (["mensagem", "conversa", "mensagem_apagada"].includes(e.nome)) agendarBusca();
    });
    try {
        if (typeof BroadcastChannel !== "undefined") {
            loja.canal = new BroadcastChannel(CANAL_ABAS);
            loja.canal.onmessage = (ev: MessageEvent) => {
                const m = ev.data;
                if (!m || m.uid !== uidAtual() || !m.valor || typeof m.inicio !== "number") return;
                aplicarValor(m.valor as NaoLidas, m.inicio, true);
            };
        }
    } catch {
        loja.canal = null; // sem canal: cada aba consulta sozinha, como antes
    }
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
        if (loja.timerEspera) clearTimeout(loja.timerEspera);
        loja.timerEspera = null;
        loja.pedidoEm = 0;
        try {
            loja.canal?.close();
        } catch {
            /* já fechado */
        }
        loja.canal = null;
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
