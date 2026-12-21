/**
 * Catálogo dos modelos da Meta para a escolha por motivo (24/11/2026, modelo C).
 * Dá a cada modelo aprovado um nome amigável, uma linha dizendo para que serve, o assunto e o nome de cada campo.
 * Modelo aprovado que não estiver aqui entra em "Outros", com o nome técnico escrito por extenso — basta acrescentá-lo
 * abaixo para ele ganhar nome e assunto. A ordem dentro de cada assunto segue a ordem desta lista.
 */

export type TemaModelo = { id: string; nome: string; desc: string; marketing?: boolean };
export type InfoModelo = { tema: string; titulo: string; desc: string; campos?: string[]; oculto?: boolean; /** some só quando este substituto estiver aprovado */ substituto?: string };

export const TEMAS_MODELO: TemaModelo[] = [
    { id: "pagamento", nome: "Cobrança e pagamento", desc: "Mensalidade em aberto, Pix, comprovante, acordo" },
    { id: "pos", nome: "Pós-atendimento funerário", desc: "Pesquisa, documentos e valores do funeral" },
    { id: "coroas", nome: "Coroas de flores", desc: "Pedido recebido, pronta, entregue" },
    { id: "contrato", nome: "Contrato e cadastro", desc: "Reajuste, vencimento, dados, retorno" },
    { id: "servicos", nome: "Serviços e benefícios", desc: "Material ortopédico, app, telemedicina, remoção" },
    { id: "vendas", nome: "Vendas e relacionamento", desc: "Retorno de planos, sorteio, contrato inativo" }, // 04/12/2026: agora só utilidade
    { id: "outros", nome: "Outros", desc: "Modelos ainda sem assunto definido" },
];

export const CATALOGO_MODELOS: Record<string, InfoModelo> = {
    // cobrança e pagamento
    mensalidade_em_aberto: { tema: "pagamento", titulo: "Mensalidade em aberto", desc: "Avisa valor e vencimento e oferece o Pix", campos: ["Nome", "Quem envia", "Contrato", "Valor em aberto", "Vencimento"] },
    link_pagamento_mensalidade: { tema: "pagamento", titulo: "Link de pagamento (Pix)", desc: "Envia o link da mensalidade", campos: ["Nome", "Contrato", "Link do Pix"] },
    pagamento_confirmar_comprovante: { tema: "pagamento", titulo: "Confirmar comprovante", desc: "Pede o comprovante de um pagamento recebido", campos: ["Nome", "Quem envia", "Valor recebido", "Data do pagamento"] },
    // 21/12/2026 (pedido da cobrança): agradece o comprovante sem oferecer recibo; o antigo some quando este estiver aprovado
    pagamento_comprovante_recebido: { tema: "pagamento", titulo: "Comprovante recebido", desc: "Agradece o comprovante e explica a baixa (link ou boleto)", campos: ["Nome", "Quem envia", "Contrato"] },
    pagamento_confirmado_recibo: { tema: "pagamento", titulo: "Pagamento confirmado (antigo)", desc: "Versão que oferece o recibo, substituída", campos: ["Nome", "Contrato", "Mês"], oculto: true, substituto: "pagamento_comprovante_recebido" },
    acordo_parcela_lembrete: { tema: "pagamento", titulo: "Parcela do acordo", desc: "Lembra a parcela de um acordo de dívida", campos: ["Nome", "Quem envia", "Valor da parcela", "Vencimento"] },
    lembrete_vence_amanha: { tema: "pagamento", titulo: "Lembrete: vence amanhã", desc: "O lembrete automático, enviado à mão", campos: ["Nome", "Valor", "Vencimento"] },
    lembrete_venceu_ontem: { tema: "pagamento", titulo: "Lembrete: venceu ontem", desc: "O lembrete automático, enviado à mão", campos: ["Nome", "Valor", "Vencimento"] },
    // pós-atendimento funerário
    pos_atendimento_pesquisa: { tema: "pos", titulo: "Pesquisa de satisfação", desc: "Pergunta à família como foi o atendimento", campos: ["Nome", "Quem envia", "Falecido(a)", "Data do serviço"] },
    funeral_documentos_pendentes: { tema: "pos", titulo: "Documentos pendentes", desc: "Pede os documentos que faltam do atendimento", campos: ["Nome", "Quem envia", "Falecido(a)", "O que falta"] },
    funeral_documento_disponivel: { tema: "pos", titulo: "Documento disponível", desc: "Avisa que um documento está pronto para retirar", campos: ["Nome", "Documento", "Falecido(a)"] },
    funeral_valor_em_aberto: { tema: "pos", titulo: "Valor em aberto do serviço", desc: "Cobra valor pendente do serviço funerário", campos: ["Nome", "Quem envia", "Valor", "Falecido(a)"] },
    // coroas
    coroa_pedido_recebido: { tema: "coroas", titulo: "Pedido recebido", desc: "Confirma o pedido de coroa na fila", campos: ["Nome", "Nº do pedido", "Em homenagem a"] },
    coroa_pronta: { tema: "coroas", titulo: "Coroa pronta", desc: "Avisa que a coroa está pronta, com a foto", campos: ["Nome", "Nº do pedido", "Em homenagem a", "Local de entrega"] },
    coroa_entregue: { tema: "coroas", titulo: "Coroa entregue", desc: "Confirma a entrega no velório", campos: ["Nome", "Nº do pedido", "Em homenagem a", "Local de entrega"] },
    // contrato e cadastro
    reajuste_mensalidade: { tema: "contrato", titulo: "Reajuste da mensalidade", desc: "Informa o novo valor a partir de uma data", campos: ["Nome", "A partir de", "Contrato", "Novo valor"] },
    vencimento_alterado: { tema: "contrato", titulo: "Vencimento alterado", desc: "Confirma a troca do dia de vencimento", campos: ["Nome", "Contrato", "Novo dia", "Próximo vencimento"] },
    cadastro_atualizacao: { tema: "contrato", titulo: "Atualizar cadastro", desc: "Pede um dado que falta no contrato", campos: ["Nome", "Quem envia", "Contrato", "O que atualizar"] },
    retorno_solicitacao: { tema: "contrato", titulo: "Retorno de solicitação", desc: "Retoma qualquer pedido do cliente", campos: ["Nome", "Quem envia", "Assunto"] },
    // serviços e benefícios
    // 04/12/2026: versão sem citar o material; a antiga fica oculta
    material_ortopedico_devolucao: { tema: "servicos", titulo: "Material ortopédico: devolução", desc: "Avisa a data de devolução, o endereço e a opção de locação", campos: ["Nome", "Quem envia", "Emprestado em (mês e ano)", "Data da devolução"] },
    material_ortopedico_prazo: { tema: "servicos", titulo: "Material ortopédico: devolução (antigo)", desc: "Versão que cita o material", campos: ["Nome", "Quem envia", "Material", "Emprestado em (mês e ano)", "Data da devolução"], oculto: true, substituto: "material_ortopedico_devolucao" },
    app_associado_acesso: { tema: "servicos", titulo: "Acesso ao app do associado", desc: "Envia o link do Aplicativo do Associado", campos: ["Nome", "Contrato", "Link do app"] },
    telemedicina_cadastro: { tema: "servicos", titulo: "Cadastro da telemedicina", desc: "Pede dados para concluir o cadastro", campos: ["Nome", "Quem envia", "Contrato"] },
    remocao_ambulancia_confirmar: { tema: "servicos", titulo: "Confirmar remoção", desc: "Confirma a remoção em ambulância agendada", campos: ["Nome", "Quem envia", "Paciente", "Data e hora"] },
    // vendas e relacionamento (utilidade desde 04/12/2026; os antigos de marketing ficam ocultos)
    planos_retorno_pedido: { tema: "vendas", titulo: "Retorno sobre os planos", desc: "Responde a quem pediu informação de plano", campos: ["Nome", "Quem envia"] },
    venda_retorno_planos: { tema: "vendas", titulo: "Retorno sobre os planos (antigo)", desc: "Versão marketing, substituída", campos: ["Nome", "Quem envia"], oculto: true, substituto: "planos_retorno_pedido" },
    // 04/12/2026: aviso do sorteio como utilidade (ligado ao contrato) no lugar do antigo, que era marketing
    sorteio_resultado_contrato: { tema: "vendas", titulo: "Contemplado no sorteio", desc: "Avisa o contrato sorteado, o prêmio e como retirar", campos: ["Nome", "Contrato", "Sorteio de", "Prêmio"] },
    sorteio_contemplado: { tema: "vendas", titulo: "Contemplado no sorteio (antigo)", desc: "Versão marketing, substituída", campos: ["Nome", "Quem envia", "Sorteio de", "Prêmio"], oculto: true, substituto: "sorteio_resultado_contrato" },
    contrato_situacao_inativo: { tema: "vendas", titulo: "Contrato inativo", desc: "Informa desde quando o contrato está inativo", campos: ["Nome", "Contrato", "Inativo desde"] },
    reativacao_plano: { tema: "vendas", titulo: "Reativar plano (antigo)", desc: "Versão marketing, substituída", campos: ["Nome", "Quem envia"], oculto: true, substituto: "contrato_situacao_inativo" },
    // modelos antigos de contato geral
    contato_atendimento: { tema: "outros", titulo: "Contato do atendimento", desc: "Abertura geral de conversa" },
    contato_assunto: { tema: "outros", titulo: "Contato sobre um assunto", desc: "Abertura geral, informando o assunto" },
};

const ORDEM = Object.keys(CATALOGO_MODELOS);

/** Nome técnico por extenso: "remocao_ambulancia_confirmar" → "Remocao ambulancia confirmar". */
function porExtenso(nome: string): string {
    const t = nome.replace(/[_-]+/g, " ").trim();
    return t ? t[0].toUpperCase() + t.slice(1) : nome;
}

/** Modelos aprovados que não aparecem mais na escolha: só somem quando o substituto já está aprovado na Meta. */
export function modeloOculto(nome: string, aprovados?: Set<string>): boolean {
    const info = CATALOGO_MODELOS[nome];
    if (!info?.oculto) return false;
    return !info.substituto || !aprovados || aprovados.has(info.substituto);
}

/** Informações de um modelo aprovado (do catálogo ou, se faltar, montadas a partir do nome). */
export function infoModelo(nome: string): InfoModelo {
    return CATALOGO_MODELOS[nome] || { tema: "outros", titulo: porExtenso(nome), desc: "Modelo aprovado na Meta" };
}

/** Posição para ordenar os modelos de um assunto (os do catálogo primeiro, na ordem da lista). */
export function ordemModelo(nome: string): number {
    const i = ORDEM.indexOf(nome);
    return i < 0 ? 999 : i;
}

/** Texto sem acentos e em minúsculas, para a busca. */
export function semAcento(s: string): string {
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
