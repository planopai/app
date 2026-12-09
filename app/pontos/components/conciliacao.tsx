'use client';

/**
 * Conciliação dos pontos (/pontos) — escritório. 08/12/2026. Back-end: ponto_01.php.
 * Acesso: Gestão ou a página "pontos-conciliacao". Conferir os recebimentos dos pontos (foto do canhoto), marcar a baixa
 * na Unymos (ou ver a baixa automática), conferir os repasses, fechar o acerto do mês e cadastrar ajudas de custo e limites.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconBuildingStore, IconCheck, IconDeviceMobile, IconPhoto, IconPlus, IconPrinter, IconRefresh, IconX } from '@tabler/icons-react';
import { GRADE_CARTOES, TopoPagina } from '@/components/shell/ModuloHub';
import {
    api,
    brl,
    BTN_PEQ,
    BTN_PEQ_PRI,
    BTN_SEC,
    CAMPO_P,
    CARTAO,
    dataBR,
    ERRO,
    mensagemErro,
    NOTA,
    paraNumero,
    PILULA,
    S_AB,
    S_AVISO,
    S_OK,
    S_RUIM,
    SELO,
    SUB,
    useAviso,
} from '../../contas-pagar/components/fin';
import { QuadroAcerto, URL_P, type Acerto } from '../../ponto/components/ponto';

/* ============================== tipos ============================== */

type Receb = {
    id: number; ponto_id: number; ponto: string; contrato: string; titular: string; forma: 'DINHEIRO' | 'PIX'; valor: number; situacao: string;
    recebido_em: string; competencia: string; tem_foto: boolean; parcelas: { conta_id: number; parcela: string; vencimento: string; valor: number }[];
    conferido_por: string | null; conferido_em: string | null; baixado_por: string | null; baixado_em: string | null; baixa_auto: boolean; divergente: boolean;
    motivo: string | null; decidido_por: string | null; cancel_pedido: string | null;
};
type Repasse = {
    id: number; ponto_id: number; ponto: string; tipo: 'DEPOSITO' | 'PIX' | 'SEDE'; valor: number; valor_conferido: number | null; informado_em: string;
    competencia: string; situacao: string; tem_foto: boolean; conta: string | null; motivo: string | null; conferido_por: string | null;
};
type PontoResumo = {
    ponto: { id: number; nome: string; cidade: string; responsavel: string }; competencia: string; com_ponto: number; ultimo_repasse: string | null;
    falta_repassar: number; quantidade: number; ligado: boolean; avisos: string[];
};
type Painel = { pontos: PontoResumo[]; recebimentos: Receb[]; repasses: Repasse[]; recentes: Receb[]; avisos: string[]; gestao: boolean; config: boolean };
type AcertoDet = Acerto & { ponto: { id: number; nome: string }; fechado_em: string | null; recebimentos: Receb[]; repasses: Repasse[]; historico: { competencia: string; situacao: string; saldo_final: number }[]; gestao: boolean };
type PontoCfg = { id: number; nome: string; cidade: string; ativo: boolean; limite_saldo: number | null; limite_dias: number | null; ajudas: { id: number; nome: string; valor: number; ativo: boolean }[] };
type Aba = 'conferir' | 'repasses' | 'acerto' | 'cadastro';

const quando = (dt?: string | null) => (dt ? `${dataBR(dt)} ${dt.slice(11, 16)}` : '');
const mesBR = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;
const urlFoto = (tipo: 'receb' | 'repasse', id: number) => `${URL_P}?action=foto&tipo=${tipo}&id=${id}`;
const TIPO = { DEPOSITO: 'Depósito', PIX: 'Pix para o PAI', SEDE: 'Entrega na sede' } as const;
const SIT: Record<string, [string, string]> = {
    INFORMADA: ['Para conferir', S_AVISO],
    CONFERIDA: ['Aguardando baixa na Unymos', S_AB],
    BAIXADA: ['Baixada', S_OK],
    RECUSADA: ['Recusada', S_RUIM],
    CANCELADA: ['Cancelada', S_RUIM],
    PIX_PAGO: ['Pix pago', S_OK],
    PIX_PEND: ['Pix aguardando', S_AVISO],
};
const TH = 'px-3 py-2.5 text-left text-[12px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478] dark:text-[#AEB9CF] whitespace-nowrap';
const TITULO_SEC = 'text-[13px] font-extrabold uppercase tracking-[0.08em] text-[#5B6478] dark:text-[#AEB9CF]';
const TD = 'px-3 py-2.5 text-[14px] align-top border-t border-[#EEF2F7] dark:border-white/[0.06]';

/* ============================== página ============================== */

export function TelaPontos() {
    const [d, setD] = useState<Painel | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const [aba, setAba] = useState<Aba>('conferir');
    const [filtro, setFiltro] = useState<number | 0>(0);
    const { avisar, aviso } = useAviso();

    const carregar = useCallback(async () => {
        try {
            const j = await api(URL_P, 'painel');
            setD(j.dados);
            setErro(null);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível carregar a conciliação.');
            if (m) setErro(m);
        }
    }, []);
    const verificar = useCallback(async (silencioso: boolean) => {
        try {
            const j = await api(URL_P, 'verificar', { limite: 6 });
            if (j.dados.baixadas || j.dados.divergentes) await carregar();
            if (!silencioso || j.dados.baixadas) avisar(j.dados.baixadas ? j.msg : 'Unymos conferida: nenhuma baixa nova.');
        } catch (e: any) {
            if (!silencioso) {
                const m = mensagemErro(e, 'Não foi possível consultar a Unymos.');
                if (m) avisar(m);
            }
        }
    }, [carregar, avisar]);
    useEffect(() => {
        void carregar().then(() => verificar(true));
    }, [carregar, verificar]);

    const acao = async (nome: string, corpo: Record<string, unknown>) => {
        try {
            const j = await api(URL_P, nome, corpo);
            avisar(j.msg);
            await carregar();
            return true;
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível concluir.');
            if (m) avisar(m);
            return false;
        }
    };

    const nConferir = d ? d.recebimentos.filter((r) => r.situacao === 'INFORMADA').length : 0;
    const nBaixar = d ? d.recebimentos.filter((r) => r.situacao === 'CONFERIDA').length : 0;

    const abas: [Aba, string, number][] = [
        ['conferir', 'Recebimentos', nConferir + nBaixar],
        ['repasses', 'Repasses', d?.repasses.length ?? 0],
        ['acerto', 'Acerto do mês', 0],
        ['cadastro', 'Ajudas de custo e limites', 0],
    ];

    return (
        <div className="min-h-[100dvh] bg-[#F6F8FB] pb-[calc(6rem+env(safe-area-inset-bottom))] text-[#313C55] [contain:inline-size] dark:bg-[#161C2A] dark:text-white lg:pb-12">
            <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
                <TopoPagina
                    Icone={IconBuildingStore}
                    titulo="Conciliação dos pontos"
                    acoes={
                        <>
                            {d?.gestao ? (
                                <Link href="/ponto" className={BTN_SEC}>
                                    <IconDeviceMobile size={18} /> Ver a tela do ponto
                                </Link>
                            ) : null}
                            <button type="button" className={BTN_SEC} onClick={() => void verificar(false)}>
                                <IconRefresh size={18} /> Verificar baixas na Unymos
                            </button>
                        </>
                    }
                />
                {erro ? <div className={ERRO}>{erro}</div> : null}
                {d?.avisos.length ? (
                    <div className={`${NOTA} bg-[#FCF3CC] dark:bg-[#F2CB3F]/15`}>
                        <span>
                            <b>Atenção:</b> {d.avisos.join(' · ')}
                        </span>
                    </div>
                ) : null}

                {d ? (
                    <div className={GRADE_CARTOES}>
                        {/* 09/12/2026: cartões no padrão das páginas (Tesouraria); o primeiro é o que falta fazer */}
                        <button
                            type="button"
                            onClick={() => setAba('conferir')}
                            className="flex min-w-0 flex-col gap-1 rounded-[18px] border border-[#313C55] bg-[#313C55] p-4 text-left text-white dark:border-[#3D6A99] dark:bg-[#3D6A99] lg:px-5 lg:py-[18px]"
                        >
                            <span className="text-[12px] font-extrabold uppercase tracking-[0.08em] text-[#D6DCE8]">Para fazer</span>
                            <span className="text-[21px] font-extrabold leading-tight tabular-nums sm:text-[26px]">{nConferir + nBaixar + d.repasses.length}</span>
                            <span className="text-[12.5px] text-[#D6DCE8]">
                                {nConferir} para conferir · {nBaixar} para baixar · {d.repasses.length} repasse(s)
                            </span>
                        </button>
                        {d.pontos.map((p) => (
                            <div
                                key={p.ponto.id}
                                className={`flex min-w-0 flex-col gap-1 rounded-[18px] border border-[#E3E8F0] bg-white p-4 dark:border-white/[0.12] dark:bg-[#232B3F] lg:px-5 lg:py-[18px] ${
                                    p.avisos.length || !p.ligado ? 'shadow-[inset_5px_0_0_#F2CB3F]' : ''
                                }`}
                            >
                                <span className="truncate text-[12px] font-extrabold uppercase tracking-[0.08em] text-[#5B6478] dark:text-[#AEB9CF]" title={`${p.ponto.nome} · ${p.ponto.cidade}`}>
                                    {p.ponto.nome.replace(/^caixa\s+/i, '')} · {p.ponto.cidade}
                                </span>
                                <span className="text-[21px] font-extrabold leading-tight tabular-nums sm:text-[26px]">{brl(p.com_ponto)}</span>
                                <span className={SUB}>
                                    com o ponto · {p.quantidade} parcela(s) em {mesBR(p.competencia)}
                                </span>
                                <span className={SUB}>
                                    Falta repassar {brl(p.falta_repassar)} · último repasse {p.ultimo_repasse ? dataBR(p.ultimo_repasse) : 'nenhum'}
                                </span>
                                {!p.ligado ? <span className="text-[12.5px] font-bold text-[#B42318] dark:text-[#FF9C92]">Sem login ligado (Configurações › Pontos)</span> : null}
                                {p.avisos.map((a) => (
                                    <span key={a} className="text-[12.5px] font-bold text-[#7A5D00] dark:text-[#F2CB3F]">
                                        {a}
                                    </span>
                                ))}
                            </div>
                        ))}
                    </div>
                ) : null}

                <div className="flex flex-wrap gap-2" role="tablist">
                    {abas.map(([k, t, n]) => (
                        <button key={k} type="button" role="tab" aria-selected={aba === k} className={PILULA(aba === k)} onClick={() => setAba(k)}>
                            {t}
                            {n ? <span className={`ml-2 rounded-full px-1.5 text-[12px] ${aba === k ? 'bg-white/20' : 'bg-[#FCF3CC] text-[#7A5D00]'}`}>{n}</span> : null}
                        </button>
                    ))}
                </div>
                {d && (aba === 'conferir' || aba === 'repasses') ? (
                    <label className="w-full sm:w-64">
                        <span className="sr-only">Ponto</span>
                        <select className={CAMPO_P} value={filtro} onChange={(e) => setFiltro(Number(e.target.value))}>
                            <option value={0}>Todos os pontos</option>
                            {d.pontos.map((p) => (
                                <option key={p.ponto.id} value={p.ponto.id}>
                                    {p.ponto.nome}
                                </option>
                            ))}
                        </select>
                    </label>
                ) : null}

                {d && aba === 'conferir' ? <AbaConferir d={d} filtro={filtro} acao={acao} /> : null}
                {d && aba === 'repasses' ? <AbaRepasses d={d} filtro={filtro} acao={acao} /> : null}
                {d && aba === 'acerto' ? <AbaAcerto pontos={d.pontos} avisar={avisar} recarregarPainel={carregar} /> : null}
                {d && aba === 'cadastro' ? <AbaCadastro avisar={avisar} /> : null}
                {aviso}
            </div>
        </div>
    );
}

/* ============================== recebimentos ============================== */

function AbaConferir({ d, filtro, acao }: { d: Painel; filtro: number; acao: (n: string, c: Record<string, unknown>) => Promise<boolean> }) {
    const [sel, setSel] = useState<Record<number, boolean>>({});
    const lista = useMemo(() => d.recebimentos.filter((r) => !filtro || r.ponto_id === filtro).sort((a, b) => a.recebido_em.localeCompare(b.recebido_em)), [d, filtro]);
    const recentes = useMemo(() => d.recentes.filter((r) => !filtro || r.ponto_id === filtro), [d, filtro]);
    const ids = lista.filter((r) => sel[r.id]).map((r) => r.id);
    const lote = async (nome: string, extra: Record<string, unknown> = {}) => {
        if (await acao(nome, { ids, ...extra })) setSel({});
    };
    return (
        <>
            <div className={NOTA}>
                <span>
                    Abra a foto e confira contrato, parcela, valor e carimbo. Depois dê a baixa na Unymos com a <b>data do recebimento no ponto</b> e marque como baixado. Se a
                    Unymos já mostrar a parcela paga, a baixa aparece aqui sozinha.
                </span>
            </div>
            <div className="flex flex-wrap gap-2">
                <button type="button" className={BTN_PEQ_PRI} disabled={!ids.length} onClick={() => void lote('conferir')}>
                    <IconCheck size={16} /> Conferir selecionados
                </button>
                <button type="button" className={BTN_PEQ} disabled={!ids.length} onClick={() => void lote('baixado')}>
                    Marcar selecionados como baixados na Unymos
                </button>
            </div>
            <div className={`${CARTAO} overflow-x-auto`}>
                <table className="w-full border-collapse">
                    <thead>
                        <tr>
                            <th className={TH}>
                                <input
                                    type="checkbox"
                                    aria-label="Selecionar todos"
                                    checked={!!lista.length && lista.every((r) => sel[r.id])}
                                    onChange={(e) => setSel(e.target.checked ? Object.fromEntries(lista.map((r) => [r.id, true])) : {})}
                                />
                            </th>
                            <th className={TH}>Recebido</th>
                            <th className={TH}>Ponto</th>
                            <th className={TH}>Contrato</th>
                            <th className={TH}>Parcelas</th>
                            <th className={`${TH} text-right`}>Valor</th>
                            <th className={TH}>Situação</th>
                            <th className={TH}>Foto</th>
                            <th className={TH} />
                        </tr>
                    </thead>
                    <tbody>
                        {lista.length === 0 ? (
                            <tr>
                                <td className={TD} colSpan={9}>
                                    Nada para conferir.
                                </td>
                            </tr>
                        ) : null}
                        {lista.map((r) => {
                            const [txt, cls] = SIT[r.situacao] ?? [r.situacao, S_AB];
                            const velho = r.situacao === 'INFORMADA' && Date.now() - new Date(r.recebido_em.replace(' ', 'T')).getTime() > 86400000;
                            return (
                                <tr key={r.id}>
                                    <td className={TD}>
                                        <input type="checkbox" aria-label="Selecionar" checked={!!sel[r.id]} onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })} />
                                    </td>
                                    <td className={`${TD} whitespace-nowrap ${velho ? 'font-bold text-[#B42318]' : ''}`}>{quando(r.recebido_em)}</td>
                                    <td className={TD}>{r.ponto}</td>
                                    <td className={TD}>
                                        <b>{r.contrato}</b>
                                        <div className={SUB}>{r.titular}</div>
                                    </td>
                                    <td className={TD}>{r.parcelas.map((p) => `${dataBR(p.vencimento)} (${brl(p.valor)})`).join(', ')}</td>
                                    <td className={`${TD} text-right font-extrabold`}>{brl(r.valor)}</td>
                                    <td className={TD}>
                                        <span className={`${SELO} ${cls}`}>{txt}</span>
                                        {r.divergente ? <div className="text-[12.5px] font-bold text-[#B42318]">Marcada baixada, mas a Unymos ainda mostra em aberto</div> : null}
                                        {r.conferido_por ? <div className={SUB}>Conferida por {r.conferido_por}</div> : null}
                                        {r.cancel_pedido ? <div className="text-[12.5px] font-bold text-[#7A5D00]">Ponto pediu cancelamento: {r.cancel_pedido}</div> : null}
                                    </td>
                                    <td className={TD}>
                                        {r.tem_foto ? (
                                            <a href={urlFoto('receb', r.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-[#00739E] underline">
                                                <IconPhoto size={16} /> Ver
                                            </a>
                                        ) : (
                                            '—'
                                        )}
                                    </td>
                                    <td className={`${TD} whitespace-nowrap`}>
                                        <div className="flex flex-wrap gap-1.5">
                                            {r.cancel_pedido ? (
                                                <>
                                                    <button type="button" className={BTN_PEQ} onClick={() => void acao('cancelamento_decidir', { id: r.id, aprovar: true })}>
                                                        Aprovar cancelamento
                                                    </button>
                                                    <button type="button" className={BTN_PEQ} onClick={() => void acao('cancelamento_decidir', { id: r.id, aprovar: false })}>
                                                        Negar
                                                    </button>
                                                </>
                                            ) : r.situacao === 'INFORMADA' ? (
                                                <button type="button" className={BTN_PEQ_PRI} onClick={() => void acao('conferir', { ids: [r.id] })}>
                                                    Conferir
                                                </button>
                                            ) : r.situacao === 'CONFERIDA' ? (
                                                <button type="button" className={BTN_PEQ_PRI} onClick={() => void acao('baixado', { ids: [r.id] })}>
                                                    Baixado
                                                </button>
                                            ) : null}
                                            <button
                                                type="button"
                                                className={BTN_PEQ}
                                                onClick={() => {
                                                    const motivo = window.prompt(r.situacao === 'BAIXADA' ? 'Motivo da recusa (estorne também a baixa na Unymos):' : 'Motivo da recusa:');
                                                    if (motivo?.trim()) void acao('recusar', { id: r.id, motivo });
                                                }}
                                            >
                                                <IconX size={15} /> Recusar
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <div className={`${TITULO_SEC} mt-2`}>Últimos 15 dias (baixados, Pix pagos, recusados e cancelados)</div>
            <div className={`${CARTAO} overflow-x-auto`}>
                <table className="w-full border-collapse">
                    <thead>
                        <tr>
                            <th className={TH}>Recebido</th>
                            <th className={TH}>Ponto</th>
                            <th className={TH}>Contrato</th>
                            <th className={TH}>Forma</th>
                            <th className={`${TH} text-right`}>Valor</th>
                            <th className={TH}>Situação</th>
                        </tr>
                    </thead>
                    <tbody>
                        {recentes.map((r) => {
                            const [txt, cls] = SIT[r.situacao] ?? [r.situacao, S_AB];
                            return (
                                <tr key={r.id}>
                                    <td className={`${TD} whitespace-nowrap`}>{quando(r.recebido_em)}</td>
                                    <td className={TD}>{r.ponto}</td>
                                    <td className={TD}>
                                        <b>{r.contrato}</b> <span className={SUB}>{r.titular}</span>
                                    </td>
                                    <td className={TD}>{r.forma === 'PIX' ? 'Pix PAI' : 'Dinheiro'}</td>
                                    <td className={`${TD} text-right font-bold`}>{brl(r.valor)}</td>
                                    <td className={TD}>
                                        <span className={`${SELO} ${cls}`}>{txt}</span>
                                        {r.baixado_por || r.baixa_auto ? <span className={`${SUB} ml-2`}>{r.baixa_auto ? 'vista na Unymos' : `por ${r.baixado_por}`}</span> : null}
                                        {r.motivo ? <div className={SUB}>{r.motivo}</div> : null}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </>
    );
}

/* ============================== repasses ============================== */

function AbaRepasses({ d, filtro, acao }: { d: Painel; filtro: number; acao: (n: string, c: Record<string, unknown>) => Promise<boolean> }) {
    const [contas, setContas] = useState<{ id: number; nome: string; tipo: string }[]>([]);
    const [ed, setEd] = useState<Record<number, { conta: string; valor: string }>>({});
    useEffect(() => {
        api(URL_P, 'contas')
            .then((j) => setContas(j.dados))
            .catch(() => setContas([]));
    }, []);
    const lista = d.repasses.filter((r) => !filtro || r.ponto_id === filtro);
    return (
        <>
            <div className={NOTA}>Depósito e Pix: ache o valor no extrato da conta e confirme com o valor encontrado. Entrega na sede: confirme quando o dinheiro estiver no caixa.</div>
            <div className={`${CARTAO} overflow-x-auto`}>
                <table className="w-full border-collapse">
                    <thead>
                        <tr>
                            <th className={TH}>Informado</th>
                            <th className={TH}>Ponto</th>
                            <th className={TH}>Como</th>
                            <th className={`${TH} text-right`}>Valor</th>
                            <th className={TH}>Comprovante</th>
                            <th className={TH}>Entrou em</th>
                            <th className={TH}>Valor achado</th>
                            <th className={TH} />
                        </tr>
                    </thead>
                    <tbody>
                        {lista.length === 0 ? (
                            <tr>
                                <td className={TD} colSpan={8}>
                                    Nenhum repasse para conferir.
                                </td>
                            </tr>
                        ) : null}
                        {lista.map((r) => {
                            const e = ed[r.id] ?? { conta: '', valor: String(r.valor).replace('.', ',') };
                            return (
                                <tr key={r.id}>
                                    <td className={`${TD} whitespace-nowrap`}>{quando(r.informado_em)}</td>
                                    <td className={TD}>{r.ponto}</td>
                                    <td className={TD}>{TIPO[r.tipo]}</td>
                                    <td className={`${TD} text-right font-extrabold`}>{brl(r.valor)}</td>
                                    <td className={TD}>
                                        {r.tem_foto ? (
                                            <a href={urlFoto('repasse', r.id)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-[#00739E] underline">
                                                <IconPhoto size={16} /> Ver
                                            </a>
                                        ) : (
                                            '—'
                                        )}
                                    </td>
                                    <td className={TD}>
                                        <select className={CAMPO_P} value={e.conta} onChange={(x) => setEd({ ...ed, [r.id]: { ...e, conta: x.target.value } })} aria-label="Conta">
                                            <option value="">{r.tipo === 'SEDE' ? 'Caixa da sede (opcional)' : 'Escolha a conta'}</option>
                                            {contas.map((c) => (
                                                <option key={c.id} value={c.id}>
                                                    {c.nome}
                                                </option>
                                            ))}
                                        </select>
                                    </td>
                                    <td className={TD}>
                                        <input className={`${CAMPO_P} w-28 text-right`} inputMode="decimal" value={e.valor} onChange={(x) => setEd({ ...ed, [r.id]: { ...e, valor: x.target.value } })} aria-label="Valor achado" />
                                    </td>
                                    <td className={`${TD} whitespace-nowrap`}>
                                        <div className="flex gap-1.5">
                                            <button type="button" className={BTN_PEQ_PRI} onClick={() => void acao('repasse_conferir', { id: r.id, conta_id: e.conta ? Number(e.conta) : null, valor: paraNumero(e.valor) })}>
                                                Confirmar
                                            </button>
                                            <button
                                                type="button"
                                                className={BTN_PEQ}
                                                onClick={() => {
                                                    const motivo = window.prompt('Motivo da recusa (ex.: não achei no extrato):');
                                                    if (motivo?.trim()) void acao('repasse_recusar', { id: r.id, motivo });
                                                }}
                                            >
                                                Recusar
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </>
    );
}

/* ============================== acerto ============================== */

function AbaAcerto({ pontos, avisar, recarregarPainel }: { pontos: PontoResumo[]; avisar: (m: string) => void; recarregarPainel: () => Promise<void> }) {
    const [pid, setPid] = useState<number>(pontos[0]?.ponto.id ?? 0);
    const [comp, setComp] = useState<string>(pontos[0]?.competencia ?? '');
    const [a, setA] = useState<AcertoDet | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const carregar = useCallback(async () => {
        if (!pid) return;
        try {
            const j = await api(URL_P, 'acerto', undefined, `&ponto_id=${pid}&comp=${comp}`);
            setA(j.dados);
            setErro(null);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível carregar o acerto.');
            if (m) setErro(m);
        }
    }, [pid, comp]);
    useEffect(() => {
        void carregar();
    }, [carregar]);
    const fazer = async (nome: string) => {
        try {
            const j = await api(URL_P, nome, { ponto_id: pid, comp: a?.competencia ?? comp });
            avisar(j.msg);
            await carregar();
            await recarregarPainel();
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível concluir.');
            if (m) avisar(m);
        }
    };
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end gap-2 print:hidden">
                <select className={`${CAMPO_P} sm:w-64`} value={pid} onChange={(e) => { setPid(Number(e.target.value)); setComp(''); }} aria-label="Ponto">
                    {pontos.map((p) => (
                        <option key={p.ponto.id} value={p.ponto.id}>
                            {p.ponto.nome} · {p.ponto.cidade}
                        </option>
                    ))}
                </select>
                <input type="month" className={`${CAMPO_P} sm:w-48`} value={a?.competencia ?? comp} onChange={(e) => setComp(e.target.value)} aria-label="Mês" />
                <button type="button" className={BTN_PEQ} onClick={() => window.print()}>
                    <IconPrinter size={16} /> Imprimir
                </button>
                {a && !a.fechado ? (
                    <button
                        type="button"
                        className={BTN_PEQ_PRI}
                        disabled={a.pendencias.length > 0}
                        title={a.pendencias.length ? `Falta: ${a.pendencias.join('; ')}` : undefined}
                        onClick={() => {
                            if (window.confirm(`Fechar o acerto de ${mesBR(a.competencia)} de ${a.ponto.nome}? ${a.falta_repassar > 0 ? `O ponto ainda deve ${brl(a.falta_repassar)}, que vai para o mês seguinte.` : a.falta_repassar < 0 ? `Crédito de ${brl(-a.falta_repassar)} para o ponto no mês seguinte.` : ''}`)) void fazer('acerto_fechar');
                        }}
                    >
                        <IconCheck size={16} /> Fechar acerto do mês
                    </button>
                ) : null}
                {a?.fechado && a.gestao ? (
                    <button type="button" className={BTN_PEQ} onClick={() => window.confirm('Reabrir este acerto?') && void fazer('acerto_reabrir')}>
                        Reabrir (Gestão)
                    </button>
                ) : null}
            </div>
            {erro ? <div className={ERRO}>{erro}</div> : null}
            {a ? (
                <>
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[20px] font-extrabold">
                            Acerto de {a.ponto.nome} · {mesBR(a.competencia)}
                        </h2>
                        <span className={`${SELO} ${a.fechado ? S_OK : S_AVISO}`}>{a.fechado ? `Fechado em ${dataBR(a.fechado_em)}` : 'Em aberto'}</span>
                    </div>
                    {a.pendencias.length && !a.fechado ? <div className={`${NOTA} bg-[#FCF3CC] print:hidden dark:bg-[#F2CB3F]/15`}><span>Para fechar, falta: {a.pendencias.join(' · ')}</span></div> : null}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
                        <QuadroAcerto a={a} />
                        <div className="flex flex-col gap-3">
                            <div className={`${CARTAO} overflow-x-auto`}>
                                <table className="w-full border-collapse">
                                    <thead>
                                        <tr>
                                            <th className={TH}>Recebido</th>
                                            <th className={TH}>Contrato</th>
                                            <th className={TH}>Parcelas</th>
                                            <th className={TH}>Forma</th>
                                            <th className={`${TH} text-right`}>Valor</th>
                                            <th className={TH}>Situação</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {a.recebimentos.map((r) => {
                                            const [txt, cls] = SIT[r.situacao] ?? [r.situacao, S_AB];
                                            return (
                                                <tr key={r.id}>
                                                    <td className={`${TD} whitespace-nowrap`}>{quando(r.recebido_em)}</td>
                                                    <td className={TD}>
                                                        <b>{r.contrato}</b> <span className={SUB}>{r.titular}</span>
                                                    </td>
                                                    <td className={TD}>{r.parcelas.length}</td>
                                                    <td className={TD}>{r.forma === 'PIX' ? 'Pix PAI' : 'Dinheiro'}</td>
                                                    <td className={`${TD} text-right font-bold`}>{brl(r.valor)}</td>
                                                    <td className={TD}>
                                                        <span className={`${SELO} ${cls}`}>{txt}</span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            {a.repasses.length ? (
                                <div className={`${CARTAO} overflow-x-auto`}>
                                    <table className="w-full border-collapse">
                                        <thead>
                                            <tr>
                                                <th className={TH}>Repasse</th>
                                                <th className={TH}>Como</th>
                                                <th className={`${TH} text-right`}>Valor</th>
                                                <th className={TH}>Situação</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {a.repasses.map((r) => (
                                                <tr key={r.id}>
                                                    <td className={`${TD} whitespace-nowrap`}>{quando(r.informado_em)}</td>
                                                    <td className={TD}>
                                                        {TIPO[r.tipo]}
                                                        {r.conta ? <span className={SUB}> · {r.conta}</span> : null}
                                                    </td>
                                                    <td className={`${TD} text-right font-bold`}>{brl(r.valor_conferido ?? r.valor)}</td>
                                                    <td className={TD}>
                                                        {r.situacao === 'CONFERIDO' ? 'Conferido' : r.situacao === 'PENDENTE' ? 'Aguardando' : 'Recusado'}
                                                        {r.motivo ? <div className={SUB}>{r.motivo}</div> : null}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : null}
                            {a.historico.length ? (
                                <div className={`${SUB} print:hidden`}>
                                    Acertos anteriores:{' '}
                                    {a.historico.map((h) => (
                                        <button key={h.competencia} type="button" className="mr-3 font-bold text-[#00739E] underline" onClick={() => setComp(h.competencia)}>
                                            {mesBR(h.competencia)} ({h.situacao === 'FECHADO' ? (h.saldo_final < 0 ? `crédito ${brl(-h.saldo_final)}` : `saldo ${brl(h.saldo_final)}`) : 'reaberto'})
                                        </button>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    </div>
                </>
            ) : null}
        </div>
    );
}

/* ============================== ajudas de custo e limites ============================== */

function AbaCadastro({ avisar }: { avisar: (m: string) => void }) {
    const [pontos, setPontos] = useState<PontoCfg[] | null>(null);
    const [pode, setPode] = useState(false);
    const [ed, setEd] = useState<Record<string, { nome: string; valor: string }>>({});
    const [lim, setLim] = useState<Record<number, { saldo: string; dias: string }>>({});
    const carregar = useCallback(async () => {
        try {
            const j = await api(URL_P, 'config');
            setPontos(j.dados.pontos);
            setPode(j.dados.pode);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível carregar.');
            if (m) avisar(m);
        }
    }, [avisar]);
    useEffect(() => {
        void carregar();
    }, [carregar]);
    const salvar = async (nome: string, corpo: Record<string, unknown>) => {
        try {
            const j = await api(URL_P, nome, corpo);
            avisar(j.msg);
            await carregar();
            return true;
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível salvar.');
            if (m) avisar(m);
            return false;
        }
    };
    if (!pontos) return null;
    return (
        <>
            <LancamentoFinanceiro avisar={avisar} />
            <div className={NOTA}>
                <span>
                    As ajudas de custo são valores fixos por mês, além da comissão, descontados em todo acerto. Mudanças valem para os acertos ainda não fechados. O login de cada ponto e a
                    comissão ficam em Financeiro › Configurações › Pontos de recebimento.
                </span>
            </div>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {pontos
                    .filter((p) => p.ativo)
                    .map((p) => {
                        const nv = ed[`n${p.id}`] ?? { nome: '', valor: '' };
                        const l = lim[p.id] ?? { saldo: p.limite_saldo !== null ? String(p.limite_saldo).replace('.', ',') : '', dias: p.limite_dias !== null ? String(p.limite_dias) : '' };
                        return (
                            <div key={p.id} className={`${CARTAO} flex flex-col gap-3 p-4`}>
                                <h2 className="text-[18px] font-extrabold">
                                    {p.nome} · {p.cidade}
                                </h2>
                                <div className="text-[13px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478]">Ajudas de custo do mês</div>
                                {p.ajudas.filter((x) => x.ativo).length === 0 ? <div className={SUB}>Nenhuma.</div> : null}
                                {p.ajudas
                                    .filter((x) => x.ativo)
                                    .map((x) => {
                                        const e = ed[x.id] ?? { nome: x.nome, valor: String(x.valor).replace('.', ',') };
                                        const mudou = !!ed[x.id];
                                        return (
                                            <div key={x.id} className="flex flex-wrap items-center gap-2">
                                                <input className={`${CAMPO_P} min-w-0 flex-1`} disabled={!pode} value={e.nome} onChange={(v) => setEd({ ...ed, [x.id]: { ...e, nome: v.target.value } })} aria-label="Nome" />
                                                <input className={`${CAMPO_P} w-28 text-right`} disabled={!pode} inputMode="decimal" value={e.valor} onChange={(v) => setEd({ ...ed, [x.id]: { ...e, valor: v.target.value } })} aria-label="Valor por mês" />
                                                {pode ? (
                                                    <>
                                                        <button type="button" className={mudou ? BTN_PEQ_PRI : BTN_PEQ} disabled={!mudou} onClick={async () => { if (await salvar('ajuda_salvar', { id: x.id, nome: e.nome, valor: e.valor, ativo: true })) { const c = { ...ed }; delete c[x.id]; setEd(c); } }}>
                                                            Salvar
                                                        </button>
                                                        <button type="button" className={BTN_PEQ} onClick={() => window.confirm(`Retirar "${x.nome}"?`) && void salvar('ajuda_salvar', { id: x.id, nome: x.nome, valor: x.valor, ativo: false })}>
                                                            Retirar
                                                        </button>
                                                    </>
                                                ) : null}
                                            </div>
                                        );
                                    })}
                                {pode ? (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <input className={`${CAMPO_P} min-w-0 flex-1`} placeholder="Nova ajuda (ex.: Passagem)" value={nv.nome} onChange={(v) => setEd({ ...ed, [`n${p.id}`]: { ...nv, nome: v.target.value } })} />
                                        <input className={`${CAMPO_P} w-28 text-right`} placeholder="R$ por mês" inputMode="decimal" value={nv.valor} onChange={(v) => setEd({ ...ed, [`n${p.id}`]: { ...nv, valor: v.target.value } })} />
                                        <button type="button" className={BTN_PEQ_PRI} onClick={async () => { if (await salvar('ajuda_salvar', { ponto_id: p.id, nome: nv.nome, valor: nv.valor })) { const c = { ...ed }; delete c[`n${p.id}`]; setEd(c); } }}>
                                            <IconPlus size={16} /> Incluir
                                        </button>
                                    </div>
                                ) : null}
                                <div className="mt-1 text-[13px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478]">Avisos</div>
                                <div className="flex flex-wrap items-center gap-2 text-[14px]">
                                    Avisar quando tiver mais de
                                    <input className={`${CAMPO_P} w-28 text-right`} disabled={!pode} inputMode="decimal" placeholder="R$" value={l.saldo} onChange={(v) => setLim({ ...lim, [p.id]: { ...l, saldo: v.target.value } })} aria-label="Limite de dinheiro com o ponto" />
                                    com o ponto, ou ficar mais de
                                    <input className={`${CAMPO_P} w-20 text-right`} disabled={!pode} inputMode="numeric" placeholder="dias" value={l.dias} onChange={(v) => setLim({ ...lim, [p.id]: { ...l, dias: v.target.value } })} aria-label="Dias sem repasse" />
                                    dias sem repasse.
                                    {pode ? (
                                        <button type="button" className={lim[p.id] ? BTN_PEQ_PRI : BTN_PEQ} disabled={!lim[p.id]} onClick={async () => { if (await salvar('limites', { ponto_id: p.id, limite_saldo: l.saldo, limite_dias: l.dias })) { const c = { ...lim }; delete c[p.id]; setLim(c); } }}>
                                            Salvar
                                        </button>
                                    ) : null}
                                </div>
                            </div>
                        );
                    })}
            </div>
        </>
    );
}

/* ============================== lançamento no financeiro (09/12/2026) ============================== */

type FinCfg = { cfg: { ligado: boolean; natureza_comissao: number | null; natureza_ajuda: number | null; area_id: number | null; tesouraria: boolean; natureza_mensalidade: number | null }; naturezas: { id: number; nome: string }[]; areas: { id: number; nome: string }[]; pode: boolean };

/** Comissão e ajudas no Contas a Pagar ao fechar o acerto. Desligado enquanto o lançamento continua na Unymos. */
function LancamentoFinanceiro({ avisar }: { avisar: (m: string) => void }) {
    const [d, setD] = useState<FinCfg | null>(null);
    const [f, setF] = useState<FinCfg['cfg'] | null>(null);
    useEffect(() => {
        api(URL_P, 'fin_cfg')
            .then((j) => {
                setD(j.dados);
                setF(j.dados.cfg);
            })
            .catch(() => setD(null));
    }, []);
    if (!d || !f) return null;
    const sel = (v: number | null, k: keyof FinCfg['cfg'], lista: { id: number; nome: string }[], rotulo: string) => (
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-[13px] font-bold text-[#5B6478]">
            {rotulo}
            <select className={CAMPO_P} disabled={!d.pode} value={v ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Escolha</option>
                {lista.map((x) => (
                    <option key={x.id} value={x.id}>
                        {x.nome}
                    </option>
                ))}
            </select>
        </label>
    );
    return (
        <div className={`${CARTAO} flex flex-col gap-3 p-4`}>
            <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[17px] font-extrabold">Lançamento no financeiro do Conecta</h2>
                <span className={`${SELO} ${f.ligado ? S_OK : S_AVISO}`}>{f.ligado ? 'Comissão e ajudas: ligado' : 'Comissão e ajudas: desligado (seguem na Unymos)'}</span>
                <span className={`${SELO} ${f.tesouraria ? S_OK : S_AVISO}`}>{f.tesouraria ? 'Tesouraria: ligada' : 'Tesouraria: desligada'}</span>
            </div>
            <div className={SUB}>
                Ligado, cada acerto fechado gera no Contas a Pagar um título já pago para a comissão e um para cada ajuda de custo, na competência do acerto, saindo do caixa do
                ponto. Com a Tesouraria ligada, cada recebimento em dinheiro baixado entra no caixa do ponto (título a receber já pago) e cada repasse conferido vira
                transferência do caixa do ponto para a conta escolhida. Ligar só na virada, para não contar duas vezes na DRE e no caixa.
            </div>
            <div className="flex flex-wrap gap-3">
                {sel(f.natureza_comissao, 'natureza_comissao', d.naturezas, 'Natureza da comissão')}
                {sel(f.natureza_ajuda, 'natureza_ajuda', d.naturezas, 'Natureza das ajudas de custo')}
                {sel(f.area_id, 'area_id', d.areas, 'Área')}
                {sel(f.natureza_mensalidade, 'natureza_mensalidade', d.naturezas, 'Natureza da mensalidade (Tesouraria)')}
            </div>
            {d.pode ? (
                <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-[14px] font-bold">
                        <input type="checkbox" checked={f.ligado} onChange={(e) => setF({ ...f, ligado: e.target.checked })} /> Lançar no financeiro ao fechar o acerto
                    </label>
                    <label className="flex items-center gap-2 text-[14px] font-bold">
                        <input type="checkbox" checked={f.tesouraria} onChange={(e) => setF({ ...f, tesouraria: e.target.checked })} /> Lançar recebimentos e repasses na Tesouraria
                    </label>
                    <button
                        type="button"
                        className={BTN_PEQ_PRI}
                        onClick={async () => {
                            try {
                                const j = await api(URL_P, 'fin_cfg_salvar', f);
                                avisar(j.msg);
                            } catch (e: any) {
                                const m = mensagemErro(e, 'Não foi possível salvar.');
                                if (m) avisar(m);
                            }
                        }}
                    >
                        Salvar
                    </button>
                </div>
            ) : (
                <div className={SUB}>Só a Gestão muda esta configuração.</div>
            )}
        </div>
    );
}
