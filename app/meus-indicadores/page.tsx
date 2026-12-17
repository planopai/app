'use client';

/**
 * Meus indicadores (/meus-indicadores) — módulo Indicadores — 15/12/2026.
 *
 * Cada colaborador vê só os próprios dados, em abas: Nota, Atendimentos (a tanatopraxia vê Procedimentos),
 * Veículos e Pendências. O mês é escolhido (o atual em andamento e os anteriores). Só a nota, sem valores em R$,
 * sem ranking (cada pilar diz se está acima, na média ou abaixo da equipe), sem comentários das famílias e sem
 * contestação. Back-end: meus_indicadores_01.php (novo). Prévia aprovada: canvas "Meus indicadores (prévia)".
 * 16/12/2026: aba Vendas (quem tem meta): venda acumulada do mês numa barra com as marcas da meta e das faixas,
 * o fator de vendas, quanto falta para a próxima faixa e as OS do mês (coroa do site ou da Aurora não conta).
 * Sem valor de prêmio.
 */

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { IconAlertTriangle, IconBell, IconCar, IconChecklist, IconChevronRight, IconRefresh, IconTargetArrow } from '@tabler/icons-react';
import { TopoPagina } from '@/components/shell/ModuloHub';

type Comparacao = 'acima' | 'na_media' | 'abaixo' | null;
type Pilar = { id: string; peso: number; valor: number | null; nao_aplica: boolean; comparacao: Comparacao; base: string; itens: { id: string; nome: string; valor: number | null; base: string }[] };
type Pendencia = { tipo: string; titulo: string; detalhe?: string; atendimento_id: number; falecido: string | null; quando: string; link: string; cor: 'amarelo' | 'azul' };
type Aviso = { tipo: string; titulo: string; texto: string; quando: string; novo: boolean };
type Excesso = { dh: string; vel: number; placa: string; local: string };
type Dados = {
    sem_cadastro?: boolean;
    competencia: string;
    meses: { competencia: string; nome: string; em_andamento: boolean }[];
    em_andamento: boolean;
    teste: boolean;
    nome: string;
    pendencias: Pendencia[];
    avisos: Aviso[];
    nota_minima: number;
    avaliado_no_mes: boolean;
    funcao?: 'agente' | 'tanato';
    avaliado?: boolean;
    nota?: number | null;
    nota_calculada?: number | null;
    teto?: number;
    pilares?: Pilar[];
    gestor?: { nome: string; nota: number | null }[] | null;
    faltas?: number | null;
    ocorrencias?: number | null;
    familias?: { tipos: Record<string, { avaliacoes: number; nota: number }> } | null;
    min_familias?: number;
    atendimentos?: { id: number; falecido: string | null; quando?: string | null; etapas?: number; de_uma_vez?: number; familia?: number | null }[];
    tanato?: {
        procedimentos: number;
        com_insumos: number;
        com_ficha: number;
        familia_preparacao: number | null;
        conferencias: { total: number; ok: number } | null;
        insumos_media: { produto: string; media: number; equipe: number | null }[];
    } | null;
    vendas?: {
        aplica: boolean;
        venda: number;
        meta: number;
        fator: number | null;
        calculado: number | null;
        faixa: string | null;
        proxima: { valor: number; fator: number; falta: number; rotulo: string } | null;
        adaptacao: string | null;
        marcas: { valor: number; fator: number; rotulo: string }[];
        piso: number;
        teto: number;
        vale_premio: boolean;
        os: { numero_os: string; data: string; tipo: string; valor: number; nao_conta: string | null }[];
    } | null;
    veiculos?: {
        nota: number | null;
        excessos: Excesso[];
        sem_cartao: { ini: string; fim: string; placa: string; atendimento_id: number; etapa: string }[];
        km: number;
        etapas: { sid: number; etapa: string; ini: string; km: number; falecido: string | null }[];
        cartao_ligado: boolean;
        vel: number;
    };
};
type Aba = 'nota' | 'vendas' | 'atendimentos' | 'veiculos' | 'pendencias';

const URL_API = 'https://api.planoassistencialintegrado.com.br/meus_indicadores_01.php';
const NOME_PILAR: Record<string, string> = { familias: 'Famílias', gestor: 'Gestão', app: 'Aplicativo', veiculos: 'Veículos' };
const COR_PILAR: Record<string, string> = { familias: '#B3CE52', gestor: '#3D6A99', app: '#B3CE52', veiculos: '#F2CB3F' };

class SessaoExpirada extends Error {}

async function buscar(comp?: string): Promise<Dados> {
    const r = await fetch(`${URL_API}?action=painel${comp ? `&competencia=${comp}` : ''}&_=${Date.now()}`, { cache: 'no-store', credentials: 'include' });
    if (r.status === 401) throw new SessaoExpirada('Sessão expirada.');
    const txt = (await r.text()).replace(/^﻿/, '').trim();
    let j: any = null;
    try {
        j = JSON.parse(txt);
    } catch {
        /* segue */
    }
    if (j?.need_login) throw new SessaoExpirada('Sessão expirada.');
    if (!j) throw new Error('O servidor não respondeu como esperado. Tente de novo.');
    if (j.erro) throw new Error(j.msg || 'Não foi possível carregar.');
    return j.dados as Dados;
}

const nota1 = (v?: number | null) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const nota0 = (v?: number | null) => (v === null || v === undefined ? '—' : Math.round(Number(v)).toLocaleString('pt-BR'));
const dataHora = (s?: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)} às ${s.slice(11, 13)}h${s.slice(14, 16)}` : '');
const dia = (s?: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '');
const maiusc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const brl = (v?: number | null) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const fat = (v?: number | null) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const CARTAO = 'rounded-2xl border border-[#E3E8F0] bg-white p-4 shadow-sm dark:border-white/[0.12] dark:bg-[#232B3F] sm:p-5';
const SUB = 'text-[13px] leading-snug text-[#5B6478] dark:text-[#AEB9CF]';
const H2 = 'text-[17px] font-extrabold';
const SELO = 'inline-flex items-center rounded-full px-2.5 py-1 text-[12.5px] font-extrabold';
const S_AMARELO = 'bg-[#FCF3CC] text-[#6B5300] dark:bg-[#F2CB3F]/15 dark:text-[#F2CB3F]';
const S_VERDE = 'bg-[#EEF5D6] text-[#3F5A0A] dark:bg-[#B3CE52]/15 dark:text-[#CFE38A]';
const S_AZUL = 'bg-[#E9EFF6] text-[#2E5277] dark:bg-[#3D6A99]/25 dark:text-[#C9D8EA]';
const S_CINZA = 'bg-[#F1F4F8] text-[#5B6478] dark:bg-white/[0.08] dark:text-[#AEB9CF]';
const NUM = 'rounded-xl bg-[#F6F8FB] p-3 dark:bg-[#1C2334]';

function textoComparacao(c: Comparacao): string {
    return c === 'acima' ? 'Acima da média da equipe' : c === 'abaixo' ? 'Abaixo da média da equipe' : c === 'na_media' ? 'Na média da equipe' : '';
}

function Barra({ valor, cor }: { valor: number | null; cor: string }) {
    return (
        <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2F7] dark:bg-white/[0.08]" aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, valor ?? 0))}%`, background: cor }} />
        </div>
    );
}

function Numero({ valor, rotulo }: { valor: React.ReactNode; rotulo: string }) {
    return (
        <div className={NUM}>
            <div className="text-[24px] font-extrabold leading-tight tabular-nums">{valor}</div>
            <div className={SUB}>{rotulo}</div>
        </div>
    );
}

export default function MeusIndicadoresPage() {
    const [comp, setComp] = useState<string>('');
    const [aba, setAba] = useState<Aba>('nota');
    const [dados, setDados] = useState<Dados | null>(null);
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState<string | null>(null);

    const carregar = useCallback(async (c: string) => {
        setCarregando(true);
        setErro(null);
        try {
            const d = await buscar(c || undefined);
            setDados(d);
            if (!c && d.competencia) setComp(d.competencia);
        } catch (e: any) {
            if (e instanceof SessaoExpirada) {
                window.location.href = '/login';
                return;
            }
            setErro(e?.message || 'Não foi possível carregar os seus indicadores.');
        } finally {
            setCarregando(false);
        }
    }, []);

    useEffect(() => {
        void carregar(comp);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [comp]);

    const tanato = dados?.funcao === 'tanato';
    const abas: [Aba, string][] = [
        ['nota', 'Nota'],
        ...(dados?.vendas ? ([['vendas', 'Vendas']] as [Aba, string][]) : []),
        ['atendimentos', tanato ? 'Procedimentos' : 'Atendimentos'],
        ['veiculos', 'Veículos'],
        ['pendencias', 'Pendências'],
    ];

    return (
        <div className="min-h-[100dvh] bg-[#F6F8FB] pb-[calc(6rem+env(safe-area-inset-bottom))] text-[#313C55] [contain:inline-size] dark:bg-[#161C2A] dark:text-white lg:pb-12">
            <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 lg:py-8">
                <div className="mb-4">
                    <TopoPagina Icone={IconTargetArrow} titulo="Meus indicadores" />
                </div>

                {dados?.sem_cadastro ? (
                    <div className={`${CARTAO} text-[14px]`}>O seu login ainda não está ligado a um cadastro de colaborador. Fale com a Gestão.</div>
                ) : (
                    <>
                        <div className="mb-3 flex items-end gap-2">
                            <label className="min-w-0 flex-1">
                                <span className="mb-1.5 block text-[12px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478] dark:text-[#AEB9CF]">Mês</span>
                                <select
                                    value={comp}
                                    onChange={(e) => setComp(e.target.value)}
                                    className="h-12 w-full rounded-xl border-0 bg-white px-3.5 text-[16px] font-bold text-[#313C55] shadow-sm outline-none focus:ring-2 focus:ring-[#3D6A99]/30 dark:bg-[#1C2334] dark:text-white"
                                >
                                    {(dados?.meses || []).map((m) => (
                                        <option key={m.competencia} value={m.competencia}>
                                            {maiusc(m.nome)}
                                            {m.em_andamento ? ' · em andamento' : ''}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <button
                                type="button"
                                aria-label="Atualizar"
                                onClick={() => void carregar(comp)}
                                className="grid size-12 shrink-0 place-items-center rounded-xl bg-white text-[#313C55] shadow-sm hover:bg-[#EEF2F7] dark:bg-[#1C2334] dark:text-white"
                            >
                                <IconRefresh size={20} />
                            </button>
                        </div>

                        <div role="tablist" aria-label="Indicadores" className="mb-4 flex flex-wrap gap-2">
                            {abas.map(([k, r]) => (
                                <button
                                    key={k}
                                    type="button"
                                    role="tab"
                                    aria-selected={aba === k}
                                    onClick={() => setAba(k)}
                                    className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-extrabold ${aba === k ? 'bg-[#313C55] text-white dark:bg-[#F2CB3F] dark:text-[#313C55]' : 'border border-[#E3E8F0] bg-white text-[#313C55] dark:border-white/[0.12] dark:bg-[#232B3F] dark:text-white'}`}
                                >
                                    {r}
                                    {k === 'pendencias' && dados?.pendencias?.length ? <span className={`${SELO} ${S_AMARELO} px-2 py-0`}>{dados.pendencias.length}</span> : null}
                                </button>
                            ))}
                        </div>

                        {erro ? <div className="mb-3 rounded-xl bg-[#FDECEA] px-4 py-3 text-[14px] font-bold text-[#B42318] dark:bg-[#FF9C92]/10 dark:text-[#FF9C92]">{erro}</div> : null}
                        {carregando && !dados ? <div className={`${CARTAO} text-center text-[14px] text-[#5B6478]`}>Carregando…</div> : null}

                        {dados && !dados.sem_cadastro ? (
                            <div className={`flex flex-col gap-4 ${carregando ? 'opacity-60' : ''}`}>
                                {aba === 'nota' ? <AbaNota d={dados} /> : null}
                                {aba === 'vendas' ? <AbaVendas d={dados} /> : null}
                                {aba === 'atendimentos' ? (tanato ? <AbaProcedimentos d={dados} /> : <AbaAtendimentos d={dados} />) : null}
                                {aba === 'veiculos' ? <AbaVeiculos d={dados} /> : null}
                                {aba === 'pendencias' ? <AbaPendencias d={dados} /> : null}
                            </div>
                        ) : null}
                    </>
                )}
            </div>
        </div>
    );
}

/* ============================== abas ============================== */

function SemAvaliacao() {
    return <div className={`${CARTAO} text-[14px]`}>A sua função não entra na avaliação deste mês.</div>;
}

function AbaNota({ d }: { d: Dados }) {
    if (!d.avaliado_no_mes || !d.pilares) return <SemAvaliacao />;
    return (
        <>
            <section className={CARTAO}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-extrabold uppercase tracking-[0.08em] text-[#5B6478] dark:text-[#AEB9CF]">{d.avaliado ? 'Nota do mês' : 'Nota prévia'}</span>
                    <span className="flex flex-wrap gap-1.5">
                        {d.em_andamento ? <span className={`${SELO} ${S_AMARELO}`}>Mês em andamento</span> : null}
                        {d.teste ? <span className={`${SELO} ${S_AZUL}`}>Mês de teste</span> : null}
                    </span>
                </div>
                <div className="mt-2 flex items-end gap-2">
                    <span className="text-[56px] font-extrabold leading-none tabular-nums">{nota1(d.nota)}</span>
                    <span className="pb-2 text-[17px] font-bold text-[#5B6478] dark:text-[#AEB9CF]">de 100</span>
                </div>
                <p className={`${SUB} mt-2`}>
                    {d.avaliado ? 'Nota fechada pela Gestão.' : 'A nota final sai depois que a Gestão fecha o mês.'} Nota mínima: {nota0(d.nota_minima)}.
                    {d.teste ? ' Neste mês de teste a nota não muda o prêmio.' : ''}
                    {d.teto !== undefined && d.teto < 100 ? ` Com as faltas do mês, a nota máxima ficou em ${nota0(d.teto)}.` : ''}
                </p>
            </section>

            <section className={CARTAO}>
                <h2 className={H2}>Como a nota se forma</h2>
                <div className="mt-2 flex flex-col">
                    {d.pilares.map((p) => (
                        <div key={p.id} className="flex flex-col gap-1.5 border-b border-[#E3E8F0] py-3 last:border-b-0 dark:border-white/[0.08]">
                            <div className="flex items-baseline justify-between gap-2">
                                <span className="text-[15px] font-extrabold">
                                    {NOME_PILAR[p.id]} <span className="text-[13px] font-semibold text-[#5B6478] dark:text-[#AEB9CF]">· peso {nota0(p.peso)}%</span>
                                </span>
                                <span className="text-[20px] font-extrabold tabular-nums">{p.nao_aplica ? '—' : nota0(p.valor)}</span>
                            </div>
                            {!p.nao_aplica ? <Barra valor={p.valor} cor={COR_PILAR[p.id]} /> : null}
                            <p className={SUB}>
                                {p.nao_aplica ? 'Não se aplica à sua função.' : [textoComparacao(p.comparacao), p.base].filter(Boolean).join(' · ')}
                            </p>
                            {p.itens.length ? (
                                <div className="mt-1 flex flex-col gap-1 rounded-xl bg-[#F6F8FB] p-2.5 dark:bg-[#1C2334]">
                                    {p.itens.map((i) => (
                                        <div key={i.id} className="flex items-baseline justify-between gap-3 text-[13.5px]">
                                            <span className="min-w-0">
                                                {i.nome}
                                                <span className={`block ${SUB} text-[12px]`}>{i.base}</span>
                                            </span>
                                            <b className="shrink-0 tabular-nums">{nota0(i.valor)}</b>
                                        </div>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    ))}
                </div>
            </section>

            {d.familias ? (
                <section className={CARTAO}>
                    <h2 className={H2}>Avaliação das famílias</h2>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                        <Numero valor={d.familias.tipos.pos_atendimento ? nota0(d.familias.tipos.pos_atendimento.nota) : '—'} rotulo={`pós-atendimento · ${d.familias.tipos.pos_atendimento?.avaliacoes || 0} avaliação(ões)`} />
                        <Numero valor={d.familias.tipos.visita ? nota0(d.familias.tipos.visita.nota) : '—'} rotulo={`visita · ${d.familias.tipos.visita?.avaliacoes || 0} avaliação(ões)`} />
                    </div>
                    <p className={`${SUB} mt-2`}>Com menos de {d.min_familias} avaliações no mês, esta parte fica fora da nota.</p>
                </section>
            ) : null}

            <section className={CARTAO}>
                <h2 className={H2}>Avaliação da Gestão</h2>
                {d.gestor ? (
                    <div className="mt-2 flex flex-col">
                        {d.gestor.map((g) => (
                            <div key={g.nome} className="flex items-center justify-between border-b border-[#E3E8F0] py-2 text-[14px] last:border-b-0 dark:border-white/[0.08]">
                                <span>{g.nome}</span>
                                <b>{g.nota ?? '—'} de 5</b>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className={`${SUB} mt-2`}>A Gestão ainda não fechou a avaliação deste mês.</p>
                )}
            </section>

            {d.gestor ? (
                <section className={CARTAO}>
                    <h2 className={H2}>Faltas e ocorrências</h2>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                        <Numero valor={d.faltas ?? 0} rotulo="faltas sem justificativa" />
                        <Numero valor={d.ocorrencias ?? 0} rotulo="ocorrências graves" />
                    </div>
                </section>
            ) : null}
        </>
    );
}

function AbaVendas({ d }: { d: Dados }) {
    const v = d.vendas;
    if (!v) return <SemAvaliacao />;
    const topo = Math.max(...v.marcas.map((m) => m.valor), v.venda, 1) * 1.12;
    const pct = (x: number) => `${Math.min(100, (x / topo) * 100)}%`;
    const bateu = v.venda >= v.meta;
    const prox = v.proxima;
    return (
        <>
            <section className={CARTAO}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-extrabold uppercase tracking-[0.08em] text-[#5B6478] dark:text-[#AEB9CF]">Sua venda do mês</span>
                    <span className="flex flex-wrap gap-1.5">
                        {d.em_andamento ? <span className={`${SELO} ${S_AMARELO}`}>Mês em andamento</span> : null}
                        {!v.vale_premio ? <span className={`${SELO} ${S_AZUL}`}>Mês de teste</span> : null}
                    </span>
                </div>
                <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
                    <span className="text-[40px] font-extrabold leading-none tabular-nums">{brl(v.venda)}</span>
                    <span className="text-right">
                        <span className="block text-[12.5px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478] dark:text-[#AEB9CF]">Fator de vendas</span>
                        <span className={`text-[32px] font-extrabold leading-none tabular-nums ${v.adaptacao ? '' : bateu ? 'text-[#3F5A0A] dark:text-[#CFE38A]' : ''}`}>{fat(v.fator)}</span>
                    </span>
                </div>
                <div className="pb-9 pt-5">
                    <div className="relative h-4 rounded-full bg-[#EEF2F7] dark:bg-white/[0.08]" role="img" aria-label={`Vendeu ${brl(v.venda)}; meta de ${brl(v.meta)}`}>
                        <div className={`absolute inset-y-0 left-0 rounded-full ${bateu ? 'bg-[#B3CE52]' : 'bg-[#3D6A99]'}`} style={{ width: pct(v.venda) }} />
                        {v.marcas.map((m) => (
                            <div key={m.rotulo} className="absolute -top-1 h-6 w-0.5 bg-[#313C55] dark:bg-white" style={{ left: pct(m.valor) }}>
                                <span className="absolute left-1/2 top-7 -translate-x-1/2 whitespace-nowrap text-[11.5px] font-bold text-[#5B6478] dark:text-[#AEB9CF]">
                                    {m.rotulo} {fat(m.fator)}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
                <p className={SUB}>
                    {v.adaptacao
                        ? `Você está no período de adaptação até ${v.adaptacao.slice(5, 7)}/${v.adaptacao.slice(0, 4)}: o fator fica em 1,00 (pela venda seria ${fat(v.calculado)}).`
                        : prox
                          ? `Faltam ${brl(prox.falta)} para ${prox.rotulo === 'Meta' ? 'bater a meta' : prox.rotulo === 'Máximo' ? 'chegar ao fator máximo' : `a faixa ${prox.rotulo}`} (fator ${fat(prox.fator)}).`
                          : 'Você chegou ao fator máximo. A partir daqui, cada venda ainda aumenta o prêmio do mês de toda a equipe.'}{' '}
                    Meta do mês: {brl(v.meta)}. Abaixo dela o fator vai de {fat(v.piso)} a 1,00; o máximo é {fat(v.teto)}.
                    {!v.vale_premio ? ' Neste mês de teste o fator é só mostrado: não muda o prêmio.' : ''}
                </p>
            </section>

            <section className={CARTAO}>
                <h2 className={H2}>OS do mês</h2>
                <p className={`${SUB} mt-1`}>OS fechadas que você abriu, com o desconto dado e sem o translado. Coroa pedida pelo site ou pela Aurora não conta.</p>
                {v.os.length ? (
                    <div className="mt-2 flex flex-col">
                        {v.os.map((o) => (
                            <div key={o.numero_os} className={`flex items-center justify-between gap-3 border-b border-[#E3E8F0] py-2 text-[14px] last:border-b-0 dark:border-white/[0.08] ${o.nao_conta ? 'opacity-60' : ''}`}>
                                <span className="min-w-0">
                                    {o.numero_os} · {o.tipo}
                                    <span className={`block ${SUB} text-[12px]`}>
                                        {dia(o.data)}
                                        {o.nao_conta ? ` · não conta: pedido ${o.nao_conta === 'site' ? 'do site' : 'pela Aurora'}` : ''}
                                    </span>
                                </span>
                                <b className={`shrink-0 tabular-nums ${o.nao_conta ? 'line-through' : ''}`}>{brl(o.valor)}</b>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className={`${SUB} mt-2`}>Nenhuma OS fechada aberta por você neste mês.</p>
                )}
            </section>
        </>
    );
}

function AbaAtendimentos({ d }: { d: Dados }) {
    const lista = d.atendimentos || [];
    const etapas = lista.reduce((s, a) => s + (a.etapas || 0), 0);
    const lote = lista.reduce((s, a) => s + (a.de_uma_vez || 0), 0);
    return (
        <>
            <div className="grid grid-cols-3 gap-2.5">
                <Numero valor={lista.length} rotulo="atendimentos" />
                <Numero valor={etapas} rotulo="etapas marcadas" />
                <Numero valor={etapas ? `${Math.round(((etapas - lote) / etapas) * 100)}%` : '—'} rotulo="em tempo real" />
            </div>
            {lista.length ? (
                lista.map((a) => (
                    <section key={a.id} className={CARTAO}>
                        <div className="flex items-center justify-between gap-2">
                            <b className="min-w-0 break-words text-[15px]">{a.falecido || `Atendimento #${a.id}`}</b>
                            <span className={`${SUB} shrink-0 font-bold`}>{dia(a.quando)}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            <span className={`${SELO} ${S_CINZA}`}>{a.etapas || 0} etapa(s) marcada(s)</span>
                            <span className={`${SELO} ${a.de_uma_vez ? S_AMARELO : S_VERDE}`}>{a.de_uma_vez ? `${a.de_uma_vez} etapa(s) de uma vez` : 'Em tempo real'}</span>
                            <span className={`${SELO} ${S_AZUL}`}>Família: {a.familia ? `${nota1(a.familia)} de 5` : 'sem avaliação'}</span>
                        </div>
                    </section>
                ))
            ) : (
                <div className={`${CARTAO} text-[14px]`}>Nenhum atendimento com etapa marcada por você neste mês.</div>
            )}
            <p className={SUB}>Mostra as etapas que você marcou e a nota da família. Os comentários das famílias não aparecem aqui.</p>
        </>
    );
}

function AbaProcedimentos({ d }: { d: Dados }) {
    const t = d.tanato;
    if (!t) return <SemAvaliacao />;
    return (
        <>
            <div className="grid grid-cols-2 gap-2.5">
                <Numero valor={t.procedimentos} rotulo="procedimentos no mês" />
                <Numero valor={t.procedimentos ? `${t.com_insumos} de ${t.procedimentos}` : '—'} rotulo="com insumos lançados" />
                <Numero valor={t.familia_preparacao !== null ? nota1(t.familia_preparacao) : '—'} rotulo="nota da família na preparação" />
                <Numero valor={t.procedimentos ? `${Math.round((t.com_ficha / t.procedimentos) * 100)}%` : '—'} rotulo="fichas completas" />
            </div>
            <section className={CARTAO}>
                <h2 className={H2}>Média de insumos por atendimento</h2>
                {t.insumos_media.length ? (
                    <div className="mt-2 flex flex-col">
                        {t.insumos_media.map((i) => (
                            <div key={i.produto} className="flex items-baseline justify-between gap-3 border-b border-[#E3E8F0] py-2 text-[14px] last:border-b-0 dark:border-white/[0.08]">
                                <span className="min-w-0 break-words">{i.produto}</span>
                                <span className="shrink-0 tabular-nums">
                                    <b>{nota1(i.media)}</b> <span className={SUB}>· equipe {nota1(i.equipe)}</span>
                                </span>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className={`${SUB} mt-2`}>Nenhum insumo lançado no mês.</p>
                )}
                <p className={`${SUB} mt-2`}>Comparado com a média da equipe no mesmo período.</p>
            </section>
            <section className={CARTAO}>
                <h2 className={H2}>Conferências de estoque</h2>
                <div className="mt-2 flex items-center justify-between text-[14px]">
                    <span>Conferências sem diferença</span>
                    <b className="whitespace-nowrap text-[18px]">{t.conferencias ? `${t.conferencias.ok} de ${t.conferencias.total}` : '—'}</b>
                </div>
            </section>
        </>
    );
}

function AbaVeiculos({ d }: { d: Dados }) {
    const v = d.veiculos;
    if (!v) return <SemAvaliacao />;
    return (
        <>
            <section className={CARTAO}>
                <div className="flex items-center justify-between">
                    <h2 className={H2}>Nota de veículos</h2>
                    <span className="text-[28px] font-extrabold tabular-nums">{nota0(v.nota)}</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <Numero valor={v.excessos.length} rotulo="excesso(s) de velocidade (−10 cada)" />
                    <Numero valor={v.sem_cartao.length} rotulo="trajeto(s) sem cartão (−5 cada)" />
                </div>
                {!v.cartao_ligado ? (
                    <p className={`${SUB} mt-3 flex items-start gap-1.5`}>
                        <IconAlertTriangle size={16} className="mt-0.5 shrink-0" /> O seu cartão do rastreador ainda não está ligado ao seu cadastro. Fale com a Gestão.
                    </p>
                ) : null}
            </section>

            <section className={CARTAO}>
                <h2 className={H2}>Excessos de velocidade</h2>
                {v.excessos.length ? (
                    <div className="mt-2 flex flex-col">
                        {v.excessos.map((e) => (
                            <div key={`${e.placa}-${e.dh}`} className="flex items-center gap-3 border-b border-[#E3E8F0] py-3 last:border-b-0 dark:border-white/[0.08]">
                                <div className="grid h-[52px] w-16 shrink-0 place-items-center rounded-xl bg-[#FCF3CC] text-center text-[#6B5300] dark:bg-[#F2CB3F]/15 dark:text-[#F2CB3F]">
                                    <span className="text-[18px] font-extrabold leading-none">
                                        {e.vel}
                                        <span className="block text-[11px] font-bold">km/h</span>
                                    </span>
                                </div>
                                <div className="min-w-0">
                                    <b className="block text-[14px]">{dataHora(e.dh)}</b>
                                    <span className={SUB}>{[e.local, e.placa].filter(Boolean).join(' · ')}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className={`${SUB} mt-2`}>Nenhum excesso no mês.</p>
                )}
                <p className={`${SUB} mt-2`}>Conta a partir de {v.vel} km/h, em qualquer trajeto.</p>
            </section>

            {v.sem_cartao.length ? (
                <section className={CARTAO}>
                    <h2 className={H2}>Trajetos sem cartão</h2>
                    <div className="mt-2 flex flex-col">
                        {v.sem_cartao.map((s) => (
                            <div key={`${s.placa}-${s.ini}`} className="border-b border-[#E3E8F0] py-2 text-[14px] last:border-b-0 dark:border-white/[0.08]">
                                <b>{dataHora(s.ini)}</b>
                                <span className={`block ${SUB}`}>
                                    {s.etapa} · atendimento #{s.atendimento_id} · {s.placa}
                                </span>
                            </div>
                        ))}
                    </div>
                </section>
            ) : null}

            <section className={CARTAO}>
                <h2 className={H2}>Deslocamentos no mês</h2>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <Numero valor={`${Math.round(v.km).toLocaleString('pt-BR')} km`} rotulo="rodados com o seu cartão" />
                    <Numero valor={v.etapas.length} rotulo="etapas de atendimento" />
                </div>
                {v.etapas.length ? (
                    <div className="mt-3 flex flex-col">
                        {v.etapas.map((e) => (
                            <div key={`${e.sid}-${e.ini}`} className="flex items-baseline justify-between gap-3 border-b border-[#E3E8F0] py-2 text-[14px] last:border-b-0 dark:border-white/[0.08]">
                                <span className="min-w-0 break-words">
                                    {dia(e.ini)} · {e.etapa} {e.falecido ? `· ${e.falecido}` : `#${e.sid}`}
                                </span>
                                <b className="shrink-0 tabular-nums">{e.km ? `${nota1(e.km)} km` : '—'}</b>
                            </div>
                        ))}
                    </div>
                ) : null}
            </section>
        </>
    );
}

function AbaPendencias({ d }: { d: Dados }) {
    return (
        <>
            <section className={CARTAO}>
                <h2 className={`${H2} flex items-center gap-2`}>
                    <IconChecklist size={20} /> Para você corrigir
                </h2>
                {d.pendencias.length ? (
                    <div className="mt-2 flex flex-col">
                        {d.pendencias.map((p, i) => (
                            <div key={`${p.tipo}-${p.atendimento_id}-${i}`} className="flex gap-3 border-b border-[#E3E8F0] py-3 last:border-b-0 dark:border-white/[0.08]">
                                <span className="w-2 shrink-0 rounded-full" style={{ background: p.cor === 'amarelo' ? '#F2CB3F' : '#3D6A99' }} aria-hidden />
                                <div className="flex min-w-0 flex-1 flex-col gap-1">
                                    <b className="text-[15px]">{p.titulo}</b>
                                    <span className={SUB}>
                                        {p.falecido || `Atendimento #${p.atendimento_id}`} · {dia(p.quando)}
                                        {p.detalhe ? ` · ${p.detalhe}` : ''}
                                    </span>
                                    <Link
                                        href={p.link}
                                        className="mt-1 inline-flex min-h-11 items-center justify-center gap-1 self-start rounded-xl bg-[#313C55] px-4 text-[13.5px] font-extrabold text-white dark:bg-[#F2CB3F] dark:text-[#313C55]"
                                    >
                                        Resolver <IconChevronRight size={16} />
                                    </Link>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className={`${SUB} mt-2`}>Nenhuma pendência. Bom trabalho!</p>
                )}
            </section>

            <section className={CARTAO}>
                <h2 className={`${H2} flex items-center gap-2`}>
                    <IconBell size={20} /> Avisos
                </h2>
                {d.avisos.length ? (
                    <div className="mt-2 flex flex-col">
                        {d.avisos.map((a, i) => (
                            <div key={`${a.tipo}-${a.quando}-${i}`} className="border-b border-[#E3E8F0] py-2.5 last:border-b-0 dark:border-white/[0.08]">
                                <div className="flex items-center gap-2">
                                    {a.tipo === 'excesso' ? <IconCar size={16} className="shrink-0" /> : null}
                                    <b className="text-[14px]">{a.titulo}</b>
                                    {a.novo ? <span className={`${SELO} ${S_AZUL} px-2 py-0`}>novo</span> : null}
                                </div>
                                <span className={SUB}>{a.texto}</span>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className={`${SUB} mt-2`}>Nenhum aviso nos últimos 30 dias.</p>
                )}
                <p className={`${SUB} mt-2`}>Os avisos chegam só para você, no celular.</p>
            </section>
        </>
    );
}
