'use client';

/**
 * Ponto de Recebimento (/ponto) — tela simples do celular para os pontos externos (Darci, Verbena…). 08/12/2026.
 * Back-end: ponto_01.php. Entra quem tem o usuário ligado a um ponto em Financeiro › Configurações › Pontos.
 * Receber mensalidade (dinheiro com foto do canhoto, ou Pix para o PAI com QR na tela), enviar repasse e ver o caixa do mês.
 * O lançamento não é baixa: vai para o escritório conferir (Conciliação dos pontos, /pontos).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { IconArrowLeft, IconArrowUp, IconCamera, IconCash, IconCheck, IconCopy, IconListDetails, IconRefresh, IconSearch, IconX } from '@tabler/icons-react';
import { api, brl, dataBR, mensagemErro, SessaoExpirada, useAviso } from '../../contas-pagar/components/fin';

export const URL_P = 'https://api.planoassistencialintegrado.com.br/ponto_01.php';

/* ============================== tipos ============================== */

type ParcelaUny = { id: number; parcela: string; vencimento: string; valor: number; vencida: boolean; presa: string | null };
type Contrato = { contrato: string; titular: string; plano: string; cidade: string; parcelas: ParcelaUny[] };
type Achado = { contrato: string; titular: string; plano: string; cidade: string };
type Receb = {
    id: number; contrato: string; titular: string; forma: 'DINHEIRO' | 'PIX'; valor: number; situacao: string; recebido_em: string;
    parcelas: { parcela: string; vencimento: string; valor: number }[]; motivo: string | null; cancel_pedido: string | null;
};
type Repasse = { id: number; tipo: 'DEPOSITO' | 'PIX' | 'SEDE'; valor: number; valor_conferido: number | null; informado_em: string; situacao: string; motivo: string | null };
export type Acerto = {
    competencia: string; fechado: boolean; saldo_anterior: number; grupos: { valor: number; quantidade: number; total: number }[]; quantidade: number;
    total: number; dinheiro: number; pix: number; comissao: number; comissao_regra: string; ajudas: { nome: string; valor: number }[]; total_ajudas: number;
    repasses_conferidos: number; repasses_pendentes: number; saldo: number; falta_repassar: number; pendencias: string[];
};
type Visao = { ponto_id: number; pontos: { id: number; nome: string; cidade: string }[] };
type Meu = { ponto: { nome: string; cidade: string }; nome: string; com_voce: number; acerto: Acerto; recebimentos: Receb[]; repasses: Repasse[]; visao?: Visao | null };
type Tela = 'inicio' | 'receber' | 'repasse' | 'caixa';

/* ============================== envio ============================== */

/** POST com foto (multipart: dados em JSON + foto) ou só JSON. */
async function enviar(acao: string, dados: Record<string, unknown>, foto?: Blob | null) {
    if (!foto) return api(URL_P, acao, dados);
    const fd = new FormData();
    fd.append('dados', JSON.stringify(dados));
    fd.append('foto', foto, 'foto.jpg');
    const r = await fetch(`${URL_P}?action=${acao}`, { method: 'POST', body: fd, credentials: 'include', cache: 'no-store' });
    if (r.status === 401) throw new SessaoExpirada('Sessão expirada.');
    const j = await r.json().catch(() => null);
    if (j?.need_login) throw new SessaoExpirada('Sessão expirada.');
    if (!j) throw new Error('O servidor não respondeu como esperado. Tente de novo.');
    if (j.erro) throw new Error(j.msg || 'Não foi possível concluir. Tente de novo.');
    return j;
}

/** Diminui a foto (lado maior 1600 px, JPEG) para subir rápido no 4G. Se o navegador não abrir a imagem, manda a original. */
async function reduzirFoto(f: File): Promise<Blob> {
    try {
        const bmp = await createImageBitmap(f);
        const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * escala);
        c.height = Math.round(bmp.height * escala);
        c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
        const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
        return b ?? f;
    } catch {
        return f;
    }
}

/* ============================== estilos ============================== */

const BTN_GRANDE = 'flex min-h-[64px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-[19px] font-extrabold transition active:scale-[.99] disabled:opacity-40';
const CARTAO_P = 'rounded-2xl border border-[#E3E8F0] bg-white p-4 dark:border-white/[0.12] dark:bg-[#232B3F]';
const ROT = 'text-[15px] font-extrabold';
const CAMPO_G = 'h-14 w-full rounded-2xl border-2 border-[#E3E8F0] bg-white px-4 text-[18px] font-bold text-[#313C55] outline-none focus:border-[#00AEEC] dark:border-white/[0.15] dark:bg-[#1C2334] dark:text-white';
const mesBR = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;
const quando = (dt: string) => `${dataBR(dt)} ${dt.slice(11, 16)}`;

export const SITUACAO: Record<string, { txt: string; cor: string }> = {
    PIX_PEND: { txt: 'Pix aguardando pagamento', cor: 'text-[#7A5D00]' },
    PIX_PAGO: { txt: 'Pix pago', cor: 'text-[#12805C]' },
    PIX_CANC: { txt: 'Pix cancelado', cor: 'text-[#5B6478]' },
    INFORMADA: { txt: 'Enviado ao escritório', cor: 'text-[#7A5D00]' },
    CONFERIDA: { txt: 'Conferido', cor: 'text-[#2E5277]' },
    BAIXADA: { txt: 'Baixado', cor: 'text-[#12805C]' },
    RECUSADA: { txt: 'Recusado', cor: 'text-[#B42318]' },
    CANCELADA: { txt: 'Cancelado', cor: 'text-[#5B6478]' },
    PENDENTE: { txt: 'Aguardando conferência', cor: 'text-[#7A5D00]' },
    CONFERIDO: { txt: 'Conferido', cor: 'text-[#12805C]' },
    RECUSADO: { txt: 'Recusado', cor: 'text-[#B42318]' },
};
const TIPO_REPASSE = { DEPOSITO: 'Depósito na conta do PAI', PIX: 'Pix para a conta do PAI', SEDE: 'Entregue na sede' } as const;

/* ============================== página ============================== */

export function TelaPonto() {
    const [tela, setTela] = useState<Tela>('inicio');
    const [d, setD] = useState<Meu | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const [semPonto, setSemPonto] = useState<{ escritorio: boolean } | null>(null);
    const [ver, setVer] = useState(0); // 09/12/2026: Gestão escolhe o ponto que quer ver (só ver)
    const { avisar, aviso } = useAviso();

    const carregar = useCallback(async () => {
        try {
            const r = await fetch(`${URL_P}?action=meu${ver ? `&ver=${ver}` : ''}&_=${Date.now()}`, { credentials: 'include', cache: 'no-store' });
            if (r.status === 401) throw new SessaoExpirada('Sessão expirada.');
            const j = await r.json();
            if (j?.need_login) throw new SessaoExpirada('Sessão expirada.');
            if (j?.sem_ponto) {
                setSemPonto({ escritorio: !!j.escritorio });
                return;
            }
            if (j?.erro) throw new Error(j.msg);
            setD(j.dados);
            setErro(null);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível carregar. Confira a internet e tente de novo.');
            if (m) setErro(m);
        }
    }, [ver]);
    useEffect(() => {
        void carregar();
    }, [carregar]);
    const soVer = !!d?.visao;

    const ir = (t: Tela) => {
        setTela(t);
        window.scrollTo({ top: 0 });
    };
    const voltar = () => {
        ir('inicio');
        void carregar();
    };

    if (semPonto) {
        return (
            <div className="mx-auto max-w-md p-5">
                <div className={CARTAO_P}>
                    <p className="text-[17px] font-bold">Seu usuário não está ligado a um ponto de recebimento.</p>
                    <p className="mt-2 text-[15px] text-[#5B6478]">Peça ao escritório para ligar em Financeiro › Configurações › Pontos de recebimento.</p>
                    {semPonto.escritorio ? (
                        <Link href="/pontos" className="mt-4 inline-block font-extrabold text-[#00739E] underline">
                            Abrir a Conciliação dos pontos
                        </Link>
                    ) : null}
                </div>
            </div>
        );
    }

    return (
        <div className="mx-auto -mt-2 flex max-w-md flex-col gap-4 pb-10 text-[#313C55] dark:text-white">
            {erro ? (
                <div className="rounded-2xl bg-[#FDECEA] p-4 text-[16px] font-bold text-[#B42318]">
                    {erro}
                    <button type="button" className="mt-3 flex items-center gap-2 underline" onClick={() => void carregar()}>
                        <IconRefresh size={18} /> Tentar de novo
                    </button>
                </div>
            ) : null}
            {!d && !erro ? <div className="p-6 text-center text-[17px] font-bold text-[#5B6478]">Carregando…</div> : null}
            {d?.visao ? (
                <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#F2CB3F] bg-[#FFF7D6] p-3 text-[#313C55] dark:bg-[#F2CB3F]/10 dark:text-white">
                    <div className="text-[14px] font-extrabold">
                        Vendo como: {d.ponto.nome} · {d.ponto.cidade}
                    </div>
                    <select
                        className="h-11 w-full rounded-xl border-0 bg-white px-3 text-[15px] font-bold text-[#313C55] dark:bg-[#232B3F] dark:text-white"
                        value={d.visao.ponto_id}
                        onChange={(e) => {
                            setVer(Number(e.target.value));
                            setTela('inicio');
                        }}
                        aria-label="Ponto"
                    >
                        {d.visao.pontos.map((p) => (
                            <option key={p.id} value={p.id}>
                                {p.nome} · {p.cidade}
                            </option>
                        ))}
                    </select>
                    <div className="text-[13px]">Só para ver (Gestão): receber, enviar repasse e “Lancei errado” ficam desligados.</div>
                </div>
            ) : null}
            {d && tela === 'inicio' ? <Inicio d={d} ir={ir} soVer={soVer} /> : null}
            {d && tela === 'receber' ? <Receber voltar={voltar} avisar={avisar} /> : null}
            {d && tela === 'repasse' ? <EnviarRepasse d={d} voltar={voltar} avisar={avisar} /> : null}
            {d && tela === 'caixa' ? <MeuCaixa d={d} voltar={voltar} avisar={avisar} recarregar={carregar} soVer={soVer} /> : null}
            {aviso}
        </div>
    );
}

function Cabecalho({ titulo, sub, voltar }: { titulo: string; sub?: string; voltar?: () => void }) {
    return (
        <div className="flex items-center gap-3 rounded-2xl bg-[#313C55] p-4 text-white">
            {voltar ? (
                <button type="button" aria-label="Voltar" onClick={voltar} className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/10">
                    <IconArrowLeft size={26} />
                </button>
            ) : null}
            <div className="min-w-0">
                <h1 className="text-[23px] font-extrabold leading-tight">{titulo}</h1>
                {sub ? <div className="text-[14px] text-[#D6DCE8]">{sub}</div> : null}
            </div>
        </div>
    );
}

/* ============================== início ============================== */

function Inicio({ d, ir, soVer = false }: { d: Meu; ir: (t: Tela) => void; soVer?: boolean }) {
    return (
        <>
            <div className="rounded-2xl bg-[#313C55] p-5 text-white">
                <div className="text-[13px] font-extrabold uppercase tracking-[0.06em] text-[#F2CB3F]">PAI Conecta · {d.ponto.nome}</div>
                <h1 className="mt-1 text-[28px] font-extrabold">Olá, {d.nome}</h1>
                <div className="mt-4 rounded-xl bg-white/10 p-4">
                    <div className="text-[15px] text-[#D6DCE8]">Dinheiro com você agora</div>
                    <div className="text-[34px] font-extrabold leading-tight">{brl(d.com_voce)}</div>
                    <div className="text-[14px] text-[#D6DCE8]">
                        {mesBR(d.acerto.competencia)}: {d.acerto.quantidade} mensalidade{d.acerto.quantidade === 1 ? '' : 's'}
                    </div>
                </div>
            </div>
            <button type="button" disabled={soVer} className={`${BTN_GRANDE} min-h-[84px] justify-start bg-[#00AEEC] text-[#0B2433] disabled:opacity-40`} onClick={() => ir('receber')}>
                <IconCash size={38} />
                <span className="flex flex-col items-start leading-tight">
                    <span className="text-[22px]">Receber mensalidade</span>
                    <span className="text-[14px] font-bold">Dinheiro ou Pix para o PAI</span>
                </span>
            </button>
            <button type="button" disabled={soVer} className={`${BTN_GRANDE} min-h-[84px] justify-start bg-[#F2CB3F] text-[#313C55] disabled:opacity-40`} onClick={() => ir('repasse')}>
                <IconArrowUp size={38} />
                <span className="flex flex-col items-start leading-tight">
                    <span className="text-[22px]">Enviar repasse</span>
                    <span className="text-[14px] font-bold">Depósito, Pix ou entrega na sede</span>
                </span>
            </button>
            <button type="button" className={`${BTN_GRANDE} min-h-[84px] justify-start border-2 border-[#E3E8F0] bg-white text-[#313C55] dark:border-white/[0.15] dark:bg-[#232B3F] dark:text-white`} onClick={() => ir('caixa')}>
                <IconListDetails size={38} />
                <span className="flex flex-col items-start leading-tight">
                    <span className="text-[22px]">Meu caixa</span>
                    <span className="text-[14px] font-bold text-[#5B6478] dark:text-[#AEB9CF]">Acerto do mês e lançamentos</span>
                </span>
            </button>
            {d.recebimentos.length ? (
                <>
                    <div className="mt-1 text-[16px] font-extrabold">Últimos lançamentos</div>
                    <div className={`${CARTAO_P} p-0`}>
                        {d.recebimentos.slice(0, 5).map((r) => (
                            <LinhaReceb key={r.id} r={r} />
                        ))}
                    </div>
                </>
            ) : null}
        </>
    );
}

function LinhaReceb({ r, acao }: { r: Receb; acao?: React.ReactNode }) {
    const s = SITUACAO[r.situacao] ?? { txt: r.situacao, cor: '' };
    return (
        <div className="flex items-start justify-between gap-3 border-b border-[#EEF2F7] px-4 py-3 last:border-0 dark:border-white/[0.06]">
            <div className="min-w-0">
                <div className="truncate text-[16px] font-bold">{r.titular || `Contrato ${r.contrato}`}</div>
                <div className="text-[13.5px] text-[#5B6478] dark:text-[#AEB9CF]">
                    {quando(r.recebido_em)} · {r.parcelas.length} parcela{r.parcelas.length === 1 ? '' : 's'} · {r.forma === 'PIX' ? 'Pix PAI' : 'Dinheiro'}
                </div>
                {r.situacao === 'RECUSADA' && r.motivo ? <div className="text-[13.5px] font-bold text-[#B42318]">Motivo: {r.motivo}</div> : null}
                {r.cancel_pedido ? <div className="text-[13.5px] font-bold text-[#7A5D00]">Cancelamento pedido</div> : null}
                {acao}
            </div>
            <div className="shrink-0 text-right">
                <div className="text-[16px] font-extrabold">{brl(r.valor)}</div>
                <div className={`text-[12.5px] font-extrabold ${s.cor}`}>{s.txt}</div>
            </div>
        </div>
    );
}

/* ============================== receber ============================== */

function Receber({ voltar, avisar }: { voltar: () => void; avisar: (m: string) => void }) {
    const [q, setQ] = useState('');
    const [achados, setAchados] = useState<Achado[] | null>(null);
    const [k, setK] = useState<Contrato | null>(null);
    const [sel, setSel] = useState<Record<number, boolean>>({});
    const [forma, setForma] = useState<'DINHEIRO' | 'PIX' | null>(null);
    const [foto, setFoto] = useState<{ blob: Blob; url: string } | null>(null);
    const [pix, setPix] = useState<{ id: number; valor: number; qr_base64: string; copia_cola: string } | null>(null);
    const [pago, setPago] = useState<number | null>(null);
    const [ocupado, setOcupado] = useState(false);
    const [erro, setErro] = useState<string | null>(null);
    const camera = useRef<HTMLInputElement>(null);

    const buscar = async () => {
        setErro(null);
        setOcupado(true);
        setAchados(null);
        try {
            const j = await api(URL_P, 'buscar', undefined, `&q=${encodeURIComponent(q.trim())}`);
            setAchados(j.dados);
            if (j.dados.length === 1) await abrir(j.dados[0].contrato);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível buscar.');
            if (m) setErro(m);
        } finally {
            setOcupado(false);
        }
    };
    const abrir = async (num: string) => {
        setErro(null);
        setOcupado(true);
        try {
            const j = await api(URL_P, 'contrato', undefined, `&n=${encodeURIComponent(num)}`);
            const c: Contrato = j.dados;
            setK(c);
            const s: Record<number, boolean> = {};
            c.parcelas.forEach((p) => {
                if (p.vencida && !p.presa) s[p.id] = true;
            });
            setSel(s);
            setForma(null);
            setFoto(null);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível abrir o contrato.');
            if (m) setErro(m);
        } finally {
            setOcupado(false);
        }
    };

    const marcadas = k ? k.parcelas.filter((p) => sel[p.id]) : [];
    const total = marcadas.reduce((s, p) => s + p.valor, 0);

    const confirmar = async () => {
        if (!k || !forma) return;
        setErro(null);
        setOcupado(true);
        try {
            const j = await enviar('receber', { contrato: k.contrato, parcelas: marcadas.map((p) => p.id), forma }, forma === 'DINHEIRO' ? foto?.blob : null);
            if (forma === 'PIX') setPix(j.dados);
            else setPago(j.dados.valor);
        } catch (e: any) {
            const m = mensagemErro(e, 'Não foi possível enviar.');
            if (m) setErro(m);
        } finally {
            setOcupado(false);
        }
    };

    // Pix: confere a cada 5 segundos se o cliente pagou
    useEffect(() => {
        if (!pix) return;
        const t = setInterval(async () => {
            try {
                const j = await api(URL_P, 'pix_situacao', { id: pix.id });
                if (j.dados.situacao === 'PIX_PAGO') {
                    setPago(pix.valor);
                    setPix(null);
                } else if (j.dados.situacao === 'PIX_CANC') {
                    setPix(null);
                    setErro('O Pix expirou ou foi cancelado. Gere outro se o cliente ainda for pagar.');
                }
            } catch {
                /* tenta de novo no próximo ciclo */
            }
        }, 5000);
        return () => clearInterval(t);
    }, [pix]);

    if (pago !== null) {
        return (
            <>
                <Cabecalho titulo="Receber mensalidade" voltar={voltar} />
                <div className="rounded-2xl bg-[#E5F5EE] p-6 text-center text-[#0E5E44]">
                    <IconCheck size={56} className="mx-auto" />
                    <div className="mt-2 text-[24px] font-extrabold">Pronto! {brl(pago)}</div>
                    <div className="mt-1 text-[16px]">{forma === 'PIX' ? 'O cliente pagou o Pix direto para o PAI.' : 'Recebimento enviado ao escritório para conferir.'}</div>
                </div>
                <button type="button" className={`${BTN_GRANDE} bg-[#00AEEC] text-[#0B2433]`} onClick={() => { setPago(null); setK(null); setAchados(null); setQ(''); }}>
                    Receber outra mensalidade
                </button>
                <button type="button" className={`${BTN_GRANDE} border-2 border-[#E3E8F0] bg-white`} onClick={voltar}>
                    Voltar ao início
                </button>
            </>
        );
    }

    if (pix) {
        return (
            <>
                <Cabecalho titulo="Pix para o PAI" sub={k ? `${k.titular} · contrato ${k.contrato}` : undefined} />
                <div className={`${CARTAO_P} flex flex-col items-center gap-3 text-center`}>
                    <div className="text-[18px] font-extrabold">Peça ao cliente para pagar {brl(pix.valor)}</div>
                    {pix.qr_base64 ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={pix.qr_base64.startsWith('data:') ? pix.qr_base64 : `data:image/png;base64,${pix.qr_base64}`} alt="QR Code do Pix" className="size-64" />
                    ) : null}
                    <button
                        type="button"
                        className={`${BTN_GRANDE} min-h-[52px] border-2 border-[#E3E8F0] bg-white text-[16px]`}
                        onClick={() => {
                            void navigator.clipboard?.writeText(pix.copia_cola);
                            avisar('Código Pix copiado.');
                        }}
                    >
                        <IconCopy size={20} /> Copiar código Pix
                    </button>
                    <div className="flex items-center gap-2 text-[15px] font-bold text-[#7A5D00]">
                        <IconRefresh size={18} className="animate-spin" /> Aguardando o pagamento…
                    </div>
                </div>
                <button
                    type="button"
                    className={`${BTN_GRANDE} border-2 border-[#E3E8F0] bg-white text-[#B42318]`}
                    onClick={async () => {
                        try {
                            await api(URL_P, 'pix_cancelar', { id: pix.id });
                        } catch {
                            /* segue */
                        }
                        setPix(null);
                    }}
                >
                    <IconX size={22} /> O cliente desistiu
                </button>
            </>
        );
    }

    return (
        <>
            <Cabecalho titulo="Receber mensalidade" voltar={voltar} />
            {erro ? <div className="rounded-2xl bg-[#FDECEA] p-4 text-[16px] font-bold text-[#B42318]">{erro}</div> : null}

            {!k ? (
                <div className="flex flex-col gap-3">
                    <label htmlFor="busca" className={ROT}>
                        1. Quem está pagando?
                    </label>
                    <input
                        id="busca"
                        className={CAMPO_G}
                        placeholder="Nome ou número do contrato"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && q.trim()) void buscar();
                        }}
                        autoComplete="off"
                    />
                    <button type="button" className={`${BTN_GRANDE} bg-[#313C55] text-white`} disabled={ocupado || q.trim().length < 2} onClick={() => void buscar()}>
                        <IconSearch size={22} /> {ocupado ? 'Buscando…' : 'Buscar'}
                    </button>
                    {achados && achados.length === 0 ? <div className="text-[16px] font-bold text-[#5B6478]">Nenhum contrato encontrado.</div> : null}
                    {achados && achados.length > 1
                        ? achados.map((a) => (
                              <button key={a.contrato} type="button" className={`${CARTAO_P} text-left`} onClick={() => void abrir(a.contrato)} disabled={ocupado}>
                                  <div className="text-[17px] font-extrabold">{a.titular}</div>
                                  <div className="text-[14px] text-[#5B6478]">
                                      Contrato {a.contrato}
                                      {a.plano ? ` · ${a.plano}` : ''}
                                      {a.cidade ? ` · ${a.cidade}` : ''}
                                  </div>
                              </button>
                          ))
                        : null}
                </div>
            ) : (
                <>
                    <div className="rounded-2xl border-2 border-[#313C55] bg-white p-4 dark:bg-[#232B3F]">
                        <div className="text-[19px] font-extrabold">{k.titular}</div>
                        <div className="text-[14.5px] text-[#5B6478] dark:text-[#AEB9CF]">
                            Contrato {k.contrato}
                            {k.plano ? ` · ${k.plano}` : ''}
                        </div>
                        <button type="button" className="mt-1 text-[14px] font-bold text-[#00739E] underline" onClick={() => { setK(null); setForma(null); setFoto(null); }}>
                            Trocar contrato
                        </button>
                    </div>

                    <div className="flex flex-col gap-2">
                        <div className={ROT}>2. Quais parcelas?</div>
                        {k.parcelas.length === 0 ? <div className="text-[16px] font-bold text-[#12805C]">Este contrato não tem mensalidade em aberto.</div> : null}
                        {k.parcelas.map((p) => {
                            const on = !!sel[p.id];
                            return (
                                <button
                                    key={p.id}
                                    type="button"
                                    disabled={!!p.presa}
                                    onClick={() => setSel({ ...sel, [p.id]: !on })}
                                    className={`flex min-h-[60px] items-center gap-3 rounded-2xl border-2 px-4 py-2 text-left disabled:opacity-50 ${on ? 'border-[#00AEEC] bg-[#E6F7FE] dark:bg-[#14344A]' : 'border-[#E3E8F0] bg-white dark:border-white/[0.15] dark:bg-[#232B3F]'}`}
                                >
                                    <span className={`grid size-8 shrink-0 place-items-center rounded-lg border-2 border-[#313C55] ${on ? 'bg-[#313C55] text-white' : ''}`}>{on ? <IconCheck size={20} /> : null}</span>
                                    <span className="flex min-w-0 flex-1 flex-col">
                                        <span className="text-[17px] font-extrabold">Vence {dataBR(p.vencimento)}</span>
                                        <span className={`text-[13.5px] font-bold ${p.presa ? 'text-[#5B6478]' : p.vencida ? 'text-[#B42318]' : 'text-[#5B6478]'}`}>
                                            {p.presa ?? (p.vencida ? 'Vencida' : 'A vencer')}
                                        </span>
                                    </span>
                                    <span className="text-[18px] font-extrabold">{brl(p.valor)}</span>
                                </button>
                            );
                        })}
                    </div>

                    {marcadas.length ? (
                        <div className="flex flex-col gap-2">
                            <div className={ROT}>3. Como pagou?</div>
                            {(['DINHEIRO', 'PIX'] as const).map((f) => (
                                <button
                                    key={f}
                                    type="button"
                                    onClick={() => setForma(f)}
                                    className={`flex min-h-[60px] flex-col items-start justify-center rounded-2xl border-2 px-4 py-2 text-left ${forma === f ? 'border-[#C99A00] bg-[#FFF7D6] dark:bg-[#F2CB3F]/15' : 'border-[#E3E8F0] bg-white dark:border-white/[0.15] dark:bg-[#232B3F]'}`}
                                >
                                    <span className="text-[18px] font-extrabold">{f === 'DINHEIRO' ? 'Dinheiro' : 'Pix para o PAI'}</span>
                                    <span className="text-[13.5px] text-[#5B6478] dark:text-[#AEB9CF]">
                                        {f === 'DINHEIRO' ? 'Carimbe o carnê e tire a foto do canhoto' : 'Mostra o QR na tela; o cliente paga direto para a empresa'}
                                    </span>
                                </button>
                            ))}
                        </div>
                    ) : null}

                    {forma === 'DINHEIRO' ? (
                        <div className="flex flex-col gap-2">
                            <div className={ROT}>4. Foto do canhoto carimbado</div>
                            {foto ? (
                                <div className="relative">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={foto.url} alt="Foto do canhoto" className="max-h-72 w-full rounded-2xl object-contain bg-[#F6F8FB]" />
                                    <button type="button" className="mt-2 text-[15px] font-bold text-[#00739E] underline" onClick={() => camera.current?.click()}>
                                        Tirar outra foto
                                    </button>
                                </div>
                            ) : (
                                <button type="button" onClick={() => camera.current?.click()} className="flex h-28 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-[#00AEEC] bg-[#E6F7FE] text-[18px] font-extrabold dark:bg-[#14344A]">
                                    <IconCamera size={34} /> Tirar foto
                                </button>
                            )}
                            <input
                                ref={camera}
                                type="file"
                                accept="image/*"
                                capture="environment"
                                className="hidden"
                                onChange={async (e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = '';
                                    if (!f) return;
                                    const b = await reduzirFoto(f);
                                    setFoto({ blob: b, url: URL.createObjectURL(b) });
                                }}
                            />
                        </div>
                    ) : null}

                    {forma ? (
                        <>
                            <button
                                type="button"
                                className={`${BTN_GRANDE} bg-[#12805C] text-white`}
                                disabled={ocupado || !marcadas.length || (forma === 'DINHEIRO' && !foto)}
                                onClick={() => void confirmar()}
                            >
                                {ocupado ? 'Enviando…' : forma === 'PIX' ? `Mostrar QR Pix · ${brl(total)}` : `Confirmar ${brl(total)}`}
                            </button>
                            <div className="text-center text-[14px] text-[#5B6478]">Depois de enviado, só o escritório cancela.</div>
                        </>
                    ) : null}
                </>
            )}
        </>
    );
}

/* ============================== repasse ============================== */

function EnviarRepasse({ d, voltar, avisar }: { d: Meu; voltar: () => void; avisar: (m: string) => void }) {
    const [tipo, setTipo] = useState<'DEPOSITO' | 'PIX' | 'SEDE' | null>(null);
    const [valor, setValor] = useState('');
    const [foto, setFoto] = useState<{ blob: Blob; url: string } | null>(null);
    const [ocupado, setOcupado] = useState(false);
    const [erro, setErro] = useState<string | null>(null);
    const camera = useRef<HTMLInputElement>(null);
    const pedeFoto = tipo === 'DEPOSITO' || tipo === 'PIX';

    return (
        <>
            <Cabecalho titulo="Enviar repasse" sub={`Falta repassar no mês: ${brl(Math.max(0, d.acerto.falta_repassar))}`} voltar={voltar} />
            {erro ? <div className="rounded-2xl bg-[#FDECEA] p-4 text-[16px] font-bold text-[#B42318]">{erro}</div> : null}
            <div className="flex flex-col gap-2">
                <div className={ROT}>1. Como mandou o dinheiro?</div>
                {(['DEPOSITO', 'PIX', 'SEDE'] as const).map((t) => (
                    <button
                        key={t}
                        type="button"
                        onClick={() => setTipo(t)}
                        className={`min-h-[58px] rounded-2xl border-2 px-4 text-left text-[18px] font-extrabold ${tipo === t ? 'border-[#C99A00] bg-[#FFF7D6] dark:bg-[#F2CB3F]/15' : 'border-[#E3E8F0] bg-white dark:border-white/[0.15] dark:bg-[#232B3F]'}`}
                    >
                        {TIPO_REPASSE[t]}
                    </button>
                ))}
            </div>
            <div className="flex flex-col gap-2">
                <label htmlFor="valor" className={ROT}>
                    2. Qual valor?
                </label>
                <input id="valor" className={`${CAMPO_G} text-[24px]`} inputMode="decimal" placeholder="R$ 0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
            </div>
            {pedeFoto ? (
                <div className="flex flex-col gap-2">
                    <div className={ROT}>3. Foto do comprovante</div>
                    {foto ? (
                        <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={foto.url} alt="Comprovante" className="max-h-72 w-full rounded-2xl bg-[#F6F8FB] object-contain" />
                            <button type="button" className="text-left text-[15px] font-bold text-[#00739E] underline" onClick={() => camera.current?.click()}>
                                Tirar outra foto
                            </button>
                        </>
                    ) : (
                        <button type="button" onClick={() => camera.current?.click()} className="flex h-28 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-[#00AEEC] bg-[#E6F7FE] text-[18px] font-extrabold dark:bg-[#14344A]">
                            <IconCamera size={34} /> Tirar foto
                        </button>
                    )}
                    <input
                        ref={camera}
                        type="file"
                        accept="image/*,application/pdf"
                        capture="environment"
                        className="hidden"
                        onChange={async (e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            const b = f.type === 'application/pdf' ? f : await reduzirFoto(f);
                            setFoto({ blob: b, url: URL.createObjectURL(b) });
                        }}
                    />
                </div>
            ) : null}
            {tipo === 'SEDE' ? <div className="rounded-2xl bg-[#FFF7D6] p-4 text-[15px]">Quem receber na sede confere o dinheiro e aceita no sistema.</div> : null}
            <button
                type="button"
                className={`${BTN_GRANDE} bg-[#12805C] text-white`}
                disabled={ocupado || !tipo || !valor.trim() || (pedeFoto && !foto)}
                onClick={async () => {
                    setErro(null);
                    setOcupado(true);
                    try {
                        const j = await enviar('repasse', { tipo, valor }, pedeFoto ? foto?.blob : null);
                        avisar(j.msg);
                        voltar();
                    } catch (e: any) {
                        const m = mensagemErro(e, 'Não foi possível enviar.');
                        if (m) setErro(m);
                    } finally {
                        setOcupado(false);
                    }
                }}
            >
                {ocupado ? 'Enviando…' : 'Enviar'}
            </button>
        </>
    );
}

/* ============================== meu caixa ============================== */

export function QuadroAcerto({ a }: { a: Acerto }) {
    const linha = 'flex justify-between gap-3 text-[16px]';
    return (
        <div className="flex flex-col gap-3">
            <div className={`${CARTAO_P} flex flex-col gap-2`}>
                <div className="text-[15px] font-extrabold">Mensalidades recebidas</div>
                {a.saldo_anterior !== 0 ? (
                    <div className={linha}>
                        <span>{a.saldo_anterior > 0 ? 'Saldo do mês anterior (a repassar)' : 'Crédito do mês anterior'}</span>
                        <b>{brl(Math.abs(a.saldo_anterior))}</b>
                    </div>
                ) : null}
                {a.grupos.length === 0 ? <div className="text-[15px] text-[#5B6478]">Nenhuma ainda.</div> : null}
                {a.grupos.map((g) => (
                    <div key={g.valor} className={linha}>
                        <span>
                            {g.quantidade} parcela{g.quantidade === 1 ? '' : 's'} de {brl(g.valor)}
                        </span>
                        <b>{brl(g.total)}</b>
                    </div>
                ))}
                <div className={`${linha} border-t border-[#E3E8F0] pt-2 font-extrabold`}>
                    <span>Total · {a.quantidade} parcelas</span>
                    <span>{brl(a.total)}</span>
                </div>
                <div className="text-[13.5px] text-[#5B6478] dark:text-[#AEB9CF]">
                    Dinheiro {brl(a.dinheiro)} · Pix para o PAI {brl(a.pix)} (já está na conta da empresa)
                </div>
            </div>
            <div className={`${CARTAO_P} flex flex-col gap-2`}>
                <div className="text-[15px] font-extrabold">Fica com o ponto</div>
                <div className={linha}>
                    <span>Comissão ({a.comissao_regra})</span>
                    <b>{brl(a.comissao)}</b>
                </div>
                {a.ajudas.map((x) => (
                    <div key={x.nome} className={linha}>
                        <span>{x.nome} (ajuda de custo)</span>
                        <b>{brl(x.valor)}</b>
                    </div>
                ))}
            </div>
            <div className={`${CARTAO_P} flex flex-col gap-2`}>
                <div className="text-[15px] font-extrabold">Já repassado ao PAI</div>
                <div className={linha}>
                    <span>Conferido pelo escritório</span>
                    <b>{brl(a.repasses_conferidos)}</b>
                </div>
                {a.repasses_pendentes ? (
                    <div className={linha}>
                        <span>Aguardando conferência</span>
                        <b>{brl(a.repasses_pendentes)}</b>
                    </div>
                ) : null}
            </div>
            <div className="rounded-2xl bg-[#313C55] p-4 text-white">
                <div className="text-[15px] text-[#D6DCE8]">{a.falta_repassar < 0 ? 'Crédito do ponto' : 'Falta repassar ao PAI'}</div>
                <div className="text-[32px] font-extrabold">{brl(Math.abs(a.falta_repassar))}</div>
                {a.pendencias.length ? <div className="text-[13.5px] text-[#D6DCE8]">Em conferência: {a.pendencias.join(' · ')}</div> : null}
            </div>
        </div>
    );
}

function MeuCaixa({ d, voltar, avisar, recarregar, soVer = false }: { d: Meu; voltar: () => void; avisar: (m: string) => void; recarregar: () => Promise<void>; soVer?: boolean }) {
    return (
        <>
            <Cabecalho titulo="Meu caixa" sub={`Acerto de ${mesBR(d.acerto.competencia)} · até agora`} voltar={voltar} />
            <QuadroAcerto a={d.acerto} />
            <div className="mt-1 text-[16px] font-extrabold">Lançamentos</div>
            <div className={`${CARTAO_P} p-0`}>
                {d.recebimentos.length === 0 ? <div className="p-4 text-[15px] text-[#5B6478]">Nenhum lançamento nos últimos 45 dias.</div> : null}
                {d.recebimentos.map((r) => (
                    <LinhaReceb
                        key={r.id}
                        r={r}
                        acao={
                            !soVer && r.situacao === 'INFORMADA' && !r.cancel_pedido ? (
                                <button
                                    type="button"
                                    className="mt-1 text-[14px] font-bold text-[#B42318] underline"
                                    onClick={async () => {
                                        const motivo = window.prompt('Por que este lançamento deve ser cancelado?');
                                        if (!motivo?.trim()) return;
                                        try {
                                            const j = await api(URL_P, 'pedir_cancelamento', { id: r.id, motivo });
                                            avisar(j.msg);
                                            await recarregar();
                                        } catch (e: any) {
                                            const m = mensagemErro(e, 'Não foi possível pedir.');
                                            if (m) avisar(m);
                                        }
                                    }}
                                >
                                    Lancei errado
                                </button>
                            ) : null
                        }
                    />
                ))}
            </div>
            {d.repasses.length ? (
                <>
                    <div className="mt-1 text-[16px] font-extrabold">Repasses</div>
                    <div className={`${CARTAO_P} p-0`}>
                        {d.repasses.map((r) => {
                            const s = SITUACAO[r.situacao] ?? { txt: r.situacao, cor: '' };
                            return (
                                <div key={r.id} className="flex justify-between gap-3 border-b border-[#EEF2F7] px-4 py-3 last:border-0 dark:border-white/[0.06]">
                                    <div>
                                        <div className="text-[16px] font-bold">{TIPO_REPASSE[r.tipo]}</div>
                                        <div className="text-[13.5px] text-[#5B6478]">{quando(r.informado_em)}</div>
                                        {r.motivo ? <div className="text-[13.5px] font-bold text-[#B42318]">{r.motivo}</div> : null}
                                    </div>
                                    <div className="text-right">
                                        <div className="text-[16px] font-extrabold">{brl(r.valor_conferido ?? r.valor)}</div>
                                        <div className={`text-[12.5px] font-extrabold ${s.cor}`}>{s.txt}</div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </>
            ) : null}
        </>
    );
}

/* ============================== aviso no atendimento, na OS e na ficha do contrato (09/12/2026) ============================== */

type PendenteContrato = { id: number; ponto: string; recebido_em: string; valor: number; forma: 'DINHEIRO' | 'PIX'; situacao: string; vencimentos: string[] };

/**
 * Aviso amarelo quando o contrato tem pagamento lançado por um ponto de recebimento e ainda não conferido/baixado.
 * O lançamento do ponto não deixa o contrato em dia: quem decide é o escritório (Conciliação dos pontos).
 */
export function AvisoPagoNoPonto({ contrato, className = '' }: { contrato?: string | null; className?: string }) {
    const [lista, setLista] = useState<PendenteContrato[]>([]);
    const num = String(contrato ?? '').replace(/\D/g, '').replace(/^0+/, '');
    useEffect(() => {
        if (!num) {
            setLista([]);
            return;
        }
        let vivo = true;
        const t = setTimeout(() => {
            api(URL_P, 'pendentes_contrato', undefined, `&n=${num}`)
                .then((j) => vivo && setLista(j.dados || []))
                .catch(() => vivo && setLista([]));
        }, 500);
        return () => {
            vivo = false;
            clearTimeout(t);
        };
    }, [num]);
    if (!lista.length) return null;
    return (
        <div className={`rounded-xl bg-[#FCF3CC] px-3.5 py-3 text-[14px] leading-snug text-[#5C4600] dark:bg-[#F2CB3F]/15 dark:text-[#F2CB3F] ${className}`}>
            <b>Pagamento informado por ponto de recebimento, ainda não confirmado pelo escritório.</b>
            {lista.map((p) => (
                <div key={p.id}>
                    {p.ponto} · {quando(p.recebido_em)} · {brl(p.valor)} ({p.forma === 'PIX' ? 'Pix aguardando' : 'dinheiro'}) · parcela{p.vencimentos.length === 1 ? '' : 's'} de{' '}
                    {p.vencimentos.map((v) => dataBR(v)).join(', ')} ·{' '}
                    {p.situacao === 'CONFERIDA' ? 'conferido, aguardando baixa na Unymos' : p.situacao === 'PIX_PEND' ? 'Pix não pago ainda' : 'aguardando conferência'}
                </div>
            ))}
            <div className="mt-1">Até a conferência, essas parcelas não contam como pagas para a cobertura. Confirme com o financeiro.</div>
        </div>
    );
}
