'use client';

/**
 * Avaliação 2027 (/folha-avaliacao a partir de dezembro/2026) — Gestão · Folha de pagamento — 15/12/2026.
 *
 * Mesmas regras do rh_avaliacao_01.php: Famílias 25 · Gestão 25 · Aplicativo 35 · Veículos 15 (16/12/2026: o comercial
 * saiu da nota e virou o fator de vendas, que multiplica o prêmio dos plantonistas; meta e faixas na janela
 * "Meta e faixas", só a Gestão muda); faltas baixam o teto; advertência limita a postura em 2 e suspensão zera;
 * ocorrências graves (1 = metade do prêmio, 2 = sem prêmio); retrabalho da tanatopraxia; ajuste das partes
 * automáticas com motivo. Dezembro/2026 é o mês de teste (não muda o prêmio de janeiro; o fator é só mostrado).
 * Também acompanha o mês em andamento (prévia) e liga os cartões do rastreador às pessoas.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconAlertTriangle, IconCheck, IconChevronLeft, IconChevronRight, IconIdBadge2, IconPlus, IconRefresh, IconStars, IconTarget, IconTrash, IconX } from '@tabler/icons-react';
import { BOTAO_PAGINA, BOTAO_PAGINA_PRI, BOTAO_PAGINA_SEC, ROTULO_SECAO, TopoPagina } from '@/components/shell/ModuloHub';

type PilarK = 'familias' | 'gestor' | 'app' | 'veiculos';
type Proxima = { valor: number; fator: number; falta: number; rotulo: string } | null;
type Fator = {
    aplica: boolean;
    sem_meta: boolean;
    motivo: string | null;
    adaptacao: string | null;
    venda: number;
    meta: number;
    calculado: number | null;
    valor: number | null;
    faixa: string | null;
    proxima: Proxima;
    qtd_os: number;
};
type Marca = { valor: number; fator: number; rotulo: string };
type FaixaCfg = { pct: number; inicio: number; fim: number };
type FatorCfg = {
    meta: number;
    piso: number;
    faixas: FaixaCfg[];
    trava_pct: number;
    teto: number;
    sem_meta: number[];
    adaptacao: Record<string, string>;
    vale_de: string;
    proxima_revisao: string;
    versao: number | null;
    marcas: Marca[];
    ativo?: boolean;
};
type Item = { nome: string; valor: number | null; base: string };
type Pilar = { valor: number | null; sugerida: number | null; ajustada: boolean; motivo: string | null; base: string; nao_aplica?: boolean; itens?: Record<string, Item> };
type Linha = {
    colaborador_id: number;
    nome: string;
    usuario_id: number | null;
    funcao: 'agente' | 'tanato';
    premio: boolean;
    vendas_proprias?: boolean;
    fator?: Fator;
    nome_rastreador: string | null;
    pilares: Record<PilarK, Pilar>;
    nota_calculada: number | null;
    teto: number;
    nota_final: number | null;
    abaixo_minimo: boolean;
    avaliado: boolean;
    avaliado_em: string | null;
    criterios: Record<string, number>;
    faltas: number;
    advertencia: boolean;
    suspensao: boolean;
    retrabalho: number;
    ocorrencias: number;
    observacao: string | null;
    avisos: string[];
    det?: any;
};
type Criterio = { id: string; nome: string; desc: string; peso: number };
type Pesos = Record<PilarK, number> & { nota_minima: number };
type Ajuste = { valor: string; motivo: string };
type Form = {
    criterios: Record<string, number>;
    faltas: number;
    advertencia: boolean;
    suspensao: boolean;
    retrabalho: number;
    ocorrencias: number;
    ajustes: Record<string, Ajuste>;
    observacao: string;
};

const URL_API = 'https://api.planoassistencialintegrado.com.br/rh_avaliacao_01.php';
const PILARES: [PilarK, string][] = [
    ['familias', 'Famílias'],
    ['gestor', 'Gestão'],
    ['app', 'Aplicativo'],
    ['veiculos', 'Veículos'],
];
const AJUSTAVEIS: PilarK[] = ['familias', 'app', 'veiculos'];
const GRADE = 'lg:grid lg:grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(78px,1fr))_minmax(120px,1.2fr)_minmax(64px,0.7fr)_minmax(90px,1fr)_130px] lg:items-center lg:gap-2';
const NOME_ETAPA: Record<string, string> = {
    primeiro_atendimento: 'Primeiro atendimento',
    remocao: 'Remoção',
    preparacao: 'Preparação',
    apresentacao_corpo: 'Apresentação do corpo',
    cerimonia_horario: 'Cerimônia no horário',
    montagem_ambiente: 'Montagem do ambiente',
    sepultamento: 'Sepultamento',
};

class SessaoExpirada extends Error {}

async function api(acao: string, corpo?: Record<string, unknown>, extra = '') {
    const r = await fetch(`${URL_API}?action=${acao}${extra}${corpo ? '' : `&_=${Date.now()}`}`, {
        cache: 'no-store',
        credentials: 'include',
        ...(corpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {}),
    });
    if (r.status === 401) throw new SessaoExpirada('Sessão expirada.');
    const txt = (await r.text()).replace(/^﻿/, '').trim();
    let json: any = null;
    try {
        json = JSON.parse(txt);
    } catch {
        /* segue */
    }
    if (json?.need_login) throw new SessaoExpirada('Sessão expirada.');
    if (json == null) throw new Error('O servidor não respondeu como esperado. Tente de novo.');
    if (json.erro) throw new Error(json.msg || 'Não foi possível concluir. Tente de novo.');
    return json;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesBR = (ym: string) => {
    const [a, m] = ym.split('-');
    const n = MESES[Number(m) - 1] || '';
    return `${n.charAt(0).toUpperCase()}${n.slice(1)} de ${a}`;
};
const mesMais = (ym: string, n: number) => {
    const [a, m] = ym.split('-').map(Number);
    const t = a * 12 + (m - 1) + n;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const nota = (v?: number | null, casas = 1) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }));
const fat = (v?: number | null) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const NAO_CONTA: Record<string, string> = { site: 'Não conta: pedido do site', aurora: 'Não conta: pedido pela Aurora' };
const brl = (v?: number | null) => (v === null || v === undefined ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const dataHora = (s?: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}` : '');
function paraNumero(s: string): number | null {
    let t = String(s ?? '').replace(/%|\s/g, '');
    if (!t) return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    const n = Number(t);
    return Number.isFinite(n) ? n : NaN;
}
function ponderada(valores: Record<string, number | null>, pesos: Record<string, number>): number | null {
    let s = 0;
    let p = 0;
    Object.keys(pesos).forEach((k) => {
        const v = valores[k];
        if (v !== null && v !== undefined && pesos[k] > 0) {
            s += pesos[k] * v;
            p += pesos[k];
        }
    });
    return p ? s / p : null;
}

const CAMPO =
    'h-12 w-full rounded-xl border-0 bg-[#F1F4F8] px-3.5 text-[16px] text-[#313C55] outline-none placeholder:text-[#7A8396] focus:ring-2 focus:ring-[#3D6A99]/30 disabled:opacity-60 dark:bg-[#1C2334] dark:text-white';
const ROTULO = 'mb-1.5 block text-[12px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478] dark:text-[#AEB9CF]';
const BTN_SEC = `${BOTAO_PAGINA} ${BOTAO_PAGINA_SEC} disabled:opacity-40`;
const BTN_PRI = `${BOTAO_PAGINA} ${BOTAO_PAGINA_PRI} disabled:opacity-40`;
const BTN_PEQ =
    'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[#C9D1DE] bg-white px-3 text-[13.5px] font-extrabold text-[#313C55] hover:border-[#313C55] disabled:opacity-40 dark:border-white/[0.2] dark:bg-[#232B3F] dark:text-white';
const CARTAO = 'rounded-2xl border border-[#E3E8F0] bg-white shadow-sm dark:border-white/[0.12] dark:bg-[#232B3F]';
const SELO = 'inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[12px] font-bold';
const NOTA = 'flex items-start gap-2 rounded-xl bg-[#F6F8FB] px-3.5 py-3 text-[14px] leading-snug text-[#313C55] dark:bg-[#1C2334] dark:text-[#DDE3EE]';
const ERRO = 'rounded-xl bg-[#FDECEA] px-4 py-3 text-[14px] font-bold text-[#B42318] dark:bg-[#FF9C92]/10 dark:text-[#FF9C92]';
const S_OK = 'bg-[#EEF5D6] text-[#3F5A0A] dark:bg-[#B3CE52]/15 dark:text-[#CFE38A]';
const S_AB = 'bg-[#E9EFF6] text-[#2E5277] dark:bg-[#3D6A99]/25 dark:text-[#C9D8EA]';
const S_MUDO = 'bg-[#F1F4F8] text-[#5B6478] dark:bg-white/[0.08] dark:text-[#AEB9CF]';
const S_AVISO = 'bg-[#FCF3CC] text-[#7A5D00] dark:bg-[#F2CB3F]/15 dark:text-[#F2CB3F]';
const S_RUIM = 'bg-[#FDECEA] text-[#B42318] dark:bg-[#FF9C92]/10 dark:text-[#FF9C92]';
const SUB = 'text-[12.5px] text-[#5B6478] dark:text-[#AEB9CF]';
const LISTA = 'mt-2 max-h-[200px] overflow-y-auto rounded-xl border border-[#E3E8F0] dark:border-white/[0.08]';
const LINHA_LISTA = 'flex gap-3 border-t border-[#E3E8F0] px-3 py-2 text-[13.5px] first:border-t-0 dark:border-white/[0.08]';

function NoCorpo({ children }: { children: React.ReactNode }) {
    const [ok, setOk] = useState(false);
    useEffect(() => {
        setOk(true);
    }, []);
    return ok ? createPortal(children, document.body) : null;
}

function Janela({ titulo, sub, onFechar, rodape, children, largura = 'max-w-2xl' }: { titulo: string; sub?: React.ReactNode; onFechar: () => void; rodape?: React.ReactNode; children: React.ReactNode; largura?: string }) {
    useEffect(() => {
        const k = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onFechar();
        };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [onFechar]);
    return (
        <NoCorpo>
            <div
                data-pai-overlay
                role="dialog"
                aria-modal="true"
                aria-label={titulo}
                className="fixed inset-0 z-[70] flex items-end justify-center bg-[#313C55]/45 lg:items-center lg:p-6"
                onClick={(e) => {
                    if (e.target === e.currentTarget) onFechar();
                }}
            >
                <div className={`flex max-h-[90dvh] w-full ${largura} flex-col overflow-hidden rounded-t-3xl bg-white text-[#313C55] shadow-2xl dark:bg-[#232B3F] dark:text-white lg:rounded-2xl`}>
                    <div className="flex items-center gap-3 border-b border-[#E3E8F0] px-5 py-3.5 dark:border-white/[0.08]">
                        <div className="min-w-0 flex-1">
                            <h2 className="text-[18px] font-extrabold leading-tight">{titulo}</h2>
                            {sub ? <div className="mt-0.5 text-[13px] text-[#5B6478] dark:text-[#AEB9CF]">{sub}</div> : null}
                        </div>
                        <button type="button" onClick={onFechar} aria-label="Fechar" className="grid size-11 place-items-center rounded-xl hover:bg-[#EEF2F7] dark:hover:bg-white/[0.08]">
                            <IconX size={20} />
                        </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 [&>*]:shrink-0">{children}</div>
                    {rodape ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E3E8F0] bg-[#F6F8FB] px-5 py-3 dark:border-white/[0.08] dark:bg-[#1C2334] [&>*]:flex-1 lg:[&>*]:flex-none">{rodape}</div> : null}
                </div>
            </div>
        </NoCorpo>
    );
}

function Contador({ rotulo, valor, onChange, max = 31, disabled }: { rotulo: string; valor: number; onChange: (n: number) => void; max?: number; disabled?: boolean }) {
    return (
        <div>
            <span className={ROTULO}>{rotulo}</span>
            <div className="flex items-center gap-2">
                <button type="button" className={`${BTN_PEQ} size-11 px-0 text-[18px]`} disabled={disabled || valor <= 0} onClick={() => onChange(valor - 1)} aria-label={`Diminuir ${rotulo}`}>
                    −
                </button>
                <b className="min-w-[2ch] text-center text-[20px] tabular-nums">{valor}</b>
                <button type="button" className={`${BTN_PEQ} size-11 px-0 text-[18px]`} disabled={disabled || valor >= max} onClick={() => onChange(valor + 1)} aria-label={`Aumentar ${rotulo}`}>
                    +
                </button>
            </div>
        </div>
    );
}

function Marcar({ rotulo, ajuda, marcado, onChange, disabled }: { rotulo: string; ajuda?: string; marcado: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
    return (
        <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-[#E3E8F0] px-3 py-2.5 dark:border-white/[0.08]">
            <input type="checkbox" className="mt-0.5 size-5 accent-[#313C55]" checked={marcado} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
            <span className="text-[14px]">
                <b>{rotulo}</b>
                {ajuda ? <span className={`block ${SUB}`}>{ajuda}</span> : null}
            </span>
        </label>
    );
}

export default function Avaliacao2027({ comp, setComp, alternar }: { comp: string; setComp: (c: string) => void; alternar?: () => void }) {
    const [linhas, setLinhas] = useState<Linha[]>([]);
    const [pesos, setPesos] = useState<Pesos | null>(null);
    const [criterios, setCriterios] = useState<Criterio[]>([]);
    const [travada, setTravada] = useState(false);
    const [teste, setTeste] = useState(false);
    const [andamento, setAndamento] = useState(false);
    const [minFam, setMinFam] = useState(5);
    const [carregando, setCarregando] = useState(true);
    const [erroLista, setErroLista] = useState<string | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    const [det, setDet] = useState<Linha | null>(null);
    const [form, setForm] = useState<Form | null>(null);
    const [salvando, setSalvando] = useState(false);
    const [erroForm, setErroForm] = useState<string | null>(null);
    const [cartoesAberto, setCartoesAberto] = useState(false);
    const [fatorCfg, setFatorCfg] = useState<FatorCfg | null>(null);
    const [fatorVale, setFatorVale] = useState(false);
    const [podeConfig, setPodeConfig] = useState(false);
    const [fatorAberto, setFatorAberto] = useState(false);

    const tratarErro = (e: any, padrao: string, set: (m: string) => void) => {
        if (e instanceof SessaoExpirada) {
            window.location.href = '/login';
            return;
        }
        set(e?.message || padrao);
    };

    const carregar = useCallback(async (c: string) => {
        setCarregando(true);
        setErroLista(null);
        try {
            const j = await api('painel', undefined, `&competencia=${c}`);
            const d = j.dados || {};
            setLinhas(Array.isArray(d.linhas) ? d.linhas : []);
            setPesos(d.pesos || null);
            setCriterios(Array.isArray(d.criterios) ? d.criterios : []);
            setTravada(!!d.travada);
            setTeste(!!d.teste);
            setAndamento(!!d.em_andamento);
            setMinFam(Number(d.min_familias) || 5);
            setFatorCfg(d.fator || null);
            setFatorVale(!!d.fator_vale_premio);
            setPodeConfig(!!d.pode_config);
        } catch (e: any) {
            tratarErro(e, 'Não foi possível carregar a avaliação.', setErroLista);
        } finally {
            setCarregando(false);
        }
    }, []);

    useEffect(() => {
        void carregar(comp);
    }, [carregar, comp]);

    useEffect(() => {
        if (!aviso) return;
        const t = window.setTimeout(() => setAviso(null), 5000);
        return () => window.clearTimeout(t);
    }, [aviso]);

    const bloqueada = travada && !teste;

    const abrir = async (l: Linha) => {
        setErroForm(null);
        setDet(l);
        const aj: Record<string, Ajuste> = {};
        AJUSTAVEIS.forEach((k) => (aj[k] = l.pilares[k].ajustada ? { valor: String(l.pilares[k].valor ?? '').replace('.', ','), motivo: l.pilares[k].motivo || '' } : { valor: '', motivo: '' }));
        setForm({
            criterios: { ...(l.criterios || {}) },
            faltas: l.faltas || 0,
            advertencia: !!l.advertencia,
            suspensao: !!l.suspensao,
            retrabalho: l.retrabalho || 0,
            ocorrencias: l.ocorrencias || 0,
            ajustes: aj,
            observacao: l.observacao || '',
        });
        try {
            const j = await api('detalhe', undefined, `&competencia=${comp}&colaborador_id=${l.colaborador_id}`);
            setDet(j.dados.linha);
        } catch (e: any) {
            tratarErro(e, 'Não foi possível abrir o detalhe.', setErroForm);
        }
    };
    const fechar = useCallback(() => {
        setDet(null);
        setForm(null);
    }, []);

    /* prévia da nota com o que está na janela */
    const previa = useMemo(() => {
        if (!det || !form || !pesos) return null;
        let pts = 0;
        let max = 0;
        criterios.forEach((c) => {
            let n = form.criterios[c.id];
            if (!(n >= 1 && n <= 5)) return;
            if (c.id === 'postura') n = form.suspensao ? 0 : form.advertencia ? Math.min(n, 2) : n;
            pts += c.peso * n;
            max += c.peso * 5;
        });
        const val: Record<string, number | null> = {};
        PILARES.forEach(([k]) => (val[k] = det.pilares[k].sugerida ?? null));
        val.gestor = max ? (pts / max) * 100 : null;
        AJUSTAVEIS.forEach((k) => {
            const a = paraNumero(form.ajustes[k]?.valor || '');
            if (a !== null && !Number.isNaN(a)) val[k] = a;
        });
        const p: Record<string, number> = {};
        PILARES.forEach(([k]) => (p[k] = pesos[k]));
        const calc = ponderada(val, p);
        const teto = Math.max(0, 100 - 10 * form.faltas);
        return { val, calc, teto, final: calc === null ? null : Math.min(calc, teto) };
    }, [det, form, pesos, criterios]);

    const salvar = async () => {
        if (!det || !form) return;
        const falta = criterios.find((c) => !(form.criterios[c.id] >= 1));
        if (falta) return setErroForm(`Dê a nota de 1 a 5 em "${falta.nome}".`);
        const ajustes: Record<string, { valor: number; motivo: string } | null> = {};
        for (const k of AJUSTAVEIS) {
            const a = form.ajustes[k];
            if (!a?.valor.trim()) {
                ajustes[k] = null;
                continue;
            }
            const v = paraNumero(a.valor);
            if (v === null || Number.isNaN(v) || v < 0 || v > 100) return setErroForm('A nota ajustada vai de 0 a 100.');
            if (!a.motivo.trim()) return setErroForm('Informe o motivo de cada nota ajustada.');
            ajustes[k] = { valor: v, motivo: a.motivo.trim() };
        }
        if ((form.ocorrencias > 0 || form.advertencia || form.suspensao) && !form.observacao.trim()) return setErroForm('Descreva na observação a ocorrência, a advertência ou a suspensão.');
        setSalvando(true);
        setErroForm(null);
        try {
            const j = await api('salvar', {
                competencia: comp,
                colaborador_id: det.colaborador_id,
                criterios: form.criterios,
                faltas: form.faltas,
                advertencia: form.advertencia,
                suspensao: form.suspensao,
                retrabalho: form.retrabalho,
                ocorrencias: form.ocorrencias,
                ajustes,
                observacao: form.observacao.trim(),
            });
            setAviso(j.msg);
            fechar();
            await carregar(comp);
        } catch (e: any) {
            tratarErro(e, 'Não foi possível salvar.', setErroForm);
        } finally {
            setSalvando(false);
        }
    };

    const avaliados = linhas.filter((l) => l.avaliado).length;
    const notaCor = (v: number | null) => (v === null ? '' : pesos && v < pesos.nota_minima ? 'text-[#B42318] dark:text-[#FF9C92]' : '');
    const d = det?.det;

    return (
        <div className="min-h-[100dvh] bg-[#F6F8FB] pb-[calc(6rem+env(safe-area-inset-bottom))] text-[#313C55] [contain:inline-size] dark:bg-[#161C2A] dark:text-white lg:pb-12">
            <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
                <div className="mb-5">
                    <TopoPagina
                        Icone={IconStars}
                        titulo="Avaliação"
                        acoes={
                            <>
                                <button type="button" className={BTN_SEC} onClick={() => setFatorAberto(true)}>
                                    <IconTarget size={18} /> Meta e faixas
                                </button>
                                <button type="button" className={BTN_SEC} onClick={() => setCartoesAberto(true)}>
                                    <IconIdBadge2 size={18} /> Cartões do rastreador
                                </button>
                                {alternar ? (
                                    <button type="button" className={BTN_SEC} onClick={alternar}>
                                        Ver a avaliação antiga
                                    </button>
                                ) : null}
                            </>
                        }
                    />
                </div>

                <div className="mb-4 flex flex-wrap items-center gap-2">
                    <button type="button" className={`${BTN_PEQ} size-11 px-0`} aria-label="Mês anterior" disabled={comp <= '2026-12'} onClick={() => setComp(mesMais(comp, -1))}>
                        <IconChevronLeft size={20} />
                    </button>
                    <div className="min-w-[170px] text-center text-[17px] font-extrabold">{mesBR(comp)}</div>
                    <button type="button" className={`${BTN_PEQ} size-11 px-0`} aria-label="Mês seguinte" onClick={() => setComp(mesMais(comp, 1))}>
                        <IconChevronRight size={20} />
                    </button>
                    {teste ? <span className={`${SELO} ${S_AB}`}>Mês de teste: não muda o prêmio</span> : null}
                    {andamento ? <span className={`${SELO} ${S_AVISO}`}>Em andamento: prévia</span> : null}
                    <span className={`${SELO} ${bloqueada ? S_AB : avaliados === linhas.length && linhas.length ? S_OK : S_MUDO}`}>
                        {bloqueada ? 'Travada: prêmio liberado' : `${avaliados} de ${linhas.length} avaliado(s)`}
                    </span>
                    <button type="button" className={`${BTN_PEQ} ml-auto size-11 px-0`} aria-label="Atualizar" onClick={() => void carregar(comp)}>
                        <IconRefresh size={18} />
                    </button>
                </div>

                {aviso ? <div className={`mb-3 rounded-xl px-4 py-3 text-[14px] font-bold ${S_OK}`}>{aviso}</div> : null}
                {erroLista ? <div className={`${ERRO} mb-3`}>{erroLista}</div> : null}

                {pesos ? (
                    <div className={`${NOTA} mb-4`}>
                        <span>
                            Pesos: famílias {pesos.familias}% · gestão {pesos.gestor}% · aplicativo {pesos.app}% · veículos {pesos.veiculos}%. Nota mínima para receber o prêmio: {pesos.nota_minima}. Parte sem dado ou que
                            não se aplica fica fora e os pesos das outras se redistribuem. Cada falta sem justificativa tira 10 do teto.
                            {fatorCfg ? (
                                <>
                                    {' '}
                                    Fator de vendas: meta de {brl(fatorCfg.meta)} no mês, de {fat(fatorCfg.piso)} a {fat(fatorCfg.teto)}; prêmio = prêmio do mês × nota × fator.{' '}
                                    {fatorVale ? 'Vale no prêmio deste mês.' : 'Neste mês o fator é só mostrado: não muda o prêmio.'} Próxima revisão da meta: {mesBR(fatorCfg.proxima_revisao)}.
                                </>
                            ) : null}
                        </span>
                    </div>
                ) : null}

                {carregando ? (
                    <div className={`${CARTAO} p-6 text-center text-[14px] text-[#5B6478]`}>Carregando…</div>
                ) : !linhas.length ? (
                    <div className={`${CARTAO} p-6 text-center text-[14px] text-[#5B6478] dark:text-[#AEB9CF]`}>Ninguém avaliado neste mês (Regras de pagamento).</div>
                ) : (
                    <div className={`${CARTAO} overflow-hidden`}>
                        <div className={`hidden bg-[#F6F8FB] px-4 py-2.5 text-right text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-[#5B6478] dark:bg-[#1C2334] dark:text-[#AEB9CF] ${GRADE}`}>
                            <span className="text-left">Pessoa</span>
                            {PILARES.map(([k, r]) => (
                                <span key={k}>
                                    {r}
                                    {pesos ? <span className="block font-bold normal-case tracking-normal">{pesos[k]}%</span> : null}
                                </span>
                            ))}
                            <span>Fator de vendas</span>
                            <span>Teto</span>
                            <span>Nota final</span>
                            <span className="text-left">Situação</span>
                        </div>
                        {linhas.map((l) => (
                            <button
                                key={l.colaborador_id}
                                type="button"
                                onClick={() => void abrir(l)}
                                className={`grid w-full grid-cols-3 gap-x-3 gap-y-1 border-t border-[#E3E8F0] px-4 py-3 text-left text-[14px] first:border-t-0 hover:bg-[#F6F8FB] dark:border-white/[0.08] dark:hover:bg-white/[0.04] lg:first:border-t ${GRADE}`}
                            >
                                <span className="col-span-3 min-w-0 lg:col-span-1">
                                    <b className="block break-words">{l.nome}</b>
                                    <span className={SUB}>
                                        {l.funcao === 'tanato' ? 'Tanatopraxia · sem prêmio' : l.vendas_proprias ? 'Comissão das próprias vendas · sem prêmio' : 'Agente'}
                                        {l.avisos.length ? ` · ${l.avisos[0]}` : ''}
                                    </span>
                                </span>
                                {PILARES.map(([k, r]) => (
                                    <span key={k} className="flex items-baseline justify-between gap-2 tabular-nums lg:block lg:text-right">
                                        <span className={`lg:hidden ${SUB} font-bold`}>{r}</span>
                                        <span className={l.pilares[k].valor === null ? 'text-[#98A1B3]' : ''}>
                                            {l.pilares[k].nao_aplica ? 'n/a' : nota(l.pilares[k].valor)}
                                            {l.pilares[k].ajustada ? <span className={`ml-1 ${SUB}`}>aj.</span> : null}
                                        </span>
                                    </span>
                                ))}
                                <span className="col-span-3 flex items-baseline justify-between gap-2 tabular-nums lg:col-span-1 lg:block lg:text-right">
                                    <span className={`lg:hidden ${SUB} font-bold`}>Fator de vendas</span>
                                    {l.fator?.aplica ? (
                                        <span>
                                            <b className={l.fator.adaptacao ? '' : (l.fator.valor ?? 1) < 1 ? 'text-[#B42318] dark:text-[#FF9C92]' : 'text-[#3F5A0A] dark:text-[#CFE38A]'}>{fat(l.fator.valor)}</b>
                                            <span className={`block ${SUB}`}>{l.fator.adaptacao ? 'adaptação' : brl(l.fator.venda)}</span>
                                        </span>
                                    ) : (
                                        <span className="text-[#98A1B3]">{l.fator?.sem_meta ? 'sem meta' : '—'}</span>
                                    )}
                                </span>
                                <span className="flex items-baseline justify-between gap-2 tabular-nums lg:block lg:text-right">
                                    <span className={`lg:hidden ${SUB} font-bold`}>Teto</span>
                                    <span className={l.teto < 100 ? 'font-bold text-[#B42318] dark:text-[#FF9C92]' : 'text-[#98A1B3]'}>{nota(l.teto, 0)}</span>
                                </span>
                                <span className="flex items-baseline justify-between gap-2 lg:block lg:text-right">
                                    <span className={`lg:hidden ${SUB} font-bold`}>Nota final</span>
                                    <b className={`text-[16px] tabular-nums ${notaCor(l.nota_final)}`}>{nota(l.nota_final)}</b>
                                </span>
                                <span className="col-span-3 flex flex-wrap items-center gap-1 lg:col-span-1">
                                    {l.ocorrencias ? <span className={`${SELO} ${S_RUIM}`}>{l.ocorrencias} ocorrência(s)</span> : null}
                                    {l.avaliado ? (
                                        <span className={`${SELO} ${l.abaixo_minimo ? S_RUIM : S_OK}`}>{l.abaixo_minimo ? 'Abaixo da mínima' : 'Avaliado'}</span>
                                    ) : (
                                        <span className={`${SELO} ${S_AVISO}`}>{andamento ? 'Prévia' : 'Pendente'}</span>
                                    )}
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {det && form ? (
                <Janela
                    titulo={det.nome}
                    sub={`${mesBR(comp)} · ${det.funcao === 'tanato' ? 'Tanatopraxia' : 'Agente'} · nota ${nota(previa?.final ?? null)}${pesos && previa?.final != null && previa.final < pesos.nota_minima ? ' (abaixo da mínima)' : ''}`}
                    onFechar={fechar}
                    largura="max-w-3xl"
                    rodape={
                        <>
                            <button type="button" className={BTN_SEC} onClick={fechar}>
                                Voltar
                            </button>
                            {!bloqueada ? (
                                <button type="button" className={BTN_PRI} disabled={salvando} onClick={() => void salvar()}>
                                    <IconCheck size={18} /> {salvando ? 'Salvando…' : 'Salvar avaliação'}
                                </button>
                            ) : null}
                        </>
                    }
                >
                    <div className="flex flex-col gap-5">
                        {bloqueada ? <div className={`${NOTA} ${S_AB}`}>O prêmio deste mês já foi liberado: a avaliação só pode ser vista.</div> : null}
                        {erroForm ? <div className={ERRO}>{erroForm}</div> : null}
                        {det.avisos.length ? (
                            <div className={`${NOTA} ${S_AVISO}`}>
                                <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
                                <span>{det.avisos.join(' · ')}</span>
                            </div>
                        ) : null}

                        {/* resumo */}
                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F6F8FB] p-3 text-[13px] tabular-nums dark:bg-[#1C2334] sm:grid-cols-7">
                            {PILARES.map(([k, r]) => (
                                <span key={k}>
                                    {r} {pesos ? `(${pesos[k]}%)` : ''}
                                    <b className="block text-[15px]">{det.pilares[k].nao_aplica ? 'n/a' : nota(previa?.val[k] ?? null)}</b>
                                </span>
                            ))}
                            <span>
                                Fator
                                <b className="block text-[15px]">{det.fator?.aplica ? fat(det.fator.valor) : 'n/a'}</b>
                            </span>
                            <span>
                                Teto
                                <b className="block text-[15px]">{nota(previa?.teto ?? 100, 0)}</b>
                            </span>
                            <span>
                                Nota final
                                <b className="block text-[17px]">{nota(previa?.final ?? null)}</b>
                            </span>
                        </div>

                        {/* famílias */}
                        <section>
                            <div className={`${ROTULO_SECAO} mb-1`}>Famílias · automática</div>
                            <div className={SUB}>
                                {det.pilares.familias.base}. Mínimo de {minFam} avaliações. Metade é a nota geral dos atendimentos e metade a nota dele por etapa comparada com a média da etapa.
                            </div>
                            {d?.familias ? (
                                <>
                                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                        {Object.entries(d.familias.tipos || {}).map(([t, v]: [string, any]) => (
                                            <div key={t} className="rounded-xl border border-[#E3E8F0] p-3 text-[13.5px] dark:border-white/[0.08]">
                                                <b>{t === 'pos_atendimento' ? 'Pós-atendimento' : 'Visita'}</b> · {v.avaliacoes} avaliação(ões)
                                                <span className={`block ${SUB}`}>
                                                    geral {nota(v.geral, 2)} · relativa {nota(v.relativa, 2)} · nota {nota(v.nota)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className={LISTA}>
                                        {Object.entries(d.familias.etapas || {}).map(([c, v]: [string, any]) => (
                                            <div key={c} className={LINHA_LISTA}>
                                                <span className="min-w-0 flex-1">{NOME_ETAPA[c] || c}</span>
                                                <b className="tabular-nums">{nota(v, 2)} de 5</b>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            ) : null}
                        </section>

                        {/* gestão */}
                        <section>
                            <div className={`${ROTULO_SECAO} mb-2`}>Avaliação da Gestão · nota de 1 a 5</div>
                            <div className="flex flex-col gap-3">
                                {criterios.map((c) => (
                                    <div key={c.id} className="rounded-xl border border-[#E3E8F0] p-3 dark:border-white/[0.08]">
                                        <b className="text-[14.5px]">{c.nome}</b>
                                        {c.desc ? <div className={`${SUB} mb-2`}>{c.desc}</div> : null}
                                        <div className="grid grid-cols-5 gap-1.5">
                                            {[1, 2, 3, 4, 5].map((n) => (
                                                <button
                                                    key={n}
                                                    type="button"
                                                    disabled={bloqueada}
                                                    aria-pressed={form.criterios[c.id] === n}
                                                    onClick={() => setForm({ ...form, criterios: { ...form.criterios, [c.id]: n } })}
                                                    className={`min-h-11 rounded-xl text-[15px] font-extrabold ${form.criterios[c.id] === n ? 'bg-[#313C55] text-white dark:bg-[#F2CB3F] dark:text-[#313C55]' : 'bg-[#F1F4F8] text-[#313C55] dark:bg-white/[0.08] dark:text-white'}`}
                                                >
                                                    {n}
                                                </button>
                                            ))}
                                        </div>
                                        {c.id === 'postura' && (form.advertencia || form.suspensao) ? (
                                            <div className={`${SUB} mt-1.5 font-bold text-[#B42318] dark:text-[#FF9C92]`}>{form.suspensao ? 'Suspensão no mês: este critério conta 0.' : 'Advertência no mês: este critério conta no máximo 2.'}</div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* faltas, disciplina e ocorrências */}
                        <section>
                            <div className={`${ROTULO_SECAO} mb-2`}>Faltas, disciplina e ocorrências</div>
                            <div className="grid gap-3 sm:grid-cols-3">
                                <Contador rotulo="Faltas sem justificativa" valor={form.faltas} onChange={(n) => setForm({ ...form, faltas: n })} disabled={bloqueada} />
                                <Contador rotulo="Ocorrências graves" valor={form.ocorrencias} max={9} onChange={(n) => setForm({ ...form, ocorrencias: n })} disabled={bloqueada} />
                                {det.funcao === 'tanato' ? <Contador rotulo="Retrabalhos" valor={form.retrabalho} max={99} onChange={(n) => setForm({ ...form, retrabalho: n })} disabled={bloqueada} /> : null}
                            </div>
                            <div className={`${SUB} mt-1.5`}>
                                Atestado e faltas previstas em lei não entram. Atraso na entrada do turno: a Gestão considera aqui. 1 ocorrência grave corta metade do prêmio; 2 ou mais cortam tudo.
                                {det.funcao === 'tanato' ? ' Cada retrabalho tira 25 do item Retrabalho no Aplicativo.' : ''}
                            </div>
                            <div className="mt-3 grid gap-2 sm:grid-cols-2">
                                <Marcar rotulo="Advertência no mês" ajuda="Postura e apresentação no máximo 2" marcado={form.advertencia} disabled={bloqueada} onChange={(v) => setForm({ ...form, advertencia: v })} />
                                <Marcar rotulo="Suspensão no mês" ajuda="Postura e apresentação conta 0" marcado={form.suspensao} disabled={bloqueada} onChange={(v) => setForm({ ...form, suspensao: v })} />
                            </div>
                            <label className="mt-3 block">
                                <span className={ROTULO}>Observação</span>
                                <textarea
                                    className={`${CAMPO} h-auto min-h-[88px] py-3`}
                                    maxLength={1000}
                                    disabled={bloqueada}
                                    value={form.observacao}
                                    onChange={(e) => setForm({ ...form, observacao: e.target.value })}
                                    placeholder="Obrigatória com ocorrência, advertência ou suspensão. Não aparece para o colaborador."
                                />
                            </label>
                        </section>

                        {/* vendas e fator */}
                        {det.funcao === 'agente' && det.fator ? (
                            <section>
                                <div className={`${ROTULO_SECAO} mb-1`}>Vendas do mês e fator · não entra na nota</div>
                                {det.fator.aplica ? (
                                    <>
                                        <BarraVendas fator={det.fator} marcas={fatorCfg?.marcas || []} />
                                        <div className={`${SUB} mt-2`}>
                                            Vendeu {brl(det.fator.venda)} em {det.fator.qtd_os} OS · meta {brl(det.fator.meta)} · {det.fator.faixa} · fator {fat(det.fator.calculado)}
                                            {det.fator.adaptacao ? ` (período de adaptação até ${mesBR(det.fator.adaptacao)}: vale 1,00)` : ''}
                                            {det.fator.proxima ? ` · faltam ${brl(det.fator.proxima.falta)} para ${det.fator.proxima.rotulo === 'Meta' ? 'a meta' : det.fator.proxima.rotulo === 'Máximo' ? 'o fator máximo' : `a faixa ${det.fator.proxima.rotulo}`} (${fat(det.fator.proxima.fator)})` : ''}.
                                            {fatorVale ? '' : ' Neste mês o fator é só mostrado.'}
                                        </div>
                                    </>
                                ) : (
                                    <div className={SUB}>
                                        Sem fator: {det.fator.motivo || 'sem meta de venda'}. Vendeu {brl(det.fator.venda)} no mês.
                                    </div>
                                )}
                                {d?.vendas?.os?.length ? (
                                    <div className={LISTA}>
                                        {d.vendas.os.map((o: any) => (
                                            <div key={o.os_id} className={`${LINHA_LISTA} ${o.nao_conta ? 'opacity-60' : ''}`}>
                                                <span className="min-w-0 flex-1 break-words">
                                                    {o.numero_os} · {o.tipo}
                                                    <span className={`block ${SUB}`}>
                                                        {o.data ? o.data.split('-').reverse().join('/') : ''}
                                                        {o.nao_conta ? ` · ${NAO_CONTA[o.nao_conta] || 'Não conta'}` : ''}
                                                    </span>
                                                </span>
                                                <b className={`tabular-nums ${o.nao_conta ? 'line-through' : ''}`}>{brl(o.valor)}</b>
                                            </div>
                                        ))}
                                    </div>
                                ) : null}
                            </section>
                        ) : null}

                        {/* aplicativo */}
                        <section>
                            <div className={`${ROTULO_SECAO} mb-1`}>Aplicativo · sugerida {nota(det.pilares.app.sugerida)}</div>
                            <div className={LISTA}>
                                {Object.entries(det.pilares.app.itens || {}).map(([k, it]) => (
                                    <div key={k} className={LINHA_LISTA}>
                                        <span className="min-w-0 flex-1">
                                            {it.nome}
                                            <span className={`block ${SUB}`}>{it.base}</span>
                                        </span>
                                        <b className="tabular-nums">{nota(it.valor, 0)}</b>
                                    </div>
                                ))}
                            </div>
                            {d?.app?.pendencias?.length ? (
                                <div className={LISTA}>
                                    {d.app.pendencias.map((p: any) => (
                                        <div key={p.atendimento_id} className={LINHA_LISTA}>
                                            <span className="min-w-0 flex-1 break-words">
                                                {p.falecido || `Atendimento #${p.atendimento_id}`}
                                                <span className={`block ${SUB}`}>{p.problemas.map((x: any) => x.texto).join(' · ')}</span>
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            ) : null}
                        </section>

                        {/* veículos */}
                        <section>
                            <div className={`${ROTULO_SECAO} mb-1`}>Veículos · sugerida {nota(det.pilares.veiculos.sugerida)}</div>
                            <div className={SUB}>
                                {det.pilares.veiculos.base}. Cartão: {det.nome_rastreador || 'não ligado'}.
                            </div>
                            {d?.veiculos?.excessos?.length || d?.veiculos?.sem_cartao?.length ? (
                                <div className={LISTA}>
                                    {(d.veiculos.excessos || []).map((e: any) => (
                                        <div key={`e-${e.placa}-${e.dh}`} className={LINHA_LISTA}>
                                            <span className="min-w-0 flex-1 break-words">
                                                Excesso · {dataHora(e.dh)}
                                                <span className={`block ${SUB}`}>{[e.local, e.placa].filter(Boolean).join(' · ')}</span>
                                            </span>
                                            <b className="tabular-nums">{e.vel} km/h</b>
                                        </div>
                                    ))}
                                    {(d.veiculos.sem_cartao || []).map((s: any) => (
                                        <div key={`s-${s.placa}-${s.ini}`} className={LINHA_LISTA}>
                                            <span className="min-w-0 flex-1 break-words">
                                                Sem cartão · {dataHora(s.ini)}
                                                <span className={`block ${SUB}`}>
                                                    {s.etapa} · {d.nomes?.[s.atendimento_id] || `atendimento #${s.atendimento_id}`} · {s.placa}
                                                </span>
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            ) : null}
                        </section>

                        {/* ajustes */}
                        <section>
                            <div className={`${ROTULO_SECAO} mb-2`}>Ajustar nota sugerida (opcional)</div>
                            <div className="flex flex-col gap-2">
                                {AJUSTAVEIS.filter((k) => !det.pilares[k].nao_aplica).map((k) => (
                                    <div key={k} className="grid gap-2 sm:grid-cols-[120px_110px_minmax(0,1fr)] sm:items-center">
                                        <b className="text-[14px]">{PILARES.find((p) => p[0] === k)?.[1]}</b>
                                        <input
                                            className={CAMPO}
                                            inputMode="decimal"
                                            disabled={bloqueada}
                                            placeholder={nota(det.pilares[k].sugerida)}
                                            value={form.ajustes[k]?.valor || ''}
                                            onChange={(e) => setForm({ ...form, ajustes: { ...form.ajustes, [k]: { ...(form.ajustes[k] || { motivo: '' }), valor: e.target.value } } })}
                                        />
                                        <input
                                            className={CAMPO}
                                            maxLength={200}
                                            disabled={bloqueada}
                                            placeholder="Motivo do ajuste"
                                            value={form.ajustes[k]?.motivo || ''}
                                            onChange={(e) => setForm({ ...form, ajustes: { ...form.ajustes, [k]: { ...(form.ajustes[k] || { valor: '' }), motivo: e.target.value } } })}
                                        />
                                    </div>
                                ))}
                            </div>
                        </section>
                    </div>
                </Janela>
            ) : null}

            {cartoesAberto ? <JanelaCartoes onFechar={() => setCartoesAberto(false)} onMudou={() => void carregar(comp)} /> : null}
            {fatorAberto ? <JanelaFator comp={comp} onFechar={() => setFatorAberto(false)} onMudou={() => void carregar(comp)} /> : null}
        </div>
    );
}

/* ============================== cartões do rastreador ============================== */

function JanelaCartoes({ onFechar, onMudou }: { onFechar: () => void; onMudou: () => void }) {
    const [cartoes, setCartoes] = useState<{ cartao: string; posicoes: number; ultima: string; colaborador_id: number | null }[]>([]);
    const [cols, setCols] = useState<{ id: number; nome: string }[]>([]);
    const [erro, setErro] = useState<string | null>(null);
    const [msg, setMsg] = useState<string | null>(null);
    const [carregando, setCarregando] = useState(true);

    const carregar = useCallback(async () => {
        setCarregando(true);
        try {
            const j = await api('cartoes');
            setCartoes(j.dados.cartoes || []);
            setCols(j.dados.colaboradores || []);
        } catch (e: any) {
            setErro(e?.message || 'Não foi possível carregar os cartões.');
        } finally {
            setCarregando(false);
        }
    }, []);

    useEffect(() => {
        void carregar();
    }, [carregar]);

    const ligar = async (cartao: string, colaborador_id: number | null) => {
        setErro(null);
        try {
            const j = await api('cartao_vincular', { cartao, colaborador_id });
            setMsg(j.msg);
            await carregar();
            onMudou();
        } catch (e: any) {
            setErro(e?.message || 'Não foi possível salvar.');
        }
    };

    return (
        <Janela
            titulo="Cartões do rastreador"
            sub="Cartões usados nos últimos 90 dias. Ligue cada cartão à pessoa que o usa; cartões de reserva podem ficar sem dono."
            onFechar={onFechar}
            rodape={
                <button type="button" className={BTN_SEC} onClick={onFechar}>
                    Voltar
                </button>
            }
        >
            {erro ? <div className={`${ERRO} mb-3`}>{erro}</div> : null}
            {msg ? <div className={`mb-3 rounded-xl px-4 py-3 text-[14px] font-bold ${S_OK}`}>{msg}</div> : null}
            {carregando ? (
                <div className={SUB}>Carregando…</div>
            ) : (
                <div className="flex flex-col gap-2">
                    {cartoes.map((c) => (
                        <div key={c.cartao} className="grid gap-2 rounded-xl border border-[#E3E8F0] p-3 dark:border-white/[0.08] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                            <span className="min-w-0 break-words">
                                <b>{c.cartao}</b>
                                <span className={`block ${SUB}`}>
                                    {c.posicoes.toLocaleString('pt-BR')} posições · última {dataHora(c.ultima)}
                                </span>
                            </span>
                            <select className={CAMPO} value={c.colaborador_id ?? ''} onChange={(e) => void ligar(c.cartao, e.target.value ? Number(e.target.value) : null)}>
                                <option value="">Sem dono</option>
                                {cols.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.nome}
                                    </option>
                                ))}
                            </select>
                        </div>
                    ))}
                </div>
            )}
        </Janela>
    );
}

/* ============================== vendas: barra com as marcas da meta ============================== */

function BarraVendas({ fator, marcas }: { fator: Fator; marcas: Marca[] }) {
    const topo = Math.max(...marcas.map((m) => m.valor), fator.venda, 1) * 1.12;
    const pct = (v: number) => `${Math.min(100, (v / topo) * 100)}%`;
    return (
        <div className="pb-9 pt-2">
            <div className="relative h-4 rounded-full bg-[#E3E8F0] dark:bg-white/[0.1]" role="img" aria-label={`Vendeu ${brl(fator.venda)} de uma meta de ${brl(fator.meta)}`}>
                <div className={`absolute inset-y-0 left-0 rounded-full ${fator.venda >= fator.meta ? 'bg-[#B3CE52]' : 'bg-[#3D6A99]'}`} style={{ width: pct(fator.venda) }} />
                {marcas.map((m) => (
                    <div key={m.rotulo} className="absolute -top-1 h-6 w-0.5 bg-[#313C55] dark:bg-white" style={{ left: pct(m.valor) }}>
                        <span className="absolute left-1/2 top-7 -translate-x-1/2 whitespace-nowrap text-[11.5px] font-bold text-[#5B6478] dark:text-[#AEB9CF]">
                            {m.rotulo} · {fat(m.fator)}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

/* ============================== meta e faixas do fator (Gestão) ============================== */

type CfgForm = { vale_de: string; meta: string; piso: string; teto: string; trava_pct: string; faixas: { pct: string; inicio: string; fim: string }[]; proxima_revisao: string; sem_meta: number[]; adaptacao: Record<string, string>; motivo: string };

function JanelaFator({ comp, onFechar, onMudou }: { comp: string; onFechar: () => void; onMudou: () => void }) {
    const [cfg, setCfg] = useState<FatorCfg | null>(null);
    const [hist, setHist] = useState<{ versao: number; vale_de: string; meta: number; proxima_revisao: string | null; motivo: string | null; criado_em: string | null; criado_por: string | null }[]>([]);
    const [cols, setCols] = useState<{ id: number; nome: string }[]>([]);
    const [pode, setPode] = useState(false);
    const [f, setF] = useState<CfgForm | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const [msg, setMsg] = useState<string | null>(null);
    const [salvando, setSalvando] = useState(false);
    const txt = (n: number) => String(n).replace('.', ',');

    const carregar = useCallback(async () => {
        try {
            const j = await api('fator', undefined, `&competencia=${comp}`);
            const c: FatorCfg = j.dados.config;
            setCfg(c);
            setHist(j.dados.historico || []);
            setCols(j.dados.colaboradores || []);
            setPode(!!j.dados.pode_config);
            const inicio = comp > (c.vale_de || '') ? comp : c.vale_de;
            setF({
                vale_de: inicio,
                meta: txt(c.meta),
                piso: txt(c.piso),
                teto: txt(c.teto),
                trava_pct: txt(c.trava_pct),
                faixas: c.faixas.map((x) => ({ pct: txt(x.pct), inicio: txt(x.inicio), fim: txt(x.fim) })),
                proxima_revisao: c.proxima_revisao,
                sem_meta: c.sem_meta || [],
                adaptacao: { ...(c.adaptacao || {}) },
                motivo: '',
            });
        } catch (e: any) {
            setErro(e?.message || 'Não foi possível carregar a meta.');
        }
    }, [comp]);

    useEffect(() => {
        void carregar();
    }, [carregar]);

    const salvar = async () => {
        if (!f) return;
        const n = (v: string) => paraNumero(v);
        const meta = n(f.meta);
        if (meta === null || Number.isNaN(meta)) return setErro('Informe a meta do mês.');
        if (!f.motivo.trim()) return setErro('Informe o motivo da mudança (fica no histórico).');
        setSalvando(true);
        setErro(null);
        try {
            const j = await api('fator_salvar', {
                vale_de: f.vale_de,
                meta,
                piso: n(f.piso),
                teto: n(f.teto),
                trava_pct: n(f.trava_pct),
                faixas: f.faixas.map((x) => ({ pct: n(x.pct), inicio: n(x.inicio), fim: n(x.fim) })),
                proxima_revisao: f.proxima_revisao,
                sem_meta: f.sem_meta,
                adaptacao: Object.fromEntries(Object.entries(f.adaptacao).filter(([, v]) => /^\d{4}-\d{2}$/.test(v))),
                motivo: f.motivo.trim(),
            });
            setMsg(j.msg);
            await carregar();
            onMudou();
        } catch (e: any) {
            setErro(e?.message || 'Não foi possível salvar.');
        } finally {
            setSalvando(false);
        }
    };

    const dis = !pode;
    return (
        <Janela
            titulo="Meta e faixas do fator de vendas"
            sub={cfg ? `Vale em ${mesBR(comp)}: versão ${cfg.versao ?? 'padrão'}, desde ${mesBR(cfg.vale_de)} · próxima revisão em ${mesBR(cfg.proxima_revisao)}` : undefined}
            onFechar={onFechar}
            largura="max-w-3xl"
            rodape={
                <>
                    <button type="button" className={BTN_SEC} onClick={onFechar}>
                        Voltar
                    </button>
                    {pode ? (
                        <button type="button" className={BTN_PRI} disabled={salvando || !f} onClick={() => void salvar()}>
                            <IconCheck size={18} /> {salvando ? 'Salvando…' : 'Salvar nova versão'}
                        </button>
                    ) : null}
                </>
            }
        >
            {erro ? <div className={`${ERRO} mb-3`}>{erro}</div> : null}
            {msg ? <div className={`mb-3 rounded-xl px-4 py-3 text-[14px] font-bold ${S_OK}`}>{msg}</div> : null}
            {!f ? (
                <div className={SUB}>Carregando…</div>
            ) : (
                <div className="flex flex-col gap-5">
                    {!pode ? <div className={`${NOTA} ${S_AB}`}>Só a Gestão muda a meta e as faixas.</div> : null}
                    <div className={NOTA}>
                        <span>
                            Abaixo da meta o fator vai do piso até 1,00, proporcional à venda. Ao bater a meta salta para o início da primeira faixa e cresce até o fim dela; cada faixa seguinte começa numa porcentagem acima da
                            meta. A partir da trava o fator fica no teto. Cada mudança vira uma versão nova, com motivo e data de revisão.
                        </span>
                    </div>
                    <section className="grid gap-3 sm:grid-cols-3">
                        <label>
                            <span className={ROTULO}>Vale a partir de</span>
                            <input type="month" className={CAMPO} disabled={dis} value={f.vale_de} onChange={(e) => setF({ ...f, vale_de: e.target.value })} />
                        </label>
                        <label>
                            <span className={ROTULO}>Meta do mês (R$)</span>
                            <input className={CAMPO} inputMode="decimal" disabled={dis} value={f.meta} onChange={(e) => setF({ ...f, meta: e.target.value })} />
                        </label>
                        <label>
                            <span className={ROTULO}>Próxima revisão</span>
                            <input type="month" className={CAMPO} disabled={dis} value={f.proxima_revisao} onChange={(e) => setF({ ...f, proxima_revisao: e.target.value })} />
                        </label>
                        <label>
                            <span className={ROTULO}>Piso (venda zero)</span>
                            <input className={CAMPO} inputMode="decimal" disabled={dis} value={f.piso} onChange={(e) => setF({ ...f, piso: e.target.value })} />
                        </label>
                        <label>
                            <span className={ROTULO}>Trava (% acima da meta)</span>
                            <input className={CAMPO} inputMode="decimal" disabled={dis} value={f.trava_pct} onChange={(e) => setF({ ...f, trava_pct: e.target.value })} />
                        </label>
                        <label>
                            <span className={ROTULO}>Teto do fator</span>
                            <input className={CAMPO} inputMode="decimal" disabled={dis} value={f.teto} onChange={(e) => setF({ ...f, teto: e.target.value })} />
                        </label>
                    </section>

                    <section>
                        <div className={`${ROTULO_SECAO} mb-2`}>Faixas</div>
                        <div className="flex flex-col gap-2">
                            {f.faixas.map((x, i) => (
                                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_44px] items-end gap-2">
                                    <label>
                                        <span className={ROTULO}>{i === 0 ? 'Começa na meta (%)' : '% acima da meta'}</span>
                                        <input className={CAMPO} inputMode="decimal" disabled={dis || i === 0} value={x.pct} onChange={(e) => setF({ ...f, faixas: f.faixas.map((y, k) => (k === i ? { ...y, pct: e.target.value } : y)) })} />
                                    </label>
                                    <label>
                                        <span className={ROTULO}>Fator no início</span>
                                        <input className={CAMPO} inputMode="decimal" disabled={dis} value={x.inicio} onChange={(e) => setF({ ...f, faixas: f.faixas.map((y, k) => (k === i ? { ...y, inicio: e.target.value } : y)) })} />
                                    </label>
                                    <label>
                                        <span className={ROTULO}>Fator no fim</span>
                                        <input className={CAMPO} inputMode="decimal" disabled={dis} value={x.fim} onChange={(e) => setF({ ...f, faixas: f.faixas.map((y, k) => (k === i ? { ...y, fim: e.target.value } : y)) })} />
                                    </label>
                                    <button type="button" className={`${BTN_PEQ} size-11 px-0`} aria-label="Tirar a faixa" disabled={dis || i === 0} onClick={() => setF({ ...f, faixas: f.faixas.filter((_, k) => k !== i) })}>
                                        <IconTrash size={18} />
                                    </button>
                                </div>
                            ))}
                        </div>
                        {pode ? (
                            <button type="button" className={`${BTN_SEC} mt-2`} onClick={() => setF({ ...f, faixas: [...f.faixas, { pct: '', inicio: '', fim: '' }] })}>
                                <IconPlus size={18} /> Acrescentar faixa
                            </button>
                        ) : null}
                    </section>

                    <section>
                        <div className={`${ROTULO_SECAO} mb-2`}>Pessoas</div>
                        <div className={`${SUB} mb-2`}>Sem meta: recebe o prêmio sem fator (ex.: apoio). Adaptação: o fator fica em 1,00 até o mês escolhido (inclusive).</div>
                        <div className="flex flex-col gap-2">
                            {cols.map((c) => {
                                const sem = f.sem_meta.includes(c.id);
                                return (
                                    <div key={c.id} className="grid gap-2 rounded-xl border border-[#E3E8F0] p-3 dark:border-white/[0.08] sm:grid-cols-[minmax(0,1fr)_170px_190px] sm:items-center">
                                        <b className="min-w-0 break-words text-[14px]">{c.nome}</b>
                                        <Marcar rotulo="Sem meta" marcado={sem} disabled={dis} onChange={(v) => setF({ ...f, sem_meta: v ? [...f.sem_meta, c.id] : f.sem_meta.filter((x) => x !== c.id) })} />
                                        <label>
                                            <span className={ROTULO}>Adaptação até</span>
                                            <input
                                                type="month"
                                                className={CAMPO}
                                                disabled={dis || sem}
                                                value={f.adaptacao[String(c.id)] || ''}
                                                onChange={(e) => setF({ ...f, adaptacao: { ...f.adaptacao, [String(c.id)]: e.target.value } })}
                                            />
                                        </label>
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    {pode ? (
                        <label className="block">
                            <span className={ROTULO}>Motivo da mudança</span>
                            <input className={CAMPO} maxLength={300} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder="Ex.: revisão trimestral, Felipe em adaptação" />
                        </label>
                    ) : null}

                    <section>
                        <div className={`${ROTULO_SECAO} mb-1`}>Histórico das versões</div>
                        {hist.length ? (
                            <div className={LISTA}>
                                {hist.map((h) => (
                                    <div key={h.versao} className={LINHA_LISTA}>
                                        <span className="min-w-0 flex-1 break-words">
                                            Versão {h.versao} · desde {mesBR(h.vale_de)} · meta {brl(h.meta)}
                                            <span className={`block ${SUB}`}>
                                                {[h.motivo, h.proxima_revisao ? `revisão em ${mesBR(h.proxima_revisao)}` : null, h.criado_por, h.criado_em ? dataHora(h.criado_em) : null].filter(Boolean).join(' · ')}
                                            </span>
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className={SUB}>Nenhuma versão salva: vale a regra padrão (meta de R$ 22.500, saltos 1,10 e 1,25, trava 1,35).</div>
                        )}
                    </section>
                </div>
            )}
        </Janela>
    );
}
