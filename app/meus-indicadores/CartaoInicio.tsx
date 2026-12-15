'use client';

/**
 * Cartão "Meus indicadores" do Início (15/12/2026): nota prévia do mês, pendências e avisos novos.
 * Só aparece para quem tem cadastro de colaborador ligado ao login. Back-end: meus_indicadores_01.php?action=cartao
 * (a nota vem da última conta guardada no servidor, refeita de hora em hora e a cada abertura da tela).
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconChevronRight } from '@tabler/icons-react';

type Cartao = { sem_cadastro?: boolean; avaliado?: boolean | null; nota: number | null; pendencias: number; avisos_novos: number };

const URL_API = 'https://api.planoassistencialintegrado.com.br/meus_indicadores_01.php';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export default function CartaoMeusIndicadores() {
    const [c, setC] = useState<Cartao | null>(null);

    useEffect(() => {
        let vivo = true;
        fetch(`${URL_API}?action=cartao&_=${Date.now()}`, { cache: 'no-store', credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
                if (vivo && j && !j.erro && j.dados) setC(j.dados);
            })
            .catch(() => {
                /* sem o cartão */
            });
        return () => {
            vivo = false;
        };
    }, []);

    if (!c || c.sem_cadastro) return null;
    if (c.avaliado === false && !c.pendencias) return null; // função fora da avaliação e nada pendente
    const mes = MESES[new Date().getMonth()];
    const nota = c.nota === null || c.nota === undefined ? null : Number(c.nota);

    return (
        <Link
            href="/meus-indicadores"
            className="mt-5 flex flex-col gap-3 rounded-[20px] border border-[#E3E8F0] bg-white p-5 shadow-sm transition hover:border-[#313C55] dark:border-white/[0.12] dark:bg-[#232B3F] dark:hover:border-white/50 lg:mt-6"
        >
            <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-extrabold uppercase tracking-[0.1em] text-[#5B6478] dark:text-[#AEB9CF]">Meus indicadores</span>
                <IconChevronRight size={20} className="text-[#7A8396]" />
            </div>
            <div className="flex items-end gap-3">
                <span className="text-[48px] font-extrabold leading-none tabular-nums">
                    {nota === null ? '—' : nota.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                </span>
                <span className="pb-1.5 text-[15px] font-bold text-[#5B6478] dark:text-[#AEB9CF]">{nota === null ? 'abra para ver a sua nota' : `nota prévia de ${mes}`}</span>
            </div>
            {nota !== null ? (
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EEF2F7] dark:bg-white/[0.08]" aria-hidden>
                    <div className="h-full rounded-full bg-[#B3CE52]" style={{ width: `${Math.max(0, Math.min(100, nota))}%` }} />
                </div>
            ) : null}
            {c.pendencias || c.avisos_novos ? (
                <div className="flex flex-wrap gap-2">
                    {c.pendencias ? (
                        <span className="rounded-full bg-[#FCF3CC] px-3 py-1 text-[13px] font-extrabold text-[#6B5300] dark:bg-[#F2CB3F]/15 dark:text-[#F2CB3F]">
                            {c.pendencias} pendência{c.pendencias > 1 ? 's' : ''}
                        </span>
                    ) : null}
                    {c.avisos_novos ? (
                        <span className="rounded-full bg-[#E9EFF6] px-3 py-1 text-[13px] font-extrabold text-[#2E5277] dark:bg-[#3D6A99]/25 dark:text-[#C9D8EA]">
                            {c.avisos_novos} aviso{c.avisos_novos > 1 ? 's' : ''} novo{c.avisos_novos > 1 ? 's' : ''}
                        </span>
                    ) : null}
                </div>
            ) : null}
        </Link>
    );
}
