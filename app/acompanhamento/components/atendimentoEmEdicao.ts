// 22/12/2026: atendimento aberto no Editar registro (0 = atendimento novo).
// As buscas do estoque mandam este número para o servidor: a peça reservada para o próprio
// atendimento continua aparecendo para ele; para os outros atendimentos ela some da lista (estoque_reserva_01.php).
let atual = 0;

export function definirAtendimentoEmEdicao(id: unknown): void {
    const n = Number(id);
    atual = Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

export function atendimentoEmEdicao(): number {
    return atual;
}
