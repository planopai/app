'use client';

/**
 * Abastecimentos (/abastecimentos) — Financeiro › Saídas — 01/12/2026. Back-end: fin_abastecimento.php.
 * O financeiro lança a fatura do posto (pacote de cupons) quando chegam as notinhas. Cada cupom: veículo, motorista,
 * km do painel (obrigatório para veículo com rastreador), tipo (gasolina, etanol, diesel, ARLA ou aditivo), quantidade,
 * preço e valor. Aprovar confere a soma com a nota e gera um título no Contas a Pagar, rateado por veículo.
 * A aba Consumo mostra km/l, preço do litro e R$/km de cada veículo (usados no painel Veículos e Rotas).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconAlertTriangle, IconDownload, IconGasStation, IconPlus, IconReceipt, IconTrash } from '@tabler/icons-react';
import { TopoPagina } from '@/components/shell/ModuloHub';
import {
    api,
    brl,
    BTN_PEQ,
    BTN_PRI,
    BTN_SEC,
    CAMPO,
    CAMPO_P,
    CARTAO,
    dataBR,
    ERRO,
    hojeISO,
    Janela,
    mensagemErro,
    NOTA,
    paraNumero,
    PILULA,
    ROTULO,
    S_AB,
    S_AVISO,
    S_MUDO,
    S_OK,
    S_RUIM,
    SELO,
    SUB,
    useAviso,
} from '../contas-pagar/components/fin';
import { Combo } from '../contratos/components/ct';

const URL_AB = 'https://api.planoassistencialintegrado.com.br/fin_abastecimento.php';

type Tipo = 'gasolina' | 'etanol' | 'diesel' | 'arla' | 'aditivo';
const COMBUSTIVEIS: Tipo[] = ['gasolina', 'etanol', 'diesel'];
const UNIDADE: Record<Tipo, string> = { gasolina: 'L', etanol: 'L', diesel: 'L', arla: 'L', aditivo: 'un' };

type VeiculoAb = { id: number; apelido: string; placa: string; modelo: string; uso: string | null; combustivel: string | null; rastreador: boolean; km_litro_ref: number | null; ativo: boolean };
type Preco = { preco: number; origem: 'referencia' | 'abastecimentos'; cupons: number };
type Base = {
    veiculos: VeiculoAb[];
    postos: { id: number; nome: string }[];
    naturezas: { id: number; codigo: string; nome: string }[];
    areas: { id: number; nome: string }[];
    locais: { id: number; nome: string }[];
    motoristas: string[];
    padrao: { natureza_id?: number; area_id?: number; local_id?: number | null; pessoa_id?: number };
    precos: Record<string, Preco>;
    tipos: Record<Tipo, string>;
    gestao: boolean;
};
type FaturaLinha = {
    id: number; documento: string | null; emissao: string | null; vencimento: string | null; valor_nota: number | null; valor_cupons: number;
    situacao: 'rascunho' | 'aprovada' | 'cancelada'; posto: string | null; cupons: number; titulo_id: number | null; titulo_situacao: string | null;
};
type Cupom = {
    id?: number; veiculo_id: number | null; data: string; motorista: string; km: string; combustivel: Tipo | ''; litros: string; preco_litro: string;
    valor: string; tanque_cheio: boolean; cupom: string; avisos?: string[];
};
type Fatura = {
    id?: number; pessoa_id: number | null; documento: string; emissao: string; vencimento: string; valor_nota: string; observacao: string;
    situacao: 'rascunho' | 'aprovada' | 'cancelada'; titulo?: { id: number; situacao: string; vencimento: string; valor: number } | null; cupons: Cupom[];
};
type ConsumoLinha = {
    veiculo_id: number; placa: string; apelido: string; combustivel: string | null; combustivel_preco: string | null; rastreador: boolean; uso: string | null;
    kml: number | null; kml_origem: 'abastecimentos' | 'referencia' | null; preco: number | null; rs_km_comb: number | null; rs_km_extra: number; rs_km: number | null;
    litros: number; gasto_combustivel: number; gasto_extras: number; cupons: number; ultimo_km: number | null; ultimo: string | null;
};

const num = (s: string) => {
    const n = paraNumero(s);
    return n === null || Number.isNaN(n) ? null : n;
};
const fmt = (n: number | null | undefined, casas = 2) => (n === null || n === undefined ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }));
const agoraLocal = () => {
    const d = new Date();
    const p = (x: number) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const cupomVazio = (base?: Partial<Cupom>): Cupom => ({
    veiculo_id: null, data: base?.data || agoraLocal(), motorista: '', km: '', combustivel: '', litros: '', preco_litro: base?.preco_litro || '', valor: '', tanque_cheio: true, cupom: '',
});
const SITUACAO: Record<FaturaLinha['situacao'], { t: string; c: string }> = {
    rascunho: { t: 'Rascunho', c: S_AVISO },
    aprovada: { t: 'Aprovada', c: S_OK },
    cancelada: { t: 'Cancelada', c: S_MUDO },
};

export default function AbastecimentosPage() {
    const [aba, setAba] = useState<'faturas' | 'consumo'>('faturas');
    const [base, setBase] = useState<Base | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const [lista, setLista] = useState<FaturaLinha[] | null>(null);
    const [situacao, setSituacao] = useState<'' | FaturaLinha['situacao']>('');
    const [aberta, setAberta] = useState<Fatura | null>(null);
    const [importando, setImportando] = useState(false);
    const { avisar, aviso } = useAviso();

    const carregarBase = useCallback(async () => {
        try {
            const j = await api(URL_AB, 'base');
            setBase(j.dados);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível carregar os cadastros.');
            if (m) setErro(m);
        }
    }, []);

    const carregarLista = useCallback(async () => {
        try {
            const j = await api(URL_AB, 'faturas', undefined, situacao ? `&situacao=${situacao}` : '');
            setLista(j.dados);
            setErro(null);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível carregar as faturas.');
            if (m) setErro(m);
        }
    }, [situacao]);

    useEffect(() => {
        void carregarBase();
    }, [carregarBase]);
    useEffect(() => {
        void carregarLista();
    }, [carregarLista]);

    const abrir = async (id: number) => {
        try {
            const j = await api(URL_AB, 'fatura', undefined, `&id=${id}`);
            setAberta(paraEdicao(j.dados));
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível abrir a fatura.');
            if (m) avisar(m);
        }
    };

    const nova = () => {
        setAberta({
            pessoa_id: base?.padrao?.pessoa_id ?? null, documento: '', emissao: hojeISO(), vencimento: '', valor_nota: '', observacao: '', situacao: 'rascunho',
            cupons: [cupomVazio()],
        });
    };

    const importar = async () => {
        setImportando(true);
        try {
            const j = await api(URL_AB, 'importar_itrack', {});
            avisar(j.msg);
            void carregarBase();
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível importar.');
            if (m) avisar(m);
        } finally {
            setImportando(false);
        }
    };

    return (
        <div className="min-h-[100dvh] bg-[#F6F8FB] pb-[calc(6rem+env(safe-area-inset-bottom))] text-[#313C55] [contain:inline-size] dark:bg-[#161C2A] dark:text-white lg:pb-12">
            <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
                <TopoPagina
                    Icone={IconGasStation}
                    titulo="Abastecimentos"
                    acoes={
                        <>
                            <Link href="/contas-pagar" className={BTN_SEC}>
                                <IconReceipt size={18} /> Contas a pagar
                            </Link>
                            <button type="button" className={BTN_PRI} disabled={!base} onClick={nova}>
                                <IconPlus size={18} /> Nova fatura
                            </button>
                        </>
                    }
                />
                {erro ? <div className={ERRO}>{erro}</div> : null}

                <div className="flex flex-wrap gap-2">
                    <button type="button" className={PILULA(aba === 'faturas')} onClick={() => setAba('faturas')}>
                        Faturas do posto
                    </button>
                    <button type="button" className={PILULA(aba === 'consumo')} onClick={() => setAba('consumo')}>
                        Consumo por veículo
                    </button>
                </div>

                {aba === 'faturas' ? (
                    <>
                        <div className="flex flex-wrap items-center gap-2">
                            {(['', 'rascunho', 'aprovada', 'cancelada'] as const).map((s) => (
                                <button key={s || 'todas'} type="button" className={PILULA(situacao === s)} onClick={() => setSituacao(s)}>
                                    {s ? `${SITUACAO[s].t}s` : 'Todas'}
                                </button>
                            ))}
                            {base?.gestao ? (
                                <button type="button" className={`${BTN_PEQ} ml-auto`} disabled={importando} onClick={importar}>
                                    <IconDownload size={16} /> {importando ? 'Importando...' : 'Importar histórico do site'}
                                </button>
                            ) : null}
                        </div>
                        <div className={`${CARTAO} overflow-x-auto`}>
                            <table className="w-full min-w-[820px] text-[14.5px]">
                                <thead className="bg-[#F6F8FB] text-left text-[12px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478] dark:bg-[#1C2334] dark:text-[#AEB9CF]">
                                    <tr>
                                        <th className="px-4 py-2.5">Emissão</th>
                                        <th className="px-4 py-2.5">Posto</th>
                                        <th className="px-4 py-2.5">Nota</th>
                                        <th className="px-4 py-2.5 text-right">Cupons</th>
                                        <th className="px-4 py-2.5 text-right">Valor</th>
                                        <th className="px-4 py-2.5">Vencimento</th>
                                        <th className="px-4 py-2.5">Situação</th>
                                        <th className="px-4 py-2.5" aria-label="Abrir"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {lista === null ? (
                                        <tr>
                                            <td colSpan={8} className="px-4 py-6 text-center text-[#5B6478]">
                                                Carregando...
                                            </td>
                                        </tr>
                                    ) : lista.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="px-4 py-6 text-center text-[#5B6478]">
                                                Nenhuma fatura. Use Nova fatura quando chegarem as notinhas do posto.
                                            </td>
                                        </tr>
                                    ) : (
                                        lista.map((f) => (
                                            <tr key={f.id} className="border-t border-[#EEF2F7] dark:border-white/[0.06]">
                                                <td className="px-4 py-3 whitespace-nowrap">{dataBR(f.emissao) || '—'}</td>
                                                <td className="px-4 py-3 font-bold">{f.posto || '—'}</td>
                                                <td className="px-4 py-3">{f.documento || '—'}</td>
                                                <td className="px-4 py-3 text-right">{f.cupons}</td>
                                                <td className="px-4 py-3 text-right font-extrabold whitespace-nowrap">{brl(f.valor_nota ?? f.valor_cupons)}</td>
                                                <td className="px-4 py-3 whitespace-nowrap">{dataBR(f.vencimento) || '—'}</td>
                                                <td className="px-4 py-3">
                                                    <span className={`${SELO} ${SITUACAO[f.situacao].c}`}>{SITUACAO[f.situacao].t}</span>
                                                    {f.titulo_situacao === 'PAGO' ? <span className={`${SELO} ${S_AB} ml-1`}>Paga</span> : null}
                                                </td>
                                                <td className="px-4 py-2 text-right">
                                                    <button type="button" className={BTN_PEQ} onClick={() => abrir(f.id)}>
                                                        Abrir
                                                    </button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </>
                ) : (
                    <AbaConsumo />
                )}
            </div>

            {aberta && base ? (
                <EditorFatura
                    base={base}
                    inicial={aberta}
                    onFechar={() => setAberta(null)}
                    onMudou={(msg) => {
                        avisar(msg);
                        void carregarLista();
                    }}
                />
            ) : null}
            {aviso}
        </div>
    );
}

function paraEdicao(f: any): Fatura {
    return {
        id: f.id, pessoa_id: f.pessoa_id, documento: f.documento || '', emissao: f.emissao || '', vencimento: f.vencimento || '',
        valor_nota: f.valor_nota !== null && f.valor_nota !== undefined ? fmt(f.valor_nota) : '', observacao: f.observacao || '', situacao: f.situacao, titulo: f.titulo,
        cupons: (f.cupons || []).map((c: any) => ({
            id: c.id, veiculo_id: c.veiculo_id, data: String(c.data).slice(0, 16).replace(' ', 'T'), motorista: c.motorista || '', km: c.km ? String(c.km) : '',
            combustivel: c.combustivel, litros: fmt(c.litros, 3), preco_litro: fmt(c.preco_litro, 3), valor: fmt(c.valor), tanque_cheio: !!c.tanque_cheio,
            cupom: c.cupom || '', avisos: c.avisos || [],
        })),
    };
}

function EditorFatura({ base, inicial, onFechar, onMudou }: { base: Base; inicial: Fatura; onFechar: () => void; onMudou: (msg: string) => void }) {
    const [f, setF] = useState<Fatura>(inicial);
    const [salvando, setSalvando] = useState(false);
    const [erro, setErro] = useState<string | null>(null);
    const [aprovar, setAprovar] = useState({ natureza_id: base.padrao?.natureza_id ?? null as number | null, area_id: base.padrao?.area_id ?? null as number | null, local_id: base.padrao?.local_id ?? null as number | null });
    const [motivo, setMotivo] = useState('');
    const [pedeMotivo, setPedeMotivo] = useState<'' | 'desaprovar' | 'cancelar'>('');
    const editavel = f.situacao === 'rascunho';
    const veic = useMemo(() => new Map(base.veiculos.map((v) => [v.id, v])), [base.veiculos]);

    const set = (p: Partial<Fatura>) => setF((x) => ({ ...x, ...p }));
    const setCupom = (i: number, p: Partial<Cupom>) =>
        setF((x) => {
            const cupons = x.cupons.slice();
            const c = { ...cupons[i], ...p };
            // valor = quantidade × preço, enquanto o valor não foi digitado à mão
            if (('litros' in p || 'preco_litro' in p) && !('valor' in p)) {
                const q = num(c.litros);
                const pr = num(c.preco_litro);
                if (q && pr) c.valor = fmt(Math.round(q * pr * 100) / 100);
            }
            if ('veiculo_id' in p && p.veiculo_id && !c.combustivel) {
                const v = veic.get(p.veiculo_id);
                if (v?.combustivel && v.combustivel !== 'flex') c.combustivel = v.combustivel as Tipo;
            }
            cupons[i] = c;
            return { ...x, cupons };
        });

    const totalCupons = f.cupons.reduce((s, c) => s + (num(c.valor) || 0), 0);
    const nota = num(f.valor_nota);
    const diferenca = nota !== null ? Math.round((nota - totalCupons) * 100) / 100 : null;

    const corpo = () => ({
        id: f.id, pessoa_id: f.pessoa_id, documento: f.documento, emissao: f.emissao || null, vencimento: f.vencimento || null, valor_nota: f.valor_nota ? num(f.valor_nota) : null,
        observacao: f.observacao,
        cupons: f.cupons.map((c) => ({
            id: c.id, veiculo_id: c.veiculo_id, data: c.data, motorista: c.motorista, km: c.km, combustivel: c.combustivel, litros: num(c.litros), preco_litro: num(c.preco_litro),
            valor: num(c.valor), tanque_cheio: c.tanque_cheio, cupom: c.cupom,
        })),
    });

    const salvar = async (depois?: 'aprovar') => {
        setSalvando(true);
        setErro(null);
        try {
            const j = await api(URL_AB, 'fatura_salvar', corpo());
            let atual = paraEdicao(j.dados);
            let msg = j.msg as string;
            if (depois === 'aprovar') {
                const k = await api(URL_AB, 'fatura_aprovar', { id: atual.id, ...aprovar });
                atual = paraEdicao(k.dados);
                msg = k.msg;
            }
            setF(atual);
            onMudou(msg);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível salvar.');
            if (m) setErro(m);
        } finally {
            setSalvando(false);
        }
    };

    const acaoMotivo = async () => {
        if (!motivo.trim()) {
            setErro('Informe o motivo.');
            return;
        }
        setSalvando(true);
        setErro(null);
        try {
            const j = await api(URL_AB, pedeMotivo === 'desaprovar' ? 'fatura_desaprovar' : 'fatura_cancelar', { id: f.id, motivo });
            onMudou(j.msg);
            if (pedeMotivo === 'desaprovar' && j.dados) {
                setF(paraEdicao(j.dados));
                setPedeMotivo('');
                setMotivo('');
            } else {
                onFechar();
            }
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível concluir.');
            if (m) setErro(m);
        } finally {
            setSalvando(false);
        }
    };

    const veiculosAtivos = base.veiculos.filter((v) => v.ativo || f.cupons.some((c) => c.veiculo_id === v.id));
    const optVeic = veiculosAtivos.map((v) => ({ v: v.id, t: v.apelido, s: v.rastreador ? undefined : 'sem rastreador' }));
    const optPosto = base.postos.map((p) => ({ v: p.id, t: p.nome }));
    const optNat = base.naturezas.map((n) => ({ v: n.id, t: `${n.codigo} ${n.nome}` }));
    const optArea = base.areas.map((a) => ({ v: a.id, t: a.nome }));
    const optLocal = base.locais.map((l) => ({ v: l.id, t: l.nome }));

    return (
        <Janela
            titulo={f.id ? `Fatura de abastecimento${f.documento ? ` · NF ${f.documento}` : ''}` : 'Nova fatura de abastecimento'}
            sub={<span className={`${SELO} ${SITUACAO[f.situacao].c}`}>{SITUACAO[f.situacao].t}{f.titulo ? ` · título ${f.titulo.situacao === 'PAGO' ? 'pago' : 'em aberto'}` : ''}</span>}
            largura="max-w-7xl"
            onFechar={onFechar}
            rodape={
                <>
                    <button type="button" className={BTN_SEC} onClick={onFechar}>
                        Voltar
                    </button>
                    {editavel && f.id ? (
                        <button type="button" className={BTN_SEC} disabled={salvando} onClick={() => setPedeMotivo('cancelar')}>
                            Cancelar fatura
                        </button>
                    ) : null}
                    {f.situacao === 'aprovada' ? (
                        <button type="button" className={BTN_SEC} disabled={salvando || f.titulo?.situacao === 'PAGO'} onClick={() => setPedeMotivo('desaprovar')}>
                            Desaprovar
                        </button>
                    ) : null}
                    {editavel ? (
                        <>
                            <button type="button" className={BTN_SEC} disabled={salvando} onClick={() => salvar()}>
                                {salvando ? 'Salvando...' : 'Salvar rascunho'}
                            </button>
                            <button type="button" className={BTN_PRI} disabled={salvando || !aprovar.natureza_id || !aprovar.area_id} onClick={() => salvar('aprovar')}>
                                Aprovar e lançar no Contas a Pagar
                            </button>
                        </>
                    ) : null}
                </>
            }
        >
            {erro ? <div className={ERRO}>{erro}</div> : null}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
                <label className="col-span-2">
                    <span className={ROTULO}>Posto</span>
                    <Combo opcoes={optPosto} valor={f.pessoa_id} onChange={(v) => set({ pessoa_id: v })} rotulo="Posto" desativado={!editavel} />
                </label>
                <label>
                    <span className={ROTULO}>Nota fiscal</span>
                    <input className={CAMPO} value={f.documento} disabled={!editavel} onChange={(e) => set({ documento: e.target.value.slice(0, 30) })} />
                </label>
                <label>
                    <span className={ROTULO}>Emissão</span>
                    <input type="date" className={CAMPO} value={f.emissao} disabled={!editavel} onChange={(e) => set({ emissao: e.target.value })} />
                </label>
                <label>
                    <span className={ROTULO}>Vencimento</span>
                    <input type="date" className={CAMPO} value={f.vencimento} disabled={!editavel} onChange={(e) => set({ vencimento: e.target.value })} />
                </label>
                <label>
                    <span className={ROTULO}>Valor da nota</span>
                    <input className={CAMPO} inputMode="decimal" value={f.valor_nota} disabled={!editavel} onChange={(e) => set({ valor_nota: e.target.value })} placeholder="0,00" />
                </label>
            </div>

            <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[16px] font-extrabold">Cupons ({f.cupons.length})</h3>
                    <span className={SUB}>Km do painel obrigatório nos veículos com rastreador. ARLA e aditivo entram no custo, fora do km/l.</span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-[#E3E8F0] dark:border-white/[0.1]">
                    <table className="w-full min-w-[1180px] text-[14px]" data-sem-ordenar>
                        <thead className="bg-[#F6F8FB] text-left text-[11.5px] font-extrabold uppercase tracking-[0.05em] text-[#5B6478] dark:bg-[#1C2334] dark:text-[#AEB9CF]">
                            <tr>
                                <th className="w-[170px] px-2 py-2">Data e hora</th>
                                <th className="w-[190px] px-2 py-2">Veículo</th>
                                <th className="w-[170px] px-2 py-2">Motorista</th>
                                <th className="w-[120px] px-2 py-2">Tipo</th>
                                <th className="w-[110px] px-2 py-2">Km painel</th>
                                <th className="w-[90px] px-2 py-2">Qtd.</th>
                                <th className="w-[90px] px-2 py-2">Preço</th>
                                <th className="w-[100px] px-2 py-2">Valor</th>
                                <th className="w-[70px] px-2 py-2">Cheio</th>
                                <th className="w-[100px] px-2 py-2">Nº cupom</th>
                                <th className="w-[44px] px-2 py-2" aria-label="Retirar"></th>
                            </tr>
                        </thead>
                        <tbody>
                            {f.cupons.map((c, i) => {
                                const v = c.veiculo_id ? veic.get(c.veiculo_id) : undefined;
                                const ehComb = !!c.combustivel && COMBUSTIVEIS.includes(c.combustivel as Tipo);
                                const pedeKm = ehComb && (v ? v.rastreador : true);
                                return (
                                    <React.Fragment key={c.id ?? `n${i}`}>
                                        <tr className="border-t border-[#EEF2F7] align-top dark:border-white/[0.06]">
                                            <td className="px-1.5 py-1.5">
                                                <input type="datetime-local" className={CAMPO_P} value={c.data} disabled={!editavel} onChange={(e) => setCupom(i, { data: e.target.value })} />
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                <Combo opcoes={optVeic} valor={c.veiculo_id} onChange={(x) => setCupom(i, { veiculo_id: x })} rotulo="Veículo" classe={CAMPO_P} desativado={!editavel} />
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                <input className={CAMPO_P} list="ab-motoristas" value={c.motorista} disabled={!editavel} onChange={(e) => setCupom(i, { motorista: e.target.value })} />
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                <select className={CAMPO_P} value={c.combustivel} disabled={!editavel} onChange={(e) => setCupom(i, { combustivel: e.target.value as Tipo })} aria-label="Tipo">
                                                    <option value="">Tipo</option>
                                                    {(Object.keys(base.tipos) as Tipo[]).map((t) => (
                                                        <option key={t} value={t}>
                                                            {base.tipos[t]}
                                                        </option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                <input
                                                    className={CAMPO_P}
                                                    inputMode="numeric"
                                                    value={c.km}
                                                    disabled={!editavel}
                                                    placeholder={pedeKm ? 'obrigatório' : 'opcional'}
                                                    onChange={(e) => setCupom(i, { km: e.target.value.replace(/\D/g, '').slice(0, 7) })}
                                                />
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                <input className={CAMPO_P} inputMode="decimal" value={c.litros} disabled={!editavel} placeholder={c.combustivel ? UNIDADE[c.combustivel as Tipo] : ''} onChange={(e) => setCupom(i, { litros: e.target.value })} />
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                <input className={CAMPO_P} inputMode="decimal" value={c.preco_litro} disabled={!editavel} onChange={(e) => setCupom(i, { preco_litro: e.target.value })} />
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                <input className={CAMPO_P} inputMode="decimal" value={c.valor} disabled={!editavel} onChange={(e) => setCupom(i, { valor: e.target.value })} />
                                            </td>
                                            <td className="px-1.5 py-1.5 text-center">
                                                <input type="checkbox" className="mt-3 size-5" checked={c.tanque_cheio} disabled={!editavel || !ehComb} onChange={(e) => setCupom(i, { tanque_cheio: e.target.checked })} aria-label="Tanque cheio" />
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                <input className={CAMPO_P} value={c.cupom} disabled={!editavel} onChange={(e) => setCupom(i, { cupom: e.target.value.slice(0, 30) })} />
                                            </td>
                                            <td className="px-1.5 py-1.5">
                                                {editavel ? (
                                                    <button type="button" className="grid size-11 place-items-center rounded-xl text-[#B42318] hover:bg-[#FDECEA]" aria-label="Retirar cupom" onClick={() => set({ cupons: f.cupons.filter((_, k) => k !== i) })}>
                                                        <IconTrash size={18} />
                                                    </button>
                                                ) : null}
                                            </td>
                                        </tr>
                                        {c.avisos && c.avisos.length ? (
                                            <tr>
                                                <td colSpan={11} className="px-3 pb-2">
                                                    {c.avisos.map((a) => (
                                                        <div key={a} className={`${SELO} ${S_RUIM} mr-2 mt-1`}>
                                                            <IconAlertTriangle size={14} /> {a}
                                                        </div>
                                                    ))}
                                                </td>
                                            </tr>
                                        ) : null}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <datalist id="ab-motoristas">
                    {base.motoristas.map((m) => (
                        <option key={m} value={m} />
                    ))}
                </datalist>
                <div className="flex flex-wrap items-center gap-3">
                    {editavel ? (
                        <button type="button" className={BTN_PEQ} onClick={() => set({ cupons: [...f.cupons, cupomVazio({ data: f.cupons[f.cupons.length - 1]?.data })] })}>
                            <IconPlus size={16} /> Cupom
                        </button>
                    ) : null}
                    <span className="ml-auto text-[14.5px]">
                        Cupons: <b>{brl(totalCupons) || 'R$ 0,00'}</b>
                        {nota !== null ? (
                            <>
                                {' '}
                                · Nota: <b>{brl(nota)}</b> ·{' '}
                                <span className={`${SELO} ${diferenca === 0 ? S_OK : S_RUIM}`}>{diferenca === 0 ? 'confere' : `diferença ${brl(diferenca)}`}</span>
                            </>
                        ) : null}
                    </span>
                </div>
            </div>

            {editavel ? (
                <div className={`${NOTA} flex-col`}>
                    <b>Ao aprovar, o título vai para o Contas a Pagar com este rateio (um por veículo):</b>
                    <div className="grid w-full grid-cols-1 gap-3 lg:grid-cols-3">
                        <label>
                            <span className={ROTULO}>Natureza</span>
                            <Combo opcoes={optNat} valor={aprovar.natureza_id} onChange={(v) => setAprovar((a) => ({ ...a, natureza_id: v }))} rotulo="Natureza" />
                        </label>
                        <label>
                            <span className={ROTULO}>Área</span>
                            <Combo opcoes={optArea} valor={aprovar.area_id} onChange={(v) => setAprovar((a) => ({ ...a, area_id: v }))} rotulo="Área" />
                        </label>
                        <label>
                            <span className={ROTULO}>Local (opcional)</span>
                            <Combo opcoes={optLocal} valor={aprovar.local_id} onChange={(v) => setAprovar((a) => ({ ...a, local_id: v }))} rotulo="Local" vazio="Sem local" />
                        </label>
                    </div>
                </div>
            ) : null}

            <label>
                <span className={ROTULO}>Observação</span>
                <input className={CAMPO} value={f.observacao} disabled={!editavel} onChange={(e) => set({ observacao: e.target.value.slice(0, 255) })} />
            </label>

            {pedeMotivo ? (
                <div className={`${NOTA} flex-col`}>
                    <b>{pedeMotivo === 'desaprovar' ? 'Desaprovar: o título em aberto é cancelado e a fatura volta para rascunho.' : 'Cancelar esta fatura em rascunho.'}</b>
                    <div className="flex w-full flex-wrap gap-2">
                        <input className={`${CAMPO} flex-1`} value={motivo} onChange={(e) => setMotivo(e.target.value.slice(0, 200))} placeholder="Motivo" />
                        <button type="button" className={BTN_SEC} onClick={() => setPedeMotivo('')}>
                            Voltar
                        </button>
                        <button type="button" className={BTN_PRI} disabled={salvando} onClick={acaoMotivo}>
                            Confirmar
                        </button>
                    </div>
                </div>
            ) : null}
        </Janela>
    );
}

function AbaConsumo() {
    const hoje = new Date();
    const p = (x: number) => String(x).padStart(2, '0');
    const [de, setDe] = useState(`${hoje.getFullYear()}-${p(hoje.getMonth() + 1)}-01`);
    const [ate, setAte] = useState(hojeISO());
    const [dados, setDados] = useState<{ precos: Record<string, Preco>; veiculos: ConsumoLinha[] } | null>(null);
    const [erro, setErro] = useState<string | null>(null);

    const carregar = useCallback(async () => {
        try {
            const j = await api(URL_AB, 'consumo', undefined, `&de=${de}&ate=${ate}`);
            setDados(j.dados);
            setErro(null);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível carregar o consumo.');
            if (m) setErro(m);
        }
    }, [de, ate]);

    useEffect(() => {
        void carregar();
    }, [carregar]);

    const rotuloComb: Record<string, string> = { gasolina: 'Gasolina', etanol: 'Etanol', diesel: 'Diesel', flex: 'Flex' };
    const tot = (dados?.veiculos || []).reduce((s, v) => ({ comb: s.comb + v.gasto_combustivel, ext: s.ext + v.gasto_extras, l: s.l + v.litros }), { comb: 0, ext: 0, l: 0 });

    return (
        <div className="flex flex-col gap-3">
            {erro ? <div className={ERRO}>{erro}</div> : null}
            <div className={`${CARTAO} flex flex-wrap items-end gap-3 p-4`}>
                <label>
                    <span className={ROTULO}>De</span>
                    <input type="date" className={CAMPO_P} value={de} onChange={(e) => setDe(e.target.value)} />
                </label>
                <label>
                    <span className={ROTULO}>Até</span>
                    <input type="date" className={CAMPO_P} value={ate} onChange={(e) => setAte(e.target.value)} />
                </label>
                <div className="flex flex-wrap gap-2">
                    {dados
                        ? (['gasolina', 'etanol', 'diesel'] as const).map((c) => {
                              const x = dados.precos[c];
                              return x ? (
                                  <span key={c} className={`${SELO} ${x.origem === 'abastecimentos' ? S_OK : S_AVISO} py-1.5 text-[13px]`}>
                                      {rotuloComb[c]}: R$ {fmt(x.preco)} {x.origem === 'abastecimentos' ? `(média de ${x.cupons} cupons em 15 dias)` : '(referência)'}
                                  </span>
                              ) : null;
                          })
                        : null}
                </div>
            </div>
            <div className={`${CARTAO} overflow-x-auto`}>
                <table className="w-full min-w-[1060px] text-[14.5px]">
                    <thead className="bg-[#F6F8FB] text-left text-[12px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478] dark:bg-[#1C2334] dark:text-[#AEB9CF]">
                        <tr>
                            <th className="px-4 py-2.5">Veículo</th>
                            <th className="px-4 py-2.5">Combustível</th>
                            <th className="px-4 py-2.5 text-right">Km/l</th>
                            <th className="px-4 py-2.5 text-right">R$/km</th>
                            <th className="px-4 py-2.5 text-right">Litros</th>
                            <th className="px-4 py-2.5 text-right">Combustível</th>
                            <th className="px-4 py-2.5 text-right">ARLA e aditivos</th>
                            <th className="px-4 py-2.5 text-right">Cupons</th>
                            <th className="px-4 py-2.5 text-right">Último km</th>
                        </tr>
                    </thead>
                    <tbody>
                        {(dados?.veiculos || []).map((v) => (
                            <tr key={v.veiculo_id} className="border-t border-[#EEF2F7] dark:border-white/[0.06]">
                                <td className="px-4 py-3">
                                    <div className="font-bold">{v.apelido}</div>
                                    <div className={SUB}>
                                        {v.placa.length === 7 ? `${v.placa.slice(0, 3)}-${v.placa.slice(3)}` : v.placa}
                                        {v.rastreador ? '' : ' · sem rastreador'}
                                    </div>
                                </td>
                                <td className="px-4 py-3">{v.combustivel ? rotuloComb[v.combustivel] || v.combustivel : <span className={`${SELO} ${S_AVISO}`}>a definir</span>}</td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                    {v.kml ? fmt(v.kml, 1) : '—'}{' '}
                                    {v.kml_origem ? <span className={`${SELO} ${v.kml_origem === 'abastecimentos' ? S_OK : S_MUDO}`}>{v.kml_origem === 'abastecimentos' ? 'real' : 'ref.'}</span> : null}
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">{v.rs_km !== null ? `R$ ${fmt(v.rs_km)}` : '—'}</td>
                                <td className="px-4 py-3 text-right">{v.litros ? fmt(v.litros, 1) : '—'}</td>
                                <td className="px-4 py-3 text-right font-extrabold whitespace-nowrap">{v.gasto_combustivel ? brl(v.gasto_combustivel) : '—'}</td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">{v.gasto_extras ? brl(v.gasto_extras) : '—'}</td>
                                <td className="px-4 py-3 text-right">{v.cupons || '—'}</td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">{v.ultimo_km ? `${v.ultimo_km.toLocaleString('pt-BR')} km` : '—'}</td>
                            </tr>
                        ))}
                        {dados ? (
                            <tr className="border-t-2 border-[#E3E8F0] font-extrabold dark:border-white/[0.12]">
                                <td className="px-4 py-3">Total</td>
                                <td />
                                <td />
                                <td />
                                <td className="px-4 py-3 text-right">{fmt(tot.l, 1)}</td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">{brl(tot.comb)}</td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">{brl(tot.ext)}</td>
                                <td />
                                <td />
                            </tr>
                        ) : null}
                    </tbody>
                </table>
            </div>
            <div className={NOTA}>
                <span>
                    Km/l real: do primeiro ao último tanque cheio dos últimos 180 dias. Sem cupons suficientes, vale o consumo de referência do cadastro do veículo (Configurações do
                    financeiro › Veículos). R$/km = preço do litro ÷ km/l + ARLA e aditivos por km. É esse valor que o painel Veículos e Rotas usa para o custo.
                </span>
            </div>
        </div>
    );
}
