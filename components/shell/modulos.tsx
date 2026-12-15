"use client";

/**
 * Estrutura de módulos do app PAI (organograma aprovado).
 *
 * Só agrupa o que já existe: cada item aponta para uma tela e para a chave de página (slug) que já controla o acesso
 * no pai_api.php. Nada aqui altera permissões. slug "*" = todos os usuários (Início, Quadro, Minhas OS e Chat).
 * 05/10/2026: Obituário, Memorial, Salas e Segurança saíram do app; Avisos saiu dos fixos (fica no sino e em Comunicação)
 * e o Messenger entrou nos fixos (só para quem tem a página "messenger").
 *
 * Chaves NOVAS (só das páginas de entrada dos módulos; ver PAGINAS_NOVAS.md): comunicacao, modulo-estoque, financeiro, gestao.
 * Enquanto uma chave nova não estiver no pai_api.php, o módulo continua aparecendo (pelas telas que o usuário já tem)
 * e o clique no módulo abre a primeira tela liberada em vez da página de entrada.
 *
 * 08/10/2026 (Organizar menu): MODULOS e FIXOS abaixo são o PADRÃO do sistema. A Gestão reorganiza pelo app
 * (tela /organizar-menu, gravado pelo menu_modulos.php) e cada usuário ajusta a própria visão (Personalizar menu).
 * Quem desenha o menu usa useMenu() (components/shell/useMenu.tsx), que junta o padrão, a organização e as preferências.
 * Cada tela tem um id fixo (não mudar depois de publicado: a organização salva e os atalhos usam o id).
 * Tela nova: acrescente aqui, no módulo em que ela deve nascer; ela aparece sozinha mesmo com o menu já organizado.
 * Gestão dividida em seções; Histórico de sepultamentos passou para o Administrativo.
 */

import React from "react";
import {
    IconAlertTriangle,
    IconBell,
    IconBook,
    IconBrain,
    IconBuildingStore,
    IconCalculator,
    IconCar,
    IconChartBar,
    IconClipboardList,
    IconClipboardCheck,
    IconClipboardPlus,
    IconCurrencyDollar,
    IconDeviceDesktopAnalytics,
    IconDeviceTv,
    IconEye,
    IconFileInvoice,
    IconFlower,
    IconGift,
    IconHeartHandshake,
    IconHome,
    IconLayoutSidebar,
    IconListDetails,
    IconMessageCircle,
    IconMessages,
    IconMicroscope,
    IconNews,
    IconPackage,
    IconReportAnalytics,
    IconRobot,
    IconSearch,
    IconSettings,
    IconShieldLock,
    IconSpeakerphone,
    IconStar,
    IconStethoscope,
    IconTruckDelivery,
    IconUserCog,
    IconUserPlus,
    IconUsersGroup,
} from "@tabler/icons-react";
import { IconCalendarRepeat } from "@tabler/icons-react";
import { IconChartFunnel } from "@tabler/icons-react"; // 27/10/2026: Gestão do funil
import { IconSettingsDollar, IconWallet } from "@tabler/icons-react"; // 06/11/2026: Folha de pagamento
import { IconFileText, IconListCheck } from "@tabler/icons-react"; // 18/11/2026: módulo Contratos
import { IconReceipt2 } from "@tabler/icons-react"; // 06/11/2026: Folha do mês
import { IconStars, IconCoin, IconRoute } from "@tabler/icons-react"; // 09/11/2026: avaliação, comissões e viagens
import { IconReceipt, IconCreditCard, IconAdjustmentsDollar } from "@tabler/icons-react"; // 11/11/2026: financeiro da empresa
import { IconBuildingBank } from "@tabler/icons-react"; // 12/11/2026: Tesouraria
import { IconMapPinDollar } from "@tabler/icons-react"; // 09/12/2026: Pontos de Recebimento
import { IconGasStation } from "@tabler/icons-react"; // 01/12/2026: Abastecimentos
import { IconCash } from "@tabler/icons-react"; // 12/11/2026: Contas a receber
import { IconReportMoney, IconChartLine, IconTargetArrow } from "@tabler/icons-react"; // 17/11/2026: DRE, Fluxo de Caixa e Provisão
import { IconPackageImport } from "@tabler/icons-react"; // 25/11/2026: Entrada de Mercadoria
import { IconBarcode } from "@tabler/icons-react"; // 15/12/2026: Etiquetas
import { IconAirConditioning } from "@tabler/icons-react"; // 11/12/2026: Ar Condicionados das salas

export type Icone = React.ElementType<any>;

export type ItemModulo = {
    /** Id fixo da tela (organização do menu e atalhos). */
    id: string;
    titulo: string;
    desc: string;
    href: string;
    /** Chaves de página que liberam o item (qualquer uma). "*" = todos. */
    slugs: string[];
    icone: Icone;
    /** Quando a mesma tela tem duas chaves/rotas (ex.: geral e estoque), a rota segue a chave que o usuário tem. */
    alternativas?: { slug: string; href: string }[];
    /** Chave do contador (useContadores) mostrado como selo. */
    selo?: "aguardando" | "coroas" | "estoque" | "avisos" | "messenger" | "propostas";
    /** Seção dentro do módulo (ex.: "Pessoas e acesso"). Telas da mesma seção ficam juntas. */
    secao?: string;
    /** 17/11/2026: módulo (e seção) onde a tela nova entra quando a organização salva ainda não a conhece. */
    destino?: { modulo: string; secao?: string };
};

export type Modulo = {
    id: string;
    titulo: string;
    desc: string;
    icone: Icone;
    /** Página de entrada do módulo (hub). slug "" = módulo criado pela Gestão (entrada /modulo/<id>, aberta a quem vê alguma tela dele). */
    hub: { href: string; slug: string };
    itens: ItemModulo[];
    /** Módulo visível para todos (Comunicação). */
    paraTodos?: boolean;
    selo?: "estoque";
};

export const FIXOS: ItemModulo[] = [
    { id: "inicio", titulo: "Início", desc: "Resumo do dia", href: "/", slugs: ["*"], icone: IconHome },
    { id: "quadro", titulo: "Quadro de Atendimentos", desc: "Andamento em tempo real", href: "/quadro-acompanhamento", slugs: ["quadro-acompanhamento"], icone: IconDeviceDesktopAnalytics },
    { id: "minhasos", titulo: "Minhas OS", desc: "Ordens que você abriu", href: "/os/minhas", slugs: ["os-minhas"], icone: IconFileInvoice },
    { id: "messenger", titulo: "Messenger", desc: "Equipe, grupos e clientes", href: "/messenger", slugs: ["messenger"], icone: IconMessages, selo: "messenger" },
    { id: "chat", titulo: "Chat", desc: "Converse com a Aurora", href: "/chat", slugs: ["*"], icone: IconMessageCircle },
];

/**
 * Ids dos fixos padrão, na ordem. Usado pelo menuOrganizado.ts (Organizar menu e Personalizar barra)
 * para saber quais fixos são do sistema. 16/10/2026: export restaurado (faltava e derrubava o menu).
 */
export const FIXOS_PADRAO_IDS: string[] = FIXOS.map((f) => f.id);

export const MODULOS: Modulo[] = [
    {
        id: "atendimento",
        titulo: "Atendimento",
        desc: "Registro, homenagens, coroas e avisos",
        icone: IconClipboardList,
        hub: { href: "/servicos-funerarios", slug: "servicos-funerarios" },
        itens: [
            { id: "atendimentos", titulo: "Atendimentos", desc: "Registro e histórico", href: "/acompanhamento", slugs: ["acompanhamento"], icone: IconClipboardList, selo: "aguardando" },
            // 13/10/2026: Orçamento para a família (Particular, vale 7 dias, pode virar atendimento)
            { id: "orcamento", titulo: "Orçamento", desc: "Orçamento para a família", href: "/orcamento", slugs: ["orcamento"], icone: IconCalculator },
            { id: "homenagens", titulo: "Homenagens", desc: "Livro de homenagens", href: "/mensagens", slugs: ["mensagens"], icone: IconHeartHandshake },
            { id: "visita-avaliacao", titulo: "Visita de avaliação", desc: "Avaliação das visitas", href: "/avaliacao", slugs: ["visita-avaliacao", "avaliacao"], icone: IconEye },
            { id: "coroas", titulo: "Coroa de Flores", desc: "Coroas naturais e artificiais", href: "/coroa-de-flores", slugs: ["coroa-de-flores"], icone: IconFlower, selo: "coroas" },
            // 13/11/2026: TVs das salas (painel de fora + TV de dentro) pelo app, via agente do PC do Memorial
            { id: "salas-tv", titulo: "Salas do Memorial", desc: "Ligar e desligar as TVs das salas", href: "/salas-tv", slugs: ["salas-tv"], icone: IconDeviceTv },
            // 11/12/2026: Ar-condicionado das salas pelo app (via ar.php → nuvem Positivo/Tuya). slugs ["*"] = todos veem.
            { id: "ar-condicionado", titulo: "Ar Condicionados", desc: "Ligar, desligar e temperatura", href: "/ar-condicionado", slugs: ["*"], icone: IconAirConditioning },
            // 06/11/2026: Avisos veio da Comunicação (módulo extinto em 03/11/2026).
            { id: "avisos", titulo: "Avisos", desc: "Comunicados da equipe", href: "/avisos", slugs: ["avisos"], icone: IconBell, selo: "avisos" },
        ],
    },
    {
        id: "requisicoes",
        titulo: "Requisições",
        desc: "Material entre setores",
        icone: IconClipboardCheck,
        hub: { href: "/requisicao", slug: "requisicao" },
        itens: [
            { id: "solicitar-produto", titulo: "Solicitar Produto", desc: "Nova requisição", href: "/solicitar-produto", slugs: ["solicitar-produto"], icone: IconClipboardPlus },
            { id: "minhas-solicitacoes", titulo: "Minhas Solicitações", desc: "Histórico das suas requisições", href: "/minhas-solicitacoes", slugs: ["minhas-solicitacoes"], icone: IconClipboardList },
            { id: "requisicoes", titulo: "Requisições", desc: "Separar e enviar material", href: "/requisicoes", slugs: ["requisicoes"], icone: IconTruckDelivery },
            { id: "dashboard-requisicoes", titulo: "Dashboard Requisições", desc: "Indicadores e atrasos", href: "/dashboard-requisicoes", slugs: ["dashboard-requisicoes"], icone: IconChartBar },
        ],
    },
    {
        id: "estoque",
        titulo: "Estoque",
        desc: "Produtos, consulta e conferência",
        icone: IconPackage,
        selo: "estoque",
        hub: { href: "/modulo-estoque", slug: "modulo-estoque" },
        itens: [
            { id: "estoque", titulo: "Estoque", desc: "Produtos, transferências e conferência", href: "/estoque", slugs: ["estoque", "geral"], icone: IconPackage, selo: "estoque", alternativas: [{ slug: "estoque", href: "/estoque" }, { slug: "geral", href: "/geral" }] },
            { id: "entrada-estoque", titulo: "Entrada de Mercadoria", desc: "Nota do fornecedor, itens e pagamento", href: "/entrada-estoque", slugs: ["entrada-estoque"], icone: IconPackageImport }, // 25/11/2026
            { id: "etiquetas", titulo: "Etiquetas", desc: "Imprimir etiquetas de showroom, mostruário e depósito", href: "/etiquetas", slugs: ["etiquetas"], icone: IconBarcode }, // 15/12/2026
            { id: "consulta", titulo: "Consulta", desc: "Pesquisa rápida de itens", href: "/produtos", slugs: ["produtos"], icone: IconSearch },
            { id: "assistencia", titulo: "Assistência", desc: "Administração de materiais", href: "/assistencia", slugs: ["assistencia"], icone: IconBuildingStore },
            { id: "catalogo", titulo: "Catálogo", desc: "Itens e valores", href: "/catalogo", slugs: ["catalogo"], icone: IconBook },
            { id: "config-catalogo", titulo: "Configurações do catálogo", desc: "Etapas e obrigatoriedade", href: "/config-catalogo", slugs: ["config-catalogo"], icone: IconSettings },
            { id: "relatorio-sintetico", titulo: "Relatório sintético", desc: "Estoque por depósito", href: "/relatorio-sintetico", slugs: ["relatorio-sintetico", "geral", "estoque"], icone: IconListDetails },
        ],
    },
    {
        id: "financeiro",
        titulo: "Financeiro",
        desc: "OS, convênios e relatórios",
        icone: IconCurrencyDollar,
        hub: { href: "/financeiro", slug: "financeiro" },
        itens: [
            { id: "financeiro", titulo: "Financeiro da OS", desc: "Painel, recebimentos e devoluções", href: "/os/financeiro", slugs: ["os-financeiro"], icone: IconCurrencyDollar },
            { id: "os-relatorio", titulo: "Relatório de OS", desc: "Particular, diferença e coroa", href: "/os/relatorio", slugs: ["os-relatorio"], icone: IconReportAnalytics },
            { id: "convenio", titulo: "Convênios", desc: "Planos, prefeituras e itens", href: "/convenio", slugs: ["convenio"], icone: IconShieldLock },
            { id: "contas-pagar", titulo: "Contas a pagar", desc: "Títulos, rateio, pagamentos e alertas", href: "/contas-pagar", slugs: ["contas-pagar", "gestao"], icone: IconReceipt, secao: "Financeiro da empresa" },
            { id: "contas-receber", titulo: "Contas a receber", desc: "Títulos, baixas, cartões e comissões", href: "/contas-receber", slugs: ["contas-receber", "contas-receber-gestao", "gestao"], icone: IconCash, secao: "Financeiro da empresa" },
            { id: "cartao-credito", titulo: "Cartão de crédito", desc: "Compras, faturas e limite", href: "/cartao-credito", slugs: ["cartao-credito", "gestao"], icone: IconCreditCard, secao: "Financeiro da empresa" },
            { id: "abastecimentos", titulo: "Abastecimentos", desc: "Faturas do posto, cupons e consumo dos veículos", href: "/abastecimentos", slugs: ["abastecimentos", "gestao"], icone: IconGasStation, secao: "Financeiro da empresa" },
            { id: "financeiro-config", titulo: "Configurações do financeiro", desc: "Plano de contas, contas, áreas e orçamento", href: "/financeiro-config", slugs: ["fin-config", "gestao"], icone: IconAdjustmentsDollar, secao: "Financeiro da empresa" },
            { id: "tesouraria", titulo: "Tesouraria", desc: "Caixas, bancos, transferências e conciliação", href: "/tesouraria", slugs: ["tesouraria", "tesouraria-gestao", "gestao"], icone: IconBuildingBank, secao: "Financeiro da empresa" },
            { id: "pontos", titulo: "Pontos de recebimento", desc: "Conferência, repasses e acerto dos pontos", href: "/pontos", slugs: ["pontos-conciliacao", "gestao"], icone: IconMapPinDollar, secao: "Financeiro da empresa" }, // 09/12/2026
            { id: "resultados", titulo: "Resultados", desc: "DRE, fluxo de caixa, ISS retido e contador", href: "/resultados", slugs: ["resultados-config", "gestao"], icone: IconChartBar, secao: "Financeiro da empresa" },
            // 17/11/2026: Resultados dividido em DRE, Fluxo de Caixa e Fechamento e Contador (/resultados); Provisão saiu das Configurações
            { id: "dre", titulo: "DRE", desc: "Resultado do mês por competência ou caixa", href: "/dre", slugs: ["dre", "gestao"], icone: IconReportMoney, secao: "Financeiro da empresa" },
            { id: "fluxo-caixa", titulo: "Fluxo de Caixa", desc: "Entradas e saídas realizadas e previstas", href: "/fluxo-caixa", slugs: ["fluxo-caixa", "gestao"], icone: IconChartLine, secao: "Financeiro da empresa" },
            { id: "fin-orcamento", titulo: "Provisão", desc: "Metas do mês e do ano; orçado × realizado", href: "/fin-orcamento", slugs: ["fin-orcamento", "gestao"], icone: IconTargetArrow, secao: "Financeiro da empresa" },
        ],
    },
    {
        id: "plano",
        titulo: "Plano",
        desc: "Associados, parceiros e notícias",
        icone: IconShieldLock,
        hub: { href: "/plano", slug: "plano" },
        itens: [
            { id: "associados", titulo: "Associados", desc: "Cadastro de associados", href: "/associados", slugs: ["associados"], icone: IconUsersGroup },
            // 25/11/2026: "novos-planos" saiu do menu (tela unificada no Comercial; o endereço antigo redireciona)
            { id: "parceiros", titulo: "Parceiros", desc: "Descontos e rede de parceiros", href: "/parceiros", slugs: ["parceiros"], icone: IconHeartHandshake },
            { id: "medicos", titulo: "Médicos", desc: "Rede de atendimento", href: "/medicos", slugs: ["medicos"], icone: IconStethoscope },
            { id: "sorteios", titulo: "Sorteios", desc: "Sorteios para associados", href: "/sorteios", slugs: ["sorteios"], icone: IconGift },
            { id: "noticias", titulo: "Notícias", desc: "Mensagens para o app dos clientes", href: "/noticias", slugs: ["noticias"], icone: IconNews },
            // 06/11/2026: Propostas de adesão vieram da Comunicação.
            // 25/11/2026: "messenger-propostas" saiu do menu (tela unificada no Comercial; o endereço antigo redireciona)
        ],
    },
    // 18/11/2026: módulo Contratos (substituir a Unymos no plano). Entrada em /modulo/contratos, para quem vê alguma tela dele.
    {
        id: "contratos",
        titulo: "Contratos",
        desc: "Contratos, beneficiários, planos e regras",
        icone: IconFileText,
        hub: { href: "/modulo/contratos", slug: "" },
        itens: [
            { id: "contratos", titulo: "Contratos", desc: "Contratos e beneficiários", href: "/contratos", slugs: ["contratos"], icone: IconFileText, secao: "Contratos" },
            { id: "contratos-renovacao", titulo: "Renovação de carnês", desc: "Carnês perto do fim, reajuste e análise das mensalidades", href: "/contratos-renovacao", slugs: ["contratos-renovacao"], icone: IconCalendarRepeat, secao: "Contratos" },
            { id: "contratos-planos", titulo: "Planos", desc: "Cadastro, preços, regras e aditivos de cada plano", href: "/contratos-planos", slugs: ["contratos-planos"], icone: IconListDetails, secao: "Configurações" },
            { id: "contratos-regras", titulo: "Regras", desc: "Carência, cobrança, situação, cancelamento e reajuste", href: "/contratos-regras", slugs: ["contratos-regras"], icone: IconListCheck, secao: "Configurações" },
        ],
    },
    {
        id: "administrativo",
        titulo: "Administrativo",
        desc: "Leads, comprovantes, funil e consultas",
        icone: IconSettings,
        hub: { href: "/administrativo", slug: "administrativo" },
        itens: [
            { id: "leads", titulo: "Leads do velório", desc: "Contatos do velório online", href: "/leads", slugs: ["leads"], icone: IconUserPlus },
            { id: "pos-atendimento", titulo: "Pós-atendimento", desc: "Avaliação depois do serviço", href: "/avaliacao", slugs: ["pos-atendimento-avaliacao"], icone: IconStar },
            { id: "relatorio-guias", titulo: "Relatório de consultas", desc: "Consultas realizadas", href: "/relatorio-guias", slugs: ["relatorio-guias"], icone: IconStethoscope },
            { id: "historico-sepultamentos", titulo: "Histórico de sepultamentos", desc: "Todos os atendimentos", href: "/relatorio", slugs: ["relatorio"], icone: IconReportAnalytics },
            // 06/11/2026: vieram da Comunicação (decisão de 03/11/2026).
            { id: "messenger-comprovantes", titulo: "Comprovantes", desc: "Comprovantes do WhatsApp e baixas", href: "/messenger-comprovantes", slugs: ["messenger-comprovantes"], icone: IconFileInvoice },
            { id: "messenger-ocorrencias", titulo: "Ocorrências", desc: "Problemas levantados pela Aurora", href: "/messenger-ocorrencias", slugs: ["messenger-ocorrencias"], icone: IconAlertTriangle },
            // 25/11/2026: "messenger-funil" saiu do menu (tela unificada no Comercial; o endereço antigo redireciona)
            { id: "messenger-disparos", titulo: "Monitor de disparos", desc: "Campanhas e lembretes pelo WhatsApp", href: "/messenger-disparos", slugs: ["messenger-disparos"], icone: IconBell },
            // 19/11/2026: ambiente de vendas (autorizado). Vendas vai para o módulo Comercial pelo Organizar menu.
            { id: "propostas-adesao", titulo: "Propostas de Adesão", desc: "Sala de espera dos contratos novos", href: "/propostas-adesao", slugs: ["propostas-adesao"], icone: IconClipboardPlus, selo: "propostas" },
            { id: "comercial-vendas", titulo: "Vendas", desc: "Funil, vender plano e minhas vendas", href: "/comercial-vendas", slugs: ["*"], icone: IconChartFunnel },
        ],
    },
    {
        id: "gestao",
        titulo: "Gestão",
        desc: "Pessoas, folha, indicadores e Aurora",
        icone: IconChartBar,
        hub: { href: "/gestao", slug: "gestao" },
        itens: [
            { id: "usuarios", titulo: "Colaboradores/Usuários", desc: "Cadastro, login e acesso", href: "/usuarios", slugs: ["usuarios", "gestao"], icone: IconUserCog, secao: "Pessoas e acesso" },
            { id: "permissoes", titulo: "Permissões", desc: "Acesso por cargo", href: "/permissoes", slugs: ["permissoes"], icone: IconShieldLock, secao: "Pessoas e acesso" },
            { id: "auditoria", titulo: "Auditoria", desc: "Quem fez o quê", href: "/auditoria", slugs: ["auditoria", "permissoes"], icone: IconListDetails, secao: "Pessoas e acesso" },
            { id: "organizar-menu", titulo: "Organizar menu", desc: "Módulos, seções e telas do menu", href: "/organizar-menu", slugs: ["gestao"], icone: IconLayoutSidebar, secao: "Pessoas e acesso" },
            { id: "folha-painel", titulo: "Painel da folha", desc: "Custo da folha por mês, equipe e pessoa", href: "/folha-painel", slugs: ["folha", "gestao"], icone: IconChartBar, secao: "Folha de pagamento" },
            { id: "folha", titulo: "Folha do mês", desc: "Contracheques, extras, vales e pagamento", href: "/folha", slugs: ["folha", "gestao"], icone: IconReceipt2, secao: "Folha de pagamento" },
            { id: "folha-regras", titulo: "Regras de pagamento", desc: "Extra, comissões, bônus e descontos", href: "/folha-regras", slugs: ["folha", "gestao"], icone: IconSettingsDollar, secao: "Folha de pagamento" },
            { id: "folha-vales", titulo: "Vales e empréstimos", desc: "Vales da Unymos e empréstimos parcelados", href: "/folha-vales", slugs: ["folha", "gestao"], icone: IconWallet, secao: "Folha de pagamento" },
            { id: "folha-avaliacao", titulo: "Avaliação dos agentes", desc: "Nota do mês que multiplica a comissão", href: "/folha-avaliacao", slugs: ["folha", "gestao"], icone: IconStars, secao: "Folha de pagamento" },
            { id: "folha-comissoes", titulo: "Comissões", desc: "Agentes, vendas e viagens do mês", href: "/folha-comissoes", slugs: ["folha", "gestao"], icone: IconCoin, secao: "Folha de pagamento" },
            { id: "folha-viagens", titulo: "Viagens", desc: "Viagens a outro município e valor pago", href: "/folha-viagens", slugs: ["folha", "gestao"], icone: IconRoute, secao: "Folha de pagamento" },
            { id: "balanco", titulo: "Balanço", desc: "Custo, receita e margem", href: "/balanco", slugs: ["balanco"], icone: IconCurrencyDollar, secao: "Indicadores" },
            { id: "desempenho", titulo: "Desempenho", desc: "Painel de atendimentos", href: "/desempenho", slugs: ["desempenho"], icone: IconChartBar, secao: "Indicadores" },
            { id: "dashboard-estoque", titulo: "Dashboard do estoque", desc: "Saídas e transferências por produto", href: "/dashboard-estoque", slugs: ["dashboard-estoque"], icone: IconChartBar, secao: "Indicadores" },
            { id: "painel-estoque", titulo: "Painel do estoque", desc: "Consumo, cobertura e reposição", href: "/painel-estoque", slugs: ["painel-estoque"], icone: IconReportAnalytics, secao: "Indicadores" },
            { id: "telemetria", titulo: "Telemetria", desc: "Veículos e rotas", href: "/telemetria", slugs: ["telemetria"], icone: IconCar, secao: "Indicadores" },
            // 06/11/2026: veio da Comunicação.
            { id: "indicadores-financeiro", titulo: "Financeiro", desc: "Receita, resultado, saldo e alertas", href: "/indicadores-financeiro", slugs: ["indicadores-financeiro"], icone: IconChartBar, secao: "Indicadores", destino: { modulo: "indicadores" } }, // 17/11/2026
            { id: "meus-indicadores", titulo: "Meus Indicadores", desc: "Minha nota, atendimentos, veículos e pendências", href: "/meus-indicadores", slugs: ["*"], icone: IconTargetArrow, secao: "Indicadores", destino: { modulo: "indicadores" } }, // 15/12/2026
            { id: "messenger-funil-gestao", titulo: "Gestão do funil", desc: "Origem dos leads, conversão e desempenho", href: "/messenger-funil-gestao", slugs: ["funil-resultados"], icone: IconChartFunnel, secao: "Indicadores" },
            { id: "historico-clientes", titulo: "Histórico de clientes", desc: "Atendimentos do WhatsApp encerrados", href: "/messenger-historico", slugs: ["messenger-historico"], icone: IconMessages, secao: "Históricos" },
            { id: "conhecimento", titulo: "Conhecimento IA", desc: "Base de conhecimento da Aurora", href: "/conhecimento", slugs: ["conhecimento"], icone: IconBrain, secao: "Aurora" },
            // 06/11/2026: configurações e monitoramento da Aurora/Messenger vieram da Comunicação.
            { id: "messenger-config", titulo: "Configurações do Messenger", desc: "Respostas rápidas e ajustes do atendimento", href: "/messenger-config", slugs: ["messenger-config"], icone: IconSettings, secao: "Aurora" },
            { id: "messenger-testes", titulo: "Testes da Aurora", desc: "Simulador e cenários avaliados pelo Claude", href: "/messenger-testes", slugs: ["messenger-config"], icone: IconRobot, secao: "Aurora" },
            { id: "messenger-aprendizado", titulo: "Aprendizado da Aurora", desc: "Lições, exemplos e rascunhos para a Base", href: "/messenger-aprendizado", slugs: ["messenger-config"], icone: IconBrain, secao: "Aurora" },
            { id: "messenger-habilidades", titulo: "Habilidades da Aurora", desc: "Como a Aurora atende em cada setor", href: "/messenger-habilidades", slugs: ["messenger-config"], icone: IconRobot, secao: "Aurora" },
            { id: "messenger-monitor", titulo: "Monitoramento do atendimento", desc: "Fila, atendentes e avaliações", href: "/messenger-monitor", slugs: ["messenger-historico"], icone: IconChartBar, secao: "Aurora" },
        ],
    },
];

/** Ícone de alerta usado pelo resumo do Início. */
export { IconAlertTriangle, IconMicroscope };

export type TemAcesso = (slug: string) => boolean;

export function itemVisivel(item: ItemModulo, has: TemAcesso): boolean {
    return item.slugs.includes("*") || item.slugs.some((s) => has(s));
}

/** Rota do item para este usuário (resolve as alternativas, como geral/estoque). */
export function hrefDoItem(item: ItemModulo, has: TemAcesso): string {
    if (item.alternativas) {
        const alt = item.alternativas.find((a) => has(a.slug));
        if (alt) return alt.href;
    }
    return item.href;
}

export function itensVisiveis(m: Modulo, has: TemAcesso): ItemModulo[] {
    return m.itens.filter((i) => itemVisivel(i, has));
}

export function moduloVisivel(m: Modulo, has: TemAcesso): boolean {
    return !!m.paraTodos || itensVisiveis(m, has).length > 0;
}

/** Para onde o clique no módulo leva: a página de entrada, se o usuário a tem; senão a primeira tela liberada. */
export function destinoDoModulo(m: Modulo, has: TemAcesso): string {
    if (m.paraTodos || !m.hub.slug || has(m.hub.slug)) return m.hub.href;
    const primeiro = itensVisiveis(m, has)[0];
    return primeiro ? hrefDoItem(primeiro, has) : m.hub.href;
}

/** Módulo e tela da rota. Passe os módulos e fixos do useMenu() para seguir a organização feita pela Gestão. */
export function acharModuloPorRota(
    pathname: string,
    modulos: Modulo[] = MODULOS,
    fixos: ItemModulo[] = FIXOS,
): { modulo: Modulo | null; item: ItemModulo | null; fixo: ItemModulo | null } {
    const p = pathname.replace(/\/+$/, "") || "/";
    const bate = (href: string) => p === href || p.startsWith(href + "/");

    for (const m of modulos) {
        if (bate(m.hub.href)) return { modulo: m, item: null, fixo: null };
        for (const i of m.itens) {
            const hrefs = [i.href, ...(i.alternativas || []).map((a) => a.href)];
            if (hrefs.some(bate)) return { modulo: m, item: i, fixo: null };
        }
    }
    const f = fixos.find((x) => bate(x.href));
    return { modulo: null, item: null, fixo: f || null };
}
