"use client";

/*
 * OTIMIZAÇÕES DE PERFORMANCE:
 * - sem polling de atendimentos a cada 8 segundos;
 * - sem refresh automático ao recuperar foco da janela;
 * - filtros só consultam o servidor ao clicar em Buscar;
 * - AbortController cancela requisições antigas;
 * - listas normais podem aproveitar o cache HTTP curto do backend;
 * - estoque é reaproveitado em memória por 60s;
 * - falecidos do quadro são reaproveitados por 30s;
 * - após uma ação atualiza somente a aba afetada;
 * - 05/11/2026: fluxo simplificado para todas as coroas: só Coroa Pronta (foto) → Coroa Entregue
 *   (o coroas.php grava o início da coroa e da faixa junto com a Coroa Pronta; status gravados continuam os mesmos);
 * - o usuário atual é enviado como fallback para as notificações de ação;
 * - pedidos criados manualmente nesta tela usam sempre origem Venda Direta;
 * - interface reduzida a Confecção + Finalizadas; Finalizadas reúne Venda Direta e Loja On-line;
 * - filtro de Origem permite Todas, Venda Direta ou Loja On-line;
 * - todo status Entregue usa o mesmo destaque verde, independentemente da origem;
 * - rolagem vertical aceita toque e roda do mouse mesmo dentro do shell fixo da aplicação;
 * - evita montar simultaneamente as linhas mobile e desktop;
 * - foto final e comprovantes usam multipart/form-data, sem Base64;
 * - câmera direta captura em até 960x720 e JPEG leve, com fallback para câmera nativa;
 * - fotos originais grandes não são renderizadas como preview antes do envio.
 * - histórico: mostra modelo e tipo por coroa e totalizadores pelo período filtrado, informados pela API.
 */

import * as React from "react";
import BotoesReciboLoja from "./BotoesReciboLoja";
import { createPortal } from "react-dom";
import { useOpcoesConvenio } from "@/app/acompanhamento/components/OsAtendimento";
import { valorDigitado } from "@/app/os/components/apiOS";
import { JanelaOSPorId, EditorPagamentos, LancarPagamentoOS, anexarPagamentosAoForm, problemaPagamentos, type LinhaPagamento } from "@/app/os/components/OSDoAtendimento";
import { BotaoCancelarPedidoCoroa } from "@/components/correcoes/CancelarPedidoCoroa";
import { BotaoCorrecoesPedidoCoroa } from "@/components/correcoes/CorrecoesPedidoCoroa";
import { FaixaAtualizando, gravarCacheTela, lerCacheTela, travaToques } from "@/lib/cacheTela";
import { classeOpcaoSimNao, MarcaSimNao } from "@/app/acompanhamento/components/simNaoCores";
import { atendimentoDeveFicarNoQuadro, aguardandoRecolhimento } from "@/components/atendimentos/regrasQuadro";
import {
    IconCamera,
    IconCheck,
    IconChevronLeft,
    IconChevronRight,
    IconCopy,
    IconEye,
    IconPhoto,
    IconPlus,
    IconRefresh,
    IconSearch,
    IconSend,
    IconUpload,
    IconX,
} from "@tabler/icons-react";

export const dynamic = "force-dynamic";

/**
 * Janelas desta tela abertas direto no <body> (06/10/2026). A página rola dentro de um contêiner com
 * -webkit-overflow-scrolling: touch; no iPhone isso prende o z-index das janelas dentro dele e a barra de baixo
 * do celular ficava por cima (o botão "Criar Pedido" ficava atrás dela). No <body> a janela cobre a barra.
 */
function NoCorpo({ children }: { children: React.ReactNode }) {
    const [montado, setMontado] = React.useState(false);
    React.useEffect(() => setMontado(true), []);
    return montado ? createPortal(children, document.body) : null;
}

/* =========================================================
   CONFIGURAÇÃO
   ========================================================= */
const COROAS_API = "https://api.planoassistencialintegrado.com.br/coroas.php";
// 19/11/2026: &ativos=1 → só os atendimentos em andamento (a tela já filtrava com a mesma regra do Quadro).
const ATENDIMENTOS_API = "https://api.planoassistencialintegrado.com.br/informativo.php?listar=1&ativos=1";
const USUARIO_ATUAL_API = "https://api.planoassistencialintegrado.com.br/informativo.php?me=1";
const MATERIAIS_API = "https://api.planoassistencialintegrado.com.br/materiais_gerais.php";
const API_PUBLIC_BASE = "https://api.planoassistencialintegrado.com.br";
/** Módulo da OS: pedido avulso autorizado pela Prefeitura vira OS Prf (lancar_coroa_prefeitura). */
const OS_API = "https://api.planoassistencialintegrado.com.br/os_principal.php";

/** Depois de salvar um pedido autorizado pela Prefeitura: lança a OS Prf (e a Dif.Prf, se houver modelo fora do pacote). */
async function lancarOSCoroaPrefeitura(pedidoId: number): Promise<string> {
    const body = new URLSearchParams({ lancar_coroa_prefeitura: "1", coroa_pedido_id: String(pedidoId) });
    const res = await fetch(OS_API, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.erro || json?.sucesso === false) throw new Error(json?.msg || `Falha ao lançar a OS (${res.status}).`);
    return String(json?.msg || "OS da Prefeitura lançada.");
}

/**
 * Venda direta (09/10/2026): o pagamento é lançado na OS de coroa (Cor) — "Concluir venda", com as formas, as parcelas e o
 * comprovante. Esta chamada devolve a OS do pedido (cria se ainda não existir).
 */
async function osDaCoroa(pedidoId: number): Promise<{ id: number; numero: string }> {
    const body = new URLSearchParams({ os_da_coroa: "1", coroa_pedido_id: String(pedidoId) });
    const res = await fetch(OS_API, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.erro || json?.sucesso === false || !json?.dados?.os?.id) throw new Error(json?.msg || `Falha ao abrir a OS (${res.status}).`);
    return { id: Number(json.dados.os.id), numero: String(json.dados.os.numero_os || "") };
}

/** 21/12/2026: novo pedido com o pagamento já lançado — conclui a venda da OS Cor com as formas e os comprovantes. */
async function concluirVendaCoroa(osId: number, linhas: LinhaPagamento[]): Promise<string> {
    const fd = new FormData();
    fd.append("concluir", "1");
    fd.append("os_id", String(osId));
    fd.append("concluir_juntas", "1");
    anexarPagamentosAoForm(fd, linhas);
    const res = await fetch(OS_API, { method: "POST", credentials: "include", cache: "no-store", body: fd });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.erro || json?.sucesso === false) throw new Error(json?.msg || `Falha ao concluir a venda (${res.status}).`);
    return String(json?.msg || "Venda concluída.");
}

/** 21/12/2026: situação da OS Cor do pedido (só leitura; não cria a OS) — para o "Lançar pagamento e comprovante" no Ver. */
type ComprovanteOSCoroa = { id: number; url: string; forma: string; valor: number };
type SituacaoOSCoroa = { id: number; numero_os: string; status: string; valor_total: number; recebido: number; saldo: number; eu_abri: boolean; comprovantes?: ComprovanteOSCoroa[] } | null;
/** 22/12/2026: caminho do comprovante da OS (/uploads/comprovantes/...) → endereço completo na API. */
function urlComprovanteOS(url: string) {
    if (/^https?:\/\//i.test(url)) return url;
    return `${API_PUBLIC_BASE}/${url.replace(/^\/+/, "")}`;
}
async function situacaoOSDaCoroa(pedidoId: number): Promise<SituacaoOSCoroa> {
    const res = await fetch(`${OS_API}?os_da_coroa_situacao=1&coroa_pedido_id=${pedidoId}&_=${Date.now()}`, { credentials: "include", cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.erro || json?.sucesso === false) return null;
    return json?.dados?.os ?? null;
}

/* =========================================================
   PEDIDOS MANUAIS
   ========================================================= */
type ManualStatus = "novo" | "coroa" | "faixa" | "finalizada" | "entregue";
/** 05/11/2026: ações do app — INICIAR, Coroa Pronta (finalizada, com foto) e Entregue. */
type ManualAcao = "iniciar" | "finalizada" | "entregue";
type ManualPagamento = "pago" | "aguardando_pagamento";
type ManualOrigem =
    | "ordem_servico"
    | "venda_direta";

/** 09/11/2026: Coroa Entregue de coroa artificial (Venda Direta / Loja On-line) — escolha do estoque da baixa. */
type DepositoBaixa = "MEMORIAL" | "FUNERARIA";
type EntregaEstoqueProduto = {
    item_id: number;
    produto_id: number;
    nome: string;
    deposito_do_pedido?: string | null;
    saldos: Record<DepositoBaixa, number>;
};
type EntregaEstoqueEstado = {
    produtos: EntregaEstoqueProduto[];
    escolhido: DepositoBaixa | "";
    erro: string | null;
};

type ManualCoroaItem = {
    id?: number;
    coroa_id?: number;
    ordem: number;
    tipo_coroa?: "natural" | "artificial" | null;
    produto_id?: number | null;
    deposito_nome?: string | null;
    modelo_coroa: string;
    frase: string;
    valor?: string | number | null;
    foto_produto_url?: string | null;
    /** Etapa da PRÓPRIA coroa (07/10/2026): cada coroa do pedido anda sozinha na Confecção. */
    status?: ManualStatus | null;
    coroa_inicio_em?: string | null;
    coroa_inicio_por?: string | null;
    faixa_inicio_em?: string | null;
    faixa_inicio_por?: string | null;
    foto_coroa_url?: string | null;
    finalizada_em?: string | null;
    finalizada_por?: string | null;
    entregue_em?: string | null;
    entregue_por?: string | null;
};

type ManualOrder = {
    id: number;
    solicitante: string;
    telefone?: string | null;
    local_entrega?: string | null;
    observacoes?: string | null;
    quantidade_coroas?: number;
    itens?: ManualCoroaItem[];
    modelo_coroa: string;
    frase: string;
    falecido: string;
    falecido_atendimento_id?: number | null;
    atendimento_origem_id?: number | null;
    /** Pedido avulso de Prefeitura (06/10/2026): convênio do cadastro e "A Prefeitura autorizou a coroa?". */
    convenio_id?: number | null;
    coroa_autorizada_prefeitura?: "Sim" | "Não" | null;
    status_pagamento: ManualPagamento;
    origem: ManualOrigem;
    /** ID do pedido no WooCommerce quando o registro veio da loja online. */
    origem_externa_id?: string | null;
    /** 12/11/2026: forma de pagamento do pedido do site (PIX, CREDITO, DEBITO), vinda do coroas.php. NSU e TID ficam só no Financeiro. */
    forma_pagamento?: string | null;
    status: ManualStatus;
    comprovante_url?: string | null;
    comprovante_mime?: string | null;
    comprovante_nome?: string | null;
    foto_coroa_url?: string | null;
    criado_por?: string | null;
    criado_em?: string | null;
    atualizado_em?: string | null;
    coroa_inicio_em?: string | null;
    coroa_inicio_por?: string | null;
    faixa_inicio_em?: string | null;
    faixa_inicio_por?: string | null;
    finalizada_em?: string | null;
    finalizada_por?: string | null;
    entregue_em?: string | null;
    entregue_por?: string | null;
    /** Cartão de UMA coroa (07/10/2026): chave única, id da coroa (coroas_itens.id) e "coroa N de M". */
    _chave?: string;
    _item_id?: number | null;
    _coroa_n?: number;
    _coroa_total?: number;
};

type ResumoTiposCoroas = {
    naturais: number;
    artificiais: number;
    nao_classificadas: number;
    total_coroas: number;
    /** 03/12/2026: coroas naturais confeccionadas (finalizadas) no filtro e quem confeccionou */
    naturais_confeccionadas?: number;
    confeccao_por?: { nome: string; qtd: number }[];
};

type ManualListResponse = {
    sucesso: boolean;
    dados: ManualOrder[];
    meta?: { page: number; per_page: number; total: number; total_pages: number; resumo_tipos?: ResumoTiposCoroas };
    msg?: string;
};

type AtendimentoResumo = {
    id?: number | string;
    falecido?: string;
    local_velorio?: string;
    status?: string;
    assistencia?: string;
    tanato?: string;
    ornamentacao?: string;
    tipo_atendimento?: string;
    realiza_velorio?: string;
    realiza_sepultamento?: string;
    sala_velorio?: string | null;
    local_cerimonia?: string | null;
};

type UsuarioAtualResponse = {
    id?: number | string;
    usuario?: string;
    nome?: string;
    erro?: boolean | number;
    msg?: string;
};

type CoroaTipo = "" | "natural" | "artificial";
type CoroaDeposito = "" | "MEMORIAL" | "FUNERARIA";

type EstoqueProdutoFoto = {
    id?: number;
    produto_id?: number;
    arquivo?: string | null;
    foto_url?: string | null;
    legenda?: string | null;
    ordem?: number;
    is_principal?: 0 | 1 | number;
};

type EstoqueProduto = {
    id: number;
    nome: string;
    descricao?: string | null;
    codigo_barras?: string | null;
    valor?: string | number;
    preco_custo?: string | number;
    foto_url?: string | null;
    fotos?: EstoqueProdutoFoto[];
    ativo?: 0 | 1 | number;
    categoria_id?: number | null;
    categoria_nome?: string | null;
    fabricante_nome?: string | null;
    classificacao_nome?: string | null;
};

type NovoCoroaItem = {
    tipo_coroa: CoroaTipo;
    deposito_nome: CoroaDeposito;
    produto: EstoqueProduto | null;
    frase: string;
    frase_sugestao: string;
};

function criarNovoCoroaItem(): NovoCoroaItem {
    return {
        tipo_coroa: "",
        deposito_nome: "",
        produto: null,
        frase: "",
        frase_sugestao: "",
    };
}

type EstoqueDeposito = {
    id: number;
    nome: string;
};

type EstoqueSaldo = {
    id?: number;
    produto_id: number;
    deposito_id?: number;
    quantidade: number;
};

type MateriaisInitResponse = {
    ok?: boolean;
    depositos?: EstoqueDeposito[];
    produtos?: EstoqueProduto[];
    saldos?: EstoqueSaldo[];
    msg?: string;
    need_login?: 1;
};

const MANUAL_STATUS_OPTIONS: Array<{ value: ManualStatus | "todos"; label: string }> = [
    { value: "todos", label: "Todos" },
    { value: "novo", label: "Aguardando Confecção" },
    { value: "coroa", label: "Em Confecção" },
    { value: "faixa", label: "Em Confecção" },
    { value: "finalizada", label: "Coroa Pronta" },
    { value: "entregue", label: "Entregue" },
];


type FraseSugerida = { numero: number; texto: string };

const FRASES_SUGERIDAS: FraseSugerida[] = [
    { numero: 1, texto: "A saudade e o pesar dos seus colegas da (nome da empresa)." },
    { numero: 2, texto: "A Ti, Senhor, elevo e entrego a minha alma." },
    { numero: 3, texto: "Aquele que crê no Salvador jamais morrerá." },
    { numero: 4, texto: "Com amor de seus pais e irmãos." },
    { numero: 5, texto: "Com pesar da família (nome da família)." },
    { numero: 6, texto: "Com pesar do(a) (nome da empresa, nome da família, nome dos amigos)." },
    { numero: 7, texto: "Com pesar dos amigos (nome da empresa, nome da família)." },
    { numero: 8, texto: "Com pesar dos colegas (nome da empresa)." },
    { numero: 9, texto: "Condolências de toda a equipe da (nome da empresa)." },
    { numero: 10, texto: "Condolências do(a) (nome da empresa, família ou amigos)." },
    { numero: 11, texto: "Condolências dos amigos (nome da empresa, nome da família)." },
    { numero: 12, texto: "Condolências dos colegas (nome da empresa)." },
    { numero: 13, texto: "Condolências dos funcionários da (nome da empresa)." },
    { numero: 14, texto: "Descanse à sombra do Altíssimo." },
    { numero: 15, texto: "Estaremos lembrando de ti sempre com muito amor." },
    { numero: 16, texto: "Eterna saudade de seus familiares e sentidos pêsames dos colegas e amigos." },
    { numero: 17, texto: "Homenagem da direção e funcionários da (nome da empresa)." },
    { numero: 18, texto: "Homenagem de seus amigos..." },
    { numero: 19, texto: "Homenagem do(a) (nome da empresa, nome da família, nome dos amigos)." },
    { numero: 20, texto: "Homenagem dos amigos e companheiros da (nome da empresa)." },
    { numero: 21, texto: "Homenagem dos colegas (nome do colega ou empresa)." },
    { numero: 22, texto: "Homenagem dos diretores e funcionários da (nome da empresa)." },
    { numero: 23, texto: "Homenagem dos diretores, funcionários e amigos da (nome da empresa)." },
    { numero: 24, texto: "Jesus, meu Rei, na Tua mão segurarei." },
    { numero: 25, texto: "Não deixei nenhum bem material, mas deixei o bem maior: o exemplo de vida." },
    { numero: 26, texto: "Ninguém morre enquanto permanecer vivo no coração de alguém." },
    { numero: 27, texto: "Nossa eterna gratidão e saudade de (nome dos parentes)." },
    { numero: 28, texto: "Nunca esqueceremos os seus exemplos..." },
    { numero: 29, texto: "O amor não conhece a barreira da separação, te amaremos sempre." },
    { numero: 30, texto: "O Senhor é a minha luz e a minha eterna salvação." },
    { numero: 31, texto: "O Senhor é meu pastor e nada me faltará." },
    { numero: 32, texto: "Pêsames do(a) (nome da empresa, nome da família, nome dos amigos)." },
    { numero: 33, texto: "Pêsames dos colegas da (nome da empresa)." },
    { numero: 34, texto: "Pêsames dos amigos da (nome da empresa, nome da família)." },
    { numero: 35, texto: "Que Deus o tenha..." },
    { numero: 36, texto: "Que Deus o(a) tenha em paz." },
    { numero: 37, texto: "Saudade de seu(sua) esposo(a), filhos(as), genros, noras e netos." },
    { numero: 38, texto: "Saudades de seus amigos (nome) e familiares." },
    { numero: 39, texto: "Saudades de seus familiares e amigos." },

    // As sugestões 40 a 49 não apareceram nas imagens enviadas.
    { numero: 50, texto: "Sentimentos da família." },
    { numero: 51, texto: "Sentimentos de..." },
    { numero: 52, texto: "Sentimentos do(a) (nome da empresa, nome da família, nome dos amigos)." },
    { numero: 53, texto: "Sentimentos dos amigos (nome da empresa, nome da família)." },
    { numero: 54, texto: "Sentimentos dos colegas (nome da empresa)." },
    { numero: 55, texto: "Sentiremos sua falta." },
    { numero: 56, texto: "Será eterno(a) em nossos corações." },
    { numero: 57, texto: "Sua passagem foi breve, sua obra eterna." },
    { numero: 58, texto: "Um anjo do Senhor me tocou e eu adormeci em paz..." },
    { numero: 59, texto: "Você é mais uma estrela a brilhar em paz..." },
    { numero: 60, texto: "Você foi um exemplo de vida..." },
];

function manualStatusLabel(status?: ManualStatus | string) {
    return MANUAL_STATUS_OPTIONS.find((x) => x.value === status)?.label || status || "—";
}

function manualStatusClass(status?: ManualStatus | string) {
    switch (status) {
        case "novo":
            return "bg-slate-100 text-slate-800 border-slate-200";
        case "coroa":
            return "bg-blue-100 text-blue-800 border-blue-200";
        case "faixa":
            return "bg-blue-100 text-blue-800 border-blue-200";
        case "finalizada":
            return "bg-emerald-100 text-emerald-900 border-emerald-200";
        case "entregue":
            return "bg-emerald-100 text-emerald-900 border-emerald-200";
        default:
            return "bg-muted text-foreground border-border";
    }
}

function origemLabel(v?: ManualOrigem | string) {
    const raw = String(v || "").trim();

    if (raw === "ordem_servico") return "Ordem de Serviço";
    if (raw === "venda_direta") return "Venda Direta";

    // Compatibilidade visual com pedidos antigos.
    if (
        raw === "venda_direta_colaborador" ||
        raw === "venda_direta_escritorio" ||
        raw === "venda_direta_memorial"
    ) {
        return "Venda Direta";
    }

    return raw || "—";
}

/**
 * Pedidos online são persistidos na mesma tabela `coroas` dos manuais.
 * `origem_externa_id` identifica o pedido correspondente no WooCommerce.
 */
function pedidoEhOnline(order?: ManualOrder | null): boolean {
    return Boolean(String(order?.origem_externa_id || "").trim());
}

function origemPedidoLabel(order?: ManualOrder | null): string {
    return pedidoEhOnline(order) ? "Pedido Online" : origemLabel(order?.origem);
}

// Rótulo usado especificamente na aba Finalizadas.
// Pedidos sincronizados do WooCommerce são identificados por origem_externa_id.
function origemFinalizadaLabel(order?: ManualOrder | null): string {
    return pedidoEhOnline(order) ? "Loja On-line" : "Venda Direta";
}

function acaoManualLabel(target: ManualAcao) {
    if (target === "iniciar") return "INICIAR";
    if (target === "finalizada") return "Coroa Pronta";
    return "Coroa Entregue";
}

/** Log do "Ver" (05/11/2026): quem registrou Coroa Pronta e Coroa Entregue, e quando. */
function logAcoesManual(order: ManualOrder): Array<{ rotulo: string; por: string; em: string | null }> {
    return [
        { rotulo: "Coroa Pronta", por: String(order.finalizada_por ?? "").trim(), em: order.finalizada_em || null },
        { rotulo: "Coroa Entregue", por: String(order.entregue_por ?? "").trim(), em: order.entregue_em || null },
    ];
}

function coroaManualFinalizada(order: ManualOrder): boolean {
    return Boolean(order.finalizada_em) || order.status === "finalizada" || order.status === "entregue";
}

function coroaManualEntregue(order: ManualOrder): boolean {
    return Boolean(order.entregue_em) || order.status === "entregue";
}

/** Iniciada: tem início de coroa ou de faixa (registros antigos contam), ou já está pronta. */
function coroaManualIniciada(order: ManualOrder): boolean {
    return (
        Boolean(order.coroa_inicio_em) ||
        Boolean(order.faixa_inicio_em) ||
        order.status === "coroa" ||
        order.status === "faixa" ||
        coroaManualFinalizada(order)
    );
}

/** Só 2 ações: Coroa Pronta (com foto) e Coroa Entregue. "iniciar" fica apenas por compatibilidade. */
function acoesManualDoPedido(_order: ManualOrder): ReadonlyArray<readonly [ManualAcao, string]> {
    return [
        ["finalizada", "Coroa Pronta"],
        ["entregue", "Coroa Entregue"],
    ];
}

function acaoManualConcluida(order: ManualOrder, target: ManualAcao) {
    if (target === "iniciar") return coroaManualIniciada(order);
    if (target === "finalizada") return coroaManualFinalizada(order);
    return coroaManualEntregue(order);
}

function acaoManualLiberada(order: ManualOrder, target: ManualAcao) {
    const finalizada = coroaManualFinalizada(order);
    const entregue = coroaManualEntregue(order);
    if (target === "iniciar") return !coroaManualIniciada(order) && !entregue;
    if (target === "finalizada") return !finalizada && !entregue;
    return finalizada && !entregue;
}

function normalizeFuneralStatus(v?: string) {
    const raw = String(v || "").trim().toLowerCase();
    if (!raw) return "";
    if (raw.startsWith("fase")) {
        const n = raw.replace(/\D+/g, "");
        return n ? `fase${n.padStart(2, "0")}` : raw;
    }
    const key = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const map: Record<string, string> = {
        removendo: "fase01",
        "aguardando procedimento": "fase02",
        preparando: "fase03",
        "aguardando ornamentacao": "fase04",
        ornamentando: "fase05",
        "corpo pronto": "fase06",
        transportando: "fase07",
        velando: "fase08",
        sepultando: "fase09",
        "sepultamento concluido": "fase10",
        "material recolhido": "fase11",
        concluido: "fase11",
    };
    return map[key] || raw;
}

function isNao(v?: string) {
    const s = (v || "").toString().trim().toLowerCase();
    return s === "não" || s === "nao" || s === "n";
}

function isSim(v?: string) {
    return (v || "").toString().trim().toLowerCase() === "sim";
}

function isTerceiro(r: AtendimentoResumo) {
    if (String(r.tipo_atendimento || "").trim().toLowerCase() === "terceiro") {
        return true;
    }

    // Mesma heurística usada no quadro principal de Atendimentos.
    return isNao(r.assistencia) && isNao(r.tanato) && isNao(r.ornamentacao);
}

function atendimentoEstaNoQuadro(r: AtendimentoResumo) {
    // 11/11/2026: só atendimentos em andamento. Usa a mesma regra do Quadro (regrasQuadro.ts), que considera
    // as rotas do atendimento (sem velório, sem sepultamento). A regra antiga daqui deixava aparecer
    // atendimentos já finalizados (ex.: Corpo Pronto sem velório e sem sepultamento, velório sem sepultamento).
    // Também sai o atendimento que só aguarda o recolhimento do material: o velório e o sepultamento já acabaram.
    return atendimentoDeveFicarNoQuadro(r) && !aguardandoRecolhimento(r);
}

/**
 * 11/11/2026: regra nova da sala. Velório no Memorial: o Local de Entrega da coroa é sempre
 * "Memorial Senhor do Bonfim – Sala NN", com a sala do atendimento (com três velórios ao mesmo tempo,
 * a sala digitada à mão já levou coroa para a sala errada). Mesma regra do aurora_12.php no servidor.
 */
const MEMORIAL_NOME = "Memorial Senhor do Bonfim";

function atendimentoNoMemorial(r?: AtendimentoResumo | null) {
    if (!r) return false;
    if (String(r.sala_velorio || "").trim()) return true;
    const local = `${r.local_cerimonia || ""} ${r.local_velorio || ""}`.toLocaleLowerCase("pt-BR");
    return local.includes("memorial");
}

/** Local de Entrega que vem do atendimento: Memorial com a sala; fora do Memorial, o Local do Velório. */
function localEntregaDoAtendimento(r?: AtendimentoResumo | null) {
    if (!r) return "";
    if (atendimentoNoMemorial(r)) {
        const sala = String(r.sala_velorio || "").trim();
        return sala ? `${MEMORIAL_NOME} – ${sala}` : MEMORIAL_NOME;
    }
    return String(r.local_velorio || "").trim();
}

function localEhRetirada(local?: string | null) {
    return /^retirada no local/i.test(String(local || "").trim());
}

/** 11/11/2026: quem abriu o pedido de Venda Direta (coroas.criado_por). Pedido do site e da OS não mostram. */
function abertoPorManual(order?: ManualOrder | null) {
    if (!order || pedidoEhOnline(order) || order.origem === "ordem_servico") return "";
    const v = String(order.criado_por || "").trim();
    if (!v) return "";
    // Pedido feito pela Aurora no WhatsApp grava o id do usuário da Aurora.
    if (/^\d+$/.test(v)) return "Aurora (WhatsApp)";
    return v;
}

function nomeParaComparar(v?: string | null) {
    return normalizarTextoEstoque(v)
        .replace(/[^a-z0-9 ]+/g, " ")
        .split(" ")
        .filter((p) => p.length > 1 && !["de", "da", "do", "das", "dos"].includes(p));
}

/** Velório em andamento cujo nome bate com o do pedido (todas as palavras do nome mais curto, no mínimo 2). */
function sugerirVelorio(falecido: string, atendimentos: AtendimentoResumo[]) {
    const alvo = nomeParaComparar(falecido);
    if (alvo.length === 0) return null;
    const achados = atendimentos.filter((r) => {
        const nome = nomeParaComparar(r.falecido);
        const [curto, longo] = alvo.length <= nome.length ? [alvo, nome] : [nome, alvo];
        return curto.length >= 2 && curto.every((p) => longo.includes(p));
    });
    return achados.length === 1 ? achados[0] : null;
}

/**
 * 11/11/2026: vínculo do pedido com o velório no detalhe.
 * - Sem vínculo (pedido do site ou digitado à mão): escolher o velório em andamento; no Memorial, o local vira a sala.
 * - Com vínculo no Memorial e sala diferente da do atendimento (a sala mudou depois do pedido): aviso e botão para corrigir.
 * Pedido da OS: o servidor acompanha a sala até a confecção começar; depois disso, vale o aviso acima.
 */
function VinculoVelorio({
    pedido,
    atendimentos,
    carregando,
    salvando,
    onSalvar,
}: {
    pedido: ManualOrder;
    atendimentos: AtendimentoResumo[];
    carregando: boolean;
    salvando: boolean;
    onSalvar: (atendimento: AtendimentoResumo) => void;
}) {
    const sugestao = React.useMemo(
        () => sugerirVelorio(pedido.falecido, atendimentos),
        [pedido.falecido, atendimentos],
    );
    const [escolha, setEscolha] = React.useState("");
    React.useEffect(() => {
        setEscolha(sugestao?.id ? String(sugestao.id) : "");
    }, [pedido.id, sugestao]);

    if (pedido.status === "entregue" || pedido.entregue_em) return null;

    const BOTAO =
        "inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center rounded-xl px-4 text-[14.5px] font-extrabold leading-none disabled:opacity-50";
    const local = String(pedido.local_entrega || "").trim();
    const idVinculado = Number(pedido.falecido_atendimento_id || 0);

    if (idVinculado > 0) {
        const vinculado = atendimentos.find((r) => Number(r.id) === idVinculado);
        if (!vinculado || !atendimentoNoMemorial(vinculado) || localEhRetirada(local)) return null;
        const certo = localEntregaDoAtendimento(vinculado);
        if (certo === local) return null;
        return (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/10 dark:text-amber-100">
                <div className="font-bold">Sala diferente da do atendimento</div>
                <div className="mt-1 break-words">
                    O velório está em <b>{certo}</b>. O pedido está com: {local || "—"}.
                </div>
                <button
                    type="button"
                    disabled={salvando}
                    onClick={() => onSalvar(vinculado)}
                    className={`${BOTAO} mt-3 w-full bg-[#313C55] text-white hover:bg-[#232B40] sm:w-auto dark:bg-[#F2CB3F] dark:text-[#313C55] dark:hover:bg-[#E4BC30]`}
                >
                    Usar a sala do atendimento
                </button>
            </div>
        );
    }

    // Pedido da OS sempre nasce vinculado ao atendimento.
    if (pedido.origem === "ordem_servico") return null;
    const escolhido = atendimentos.find((r) => String(r.id) === escolha) || null;
    return (
        <div className="rounded-lg border border-[#A9BED6] bg-[#E9EFF6] p-3 text-sm text-[#313C55] dark:border-[#3D6A99] dark:bg-[#3D6A99]/20 dark:text-white">
            <div className="font-bold">Velório não vinculado</div>
            <div className="mt-1">
                {pedidoEhOnline(pedido)
                    ? "Pedido do site: confira o nome do falecido e escolha o velório. No Memorial, a sala vem do atendimento."
                    : "Escolha o velório do pedido. No Memorial, a sala vem do atendimento."}
            </div>
            {carregando && atendimentos.length === 0 ? (
                <div className="mt-2 text-xs opacity-80">Consultando os velórios em andamento…</div>
            ) : atendimentos.length === 0 ? (
                <div className="mt-2 text-xs opacity-80">Nenhum velório em andamento.</div>
            ) : (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <select
                        value={escolha}
                        onChange={(e) => setEscolha(e.target.value)}
                        aria-label="Velório do pedido"
                        className="h-11 min-w-0 flex-1 rounded-xl border-0 bg-[#FFFFFF] px-3 text-[16px] text-[#313C55] focus:ring-2 focus:ring-[#3D6A99]/20 dark:bg-[#1C2334] dark:text-white"
                    >
                        <option value="">Selecione o velório</option>
                        {atendimentos.map((r) => (
                            <option key={String(r.id || r.falecido)} value={String(r.id || "")}>
                                {String(r.falecido || "")}
                                {localEntregaDoAtendimento(r) ? ` — ${localEntregaDoAtendimento(r)}` : ""}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        disabled={salvando || !escolhido}
                        onClick={() => escolhido && onSalvar(escolhido)}
                        className={`${BOTAO} bg-[#313C55] text-white hover:bg-[#232B40] dark:bg-[#F2CB3F] dark:text-[#313C55] dark:hover:bg-[#E4BC30]`}
                    >
                        Vincular
                    </button>
                </div>
            )}
        </div>
    );
}

function normalizarTextoEstoque(v?: string | null) {
    return String(v || "")
        .trim()
        .toLocaleLowerCase("pt-BR")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");
}

function categoriaEhCoroaNatural(nome?: string | null) {
    return normalizarTextoEstoque(nome) === "coroas naturais";
}

function categoriaEhCoroaArtificial(nome?: string | null) {
    return normalizarTextoEstoque(nome) === "coroas artificiais";
}

function dinheiroBRL(v?: string | number | null) {
    const n = Number(v ?? 0);
    const safe = Number.isFinite(n) ? n : 0;
    return new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
    }).format(safe);
}

function normalizarFotoProduto(url?: string | null) {
    const raw = String(url || "").trim();
    if (!raw || raw === "null" || raw === "undefined") return null;
    if (/^data:image\//i.test(raw) || /^blob:/i.test(raw) || /^https?:\/\//i.test(raw)) {
        return raw;
    }

    const clean = raw.startsWith("/") ? raw : `/${raw}`;
    if (clean.startsWith("/uploads/")) {
        return `${API_PUBLIC_BASE}${clean}`;
    }

    return `${API_PUBLIC_BASE}/uploads/produtos/${raw.replace(/^\/+/, "")}`;
}

function fotoPrincipalProduto(produto?: EstoqueProduto | null) {
    if (!produto) return null;

    const fotos = Array.isArray(produto.fotos) ? [...produto.fotos] : [];
    if (fotos.length) {
        fotos.sort((a, b) => {
            const principalA = Number(a.is_principal || 0) === 1 ? 0 : 1;
            const principalB = Number(b.is_principal || 0) === 1 ? 0 : 1;
            if (principalA !== principalB) return principalA - principalB;
            return Number(a.ordem || 0) - Number(b.ordem || 0);
        });

        const primeira = fotos[0];
        return normalizarFotoProduto(primeira?.foto_url || primeira?.arquivo || null);
    }

    return normalizarFotoProduto(produto.foto_url || null);
}

function rotuloTipoCoroa(tipo: CoroaTipo) {
    if (tipo === "natural") return "Natural";
    if (tipo === "artificial") return "Artificial";
    return "";
}

/** Usa somente a classificação registrada em coroas_itens; não adivinha pelo nome. */
function tipoCoroaHistorico(order: ManualOrder): "natural" | "artificial" | null {
    const tipo = String(itensManual(order)[0]?.tipo_coroa || "").trim().toLowerCase();
    return tipo === "natural" || tipo === "artificial" ? tipo : null;
}

function modelosCoroaHistorico(order: ManualOrder): string {
    return itensManual(order)
        .map((item) => String(item.modelo_coroa || "").trim())
        .filter(Boolean)
        .join(", ") || String(order.modelo_coroa || "").trim() || "Não informado";
}

/** O WooCommerce fornece o nome da linha, mas nem sempre o tipo cadastrado no PAI. */
function modelosItensOnline(
    itens?: Array<{ name?: string; quantity?: number }> | null,
): string | null {
    if (!Array.isArray(itens) || !itens.length) return null;
    const nomes = itens
        .map((item) => {
            const nome = String(item?.name || "").trim();
            if (!nome) return "";
            const quantidade = Number(item.quantity || 1);
            return quantidade > 1 ? `${nome} (x${quantidade})` : nome;
        })
        .filter(Boolean);
    return nomes.length ? nomes.join(", ") : null;
}

function quantidadeManual(order?: ManualOrder | null) {
    if (!order) return 0;
    const q = Number(order.quantidade_coroas || 0);
    if (q > 0) return q;
    if (Array.isArray(order.itens) && order.itens.length) return order.itens.length;
    return 1;
}

function resumoModelosManual(order: ManualOrder) {
    const itens = Array.isArray(order.itens) ? order.itens.filter((x) => String(x?.modelo_coroa || "").trim()) : [];
    if (!itens.length) return order.modelo_coroa || "—";

    const nomes = itens.map((x) => x.modelo_coroa);
    if (nomes.length === 1) return rotuloCoroaDe(order) ? `${nomes[0]} · ${rotuloCoroaDe(order)}` : nomes[0];
    return `${nomes[0]} +${nomes.length - 1}`;
}

function itensManual(order?: ManualOrder | null): ManualCoroaItem[] {
    if (!order) return [];
    if (Array.isArray(order.itens) && order.itens.length) return order.itens;

    return [{
        ordem: 1,
        modelo_coroa: order.modelo_coroa || "",
        frase: order.frase || "",
    }];
}

/* =========================================================
   UM CARTÃO POR COROA (07/10/2026)
   Pedido com várias coroas (atendimento, venda direta ou online) aparece como um cartão
   por coroa. O cartão tem os dados do pedido (solicitante, falecido, pagamento, comprovante)
   e a etapa da própria coroa (coroas_itens). As ações vão com item_id.
   Sem as colunas de etapa no servidor, a coroa usa a etapa do pedido (andam juntas).
   ========================================================= */
const ETAPAS_DA_COROA = [
    "coroa_inicio_em", "coroa_inicio_por", "faixa_inicio_em", "faixa_inicio_por",
    "foto_coroa_url", "finalizada_em", "finalizada_por", "entregue_em", "entregue_por",
] as const;

function separarPedidoPorCoroa(order: ManualOrder): ManualOrder[] {
    const itens = Array.isArray(order.itens)
        ? [...order.itens].sort((a, b) => Number(a.ordem || 0) - Number(b.ordem || 0))
        : [];

    if (itens.length <= 1) {
        const item = itens[0];
        return [{
            ...order,
            _chave: `${order.id}-${item?.id ?? 0}`,
            _item_id: item?.id ?? null,
            _coroa_n: 1,
            _coroa_total: 1,
        }];
    }

    return itens.map((item, index) => {
        const temEtapa = Boolean(item.status);
        const etapa: Partial<ManualOrder> = {};
        if (temEtapa) {
            etapa.status = item.status as ManualStatus;
            for (const campo of ETAPAS_DA_COROA) {
                (etapa as any)[campo] = (item as any)[campo] ?? null;
            }
        }

        return {
            ...order,
            ...etapa,
            itens: [item],
            quantidade_coroas: 1,
            modelo_coroa: item.modelo_coroa || order.modelo_coroa,
            frase: item.frase || order.frase,
            _chave: `${order.id}-${item.id ?? index + 1}`,
            _item_id: item.id ?? null,
            _coroa_n: index + 1,
            _coroa_total: itens.length,
        };
    });
}

function separarPedidosPorCoroa(orders?: ManualOrder[] | null): ManualOrder[] {
    return (Array.isArray(orders) ? orders : []).flatMap(separarPedidoPorCoroa);
}

/** Cartão da coroa escolhida dentro do pedido (sem item: o pedido como veio). */
function coroaDoPedido(order: ManualOrder, itemId?: number | null): ManualOrder {
    const cartoes = separarPedidoPorCoroa(order);
    if (itemId) {
        const achado = cartoes.find((c) => c._item_id === itemId);
        if (achado) return achado;
    }
    return cartoes.length === 1 ? cartoes[0] : order;
}

function rotuloCoroaDe(order?: ManualOrder | null) {
    return order && Number(order._coroa_total || 0) > 1 ? `coroa ${order._coroa_n} de ${order._coroa_total}` : "";
}

function totalManual(order?: ManualOrder | null) {
    return itensManual(order).reduce((acc, item) => acc + (Number(item.valor) || 0), 0);
}

function pedidoModelosManual(order?: ManualOrder | null) {
    const nomes = itensManual(order)
        .map((item) => String(item.modelo_coroa || "").trim())
        .filter(Boolean);
    return nomes.length ? nomes.join(", ") : "—";
}

function pedidoFrasesManual(order?: ManualOrder | null) {
    const itens = itensManual(order);
    if (!itens.length) return "—";
    if (itens.length === 1) return itens[0]?.frase || "—";

    return itens
        .map((item, index) => `${item.ordem || index + 1}) ${item.frase || "—"}`)
        .join(" | ");
}

/** 12/11/2026: forma de pagamento do pedido do site (Pix ou cartão). Vazio quando não há (pedido do balcão, OS). */
function formaPagamentoCoroa(order?: { forma_pagamento?: string | null } | null): string {
    const f = String(order?.forma_pagamento ?? "").trim().toUpperCase();
    if (f === "PIX") return "PIX";
    if (f === "CREDITO") return "Cartão de crédito";
    if (f === "DEBITO") return "Cartão de débito";
    return "";
}

function pagamentoAutomaticoManual(order?: ManualOrder | null) {
    if (order?.status_pagamento === "pago") return "Pago";
    return order?.comprovante_url ? "Pago" : "Aguardando Comprovante";
}

function pagamentoAutomaticoClass(order?: ManualOrder | null) {
    const pago = Boolean(order?.comprovante_url) || order?.status_pagamento === "pago";

    return pago
        ? "bg-emerald-100 text-emerald-900 border-emerald-200"
        : "bg-amber-100 text-amber-900 border-amber-200";
}

function manualMatchesQuery(order: ManualOrder, query: string) {
    const q = normalizarTextoEstoque(query);
    if (!q) return true;

    const haystack = [
        order.id,
        order.solicitante,
        order.telefone,
        order.local_entrega,
        order.observacoes,
        order.falecido,
        order.origem_externa_id,
        origemPedidoLabel(order),
        ...itensManual(order).flatMap((item) => [item.modelo_coroa, item.frase]),
    ]
        .map((v) => normalizarTextoEstoque(String(v ?? "")))
        .join(" ");

    return haystack.includes(q);
}

function manualDateInRange(order: ManualOrder, after: string, before: string) {
    if (!after && !before) return true;
    const raw = String(order.criado_em || "").trim();
    if (!raw) return false;

    const dt = new Date(raw.replace(" ", "T"));
    if (Number.isNaN(dt.getTime())) return false;

    if (after) {
        const inicio = new Date(`${after}T00:00:00`);
        if (dt < inicio) return false;
    }

    if (before) {
        const fim = new Date(`${before}T23:59:59.999`);
        if (dt > fim) return false;
    }

    return true;
}

function buildManualPedidoText(order: ManualOrder) {
    const NL = "\r\n";
    const ZWSP = "\u200B";
    const total = totalManual(order);

    // Mesma ordem/estrutura usada no pedido online.
    const rawLines = [
        `*Pedido:* ${pedidoModelosManual(order)}`,
        `*Origem:* ${origemPedidoLabel(order)}`,
        `*Cliente:* ${order.solicitante || "—"}`,
        `*Telefone:* ${onlyDigits(order.telefone) || order.telefone || "—"}`,
        `*Valor:* ${total > 0 ? dinheiroBRL(total) : "—"}`,
        `*Local de Entrega:* ${order.local_entrega || "—"}`,
        `*Observações:* ${order.observacoes || "—"}`,
        `*Falecido(a):* ${order.falecido || "—"}`,
        `*Frase da Coroa:* ${pedidoFrasesManual(order)}`,
        `*Comprovante de pagamento:*`,
    ];

    const out: string[] = [];
    rawLines.forEach((line, index) => {
        out.push(line.trimStart());
        if (index < rawLines.length - 1) out.push(ZWSP);
    });

    return out.join(NL);
}

function comprovanteEhPdf(order?: ManualOrder | null) {
    const mime = String(order?.comprovante_mime || "").toLowerCase();
    const url = String(order?.comprovante_url || "").toLowerCase();
    return mime === "application/pdf" || /\.pdf(?:$|\?)/i.test(url);
}

const FOTO_COROA_MAX_BYTES = 12 * 1024 * 1024;
const COMPROVANTE_MAX_BYTES = 15 * 1024 * 1024;
const CAMERA_MAX_WIDTH = 960;
const CAMERA_MAX_HEIGHT = 720;
const CAMERA_TARGET_BYTES = 300 * 1024;

function validarFotoCoroaFile(file: File) {
    if (!String(file.type || "").toLowerCase().startsWith("image/")) {
        throw new Error("Selecione uma imagem válida.");
    }
    if (file.size > FOTO_COROA_MAX_BYTES) {
        throw new Error("A imagem deve ter no máximo 12 MB.");
    }
}

function validarComprovanteFile(file: File) {
    const mime = String(file.type || "").toLowerCase();
    const nome = String(file.name || "").toLowerCase();
    const permitido =
        mime === "application/pdf" ||
        mime.startsWith("image/") ||
        nome.endsWith(".pdf") ||
        nome.endsWith(".jpg") ||
        nome.endsWith(".jpeg") ||
        nome.endsWith(".png") ||
        nome.endsWith(".webp");

    if (!permitido) {
        throw new Error("O comprovante deve ser uma imagem ou arquivo PDF.");
    }
    if (file.size > COMPROVANTE_MAX_BYTES) {
        throw new Error("O comprovante deve ter no máximo 15 MB.");
    }
}

function formatFileSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("Não foi possível gerar a foto."));
        }, "image/jpeg", quality);
    });
}

async function criarFotoLeveDoVideo(video: HTMLVideoElement): Promise<File> {
    const sourceW = Math.max(1, Number(video.videoWidth || 0));
    const sourceH = Math.max(1, Number(video.videoHeight || 0));
    if (!sourceW || !sourceH) throw new Error("A câmera ainda não está pronta.");

    const scale = Math.min(1, CAMERA_MAX_WIDTH / sourceW, CAMERA_MAX_HEIGHT / sourceH);
    const width = Math.max(1, Math.round(sourceW * scale));
    const height = Math.max(1, Math.round(sourceH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Não foi possível preparar a captura.");

    ctx.drawImage(video, 0, 0, width, height);

    let quality = 0.62;
    let blob = await canvasToBlob(canvas, quality);
    for (let i = 0; i < 4 && blob.size > CAMERA_TARGET_BYTES; i++) {
        quality = Math.max(0.38, quality - 0.07);
        blob = await canvasToBlob(canvas, quality);
    }

    canvas.width = 1;
    canvas.height = 1;

    return new File([blob], `foto_${Date.now()}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
    });
}

function CameraCaptureDialog({
    open,
    onClose,
    onFile,
}: {
    open: boolean;
    onClose: () => void;
    onFile: (file: File) => Promise<void> | void;
}) {
    const [portalMontado, setPortalMontado] = React.useState(false);
    React.useEffect(() => setPortalMontado(true), []);
    const videoRef = React.useRef<HTMLVideoElement>(null);
    const streamRef = React.useRef<MediaStream | null>(null);
    const fallbackRef = React.useRef<HTMLInputElement>(null);
    const [starting, setStarting] = React.useState(false);
    const [capturing, setCapturing] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);

    const stopCamera = React.useCallback(() => {
        const stream = streamRef.current;
        if (stream) {
            stream.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        if (videoRef.current) videoRef.current.srcObject = null;
    }, []);

    React.useEffect(() => {
        if (!open || !portalMontado) {
            stopCamera();
            return;
        }

        let cancelled = false;
        setError(null);
        setStarting(true);

        (async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) {
                    throw new Error("Câmera direta indisponível neste navegador.");
                }

                const stream = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: {
                        facingMode: { ideal: "environment" },
                        width: { ideal: CAMERA_MAX_WIDTH, max: 1280 },
                        height: { ideal: CAMERA_MAX_HEIGHT, max: 960 },
                    },
                });

                if (cancelled) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }

                streamRef.current = stream;
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    await videoRef.current.play().catch(() => undefined);
                }
            } catch (e: any) {
                setError(e?.message || "Não foi possível abrir a câmera.");
            } finally {
                if (!cancelled) setStarting(false);
            }
        })();

        return () => {
            cancelled = true;
            stopCamera();
        };
    }, [open, portalMontado, stopCamera]);

    if (!open || !portalMontado) return null;

    async function capture() {
        if (capturing || !videoRef.current) return;
        try {
            setCapturing(true);
            setError(null);
            const file = await criarFotoLeveDoVideo(videoRef.current);
            await onFile(file);
            stopCamera();
            onClose();
        } catch (e: any) {
            setError(e?.message || "Não foi possível capturar a foto.");
        } finally {
            setCapturing(false);
        }
    }

    async function handleFallback(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.currentTarget.value = "";
        if (!file) return;
        try {
            await onFile(file);
            stopCamera();
            onClose();
        } catch (err: any) {
            setError(err?.message || "Não foi possível usar a foto.");
        }
    }

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Tirar foto"
            className="fixed inset-0 flex items-center justify-center bg-black/80 p-3"
            style={{ zIndex: 2147483647, isolation: "isolate" }}
        >
            <div className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl dark:bg-gray-950">
                <div className="flex items-center justify-between border-b px-4 py-3">
                    <div className="font-semibold">Tirar foto</div>
                    <button
                        type="button"
                        className="rounded-md border px-3 py-1.5 text-sm"
                        disabled={capturing}
                        onClick={() => {
                            stopCamera();
                            onClose();
                        }}
                    >
                        Fechar
                    </button>
                </div>

                <div className="p-3">
                    <div className="overflow-hidden rounded-lg bg-black">
                        <video
                            ref={videoRef}
                            autoPlay
                            muted
                            playsInline
                            className="aspect-[4/3] w-full object-cover"
                        />
                    </div>

                    {starting && <div className="mt-3 text-sm text-muted-foreground">Abrindo câmera...</div>}
                    {error && (
                        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                            {error}
                        </div>
                    )}

                    <input
                        ref={fallbackRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={handleFallback}
                    />

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            className="rounded-md border px-4 py-2 text-sm"
                            disabled={capturing}
                            onClick={() => fallbackRef.current?.click()}
                        >
                            Câmera do aparelho
                        </button>
                        <button
                            type="button"
                            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                            disabled={capturing || starting || Boolean(error)}
                            onClick={capture}
                        >
                            {capturing ? "Capturando..." : "Capturar foto"}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body,
    );
}

function ImageUploadButtons({
    disabled,
    onFile,
    onCameraVisibilityChange,
}: {
    disabled?: boolean;
    onFile: (file: File) => Promise<void> | void;
    onCameraVisibilityChange?: (open: boolean) => void;
}) {
    const galleryRef = React.useRef<HTMLInputElement>(null);
    const [cameraOpen, setCameraOpen] = React.useState(false);

    const handle = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.currentTarget.value = "";
        if (!file) return;
        await onFile(file);
    };

    return (
        <>
            <div className="flex flex-wrap gap-2">
                <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={handle} />
                <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
                    disabled={disabled}
                    onClick={() => galleryRef.current?.click()}
                >
                    <IconUpload className="size-4" />
                    Galeria
                </button>
                <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
                    disabled={disabled}
                    onClick={() => {
                        onCameraVisibilityChange?.(true);
                        setCameraOpen(true);
                    }}
                >
                    <IconCamera className="size-4" />
                    Tirar foto
                </button>
            </div>
            <CameraCaptureDialog
                open={cameraOpen}
                onClose={() => {
                    setCameraOpen(false);
                    onCameraVisibilityChange?.(false);
                }}
                onFile={onFile}
            />
        </>
    );
}


function ComprovanteUploadButtons({
    disabled,
    onFile,
}: {
    disabled?: boolean;
    onFile: (file: File) => Promise<void> | void;
}) {
    const arquivoRef = React.useRef<HTMLInputElement>(null);
    const [cameraOpen, setCameraOpen] = React.useState(false);

    const handle = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.currentTarget.value = "";
        if (!file) return;
        await onFile(file);
    };

    return (
        <>
            <div className="flex flex-wrap gap-2">
                <input
                    ref={arquivoRef}
                    type="file"
                    accept="image/*,application/pdf,.pdf"
                    className="hidden"
                    onChange={handle}
                />

                <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
                    disabled={disabled}
                    onClick={() => arquivoRef.current?.click()}
                >
                    <IconUpload className="size-4" />
                    Imagem / PDF
                </button>

                <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
                    disabled={disabled}
                    onClick={() => setCameraOpen(true)}
                >
                    <IconCamera className="size-4" />
                    Tirar foto
                </button>
            </div>
            <CameraCaptureDialog open={cameraOpen} onClose={() => setCameraOpen(false)} onFile={onFile} />
        </>
    );
}

/* =========================================================
   PEDIDOS ONLINE / WOOCOMMERCE — comportamento existente
   ========================================================= */
type WcOrder = {
    id: number;
    status:
    | "pending"
    | "processing"
    | "on-hold"
    | "completed"
    | "cancelled"
    | "refunded"
    | "failed";
    date_created: string;
    number: string;
    currency: string;
    total: string;
    customer_note?: string;
    billing?: {
        first_name?: string;
        last_name?: string;
        email?: string;
        phone?: string;
    };
    shipping?: {
        first_name?: string;
        last_name?: string;
        address_1?: string;
        address_2?: string;
        city?: string;
        state?: string;
        postcode?: string;
    };
};

type Meta = { key: string; value: any };

type WcOrderFull = WcOrder & {
    meta_data?: Meta[];
    line_items?: Array<{
        id: number;
        name: string;
        quantity: number;
        total: string;
        product_id?: number;
        variation_id?: number;
        sku?: string;
        meta_data?: Meta[];
        image?: { id: number | string; src: string };
    }>;
    shipping_lines?: Array<{ id: number; method_title: string; total: string }>;
};

type OrdersResponse = {
    data: WcOrder[];
    meta: { page: number; per_page: number; total: number; totalPages: number };
};

const WC_STATUS_OPTIONS: Array<{ value: WcOrder["status"] | "all"; label: string }> = [
    { value: "all", label: "Todos" },
    { value: "pending", label: "Pendente" },
    { value: "processing", label: "Processando" },
    { value: "on-hold", label: "Em espera" },
    { value: "completed", label: "Entregue" },
    { value: "cancelled", label: "Cancelado" },
    { value: "refunded", label: "Reembolsado" },
    { value: "failed", label: "Falhou" },
];

function formatCurrency(v: string | number, currency = "BRL") {
    const num = typeof v === "string" ? Number(v) : v;
    if (Number.isNaN(num)) return String(v);
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(num);
}

function formatDate(iso?: string | null) {
    if (!iso) return "—";
    try {
        const dt = new Date(iso.replace(" ", "T"));
        if (Number.isNaN(dt.getTime())) return iso;
        return dt.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    } catch {
        return iso;
    }
}

function clsWcStatusBadge(s: WcOrder["status"]) {
    switch (s) {
        case "pending":
            return "bg-amber-100 text-amber-800 border-amber-200";
        case "processing":
            return "bg-blue-100 text-blue-800 border-blue-200";
        case "on-hold":
            return "bg-slate-100 text-slate-800 border-slate-200";
        case "completed":
            return "bg-emerald-100 text-emerald-900 border-emerald-200";
        case "cancelled":
            return "bg-rose-100 text-rose-800 border-rose-200";
        case "refunded":
            return "bg-purple-100 text-purple-900 border-purple-200";
        case "failed":
            return "bg-gray-200 text-gray-700 border-gray-300";
        default:
            return "bg-muted text-foreground border-border";
    }
}

function onlyDigits(s?: string | null) {
    return (s || "").replace(/\D+/g, "");
}

function findMetaValue(metas: Meta[] | undefined, keys: string[]): string | undefined {
    if (!metas?.length) return undefined;
    const lower = keys.map((k) => k.toLowerCase());
    for (const m of metas) {
        const k = String(m.key || "").toLowerCase();
        if (lower.some((kk) => k.includes(kk))) {
            const v = typeof m.value === "string" ? m.value : JSON.stringify(m.value);
            if (v?.trim()) return v;
        }
    }
    return undefined;
}

function buildWhatsAppText(order: WcOrderFull) {
    const NL = "\r\n";
    const ZWSP = "\u200B";
    const itens = (order.line_items || []).map((i) => i.name).filter(Boolean);
    const pedidoNome = itens.join(", ");
    const cliente = `${order.billing?.first_name || ""} ${order.billing?.last_name || ""}`.trim();
    const phone = onlyDigits(order.billing?.phone);
    const valor = formatCurrency(order.total, order.currency || "BRL");
    const localEntrega = [order.shipping?.address_1, order.shipping?.address_2].filter(Boolean).join(" - ");
    const falecido =
        findMetaValue(order.meta_data, [
            "shipping_falecido_nome",
            "falecido_nome",
            "nome_falecido",
            "nome_do_falecido",
        ]) || order.shipping?.first_name || "";
    const frase =
        findMetaValue(order.meta_data, ["frase_para_a_faixa", "frase da coroa", "frase da faixa", "faixa", "mensagem"]) ||
        findMetaValue(order.line_items?.flatMap((li) => li.meta_data || []), [
            "frase_para_a_faixa",
            "frase da coroa",
            "frase da faixa",
            "faixa",
            "mensagem",
        ]) ||
        "";

    const rawLines = [
        `*Pedido:* ${pedidoNome || `#${order.number || order.id}`}`,
        `*Origem:* Loja On-line`,
        `*Cliente:* ${cliente || "—"}`,
        `*Telefone:* ${phone || "—"}`,
        `*Valor:* ${valor}`,
        `*Local de Entrega:* ${localEntrega || "—"}`,
        `*Falecido(a):* ${falecido || "—"}`,
        `*Frase da Coroa:* ${frase || "—"}`,
        `*Comprovante de pagamento:*`,
    ];

    const out: string[] = [];
    rawLines.forEach((l, i) => {
        out.push(l.trimStart());
        if (i < rawLines.length - 1) out.push(ZWSP);
    });
    return out.join(NL);
}

async function shareOrOpenWhatsApp(text: string, toPhone?: string) {
    const phone = onlyDigits(toPhone);
    if (typeof navigator !== "undefined" && (navigator as any).share) {
        try {
            await (navigator as any).share({ text });
            return;
        } catch {
            // segue para fallback
        }
    }

    const encoded = encodeURIComponent(text);
    const isMobile = /Android|iPhone|iPad|iPod|Windows Phone/i.test(
        (typeof navigator !== "undefined" && navigator.userAgent) || "",
    );
    const deep = phone && isMobile
        ? `whatsapp://send?phone=${phone}&text=${encoded}`
        : `whatsapp://send?text=${encoded}`;
    const opened = window.open(deep, "_blank");
    if (opened) return;

    const webUrl = phone
        ? `https://wa.me/${phone}?text=${encoded}`
        : `https://web.whatsapp.com/send?text=${encoded}`;
    const openedWeb = window.open(webUrl, "_blank", "noopener,noreferrer");
    if (openedWeb) return;

    try {
        await navigator.clipboard.writeText(text);
    } catch {
        // ignore
    }
    window.open(phone ? `https://wa.me/${phone}` : "https://web.whatsapp.com/", "_blank");
}

async function convertToJpegWithWhiteBg(blob: Blob): Promise<Blob> {
    const imgUrl = URL.createObjectURL(blob);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = reject;
            im.src = imgUrl;
        });
        const canvas = document.createElement("canvas");
        canvas.width = img.width || 1024;
        canvas.height = img.height || 1024;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return await new Promise<Blob>((resolve) =>
            canvas.toBlob((b) => resolve(b as Blob), "image/jpeg", 0.92),
        );
    } finally {
        URL.revokeObjectURL(imgUrl);
    }
}

async function shareImageUrl(imageUrl: string) {
    if (!imageUrl) return;
    try {
        const resp = await fetch(imageUrl, { mode: "cors", cache: "no-store" });
        if (resp.ok) {
            let blob = await resp.blob();
            if (blob.type === "image/png") {
                try {
                    blob = await convertToJpegWithWhiteBg(blob);
                } catch {
                    // mantém original
                }
            }
            const file = new File([blob], `produto.${blob.type.includes("jpeg") ? "jpg" : "png"}`, {
                type: blob.type || "image/jpeg",
            });
            const navAny = navigator as any;
            if (navAny.canShare?.({ files: [file] }) && navAny.share) {
                await navAny.share({ files: [file] });
                return;
            }
        }
    } catch {
        // fallback abaixo
    }

    try {
        const navAny = navigator as any;
        if (navAny.share) {
            await navAny.share({ url: imageUrl });
            return;
        }
    } catch {
        // fallback abaixo
    }
    window.open(imageUrl, "_blank", "noopener,noreferrer");
}

/* =========================================================
   PÁGINA
   ========================================================= */
export default function Page() {
    const [tab, setTab] = React.useState<"confeccao" | "finalizadas">("confeccao");
    const [isDesktop, setIsDesktop] = React.useState(false);
    const [usuarioAtual, setUsuarioAtual] = React.useState("");
    const pageScrollRef = React.useRef<HTMLDivElement>(null);

    // Alguns shells fixos/PWAs/WebViews permitem arrastar a barra vertical, mas
    // interceptam a roda do mouse antes de o container principal rolar.
    // Este fallback atua em capture no window: respeita qualquer scroll interno
    // (modais/drawers/listas) e, fora deles, move o scroll real da página.
    React.useEffect(() => {
        const root = pageScrollRef.current;
        if (!root) return;

        const canScrollInDirection = (element: HTMLElement, deltaY: number) => {
            if (element.scrollHeight <= element.clientHeight + 1) return false;
            if (deltaY > 0) {
                return element.scrollTop + element.clientHeight < element.scrollHeight - 1;
            }
            return element.scrollTop > 0;
        };

        const isScrollableY = (element: HTMLElement) => {
            const overflowY = window.getComputedStyle(element).overflowY;
            return /auto|scroll|overlay/i.test(overflowY);
        };

        const normalizeDeltaY = (event: WheelEvent, reference: HTMLElement) => {
            if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * 40;
            if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
                return event.deltaY * Math.max(1, reference.clientHeight);
            }
            return event.deltaY;
        };

        const findInnerScrollable = (start: HTMLElement | null, deltaY: number) => {
            let current = start;
            while (current && current !== root) {
                if (isScrollableY(current) && canScrollInDirection(current, deltaY)) {
                    return current;
                }
                current = current.parentElement;
            }
            return null;
        };

        const findMainScrollable = (deltaY: number): HTMLElement | null => {
            let current: HTMLElement | null = root;
            while (current) {
                if (isScrollableY(current) && canScrollInDirection(current, deltaY)) {
                    return current;
                }
                current = current.parentElement;
            }

            const doc = document.scrollingElement as HTMLElement | null;
            if (doc && canScrollInDirection(doc, deltaY)) return doc;
            return null;
        };

        const onWheel = (event: WheelEvent) => {
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (Math.abs(event.deltaY) < 0.01) return;

            const target = event.target instanceof HTMLElement ? event.target : null;
            if (!target || !root.contains(target)) return;

            const provisionalDelta = event.deltaY;

            // Se o ponteiro estiver sobre um modal/drawer/lista com scroll próprio
            // e ele ainda puder rolar nessa direção, deixa o navegador cuidar.
            if (findInnerScrollable(target, provisionalDelta)) return;

            const scrollTarget = findMainScrollable(provisionalDelta);
            if (!scrollTarget) return;

            const deltaY = normalizeDeltaY(event, scrollTarget);
            if (!canScrollInDirection(scrollTarget, deltaY)) return;

            event.preventDefault();
            scrollTarget.scrollTop += deltaY;
        };

        window.addEventListener("wheel", onWheel, { passive: false, capture: true });
        return () => window.removeEventListener("wheel", onWheel, true);
    }, []);

    React.useEffect(() => {
        let ativo = true;
        const controller = new AbortController();

        async function carregarUsuarioAtual() {
            try {
                const res = await fetch(USUARIO_ATUAL_API, {
                    method: "GET",
                    credentials: "include",
                    cache: "no-store",
                    headers: { Accept: "application/json" },
                    signal: controller.signal,
                });

                const json: UsuarioAtualResponse = await res.json().catch(() => ({}));

                if (!ativo || !res.ok || json?.erro) return;

                const nome = String(json?.usuario || json?.nome || "")
                    .replace(/\s+/g, " ")
                    .trim();

                if (nome) setUsuarioAtual(nome);
            } catch (e: any) {
                if (e?.name === "AbortError") return;
            }
        }

        void carregarUsuarioAtual();

        return () => {
            ativo = false;
            controller.abort();
        };
    }, []);

    React.useEffect(() => {
        const media = window.matchMedia("(min-width: 768px)");
        const atualizar = () => setIsDesktop(media.matches);

        atualizar();
        media.addEventListener?.("change", atualizar);

        return () => media.removeEventListener?.("change", atualizar);
    }, []);

    /* -------------------------
       Falecidos no quadro
       ------------------------- */
    const [falecidosQuadro, setFalecidosQuadro] = React.useState<AtendimentoResumo[]>([]);
    const [falecidosLoading, setFalecidosLoading] = React.useState(false);
    const [falecidosError, setFalecidosError] = React.useState<string | null>(null);
    const falecidosLoadedAtRef = React.useRef(0);
    const falecidosAbortRef = React.useRef<AbortController | null>(null);

    const carregarFalecidosQuadro = React.useCallback(async (force = false) => {
        const agora = Date.now();

        // Não mantém mais polling em segundo plano. Ao abrir NOVO,
        // reaproveita por 30s o resultado já carregado.
        if (
            !force &&
            falecidosQuadro.length > 0 &&
            agora - falecidosLoadedAtRef.current < 30_000
        ) {
            return;
        }

        falecidosAbortRef.current?.abort();
        const controller = new AbortController();
        falecidosAbortRef.current = controller;

        setFalecidosLoading(true);
        setFalecidosError(null);

        try {
            const res = await fetch(ATENDIMENTOS_API, {
                credentials: "include",
                headers: { Accept: "application/json" },
                signal: controller.signal,
            });

            if (!res.ok) {
                throw new Error(`Não foi possível consultar o quadro de atendimentos (${res.status}).`);
            }

            const json = await res.json();
            const rows = Array.isArray(json) ? (json as AtendimentoResumo[]) : [];

            const ativos = rows
                .filter(atendimentoEstaNoQuadro)
                .filter((r) => String(r.falecido || "").trim() !== "");

            const unicos = Array.from(
                new Map(
                    ativos.map((r) => [
                        String(r.falecido || "").trim().toLocaleLowerCase("pt-BR"),
                        r,
                    ]),
                ).values(),
            ).sort((a, b) =>
                String(a.falecido || "").localeCompare(String(b.falecido || ""), "pt-BR"),
            );

            setFalecidosQuadro(unicos);
            falecidosLoadedAtRef.current = Date.now();
        } catch (e: any) {
            if (e?.name === "AbortError") return;
            setFalecidosError(e?.message || "Erro ao consultar os falecidos do quadro.");
        } finally {
            if (falecidosAbortRef.current === controller) {
                falecidosAbortRef.current = null;
                setFalecidosLoading(false);
            }
        }
    }, [falecidosQuadro.length]);

    React.useEffect(() => {
        return () => falecidosAbortRef.current?.abort();
    }, []);

    /* -------------------------
       Modelos de Coroa no estoque
       ------------------------- */
    const [modeloTipo, setModeloTipo] = React.useState<CoroaTipo>("");
    const [modeloModalOpen, setModeloModalOpen] = React.useState(false);
    const [modeloLoading, setModeloLoading] = React.useState(false);
    const [modeloError, setModeloError] = React.useState<string | null>(null);
    const [modeloBusca, setModeloBusca] = React.useState("");
    const [estoqueProdutos, setEstoqueProdutos] = React.useState<EstoqueProduto[]>([]);
    const [estoqueSaldos, setEstoqueSaldos] = React.useState<EstoqueSaldo[]>([]);
    const [estoqueDepositos, setEstoqueDepositos] = React.useState<EstoqueDeposito[]>([]);
    const [modeloItemIndex, setModeloItemIndex] = React.useState<number | null>(null);
    const [modeloDeposito, setModeloDeposito] = React.useState<CoroaDeposito>("");
    const estoqueLoadedAtRef = React.useRef(0);
    const estoqueAbortRef = React.useRef<AbortController | null>(null);

    // Em Android / dispositivos touch, bloquear o body pode interromper o gesto
    // vertical de listas internas em alguns WebViews. Nesses aparelhos deixamos
    // o body livre e o próprio modal contém o overscroll. Em desktop mantemos
    // o bloqueio para impedir a página de fundo de se mover.
    React.useEffect(() => {
        if (!modeloModalOpen) return;

        const touchLike =
            window.matchMedia?.("(pointer: coarse)")?.matches ||
            /Android/i.test(navigator.userAgent || "");

        if (touchLike) return;

        const bodyOverflow = document.body.style.overflow;
        const bodyOverscrollBehavior = document.body.style.overscrollBehavior;
        const htmlOverflow = document.documentElement.style.overflow;

        document.body.style.overflow = "hidden";
        document.body.style.overscrollBehavior = "none";
        document.documentElement.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = bodyOverflow;
            document.body.style.overscrollBehavior = bodyOverscrollBehavior;
            document.documentElement.style.overflow = htmlOverflow;
        };
    }, [modeloModalOpen]);

    const depositoIdPorNome = React.useMemo(() => {
        const map = new Map<string, number>();
        for (const dep of estoqueDepositos) {
            const nome = normalizarTextoEstoque(dep?.nome).toUpperCase();
            if (nome) map.set(nome, Number(dep?.id || 0));
        }
        return map;
    }, [estoqueDepositos]);

    const saldoPorProdutoDeposito = React.useMemo(() => {
        const map = new Map<string, number>();
        for (const saldo of estoqueSaldos) {
            const pid = Number(saldo?.produto_id || 0);
            const did = Number(saldo?.deposito_id || 0);
            if (pid <= 0 || did <= 0) continue;
            map.set(`${pid}|${did}`, Math.max(0, Number(saldo?.quantidade || 0)));
        }
        return map;
    }, [estoqueSaldos]);

    const saldoModeloSelecionado = React.useCallback((produtoId: number) => {
        if (modeloTipo !== "artificial" || !modeloDeposito) return 0;
        const did = depositoIdPorNome.get(modeloDeposito) || 0;
        return did > 0 ? (saldoPorProdutoDeposito.get(`${produtoId}|${did}`) || 0) : 0;
    }, [modeloTipo, modeloDeposito, depositoIdPorNome, saldoPorProdutoDeposito]);

    const modelosDisponiveis = React.useMemo(() => {
        const busca = normalizarTextoEstoque(modeloBusca);
        return estoqueProdutos
            .filter((produto) => Number(produto?.ativo ?? 1) === 1)
            .filter((produto) => {
                if (modeloTipo === "natural") return categoriaEhCoroaNatural(produto.categoria_nome);
                if (modeloTipo === "artificial") {
                    if (modeloDeposito !== "MEMORIAL" && modeloDeposito !== "FUNERARIA") return false;
                    const did = depositoIdPorNome.get(modeloDeposito) || 0;
                    const saldo = did > 0 ? (saldoPorProdutoDeposito.get(`${Number(produto.id)}|${did}`) || 0) : 0;
                    return categoriaEhCoroaArtificial(produto.categoria_nome) && saldo > 0;
                }
                return false;
            })
            .filter((produto) => {
                if (!busca) return true;
                return normalizarTextoEstoque(produto.nome).includes(busca) || normalizarTextoEstoque(produto.codigo_barras).includes(busca);
            })
            .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));
    }, [estoqueProdutos, modeloTipo, modeloDeposito, depositoIdPorNome, saldoPorProdutoDeposito, modeloBusca]);

    const carregarModelosCoroa = React.useCallback(async (force = false) => {
        const agora = Date.now();

        // O mesmo estoque serve para todas as coroas do formulário.
        // Evita baixar novamente a lista a cada Coroa 1, Coroa 2, etc.
        if (
            !force &&
            estoqueProdutos.length > 0 &&
            agora - estoqueLoadedAtRef.current < 60_000
        ) {
            return;
        }

        estoqueAbortRef.current?.abort();
        const controller = new AbortController();
        estoqueAbortRef.current = controller;

        setModeloLoading(true);
        setModeloError(null);

        try {
            const url = new URL(MATERIAIS_API, window.location.origin);
            url.searchParams.set("init", "1");

            const res = await fetch(url.toString(), {
                method: "GET",
                credentials: "include",
                headers: { Accept: "application/json" },
                signal: controller.signal,
            });

            const json: MateriaisInitResponse = await res.json().catch(() => ({}));

            if (res.status === 401 || json?.need_login) {
                throw new Error("Login necessário para consultar o estoque.");
            }

            if (!res.ok || !json?.ok) {
                throw new Error(json?.msg || `Não foi possível consultar o estoque (${res.status}).`);
            }

            setEstoqueProdutos(Array.isArray(json.produtos) ? json.produtos : []);
            setEstoqueSaldos(Array.isArray(json.saldos) ? json.saldos : []);
            setEstoqueDepositos(Array.isArray(json.depositos) ? json.depositos : []);
            estoqueLoadedAtRef.current = Date.now();
        } catch (e: any) {
            if (e?.name === "AbortError") return;
            setModeloError(e?.message || "Erro ao carregar os modelos de coroas.");
        } finally {
            if (estoqueAbortRef.current === controller) {
                estoqueAbortRef.current = null;
                setModeloLoading(false);
            }
        }
    }, [estoqueProdutos.length]);

    React.useEffect(() => {
        return () => estoqueAbortRef.current?.abort();
    }, []);

    function abrirSeletorModelo(itemIndex: number, tipo: CoroaTipo, deposito: CoroaDeposito = "") {
        if (!tipo) return;
        if (tipo === "artificial" && deposito !== "MEMORIAL" && deposito !== "FUNERARIA") {
            setModeloError("Selecione primeiro o depósito MEMORIAL ou FUNERÁRIA.");
            return;
        }
        setModeloItemIndex(itemIndex);
        setModeloTipo(tipo);
        setModeloDeposito(tipo === "artificial" ? deposito : "");
        setModeloBusca("");
        setModeloError(null);
        setModeloModalOpen(true);
        void carregarModelosCoroa();
    }

    function selecionarModeloCoroa(produto: EstoqueProduto) {
        if (modeloItemIndex == null) return;

        setNewItems((atuais) =>
            atuais.map((item, index) =>
                index === modeloItemIndex
                    ? {
                        ...item,
                        tipo_coroa: modeloTipo,
                        produto,
                    }
                    : item,
            ),
        );

        setModeloModalOpen(false);
        setModeloBusca("");
        setModeloItemIndex(null);
    }

    /* -------------------------
       Manual: dados / Confecção / Histórico
       ------------------------- */

    // Confecção: novo, coroa, faixa e finalizada. O pedido só sai após 'entregue'.
    const [confeccaoOrders, setConfeccaoOrders] = React.useState<ManualOrder[]>([]);
    const [confeccaoLoading, setConfeccaoLoading] = React.useState(false);
    const [confeccaoError, setConfeccaoError] = React.useState<string | null>(null);
    const [confeccaoQ, setConfeccaoQ] = React.useState("");
    const [confeccaoStatusFilter, setConfeccaoStatusFilter] = React.useState<"todos" | "novo" | "em_confeccao" | "finalizada">("todos");
    const [confeccaoAppliedQ, setConfeccaoAppliedQ] = React.useState("");
    const [confeccaoAppliedStatus, setConfeccaoAppliedStatus] = React.useState<"todos" | "novo" | "em_confeccao" | "finalizada">("todos");
    const [confeccaoRefreshToken, setConfeccaoRefreshToken] = React.useState(0);
    const [confeccaoPage, setConfeccaoPage] = React.useState(1);
    const confeccaoPerPage = 30;
    const [confeccaoTotal, setConfeccaoTotal] = React.useState(0);
    const [confeccaoTotalPages, setConfeccaoTotalPages] = React.useState(1);
    // 19/11/2026: true enquanto a fila mostra a cópia da última visita e espera os dados novos.
    const [confeccaoDesatualizada, setConfeccaoDesatualizada] = React.useState(false);

    // Pedidos Manuais: histórico somente após confirmação de entrega.
    const [manualHistoricoOrders, setManualHistoricoOrders] = React.useState<ManualOrder[]>([]);
    const [manualLoading, setManualLoading] = React.useState(false);
    const [manualError, setManualError] = React.useState<string | null>(null);
    const [manualQ, setManualQ] = React.useState("");
    const [manualStatusFilter, setManualStatusFilter] = React.useState<"todos" | "entregue">("todos");
    const [manualOrigemFilter, setManualOrigemFilter] = React.useState<"todos" | "venda_direta" | "loja_online">("todos");
    const [manualAfter, setManualAfter] = React.useState("");
    const [manualBefore, setManualBefore] = React.useState("");
    const [manualAppliedQ, setManualAppliedQ] = React.useState("");
    const [manualAppliedStatus, setManualAppliedStatus] = React.useState<"todos" | "entregue">("todos");
    const [manualAppliedOrigem, setManualAppliedOrigem] = React.useState<"todos" | "venda_direta" | "loja_online">("todos");
    const [manualAppliedAfter, setManualAppliedAfter] = React.useState("");
    const [manualAppliedBefore, setManualAppliedBefore] = React.useState("");
    const [manualRefreshToken, setManualRefreshToken] = React.useState(0);
    const [manualPage, setManualPage] = React.useState(1);
    const [manualPerPage, setManualPerPage] = React.useState(20);
    const [manualTotal, setManualTotal] = React.useState(0);
    const [manualTotalPages, setManualTotalPages] = React.useState(1);
    const [resumoTiposHistorico, setResumoTiposHistorico] = React.useState<ResumoTiposCoroas | null>(null);
    const confeccaoAbortRef = React.useRef<AbortController | null>(null);
    const historicoAbortRef = React.useRef<AbortController | null>(null);
    const onlineSyncLoadedAtRef = React.useRef(0);
    /** 09/11/2026: pedidos da loja que o servidor recusou ao levar para a Confecção (aparece um aviso na aba). */
    const [onlineSyncErros, setOnlineSyncErros] = React.useState<Array<{ order_id: number; numero?: string; cliente?: string; criado_em?: string; message: string }>>([]);
    const [onlineSyncFalha, setOnlineSyncFalha] = React.useState<string | null>(null);
    const [entregaEstoque, setEntregaEstoque] = React.useState<EntregaEstoqueEstado | null>(null);
    const onlineSyncPromiseRef = React.useRef<Promise<void> | null>(null);

    const sincronizarPedidosOnlineConfeccao = React.useCallback(async (force = false) => {
        const agora = Date.now();

        // Evita consultar o WooCommerce várias vezes por causa de filtros/paginação.
        // O botão Atualizar força uma nova reconciliação imediatamente.
        if (!force && agora - onlineSyncLoadedAtRef.current < 15_000) return;

        if (onlineSyncPromiseRef.current) {
            await onlineSyncPromiseRef.current;
            return;
        }

        const tarefa = (async () => {
            try {
                const res = await fetch(`/api/wc/orders?sync_confeccao=1&_ts=${Date.now()}`, {
                    method: "GET",
                    cache: "no-store",
                    headers: { Accept: "application/json" },
                });

                const json = await res.json().catch(() => null);

                if (!res.ok) {
                    throw new Error(
                        json?.message ||
                        json?.error ||
                        `Falha ao sincronizar pedidos online com a Confecção (${res.status}).`,
                    );
                }

                if (Array.isArray(json?.erros) && json.erros.length > 0) {
                    console.warn("Alguns pedidos online novos não foram sincronizados com a Confecção:", json.erros);
                }
                setOnlineSyncErros(Array.isArray(json?.erros) ? json.erros : []);
                setOnlineSyncFalha(null);

                onlineSyncLoadedAtRef.current = Date.now();
            } catch (error) {
                // A lista de Confecção continua sendo carregada mesmo se a reconciliação
                // com o WooCommerce falhar. O próximo refresh tenta novamente.
                console.error("Falha na reconciliação WooCommerce → Confecção:", error);
                setOnlineSyncFalha((error as any)?.message || "Não foi possível consultar a loja on-line.");
            } finally {
                onlineSyncPromiseRef.current = null;
            }
        })();

        onlineSyncPromiseRef.current = tarefa;
        await tarefa;
    }, []);

    const fetchConfeccaoOrders = React.useCallback(async (forceFresh = false) => {
        confeccaoAbortRef.current?.abort();
        const controller = new AbortController();
        confeccaoAbortRef.current = controller;

        setConfeccaoLoading(true);
        setConfeccaoError(null);

        try {
            // Reconciliação de segurança. O backend aplica um marco de corte,
            // portanto somente pedidos online criados a partir da ativação desta
            // versão podem entrar na fila de Confecção.
            await sincronizarPedidosOnlineConfeccao(forceFresh);

            const u = new URL(COROAS_API, window.location.origin);
            u.searchParams.set("listar", "1");
            u.searchParams.set("grupo", "confeccao");
            u.searchParams.set("page", String(confeccaoPage));
            u.searchParams.set("per_page", String(confeccaoPerPage));

            if (forceFresh) u.searchParams.set("fresh", String(Date.now()));
            if (confeccaoAppliedQ.trim()) u.searchParams.set("q", confeccaoAppliedQ.trim());
            // O filtro de Status é da coroa (cada uma tem a sua etapa): aplicado abaixo, depois de separar.

            const res = await fetch(u.toString(), {
                credentials: "include",
                cache: forceFresh ? "no-cache" : "default",
                signal: controller.signal,
            });

            const json: ManualListResponse = await res.json().catch(() => ({
                sucesso: false,
                dados: [],
            }));

            if (!res.ok || !json?.sucesso) {
                throw new Error(json?.msg || `Falha ao carregar a confecção (${res.status}).`);
            }

            // Um cartão por coroa; a coroa já entregue sai da Confecção mesmo que as outras do pedido não.
            setConfeccaoOrders(
                separarPedidosPorCoroa(json.dados).filter(
                    (o) =>
                        o.status !== "entregue" &&
                        (confeccaoAppliedStatus === "todos" ||
                            (confeccaoAppliedStatus === "em_confeccao"
                                ? o.status === "coroa" || o.status === "faixa"
                                : o.status === confeccaoAppliedStatus)),
                ),
            );
            setConfeccaoTotal(Math.max(0, Number(json.meta?.total || 0)));
            setConfeccaoTotalPages(Math.max(1, Number(json.meta?.total_pages || 1)));
            // Guarda a fila padrão (1ª página, sem busca e sem filtro) para a próxima abertura da tela.
            if (confeccaoPage === 1 && !confeccaoAppliedQ.trim() && confeccaoAppliedStatus === "todos") {
                gravarCacheTela("coroas_confeccao", {
                    dados: json.dados,
                    total: Number(json.meta?.total || 0),
                    paginas: Number(json.meta?.total_pages || 1),
                });
            }
        } catch (e: any) {
            if (e?.name === "AbortError") return;
            setConfeccaoError(e?.message || "Erro ao carregar pedidos em confecção.");
        } finally {
            if (confeccaoAbortRef.current === controller) {
                confeccaoAbortRef.current = null;
                setConfeccaoLoading(false);
                setConfeccaoDesatualizada(false);
            }
        }
    }, [
        confeccaoPage,
        confeccaoAppliedQ,
        confeccaoAppliedStatus,
        confeccaoRefreshToken,
        sincronizarPedidosOnlineConfeccao,
    ]);

    const fetchHistoricoOrders = React.useCallback(async (forceFresh = false) => {
        historicoAbortRef.current?.abort();
        const controller = new AbortController();
        historicoAbortRef.current = controller;

        setManualLoading(true);
        setManualError(null);
        setResumoTiposHistorico(null);

        try {
            const u = new URL(COROAS_API, window.location.origin);
            u.searchParams.set("listar", "1");
            u.searchParams.set("grupo", "historico");
            // Contagem de TODAS as coroas do filtro, não apenas da página atual.
            u.searchParams.set("resumo_tipos", "1");
            u.searchParams.set("resumo_origem", manualAppliedOrigem);
            u.searchParams.set("page", String(manualPage));
            u.searchParams.set("per_page", String(manualPerPage));

            if (forceFresh) u.searchParams.set("fresh", String(Date.now()));
            if (manualAppliedQ.trim()) u.searchParams.set("q", manualAppliedQ.trim());
            if (manualAppliedStatus !== "todos") {
                u.searchParams.set("status", manualAppliedStatus);
            }
            if (manualAppliedAfter) u.searchParams.set("after", manualAppliedAfter);
            if (manualAppliedBefore) u.searchParams.set("before", manualAppliedBefore);

            const res = await fetch(u.toString(), {
                credentials: "include",
                cache: forceFresh ? "no-cache" : "default",
                signal: controller.signal,
            });

            const json: ManualListResponse = await res.json().catch(() => ({
                sucesso: false,
                dados: [],
            }));

            if (!res.ok || !json?.sucesso) {
                throw new Error(json?.msg || `Falha ao carregar pedidos manuais (${res.status}).`);
            }

            setManualHistoricoOrders(separarPedidosPorCoroa(json.dados));
            setManualTotal(Math.max(0, Number(json.meta?.total || 0)));
            setManualTotalPages(Math.max(1, Number(json.meta?.total_pages || 1)));
            const stats = json.meta?.resumo_tipos;
            setResumoTiposHistorico(stats ? {
                naturais: Math.max(0, Number(stats.naturais) || 0),
                artificiais: Math.max(0, Number(stats.artificiais) || 0),
                nao_classificadas: Math.max(0, Number(stats.nao_classificadas) || 0),
                total_coroas: Math.max(0, Number(stats.total_coroas) || 0),
                ...(stats.naturais_confeccionadas != null ? {
                    naturais_confeccionadas: Math.max(0, Number(stats.naturais_confeccionadas) || 0),
                    confeccao_por: Array.isArray(stats.confeccao_por)
                        ? stats.confeccao_por.map((p: any) => ({ nome: String(p?.nome || "Não informado"), qtd: Math.max(0, Number(p?.qtd) || 0) }))
                        : [],
                } : {}),
            } : null);
        } catch (e: any) {
            if (e?.name === "AbortError") return;
            setManualError(e?.message || "Erro ao carregar pedidos manuais.");
        } finally {
            if (historicoAbortRef.current === controller) {
                historicoAbortRef.current = null;
                setManualLoading(false);
            }
        }
    }, [
        manualPage,
        manualPerPage,
        manualAppliedQ,
        manualAppliedStatus,
        manualAppliedAfter,
        manualAppliedBefore,
        manualAppliedOrigem,
        manualRefreshToken,
    ]);

    // Depois de uma alteração atualiza somente a lista que o usuário está vendo.
    const fetchManualOrders = React.useCallback(async (forceFresh = false) => {
        if (tab === "confeccao") {
            await fetchConfeccaoOrders(forceFresh);
        } else if (tab === "finalizadas") {
            await fetchHistoricoOrders(forceFresh);
        }
    }, [tab, fetchConfeccaoOrders, fetchHistoricoOrders]);

    // 19/11/2026: ao abrir a tela, mostra na hora a fila da última visita; a atualizada chega em seguida.
    React.useEffect(() => {
        const guardada = lerCacheTela<{ dados: ManualOrder[]; total: number; paginas: number }>("coroas_confeccao");
        if (!guardada || !Array.isArray(guardada.dados)) return;
        setConfeccaoOrders(separarPedidosPorCoroa(guardada.dados).filter((o) => o.status !== "entregue"));
        setConfeccaoTotal(Math.max(0, Number(guardada.total || 0)));
        setConfeccaoTotalPages(Math.max(1, Number(guardada.paginas || 1)));
        setConfeccaoDesatualizada(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    React.useEffect(() => {
        if (tab !== "confeccao") return;
        void fetchConfeccaoOrders();
    }, [tab, fetchConfeccaoOrders]);

    React.useEffect(() => {
        if (tab !== "finalizadas") return;
        void fetchHistoricoOrders();
    }, [tab, fetchHistoricoOrders]);

    React.useEffect(() => {
        return () => {
            confeccaoAbortRef.current?.abort();
            historicoAbortRef.current?.abort();
        };
    }, []);

    /* -------------------------
       Manual: novo pedido
       ------------------------- */
    const [newOpen, setNewOpen] = React.useState(false);
    const [newSaving, setNewSaving] = React.useState(false);
    const [newError, setNewError] = React.useState<string | null>(null);
    const [newAtendimentoSelecionado, setNewAtendimentoSelecionado] = React.useState("");
    const [quantidadeCoroas, setQuantidadeCoroas] = React.useState(1);
    /** 09/11/2026: o que está digitado no campo (pode ficar vazio enquanto a pessoa troca o número no celular). */
    const [quantidadeTexto, setQuantidadeTexto] = React.useState("1");
    const [newItems, setNewItems] = React.useState<NovoCoroaItem[]>([criarNovoCoroaItem()]);
    const [newComprovante, setNewComprovante] = React.useState<File | null>(null);
    /** 21/12/2026: pagamento opcional já no novo pedido (mesmos campos do Concluir venda). */
    const [newPagamentos, setNewPagamentos] = React.useState<LinhaPagamento[]>([]);
    const [lancarPagOs, setLancarPagOs] = React.useState<number | null>(null);
    const [situacaoOs, setSituacaoOs] = React.useState<SituacaoOSCoroa>(null);
    /** OS de coroa aberta por cima da tela (Concluir venda). Pedido antigo (sem OS): volta o anexo de comprovante de antes. */
    const [osCoroaAberta, setOsCoroaAberta] = React.useState<{ id: number; numero: string } | null>(null);
    const [osCoroaErro, setOsCoroaErro] = React.useState<string | null>(null);
    const abrirOSDaCoroa = React.useCallback(async (pedidoId: number) => {
        setOsCoroaErro(null);
        try {
            setOsCoroaAberta(await osDaCoroa(pedidoId));
        } catch (e: any) {
            setOsCoroaErro(e?.message || "Não foi possível abrir a OS do pedido.");
        }
    }, []);
    /* Convênio do pedido avulso: Particular ("") ou uma Prefeitura com pacote de coroa; com Prefeitura, a pergunta da autorização. */
    const [newConvenioId, setNewConvenioId] = React.useState("");
    const [newCoroaAut, setNewCoroaAut] = React.useState<"" | "Sim" | "Não">("");
    const opcoesConvenio = useOpcoesConvenio(newOpen);
    const prefeiturasCoroa = opcoesConvenio.convenios.filter((c) => c.tipo === "PREFEITURA" && c.tem_pacote_coroa);
    const newAutorizada = !!newConvenioId && newCoroaAut === "Sim";
    const totalNovoPedido = newItems.reduce((t, it) => t + (Number(it.produto?.valor) || 0), 0);
    const [newForm, setNewForm] = React.useState({
        solicitante: "",
        telefone: "",
        local_entrega: "",
        observacoes: "",
        falecido: "",
    });
    // 11/11/2026: entrega ou retirada no local. Retirada grava "Retirada no local" no Local de Entrega
    // (o Quadro de Atendimentos mostra a etiqueta "Retirar no local").
    const [newRetirada, setNewRetirada] = React.useState(false);
    // 11/11/2026: atendimento escolhido no Memorial trava o Local de Entrega com a sala do atendimento.
    const atendimentoNovo = React.useMemo(
        () => falecidosQuadro.find((r) => String(r.id || r.falecido || "") === newAtendimentoSelecionado) || null,
        [falecidosQuadro, newAtendimentoSelecionado],
    );
    const localTravadoNovo = !newRetirada && atendimentoNoMemorial(atendimentoNovo);

    function resetNewForm() {
        setNewRetirada(false);
        setNewForm({
            solicitante: "",
            telefone: "",
            local_entrega: "",
            observacoes: "",
            falecido: "",
        });
        setQuantidadeCoroas(1);
        setQuantidadeTexto("1");
        setNewItems([criarNovoCoroaItem()]);
        setNewComprovante(null);
        setNewPagamentos([]);
        setNewConvenioId("");
        setNewCoroaAut("");
        setNewAtendimentoSelecionado("");
        setModeloTipo("");
        setModeloItemIndex(null);
        setModeloDeposito("");
        setModeloModalOpen(false);
        setModeloBusca("");
        setModeloError(null);
        setNewError(null);
    }

    function atualizarQuantidadeCoroas(valor: number) {
        const quantidade = Math.max(1, Math.min(20, Math.floor(Number(valor) || 1)));
        setQuantidadeCoroas(quantidade);
        setQuantidadeTexto(String(quantidade));

        setNewItems((atuais) => {
            const proximos = atuais.slice(0, quantidade);
            while (proximos.length < quantidade) {
                proximos.push(criarNovoCoroaItem());
            }
            return proximos;
        });
    }

    function atualizarItemCoroa(index: number, patch: Partial<NovoCoroaItem>) {
        setNewItems((atuais) =>
            atuais.map((item, i) => (i === index ? { ...item, ...patch } : item)),
        );
    }

    async function salvarNovoPedido(e: React.FormEvent) {
        e.preventDefault();
        setNewError(null);

        if (!newForm.solicitante.trim()) {
            setNewError("Preencha o campo Solicitante.");
            return;
        }

        if (!newForm.telefone.trim()) {
            setNewError("Preencha o campo Telefone.");
            return;
        }

        if (!newRetirada && !newForm.local_entrega.trim()) {
            setNewError("Preencha o campo Local de Entrega.");
            return;
        }

        if (!newForm.falecido.trim()) {
            setNewError("Preencha o campo Falecido(a).");
            return;
        }

        if (quantidadeCoroas < 1 || newItems.length !== quantidadeCoroas) {
            setNewError("Informe corretamente a quantidade de coroas.");
            return;
        }

        for (let i = 0; i < newItems.length; i += 1) {
            const item = newItems[i];

            if (!item.tipo_coroa) {
                setNewError(`Selecione o tipo da Coroa ${i + 1}.`);
                return;
            }

            if (item.tipo_coroa === "artificial" && item.deposito_nome !== "MEMORIAL" && item.deposito_nome !== "FUNERARIA") {
                setNewError(`Selecione o depósito da Coroa ${i + 1} (MEMORIAL ou FUNERÁRIA).`);
                return;
            }

            if (!item.produto?.id || !String(item.produto?.nome || "").trim()) {
                setNewError(`Selecione o modelo da Coroa ${i + 1}.`);
                return;
            }

            if (!item.frase.trim()) {
                setNewError(`Preencha a frase da Coroa ${i + 1}.`);
                return;
            }
        }

        if (newConvenioId && !newCoroaAut) {
            setNewError("Informe se a Prefeitura autorizou a coroa.");
            return;
        }

        const pagamentosAgora = newAutorizada ? [] : newPagamentos;
        const problemaPag = pagamentosAgora.length ? problemaPagamentos(pagamentosAgora, totalNovoPedido) : "";
        if (problemaPag) {
            setNewError(problemaPag);
            return;
        }

        // Prioriza o atendimento explicitamente selecionado. Se o usuário
        // digitou o falecido manualmente, mantém o fallback por nome para
        // preservar a compatibilidade do fluxo anterior.
        const atendimentoSelecionado = falecidosQuadro.find(
            (r) => String(r.id || r.falecido || "") === newAtendimentoSelecionado,
        );

        const match =
            atendimentoSelecionado ||
            falecidosQuadro.find(
                (r) =>
                    String(r.falecido || "").trim().toLocaleLowerCase("pt-BR") ===
                    newForm.falecido.trim().toLocaleLowerCase("pt-BR"),
            );

        // 11/11/2026: atendimento no Memorial (escolhido na lista ou achado pelo nome): a sala vem sempre do atendimento.
        const localEntregaFinal = newRetirada
            ? "Retirada no local"
            : match && atendimentoNoMemorial(match)
              ? localEntregaDoAtendimento(match)
              : newForm.local_entrega.trim();

        setNewSaving(true);

        try {
            const comprovanteEnviar = newAutorizada ? null : newComprovante;
            if (comprovanteEnviar) validarComprovanteFile(comprovanteEnviar);

            const payload = {
                acao: "novo",
                solicitante: newForm.solicitante.trim(),
                telefone: newForm.telefone.trim(),
                local_entrega: localEntregaFinal,
                observacoes: newForm.observacoes.trim(),
                quantidade_coroas: quantidadeCoroas,
                itens: newItems.map((item, index) => ({
                    ordem: index + 1,
                    tipo_coroa: item.tipo_coroa,
                    produto_id: Number(item.produto?.id || 0),
                    deposito_nome: item.tipo_coroa === "artificial" ? item.deposito_nome : null,
                    modelo_coroa: String(item.produto?.nome || "").trim(),
                    frase: item.frase.trim(),
                    valor: Number(item.produto?.valor || 0),
                    foto_produto_url: fotoPrincipalProduto(item.produto),
                })),
                falecido: newForm.falecido.trim(),
                falecido_atendimento_id: match?.id ? Number(match.id) || null : null,
                // Autorizado pela Prefeitura: faturado à Prefeitura (OS Prf), não espera pagamento da família.
                status_pagamento: newAutorizada || comprovanteEnviar ? "pago" : "aguardando_pagamento",
                convenio_id: newConvenioId ? Number(newConvenioId) : 0,
                coroa_autorizada_prefeitura: newConvenioId ? newCoroaAut : "",
                // Pedido criado manualmente nesta página é sempre Venda Direta.
                // Ordem de Serviço é reservada aos pedidos gerados pelo Atendimento Funerário.
                origem: "venda_direta" as ManualOrigem,
            };

            const json = comprovanteEnviar
                ? await postManualComArquivo(payload, "comprovante", comprovanteEnviar)
                : await postManual(payload);

            // Autorizado pela Prefeitura: a autorização vale mais que o tipo — a OS é Prf, não Cor.
            let avisoOS = "";
            if (newAutorizada && json?.id) {
                try {
                    avisoOS = await lancarOSCoroaPrefeitura(Number(json.id));
                } catch (osErr: any) {
                    avisoOS = `O pedido foi salvo, mas a OS da Prefeitura não foi lançada: ${osErr?.message || "erro desconhecido"}. Avise o financeiro.`;
                }
            }

            setNewOpen(false);
            resetNewForm();

            // Novo pedido pertence à Confecção. Não baixa o Histórico sem necessidade.
            setTab("confeccao");
            setConfeccaoPage(1);
            setConfeccaoRefreshToken((v) => v + 1);

            if (json?.notificacao_enviada === false) {
                const erroPush =
                    json?.notificacao?.erro ||
                    "O pedido foi salvo, mas o OneSignal não confirmou o envio da notificação.";
                window.alert(erroPush);
            }
            if (avisoOS) window.alert(avisoOS);
            // Venda direta: cria a OS de coroa. Com o pagamento informado no pedido, já conclui a venda com os comprovantes.
            // Sem pagamento (21/12/2026): a OS não abre mais sozinha — o pagamento é lançado depois pelo Ver do pedido.
            if (!newAutorizada && json?.id) {
                setOsCoroaErro(null);
                let osCriada: { id: number; numero: string } | null = null;
                try {
                    osCriada = await osDaCoroa(Number(json.id));
                } catch (osErr: any) {
                    const motivo = osErr?.message || "erro desconhecido";
                    setOsCoroaErro(motivo);
                    window.alert(`O pedido foi salvo, mas a OS da coroa não foi criada: ${motivo}. Avise o financeiro.`);
                }
                if (osCriada && pagamentosAgora.length) {
                    try {
                        await concluirVendaCoroa(osCriada.id, pagamentosAgora);
                    } catch (pagErr: any) {
                        window.alert(`O pedido foi salvo, mas a venda não foi concluída: ${pagErr?.message || "erro desconhecido"}. Abra o pedido em Ver › Concluir venda.`);
                    }
                }
            }
        } catch (e: any) {
            setNewError(e?.message || "Não foi possível criar o pedido.");
        } finally {
            setNewSaving(false);
        }
    }

    /* -------------------------
       Manual: Ver / Ações
       ------------------------- */
    const [manualPanel, setManualPanel] = React.useState<"ver" | "acoes" | null>(null);
    const [manualDetail, setManualDetail] = React.useState<ManualOrder | null>(null);
    const [manualDetailLoading, setManualDetailLoading] = React.useState(false);
    const [manualActionLoading, setManualActionLoading] = React.useState(false);
    const [manualDetailMsg, setManualDetailMsg] = React.useState<string | null>(null);
    const [manualCopied, setManualCopied] = React.useState(false);
    const manualDetailAbortRef = React.useRef<AbortController | null>(null);
    // Coroa aberta no detalhe/ações (coroas_itens.id). O servidor devolve o pedido inteiro.
    const manualItemIdRef = React.useRef<number | null>(null);
    // 21/12/2026: situação da OS do pedido aberto no Ver (botão "Lançar pagamento e comprovante" para quem abriu a OS)
    const manualDetailId = manualDetail?.id ? Number(manualDetail.id) : 0;
    const manualDetailOnline = manualDetail ? pedidoEhOnline(manualDetail) : false;
    const manualDetailVersao = `${manualDetail?.status_pagamento ?? ""}|${manualDetail?.comprovante_url ?? ""}`;
    React.useEffect(() => {
        setSituacaoOs(null);
        if (!manualDetailId || manualDetailOnline) return;
        let vivo = true;
        situacaoOSDaCoroa(manualDetailId).then((o) => vivo && setSituacaoOs(o)).catch(() => undefined);
        return () => {
            vivo = false;
        };
    }, [manualDetailId, manualDetailOnline, manualDetailVersao, lancarPagOs, osCoroaAberta]);

    const [finalizarOpen, setFinalizarOpen] = React.useState(false);
    const [cameraFinalizacaoAberta, setCameraFinalizacaoAberta] = React.useState(false);
    const [finalizarFile, setFinalizarFile] = React.useState<File | null>(null);
    const [finalizarPreview, setFinalizarPreview] = React.useState<string | null>(null);
    const [finalizarError, setFinalizarError] = React.useState<string | null>(null);

    function limparPreviewFinalizacao() {
        setFinalizarPreview((url) => {
            if (url) URL.revokeObjectURL(url);
            return null;
        });
    }

    React.useEffect(() => {
        return () => {
            if (finalizarPreview) URL.revokeObjectURL(finalizarPreview);
        };
    }, [finalizarPreview]);

    // 11/11/2026: o detalhe confere a sala do velório vinculado (lista dos atendimentos em andamento).
    React.useEffect(() => {
        if (manualPanel === "ver") void carregarFalecidosQuadro(false);
    }, [manualPanel, carregarFalecidosQuadro]);

    /** 11/11/2026: vincula o pedido ao velório (ou atualiza a sala). No Memorial, o local vira a sala do atendimento. */
    async function vincularVelorioManual(atendimento: AtendimentoResumo) {
        if (!manualDetail) return;
        const atendimentoId = Number(atendimento.id || 0);
        if (!atendimentoId) return;
        const localAtual = String(manualDetail.local_entrega || "").trim();
        const localNovo = localEhRetirada(localAtual)
            ? localAtual
            : atendimentoNoMemorial(atendimento)
              ? localEntregaDoAtendimento(atendimento)
              : localAtual || localEntregaDoAtendimento(atendimento);

        setManualActionLoading(true);
        setManualDetailMsg(null);
        try {
            await postManual({
                acao: "editar",
                id: manualDetail.id,
                falecido_atendimento_id: atendimentoId,
                local_entrega: localNovo,
            });
            await carregarManualDetail(manualDetail.id, true);
            await fetchManualOrders(true);
        } catch (e: any) {
            setManualDetailMsg(e?.message || "Não foi possível vincular o pedido ao velório.");
        } finally {
            setManualActionLoading(false);
        }
    }

    async function carregarManualDetail(id: number, forceFresh = false) {
        manualDetailAbortRef.current?.abort();
        const controller = new AbortController();
        manualDetailAbortRef.current = controller;

        setManualDetailLoading(true);
        setManualDetailMsg(null);

        try {
            const u = new URL(COROAS_API, window.location.origin);
            u.searchParams.set("id", String(id));
            if (forceFresh) u.searchParams.set("fresh", String(Date.now()));

            const res = await fetch(u.toString(), {
                credentials: "include",
                cache: forceFresh ? "no-cache" : "default",
                signal: controller.signal,
            });

            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json?.sucesso) {
                throw new Error(json?.msg || "Não foi possível carregar o pedido.");
            }

            const coroa = coroaDoPedido(json.dado as ManualOrder, manualItemIdRef.current);
            setManualDetail(coroa);
            return coroa;
        } catch (e: any) {
            if (e?.name === "AbortError") return null;
            setManualDetail(null);
            setManualDetailMsg(e?.message || "Erro ao carregar pedido.");
            return null;
        } finally {
            if (manualDetailAbortRef.current === controller) {
                manualDetailAbortRef.current = null;
                setManualDetailLoading(false);
            }
        }
    }

    async function openManualView(alvo: number | ManualOrder) {
        const id = typeof alvo === "number" ? alvo : alvo.id;
        manualItemIdRef.current = typeof alvo === "number" ? null : alvo._item_id ?? null;
        setManualPanel("ver");
        setManualDetail(null);
        setManualCopied(false);
        await carregarManualDetail(id);
    }

    async function openManualActions(alvo: number | ManualOrder) {
        const id = typeof alvo === "number" ? alvo : alvo.id;
        manualItemIdRef.current = typeof alvo === "number" ? null : alvo._item_id ?? null;
        setManualPanel("acoes");
        setManualDetail(null);
        await carregarManualDetail(id);
    }

    async function postManual(payload: Record<string, any>) {
        const payloadComUsuario = {
            ...payload,
            ...(usuarioAtual ? { usuario_nome: usuarioAtual } : {}),
        };

        const res = await fetch(COROAS_API, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(payloadComUsuario),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.sucesso) {
            const erro: Error & { dados?: any } = new Error(json?.msg || "Não foi possível concluir a operação.");
            erro.dados = json;
            throw erro;
        }
        return json;
    }

    async function postManualComArquivo(
        payload: Record<string, any>,
        campoArquivo: "foto_coroa" | "comprovante",
        file: File,
    ) {
        const payloadComUsuario = {
            ...payload,
            ...(usuarioAtual ? { usuario_nome: usuarioAtual } : {}),
        };

        const form = new FormData();
        Object.entries(payloadComUsuario).forEach(([key, value]) => {
            if (value === undefined || value === null) return;
            if (typeof value === "object") {
                form.append(key, JSON.stringify(value));
            } else {
                form.append(key, String(value));
            }
        });
        form.append(campoArquivo, file, file.name || `${campoArquivo}.jpg`);

        const res = await fetch(COROAS_API, {
            method: "POST",
            credentials: "include",
            body: form,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.sucesso) {
            throw new Error(json?.msg || "Não foi possível concluir a operação.");
        }
        return json;
    }

    async function anexarComprovanteManual(file: File) {
        if (!manualDetail) return;
        setManualActionLoading(true);
        setManualDetailMsg(null);

        try {
            validarComprovanteFile(file);
            await postManualComArquivo(
                {
                    acao: "anexar_comprovante",
                    id: manualDetail.id,
                },
                "comprovante",
                file,
            );
            await postManual({
                acao: "atualizar_pagamento",
                id: manualDetail.id,
                status_pagamento: "pago",
            });
            await carregarManualDetail(manualDetail.id, true);
            await fetchManualOrders(true);
        } catch (e: any) {
            setManualDetailMsg(e?.message || "Não foi possível anexar o comprovante.");
        } finally {
            setManualActionLoading(false);
        }
    }


    async function executarStatusManual(target: ManualAcao, depositoBaixa?: DepositoBaixa) {
        if (!manualDetail) return;

        if (!acaoManualLiberada(manualDetail, target)) return;

        // Coroa Entregue tira a coroa da lista, então pede confirmação.
        // (Com a escolha do estoque, a própria janela de escolha é a confirmação.)
        if (target === "entregue" && !depositoBaixa && !window.confirm(`Confirmar a ação “${acaoManualLabel(target)}”?`)) {
            return;
        }

        setManualActionLoading(true);
        setManualDetailMsg(null);

        try {
            const json = await postManual({
                acao: "atualizar_status",
                id: manualDetail.id,
                ...(manualDetail._item_id ? { item_id: manualDetail._item_id } : {}),
                status: target,
                ...(depositoBaixa ? { deposito_baixa: depositoBaixa } : {}),
            });
            setEntregaEstoque(null);

            await carregarManualDetail(manualDetail.id, true);
            await fetchManualOrders(true);

            if (json?.notificacao_enviada === false) {
                setManualDetailMsg(
                    json?.notificacao?.erro
                        ? `A ação foi registrada, mas a notificação não foi enviada: ${json.notificacao.erro}`
                        : "A ação foi registrada, mas o OneSignal não confirmou o envio da notificação.",
                );
            }
        } catch (e: any) {
            const dados = e?.dados;
            if (target === "entregue" && dados?.precisa_deposito && Array.isArray(dados?.produtos)) {
                // O servidor pediu a escolha do estoque (ex.: tela antiga sem a consulta prévia).
                abrirEscolhaEstoque(dados.produtos as EntregaEstoqueProduto[]);
            } else if (target === "entregue" && depositoBaixa) {
                setEntregaEstoque((atual) => (atual ? { ...atual, erro: e?.message || "Não foi possível registrar a entrega." } : atual));
            } else {
                setManualDetailMsg(e?.message || "Não foi possível registrar a ação.");
            }
        } finally {
            setManualActionLoading(false);
        }
    }

    function abrirEscolhaEstoque(produtos: EntregaEstoqueProduto[]) {
        // Sugere o estoque do pedido (Venda Direta) quando ele tem saldo para todas as coroas.
        const sugerido = String(produtos[0]?.deposito_do_pedido || "").toUpperCase();
        const temSaldo = (d: DepositoBaixa) => produtos.every((p) => Number(p.saldos?.[d] || 0) > 0);
        const escolhido: DepositoBaixa | "" =
            (sugerido === "MEMORIAL" || sugerido === "FUNERARIA") && temSaldo(sugerido) ? sugerido : "";
        setEntregaEstoque({ produtos, escolhido, erro: null });
    }

    async function clicarCoroaEntregue() {
        if (!manualDetail) return;
        setManualDetailMsg(null);
        try {
            const u = new URL(COROAS_API, window.location.origin);
            u.searchParams.set("entrega_estoque", String(manualDetail.id));
            if (manualDetail._item_id) u.searchParams.set("item_id", String(manualDetail._item_id));
            u.searchParams.set("fresh", String(Date.now()));
            const res = await fetch(u.toString(), { credentials: "include", cache: "no-store" });
            const json = await res.json().catch(() => null);
            if (res.ok && json?.sucesso && json.precisa_deposito && Array.isArray(json.produtos) && json.produtos.length) {
                abrirEscolhaEstoque(json.produtos as EntregaEstoqueProduto[]);
                return;
            }
        } catch {
            /* sem a consulta: segue; se precisar do estoque, o servidor pede e a janela abre */
        }
        void executarStatusManual("entregue");
    }

    function clicarAcaoManual(target: ManualAcao) {
        if (!manualDetail) return;
        if (!acaoManualLiberada(manualDetail, target)) return;

        if (target === "entregue") {
            void clicarCoroaEntregue();
            return;
        }

        if (target === "finalizada") {
            setFinalizarFile(null);
            limparPreviewFinalizacao();
            setFinalizarError(null);
            setFinalizarOpen(true);
            return;
        }

        void executarStatusManual(target);
    }

    function selecionarFotoFinalizacao(file: File) {
        try {
            validarFotoCoroaFile(file);
            limparPreviewFinalizacao();
            setFinalizarFile(file);
            // Não cria preview da foto original. Isso evita que Androids com pouca RAM
            // decodifiquem imagens de 12/48 MP apenas para exibição no modal.
            setFinalizarPreview(null);
            setFinalizarError(null);
        } catch (e: any) {
            setFinalizarFile(null);
            setFinalizarPreview(null);
            setFinalizarError(e?.message || "Selecione uma imagem válida.");
        }
    }

    async function confirmarFinalizacaoManual() {
        if (!manualDetail) return;

        if (!finalizarFile) {
            setFinalizarError("Anexe a foto da coroa pronta para confirmar.");
            return;
        }

        setManualActionLoading(true);
        setFinalizarError(null);

        try {
            validarFotoCoroaFile(finalizarFile);

            const json = await postManualComArquivo(
                {
                    acao: "atualizar_status",
                    id: manualDetail.id,
                    ...(manualDetail._item_id ? { item_id: manualDetail._item_id } : {}),
                    status: "finalizada",
                },
                "foto_coroa",
                finalizarFile,
            );

            setFinalizarOpen(false);
            setFinalizarFile(null);
            limparPreviewFinalizacao();
            setManualPanel(null);

            await carregarManualDetail(manualDetail.id, true);
            await fetchManualOrders(true);

            if (json?.notificacao_enviada === false) {
                setManualDetailMsg(
                    json?.notificacao?.erro
                        ? `A coroa foi marcada como pronta, mas a notificação não foi enviada: ${json.notificacao.erro}`
                        : "A coroa foi marcada como pronta, mas o OneSignal não confirmou o envio da notificação.",
                );
            }
        } catch (e: any) {
            setFinalizarError(e?.message || "Não foi possível marcar a coroa como pronta.");
        } finally {
            setManualActionLoading(false);
        }
    }

    async function copyManualToClipboard() {
        if (!manualDetail) return;

        try {
            await navigator.clipboard.writeText(buildManualPedidoText(manualDetail));
            setManualCopied(true);
            window.setTimeout(() => setManualCopied(false), 1500);
        } catch {
            alert("Não foi possível copiar o pedido.");
        }
    }

    /* -------------------------
       Online / WooCommerce
       ------------------------- */
    const [onlineAppliedQ, setOnlineAppliedQ] = React.useState("");
    const [onlineAppliedStatus, setOnlineAppliedStatus] = React.useState<"all" | WcOrder["status"]>("all");
    const [onlineAppliedAfter, setOnlineAppliedAfter] = React.useState("");
    const [onlineAppliedBefore, setOnlineAppliedBefore] = React.useState("");
    const [onlineRefreshToken, setOnlineRefreshToken] = React.useState(0);
    const [page, setPage] = React.useState(1);
    const [perPage, setPerPage] = React.useState(20);
    const [orders, setOrders] = React.useState<WcOrder[]>([]);
    // Detalhe obtido apenas quando a listagem WooCommerce não traz line_items.
    const [modelosOnline, setModelosOnline] = React.useState<Record<number, string>>({});
    const [meta, setMeta] = React.useState<OrdersResponse["meta"]>({
        page: 1,
        per_page: 20,
        total: 0,
        totalPages: 0,
    });
    const [loading, setLoading] = React.useState(false);
    const [error, setError] = React.useState<string | null>(null);
    const [open, setOpen] = React.useState(false);
    const [detail, setDetail] = React.useState<WcOrderFull | null>(null);
    const [detailLoading, setDetailLoading] = React.useState(false);
    const [detailImage, setDetailImage] = React.useState<string | null>(null);
    const [copied, setCopied] = React.useState(false);
    const [updating, setUpdating] = React.useState(false);
    const onlineAbortRef = React.useRef<AbortController | null>(null);

    const fetchOrders = React.useCallback(async (forceFresh = false) => {
        onlineAbortRef.current?.abort();

        // Quando o filtro é exclusivamente Venda Direta, não consulta WooCommerce.
        // A origem local continua vindo de coroas.php.
        if (manualAppliedOrigem === "venda_direta") {
            onlineAbortRef.current = null;
            setOrders([]);
            setMeta({
                page: 1,
                per_page: perPage,
                total: 0,
                totalPages: 0,
            });
            setLoading(false);
            setError(null);
            return;
        }

        const controller = new AbortController();
        onlineAbortRef.current = controller;

        setLoading(true);
        setError(null);

        try {
            const u = new URL("/api/wc/orders", window.location.origin);
            u.searchParams.set("page", String(page));
            u.searchParams.set("per_page", String(perPage));

            if (forceFresh) u.searchParams.set("fresh", String(Date.now()));
            if (onlineAppliedQ.trim()) u.searchParams.set("search", onlineAppliedQ.trim());
            if (onlineAppliedStatus !== "all") u.searchParams.set("status", onlineAppliedStatus);
            if (onlineAppliedAfter) {
                u.searchParams.set("after", new Date(onlineAppliedAfter).toISOString());
            }
            if (onlineAppliedBefore) {
                const d = new Date(onlineAppliedBefore);
                d.setHours(23, 59, 59, 999);
                u.searchParams.set("before", d.toISOString());
            }

            const res = await fetch(u.toString(), {
                cache: forceFresh ? "no-cache" : "default",
                signal: controller.signal,
            });

            if (!res.ok) throw new Error(`Falha ao buscar pedidos (${res.status})`);

            const json: OrdersResponse = await res.json();
            setOrders(json.data);
            setMeta(json.meta);
        } catch (e: any) {
            if (e?.name === "AbortError") return;
            setError(e?.message || "Erro ao carregar pedidos");
        } finally {
            if (onlineAbortRef.current === controller) {
                onlineAbortRef.current = null;
                setLoading(false);
            }
        }
    }, [
        page,
        perPage,
        onlineAppliedQ,
        onlineAppliedStatus,
        onlineAppliedAfter,
        onlineAppliedBefore,
        onlineRefreshToken,
        manualAppliedOrigem,
    ]);

    React.useEffect(() => {
        if (tab !== "finalizadas") return;
        void fetchOrders();
    }, [tab, fetchOrders]);

    /* 09/11/2026: pedidos da loja já registrados no PAI aparecem no histórico pelos dados do PAI
       (tipo, quem fez os comandos, foto). Aqui descobrimos quais pedidos da loja existem no PAI,
       para não mostrar em dobro e marcar os que não existem como "Não registrado no PAI". */
    const [wooNoPai, setWooNoPai] = React.useState<Record<string, boolean>>({});
    React.useEffect(() => {
        const ids = (orders || [])
            .map((o) => String(o.id || "").trim())
            .filter((id) => id && !(id in wooNoPai));
        if (!ids.length) return;
        const controller = new AbortController();
        (async () => {
            try {
                const u = new URL(COROAS_API, window.location.origin);
                u.searchParams.set("online_existentes", ids.join(","));
                const res = await fetch(u.toString(), { credentials: "include", cache: "no-store", signal: controller.signal });
                const json = await res.json().catch(() => null);
                if (!res.ok || !json?.sucesso || !Array.isArray(json.existentes)) return;
                const existentes = new Set((json.existentes as unknown[]).map((v) => String(v)));
                setWooNoPai((atual) => {
                    const novo = { ...atual };
                    for (const id of ids) novo[id] = existentes.has(id);
                    return novo;
                });
            } catch {
                /* sem resposta: os pedidos da loja ficam ocultos até a próxima tentativa */
            }
        })();
        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orders]);

    React.useEffect(() => {
        return () => onlineAbortRef.current?.abort();
    }, []);

    // Carrega apenas os modelos dos pedidos online visíveis. Concorrência limitada
    // para não sobrecarregar o WooCommerce quando a página exibir muitos pedidos.
    React.useEffect(() => {
        if (tab !== "finalizadas" || manualAppliedOrigem === "venda_direta") return;
        const pendentes = orders.filter((order) => {
            const itens = (order as WcOrder & { line_items?: Array<{ name?: string; quantity?: number }> }).line_items;
            return !modelosItensOnline(itens) && !Object.prototype.hasOwnProperty.call(modelosOnline, order.id);
        });
        if (!pendentes.length) return;

        const controller = new AbortController();
        let ativo = true;
        void (async () => {
            for (let i = 0; i < pendentes.length && ativo; i += 4) {
                await Promise.all(pendentes.slice(i, i + 4).map(async (order) => {
                    let modelo = "Modelo não informado";
                    try {
                        const res = await fetch(`/api/wc/orders/${order.id}`, {
                            cache: "default",
                            signal: controller.signal,
                        });
                        if (res.ok) {
                            const dados: WcOrderFull = await res.json();
                            modelo = modelosItensOnline(dados.line_items) || modelo;
                        }
                    } catch (e: any) {
                        if (e?.name === "AbortError") return;
                    }
                    if (ativo) setModelosOnline((atuais) => ({ ...atuais, [order.id]: modelo }));
                }));
            }
        })();
        return () => { ativo = false; controller.abort(); };
        // O cache de nomes é incremental; não deve reiniciar a busca a cada nome recebido.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orders, tab, manualAppliedOrigem]);

    async function openDetail(id: number) {
        setDetail(null);
        setDetailImage(null);
        setCopied(false);
        setOpen(true);
        setDetailLoading(true);
        try {
            const res = await fetch(`/api/wc/orders/${id}`, { cache: "default" });
            if (!res.ok) throw new Error(`Falha ao carregar pedido #${id}`);
            const data: WcOrderFull = await res.json();
            setDetail(data);

            const fromOrder = data.line_items?.find((li) => li.image?.src)?.image?.src || null;
            if (fromOrder) {
                setDetailImage(fromOrder);
            } else {
                const pid = data.line_items?.[0]?.product_id;
                const vid = data.line_items?.[0]?.variation_id;
                if (pid) {
                    try {
                        const url = vid ? `/api/wc/products/${pid}/variations/${vid}` : `/api/wc/products/${pid}`;
                        const pr = await fetch(url, { cache: "default" });
                        if (pr.ok) {
                            const prod = await pr.json();
                            const src: string | undefined = prod?.image?.src || prod?.images?.[0]?.src;
                            if (src) setDetailImage(src);
                        }
                    } catch {
                        // mantém sem imagem
                    }
                }
            }
        } catch (e: any) {
            setDetail({
                id,
                number: String(id),
                status: "failed",
                date_created: new Date().toISOString(),
                currency: "BRL",
                total: "0",
                customer_note: e?.message || "Erro ao carregar",
            } as WcOrderFull);
        } finally {
            setDetailLoading(false);
        }
    }

    async function updateStatus(id: number, newStatus: WcOrder["status"]) {
        setUpdating(true);
        try {
            const res = await fetch(`/api/wc/orders/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: newStatus }),
            });
            if (!res.ok) {
                const msg = await res.text();
                throw new Error(msg || "Falha ao atualizar status");
            }
            await fetchOrders(true);
            if (detail?.id === id) await openDetail(id);
        } catch (e: any) {
            alert(e?.message || "Não foi possível atualizar o status.");
        } finally {
            setUpdating(false);
        }
    }

    async function notifyWhatsApp(orderId: number) {
        try {
            const res = await fetch(`/api/wc/orders/${orderId}`, { cache: "default" });
            if (!res.ok) throw new Error(`Falha ao carregar o pedido #${orderId}`);
            const full: WcOrderFull = await res.json();
            await shareOrOpenWhatsApp(buildWhatsAppText(full));
        } catch (e: any) {
            alert(e?.message || "Não foi possível abrir o WhatsApp.");
        }
    }

    async function copyDetailToClipboard() {
        try {
            if (!detail) return;
            await navigator.clipboard.writeText(buildWhatsAppText(detail));
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            alert("Não foi possível copiar o texto.");
        }
    }

    const canNotifyRow = (o: WcOrder) => o.status === "completed";
    const canNotifyDetail = detail?.status === "completed";

    const finalizadasRows = React.useMemo(() => {
        const onlineJaRepresentados = new Set<string>();

        for (const order of manualHistoricoOrders) {
            const externalId = String(order.origem_externa_id || "").trim();
            if (externalId) onlineJaRepresentados.add(externalId);
        }

        const parseTime = (value?: string | null) => {
            const raw = String(value || "").trim();
            if (!raw) return 0;
            const ts = new Date(raw.replace(" ", "T")).getTime();
            return Number.isFinite(ts) ? ts : 0;
        };

        const manuais = manualHistoricoOrders
            .filter((order) => {
                if (manualAppliedOrigem === "venda_direta") return !pedidoEhOnline(order);
                if (manualAppliedOrigem === "loja_online") return pedidoEhOnline(order);
                return true;
            })
            .map((order) => ({
                source: "manual" as const,
                key: `manual-${order._chave ?? order.id}`,
                origem: origemFinalizadaLabel(order),
                dataRaw: order.criado_em || "",
                dataLabel: formatDate(order.criado_em),
                cliente: order.solicitante || "—",
                modelo: modelosCoroaHistorico(order),
                tipo: tipoCoroaHistorico(order),
                totalLabel: (totalManual(order) > 0 ? dinheiroBRL(totalManual(order)) : "—") + (formaPagamentoCoroa(order) ? ` · ${formaPagamentoCoroa(order)}` : ""),
                statusLabel: manualStatusLabel(order.status),
                statusClass: manualStatusClass(order.status),
                sortTime: parseTime(order.criado_em),
                order,
            }));

        const online = orders
            .filter(() => manualAppliedOrigem !== "venda_direta")
            .filter((order) => {
                const id = String(order.id || "").trim();
                const number = String(order.number || "").trim();

                // Se o pedido online já existe no histórico local `coroas`,
                // usa a versão local para não exibir o mesmo pedido duas vezes.
                if (onlineJaRepresentados.has(id) || onlineJaRepresentados.has(number)) return false;
                // 09/11/2026: só mostra o pedido da loja quando ele NÃO existe no PAI (nem em confecção).
                // Enquanto a conferência não respondeu, fica oculto para não aparecer em dobro.
                return wooNoPai[id] === false;
            })
            .map((order) => {
                const cliente = `${order.billing?.first_name || ""} ${order.billing?.last_name || ""}`
                    .replace(/\s+/g, " ")
                    .trim();

                return {
                    source: "online" as const,
                    key: `online-${order.id}`,
                    origem: "Loja On-line · Não registrado no PAI",
                    dataRaw: order.date_created || "",
                    dataLabel: formatDate(order.date_created),
                    cliente: cliente || "—",
                    modelo: modelosItensOnline(
                        (order as WcOrder & { line_items?: Array<{ name?: string; quantity?: number }> }).line_items,
                    ) || modelosOnline[order.id] || "Carregando modelo…",
                    tipo: null as "natural" | "artificial" | null,
                    totalLabel: formatCurrency(order.total, order.currency || "BRL"),
                    statusLabel:
                        WC_STATUS_OPTIONS.find((item) => item.value === order.status)?.label ||
                        order.status ||
                        "—",
                    statusClass: clsWcStatusBadge(order.status),
                    sortTime: parseTime(order.date_created),
                    order,
                };
            });

        return [...manuais, ...online].sort((a, b) => {
            if (a.sortTime !== b.sortTime) return b.sortTime - a.sortTime;
            return b.key.localeCompare(a.key);
        });
    }, [manualHistoricoOrders, orders, manualAppliedOrigem, modelosOnline, wooNoPai]);

    const finalizadasLoading = manualLoading || loading;
    const finalizadasError = manualError || error;
    const finalizadasTotalPages = Math.max(
        1,
        Number(manualTotalPages || 1),
        Number(meta?.totalPages || 1),
    );
    const finalizadasCurrentPage = Math.max(1, manualPage, page);

    function irParaPaginaFinalizadas(nextPage: number) {
        const safe = Math.max(1, Math.min(finalizadasTotalPages, nextPage));
        setManualPage(safe);
        setPage(safe);
    }

    function alterarQuantidadeFinalizadas(nextPerPage: number) {
        const safe = [10, 20, 50, 100].includes(nextPerPage) ? nextPerPage : 20;
        setManualPerPage(safe);
        setPerPage(safe);
        setManualPage(1);
        setPage(1);
    }

    return (
        <>
            {lancarPagOs ? (
                <LancarPagamentoOS
                    osId={lancarPagOs}
                    onFechar={() => setLancarPagOs(null)}
                    onFeito={(m) => {
                        setLancarPagOs(null);
                        setConfeccaoRefreshToken((v) => v + 1);
                        const pedido = manualDetail?.id;
                        if (pedido) void carregarManualDetail(Number(pedido), true);
                        window.alert(m);
                    }}
                />
            ) : null}
            {osCoroaAberta ? (
                <JanelaOSPorId
                    osId={osCoroaAberta.id}
                    numero={osCoroaAberta.numero}
                    onFechar={() => {
                        const pedido = manualDetail?.id;
                        setOsCoroaAberta(null);
                        setConfeccaoRefreshToken((v) => v + 1);
                        if (pedido) void carregarManualDetail(Number(pedido), true);
                    }}
                />
            ) : null}
            <div
                ref={pageScrollRef}
                className="mobile-y-scroll flex h-full min-h-0 max-w-full flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain"
                style={{
                    WebkitOverflowScrolling: "touch",
                    touchAction: "pan-y",
                    overscrollBehaviorY: "contain",
                }}
            >
                <style jsx global>{`
                html,
                body {
                    max-width: 100%;
                    overflow-x: hidden;
                    overscroll-behavior-x: none;
                }

                .mobile-y-scroll {
                    -webkit-overflow-scrolling: touch;
                    overscroll-behavior-y: contain;
                    touch-action: pan-y;
                }

                @media (max-width: 767px) {
                    html,
                    body {
                        touch-action: pan-y;
                        -webkit-overflow-scrolling: touch;
                    }
                }

                input,
                select,
                textarea {
                    font-size: 16px !important;
                }

                @media (min-width: 640px) {
                    input,
                    select,
                    textarea {
                        font-size: 14px !important;
                    }
                }
            `}</style>

                {/* Cabeçalho */}
                <div className="flex flex-col gap-3 px-4 py-3 lg:px-6">
                    <div className="flex items-center justify-between gap-3">
                        <h1 className="min-w-0 text-xl font-semibold">Pedidos</h1>

                        <button
                            className="inline-flex shrink-0 items-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:brightness-95"
                            onClick={() => {
                                resetNewForm();
                                void carregarFalecidosQuadro();
                                setNewOpen(true);
                            }}
                        >
                            <IconPlus className="size-4" />
                            NOVO
                        </button>
                    </div>
                </div>

                {/* Duas áreas operacionais: produção e histórico finalizado. */}
                <div className="px-4 pb-3 lg:px-6">
                    <div className="grid w-full grid-cols-2 gap-1 rounded-lg border bg-muted/30 p-1">
                        <button
                            type="button"
                            className={`min-w-0 rounded-md px-2 py-2 text-center text-xs font-medium sm:px-4 sm:text-sm ${tab === "confeccao"
                                ? "bg-background shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                                }`}
                            onClick={() => setTab("confeccao")}
                        >
                            Confecção
                        </button>
                        <button
                            type="button"
                            className={`min-w-0 rounded-md px-2 py-2 text-center text-xs font-medium sm:px-4 sm:text-sm ${tab === "finalizadas"
                                ? "bg-background shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                                }`}
                            onClick={() => setTab("finalizadas")}
                        >
                            Finalizadas
                        </button>
                    </div>
                </div>

                {/* =====================================================
                CONFECÇÃO — somente pedidos ainda em produção
                ===================================================== */}
                <FaixaAtualizando ativo={tab === "confeccao" && confeccaoDesatualizada} />
                {tab === "confeccao" && (
                    <>
                        <form
                            className="mx-4 mb-3 grid grid-cols-1 items-end gap-3 rounded-lg border bg-card p-3 sm:grid-cols-3 lg:mx-6"
                            onSubmit={(e) => {
                                e.preventDefault();
                                setConfeccaoAppliedQ(confeccaoQ.trim());
                                setConfeccaoAppliedStatus(confeccaoStatusFilter);
                                setConfeccaoPage(1);
                                setConfeccaoRefreshToken((v) => v + 1);
                            }}
                        >
                            <div className="sm:col-span-2">
                                <label className="mb-1 block text-xs font-medium">Buscar</label>
                                <div className="relative">
                                    <IconSearch className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 opacity-60" />
                                    <input
                                        value={confeccaoQ}
                                        onChange={(e) => setConfeccaoQ(e.target.value)}
                                        className="w-full rounded-md border bg-background py-2 pl-8 pr-2 text-sm outline-none"
                                        placeholder="Solicitante, falecido, modelo..."
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-medium">Status</label>
                                <div className="flex gap-2">
                                    <select
                                        value={confeccaoStatusFilter}
                                        onChange={(e) => setConfeccaoStatusFilter(e.target.value as "todos" | "novo" | "em_confeccao" | "finalizada")}
                                        className="w-full rounded-md border bg-background px-2 py-2 text-sm outline-none"
                                    >
                                        <option value="todos">Todos</option>
                                        <option value="novo">Aguardando Confecção</option>
                                        <option value="em_confeccao">Em Confecção</option>
                                        <option value="finalizada">Coroa Pronta</option>
                                    </select>
                                    <button type="submit" className="rounded-md bg-blue-600 px-3 py-2 text-sm text-white">
                                        Buscar
                                    </button>
                                </div>
                            </div>
                        </form>

                        {/* 09/11/2026: pedidos da loja que não entraram na Confecção, com o motivo. */}
                        {(onlineSyncErros.length > 0 || onlineSyncFalha) && (
                            <div className="mx-4 mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 lg:mx-6 dark:border-[#F2CB3F]/40 dark:bg-[#44453F] dark:text-[#F2CB3F]">
                                {onlineSyncFalha ? (
                                    <div>
                                        <b>Não foi possível conferir a loja on-line agora.</b> {onlineSyncFalha} Toque em Atualizar para tentar de novo.
                                    </div>
                                ) : (
                                    <>
                                        <div className="font-semibold">
                                            {onlineSyncErros.length === 1
                                                ? "1 pedido da loja on-line não entrou na Confecção:"
                                                : `${onlineSyncErros.length} pedidos da loja on-line não entraram na Confecção:`}
                                        </div>
                                        <ul className="mt-2 space-y-1.5">
                                            {onlineSyncErros.map((e) => (
                                                <li key={e.order_id} className="leading-snug">
                                                    <b>Woo #{e.numero || e.order_id}</b>
                                                    {e.cliente ? ` · ${e.cliente}` : ""}
                                                    {e.criado_em ? ` · ${formatDate(e.criado_em)}` : ""}
                                                    <div className="text-xs opacity-90">{e.message}</div>
                                                </li>
                                            ))}
                                        </ul>
                                        <div className="mt-2 text-xs opacity-80">
                                            Corrija o motivo (cadastro do produto ou saldo) e toque em Atualizar: o pedido entra sozinho.
                                        </div>
                                    </>
                                )}
                            </div>
                        )}

                        {/* Confecção mobile */}
                        <div className="px-4 pb-6 md:hidden lg:px-6">
                            <div className="space-y-3" style={travaToques(confeccaoDesatualizada)}>
                                {(!isDesktop ? confeccaoOrders : []).map((o) => (
                                    <div key={o._chave ?? o.id} className="rounded-lg border bg-card p-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="font-medium">{o.solicitante}</div>
                                                <div className="mt-1 text-xs text-muted-foreground">{o.falecido}</div>
                                                {abertoPorManual(o) && (
                                                    <div className="mt-0.5 text-xs text-muted-foreground">Aberto por {abertoPorManual(o)}</div>
                                                )}
                                            </div>
                                            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${manualStatusClass(o.status)}`}>
                                                {manualStatusLabel(o.status)}
                                            </span>
                                        </div>
                                        <div className="mt-2 text-xs text-muted-foreground">
                                            {quantidadeManual(o)} {quantidadeManual(o) === 1 ? "coroa" : "coroas"} • {resumoModelosManual(o)}
                                        </div>
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            <span className={`rounded-full border px-2 py-0.5 text-[10px] ${pagamentoAutomaticoClass(o)}`}>
                                                {pagamentoAutomaticoManual(o)}
                                            </span>
                                            {formaPagamentoCoroa(o) && (
                                                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-700">{formaPagamentoCoroa(o)}</span>
                                            )}
                                            <span className="rounded-full border px-2 py-0.5 text-[10px]">{origemPedidoLabel(o)}</span>
                                            {o.coroa_autorizada_prefeitura === "Sim" && o.convenio_id ? (
                                                <span className="rounded-full border border-[#00AEEC] bg-[#E6F7FE] px-2 py-0.5 text-[10px] text-[#313C55]">Prefeitura</span>
                                            ) : null}
                                        </div>
                                        <div className="mt-3 flex gap-2">
                                            <button
                                                className="inline-flex flex-1 items-center justify-center rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white"
                                                onClick={() => openManualActions(o)}
                                            >
                                                Ações
                                            </button>
                                            <button
                                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border px-3 py-2 text-xs"
                                                onClick={() => openManualView(o)}
                                            >
                                                <IconEye className="size-4" />
                                                Ver
                                            </button>
                                        </div>
                                    </div>
                                ))}

                                {!confeccaoLoading && confeccaoOrders.length === 0 && (
                                    <div className="py-6 text-center text-sm text-muted-foreground">
                                        Nenhum pedido em confecção.
                                    </div>
                                )}
                                {confeccaoLoading && <div className="py-6 text-center text-sm text-muted-foreground">Carregando…</div>}
                                {confeccaoError && <div className="text-sm text-rose-600">{confeccaoError}</div>}
                            </div>
                        </div>

                        {/* Confecção desktop */}
                        <div className="hidden flex-1 overflow-auto px-4 pb-6 md:block lg:px-6">
                            <div className="overflow-hidden rounded-lg border bg-card" style={travaToques(confeccaoDesatualizada)}>
                                <div className="overflow-x-auto">
                                    <table className="min-w-full text-sm">
                                        <thead className="bg-muted/50 text-left">
                                            <tr>
                                                <th className="px-3 py-2 font-medium">Status</th>
                                                <th className="px-3 py-2 font-medium">Solicitante</th>
                                                <th className="px-3 py-2 font-medium">Falecido(a)</th>
                                                <th className="px-3 py-2 font-medium">Coroas</th>
                                                <th className="px-3 py-2 font-medium">Pagamento</th>
                                                <th className="px-3 py-2 font-medium">Origem</th>
                                                <th className="px-3 py-2 font-medium text-right">Ações</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(isDesktop ? confeccaoOrders : []).map((o) => (
                                                <tr key={o._chave ?? o.id} className="border-t">
                                                    <td className="px-3 py-2">
                                                        <span className={`rounded-full border px-2 py-0.5 text-xs ${manualStatusClass(o.status)}`}>
                                                            {manualStatusLabel(o.status)}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <div>{o.solicitante}</div>
                                                        {abertoPorManual(o) && (
                                                            <div className="mt-0.5 text-xs text-muted-foreground">Aberto por {abertoPorManual(o)}</div>
                                                        )}
                                                    </td>
                                                    <td className="px-3 py-2">{o.falecido}</td>
                                                    <td className="px-3 py-2">
                                                        <div>{quantidadeManual(o)} {quantidadeManual(o) === 1 ? "coroa" : "coroas"}</div>
                                                        <div className="mt-0.5 text-xs text-muted-foreground">{resumoModelosManual(o)}</div>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <span className={`rounded-full border px-2 py-0.5 text-xs ${pagamentoAutomaticoClass(o)}`}>
                                                            {pagamentoAutomaticoManual(o)}
                                                        </span>
                                                        {formaPagamentoCoroa(o) && (
                                                            <div className="mt-1 text-xs text-muted-foreground">{formaPagamentoCoroa(o)}</div>
                                                        )}
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        {origemPedidoLabel(o)}
                                                        {o.coroa_autorizada_prefeitura === "Sim" && o.convenio_id ? (
                                                            <span className="ml-1.5 rounded-full border border-[#00AEEC] bg-[#E6F7FE] px-2 py-0.5 text-[10px] text-[#313C55]">Prefeitura</span>
                                                        ) : null}
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <div className="flex justify-end gap-2">
                                                            <button
                                                                className="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                                                                onClick={() => openManualActions(o)}
                                                            >
                                                                Ações
                                                            </button>
                                                            <button
                                                                className="inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs"
                                                                onClick={() => openManualView(o)}
                                                            >
                                                                <IconEye className="size-4" /> Ver
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                            {!confeccaoLoading && confeccaoOrders.length === 0 && (
                                                <tr>
                                                    <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                                                        Nenhum pedido em confecção.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                    {confeccaoLoading && <div className="py-5 text-center text-sm text-muted-foreground">Carregando…</div>}
                                    {confeccaoError && <div className="px-3 pb-3 text-sm text-rose-600">{confeccaoError}</div>}
                                </div>
                                <div className="flex items-center justify-between border-t px-3 py-2 text-xs">
                                    <div>
                                        Página {Math.min(confeccaoPage, confeccaoTotalPages)} de {confeccaoTotalPages} — {confeccaoTotal} {confeccaoTotal === 1 ? "pedido" : "pedidos"} · {confeccaoOrders.length} {confeccaoOrders.length === 1 ? "coroa" : "coroas"}
                                    </div>
                                    <div className="flex gap-2">
                                        <button
                                            className="rounded-md border px-2 py-1 disabled:opacity-50"
                                            disabled={confeccaoPage <= 1 || confeccaoLoading}
                                            onClick={() => setConfeccaoPage((p) => Math.max(1, p - 1))}
                                        >
                                            Anterior
                                        </button>
                                        <button
                                            className="rounded-md border px-2 py-1 disabled:opacity-50"
                                            disabled={confeccaoPage >= confeccaoTotalPages || confeccaoLoading}
                                            onClick={() => setConfeccaoPage((p) => Math.min(confeccaoTotalPages, p + 1))}
                                        >
                                            Próxima
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </>
                )}

                {/* =====================================================
                FINALIZADAS — Venda Direta + Loja On-line
                ===================================================== */}
                {tab === "finalizadas" && (
                    <>
                        {/* Filtros das finalizadas */}
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();

                                const busca = manualQ.trim();
                                const statusOnline: "all" | WcOrder["status"] =
                                    manualStatusFilter === "entregue" ? "completed" : "all";

                                setManualAppliedQ(busca);
                                setManualAppliedStatus(manualStatusFilter);
                                setManualAppliedOrigem(manualOrigemFilter);
                                setManualAppliedAfter(manualAfter);
                                setManualAppliedBefore(manualBefore);

                                setOnlineAppliedQ(busca);
                                setOnlineAppliedStatus(statusOnline);
                                setOnlineAppliedAfter(manualAfter);
                                setOnlineAppliedBefore(manualBefore);

                                setManualPage(1);
                                setPage(1);
                                setManualRefreshToken((v) => v + 1);
                                setOnlineRefreshToken((v) => v + 1);
                            }}
                            className="mx-4 mb-3 grid grid-cols-1 items-end gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:mx-6 lg:grid-cols-7"
                        >
                            <div className="col-span-1 sm:col-span-2 lg:col-span-2">
                                <label className="mb-1 block text-xs font-medium">Buscar</label>
                                <div className="relative">
                                    <IconSearch className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 opacity-60" />
                                    <input
                                        className="w-full rounded-md border bg-background py-2 pl-8 pr-2 text-sm outline-none"
                                        placeholder="Solicitante, falecido, modelo, nº do pedido..."
                                        value={manualQ}
                                        onChange={(e) => setManualQ(e.target.value)}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-medium">Status</label>
                                <select
                                    className="w-full rounded-md border bg-background px-2 py-2 text-sm outline-none"
                                    value={manualStatusFilter}
                                    onChange={(e) => setManualStatusFilter(e.target.value as "todos" | "entregue")}
                                >
                                    <option value="todos">Todos</option>
                                    <option value="entregue">Entregue</option>
                                </select>
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-medium">Origem</label>
                                <select
                                    className="w-full rounded-md border bg-background px-2 py-2 text-sm outline-none"
                                    value={manualOrigemFilter}
                                    onChange={(e) =>
                                        setManualOrigemFilter(
                                            e.target.value as "todos" | "venda_direta" | "loja_online",
                                        )
                                    }
                                >
                                    <option value="todos">Todas</option>
                                    <option value="venda_direta">Venda Direta</option>
                                    <option value="loja_online">Loja On-line</option>
                                </select>
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-medium">De</label>
                                <input
                                    type="date"
                                    className="w-full rounded-md border bg-background px-2 py-2 text-sm outline-none"
                                    value={manualAfter}
                                    onChange={(e) => setManualAfter(e.target.value)}
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-xs font-medium">Até</label>
                                <input
                                    type="date"
                                    className="w-full rounded-md border bg-background px-2 py-2 text-sm outline-none"
                                    value={manualBefore}
                                    onChange={(e) => setManualBefore(e.target.value)}
                                />
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="submit"
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white"
                                    disabled={finalizadasLoading}
                                >
                                    <IconSearch className="size-4" />
                                    Buscar
                                </button>
                                <button
                                    type="button"
                                    className="inline-flex w-full items-center justify-center rounded-md border px-3 py-2 text-sm"
                                    onClick={() => {
                                        setManualQ("");
                                        setManualStatusFilter("todos");
                                        setManualOrigemFilter("todos");
                                        setManualAfter("");
                                        setManualBefore("");

                                        setManualAppliedQ("");
                                        setManualAppliedStatus("todos");
                                        setManualAppliedOrigem("todos");
                                        setManualAppliedAfter("");
                                        setManualAppliedBefore("");

                                        setOnlineAppliedQ("");
                                        setOnlineAppliedStatus("all");
                                        setOnlineAppliedAfter("");
                                        setOnlineAppliedBefore("");

                                        setManualPage(1);
                                        setPage(1);
                                        setManualRefreshToken((v) => v + 1);
                                        setOnlineRefreshToken((v) => v + 1);
                                    }}
                                >
                                    Limpar
                                </button>
                            </div>
                        </form>

                        {/* Resumo global: soma coroas (itens), não pedidos, no filtro aplicado.
                            A API informa inclusive as coroas fora da página atual. */}
                        <section className="mx-4 mb-3 rounded-lg border bg-card p-3 lg:mx-6" aria-label="Resumo de coroas por tipo">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <div className="font-medium text-sm">Coroas entregues no período filtrado</div>
                                <div className="text-xs text-muted-foreground">Quantidades de coroas, não de pedidos</div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                {([
                                    { titulo: "Naturais", valor: resumoTiposHistorico?.naturais, cor: "text-emerald-700 dark:text-emerald-400" },
                                    { titulo: "Artificiais", valor: resumoTiposHistorico?.artificiais, cor: "text-violet-700 dark:text-violet-400" },
                                    { titulo: "Sem classificação", valor: resumoTiposHistorico?.nao_classificadas, cor: "text-amber-700 dark:text-amber-400" },
                                    { titulo: "Total de coroas", valor: resumoTiposHistorico?.total_coroas, cor: "text-foreground" },
                                ] as const).map((card) => (
                                    <div key={card.titulo} className="rounded-md border bg-background px-3 py-2">
                                        <div className="text-xs text-muted-foreground">{card.titulo}</div>
                                        <div className={`mt-1 text-2xl font-semibold tabular-nums ${card.cor}`}>
                                            {manualLoading ? "…" : card.valor == null ? "—" : card.valor.toLocaleString("pt-BR")}
                                        </div>
                                    </div>
                                ))}
                            </div>
                            {/* 03/12/2026: naturais confeccionadas e quem confeccionou (mesmo filtro) */}
                            {!manualLoading && resumoTiposHistorico?.naturais_confeccionadas != null && (
                                <div className="mt-3 rounded-md border bg-background px-3 py-2">
                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                        <div className="text-xs text-muted-foreground">Naturais confeccionadas · quem confeccionou</div>
                                        <div className="text-sm">
                                            Total: <b className="tabular-nums text-emerald-700 dark:text-emerald-400">{resumoTiposHistorico.naturais_confeccionadas.toLocaleString("pt-BR")}</b>
                                        </div>
                                    </div>
                                    {(resumoTiposHistorico.confeccao_por || []).length > 0 ? (
                                        <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                                            {(resumoTiposHistorico.confeccao_por || []).map((p) => {
                                                const total = resumoTiposHistorico.naturais_confeccionadas || 0;
                                                const pct = total ? Math.round((p.qtd / total) * 100) : 0;
                                                return (
                                                    <li key={p.nome} className="flex items-center gap-2 text-sm">
                                                        <span className="min-w-0 flex-1 truncate">{p.nome}</span>
                                                        <span className="relative hidden h-2 w-20 overflow-hidden rounded-full bg-muted sm:block" aria-hidden="true">
                                                            <span className="absolute inset-y-0 left-0 rounded-full bg-emerald-600" style={{ width: `${pct}%` }} />
                                                        </span>
                                                        <b className="w-10 text-right tabular-nums">{p.qtd.toLocaleString("pt-BR")}</b>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    ) : (
                                        <p className="mt-1 text-xs text-muted-foreground">Nenhuma coroa natural confeccionada neste filtro.</p>
                                    )}
                                </div>
                            )}
                            <p className="mt-2 text-xs text-muted-foreground">
                                Resumo calculado nos registros do PAI com os filtros aplicados, inclusive em outras páginas.
                                Pedidos exclusivos do WooCommerce que não estão registrados no PAI não são classificados nem somados.
                                Registros antigos sem tipo identificado aparecem em “Sem classificação”.
                            </p>
                            {!manualLoading && !resumoTiposHistorico && (
                                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                                    Resumo indisponível: atualize também o arquivo coroas.php da API.
                                </p>
                            )}
                        </section>

                        {/* Finalizadas mobile */}
                        <div className="px-4 pb-6 md:hidden lg:px-6">
                            <div className="space-y-3">
                                {(!isDesktop ? finalizadasRows : []).map((row) => (
                                    <div key={row.key} className="rounded-lg border bg-card p-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="text-xs text-muted-foreground">
                                                <b>{row.origem}</b> • {row.dataLabel}
                                            </div>
                                            <span className={`rounded-full border px-2 py-0.5 text-[10px] ${row.statusClass}`}>
                                                {row.statusLabel}
                                            </span>
                                        </div>

                                        <div className="mt-2 text-sm">
                                            <div className="font-medium">{row.cliente}</div>
                                            <div className="mt-1 text-muted-foreground">{row.totalLabel}</div>
                                            <div className="mt-2 text-sm"><b>Coroa:</b> {row.modelo}</div>
                                            <div className="mt-1 text-xs text-muted-foreground">
                                                Tipo: <span className="font-medium">{row.tipo === "natural" ? "Natural" : row.tipo === "artificial" ? "Artificial" : "Não classificado"}</span>
                                            </div>
                                        </div>

                                        <div className="mt-3">
                                            <button
                                                type="button"
                                                className="inline-flex w-full items-center justify-center gap-1 rounded-md border px-3 py-2 text-xs"
                                                onClick={() => {
                                                    if (row.source === "manual") {
                                                        void openManualView(row.order as ManualOrder);
                                                    } else {
                                                        void openDetail(row.order.id);
                                                    }
                                                }}
                                            >
                                                <IconEye className="size-4" /> Ver
                                            </button>
                                        </div>
                                    </div>
                                ))}

                                {!finalizadasLoading && finalizadasRows.length === 0 && (
                                    <div className="py-6 text-center text-sm text-muted-foreground">
                                        Nenhum pedido encontrado.
                                    </div>
                                )}

                                {finalizadasLoading && (
                                    <div className="py-6 text-center text-sm text-muted-foreground">
                                        Carregando pedidos…
                                    </div>
                                )}

                                {finalizadasError && (
                                    <div className="text-sm text-rose-600">{finalizadasError}</div>
                                )}

                                <div className="flex items-center justify-between gap-2 pt-2 text-xs">
                                    <button
                                        type="button"
                                        className="rounded-md border px-3 py-2 disabled:opacity-50"
                                        disabled={finalizadasCurrentPage <= 1 || finalizadasLoading}
                                        onClick={() => irParaPaginaFinalizadas(finalizadasCurrentPage - 1)}
                                    >
                                        Anterior
                                    </button>

                                    <span className="text-muted-foreground">
                                        Página {Math.min(finalizadasCurrentPage, finalizadasTotalPages)} de {finalizadasTotalPages}
                                    </span>

                                    <button
                                        type="button"
                                        className="rounded-md border px-3 py-2 disabled:opacity-50"
                                        disabled={
                                            finalizadasCurrentPage >= finalizadasTotalPages ||
                                            finalizadasLoading
                                        }
                                        onClick={() => irParaPaginaFinalizadas(finalizadasCurrentPage + 1)}
                                    >
                                        Próxima
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Finalizadas desktop */}
                        <div className="hidden flex-1 px-4 pb-6 md:block lg:px-6">
                            <div className="overflow-hidden rounded-lg border bg-card">
                                <div className="overflow-x-auto">
                                    <table className="min-w-full text-sm">
                                        <thead className="bg-muted/50 text-left">
                                            <tr>
                                                <th className="px-3 py-2 font-medium">Origem</th>
                                                <th className="px-3 py-2 font-medium">Data</th>
                                                <th className="px-3 py-2 font-medium">Cliente</th>
                                                <th className="px-3 py-2 font-medium">Coroa / Modelo</th>
                                                <th className="px-3 py-2 font-medium">Tipo</th>
                                                <th className="px-3 py-2 font-medium">Total</th>
                                                <th className="px-3 py-2 font-medium">Status</th>
                                                <th className="px-3 py-2 font-medium text-right">Ações</th>
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {(isDesktop ? finalizadasRows : []).map((row) => (
                                                <tr key={row.key} className="border-t">
                                                    <td className="px-3 py-2 font-medium">{row.origem}</td>
                                                    <td className="px-3 py-2">{row.dataLabel}</td>
                                                    <td className="px-3 py-2">{row.cliente}</td>
                                                    <td className="max-w-xs px-3 py-2">{row.modelo}</td>
                                                    <td className="px-3 py-2">
                                                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${row.tipo === "natural"
                                                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                                            : row.tipo === "artificial"
                                                                ? "border-violet-200 bg-violet-50 text-violet-800"
                                                                : "border-slate-200 bg-slate-50 text-slate-600"}`}>
                                                            {row.tipo === "natural" ? "Natural" : row.tipo === "artificial" ? "Artificial" : "Não informado"}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-2">{row.totalLabel}</td>
                                                    <td className="px-3 py-2">
                                                        <span className={`rounded-full border px-2 py-0.5 text-xs ${row.statusClass}`}>
                                                            {row.statusLabel}
                                                        </span>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <div className="flex justify-end">
                                                            <button
                                                                type="button"
                                                                className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs"
                                                                onClick={() => {
                                                                    if (row.source === "manual") {
                                                                        void openManualView(row.order as ManualOrder);
                                                                    } else {
                                                                        void openDetail(row.order.id);
                                                                    }
                                                                }}
                                                            >
                                                                <IconEye className="size-4" /> Ver
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}

                                            {!finalizadasLoading && finalizadasRows.length === 0 && (
                                                <tr>
                                                    <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                                                        Nenhum pedido encontrado.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>

                                    {finalizadasLoading && (
                                        <div className="py-5 text-center text-sm text-muted-foreground">
                                            Carregando pedidos…
                                        </div>
                                    )}

                                    {finalizadasError && (
                                        <div className="px-3 pb-3 text-sm text-rose-600">
                                            {finalizadasError}
                                        </div>
                                    )}
                                </div>

                                <div className="flex items-center justify-between gap-3 border-t px-3 py-2">
                                    <div className="text-xs text-muted-foreground">
                                        Página {Math.min(finalizadasCurrentPage, finalizadasTotalPages)} de {finalizadasTotalPages}
                                    </div>

                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs disabled:opacity-50"
                                            onClick={() => irParaPaginaFinalizadas(finalizadasCurrentPage - 1)}
                                            disabled={finalizadasCurrentPage <= 1 || finalizadasLoading}
                                        >
                                            <IconChevronLeft className="size-4" /> Anterior
                                        </button>

                                        <button
                                            type="button"
                                            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs disabled:opacity-50"
                                            onClick={() => irParaPaginaFinalizadas(finalizadasCurrentPage + 1)}
                                            disabled={
                                                finalizadasCurrentPage >= finalizadasTotalPages ||
                                                finalizadasLoading
                                            }
                                        >
                                            Próxima <IconChevronRight className="size-4" />
                                        </button>

                                        <select
                                            className="rounded-md border bg-background px-2 py-1 text-xs"
                                            value={manualPerPage}
                                            onChange={(e) =>
                                                alterarQuantidadeFinalizadas(Number(e.target.value))
                                            }
                                        >
                                            {[10, 20, 50, 100].map((n) => (
                                                <option key={n} value={n}>
                                                    {n} por origem/página
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </>
                )}

                {/* Modal NOVO */}
                {newOpen && (
                    <NoCorpo>
                        <div className="fixed inset-0 z-50 grid place-items-center p-4">
                            <div className="absolute inset-0 bg-black/40" onClick={() => !newSaving && setNewOpen(false)} />
                            <form
                                onSubmit={salvarNovoPedido}
                                className="mobile-y-scroll relative z-10 max-h-[92dvh] w-full max-w-2xl touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border bg-background shadow-xl"
                            >
                                <div className="flex items-center justify-between border-b px-4 py-3">
                                    <div>
                                        <div className="text-lg font-semibold">Novo Pedido de Coroa</div>
                                    </div>
                                    <button type="button" className="rounded-md p-2 hover:bg-muted" onClick={() => setNewOpen(false)}>
                                        <IconX className="size-5" />
                                    </button>
                                </div>
                                <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                                    {/* 1. Atendimento existente */}
                                    <div className="sm:col-span-2">
                                        <label className="mb-1 block text-sm font-medium">Atendimento</label>
                                        <select
                                            value={newAtendimentoSelecionado}
                                            onChange={(e) => {
                                                const chave = e.target.value;
                                                setNewAtendimentoSelecionado(chave);

                                                if (!chave) return;

                                                const atendimento = falecidosQuadro.find(
                                                    (r) => String(r.id || r.falecido || "") === chave,
                                                );

                                                if (!atendimento) return;

                                                const nomeFalecido = String(atendimento.falecido || "").trim();
                                                // 11/11/2026: no Memorial vem com a sala do atendimento.
                                                const localVelorio = localEntregaDoAtendimento(atendimento);

                                                setNewForm((p) => ({
                                                    ...p,
                                                    falecido: nomeFalecido,
                                                    // O Local do Velório é o Local de Entrega.
                                                    // Se o atendimento ainda não tiver local, permanece vazio
                                                    // para preenchimento manual.
                                                    local_entrega: localVelorio,
                                                }));
                                            }}
                                            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                            disabled={falecidosLoading && falecidosQuadro.length === 0}
                                        >
                                            <option value="">
                                                {falecidosLoading
                                                    ? "Consultando o quadro de atendimentos..."
                                                    : "Selecione um atendimento"}
                                            </option>
                                            {falecidosQuadro.map((r) => (
                                                <option
                                                    key={String(r.id || r.falecido)}
                                                    value={String(r.id || r.falecido || "")}
                                                >
                                                    {String(r.falecido || "")}
                                                </option>
                                            ))}
                                        </select>

                                        {falecidosError && (
                                            <div className="mt-1 text-xs text-rose-600">
                                                {falecidosError}
                                                <button
                                                    type="button"
                                                    className="ml-2 underline underline-offset-2"
                                                    onClick={() => void carregarFalecidosQuadro(true)}
                                                >
                                                    Tentar novamente
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* 2. Falecido, também permite preenchimento livre */}
                                    <div className="sm:col-span-2">
                                        <label className="mb-1 block text-sm font-medium">Falecido(a) *</label>
                                        <input
                                            value={newForm.falecido}
                                            onChange={(e) => {
                                                setNewAtendimentoSelecionado("");
                                                setNewForm((p) => ({ ...p, falecido: e.target.value }));
                                            }}
                                            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                            placeholder="Digite o nome do falecido ou selecione um atendimento acima"
                                        />
                                    </div>

                                    {/* 3. Entregar ou retirar no local; se entregar, Local do velório = local de entrega */}
                                    <div className="sm:col-span-2">
                                        <label className="mb-1 block text-sm font-medium">Entrega *</label>
                                        <div className="mb-2 grid grid-cols-2 gap-2">
                                            {([false, true] as const).map((ret) => (
                                                <button
                                                    key={String(ret)}
                                                    type="button"
                                                    onClick={() => setNewRetirada(ret)}
                                                    aria-pressed={newRetirada === ret}
                                                    className={`min-h-10 rounded-md border px-3 py-2 text-sm font-bold ${
                                                        newRetirada === ret
                                                            ? "border-[#313C55] bg-[#313C55] text-white dark:border-[#F2CB3F] dark:bg-[#F2CB3F] dark:text-[#313C55]"
                                                            : "bg-background hover:bg-muted"
                                                    }`}
                                                >
                                                    {ret ? "Retirar no local" : "Entregar"}
                                                </button>
                                            ))}
                                        </div>
                                        {newRetirada ? (
                                            <div className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
                                                O cliente vai retirar a coroa no local. Não precisa informar endereço.
                                            </div>
                                        ) : (
                                            <>
                                                <input
                                                    value={localTravadoNovo ? localEntregaDoAtendimento(atendimentoNovo) : newForm.local_entrega}
                                                    onChange={(e) => setNewForm((p) => ({ ...p, local_entrega: e.target.value }))}
                                                    readOnly={localTravadoNovo}
                                                    className={`w-full rounded-md border px-3 py-2 text-sm ${
                                                        localTravadoNovo ? "cursor-not-allowed bg-muted font-semibold" : "bg-background"
                                                    }`}
                                                    placeholder="Local da entrega"
                                                    aria-label="Local de Entrega"
                                                />
                                                <div className="mt-1 text-xs text-muted-foreground">
                                                    {localTravadoNovo
                                                        ? "Velório no Memorial: a sala vem do atendimento e não pode ser alterada aqui. Se a sala estiver errada, corrija no atendimento."
                                                        : "Ao selecionar um atendimento, este campo recebe automaticamente o Local do Velório. Se o atendimento não tiver local cadastrado, preencha manualmente."}
                                                </div>
                                            </>
                                        )}
                                    </div>

                                    {/* 4. Quantidade e dados de cada coroa */}
                                    <div className="sm:col-span-2">
                                        <label className="mb-1 block text-sm font-medium">Quantidade de Coroas *</label>
                                        {/* 09/11/2026: campo de texto numérico. Antes, ao apagar o número, ele voltava
                                            na hora para 1 e no celular não dava para trocar sem digitar outro antes.
                                            Agora pode ficar vazio enquanto digita; vale o número de 1 a 20, e ao sair
                                            do campo vazio ele volta para a quantidade atual. */}
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            pattern="[0-9]*"
                                            maxLength={2}
                                            value={quantidadeTexto}
                                            onFocus={(e) => e.currentTarget.select()}
                                            onChange={(e) => {
                                                const digitos = e.target.value.replace(/\D+/g, "").slice(0, 2);
                                                setQuantidadeTexto(digitos);
                                                const n = Number(digitos);
                                                if (digitos !== "" && n >= 1) atualizarQuantidadeCoroas(Math.min(20, n));
                                            }}
                                            onBlur={() => setQuantidadeTexto(String(quantidadeCoroas))}
                                            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                        />
                                        <p className="mt-1 text-xs text-muted-foreground">De 1 a 20 coroas.</p>
                                    </div>

                                    <div className="sm:col-span-2 space-y-4">
                                        {newItems.map((item, index) => {
                                            const produto = item.produto;
                                            const foto = fotoPrincipalProduto(produto);

                                            return (
                                                <div key={index} className="rounded-xl border bg-muted/10 p-3">
                                                    <div className="mb-3 flex items-center justify-between gap-3">
                                                        <div className="font-semibold">
                                                            Coroa {index + 1}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground">
                                                            {index + 1} de {quantidadeCoroas}
                                                        </div>
                                                    </div>

                                                    <div className="space-y-3">
                                                        <div>
                                                            <label className="mb-1 block text-sm font-medium">Tipo *</label>
                                                            <select
                                                                value={item.tipo_coroa}
                                                                onChange={(e) => {
                                                                    const tipo = e.target.value as CoroaTipo;
                                                                    atualizarItemCoroa(index, {
                                                                        tipo_coroa: tipo,
                                                                        deposito_nome: "",
                                                                        produto: null,
                                                                    });

                                                                    if (tipo === "natural") {
                                                                        abrirSeletorModelo(index, tipo, "");
                                                                    }
                                                                }}
                                                                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                                            >
                                                                <option value="">Selecione o tipo da coroa</option>
                                                                <option value="natural">Natural</option>
                                                                <option value="artificial">Artificial</option>
                                                            </select>
                                                        </div>

                                                        {item.tipo_coroa === "artificial" && (
                                                            <div>
                                                                <label className="mb-1 block text-sm font-medium">Depósito *</label>
                                                                <select
                                                                    value={item.deposito_nome}
                                                                    onChange={(e) => {
                                                                        const deposito = e.target.value as CoroaDeposito;
                                                                        atualizarItemCoroa(index, { deposito_nome: deposito, produto: null });
                                                                        if (deposito) abrirSeletorModelo(index, "artificial", deposito);
                                                                    }}
                                                                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                                                >
                                                                    <option value="">Selecione o depósito</option>
                                                                    <option value="MEMORIAL">MEMORIAL</option>
                                                                    <option value="FUNERARIA">FUNERÁRIA</option>
                                                                </select>
                                                            </div>
                                                        )}

                                                        <div>
                                                            <label className="mb-1 block text-sm font-medium">Modelo *</label>

                                                            {produto ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => abrirSeletorModelo(index, item.tipo_coroa, item.deposito_nome)}
                                                                    className="flex w-full items-center gap-3 rounded-xl border bg-background p-3 text-left transition hover:bg-muted/40"
                                                                >
                                                                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border bg-muted/30">
                                                                        {foto ? (
                                                                            // eslint-disable-next-line @next/next/no-img-element
                                                                            <img
                                                                                src={foto}
                                                                                alt={produto.nome}
                                                                                className="h-full w-full object-cover"
                                                                            />
                                                                        ) : (
                                                                            <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                                                                                Sem foto
                                                                            </div>
                                                                        )}
                                                                    </div>

                                                                    <div className="min-w-0 flex-1">
                                                                        <div className="truncate font-medium">{produto.nome}</div>
                                                                        <div className="mt-1 text-xs text-muted-foreground">
                                                                            {rotuloTipoCoroa(item.tipo_coroa)}
                                                                            {item.tipo_coroa === "artificial" && item.deposito_nome ? ` • ${item.deposito_nome === "FUNERARIA" ? "FUNERÁRIA" : item.deposito_nome}` : ""}
                                                                            {produto.codigo_barras ? ` • ${produto.codigo_barras}` : ""}
                                                                        </div>
                                                                        <div className="mt-1 font-semibold text-emerald-700">
                                                                            {dinheiroBRL(produto.valor)}
                                                                        </div>
                                                                    </div>

                                                                    <div className="shrink-0 text-xs text-blue-600">
                                                                        Alterar
                                                                    </div>
                                                                </button>
                                                            ) : item.tipo_coroa ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={item.tipo_coroa === "artificial" && !item.deposito_nome}
                                                                    onClick={() => abrirSeletorModelo(index, item.tipo_coroa, item.deposito_nome)}
                                                                    className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed px-3 py-3 text-sm hover:bg-muted/40 disabled:opacity-50"
                                                                >
                                                                    <IconSearch className="size-4" />
                                                                    {item.tipo_coroa === "artificial" && !item.deposito_nome
                                                                        ? "Selecione primeiro o depósito"
                                                                        : `Escolher modelo ${rotuloTipoCoroa(item.tipo_coroa)}`}
                                                                </button>
                                                            ) : (
                                                                <div className="rounded-md border border-dashed px-3 py-3 text-center text-sm text-muted-foreground">
                                                                    Primeiro selecione Natural ou Artificial.
                                                                </div>
                                                            )}
                                                        </div>

                                                        <div>
                                                            <label className="mb-1 block text-sm font-medium">Sugestões de frases</label>
                                                            <select
                                                                value={item.frase_sugestao}
                                                                onChange={(e) => {
                                                                    const frase = e.target.value;
                                                                    atualizarItemCoroa(index, {
                                                                        frase_sugestao: frase,
                                                                        ...(frase ? { frase } : {}),
                                                                    });
                                                                }}
                                                                className="mb-2 w-full rounded-md border bg-background px-3 py-2 text-sm"
                                                            >
                                                                <option value="">Selecione uma sugestão ou escreva a sua própria frase abaixo</option>
                                                                {FRASES_SUGERIDAS.map((sugestao) => (
                                                                    <option key={sugestao.numero} value={sugestao.texto}>
                                                                        {sugestao.numero} — {sugestao.texto}
                                                                    </option>
                                                                ))}
                                                            </select>

                                                            <label className="mb-1 block text-sm font-medium">Frase *</label>
                                                            <textarea
                                                                value={item.frase}
                                                                onChange={(e) =>
                                                                    atualizarItemCoroa(index, {
                                                                        frase: e.target.value,
                                                                        frase_sugestao: "",
                                                                    })
                                                                }
                                                                className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
                                                                placeholder={`Frase da Coroa ${index + 1}`}
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Informações complementares do pedido */}
                                    <div className="sm:col-span-2">
                                        <label className="mb-1 block text-sm font-medium">Observações</label>
                                        <textarea
                                            value={newForm.observacoes}
                                            onChange={(e) => setNewForm((p) => ({ ...p, observacoes: e.target.value }))}
                                            className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
                                            placeholder="Digite observações do pedido (opcional)"
                                        />
                                    </div>


                                    {/* Convênio: pedido de uma Prefeitura (com pacote de coroa). Autorizado → OS da Prefeitura, sem comprovante. */}
                                    <div className="sm:col-span-2">
                                        <label className="mb-1 block text-sm font-medium">Convênio</label>
                                        <select
                                            value={newConvenioId}
                                            disabled={newSaving}
                                            onChange={(e) => {
                                                setNewConvenioId(e.target.value);
                                                setNewCoroaAut("");
                                            }}
                                            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                        >
                                            <option value="">Particular (venda direta)</option>
                                            {prefeiturasCoroa.map((c) => (
                                                <option key={c.id} value={String(c.id)}>
                                                    {c.nome}
                                                </option>
                                            ))}
                                        </select>
                                        {opcoesConvenio.erro ? (
                                            <div className="mt-1 text-xs text-muted-foreground">Não foi possível carregar as Prefeituras ({opcoesConvenio.erro}).</div>
                                        ) : null}
                                        {newConvenioId ? (
                                            <div className="mt-2 flex flex-wrap items-center gap-3 rounded-md border border-[#F2CB3F] bg-[#FCF3CC] px-3 py-2 text-[#313C55] dark:bg-[#F2CB3F]/15 dark:text-white">
                                                <span className="min-w-[180px] flex-1 text-sm font-semibold">A Prefeitura autorizou a coroa? *</span>
                                                <span className="inline-flex gap-2">
                                                    {(["Sim", "Não"] as const).map((v) => (
                                                        <button
                                                            key={v}
                                                            type="button"
                                                            disabled={newSaving}
                                                            aria-pressed={newCoroaAut === v}
                                                            onClick={() => setNewCoroaAut(v)}
                                                            className={`h-9 min-w-[60px] rounded-md border px-3 text-sm font-semibold ${newCoroaAut === v ? "border-transparent" : "border-[#C9D1DE] dark:border-white/25"} ${classeOpcaoSimNao(v, newCoroaAut === v)}`}
                                                        >
                                                            <MarcaSimNao valor={v} marcado={newCoroaAut === v} />
                                                            {v}
                                                        </button>
                                                    ))}
                                                </span>
                                                <span className="w-full text-xs">
                                                    {newCoroaAut === "Sim"
                                                        ? "A coroa é faturada à Prefeitura (OS Prf). Modelo fora do pacote de coroa: a família paga só a diferença."
                                                        : newCoroaAut === "Não"
                                                            ? "Sem autorização, o pedido segue como venda direta, pago pela família pelo preço particular."
                                                            : "Obrigatório."}
                                                </span>
                                            </div>
                                        ) : null}
                                    </div>

                                    {!newAutorizada && (
                                        <div className="sm:col-span-2 rounded-xl border-2 border-[#F2CB3F] bg-[#FFFDF3] p-3 text-[#313C55] dark:bg-[#F2CB3F]/10 dark:text-white">
                                            <div className="flex items-baseline justify-between gap-2">
                                                <span className="text-sm font-extrabold">Pagamento (opcional)</span>
                                                <span className="text-sm font-extrabold">Total {totalNovoPedido.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
                                            </div>
                                            <p className="mb-2 text-xs text-[#5B6478] dark:text-[#AEB9CF]">
                                                Se a família já pagou, lance aqui. Se não, crie o pedido e lance depois pelo <b>Ver</b>.
                                            </p>
                                            <EditorPagamentos linhas={newPagamentos} setLinhas={setNewPagamentos} total={totalNovoPedido} onErro={(m) => setNewError(m || null)} />
                                            {newPagamentos.length ? (() => {
                                                const pago = newPagamentos.reduce((t, l) => t + valorDigitado(l.valor), 0);
                                                const falta = Math.max(0, Math.round((totalNovoPedido - pago) * 100) / 100);
                                                return (
                                                    <div className={`mt-2 rounded-lg p-2.5 text-xs ${falta > 0 ? "bg-[#FCF3CC] dark:bg-[#F2CB3F]/15" : "bg-[#EEF5D6] dark:bg-[#B3CE52]/15"}`}>
                                                        {falta > 0
                                                            ? <>A venda sai concluída com <b>{falta.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} a receber</b>.</>
                                                            : <>Pagamento cobre o total: a venda já sai <b>concluída e quitada</b>.</>}
                                                    </div>
                                                );
                                            })() : null}
                                        </div>
                                    )}

                                    {/* 5. Solicitante por último, conforme o fluxo operacional */}
                                    <div className="sm:col-span-2 border-t pt-4">
                                        <div className="mb-3 text-sm font-semibold">Dados do solicitante</div>
                                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                            <div>
                                                <label className="mb-1 block text-sm font-medium">Solicitante *</label>
                                                <input
                                                    value={newForm.solicitante}
                                                    onChange={(e) => setNewForm((p) => ({ ...p, solicitante: e.target.value }))}
                                                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                                    placeholder="Nome do solicitante"
                                                />
                                            </div>

                                            <div>
                                                <label className="mb-1 block text-sm font-medium">Telefone *</label>
                                                <input
                                                    type="tel"
                                                    inputMode="tel"
                                                    value={newForm.telefone}
                                                    onChange={(e) => setNewForm((p) => ({ ...p, telefone: e.target.value }))}
                                                    className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                                                    placeholder="Telefone do solicitante"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {newError && <div className="sm:col-span-2 text-sm text-rose-600">{newError}</div>}
                                </div>
                                <div className="sticky bottom-0 z-10 flex justify-end gap-2 border-t bg-background px-4 py-3">
                                    <button type="button" className="rounded-md border px-4 py-2 text-sm" onClick={() => setNewOpen(false)} disabled={newSaving}>
                                        Cancelar
                                    </button>
                                    <button type="submit" className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50" disabled={newSaving}>
                                        {newSaving ? "Salvando..." : !newAutorizada && newPagamentos.length ? "Criar pedido e concluir venda" : "Criar Pedido"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </NoCorpo>
                )}

                {/* Drawer manual */}
                {modeloModalOpen && (
                    <NoCorpo>
                        <div
                            className="fixed inset-0 z-[80] flex min-h-0 items-center justify-center overflow-hidden bg-black/50 p-2 sm:p-4"
                            role="dialog"
                            aria-modal="true"
                            aria-label={`Selecionar Coroa ${rotuloTipoCoroa(modeloTipo)}`}
                        >
                            <div className="flex h-[calc(100vh-1rem)] min-h-0 w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-background shadow-2xl sm:h-auto sm:max-h-[94dvh]" style={{ height: "calc(100dvh - 1rem)" }}>
                                <div className="flex shrink-0 items-start justify-between gap-3 border-b p-4">
                                    <div className="min-w-0">
                                        <h2 className="text-lg font-semibold">
                                            Selecionar Coroa {rotuloTipoCoroa(modeloTipo)}
                                        </h2>
                                        {modeloTipo === "artificial" && modeloDeposito && (
                                            <div className="mt-1 text-xs text-muted-foreground">Depósito: {modeloDeposito === "FUNERARIA" ? "FUNERÁRIA" : modeloDeposito}</div>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        className="rounded-md p-2 hover:bg-muted"
                                        onClick={() => { setModeloModalOpen(false); setModeloItemIndex(null); }}
                                        aria-label="Fechar"
                                    >
                                        <IconX className="size-5" />
                                    </button>
                                </div>

                                <div className="shrink-0 border-b p-4">
                                    <div className="relative">
                                        <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                        <input
                                            value={modeloBusca}
                                            onChange={(e) => setModeloBusca(e.target.value)}
                                            className="w-full rounded-xl border bg-background py-2 pl-9 pr-3 text-[16px] sm:text-sm"
                                            placeholder="Pesquisar modelo pelo nome ou código..."
                                        />
                                    </div>

                                    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                        <span>
                                            {modeloLoading
                                                ? "Consultando estoque..."
                                                : `${modelosDisponiveis.length} modelo(s) disponível(is).`}
                                        </span>

                                        <button
                                            type="button"
                                            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-muted"
                                            onClick={() => void carregarModelosCoroa(true)}
                                            disabled={modeloLoading}
                                        >
                                            <IconRefresh className={`size-3.5 ${modeloLoading ? "animate-spin" : ""}`} />
                                            Atualizar
                                        </button>
                                    </div>

                                    {modeloError && (
                                        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                                            {modeloError}
                                        </div>
                                    )}
                                </div>

                                <div className="mobile-y-scroll min-h-0 flex-1 touch-pan-y overflow-y-scroll overscroll-contain" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y", overscrollBehaviorY: "contain" }}>
                                    {modeloLoading && modelosDisponiveis.length === 0 ? (
                                        <div className="p-8 text-center text-sm text-muted-foreground">
                                            Carregando modelos...
                                        </div>
                                    ) : !modeloError && modelosDisponiveis.length === 0 ? (
                                        <div className="p-8 text-center text-sm text-muted-foreground">
                                            {modeloTipo === "artificial"
                                                ? "Nenhuma coroa artificial com estoque disponível."
                                                : "Nenhum modelo cadastrado em COROAS NATURAIS."}
                                        </div>
                                    ) : (
                                        <>
                                            {/* Desktop: tabela simples */}
                                            <div className="hidden overflow-x-auto lg:block">
                                                <table className="min-w-full text-left text-sm">
                                                    <thead className="sticky top-0 bg-muted/80 text-xs">
                                                        <tr>
                                                            <th className="w-24 px-4 py-3">Foto</th>
                                                            <th className="px-4 py-3">Modelo</th>
                                                            <th className="px-4 py-3">Categoria</th>
                                                            {modeloTipo === "artificial" && (
                                                                <th className="px-4 py-3 text-right">Qtd.</th>
                                                            )}
                                                            <th className="px-4 py-3 text-right">Preço</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y">
                                                        {modelosDisponiveis.map((produto) => {
                                                            const foto = fotoPrincipalProduto(produto);
                                                            const saldo = saldoModeloSelecionado(Number(produto.id));

                                                            return (
                                                                <tr
                                                                    key={produto.id}
                                                                    onClick={() => selecionarModeloCoroa(produto)}
                                                                    className="cursor-pointer transition hover:bg-muted/50"
                                                                >
                                                                    <td className="px-4 py-3">
                                                                        <div className="h-16 w-16 overflow-hidden rounded-xl border bg-muted/30">
                                                                            {foto ? (
                                                                                // eslint-disable-next-line @next/next/no-img-element
                                                                                <img
                                                                                    src={foto}
                                                                                    alt={produto.nome}
                                                                                    className="h-full w-full object-cover"
                                                                                />
                                                                            ) : (
                                                                                <div className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground">
                                                                                    Sem foto
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </td>
                                                                    <td className="px-4 py-3">
                                                                        <div className="font-semibold">{produto.nome}</div>
                                                                        {produto.codigo_barras ? (
                                                                            <div className="mt-1 text-xs text-muted-foreground">
                                                                                CB: {produto.codigo_barras}
                                                                            </div>
                                                                        ) : null}
                                                                    </td>
                                                                    <td className="px-4 py-3 text-muted-foreground">
                                                                        {produto.categoria_nome || "—"}
                                                                    </td>
                                                                    {modeloTipo === "artificial" && (
                                                                        <td className="px-4 py-3 text-right font-semibold">
                                                                            {saldo}
                                                                        </td>
                                                                    )}
                                                                    <td className="px-4 py-3 text-right font-semibold">
                                                                        {dinheiroBRL(produto.valor)}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>

                                            {/* Mobile/tablet: mesmo padrão de cartões da consulta de produtos */}
                                            <div className="grid grid-cols-1 gap-3 p-3 lg:hidden">
                                                {modelosDisponiveis.map((produto) => {
                                                    const foto = fotoPrincipalProduto(produto);
                                                    const saldo = saldoModeloSelecionado(Number(produto.id));

                                                    return (
                                                        <button
                                                            key={produto.id}
                                                            type="button"
                                                            onClick={() => selecionarModeloCoroa(produto)}
                                                            className="w-full rounded-2xl border bg-background p-3 text-left outline-none transition hover:border-slate-300 hover:shadow-sm focus:ring-2 focus:ring-slate-200"
                                                        >
                                                            <div className="flex gap-4">
                                                                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border bg-muted/30">
                                                                    {foto ? (
                                                                        // eslint-disable-next-line @next/next/no-img-element
                                                                        <img
                                                                            src={foto}
                                                                            alt={produto.nome}
                                                                            className="h-full w-full object-cover"
                                                                        />
                                                                    ) : (
                                                                        <div className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground">
                                                                            Sem foto
                                                                        </div>
                                                                    )}
                                                                </div>

                                                                <div className="min-w-0 flex-1">
                                                                    <p className="line-clamp-2 font-semibold">
                                                                        {produto.nome}
                                                                    </p>
                                                                    <p className="mt-1 truncate text-xs font-medium text-muted-foreground">
                                                                        {produto.categoria_nome || "—"}
                                                                    </p>
                                                                    {produto.codigo_barras ? (
                                                                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                                                            CB: {produto.codigo_barras}
                                                                        </p>
                                                                    ) : null}
                                                                    <p className="mt-1 text-sm font-semibold">
                                                                        {dinheiroBRL(produto.valor)}
                                                                    </p>
                                                                </div>

                                                                <div className="shrink-0 text-right">
                                                                    {modeloTipo === "artificial" ? (
                                                                        <>
                                                                            <p className="text-xs text-muted-foreground">Qtd</p>
                                                                            <p className="text-xl font-bold">{saldo}</p>
                                                                        </>
                                                                    ) : (
                                                                        <span className="inline-flex rounded-full border px-2 py-1 text-[11px] font-medium">
                                                                            Natural
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </>
                                    )}
                                </div>

                                <div className="shrink-0 border-t p-3 text-right">
                                    <button
                                        type="button"
                                        className="rounded-md border px-4 py-2 text-sm hover:bg-muted"
                                        onClick={() => { setModeloModalOpen(false); setModeloItemIndex(null); }}
                                    >
                                        Cancelar
                                    </button>
                                </div>
                            </div>
                        </div>
                    </NoCorpo>
                )}

                {/* Ações do pedido manual */}
                {manualPanel === "acoes" && (
                    <NoCorpo>
                        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3">
                            <div className="w-full max-w-xl overflow-hidden rounded-xl border bg-background shadow-xl">
                                <div className="flex items-center justify-between border-b px-4 py-3">
                                    <div>
                                        <div className="text-lg font-semibold">Registrar uma ação</div>
                                        <div className="mt-0.5 text-xs text-muted-foreground">
                                            {manualDetail
                                                ? `${pedidoModelosManual(manualDetail)}${rotuloCoroaDe(manualDetail) ? ` · ${rotuloCoroaDe(manualDetail)}` : ""}`
                                                : "Status sincronizado com o servidor."}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className="rounded-md p-2 hover:bg-muted"
                                        onClick={() => setManualPanel(null)}
                                    >
                                        <IconX className="size-5" />
                                    </button>
                                </div>

                                <div className="p-4">
                                    {manualDetailLoading ? (
                                        <div className="py-6 text-center text-sm text-muted-foreground">
                                            Carregando...
                                        </div>
                                    ) : manualDetail ? (
                                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                            {acoesManualDoPedido(manualDetail).map(([target, label]) => {
                                                const concluida = acaoManualConcluida(manualDetail, target);
                                                const liberada = acaoManualLiberada(manualDetail, target);

                                                return (
                                                    <button
                                                        key={target}
                                                        type="button"
                                                        disabled={manualActionLoading || concluida || !liberada}
                                                        onClick={() => clicarAcaoManual(target)}
                                                        className={[
                                                            "min-h-12 rounded-md border px-3 py-2 text-sm font-medium transition",
                                                            concluida
                                                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                                                : liberada
                                                                    ? "border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100"
                                                                    : "bg-muted/20 text-muted-foreground opacity-60",
                                                        ].join(" ")}
                                                    >
                                                        <span className="inline-flex items-center gap-2">
                                                            {concluida ? <IconCheck className="size-4" /> : null}
                                                            {label}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="text-sm text-rose-600">
                                            {manualDetailMsg || "Pedido não encontrado."}
                                        </div>
                                    )}

                                    {manualDetailMsg && manualDetail && (
                                        <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                                            {manualDetailMsg}
                                        </div>
                                    )}

                                    {/* Correções (18/11/2026): trocar modelo/frase (mesmo depois da Coroa Pronta) e voltar uma etapa.
                                        Só para quem tem a permissão "Correções do atendimento". */}
                                    {manualDetail && !manualDetailLoading && (
                                        <BotaoCorrecoesPedidoCoroa
                                            className="mt-4"
                                            pedidoId={Number(manualDetail.id)}
                                            falecido={String((manualDetail as any).falecido ?? "")}
                                            onFeito={() => {
                                                setManualPanel(null);
                                                setManualDetail(null);
                                                void fetchManualOrders(true);
                                                void fetchConfeccaoOrders(true);
                                            }}
                                        />
                                    )}
                                </div>
                            </div>
                        </div>
                    </NoCorpo>
                )}

                {/* Foto obrigatória para Finalizada */}
                {entregaEstoque && (
                    <NoCorpo>
                        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-3">
                            <div className="w-full max-w-lg overflow-hidden rounded-xl border bg-background shadow-2xl">
                                <div className="flex items-center justify-between border-b px-4 py-3">
                                    <div>
                                        <div className="text-lg font-semibold">Coroa Entregue</div>
                                        <div className="mt-0.5 text-xs text-muted-foreground">
                                            Escolha de qual estoque sai a coroa artificial.
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className="rounded-md p-2 hover:bg-muted"
                                        disabled={manualActionLoading}
                                        onClick={() => setEntregaEstoque(null)}
                                        aria-label="Fechar"
                                    >
                                        <IconX className="size-5" />
                                    </button>
                                </div>

                                <div className="space-y-3 p-4">
                                    <div className="text-sm">
                                        {entregaEstoque.produtos.map((p) => (
                                            <div key={`${p.item_id}-${p.produto_id}`} className="font-medium">{p.nome}</div>
                                        ))}
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        {(["MEMORIAL", "FUNERARIA"] as DepositoBaixa[]).map((dep) => {
                                            const semSaldo = entregaEstoque.produtos.some((p) => Number(p.saldos?.[dep] || 0) <= 0);
                                            const ativo = entregaEstoque.escolhido === dep;
                                            return (
                                                <button
                                                    key={dep}
                                                    type="button"
                                                    disabled={manualActionLoading || semSaldo}
                                                    onClick={() => setEntregaEstoque((atual) => (atual ? { ...atual, escolhido: dep, erro: null } : atual))}
                                                    className={`rounded-xl border-2 p-3 text-left transition ${
                                                        ativo
                                                            ? "border-[#313C55] bg-[#313C55] text-white"
                                                            : semSaldo
                                                              ? "cursor-not-allowed border-dashed opacity-50"
                                                              : "border-slate-200 hover:border-[#313C55] dark:border-white/15"
                                                    }`}
                                                >
                                                    <div className="text-base font-bold">{dep === "FUNERARIA" ? "FUNERÁRIA" : "MEMORIAL"}</div>
                                                    {entregaEstoque.produtos.map((p) => (
                                                        <div key={p.item_id} className={`mt-1 text-xs ${ativo ? "text-white/85" : "text-muted-foreground"}`}>
                                                            {entregaEstoque.produtos.length > 1 ? `${p.nome}: ` : "Saldo: "}
                                                            <b>{Number(p.saldos?.[dep] || 0)}</b>
                                                        </div>
                                                    ))}
                                                    {semSaldo && <div className="mt-1 text-xs font-semibold text-rose-600">Sem saldo</div>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {entregaEstoque.erro && (
                                        <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                                            {entregaEstoque.erro}
                                        </div>
                                    )}
                                </div>

                                <div className="flex justify-end gap-2 border-t px-4 py-3">
                                    <button
                                        type="button"
                                        className="rounded-md border px-4 py-2 text-sm"
                                        disabled={manualActionLoading}
                                        onClick={() => setEntregaEstoque(null)}
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="button"
                                        className="rounded-md bg-[#313C55] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                                        disabled={manualActionLoading || !entregaEstoque.escolhido}
                                        onClick={() => {
                                            if (entregaEstoque.escolhido) void executarStatusManual("entregue", entregaEstoque.escolhido);
                                        }}
                                    >
                                        {manualActionLoading ? "Registrando…" : "Confirmar entrega"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </NoCorpo>
                )}

                {finalizarOpen && (
                    <NoCorpo>
                        <div
                            className={`fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-3 ${cameraFinalizacaoAberta ? "invisible pointer-events-none" : ""}`}
                            aria-hidden={cameraFinalizacaoAberta}
                        >
                            <div className="w-full max-w-lg overflow-hidden rounded-xl border bg-background shadow-2xl">
                                <div className="flex items-center justify-between border-b px-4 py-3">
                                    <div>
                                        <div className="text-lg font-semibold">Coroa Pronta</div>
                                        <div className="mt-0.5 text-xs text-muted-foreground">
                                            Anexe a foto da coroa pronta para confirmar.
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className="rounded-md p-2 hover:bg-muted"
                                        disabled={manualActionLoading}
                                        onClick={() => {
                                            setFinalizarOpen(false);
                                            setFinalizarFile(null);
                                            limparPreviewFinalizacao();
                                            setFinalizarError(null);
                                        }}
                                    >
                                        <IconX className="size-5" />
                                    </button>
                                </div>

                                <div className="space-y-4 p-4">
                                    <ImageUploadButtons
                                        disabled={manualActionLoading}
                                        onFile={selecionarFotoFinalizacao}
                                        onCameraVisibilityChange={setCameraFinalizacaoAberta}
                                    />

                                    {finalizarFile && (
                                        <div className="rounded-lg border bg-emerald-50 p-3 text-sm text-emerald-800">
                                            <div className="font-medium">Foto pronta para envio</div>
                                            <div className="mt-1 text-xs">
                                                {finalizarFile.name} · {formatFileSize(finalizarFile.size)}
                                            </div>
                                        </div>
                                    )}

                                    {finalizarError && (
                                        <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                                            {finalizarError}
                                        </div>
                                    )}
                                </div>

                                <div className="flex justify-end gap-2 border-t px-4 py-3">
                                    <button
                                        type="button"
                                        className="rounded-md border px-4 py-2 text-sm"
                                        disabled={manualActionLoading}
                                        onClick={() => {
                                            setFinalizarOpen(false);
                                            setFinalizarFile(null);
                                            limparPreviewFinalizacao();
                                            setFinalizarError(null);
                                        }}
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="button"
                                        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                                        disabled={manualActionLoading || !finalizarFile}
                                        onClick={confirmarFinalizacaoManual}
                                    >
                                        {manualActionLoading ? "Enviando..." : "Confirmar Coroa Pronta"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </NoCorpo>
                )}

                {/* Ver pedido manual — mesmo padrão visual do pedido online */}
                {manualPanel === "ver" && (
                    <NoCorpo>
                        <div className="fixed inset-0 z-50">
                            <div className="absolute inset-0 bg-black/40" onClick={() => setManualPanel(null)} />
                            <div className="mobile-y-scroll absolute right-0 top-0 h-full w-full touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain bg-white shadow-xl md:max-w-xl">
                                <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-4 py-3">
                                    <div>
                                        <div className="text-sm text-muted-foreground">
                                            {pedidoEhOnline(manualDetail) ? "Pedido online em produção" : "Pedido manual"}
                                        </div>
                                        <div className="text-lg font-semibold">
                                            #{manualDetail?.id || "—"}
                                            {pedidoEhOnline(manualDetail) && manualDetail?.origem_externa_id
                                                ? ` • Woo #${manualDetail.origem_externa_id}`
                                                : ""}
                                            {rotuloCoroaDe(manualDetail) ? ` • ${rotuloCoroaDe(manualDetail)}` : ""}
                                        </div>
                                    </div>
                                    <button
                                        className="rounded-md p-2 hover:bg-muted"
                                        onClick={() => setManualPanel(null)}
                                    >
                                        <IconX className="size-5" />
                                    </button>
                                </div>

                                {manualDetailLoading ? (
                                    <div className="p-4 text-sm text-muted-foreground">Carregando...</div>
                                ) : manualDetail ? (
                                    <div className="space-y-4 p-4">
                                        {/* Fotos dos modelos */}
                                        {itensManual(manualDetail).some((item) => item.foto_produto_url) && (
                                            <div className="space-y-3">
                                                {itensManual(manualDetail).map((item, index) =>
                                                    item.foto_produto_url ? (
                                                        <div key={item.id || `${item.ordem}-${index}`} className="overflow-hidden rounded-lg border bg-white">
                                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                                            <img
                                                                src={item.foto_produto_url}
                                                                alt={item.modelo_coroa || `Coroa ${index + 1}`}
                                                                className="w-full object-cover"
                                                            />
                                                            {itensManual(manualDetail).length > 1 && (
                                                                <div className="border-t px-3 py-2 text-xs font-medium">
                                                                    Coroa {item.ordem || index + 1} — {item.modelo_coroa}
                                                                </div>
                                                            )}
                                                        </div>
                                                    ) : null,
                                                )}
                                            </div>
                                        )}

                                        {/* Informações do pedido — mesma ordem do Online */}
                                        <div className="rounded-lg border p-3 text-sm leading-6">
                                            <div><b>Pedido:</b> {pedidoModelosManual(manualDetail)}</div>
                                            <div><b>Origem:</b> {origemPedidoLabel(manualDetail)}</div>
                                            {pedidoEhOnline(manualDetail) && manualDetail.origem_externa_id && (
                                                <div><b>Pedido WooCommerce:</b> #{manualDetail.origem_externa_id}</div>
                                            )}
                                            <div><b>Cliente:</b> {manualDetail.solicitante || "—"}</div>
                                            {abertoPorManual(manualDetail) && (
                                                <div><b>Aberto por:</b> {abertoPorManual(manualDetail)}</div>
                                            )}
                                            <div><b>Telefone:</b> {manualDetail.telefone || "—"}</div>
                                            <div><b>Valor:</b> {totalManual(manualDetail) > 0 ? dinheiroBRL(totalManual(manualDetail)) : "—"}</div>
                                            <div><b>Local de Entrega:</b> {manualDetail.local_entrega || "—"}</div>
                                            <div className="whitespace-pre-wrap"><b>Observações:</b> {manualDetail.observacoes || "—"}</div>
                                            <div><b>Falecido(a):</b> {manualDetail.falecido || "—"}</div>
                                            <div className="whitespace-pre-wrap"><b>Frase da Coroa:</b> {pedidoFrasesManual(manualDetail)}</div>
                                        </div>

                                        <VinculoVelorio
                                            pedido={manualDetail}
                                            atendimentos={falecidosQuadro}
                                            carregando={falecidosLoading}
                                            salvando={manualActionLoading}
                                            onSalvar={vincularVelorioManual}
                                        />

                                        {/* Status do pedido */}
                                        <div className="rounded-lg border p-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className={`rounded-full border px-2 py-0.5 text-xs ${manualStatusClass(manualDetail.status)}`}>
                                                    {manualStatusLabel(manualDetail.status)}
                                                </span>
                                                <div className="text-xs text-muted-foreground">
                                                    Criado em {formatDate(manualDetail.criado_em)} — Total <b>{totalManual(manualDetail) > 0 ? dinheiroBRL(totalManual(manualDetail)) : "—"}</b>
                                                </div>
                                            </div>

                                            {/* 05/11/2026: log das 2 ações (quem e quando). */}
                                            <div className="mt-3 border-t pt-3">
                                                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Histórico</div>
                                                <ul className="space-y-2">
                                                    {logAcoesManual(manualDetail).map((linha) => (
                                                        <li key={linha.rotulo} className="flex items-start gap-2 text-sm">
                                                            <span
                                                                className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${linha.em ? "bg-emerald-500" : "bg-slate-300"}`}
                                                                aria-hidden
                                                            />
                                                            <div className="min-w-0">
                                                                <div className="font-semibold">{linha.rotulo}</div>
                                                                <div className="text-xs text-muted-foreground">
                                                                    {linha.em
                                                                        ? `${linha.por || "Usuário não informado"} · ${formatDate(linha.em)}`
                                                                        : "Pendente"}
                                                                </div>
                                                            </div>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        </div>

                                        {/* Cancelar pedido (09/10/2026): só Gestão; coroa do atendimento cancela pelo registro. */}
                                        <div className="flex justify-end">
                                            <BotaoCancelarPedidoCoroa
                                                pedidoId={Number(manualDetail.id)}
                                                atendimentoOrigemId={(manualDetail as any).atendimento_origem_id ?? null}
                                                onFeito={() => {
                                                    setManualPanel(null);
                                                    setManualDetail(null);
                                                    void fetchManualOrders(true);
                                                    void fetchConfeccaoOrders(true);
                                                }}
                                            />
                                        </div>

                                        {/* Pagamento e comprovante ficam no Ver */}
                                        <div className="rounded-lg border p-3">
                                            <div className="mb-2 font-medium">Pagamento</div>
                                            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                                                <div>
                                                    <div className="mb-1 text-xs font-medium">Status</div>
                                                    <span className={`inline-flex rounded-full border px-2 py-1 text-xs ${pagamentoAutomaticoClass(manualDetail)}`}>
                                                        {pagamentoAutomaticoManual(manualDetail)}
                                                    </span>
                                                    {situacaoOs && situacaoOs.status === "FECHADA" && situacaoOs.saldo > 0.009 ? (
                                                        <div className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
                                                            A receber {situacaoOs.saldo.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · OS {situacaoOs.numero_os}
                                                        </div>
                                                    ) : null}
                                                    {formaPagamentoCoroa(manualDetail) && (
                                                        <div className="mt-1 text-xs text-muted-foreground">Forma: {formaPagamentoCoroa(manualDetail)}</div>
                                                    )}
                                                </div>

                                                <div className={pedidoEhOnline(manualDetail) ? "min-w-0 sm:flex-1 sm:pl-6" : ""}>
                                                    {!pedidoEhOnline(manualDetail) && <div className="mb-1 text-xs font-medium">Comprovante</div>}
                                                    {pedidoEhOnline(manualDetail) ? (
                                                        <BotoesReciboLoja pedidoLojaId={manualDetail.origem_externa_id} />
                                                    ) : (
                                                        <div className="flex flex-col gap-2">
                                                            {situacaoOs && situacaoOs.status === "FECHADA" && situacaoOs.saldo > 0.009 && situacaoOs.eu_abri ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={manualActionLoading}
                                                                    onClick={() => setLancarPagOs(situacaoOs.id)}
                                                                    className="inline-flex min-h-10 items-center justify-center rounded-md bg-[#F2CB3F] px-4 py-2 text-sm font-bold text-[#313C55] hover:bg-[#E4BC30] disabled:opacity-50"
                                                                >
                                                                    Lançar pagamento e comprovante
                                                                </button>
                                                            ) : null}
                                                            <button
                                                                type="button"
                                                                disabled={manualActionLoading}
                                                                onClick={() => void abrirOSDaCoroa(Number(manualDetail.id))}
                                                                className={
                                                                    situacaoOs && situacaoOs.status === "FECHADA" && situacaoOs.saldo > 0.009 && situacaoOs.eu_abri
                                                                        ? "inline-flex h-10 items-center justify-center rounded-md border bg-background px-4 text-sm font-bold text-[#313C55] hover:bg-muted disabled:opacity-50 dark:text-white"
                                                                        : "inline-flex h-10 items-center justify-center rounded-md bg-[#F2CB3F] px-4 text-sm font-bold text-[#313C55] hover:bg-[#E4BC30] disabled:opacity-50"
                                                                }
                                                            >
                                                                {manualDetail.status_pagamento === "pago" ? "Ver OS" : "Concluir venda"}
                                                            </button>
                                                            {osCoroaErro ? (
                                                                <>
                                                                    <div className="max-w-xs text-xs text-muted-foreground">{osCoroaErro}</div>
                                                                    {/* pedido anterior à OS de coroa: segue o anexo de comprovante de antes */}
                                                                    <ComprovanteUploadButtons disabled={manualActionLoading} onFile={anexarComprovanteManual} />
                                                                </>
                                                            ) : null}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {manualDetail.comprovante_url && (
                                                comprovanteEhPdf(manualDetail) ? (
                                                    <a
                                                        href={manualDetail.comprovante_url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="mt-3 flex items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3 text-sm hover:bg-muted/40"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="font-medium">Comprovante em PDF</div>
                                                            <div className="truncate text-xs text-muted-foreground">
                                                                {manualDetail.comprovante_nome || "Abrir arquivo"}
                                                            </div>
                                                        </div>
                                                        <span className="shrink-0 text-blue-600">Abrir</span>
                                                    </a>
                                                ) : (
                                                    <a
                                                        href={manualDetail.comprovante_url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="mt-3 block overflow-hidden rounded-lg border"
                                                    >
                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                        <img
                                                            src={manualDetail.comprovante_url}
                                                            alt="Comprovante"
                                                            className="max-h-72 w-full object-contain bg-muted/20"
                                                        />
                                                    </a>
                                                )
                                            )}

                                            {/* 22/12/2026: comprovantes reais anexados na OS da coroa (Concluir venda / Lançar pagamento). */}
                                            {!manualDetail.comprovante_url && (situacaoOs?.comprovantes || []).map((c) => {
                                                const url = urlComprovanteOS(c.url);
                                                const legenda = `${c.forma || "Pagamento"} · ${Number(c.valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`;
                                                return /\.pdf(\?|$)/i.test(c.url) ? (
                                                    <a
                                                        key={c.id}
                                                        href={url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="mt-3 flex items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3 text-sm hover:bg-muted/40"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="font-medium">Comprovante em PDF</div>
                                                            <div className="truncate text-xs text-muted-foreground">{legenda}</div>
                                                        </div>
                                                        <span className="shrink-0 text-blue-600">Abrir</span>
                                                    </a>
                                                ) : (
                                                    <a key={c.id} href={url} target="_blank" rel="noreferrer" className="mt-3 block overflow-hidden rounded-lg border">
                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                        <img src={url} alt="Comprovante" className="max-h-72 w-full object-contain bg-muted/20" />
                                                        {(situacaoOs?.comprovantes || []).length > 1 && (
                                                            <div className="border-t px-3 py-1.5 text-xs text-muted-foreground">{legenda}</div>
                                                        )}
                                                    </a>
                                                );
                                            })}
                                        </div>

                                        {/* Foto final, somente visualização */}
                                        {manualDetail.foto_coroa_url && (
                                            <div className="rounded-lg border p-3">
                                                <div className="mb-2 font-medium">Coroa Pronta</div>
                                                <a
                                                    href={manualDetail.foto_coroa_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="block overflow-hidden rounded-lg border"
                                                >
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img
                                                        src={manualDetail.foto_coroa_url}
                                                        alt="Coroa pronta"
                                                        className="max-h-96 w-full object-contain bg-muted/20"
                                                    />
                                                </a>
                                            </div>
                                        )}

                                        {manualDetailMsg && (
                                            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                                                {manualDetailMsg}
                                            </div>
                                        )}

                                        {/* Mesmo padrão de utilidades do pedido online */}
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                                                onClick={copyManualToClipboard}
                                            >
                                                <IconCopy className="size-4" />
                                                {manualCopied ? "Copiado!" : "Copiar Pedido"}
                                            </button>

                                            {itensManual(manualDetail)
                                                .filter((item) => Boolean(item.foto_produto_url))
                                                .map((item, index, fotos) => (
                                                    <button
                                                        key={`share-${item.id || item.ordem || index}`}
                                                        className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                                                        onClick={() => item.foto_produto_url && shareImageUrl(item.foto_produto_url)}
                                                    >
                                                        <IconPhoto className="size-4" />
                                                        {fotos.length === 1
                                                            ? "Compartilhar Foto"
                                                            : `Compartilhar Foto ${index + 1}`}
                                                    </button>
                                                ))}

                                            {manualDetail.foto_coroa_url && (
                                                <button
                                                    className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
                                                    onClick={() => manualDetail.foto_coroa_url && shareImageUrl(manualDetail.foto_coroa_url)}
                                                >
                                                    <IconPhoto className="size-4" />
                                                    Compartilhar Foto Final
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="p-4 text-sm text-rose-600">
                                        {manualDetailMsg || "Pedido não encontrado."}
                                    </div>
                                )}
                            </div>
                        </div>
                    </NoCorpo>
                )}

                {/* Drawer online — mantém a experiência existente */}
                {open && (
                    <NoCorpo>
                        <div className="fixed inset-0 z-50">
                            <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
                            <div className="mobile-y-scroll absolute right-0 top-0 h-full w-full touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain bg-white shadow-xl md:max-w-xl" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y", overscrollBehaviorY: "contain" }}>
                                <div className="flex items-center justify-between border-b px-4 py-3">
                                    <div>
                                        <div className="text-sm text-muted-foreground">Pedido</div>
                                        <div className="text-lg font-semibold">#{detail?.number || detail?.id || "—"}</div>
                                    </div>
                                    <button className="rounded-md p-2 hover:bg-muted" onClick={() => setOpen(false)}>
                                        <IconX className="size-5" />
                                    </button>
                                </div>

                                {!detail || detailLoading ? (
                                    <div className="p-4 text-sm text-muted-foreground">Carregando…</div>
                                ) : (
                                    <div className="space-y-4 p-4">
                                        {detailImage && (
                                            <div className="overflow-hidden rounded-lg border bg-white">
                                                <img src={detailImage} alt={detail.line_items?.[0]?.name || "Produto"} className="w-full object-cover" />
                                            </div>
                                        )}
                                        <div className="rounded-lg border p-3 text-sm leading-6">
                                            <div><b>Pedido:</b> {detail.line_items?.map((i) => i.name).filter(Boolean).join(", ") || `#${detail.number || detail.id}`}</div>
                                            <div><b>Origem:</b> Loja On-line</div>
                                            <div><b>Cliente:</b> {(detail.billing?.first_name || "") + " " + (detail.billing?.last_name || "")}</div>
                                            <div><b>Telefone:</b> {detail.billing?.phone || "—"}</div>
                                            <div><b>Valor:</b> {formatCurrency(detail.total, detail.currency || "BRL")}</div>
                                            <div><b>Local de Entrega:</b> {[detail.shipping?.address_1, detail.shipping?.address_2].filter(Boolean).join(" - ") || "—"}</div>
                                            <div>
                                                <b>Falecido(a):</b>{" "}
                                                {findMetaValue(detail.meta_data, ["shipping_falecido_nome", "falecido_nome", "nome_falecido", "nome_do_falecido"]) || detail.shipping?.first_name || "—"}
                                            </div>
                                            <div>
                                                <b>Frase da Coroa:</b>{" "}
                                                {findMetaValue(detail.meta_data, ["frase_para_a_faixa", "frase da coroa", "frase da faixa", "faixa", "mensagem"]) ||
                                                    findMetaValue(detail.line_items?.flatMap((li) => li.meta_data || []), ["frase_para_a_faixa", "frase da coroa", "frase da faixa", "faixa", "mensagem"]) ||
                                                    "—"}
                                            </div>
                                        </div>
                                        <div className="rounded-lg border p-3">
                                            <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                                <span className={`w-fit rounded-full border px-2 py-0.5 text-xs ${clsWcStatusBadge(detail.status)}`}>
                                                    {WC_STATUS_OPTIONS.find((s) => s.value === detail.status)?.label ?? detail.status}
                                                </span>
                                                <div className="flex flex-wrap gap-2">
                                                    {(["processing", "completed", "cancelled", "on-hold"] as const).map((s) => (
                                                        <button
                                                            key={s}
                                                            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs disabled:opacity-50"
                                                            onClick={() => updateStatus(detail.id, s)}
                                                            disabled={updating || detail.status === s}
                                                        >
                                                            <IconCheck className="size-4" />
                                                            {WC_STATUS_OPTIONS.find((o) => o.value === s)?.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                            <div className="text-sm text-muted-foreground">
                                                Criado em {formatDate(detail.date_created)} — Total <b>{formatCurrency(detail.total, detail.currency || "BRL")}</b>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            <button className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm" onClick={copyDetailToClipboard}>
                                                <IconCopy className="size-4" /> {copied ? "Copiado!" : "Copiar Pedido"}
                                            </button>
                                            <button
                                                className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm disabled:opacity-50"
                                                onClick={() => detailImage && shareImageUrl(detailImage)}
                                                disabled={!detailImage}
                                            >
                                                <IconPhoto className="size-4" /> Compartilhar Foto
                                            </button>
                                            <button
                                                className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm disabled:opacity-50"
                                                onClick={() => detail && notifyWhatsApp(detail.id)}
                                                disabled={!canNotifyDetail}
                                                title={canNotifyDetail ? "Compartilhar mensagem" : "Só é possível notificar pedidos Entregues."}
                                            >
                                                <IconSend className="size-4" /> Notificar (WhatsApp)
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </NoCorpo>
                )}
            </div>
        </>
    );
}
