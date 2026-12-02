"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { API } from "../acompanhamento/components/constants";
import MapRoute from "./MapRoute";

declare global {
    interface Window {
        L?: any;
    }
}

type Ponto = {
    lat: number;
    lng: number;
    t?: number;
    v?: number;
    label?: string;
    localizacao?: string;
};

type TelemetriaRegistro = {
    id: number;
    sepultamento_id: number | null;
    agente?: string | null;
    falecido?: string | null;
    tipo?: "remocao" | "para_velorio" | "para_sepultamento" | string;
    veiculo_nome?: string | null;
    placa?: string | null;
    id_veiculo_itrack?: number | null;
    id_rastreador_itrack?: string | null;
    nome_motorista?: string | null;
    veiculo_obs?: string | null;
    inicio_iso?: string | null;
    fim_iso?: string | null;
    inicio_ts?: string | null;
    fim_ts?: string | null;
    velocidade_max?: number | null;
    velocidade_media?: number | null;
    vel_max_kmh?: number | null;
    vel_media_kmh?: number | null;
    distancia_km?: number | null;
    duracao_s?: number | null;
    duracao_seg?: number | null;
    hodometro_inicial?: number | null;
    hodometro_final?: number | null;
    distancia_hodometro_m?: number | null;
    origem?: string | null;
    origem_dados?: string | null;
    observacao?: string | null;
    pontos_json?: string | Ponto[] | null;
    eventos_json?: string | null;
    criado_em?: string | null;
    atualizado_em?: string | null;
};

type ItrackEvento = {
    idEvento?: number;
    descricaoEvento?: string;
};

type ItrackVeiculo = {
    idVeiculo?: number;
    id_veiculo?: number;
    placa: string;
    descricaoVeiculo?: string;
    descricao_veiculo?: string;
    grupoVeiculo?: string;
    grupo_veiculo?: string;
    idCliente?: number;
    id_cliente?: number;
    nomeCliente?: string;
    nome_cliente?: string;
    idRastreador?: string;
    id_rastreador?: string;
    latitude?: number | string;
    longitude?: number | string;
    localizacao?: string;
    velocidade?: number | string;
    dataHoraPosicao?: string;
    data_hora_posicao?: string;
    hodometro?: number | string;
    ignicao?: number | string;
    gps?: number | string;
    nomeMotorista?: string;
    nome_motorista?: string;
    eventos?: ItrackEvento[];
    eventos_json?: string | ItrackEvento[] | null;
    atualizado_em?: string;
};

type ItrackHistoricoItem = {
    cliente?: unknown;
    rastreador?: unknown;
    veiculo?: {
        cod?: number;
        placa?: string;
        descricao?: string;
        descricaoCurta?: string;
        marca?: string;
        modelo?: string;
        ano?: string;
        tipo?: string;
    } | null;
    posicoes?: ItrackPosicao[] | null;
};

type ItrackPosicao = {
    ignicao?: number | string;
    gps?: number | string;
    latitude?: number | string;
    longitude?: number | string;
    localizacao?: string;
    velocidade?: number | string;
    dataHoraPosicao?: string;
    dataHoraServidor?: string;
    data_hora_posicao?: string;
    data_hora_servidor?: string;
    hodometro?: number | string;
    nomeMotorista?: string;
    nome_motorista?: string;
    cercas?: string;
    temperaturaEmbarcada?: string;
    temperaturaSensores?: string;
    eventos?: ItrackEvento[];
};

type ItrackDistancia = {
    id?: number;
    descricaoVeiculo?: string;
    descricao_veiculo?: string;
    placa?: string;
    cliente?: string;
    idRastreador?: string;
    id_rastreador?: string;
    distanciaPercorrida?: number | string;
    distancia_percorrida_m?: number | string;
    distancia_percorrida_km?: number | string;
    hodometroInicial?: number | string;
    hodometro_inicial?: number | string;
    hodometroFinal?: number | string;
    hodometro_final?: number | string;
    data_inicio?: string;
    data_fim?: string;
};

type PeriodoRapido = "1d" | "7d" | "30d" | "custom";
type VeiculoFiltroStatus = "todos" | "em_movimento" | "ligado_parado" | "desligado" | "sem_localizacao" | "excesso_velocidade";
type SortDirection = "asc" | "desc";
type MotoristaSortKey = "motorista" | "velocidade_media" | "velocidade_maxima" | "km_total";
type HistoricoSortKey = "placa" | "distancia" | "hodometro_final";

type MotoristaResumo = {
    motorista?: string | null;
    nome_motorista?: string | null;
    total_posicoes?: number | string | null;
    total_veiculos?: number | string | null;
    placas?: string | null;
    velocidade_media?: number | string | null;
    velocidade_minima?: number | string | null;
    velocidadeMinima?: number | string | null;
    velocidade_maxima?: number | string | null;
    velocidadeMaxima?: number | string | null;
    total_km?: number | string | null;
    km_total?: number | string | null;
    distancia_km?: number | string | null;
    distancia_percorrida_km?: number | string | null;
    distancia_percorrida_m?: number | string | null;
    primeira_posicao?: string | null;
    ultima_posicao?: string | null;
};

type HistoricoVeicularResumo = {
    placa?: string | null;
    descricao_veiculo?: string | null;
    descricaoVeiculo?: string | null;
    cliente?: string | null;
    id_rastreador?: string | null;
    idRastreador?: string | null;
    distancia_percorrida_m?: number | string | null;
    distancia_percorrida_km?: number | string | null;
    distanciaPercorrida?: number | string | null;
    hodometro_inicial?: number | string | null;
    hodometroInicial?: number | string | null;
    hodometro_final?: number | string | null;
    hodometroFinal?: number | string | null;
    data_inicio?: string | null;
    data_fim?: string | null;
    total_registros?: number | string | null;
    total_posicoes?: number | string | null;
    velocidade_media?: number | string | null;
    velocidade_maxima?: number | string | null;
    fonte_distancia?: string | null;
};

type ApiError = Error & { status?: number; raw?: string };
type Tab = "ao_vivo" | "lista_veiculos" | "uso_frota" | "atendimentos" | "motoristas" | "excessos" | "historico_veicular";

const TELEMETRIA_URL = `${API}/api/php/telemetria.php`;
const TELEMETRIA_01_URL = "https://api.planoassistencialintegrado.com.br/telemetria_01.php"; // 01/12/2026: painel da frota
const LIVE_REFRESH_MS = 10_000;
const LIMITE_VELOCIDADE_ALERTA = 130; // 01/12/2026: limite definido pela Gestão

const isPresentNumber = (v: unknown): v is number | string => {
    if (v === null || v === undefined || v === "") return false;
    return Number.isFinite(Number(v));
};

const n = (v: unknown, d: number | null = 0): number | null => {
    if (v === null || v === undefined || v === "") return d;
    const num = Number(v);
    return Number.isFinite(num) ? num : d;
};

const numOrUndefined = (v: unknown): number | undefined => {
    if (!isPresentNumber(v)) return undefined;
    return Number(v);
};

function fmtKm(v?: number | string | null) {
    if (!isPresentNumber(v)) return "-";
    return `${Number(v).toFixed(2).replace(".", ",")} km`;
}

function fmtM(v?: number | string | null) {
    if (!isPresentNumber(v)) return "-";
    return `${Number(v).toLocaleString("pt-BR")} m`;
}

function fmtKmH(v?: number | string | null) {
    if (!isPresentNumber(v)) return "-";
    return `${Number(v).toFixed(1).replace(".", ",")} km/h`;
}

function fmtDur(seg?: number | string | null) {
    if (!isPresentNumber(seg)) return "-";
    const s = Math.max(0, Number(seg));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = Math.floor(s % 60);
    if (h > 0) return `${h}h ${String(m).padStart(2, "0")}min`;
    if (m > 0) return `${m}min ${String(r).padStart(2, "0")}s`;
    return `${r}s`;
}

function fmtDataHora(v?: string | number | null) {
    if (!v) return "-";

    if (typeof v === "number") {
        const ms = v > 1_000_000_000_000 ? v : v * 1000;
        const d = new Date(ms);
        return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("pt-BR");
    }

    const s = String(v).trim();
    if (!s) return "-";
    if (/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}:\d{2}$/.test(s)) return s;

    const normalized = s.includes("T") ? s : s.replace(" ", "T");
    const d = new Date(normalized);
    if (!Number.isNaN(d.getTime())) return d.toLocaleString("pt-BR");

    return s;
}

async function fetchJson<T = any>(url: string, init?: RequestInit): Promise<T> {
    const r = await fetch(url, init);
    const text = await r.text();

    if (!r.ok) {
        const error = new Error(`Erro HTTP ${r.status} ao consultar o servidor.`) as ApiError;
        error.status = r.status;
        error.raw = text;
        throw error;
    }

    try {
        return JSON.parse(text) as T;
    } catch {
        const error = new Error("Resposta inválida do servidor. O backend não retornou JSON válido.") as ApiError;
        error.raw = text;
        throw error;
    }
}

function parseJsonSafe<T = unknown>(value: unknown, fallback: T): T {
    if (value == null || value === "") return fallback;
    if (typeof value !== "string") return value as T;
    try {
        return JSON.parse(value) as T;
    } catch {
        return fallback;
    }
}

function parsePontosJson(raw: unknown): Ponto[] {
    const arr = parseJsonSafe<unknown[]>(raw, []);
    if (!Array.isArray(arr)) return [];

    return arr
        .map((p: any) => ({
            lat: Number(p.lat ?? p.latitude),
            lng: Number(p.lng ?? p.longitude),
            t: p.t ?? p.ts ?? p.timestamp,
            v: numOrUndefined(p.v ?? p.velocidade ?? p.spd_kmh),
            label: p.label,
            localizacao: p.localizacao,
        }))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

function normalizePlaca(v?: string | null) {
    return String(v || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 7);
}

function placaComTraco(v?: string | null) {
    const p = normalizePlaca(v || "");
    if (p.length !== 7) return p || "-";
    return `${p.slice(0, 3)}-${p.slice(3)}`;
}

function pad2(v: number) {
    return String(v).padStart(2, "0");
}

function dateTo14(d: Date) {
    return [
        d.getFullYear(),
        pad2(d.getMonth() + 1),
        pad2(d.getDate()),
        pad2(d.getHours()),
        pad2(d.getMinutes()),
        pad2(d.getSeconds()),
    ].join("");
}

function todayStart14() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return dateTo14(d);
}

function todayEnd14() {
    const d = new Date();
    d.setHours(23, 59, 59, 0);
    return dateTo14(d);
}

function daysAgoStart14(days: number) {
    const d = new Date();
    d.setDate(d.getDate() - Math.max(0, days - 1));
    d.setHours(0, 0, 0, 0);
    return dateTo14(d);
}

function ymdTo14Start(v: string) {
    if (!v) return todayStart14();
    return `${v.replaceAll("-", "")}000000`;
}

function ymdTo14End(v: string) {
    if (!v) return todayEnd14();
    return `${v.replaceAll("-", "")}235959`;
}

function date14ToInput(v?: string | null) {
    const s = String(v || "");
    if (!/^\d{14}$/.test(s)) return "";
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

function periodoLabel(periodo: PeriodoRapido) {
    if (periodo === "1d") return "Hoje";
    if (periodo === "7d") return "Últimos 7 dias";
    if (periodo === "30d") return "Últimos 30 dias";
    return "Período específico";
}

function periodoToRange(periodo: PeriodoRapido, inicioCustom: string, fimCustom: string) {
    if (periodo === "1d") return { inicio: todayStart14(), fim: todayEnd14() };
    if (periodo === "7d") return { inicio: daysAgoStart14(7), fim: todayEnd14() };
    if (periodo === "30d") return { inicio: daysAgoStart14(30), fim: todayEnd14() };
    return {
        inicio: ymdTo14Start(inicioCustom || date14ToInput(todayStart14())),
        fim: ymdTo14End(fimCustom || date14ToInput(todayEnd14())),
    };
}

function parseDateMaybe(v?: string | null) {
    if (!v) return null;
    const s = String(v).trim();

    if (/^\d{14}$/.test(s)) {
        return new Date(
            Number(s.slice(0, 4)),
            Number(s.slice(4, 6)) - 1,
            Number(s.slice(6, 8)),
            Number(s.slice(8, 10)),
            Number(s.slice(10, 12)),
            Number(s.slice(12, 14))
        );
    }

    if (/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}:\d{2}$/.test(s)) {
        const [date, time] = s.split(/\s+/);
        const [dd, mm, yyyy] = date.split("/").map(Number);
        const [hh, mi, ss] = time.split(":").map(Number);
        return new Date(yyyy, mm - 1, dd, hh, mi, ss);
    }

    const d = new Date(s.includes("T") ? s : s.replace(" ", "T"));
    return Number.isNaN(d.getTime()) ? null : d;
}

function rowInicioFim14(row: TelemetriaRegistro) {
    const ini = parseDateMaybe(row.inicio_iso || row.inicio_ts || row.criado_em);
    const fim = parseDateMaybe(row.fim_iso || row.fim_ts || row.atualizado_em || row.criado_em);

    if (!ini) return { inicio: todayStart14(), fim: todayEnd14() };

    const safeFim = fim && fim.getTime() > ini.getTime() ? fim : new Date(ini.getTime() + 6 * 60 * 60 * 1000);

    return {
        inicio: dateTo14(ini),
        fim: dateTo14(safeFim),
    };
}

function parseDataBrItrack(v?: string | null) {
    const d = parseDateMaybe(v);
    if (!d) return undefined;
    return Math.floor(d.getTime() / 1000);
}

function posicoesOrdenadas(pos: ItrackPosicao[]) {
    return [...(pos || [])].sort((a, b) => {
        const da = parseDateMaybe(a.dataHoraPosicao ?? a.data_hora_posicao)?.getTime() ?? 0;
        const db = parseDateMaybe(b.dataHoraPosicao ?? b.data_hora_posicao)?.getTime() ?? 0;
        return da - db;
    });
}

function posicoesToPontos(pos: ItrackPosicao[]): Ponto[] {
    return posicoesOrdenadas(pos)
        .map((p) => ({
            lat: Number(p.latitude),
            lng: Number(p.longitude),
            v: numOrUndefined(p.velocidade),
            t: parseDataBrItrack(p.dataHoraPosicao ?? p.data_hora_posicao),
            localizacao: p.localizacao,
            label: fmtDataHora(p.dataHoraPosicao ?? p.data_hora_posicao),
        }))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

function normalizeRow(r: any): TelemetriaRegistro {
    return {
        ...r,
        id: Number(r.id),
        sepultamento_id: r.sepultamento_id != null ? Number(r.sepultamento_id) : null,
        distancia_km: n(r.distancia_km, null),
        duracao_s: n(r.duracao_s ?? r.duracao_seg, null),
        duracao_seg: n(r.duracao_seg ?? r.duracao_s, null),
        velocidade_media: n(r.velocidade_media ?? r.vel_media_kmh, null),
        velocidade_max: n(r.velocidade_max ?? r.vel_max_kmh, null),
        vel_media_kmh: n(r.vel_media_kmh ?? r.velocidade_media, null),
        vel_max_kmh: n(r.vel_max_kmh ?? r.velocidade_max, null),
        hodometro_inicial: n(r.hodometro_inicial, null),
        hodometro_final: n(r.hodometro_final, null),
        distancia_hodometro_m: n(r.distancia_hodometro_m, null),
    };
}

function veiculoDescricao(v: ItrackVeiculo) {
    return v.descricaoVeiculo ?? v.descricao_veiculo ?? "Sem descrição";
}

function veiculoCliente(v: ItrackVeiculo) {
    return v.nomeCliente ?? v.nome_cliente ?? "-";
}

function veiculoRastreador(v: ItrackVeiculo) {
    return v.idRastreador ?? v.id_rastreador ?? "-";
}

function veiculoMotorista(v: ItrackVeiculo | any) {
    const candidatos = [
        v?.nomeMotorista,
        v?.nome_motorista,
        v?.motorista,
        v?.motoristaNome,
        v?.motorista_nome,
        v?.condutor,
        v?.nomeCondutor,
        v?.nome_condutor,
        v?.driverName,
        v?.driver_name,
        v?.rastreador?.nomeMotorista,
        v?.rastreador?.nome_motorista,
        v?.veiculo?.nomeMotorista,
        v?.veiculo?.nome_motorista,
    ];

    const nome = candidatos
        .map((x) => String(x ?? "").trim())
        .find((x) => x && x !== "-" && x.toLowerCase() !== "null" && x.toLowerCase() !== "undefined");

    return nome || "-";
}

function veiculoDataPosicao(v: ItrackVeiculo) {
    return v.dataHoraPosicao ?? v.data_hora_posicao ?? v.atualizado_em ?? null;
}

function veiculoEventos(v: ItrackVeiculo): ItrackEvento[] {
    if (Array.isArray(v.eventos)) return v.eventos;
    const eventos = parseJsonSafe<ItrackEvento[]>(v.eventos_json, []);
    return Array.isArray(eventos) ? eventos : [];
}

function veiculoPonto(v: ItrackVeiculo): Ponto | null {
    const lat = Number(v.latitude);
    const lng = Number(v.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

    return {
        lat,
        lng,
        v: Number(v.velocidade ?? 0),
        label: `${placaComTraco(v.placa)} • ${veiculoDescricao(v)}`,
        localizacao: v.localizacao || "",
        t: parseDataBrItrack(veiculoDataPosicao(v)),
    };
}

function distanciaMetros(d: ItrackDistancia) {
    if (d.distancia_percorrida_m != null) return n(d.distancia_percorrida_m, 0) || 0;
    return null;
}

function distanciaKm(d: ItrackDistancia) {
    if (d.distancia_percorrida_km != null) return n(d.distancia_percorrida_km, 0) || 0;

    const metros = distanciaMetros(d);
    if (metros != null) return metros / 1000;

    // Assumido como km para evitar dividir indevidamente um campo ambíguo.
    // O ideal é o backend retornar sempre distancia_percorrida_km ou distancia_percorrida_m.
    return n(d.distanciaPercorrida, 0) || 0;
}

function statusVeiculo(v: ItrackVeiculo) {
    const ignicao = Number(v.ignicao);
    const vel = Number(v.velocidade || 0);

    if (ignicao === 1 && vel > 3) return { label: "Em movimento", tone: "emerald" };
    if (ignicao === 1) return { label: "Ligado/parado", tone: "amber" };
    return { label: "Desligado", tone: "slate" };
}

function motoristaVelocidadeMedia(m: MotoristaResumo) {
    const candidatos = [
        m.velocidade_media,
        (m as any).vel_media_kmh,
        (m as any).velocidadeMedia,
        (m as any).velocidade_media_kmh,
        (m as any).media_velocidade,
    ];

    const valor = candidatos.find((x) => isPresentNumber(x));
    return valor ?? null;
}

function motoristaVelocidadeMaxima(m: MotoristaResumo) {
    const candidatos = [m.velocidade_maxima, m.velocidadeMaxima, (m as any).vel_max_kmh, (m as any).velocidade_max];
    const valor = candidatos.find((x) => isPresentNumber(x));
    return valor ?? null;
}

function motoristaKmTotal(m: MotoristaResumo) {
    const candidatos = [
        m.total_km,
        m.km_total,
        m.distancia_km,
        m.distancia_percorrida_km,
        (m as any).distanciaPercorridaKm,
        (m as any).distancia_total_km,
        (m as any).km_rodado,
        (m as any).km_rodados,
    ];

    const km = candidatos.find((x) => isPresentNumber(x));
    if (km != null) return Number(km);

    if (isPresentNumber(m.distancia_percorrida_m)) return Number(m.distancia_percorrida_m) / 1000;
    if (isPresentNumber((m as any).distancia_total_m)) return Number((m as any).distancia_total_m) / 1000;

    return null;
}

function velocidadeAlerta(v?: number | string | null) {
    return isPresentNumber(v) && Number(v) >= LIMITE_VELOCIDADE_ALERTA;
}

function parseNumeroBr(v: string | number | null | undefined) {
    if (v === null || v === undefined || v === "") return 0;
    if (typeof v === "number") return Number.isFinite(v) ? v : 0;
    const s = String(v).trim();
    if (!s) return 0;
    const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
    const num = Number(normalized);
    return Number.isFinite(num) ? num : 0;
}

function fmtMoeda(v?: number | string | null) {
    const num = Number(v ?? 0);
    if (!Number.isFinite(num)) return "R$ 0,00";
    return num.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function csvValue(v: unknown) {
    const value = String(v ?? "");
    return `"${value.replaceAll('"', '""')}"`;
}

function baixarCsv(nomeArquivo: string, cabecalhos: string[], linhas: unknown[][]) {
    if (typeof window === "undefined") return;
    const csv = [cabecalhos, ...linhas].map((linha) => linha.map(csvValue).join(";")).join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeArquivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

function tipoLabel(tipo?: string | null) {
    const t = String(tipo || "").toLowerCase();
    if (t === "remocao") return "Remoção";
    if (t === "para_velorio") return "Para velório";
    if (t === "para_sepultamento") return "Para sepultamento";
    if (t === "retorno") return "Retorno";
    return tipo || "Não informado";
}

function escapeHtml(value: unknown) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function loadLeafletFromCDN(): Promise<any> {
    return new Promise((resolve, reject) => {
        if (typeof window !== "undefined" && window.L) {
            resolve(window.L);
            return;
        }

        if (!document.getElementById("leaflet-css")) {
            const link = document.createElement("link");
            link.id = "leaflet-css";
            link.rel = "stylesheet";
            link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
            document.head.appendChild(link);
        }

        const existing = document.getElementById("leaflet-js") as HTMLScriptElement | null;
        if (existing) {
            existing.addEventListener("load", () => {
                if (window.L) resolve(window.L);
                else reject(new Error("Leaflet não ficou disponível."));
            }, { once: true });
            existing.addEventListener("error", () => reject(new Error("Falha ao carregar Leaflet.")), { once: true });
            return;
        }

        const script = document.createElement("script");
        script.id = "leaflet-js";
        script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
        script.async = true;
        script.onload = () => {
            if (window.L) resolve(window.L);
            else reject(new Error("Leaflet não ficou disponível."));
        };
        script.onerror = () => reject(new Error("Falha ao carregar Leaflet via CDN."));
        document.body.appendChild(script);
    });
}

function liveVehiclePopup(v: ItrackVeiculo) {
    const st = statusVeiculo(v);
    const eventos = veiculoEventos(v).map((ev) => ev.descricaoEvento).filter(Boolean).join(", ");
    const parts = [
        `<strong>🚗 ${escapeHtml(placaComTraco(v.placa))}</strong>`,
        escapeHtml(veiculoDescricao(v)),
        `Status: <strong>${escapeHtml(st.label)}</strong>`,
        `Velocidade: ${escapeHtml(fmtKmH(v.velocidade))}${velocidadeAlerta(v.velocidade) ? " ⚠️" : ""}`,
        `Ignição: ${Number(v.ignicao) === 1 ? "Ligada" : "Desligada"}`,
        `GPS: ${escapeHtml(v.gps ?? "-")}`,
        `Motorista: ${escapeHtml(veiculoMotorista(v))}`,
        `Atualizado: ${escapeHtml(fmtDataHora(veiculoDataPosicao(v)))}`,
        v.localizacao ? `Local: ${escapeHtml(v.localizacao)}` : "",
        eventos ? `Eventos: ${escapeHtml(eventos)}` : "",
    ].filter(Boolean);
    return parts.join("<br/>");
}

function LiveVehiclesMap({
    veiculos,
    selectedPlaca,
    onSelect,
    height = 430,
    loading = false,
    lastUpdate,
    fitKey = "",
}: {
    veiculos: ItrackVeiculo[];
    selectedPlaca?: string;
    onSelect?: (v: ItrackVeiculo) => void;
    height?: number;
    loading?: boolean;
    lastUpdate?: Date | null;
    fitKey?: string;
}) {
    const mapDivRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<any>(null);
    const markersRef = useRef<Map<string, any>>(new Map());
    const didInitialFitRef = useRef(false);
    // 01/12/2026: o mapa travava no zoom porque cada atualização (10 s) e cada renderização da tela recriavam todos os ícones.
    const onSelectRef = useRef(onSelect);
    onSelectRef.current = onSelect;
    const veicPorPlacaRef = useRef<Map<string, ItrackVeiculo>>(new Map());
    const iconeRef = useRef<Map<string, string>>(new Map());
    const popupRef = useRef<Map<string, string>>(new Map());
    const fitKeyRef = useRef<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const valid = useMemo(() => {
        return veiculos
            .map((v) => ({ v, p: veiculoPonto(v) }))
            .filter((x): x is { v: ItrackVeiculo; p: Ponto } => !!x.p);
    }, [veiculos]);

    useEffect(() => {
        let canceled = false;

        async function run() {
            if (!mapDivRef.current) return;

            if (valid.length === 0) {
                setError("Nenhum veículo para mostrar no mapa.");
                markersRef.current.forEach((marker) => {
                    try { mapRef.current?.removeLayer(marker); } catch { }
                });
                markersRef.current.clear();
                didInitialFitRef.current = false;
                return;
            }

            try {
                const L = await loadLeafletFromCDN();
                if (canceled || !mapDivRef.current) return;

                setError(null);

                if (!mapRef.current) {
                    const first = valid[0].p;
                    mapRef.current = L.map(mapDivRef.current, {
                        zoomControl: true,
                        attributionControl: true,
                    }).setView([first.lat, first.lng], 14);

                    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                        maxZoom: 19,
                        attribution: "&copy; OpenStreetMap",
                    }).addTo(mapRef.current);
                    setTimeout(() => {
                        try { mapRef.current?.invalidateSize(); } catch { }
                    }, 120);
                }

                const map = mapRef.current;
                const currentKeys = new Set<string>();
                const bounds: any[] = [];

                valid.forEach(({ v, p }) => {
                    const placa = normalizePlaca(v.placa);
                    if (!placa) return;

                    currentKeys.add(placa);
                    bounds.push([p.lat, p.lng]);

                    const st = statusVeiculo(v);
                    const moving = st.label === "Em movimento";
                    const selected = normalizePlaca(selectedPlaca || "") === placa;
                    const html = `
                        <div class="live-car-marker ${moving ? "is-moving" : ""} ${selected ? "is-selected" : ""}">
                            <span class="live-car-emoji">🚗</span>
                            <span class="live-car-plate">${escapeHtml(`${veiculoDescricao(v)} • ${placaComTraco(v.placa)}`)}</span>
                            ${moving ? `<span class="live-car-pulse"></span>` : ""}
                        </div>
                    `;

                    const icon = L.divIcon({
                        className: "live-car-div-icon",
                        html,
                        iconSize: [170, 54],
                        iconAnchor: [85, 27],
                        popupAnchor: [0, -20],
                    });

                    const existing = markersRef.current.get(placa);
                    const popup = liveVehiclePopup(v);
                    veicPorPlacaRef.current.set(placa, v);

                    if (existing) {
                        const ll = existing.getLatLng();
                        if (!ll || ll.lat !== p.lat || ll.lng !== p.lng) existing.setLatLng([p.lat, p.lng]);
                        if (iconeRef.current.get(placa) !== html) existing.setIcon(icon);
                        if (popupRef.current.get(placa) !== popup) existing.setPopupContent(popup);
                    } else {
                        const marker = L.marker([p.lat, p.lng], { icon }).addTo(map);
                        marker.bindPopup(popup);
                        marker.on("click", () => {
                            const atual = veicPorPlacaRef.current.get(placa);
                            if (atual) onSelectRef.current?.(atual);
                        });
                        markersRef.current.set(placa, marker);
                    }
                    iconeRef.current.set(placa, html);
                    popupRef.current.set(placa, popup);
                });

                markersRef.current.forEach((marker, placa) => {
                    if (!currentKeys.has(placa)) {
                        try { map.removeLayer(marker); } catch { }
                        markersRef.current.delete(placa);
                        iconeRef.current.delete(placa);
                        popupRef.current.delete(placa);
                    }
                });

                if ((!didInitialFitRef.current || fitKeyRef.current !== fitKey) && bounds.length > 0) {
                    fitKeyRef.current = fitKey;
                    if (bounds.length === 1) {
                        map.setView(bounds[0], 15);
                    } else {
                        map.fitBounds(bounds, { padding: [34, 34], maxZoom: 15 });
                    }
                    didInitialFitRef.current = true;
                }
            } catch (e: any) {
                setError(e?.message || "Falha ao carregar o mapa ao vivo.");
            }
        }

        run();

        return () => {
            canceled = true;
        };
    }, [valid, selectedPlaca, fitKey]);

    useEffect(() => {
        return () => {
            markersRef.current.forEach((marker) => {
                try { mapRef.current?.removeLayer(marker); } catch { }
            });
            markersRef.current.clear();

            if (mapRef.current) {
                try { mapRef.current.remove(); } catch { }
                mapRef.current = null;
            }
        };
    }, []);

    return (
        <div className="relative overflow-hidden rounded-2xl border bg-slate-100 dark:bg-white/10">
            <style jsx global>{`
                .live-car-div-icon { background: transparent; border: 0; }
                .live-car-marker {
                    position: relative;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    transform: translateY(-4px);
                }
                .live-car-emoji {
                    position: relative;
                    z-index: 2;
                    display: grid;
                    place-items: center;
                    width: 36px;
                    height: 36px;
                    border: 2px solid white;
                    border-radius: 999px;
                    background: #0f172a;
                    font-size: 21px;
                    line-height: 1;
                }
                .live-car-marker.is-moving .live-car-emoji {
                    background: #059669;
                }
                .live-car-marker.is-selected .live-car-emoji {
                    outline: 4px solid rgba(59, 130, 246, 0.35);
                }
                .live-car-plate {
                    position: relative;
                    z-index: 3;
                    margin-top: -3px;
                    border-radius: 999px;
                    background: white;
                    padding: 1px 6px;
                    color: #0f172a;
                    max-width: 160px;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    font-size: 10px;
                    font-weight: 800;
                    letter-spacing: 0.02em;
                    white-space: nowrap;
                    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.16);
                }
                .live-car-pulse {
                    position: absolute;
                    z-index: 1;
                    width: 46px;
                    height: 46px;
                    border-radius: 999px;
                    background: rgba(16, 185, 129, 0.25);
                }
                @keyframes liveCarPulse {
                    0% { transform: scale(0.55); opacity: 0.95; }
                    100% { transform: scale(1.85); opacity: 0; }
                }
                @keyframes liveCarBounce {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-3px); }
                }
            `}</style>

            <div ref={mapDivRef} style={{ height }} className="w-full" />

            <div className="pointer-events-none absolute left-3 top-3 rounded-xl border bg-white/95 px-3 py-2 text-xs shadow-sm backdrop-blur dark:bg-[#232B3F]/95">
                <div className="font-semibold text-slate-800 dark:text-white">🚗 Veículos ao vivo</div>
                <div className="text-slate-500 dark:text-[#AEB9CF]">
                    {valid.length} no mapa {loading ? "• atualizando..." : ""}
                </div>
            </div>

            <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white/95 px-3 py-2 text-xs shadow-sm backdrop-blur dark:bg-[#232B3F]/95">
                <div className="flex flex-wrap gap-3 text-slate-600 dark:text-[#AEB9CF]">
                    <span><strong className="text-emerald-700 dark:text-[#B3CE52]">●</strong> em movimento</span>
                    <span><strong className="text-slate-700 dark:text-[#D6DCE8]">●</strong> parado/desligado</span>
                    <span>clique no carro para detalhes</span>
                </div>
                <div className="text-slate-500 dark:text-[#AEB9CF]">
                    Atualizado: {lastUpdate ? lastUpdate.toLocaleTimeString("pt-BR") : "-"}
                </div>
            </div>

            {error && (
                <div className="absolute inset-x-3 bottom-16 rounded-xl border bg-white/95 p-3 text-sm text-slate-600 shadow-sm dark:bg-[#232B3F]/95 dark:text-[#AEB9CF]">
                    {error}
                </div>
            )}
        </div>
    );
}

export default function TelemetriaOperacionalPage() {
    const [tab, setTab] = useState<Tab>("ao_vivo");
    // 01/12/2026: painel da frota (telemetria_01.php)
    const [resumo, setResumo] = useState<ResumoFrota | null>(null);
    const [loadingResumo, setLoadingResumo] = useState(false);
    const [erroResumo, setErroResumo] = useState<string | null>(null);
    const [resumoDe, setResumoDe] = useState(() => { const d = new Date(); return pfYmd(new Date(d.getFullYear(), d.getMonth(), 1)); });
    const [resumoAte, setResumoAte] = useState(() => pfYmd(new Date()));
    const [infoItrack, setInfoItrack] = useState<string | null>(null);
    const [rotaIds, setRotaIds] = useState<number[] | null>(null);

    const [rows, setRows] = useState<TelemetriaRegistro[]>([]);
    const [veiculos, setVeiculos] = useState<ItrackVeiculo[]>([]);
    const [historico, setHistorico] = useState<ItrackHistoricoItem | null>(null);
    const [motoristas, setMotoristas] = useState<MotoristaResumo[]>([]);
    const [historicoVeicular, setHistoricoVeicular] = useState<HistoricoVeicularResumo[]>([]);
    const [historicoVeicularTotalKm, setHistoricoVeicularTotalKm] = useState(0);

    const [loadingRows, setLoadingRows] = useState(false);
    const [loadingVeiculos, setLoadingVeiculos] = useState(false);
    const [loadingHistorico, setLoadingHistorico] = useState(false);
    const [loadingMotoristas, setLoadingMotoristas] = useState(false);
    const [loadingHistoricoVeicular, setLoadingHistoricoVeicular] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);

    const [selectedAtendimentoId, setSelectedAtendimentoId] = useState<number | null>(null);
    const [selectedPlaca, setSelectedPlaca] = useState("");
    const [busca, setBusca] = useState("");
    const [filtroTipo, setFiltroTipo] = useState("todos");
    const [somenteComPlaca, setSomenteComPlaca] = useState(false);
    const [buscaVeiculo, setBuscaVeiculo] = useState("");
    const [filtroStatusVeiculo, setFiltroStatusVeiculo] = useState<VeiculoFiltroStatus>("todos");
    const [sortMotoristasBy, setSortMotoristasBy] = useState<MotoristaSortKey>("velocidade_maxima");
    const [sortMotoristasDirection, setSortMotoristasDirection] = useState<SortDirection>("desc");
    const [sortHistoricoBy, setSortHistoricoBy] = useState<HistoricoSortKey>("distancia");
    const [sortHistoricoDirection, setSortHistoricoDirection] = useState<SortDirection>("desc");

    const [inicio, setInicio] = useState(todayStart14());
    const [fim, setFim] = useState(todayEnd14());
    const [periodoMotorista, setPeriodoMotorista] = useState<PeriodoRapido>("7d");
    const [periodoVeicular, setPeriodoVeicular] = useState<PeriodoRapido>("7d");
    const [inicioCustom, setInicioCustom] = useState(date14ToInput(todayStart14()));
    const [fimCustom, setFimCustom] = useState(date14ToInput(todayEnd14()));
    const [ultimaAtualizacaoAoVivo, setUltimaAtualizacaoAoVivo] = useState<Date | null>(null);
    const [modalPlaca, setModalPlaca] = useState("");
    const [consumoAberto, setConsumoAberto] = useState(false);
    const [consumoPlaca, setConsumoPlaca] = useState("");
    const [consumoKmPorLitro, setConsumoKmPorLitro] = useState("10");
    const [consumoPrecoLitro, setConsumoPrecoLitro] = useState("6,00");

    const liveFetchingRef = useRef(false);
    const liveAbortRef = useRef<AbortController | null>(null);

    const loadingGeral = loadingRows || loadingVeiculos || loadingHistorico || loadingMotoristas || loadingHistoricoVeicular;

    const selectedAtendimento = useMemo(
        () => rows.find((r) => r.id === selectedAtendimentoId) || null,
        [rows, selectedAtendimentoId]
    );

    const fetchRows = useCallback(async () => {
        setLoadingRows(true);
        setMsg(null);

        try {
            const payload = await fetchJson<any>(`${TELEMETRIA_URL}?listar=1&_t=${Date.now()}`, {
                credentials: "include",
                cache: "no-store",
            });

            if (payload?.erro) throw new Error(payload.msg || "Falha ao carregar atendimentos.");

            const list = Array.isArray(payload)
                ? payload
                : Array.isArray(payload?.dados)
                    ? payload.dados
                    : [];

            setRows(list.map(normalizeRow));
        } catch (e: any) {
            setMsg(e?.message || "Falha ao carregar atendimentos.");
        } finally {
            setLoadingRows(false);
        }
    }, []);

    const fetchVeiculos = useCallback(async (silent = false, force = false) => {
        if (liveFetchingRef.current) {
            if (!force) return;
            liveAbortRef.current?.abort();
        }

        const controller = new AbortController();
        liveAbortRef.current = controller;
        liveFetchingRef.current = true;
        setLoadingVeiculos(true);
        if (!silent) setMsg(null);

        try {
            const qs = new URLSearchParams({
                itrack: "listaveiculos",
                _t: String(Date.now()),
            });

            const payload = await fetchJson<any>(`${TELEMETRIA_URL}?${qs.toString()}`, {
                credentials: "include",
                cache: "no-store",
                headers: { "Cache-Control": "no-cache" },
                signal: controller.signal,
            });

            if (payload?.erro) throw new Error(payload.msg || "Falha ao consultar veículos.");

            const list = payload?.dados?.data ?? payload?.dados ?? [];
            setVeiculos(Array.isArray(list) ? list : []);
            setUltimaAtualizacaoAoVivo(new Date());
        } catch (e: any) {
            if (e?.name !== "AbortError" && !silent) {
                setMsg(e?.message || "Falha ao consultar veículos.");
            }
        } finally {
            if (liveAbortRef.current === controller) {
                liveAbortRef.current = null;
                liveFetchingRef.current = false;
                setLoadingVeiculos(false);
            }
        }
    }, []);

    const fetchMotoristas = useCallback(async (periodoManual?: PeriodoRapido, atualizar = false) => {
        const periodo = periodoManual || periodoMotorista;
        const range = periodoToRange(periodo, inicioCustom, fimCustom);

        setLoadingMotoristas(true);
        setMsg(null);

        try {
            const qs = new URLSearchParams({
                itrack: "motoristas",
                periodo,
                inicio: range.inicio,
                fim: range.fim,
                _t: String(Date.now()),
            });

            if (atualizar) qs.set("atualizar", "1");

            const payload = await fetchJson<any>(`${TELEMETRIA_URL}?${qs.toString()}`, {
                credentials: "include",
                cache: "no-store",
            });

            if (payload?.erro) throw new Error(payload.msg || "Falha ao carregar motoristas.");

            const list = Array.isArray(payload?.dados) ? payload.dados : [];
            setMotoristas(list);
            setInicio(payload?.inicio || range.inicio);
            setFim(payload?.fim || range.fim);
            setTab("motoristas");
            setMsg(
                atualizar
                    ? `Motoristas atualizados pela iTrack: ${list.length} registro(s) em ${periodoLabel(periodo)}.`
                    : `Motoristas carregados: ${list.length} registro(s) em ${periodoLabel(periodo)}.`
            );
        } catch (e: any) {
            setMsg(e?.message || "Falha ao carregar motoristas.");
        } finally {
            setLoadingMotoristas(false);
        }
    }, [periodoMotorista, inicioCustom, fimCustom]);

    const fetchHistoricoVeicular = useCallback(async (
        periodoManual?: PeriodoRapido,
        placaManual?: string,
        atualizar = false
    ) => {
        const periodo = periodoManual || periodoVeicular;
        const placa = normalizePlaca(placaManual ?? selectedPlaca);
        const range = periodoToRange(periodo, inicioCustom, fimCustom);

        setLoadingHistoricoVeicular(true);
        setMsg(null);
        if (placa) setSelectedPlaca(placa);

        try {
            const qs = new URLSearchParams({
                itrack: "historico_veicular",
                periodo,
                inicio: range.inicio,
                fim: range.fim,
                _t: String(Date.now()),
            });

            if (placa) qs.set("placa", placa);
            if (atualizar) qs.set("atualizar", "1");

            const payload = await fetchJson<any>(`${TELEMETRIA_URL}?${qs.toString()}`, {
                credentials: "include",
                cache: "no-store",
            });

            if (payload?.erro) throw new Error(payload.msg || "Falha ao carregar histórico veicular.");

            const list = Array.isArray(payload?.dados) ? payload.dados : [];
            setHistoricoVeicular(list);
            setHistoricoVeicularTotalKm(Number(payload?.total_km ?? 0));
            setInicio(payload?.inicio || range.inicio);
            setFim(payload?.fim || range.fim);
            setTab("historico_veicular");
            setMsg(
                atualizar
                    ? `Histórico veicular atualizado pela iTrack: ${list.length} veículo(s) em ${periodoLabel(periodo)}.`
                    : `Histórico veicular carregado: ${list.length} veículo(s) em ${periodoLabel(periodo)}.`
            );
        } catch (e: any) {
            setMsg(e?.message || "Falha ao carregar histórico veicular.");
        } finally {
            setLoadingHistoricoVeicular(false);
        }
    }, [periodoVeicular, inicioCustom, fimCustom, selectedPlaca]);

    const carregarTudo = useCallback(async () => {
        await Promise.all([fetchRows(), fetchVeiculos(false, true)]);
    }, [fetchRows, fetchVeiculos]);

    const selecionarAtendimento = useCallback((row: TelemetriaRegistro) => {
        setSelectedAtendimentoId(row.id);
        const placa = normalizePlaca(row.placa || "");
        if (placa) setSelectedPlaca(placa);

        const p = rowInicioFim14(row);
        setInicio(p.inicio);
        setFim(p.fim);
    }, []);

    const consultarAtendimentoCompleto = useCallback(async (row: TelemetriaRegistro) => {
        selecionarAtendimento(row);
        const placa = normalizePlaca(row.placa || "");
        if (!placa) {
            setMsg("Este atendimento não tem placa vinculada.");
            return;
        }

        const periodo = rowInicioFim14(row);
        setInicio(periodo.inicio);
        setFim(periodo.fim);
        setInicioCustom(date14ToInput(periodo.inicio));
        setFimCustom(date14ToInput(periodo.fim));
        setPeriodoVeicular("custom");

        await fetchHistoricoVeicular("custom", placa, false);
    }, [fetchHistoricoVeicular, selecionarAtendimento]);

    const limparFiltrosAtendimentos = useCallback(() => {
        setBusca("");
        setFiltroTipo("todos");
        setSomenteComPlaca(false);
        setSelectedAtendimentoId(null);
    }, []);

    const limparFiltrosVeiculos = useCallback(() => {
        setBuscaVeiculo("");
        setFiltroStatusVeiculo("todos");
        setSelectedPlaca("");
        setModalPlaca("");
    }, []);

    const limparFiltroHistoricoVeicular = useCallback(() => {
        setSelectedPlaca("");
        setPeriodoVeicular("7d");
        setInicioCustom(date14ToInput(todayStart14()));
        setFimCustom(date14ToInput(todayEnd14()));
    }, []);

    const alternarOrdenacaoMotoristas = useCallback((key: MotoristaSortKey) => {
        if (sortMotoristasBy === key) {
            setSortMotoristasDirection((d) => d === "asc" ? "desc" : "asc");
            return;
        }
        setSortMotoristasBy(key);
        setSortMotoristasDirection(key === "motorista" ? "asc" : "desc");
    }, [sortMotoristasBy]);

    const alternarOrdenacaoHistorico = useCallback((key: HistoricoSortKey) => {
        if (sortHistoricoBy === key) {
            setSortHistoricoDirection((d) => d === "asc" ? "desc" : "asc");
            return;
        }
        setSortHistoricoBy(key);
        setSortHistoricoDirection(key === "placa" ? "asc" : "desc");
    }, [sortHistoricoBy]);

    useEffect(() => {
        fetchRows();
    }, [fetchRows]);

    useEffect(() => {
        if (tab !== "ao_vivo" && tab !== "lista_veiculos") return;

        fetchVeiculos(true);

        const id = window.setInterval(() => {
            fetchVeiculos(true);
        }, LIVE_REFRESH_MS);

        return () => window.clearInterval(id);
    }, [tab, fetchVeiculos]);

    useEffect(() => {
        return () => {
            liveAbortRef.current?.abort();
        };
    }, []);

    const veiculosPontos = useMemo(() => veiculos.map(veiculoPonto).filter(Boolean) as Ponto[], [veiculos]);
    const pontosHistorico = useMemo(() => posicoesToPontos(historico?.posicoes ?? []), [historico]);

    const atendimentoSelecionadoPontos = useMemo(() => {
        if (!selectedAtendimento) return [];
        return parsePontosJson(selectedAtendimento.pontos_json);
    }, [selectedAtendimento]);

    const mapaPrincipalPontos = useMemo(() => {
        if (selectedAtendimento && atendimentoSelecionadoPontos.length > 0) return atendimentoSelecionadoPontos;
        return veiculosPontos;
    }, [selectedAtendimento, atendimentoSelecionadoPontos, veiculosPontos]);

    const veiculoModal = useMemo(() => {
        const placa = normalizePlaca(modalPlaca);
        if (!placa) return null;
        return veiculos.find((v) => normalizePlaca(v.placa) === placa) || null;
    }, [veiculos, modalPlaca]);

    const rowsFiltradas = useMemo(() => {
        const q = busca.trim().toLowerCase();
        return rows.filter((r) => {
            if (somenteComPlaca && !normalizePlaca(r.placa || "")) return false;
            if (filtroTipo !== "todos" && String(r.tipo || "") !== filtroTipo) return false;
            if (!q) return true;

            const alvo = [
                r.id,
                r.sepultamento_id,
                r.falecido,
                r.agente,
                r.tipo,
                r.veiculo_nome,
                r.placa,
                r.nome_motorista,
                r.observacao,
            ].join(" ").toLowerCase();

            return alvo.includes(q);
        });
    }, [rows, busca, filtroTipo, somenteComPlaca]);

    const veiculosFiltrados = useMemo(() => {
        const q = buscaVeiculo.trim().toLowerCase();

        return veiculos.filter((v) => {
            const ponto = veiculoPonto(v);
            const st = statusVeiculo(v).label;

            if (filtroStatusVeiculo === "em_movimento" && st !== "Em movimento") return false;
            if (filtroStatusVeiculo === "ligado_parado" && st !== "Ligado/parado") return false;
            if (filtroStatusVeiculo === "desligado" && st !== "Desligado") return false;
            if (filtroStatusVeiculo === "sem_localizacao" && ponto) return false;
            if (filtroStatusVeiculo === "excesso_velocidade" && !velocidadeAlerta(v.velocidade)) return false;
            if (!q) return true;

            const alvo = [
                v.placa,
                placaComTraco(v.placa),
                veiculoDescricao(v),
                veiculoCliente(v),
                veiculoRastreador(v),
                veiculoMotorista(v),
                v.localizacao,
                st,
            ].join(" ").toLowerCase();

            return alvo.includes(q);
        });
    }, [veiculos, buscaVeiculo, filtroStatusVeiculo]);

    const motoristasOrdenados = useMemo(() => {
        const valor = (m: MotoristaResumo) => {
            if (sortMotoristasBy === "motorista") return String(m.motorista ?? m.nome_motorista ?? "").toLowerCase();
            if (sortMotoristasBy === "velocidade_media") return Number(motoristaVelocidadeMedia(m) ?? -1);
            if (sortMotoristasBy === "velocidade_maxima") return Number(motoristaVelocidadeMaxima(m) ?? -1);
            if (sortMotoristasBy === "km_total") return Number(motoristaKmTotal(m) ?? -1);
            return 0;
        };

        return [...motoristas].sort((a, b) => {
            const va = valor(a);
            const vb = valor(b);
            const res = typeof va === "string" || typeof vb === "string" ? String(va).localeCompare(String(vb), "pt-BR") : Number(va) - Number(vb);
            return sortMotoristasDirection === "asc" ? res : -res;
        });
    }, [motoristas, sortMotoristasBy, sortMotoristasDirection]);

    const historicoVeicularOrdenado = useMemo(() => {
        const valor = (h: HistoricoVeicularResumo) => {
            if (sortHistoricoBy === "placa") return normalizePlaca(h.placa);
            if (sortHistoricoBy === "distancia") return Number(h.distancia_percorrida_km ?? distanciaKm(h as any));
            return Number((h as any)[sortHistoricoBy] ?? 0);
        };

        return [...historicoVeicular].sort((a, b) => {
            const va = valor(a);
            const vb = valor(b);
            const res = typeof va === "string" || typeof vb === "string" ? String(va).localeCompare(String(vb), "pt-BR") : Number(va) - Number(vb);
            return sortHistoricoDirection === "asc" ? res : -res;
        });
    }, [historicoVeicular, sortHistoricoBy, sortHistoricoDirection]);

    const exportarVeiculosCsv = useCallback(() => {
        baixarCsv("veiculos-itrack.csv", ["Placa", "Veículo", "Cliente", "Motorista", "Status", "Velocidade", "Ignição", "GPS", "Última posição", "Localização", "Hodômetro"], veiculosFiltrados.map((v) => [
            placaComTraco(v.placa),
            veiculoDescricao(v),
            veiculoCliente(v),
            veiculoMotorista(v),
            statusVeiculo(v).label,
            fmtKmH(v.velocidade),
            Number(v.ignicao) === 1 ? "Ligada" : "Desligada",
            v.gps ?? "-",
            fmtDataHora(veiculoDataPosicao(v)),
            v.localizacao || "-",
            v.hodometro != null ? fmtM(v.hodometro) : "-",
        ]));
    }, [veiculosFiltrados]);

    const exportarAtendimentosCsv = useCallback(() => {
        baixarCsv("atendimentos-telemetria.csv", ["ID", "Sepultamento", "Falecido", "Tipo", "Placa", "Veículo", "Agente", "Motorista", "Início", "Fim", "Distância", "Vel. média", "Vel. máxima", "Duração"], rowsFiltradas.map((r) => [
            r.id,
            r.sepultamento_id ?? "-",
            r.falecido || "-",
            tipoLabel(r.tipo),
            placaComTraco(r.placa),
            r.veiculo_nome || "-",
            r.agente || "-",
            r.nome_motorista || "-",
            fmtDataHora(r.inicio_iso || r.inicio_ts),
            fmtDataHora(r.fim_iso || r.fim_ts),
            fmtKm(r.distancia_km),
            fmtKmH(r.velocidade_media),
            fmtKmH(r.velocidade_max),
            fmtDur(r.duracao_s),
        ]));
    }, [rowsFiltradas]);

    const exportarMotoristasCsv = useCallback(() => {
        baixarCsv("motoristas-telemetria.csv", ["Motorista", "Vel. média", "Vel. máxima", "Km rodado"], motoristasOrdenados.map((m) => [
            m.motorista ?? m.nome_motorista ?? "Não informado",
            fmtKmH(motoristaVelocidadeMedia(m)),
            fmtKmH(motoristaVelocidadeMaxima(m)),
            fmtKm(motoristaKmTotal(m)),
        ]));
    }, [motoristasOrdenados]);

    const exportarHistoricoVeicularCsv = useCallback(() => {
        baixarCsv("historico-veicular.csv", ["Veículo", "Placa", "Hod. inicial", "Hod. final", "Km total rodado"], historicoVeicularOrdenado.map((d) => [
            d.descricao_veiculo ?? d.descricaoVeiculo ?? "-",
            placaComTraco(d.placa),
            fmtM(d.hodometro_inicial ?? d.hodometroInicial),
            fmtM(d.hodometro_final ?? d.hodometroFinal),
            fmtKm(d.distancia_percorrida_km ?? distanciaKm(d as any)),
        ]));
    }, [historicoVeicularOrdenado]);

    const kpis = useMemo(() => {
        const emMovimento = veiculos.filter((v) => statusVeiculo(v).label === "Em movimento").length;
        const ligados = veiculos.filter((v) => Number(v.ignicao) === 1).length;
        const atendComPlaca = rows.filter((r) => normalizePlaca(r.placa || "")).length;
        const semLocalizacao = veiculos.filter((v) => !veiculoPonto(v)).length;
        const excessoVelocidade = veiculos.filter((v) => velocidadeAlerta(v.velocidade)).length;

        return {
            veiculos: veiculos.length,
            emMovimento,
            ligados,
            atendimentos: rows.length,
            atendComPlaca,
            semLocalizacao,
            excessoVelocidade,
        };
    }, [veiculos, rows]);

    const resumoHistorico = useMemo(() => {
        const pos = posicoesOrdenadas(historico?.posicoes ?? []);
        if (!pos.length) return null;

        const velocidades = pos.map((p) => Number(p.velocidade)).filter(Number.isFinite);
        const vmax = velocidades.length ? Math.max(...velocidades) : 0;
        const vmed = velocidades.length ? velocidades.reduce((a, b) => a + b, 0) / velocidades.length : 0;
        const hodometros = pos.map((p) => Number(p.hodometro)).filter(Number.isFinite);
        const hIni = hodometros.length ? hodometros[0] : null;
        const hFim = hodometros.length ? hodometros[hodometros.length - 1] : null;

        return {
            total: pos.length,
            vmax,
            vmed,
            hIni,
            hFim,
            distanciaHodometroM: hIni != null && hFim != null ? Math.max(0, hFim - hIni) : null,
            inicio: pos[0]?.dataHoraPosicao ?? pos[0]?.data_hora_posicao,
            fim: pos[pos.length - 1]?.dataHoraPosicao ?? pos[pos.length - 1]?.data_hora_posicao,
        };
    }, [historico]);

    const fetchResumo = useCallback(async (de?: string, ate?: string) => {
        const d = de || resumoDe;
        const a = ate || resumoAte;
        setResumoDe(d);
        setResumoAte(a);
        setLoadingResumo(true);
        setErroResumo(null);
        try {
            const r = await fetch(`${TELEMETRIA_01_URL}?action=resumo&de=${d}&ate=${a}&_t=${Date.now()}`, { credentials: "include", cache: "no-store" });
            if (r.status === 401) {
                window.location.href = "/login";
                return;
            }
            const j = await r.json().catch(() => null);
            if (!j || j.erro) throw new Error(j?.msg || `Falha ao carregar o painel (HTTP ${r.status}).`);
            setResumo(j.dados as ResumoFrota);
        } catch (e: any) {
            setErroResumo(e?.message || "Falha ao carregar o painel.");
        } finally {
            setLoadingResumo(false);
        }
    }, [resumoDe, resumoAte]);

    const atualizarItrack = useCallback(async () => {
        setLoadingResumo(true);
        setErroResumo(null);
        let novas = 0;
        let ultimo: any = null;
        try {
            for (let i = 0; i < 40; i++) {
                const r = await fetch(`${TELEMETRIA_01_URL}?action=sincronizar`, { method: "POST", credentials: "include", cache: "no-store" });
                if (r.status === 401) {
                    window.location.href = "/login";
                    return;
                }
                const j = await r.json().catch(() => null);
                if (!j || j.erro) throw new Error(j?.msg || `Falha ao buscar na iTrack (HTTP ${r.status}).`);
                const d = j.dados || {};
                ultimo = d;
                novas += Number(d.posicoes || 0);
                setInfoItrack(`Buscando na iTrack: ${novas.toLocaleString("pt-BR")} posições recebidas, até ${pfDataHora(d.ultima_posicao)}...`);
                if (d.em_dia || !d.janelas) break;
            }
            if (novas > 0 || !ultimo) {
                setInfoItrack(`Busca concluída: ${novas.toLocaleString("pt-BR")} posições recebidas.`);
            } else {
                // 01/12/2026: sem posições, mostra o que a iTrack respondeu (frota e cada placa)
                const msgs = Object.entries(ultimo.mensagens_itrack || {}).map(([k, v]) => `${k.length === 7 ? `${k.slice(0, 3)}-${k.slice(3)}` : k}: ${v || "sem resposta"}`);
                const teste = ultimo.diagnostico?.frota_24h ? ` Teste da frota nas últimas 24 h: ${ultimo.diagnostico.frota_24h.mensagem || "sem mensagem"}.` : "";
                setInfoItrack(`A iTrack não devolveu posições (modo ${ultimo.modo === "frota" ? "frota" : "placa por placa"}, buscado até ${pfDataHora(ultimo.buscado_ate)}).${teste} Respostas: ${msgs.join(" · ") || "nenhuma"}.`);
            }
        } catch (e: any) {
            setErroResumo(e?.message || "Falha ao buscar na iTrack.");
            setInfoItrack(null);
        }
        await fetchResumo();
    }, [fetchResumo]);

    useEffect(() => {
        if ((tab === "uso_frota" || tab === "motoristas" || tab === "excessos" || tab === "atendimentos") && !resumo && !loadingResumo) {
            fetchResumo();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab]);

    const abaFrota = tab === "uso_frota" || tab === "motoristas" || tab === "excessos";

    const mensagemMapaVazio = useMemo(() => {
        if (tab === "atendimentos") return "Selecione um atendimento com pontos salvos para exibir a rota no mapa.";
        if (tab === "motoristas") return "A aba Motorista mostra velocidade média, máxima e km rodado por condutor.";
        if (tab === "historico_veicular") return "A aba Histórico Veicular mostra veículo, placa, hodômetro e km total rodado no período.";
        return "Clique em Atualizar agora para carregar as posições atuais.";
    }, [tab]);

    return (
        <div className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-6 dark:bg-[#1C2334] dark:text-white">
            {msg && (
                <div className="mb-5 rounded-xl border bg-white p-3 text-sm text-slate-700 shadow-sm dark:bg-[#232B3F] dark:text-[#D6DCE8]">
                    {msg}
                </div>
            )}

            <VehicleSpeedModal
                veiculo={veiculoModal}
                lastUpdate={ultimaAtualizacaoAoVivo}
                onClose={() => setModalPlaca("")}
            />

            <nav className="mb-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <TabButton active={tab === "ao_vivo"} onClick={() => setTab("ao_vivo")}>
                    Ao vivo
                </TabButton>
                <TabButton active={tab === "uso_frota"} onClick={() => setTab("uso_frota")}>
                    Uso da Frota
                </TabButton>
                <TabButton active={tab === "motoristas"} onClick={() => setTab("motoristas")}>
                    Motoristas
                </TabButton>
                <TabButton active={tab === "excessos"} onClick={() => setTab("excessos")}>
                    Excessos de velocidade
                </TabButton>
                <TabButton active={tab === "atendimentos"} onClick={() => setTab("atendimentos")}>
                    Atendimentos
                </TabButton>
                <TabButton active={tab === "historico_veicular"} onClick={() => {
                    setTab("historico_veicular");
                    if (historicoVeicular.length === 0) fetchHistoricoVeicular();
                }}>
                    Histórico Veicular
                </TabButton>
            </nav>

            {(tab === "ao_vivo" || tab === "lista_veiculos") && (
                <PainelAoVivo
                    veiculos={veiculos}
                    loading={loadingVeiculos}
                    lastUpdate={ultimaAtualizacaoAoVivo}
                    resumo={{ veiculos: kpis.veiculos, emMovimento: kpis.emMovimento, ligados: kpis.ligados, semLocalizacao: kpis.semLocalizacao, velAlta: kpis.excessoVelocidade }}
                    onAtualizar={() => fetchVeiculos(false, true)}
                    onDetalhe={(placa) => setModalPlaca(normalizePlaca(placa))}
                    onExportar={exportarVeiculosCsv}
                />
            )}

            {tab === "atendimentos" && (
                <ResumoAtendimentosFrota
                    resumo={resumo}
                    loading={loadingResumo}
                    erro={erroResumo}
                    de={resumoDe}
                    ate={resumoAte}
                    onConsultar={(d, a) => fetchResumo(d, a)}
                    onAtualizarItrack={atualizarItrack}
                    onVerRota={(ids) => setRotaIds(ids)}
                    info={infoItrack}
                />
            )}

            {/* 01/12/2026: a lista antiga (Atendimentos funerários, pelos pontos do app) deu lugar à lista por atendimento acima */}
            {rotaIds ? <ModalRota ids={rotaIds} onFechar={() => setRotaIds(null)} /> : null}

            {abaFrota && (
                <PainelFrota
                    info={infoItrack}
                    aba={tab as "uso_frota" | "motoristas" | "excessos"}
                    resumo={resumo}
                    loading={loadingResumo}
                    erro={erroResumo}
                    de={resumoDe}
                    ate={resumoAte}
                    onConsultar={(d, a) => fetchResumo(d, a)}
                    onAtualizarItrack={atualizarItrack}
                />
            )}

            {tab === "historico_veicular" && (
                <section className="rounded-2xl border bg-white p-4 shadow-sm dark:bg-[#232B3F]">
                    <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
                        <div>
                            <h2 className="text-lg font-semibold">Histórico Veicular</h2>
                            <p className="text-sm text-slate-500 dark:text-[#AEB9CF]">
                                Veículo, placa, hodômetro inicial/final e km total rodado no período selecionado.
                            </p>
                        </div>

                        <PeriodoControls
                            periodo={periodoVeicular}
                            setPeriodo={setPeriodoVeicular}
                            inicioCustom={inicioCustom}
                            setInicioCustom={setInicioCustom}
                            fimCustom={fimCustom}
                            setFimCustom={setFimCustom}
                            onConsultar={() => fetchHistoricoVeicular()}
                            loading={loadingHistoricoVeicular}
                            buttonText="Consultar veículos"
                        />
                    </div>

                    <div className="mb-4 grid gap-2 md:grid-cols-2 xl:grid-cols-[1fr_auto_auto_auto_auto]">
                        <input
                            value={selectedPlaca}
                            onChange={(e) => setSelectedPlaca(normalizePlaca(e.target.value))}
                            placeholder="Filtrar por placa, ex.: ABC1234"
                            className="rounded-xl border px-3 py-2 text-sm uppercase"
                            maxLength={7}
                        />

                        <button
                            onClick={() => fetchHistoricoVeicular(periodoVeicular, selectedPlaca || undefined)}
                            disabled={loadingHistoricoVeicular}
                            className="inline-flex w-full items-center justify-center rounded-xl border px-4 py-2 text-sm font-medium disabled:opacity-60 xl:w-auto"
                        >
                            Filtrar placa
                        </button>

                        <button
                            onClick={() => fetchHistoricoVeicular(periodoVeicular, selectedPlaca || undefined, true)}
                            disabled={loadingHistoricoVeicular}
                            className="inline-flex w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60 xl:w-auto dark:bg-[#3D6A99]"
                        >
                            {loadingHistoricoVeicular ? "Atualizando..." : "Atualizar iTrack"}
                        </button>

                        <button
                            onClick={limparFiltroHistoricoVeicular}
                            className="inline-flex w-full items-center justify-center rounded-xl border px-4 py-2 text-sm font-medium xl:w-auto"
                        >
                            Limpar
                        </button>

                        <button
                            onClick={exportarHistoricoVeicularCsv}
                            disabled={historicoVeicularOrdenado.length === 0}
                            className="inline-flex w-full items-center justify-center rounded-xl border bg-white px-4 py-2 text-sm font-medium disabled:opacity-60 xl:w-auto dark:bg-[#232B3F]"
                        >
                            Exportar CSV
                        </button>
                    </div>

                    {historicoVeicularOrdenado.length === 0 ? (
                        <EmptyState title="Nenhum histórico veicular encontrado" text="Consulte um período ou clique em Atualizar iTrack para buscar hodômetro e km total rodado." />
                    ) : (
                        <div className="space-y-4">
                            <div className="grid gap-2 md:grid-cols-3">
                                <KPI label="Veículos" value={String(historicoVeicularOrdenado.length)} />
                                <KPI label="Km total rodado" value={fmtKm(historicoVeicularTotalKm)} />
                                <KPI label="Período" value={periodoLabel(periodoVeicular)} />
                            </div>

                            <div className="overflow-x-auto rounded-2xl border">
                                <table className="min-w-full text-left text-sm">
                                    <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500 dark:bg-[#1C2334] dark:text-[#AEB9CF]">
                                        <tr>
                                            <th className="px-3 py-2">Veículo</th>
                                            <th className="px-3 py-2"><SortButton active={sortHistoricoBy === "placa"} direction={sortHistoricoDirection} onClick={() => alternarOrdenacaoHistorico("placa")}>Placa</SortButton></th>
                                            <th className="px-3 py-2">Hod. inicial</th>
                                            <th className="px-3 py-2"><SortButton active={sortHistoricoBy === "hodometro_final"} direction={sortHistoricoDirection} onClick={() => alternarOrdenacaoHistorico("hodometro_final")}>Hod. final</SortButton></th>
                                            <th className="px-3 py-2"><SortButton active={sortHistoricoBy === "distancia"} direction={sortHistoricoDirection} onClick={() => alternarOrdenacaoHistorico("distancia")}>Km total rodado</SortButton></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {historicoVeicularOrdenado.map((d, idx) => (
                                            <tr key={`${d.placa}-${idx}`} className="border-b last:border-0">
                                                <td className="px-3 py-2">{d.descricao_veiculo ?? d.descricaoVeiculo ?? "-"}</td>
                                                <td className="px-3 py-2 font-medium">{placaComTraco(d.placa)}</td>
                                                <td className="px-3 py-2">{fmtM(d.hodometro_inicial ?? d.hodometroInicial)}</td>
                                                <td className="px-3 py-2">{fmtM(d.hodometro_final ?? d.hodometroFinal)}</td>
                                                <td className="px-3 py-2 font-semibold">{fmtKm(d.distancia_percorrida_km ?? distanciaKm(d as any))}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}


function PeriodoControls({
    periodo,
    setPeriodo,
    inicioCustom,
    setInicioCustom,
    fimCustom,
    setFimCustom,
    onConsultar,
    loading,
    buttonText,
}: {
    periodo: PeriodoRapido;
    setPeriodo: (p: PeriodoRapido) => void;
    inicioCustom: string;
    setInicioCustom: (v: string) => void;
    fimCustom: string;
    setFimCustom: (v: string) => void;
    onConsultar: () => void;
    loading: boolean;
    buttonText: string;
}) {
    return (
        <div className="grid w-full gap-2 sm:grid-cols-2 md:w-auto md:grid-cols-none md:flex md:items-end">
            <div className="grid gap-1">
                <label className="text-xs font-medium text-slate-500 dark:text-[#AEB9CF]">Período</label>
                <select
                    value={periodo}
                    onChange={(e) => setPeriodo(e.target.value as PeriodoRapido)}
                    className="rounded-xl border px-3 py-2 text-sm"
                >
                    <option value="1d">Hoje</option>
                    <option value="7d">Últimos 7 dias</option>
                    <option value="30d">Últimos 30 dias</option>
                    <option value="custom">Período específico</option>
                </select>
            </div>

            {periodo === "custom" && (
                <>
                    <div className="grid gap-1">
                        <label className="text-xs font-medium text-slate-500 dark:text-[#AEB9CF]">Início</label>
                        <input
                            type="date"
                            value={inicioCustom}
                            onChange={(e) => setInicioCustom(e.target.value)}
                            className="rounded-xl border px-3 py-2 text-sm"
                        />
                    </div>

                    <div className="grid gap-1">
                        <label className="text-xs font-medium text-slate-500 dark:text-[#AEB9CF]">Fim</label>
                        <input
                            type="date"
                            value={fimCustom}
                            onChange={(e) => setFimCustom(e.target.value)}
                            className="rounded-xl border px-3 py-2 text-sm"
                        />
                    </div>
                </>
            )}

            <button
                onClick={onConsultar}
                disabled={loading}
                className="inline-flex w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60 md:w-auto dark:bg-[#3D6A99]"
            >
                {loading ? "Consultando..." : buttonText}
            </button>
        </div>
    );
}


function ConsumoModal({
    open,
    veiculos,
    historicoVeicular,
    placa,
    setPlaca,
    kmPorLitro,
    setKmPorLitro,
    precoLitro,
    setPrecoLitro,
    periodo,
    setPeriodo,
    inicioCustom,
    setInicioCustom,
    fimCustom,
    setFimCustom,
    loading,
    onConsultar,
    onClose,
}: {
    open: boolean;
    veiculos: ItrackVeiculo[];
    historicoVeicular: HistoricoVeicularResumo[];
    placa: string;
    setPlaca: (v: string) => void;
    kmPorLitro: string;
    setKmPorLitro: (v: string) => void;
    precoLitro: string;
    setPrecoLitro: (v: string) => void;
    periodo: PeriodoRapido;
    setPeriodo: (p: PeriodoRapido) => void;
    inicioCustom: string;
    setInicioCustom: (v: string) => void;
    fimCustom: string;
    setFimCustom: (v: string) => void;
    loading: boolean;
    onConsultar: () => void;
    onClose: () => void;
}) {
    const opcoesVeiculo = useMemo(() => {
        const map = new Map<string, { placa: string; label: string }>();

        historicoVeicular.forEach((h) => {
            const p = normalizePlaca(h.placa || "");
            if (!p) return;
            const nome = h.descricao_veiculo ?? h.descricaoVeiculo ?? "Veículo";
            map.set(p, { placa: p, label: `${placaComTraco(p)} • ${nome}` });
        });

        veiculos.forEach((v) => {
            const p = normalizePlaca(v.placa || "");
            if (!p || map.has(p)) return;
            map.set(p, { placa: p, label: `${placaComTraco(p)} • ${veiculoDescricao(v)}` });
        });

        return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
    }, [veiculos, historicoVeicular]);

    const placaNormalizada = normalizePlaca(placa);
    const historicoSelecionado = historicoVeicular.find((h) => normalizePlaca(h.placa || "") === placaNormalizada) || null;
    const veiculoSelecionado = veiculos.find((v) => normalizePlaca(v.placa || "") === placaNormalizada) || null;

    const kmRodado = historicoSelecionado ? distanciaKm(historicoSelecionado as any) : 0;
    const consumoKmLitro = parseNumeroBr(kmPorLitro);
    const preco = parseNumeroBr(precoLitro);
    const litrosEstimados = consumoKmLitro > 0 ? kmRodado / consumoKmLitro : 0;
    const gastoEstimado = litrosEstimados * preco;
    const podeCalcular = !!placaNormalizada && consumoKmLitro > 0 && preco > 0;

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm">
            <div className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-[2rem] border bg-white shadow-2xl dark:bg-[#232B3F]">
                <div className="relative overflow-hidden rounded-t-[2rem] bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 px-5 py-5 text-white">
                    <div className="absolute -right-16 -top-16 h-44 w-44 rounded-full bg-emerald-400/20 blur-3xl" />
                    <div className="absolute -bottom-20 left-8 h-44 w-44 rounded-full bg-[#3D6A99]/10 blur-3xl" />

                    <div className="relative flex items-start justify-between gap-4">
                        <div>
                            <div className="text-xs font-bold uppercase tracking-[0.24em] text-emerald-200">Consumo</div>
                            <h2 className="mt-2 text-2xl font-black">Estimativa de combustível</h2>
                            <p className="mt-1 max-w-xl text-sm text-slate-200">
                                Escolha o veículo, informe o consumo médio e o preço do combustível para estimar o gasto no período selecionado.
                            </p>
                        </div>

                        <button
                            onClick={onClose}
                            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-xl font-bold text-white ring-1 ring-white/20 transition hover:bg-white/20"
                            aria-label="Fechar"
                        >
                            ×
                        </button>
                    </div>
                </div>

                <div className="space-y-5 p-5">
                    <div className="grid gap-3 md:grid-cols-2">
                        <div className="grid gap-1 md:col-span-2">
                            <label className="text-xs font-medium text-slate-500 dark:text-[#AEB9CF]">Veículo</label>
                            <select
                                value={placaNormalizada}
                                onChange={(e) => setPlaca(normalizePlaca(e.target.value))}
                                className="rounded-xl border px-3 py-2 text-sm"
                            >
                                <option value="">Selecione um veículo</option>
                                {opcoesVeiculo.map((op) => (
                                    <option key={op.placa} value={op.placa}>{op.label}</option>
                                ))}
                            </select>
                        </div>

                        <div className="grid gap-1">
                            <label className="text-xs font-medium text-slate-500 dark:text-[#AEB9CF]">Km por litro</label>
                            <input
                                value={kmPorLitro}
                                onChange={(e) => setKmPorLitro(e.target.value)}
                                inputMode="decimal"
                                placeholder="Ex.: 10"
                                className="rounded-xl border px-3 py-2 text-sm"
                            />
                        </div>

                        <div className="grid gap-1">
                            <label className="text-xs font-medium text-slate-500 dark:text-[#AEB9CF]">Preço do combustível</label>
                            <input
                                value={precoLitro}
                                onChange={(e) => setPrecoLitro(e.target.value)}
                                inputMode="decimal"
                                placeholder="Ex.: 6,00"
                                className="rounded-xl border px-3 py-2 text-sm"
                            />
                        </div>
                    </div>

                    <div className="rounded-2xl border bg-slate-50 p-3 dark:bg-[#1C2334]">
                        <PeriodoControls
                            periodo={periodo}
                            setPeriodo={setPeriodo}
                            inicioCustom={inicioCustom}
                            setInicioCustom={setInicioCustom}
                            fimCustom={fimCustom}
                            setFimCustom={setFimCustom}
                            onConsultar={onConsultar}
                            loading={loading}
                            buttonText="Calcular consumo"
                        />
                    </div>

                    {!placaNormalizada && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-[#F2CB3F]/40 dark:bg-[#F2CB3F]/15 dark:text-[#F2CB3F]">
                            Selecione um veículo para calcular o consumo.
                        </div>
                    )}

                    {placaNormalizada && !historicoSelecionado && (
                        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800 dark:border-[#3D6A99]/60 dark:bg-[#3D6A99]/20 dark:text-[#A9BED6]">
                            Não há histórico carregado para {placaComTraco(placaNormalizada)} neste período. Clique em <strong>Calcular consumo</strong> para consultar o histórico veicular existente.
                        </div>
                    )}

                    <div className="grid gap-3 md:grid-cols-4">
                        <KPI label="Período" value={periodoLabel(periodo)} compact />
                        <KPI label="Km rodado" value={fmtKm(kmRodado)} compact />
                        <KPI label="Litros estimados" value={podeCalcular ? `${litrosEstimados.toFixed(2).replace(".", ",")} L` : "-"} compact />
                        <KPI label="Gasto estimado" value={podeCalcular ? fmtMoeda(gastoEstimado) : "-"} compact />
                    </div>

                    <div className="rounded-2xl border p-4 text-sm">
                        <div className="grid gap-3">
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-slate-500 dark:text-[#AEB9CF]">Veículo</span>
                                <span className="text-right font-semibold text-slate-900 dark:text-white">
                                    {historicoSelecionado?.descricao_veiculo ?? historicoSelecionado?.descricaoVeiculo ?? (veiculoSelecionado ? veiculoDescricao(veiculoSelecionado) : "-")}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-slate-500 dark:text-[#AEB9CF]">Placa</span>
                                <span className="text-right font-semibold text-slate-900 dark:text-white">{placaNormalizada ? placaComTraco(placaNormalizada) : "-"}</span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-slate-500 dark:text-[#AEB9CF]">Consumo informado</span>
                                <span className="text-right font-semibold text-slate-900 dark:text-white">{consumoKmLitro > 0 ? `${consumoKmLitro.toFixed(2).replace(".", ",")} km/L` : "-"}</span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-slate-500 dark:text-[#AEB9CF]">Preço por litro</span>
                                <span className="text-right font-semibold text-slate-900 dark:text-white">{preco > 0 ? fmtMoeda(preco) : "-"}</span>
                            </div>
                        </div>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-500 dark:text-[#AEB9CF]">
                        O cálculo é estimado: km rodado ÷ km por litro × preço do combustível. Ele usa o histórico veicular já consultado para o período selecionado.
                    </p>
                </div>
            </div>
        </div>
    );
}

function VehicleSpeedModal({
    veiculo,
    lastUpdate,
    onClose,
}: {
    veiculo: ItrackVeiculo | null;
    lastUpdate?: Date | null;
    onClose: () => void;
}) {
    if (!veiculo) return null;

    const velocidade = Math.max(0, Number(veiculo.velocidade || 0));
    const maxSpeed = 180;
    const pct = Math.min(1, velocidade / maxSpeed);
    const angle = -118 + pct * 236;
    const st = statusVeiculo(veiculo);
    const isHighSpeed = velocidadeAlerta(velocidade);

    return (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm">
            <div className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-[2rem] border border-white/70 bg-white shadow-2xl dark:bg-[#232B3F]">
                <div className="relative overflow-hidden rounded-t-[2rem] bg-slate-950 px-5 pb-6 pt-5 text-white">
                    <div className="absolute -right-16 -top-16 h-40 w-40 rounded-full bg-[#3D6A99]/20 blur-2xl" />
                    <div className="absolute -bottom-20 left-8 h-44 w-44 rounded-full bg-blue-500/20 blur-3xl" />

                    <div className="relative flex items-start justify-between gap-4">
                        <div>
                            <div className="text-xs font-bold uppercase tracking-[0.24em] text-[#A9BED6]">Painel do veículo</div>
                            <div className="mt-2 text-xl font-black leading-tight">{veiculoDescricao(veiculo)}</div>
                            <div className="mt-1 inline-flex rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-white ring-1 ring-white/15">
                                {placaComTraco(veiculo.placa)}
                            </div>
                        </div>

                        <button
                            onClick={onClose}
                            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-xl font-bold text-white ring-1 ring-white/20 transition hover:bg-white/20"
                            aria-label="Fechar"
                        >
                            ×
                        </button>
                    </div>

                    <div className="relative mt-5 rounded-[1.5rem] bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur">
                        <div className="mx-auto max-w-[280px]">
                            <div className="relative mx-auto h-40 w-full overflow-hidden">
                                <div
                                    className="absolute left-1/2 top-4 h-56 w-56 -translate-x-1/2 rounded-full border border-white/10 shadow-inner"
                                    style={{
                                        background: `conic-gradient(from 242deg, #22c55e 0deg, #22c55e ${Math.min(128, pct * 236)}deg, #f59e0b ${Math.min(128, pct * 236)}deg, #f59e0b ${Math.min(190, pct * 236)}deg, #ef4444 ${Math.min(190, pct * 236)}deg, #ef4444 ${pct * 236}deg, rgba(255,255,255,0.12) ${pct * 236}deg, rgba(255,255,255,0.12) 236deg, transparent 236deg)`,
                                    }}
                                />
                                <div className="absolute left-1/2 top-10 h-44 w-44 -translate-x-1/2 rounded-full bg-slate-950 shadow-[inset_0_0_35px_rgba(15,23,42,0.9)]" />

                                {Array.from({ length: 7 }).map((_, i) => {
                                    const a = -118 + i * (236 / 6);
                                    return (
                                        <div
                                            key={i}
                                            className="absolute left-1/2 top-[124px] h-[2px] w-5 origin-left rounded-full bg-white/50 dark:bg-[#232B3F]/50"
                                            style={{ transform: `rotate(${a}deg) translateX(88px)` }}
                                        />
                                    );
                                })}

                                <div
                                    className="absolute left-1/2 top-[124px] h-1.5 w-[86px] origin-left rounded-full bg-white shadow-[0_0_18px_rgba(255,255,255,0.65)] transition-transform duration-500 dark:bg-[#232B3F]"
                                    style={{ transform: `rotate(${angle}deg) translateY(-50%)` }}
                                />
                                <div className="absolute left-1/2 top-[124px] h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white bg-slate-950 shadow-lg" />

                                <div className="absolute inset-x-0 bottom-0 text-center">
                                    <div className="text-6xl font-black leading-none tracking-tight text-white tabular-nums">
                                        {velocidade.toFixed(0)}
                                    </div>
                                    <div className="mt-1 text-xs font-bold uppercase tracking-[0.25em] text-[#E9EFF6]">km/h</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="space-y-4 p-5">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-2xl border bg-slate-50 p-3 dark:bg-[#1C2334]">
                            <div className="text-xs font-medium text-slate-500 dark:text-[#AEB9CF]">Status</div>
                            <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{st.label}</div>
                        </div>
                        <div className="rounded-2xl border bg-slate-50 p-3 dark:bg-[#1C2334]">
                            <div className="text-xs font-medium text-slate-500 dark:text-[#AEB9CF]">Ignição</div>
                            <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{Number(veiculo.ignicao) === 1 ? "Ligada" : "Desligada"}</div>
                        </div>
                    </div>

                    {isHighSpeed && (
                        <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700 dark:border-[#FF9C92]/40 dark:bg-[#FF9C92]/15 dark:text-[#FF9C92]">
                            Atenção: velocidade acima do limite de referência de {LIMITE_VELOCIDADE_ALERTA} km/h.
                        </div>
                    )}

                    <div className="rounded-2xl border p-4 text-sm">
                        <div className="grid gap-3">
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-slate-500 dark:text-[#AEB9CF]">Motorista</span>
                                <span className="text-right font-semibold text-slate-900 dark:text-white">{veiculoMotorista(veiculo)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-slate-500 dark:text-[#AEB9CF]">Última posição</span>
                                <span className="text-right font-semibold text-slate-900 dark:text-white">{fmtDataHora(veiculoDataPosicao(veiculo))}</span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-slate-500 dark:text-[#AEB9CF]">Atualizado na tela</span>
                                <span className="text-right font-semibold text-slate-900 dark:text-white">{lastUpdate ? lastUpdate.toLocaleTimeString("pt-BR") : "-"}</span>
                            </div>
                            <div className="flex items-start justify-between gap-3">
                                <span className="text-slate-500 dark:text-[#AEB9CF]">Localização</span>
                                <span className="max-w-[220px] text-right font-semibold text-slate-900 dark:text-white">{veiculo.localizacao || "-"}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

function KPI({
    label,
    value,
    sub,
    compact = false,
}: {
    label: string;
    value: string;
    sub?: string;
    compact?: boolean;
}) {
    return (
        <div className={`rounded-xl border bg-white text-center dark:bg-[#232B3F] ${compact ? "p-2" : "p-3"}`}>
            <div className="text-xs text-slate-500 dark:text-[#AEB9CF]">{label}</div>
            <div className={`${compact ? "text-sm" : "text-xl"} font-semibold`}>{value}</div>
            {sub && <div className="text-xs text-slate-400 dark:text-[#8893AA]">{sub}</div>}
        </div>
    );
}

function Badge({
    children,
    tone = "slate",
}: {
    children: React.ReactNode;
    tone?: string;
}) {
    const cls =
        tone === "emerald"
            ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-[#B3CE52]/15 dark:text-[#B3CE52] dark:border-[#B3CE52]/40"
            : tone === "amber"
                ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-[#F2CB3F]/15 dark:text-[#F2CB3F] dark:border-[#F2CB3F]/40"
                : tone === "blue"
                    ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-[#3D6A99]/20 dark:text-[#A9BED6] dark:border-[#3D6A99]/60"
                    : tone === "red"
                        ? "bg-red-50 text-red-700 border-red-200 dark:bg-[#FF9C92]/15 dark:text-[#FF9C92] dark:border-[#FF9C92]/40"
                        : "bg-slate-50 text-slate-700 border-slate-200 dark:bg-[#1C2334] dark:text-[#D6DCE8] dark:border-white/12";

    return (
        <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`}>
            {children}
        </span>
    );
}

function TabButton({
    active,
    onClick,
    children,
}: {
    active: boolean;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            onClick={onClick}
            className={`inline-flex w-full items-center justify-center rounded-xl border px-3 py-2 text-center text-sm font-medium sm:w-auto ${active ? "border-slate-900 bg-slate-900 text-white" : "bg-white text-slate-700 dark:bg-[#232B3F] dark:text-[#D6DCE8]"}`}
        >
            {children}
        </button>
    );
}

function SortButton({
    active,
    direction,
    onClick,
    children,
}: {
    active: boolean;
    direction: SortDirection;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-white"
        >
            <span>{children}</span>
            {active && <span className="text-[10px]">{direction === "asc" ? "▲" : "▼"}</span>}
        </button>
    );
}

function EmptyState({ title, text }: { title: string; text: string }) {
    return (
        <div className="rounded-2xl border border-dashed bg-slate-50 p-8 text-center dark:bg-[#1C2334]">
            <div className="font-semibold text-slate-700 dark:text-[#D6DCE8]">{title}</div>
            <div className="mt-1 text-sm text-slate-500 dark:text-[#AEB9CF]">{text}</div>
        </div>
    );
}

/* =======================================================================
   Painel da frota (telemetria_01.php, 01/12/2026): Uso da Frota, Motoristas,
   Excessos de velocidade e resumo por atendimento.
   ======================================================================= */

type KmEtapas = { remocao: number; para_velorio: number; para_sepultamento: number; retorno?: number; fora: number }; // 02/12/2026: retorno à base
type FrotaVeiculo = {
    placa: string; nome: string; uso: string; combustivel: string | null; kml: number | null; preco_litro: number | null;
    rs_km: number | null; km: KmEtapas; km_total: number; km_atendimento: number; custo_atendimento: number; custo_fora: number;
    parado_seg: number; ultimo_sinal: string | null; posicoes: number;
};
type FrotaMotoristaVeiculo = { placa: string; nome: string; viagens: number; km: number; km_atendimento: number };
type FrotaMotorista = {
    nome: string; km: KmEtapas; km_total: number; km_atendimento: number; viagens: number; vmax: number; excessos: number; excessos_vermelho?: number;
    veiculos: FrotaMotoristaVeiculo[];
};
type FrotaExcesso = {
    placa: string; veiculo: string; motorista: string; inicio: string; fim: string; duracao_seg: number; vmax: number;
    local: string; lat: number | null; lng: number | null; sepultamento_id: number | null; falecido: string | null; etapa: string | null;
};
type FrotaEtapaKey = "remocao" | "para_velorio" | "para_sepultamento" | "retorno";
type FrotaEtapa = {
    km: number; duracao_seg: number; veiculo: string | null; placa: string | null; motorista: string | null; agente: string;
    sem_rastreador: boolean;
};
type FrotaEtapaItem = {
    id: number; tipo: string; inicio: string; fim: string | null; km: number; duracao_seg: number; mov_seg: number; parado_seg: number | null;
    vmax: number | null; veiculo: string; placa: string | null; motorista: string | null; agente: string; sem_rastreador: boolean; custo: number;
    motivo?: string | null; ajuste?: string | null;
};
type FrotaAtendimento = {
    sepultamento_id: number; falecido: string; inicio: string; fim?: string | null; etapas: Partial<Record<FrotaEtapaKey, FrotaEtapa>>;
    lista?: FrotaEtapaItem[]; km_total: number; duracao_seg: number; mov_seg: number; parado_seg: number; vmax?: number; custo: number; telemetria_ids: number[];
};
type ResumoFrota = {
    periodo: { de: string; ate: string };
    limite_vel: number;
    limite_vermelho?: number;
    ultima_posicao: string | null;
    totais: { km: number; km_atendimento: number; km_fora: number; custo: number; custo_atendimento: number; custo_fora: number; km_cartao: number };
    veiculos: FrotaVeiculo[];
    motoristas: FrotaMotorista[];
    excessos: FrotaExcesso[];
    atendimentos: FrotaAtendimento[];
    avisos: string[];
};

const FROTA_CORES: Record<keyof KmEtapas, string> = {
    remocao: "bg-[#313C55] dark:bg-[#A9BED6]",
    para_velorio: "bg-[#F2CB3F]",
    para_sepultamento: "bg-[#6E9A12]",
    retorno: "bg-[#3D6A99] dark:bg-[#7FA3C9]",
    fora: "bg-[#D5DCE6] dark:bg-[#4A5570]",
};
const FROTA_ROTULO: Record<keyof KmEtapas, string> = {
    remocao: "Remoção",
    para_velorio: "Velório",
    para_sepultamento: "Sepultamento",
    retorno: "Retorno",
    fora: "Fora de atendimento",
};
const FROTA_ETAPAS: FrotaEtapaKey[] = ["remocao", "para_velorio", "para_sepultamento", "retorno"];

function pfYmd(d: Date) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function pfKm(n?: number | null) {
    return `${Math.round(Number(n || 0)).toLocaleString("pt-BR")} km`;
}
function pfRs(n?: number | null) {
    return Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}
function pfPct(a: number, t: number) {
    return t > 0 ? `${Math.round((a / t) * 100)}%` : "—";
}
function pfDataHora(v?: string | null) {
    if (!v) return "—";
    const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : String(v);
}
function pfDur(seg?: number | null) {
    const s = Math.max(0, Math.round(Number(seg || 0)));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `${h} h ${pad2(m)}` : `${m} min`;
}
function pfHaQuanto(v?: string | null) {
    if (!v) return "sem sinal";
    const t = new Date(String(v).replace(" ", "T")).getTime();
    if (!Number.isFinite(t)) return String(v);
    const min = Math.round((Date.now() - t) / 60000);
    if (min < 2) return "agora";
    if (min < 60) return `há ${min} min`;
    if (min < 48 * 60) return `há ${Math.round(min / 60)} h`;
    return `há ${Math.round(min / 1440)} dias`;
}
/** 01/12/2026: de 130 a 139 km/h amarelo; 140 ou mais vermelho. */
const VEL_VERMELHO = 140;
function corVel(v: number) {
    return v >= VEL_VERMELHO ? "bg-[#FDECEA] text-[#B42318]" : "bg-[#FCF3CC] text-[#7A5D00]";
}
function pfAtend(k: KmEtapas) {
    return (k.remocao || 0) + (k.para_velorio || 0) + (k.para_sepultamento || 0) + (k.retorno || 0);
}

function BarraEtapas({ km, total, alto = false }: { km: KmEtapas; total: number; alto?: boolean }) {
    return (
        <div className={`flex w-full overflow-hidden rounded-full bg-[#EDF1F6] dark:bg-[#1C2334] ${alto ? "h-5" : "h-3"}`}>
            {(Object.keys(FROTA_CORES) as (keyof KmEtapas)[]).map((k) =>
                total > 0 && (km[k] || 0) > 0 ? (
                    <div key={k} className={FROTA_CORES[k]} style={{ width: `${((km[k] || 0) / total) * 100}%` }} title={`${FROTA_ROTULO[k]}: ${pfKm(km[k] || 0)}`} />
                ) : null
            )}
        </div>
    );
}

function LegendaEtapas() {
    return (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-semibold text-[#313C55] dark:text-[#D6DCE8]">
            {(Object.keys(FROTA_CORES) as (keyof KmEtapas)[]).map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                    <span className={`h-3.5 w-3.5 rounded ${FROTA_CORES[k]}`} />
                    {FROTA_ROTULO[k]}
                </span>
            ))}
        </div>
    );
}

function CardFrota({ titulo, valor, sub, alerta = false }: { titulo: string; valor: string; sub?: React.ReactNode; alerta?: boolean }) {
    return (
        <div className="flex flex-col gap-1 rounded-2xl border bg-white p-4 shadow-sm dark:bg-[#232B3F]">
            <span className="text-[12px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-[#AEB9CF]">{titulo}</span>
            <span className={`text-[26px] font-extrabold ${alerta ? "text-[#B42318] dark:text-[#FF9C92]" : "text-[#313C55] dark:text-white"}`}>{valor}</span>
            {sub ? <span className="text-[13px] text-slate-500 dark:text-[#AEB9CF]">{sub}</span> : null}
        </div>
    );
}

function PeriodoFrota({
    de,
    ate,
    loading,
    ultima,
    info,
    onConsultar,
    onAtualizarItrack,
}: {
    de: string;
    ate: string;
    loading: boolean;
    ultima: string | null;
    info?: string | null;
    onConsultar: (de: string, ate: string) => void;
    onAtualizarItrack: () => void;
}) {
    const [d, setD] = useState(de);
    const [a, setA] = useState(ate);
    useEffect(() => { setD(de); setA(ate); }, [de, ate]);

    const hoje = new Date();
    const atalhos: { id: string; rotulo: string; de: string; ate: string }[] = [
        { id: "hoje", rotulo: "Hoje", de: pfYmd(hoje), ate: pfYmd(hoje) },
        { id: "7d", rotulo: "7 dias", de: pfYmd(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 6)), ate: pfYmd(hoje) },
        { id: "mes", rotulo: "Este mês", de: pfYmd(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), ate: pfYmd(hoje) },
        {
            id: "mes_ant",
            rotulo: "Mês passado",
            de: pfYmd(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)),
            ate: pfYmd(new Date(hoje.getFullYear(), hoje.getMonth(), 0)),
        },
    ];
    const btn = "inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-bold";

    return (
        <div className="flex flex-col gap-3 rounded-2xl border bg-white p-4 shadow-sm dark:bg-[#232B3F]">
            <div className="flex flex-wrap items-center gap-2">
                {atalhos.map((x) => {
                    const ativo = x.de === de && x.ate === ate;
                    return (
                        <button
                            key={x.id}
                            type="button"
                            disabled={loading}
                            onClick={() => onConsultar(x.de, x.ate)}
                            className={`${btn} ${ativo ? "bg-[#313C55] text-white dark:bg-[#3D6A99]" : "border bg-white text-[#313C55] dark:bg-[#1C2334] dark:text-[#D6DCE8]"} disabled:opacity-60`}
                        >
                            {x.rotulo}
                        </button>
                    );
                })}
                <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-[#AEB9CF]">
                    De
                    <input type="date" value={d} onChange={(e) => setD(e.target.value)} className="h-11 rounded-xl border-0 bg-[#F1F4F8] px-3 text-[15px] dark:bg-[#1C2334]" />
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-500 dark:text-[#AEB9CF]">
                    até
                    <input type="date" value={a} onChange={(e) => setA(e.target.value)} className="h-11 rounded-xl border-0 bg-[#F1F4F8] px-3 text-[15px] dark:bg-[#1C2334]" />
                </label>
                <button type="button" disabled={loading || !d || !a} onClick={() => onConsultar(d, a)} className={`${btn} bg-[#313C55] text-white disabled:opacity-60 dark:bg-[#F2CB3F] dark:text-[#313C55]`}>
                    {loading ? "Carregando..." : "Consultar"}
                </button>
                <button type="button" disabled={loading} onClick={onAtualizarItrack} className={`${btn} bg-[#F2CB3F] text-[#313C55] hover:bg-[#E4BC30] disabled:opacity-60`}>
                    Buscar na iTrack agora
                </button>
            </div>
            <span className="text-[13px] text-slate-500 dark:text-[#AEB9CF]">
                Última posição recebida da iTrack: {ultima ? pfDataHora(ultima) : "ainda nenhuma"} · busca automática de hora em hora
            </span>
            {info ? <span className="text-[13px] font-bold text-[#313C55] dark:text-white">{info}</span> : null}
        </div>
    );
}

function CardsFrota({ r }: { r: ResumoFrota }) {
    const t = r.totais;
    const comCartao = r.motoristas.filter((m) => m.nome !== "Sem cartão").reduce((s, m) => s + m.viagens, 0);
    const vmax = r.excessos.reduce((s, e) => Math.max(s, e.vmax), 0);
    const vermelhos = r.excessos.filter((e) => e.vmax >= (r.limite_vermelho ?? VEL_VERMELHO)).length;
    return (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <CardFrota titulo="Km rodados" valor={pfKm(t.km)} sub={<>Custo: <b className="text-[#313C55] dark:text-white">{pfRs(t.custo)}</b></>} />
            <CardFrota titulo="Em atendimento" valor={pfKm(t.km_atendimento)} sub={<>{pfPct(t.km_atendimento, t.km)} · custo <b className="text-[#313C55] dark:text-white">{pfRs(t.custo_atendimento)}</b></>} />
            <CardFrota titulo="Fora de atendimento" valor={pfKm(t.km_fora)} sub={<>{pfPct(t.km_fora, t.km)} · custo <b className="text-[#313C55] dark:text-white">{pfRs(t.custo_fora)}</b></>} />
            <CardFrota titulo="Motorista identificado" valor={pfPct(t.km_cartao, t.km)} sub={`${pfKm(t.km_cartao)} com cartão · ${comCartao} viagens`} />
            <CardFrota
                titulo={`${r.limite_vel} km/h ou mais`}
                valor={`${r.excessos.length} ${r.excessos.length === 1 ? "vez" : "vezes"}`}
                sub={
                    r.excessos.length ? (
                        <>
                            <span className="rounded bg-[#FCF3CC] px-1.5 font-bold text-[#7A5D00]">{r.excessos.length - vermelhos} de {r.limite_vel} a {(r.limite_vermelho ?? VEL_VERMELHO) - 1}</span>{" "}
                            <span className="rounded bg-[#FDECEA] px-1.5 font-bold text-[#B42318]">{vermelhos} de {r.limite_vermelho ?? VEL_VERMELHO}+</span> · máx. {vmax} km/h
                        </>
                    ) : (
                        "nenhum excesso no período"
                    )
                }
                alerta={vermelhos > 0}
            />
        </div>
    );
}

function PainelFrota({
    aba,
    info,
    resumo,
    loading,
    erro,
    de,
    ate,
    onConsultar,
    onAtualizarItrack,
}: {
    aba: "uso_frota" | "motoristas" | "excessos";
    info?: string | null;
    resumo: ResumoFrota | null;
    loading: boolean;
    erro: string | null;
    de: string;
    ate: string;
    onConsultar: (de: string, ate: string) => void;
    onAtualizarItrack: () => void;
}) {
    return (
        <div className="flex flex-col gap-4">
            <PeriodoFrota de={de} ate={ate} loading={loading} ultima={resumo?.ultima_posicao ?? null} info={info} onConsultar={onConsultar} onAtualizarItrack={onAtualizarItrack} />
            {erro ? <div className="rounded-xl border border-[#B42318]/30 bg-[#FDECEA] p-3 text-sm text-[#B42318]">{erro}</div> : null}
            {!resumo ? (
                <EmptyState title={loading ? "Carregando o painel..." : "Sem dados"} text="Escolha o período para ver o uso da frota." />
            ) : (
                <>
                    <CardsFrota r={resumo} />
                    <LegendaEtapas />
                    {aba === "uso_frota" ? <AbaUsoFrota r={resumo} /> : null}
                    {aba === "motoristas" ? <AbaMotoristas r={resumo} /> : null}
                    {aba === "excessos" ? <AbaExcessos r={resumo} /> : null}
                    {resumo.avisos.length ? (
                        <div className="flex flex-col gap-1 rounded-xl bg-[#E9EFF6] p-3 text-[13px] text-[#313C55] dark:bg-[#3D6A99]/20 dark:text-[#D6DCE8]">
                            {resumo.avisos.map((a) => <span key={a}>{a}</span>)}
                        </div>
                    ) : null}
                </>
            )}
        </div>
    );
}

function AbaUsoFrota({ r }: { r: ResumoFrota }) {
    const th = "px-2 py-2 text-[11.5px] font-extrabold uppercase tracking-wide";
    const td = "px-2 py-1.5 whitespace-nowrap";
    return (
        <section className="rounded-2xl border bg-white p-4 shadow-sm dark:bg-[#232B3F]">
            <h2 className="text-lg font-extrabold text-[#313C55] dark:text-white">Uso da Frota</h2>
            <p className="mb-3 text-sm text-slate-500 dark:text-[#AEB9CF]">Km e custo de cada veículo no período, separados entre atendimento e fora de atendimento.</p>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[1180px] text-[13px]">
                    <thead className="text-left text-slate-500 dark:text-[#AEB9CF]">
                        <tr>
                            <th className={th}>Veículo</th>
                            <th className={`${th} text-right`}>Km total</th>
                            <th className={`${th} w-[16%]`}>Divisão do km</th>
                            <th className={`${th} text-right`}>% atend.</th>
                            <th className={`${th} text-right`}>Remoção</th>
                            <th className={`${th} text-right`}>Velório</th>
                            <th className={`${th} text-right`}>Sepult.</th>
                            <th className={`${th} text-right`}>Retorno</th>
                            <th className={`${th} text-right`}>Fora</th>
                            <th className={`${th} text-right`}>Custo atend.</th>
                            <th className={`${th} text-right`}>Custo fora</th>
                            <th className={`${th} text-right`}>Km/l · R$/km</th>
                            <th className={`${th} text-right`}>Motor ligado parado</th>
                            <th className={th}>Último sinal</th>
                        </tr>
                    </thead>
                    <tbody>
                        {r.veiculos.map((v) => (
                            <tr key={v.placa} className="border-t dark:border-white/10">
                                <td className="px-2 py-1.5 whitespace-nowrap">
                                    <span className="font-bold text-[#313C55] dark:text-white">{v.nome}</span>{" "}
                                    <span className="text-xs text-slate-500 dark:text-[#AEB9CF]">{v.placa}{v.uso === "apoio" ? " · apoio" : ""}</span>
                                </td>
                                <td className={`${td} text-right font-extrabold text-[#313C55] dark:text-white`}>{pfKm(v.km_total)}</td>
                                <td className="px-2 py-1.5">
                                    <BarraEtapas km={v.km} total={v.km_total} />
                                </td>
                                <td className={`${td} text-right text-slate-500 dark:text-[#AEB9CF]`}>{pfPct(v.km_atendimento, v.km_total)}</td>
                                <td className={`${td} text-right`}>{v.km.remocao ? pfKm(v.km.remocao) : "—"}</td>
                                <td className={`${td} text-right`}>{v.km.para_velorio ? pfKm(v.km.para_velorio) : "—"}</td>
                                <td className={`${td} text-right`}>{v.km.para_sepultamento ? pfKm(v.km.para_sepultamento) : "—"}</td>
                                <td className={`${td} text-right`}>{v.km.retorno ? pfKm(v.km.retorno) : "—"}</td>
                                <td className={`${td} text-right`}>{pfKm(v.km.fora)}</td>
                                <td className={`${td} text-right font-bold text-[#313C55] dark:text-white`}>{v.custo_atendimento ? pfRs(v.custo_atendimento) : "—"}</td>
                                <td className={`${td} text-right font-bold text-[#313C55] dark:text-white`}>{pfRs(v.custo_fora)}</td>
                                <td className={`${td} text-right text-slate-500 dark:text-[#AEB9CF]`}>
                                    {v.kml ? `${String(v.kml).replace(".", ",")} km/l` : "—"} · {v.rs_km ? `R$ ${v.rs_km.toFixed(2).replace(".", ",")}` : "—"}
                                </td>
                                <td className={`${td} text-right text-slate-500 dark:text-[#AEB9CF]`}>{v.parado_seg ? pfDur(v.parado_seg) : "—"}</td>
                                <td className={`${td} text-slate-500 dark:text-[#AEB9CF]`}>{pfHaQuanto(v.ultimo_sinal)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="mt-3 rounded-xl bg-[#E9EFF6] p-3 text-[13px] text-[#313C55] dark:bg-[#3D6A99]/20 dark:text-[#D6DCE8]">
                Km total pelo hodômetro do rastreador; km da etapa = trecho rodado entre o início e o fim de cada etapa do atendimento.
                Custo = km × R$/km do veículo (preço do litro ÷ km/l). Veículo de apoio não entra em atendimento.
            </p>
        </section>
    );
}

function AbaMotoristas({ r }: { r: ResumoFrota }) {
    const [aberto, setAberto] = useState<FrotaMotorista | null>(null);
    const totalKm = r.motoristas.reduce((s, m) => s + m.km_total, 0);
    const th = "px-2 py-2 text-[11.5px] font-extrabold uppercase tracking-wide";
    const td = "px-2 py-1.5 whitespace-nowrap";
    return (
        <section className="rounded-2xl border bg-white p-4 shadow-sm dark:bg-[#232B3F]">
            <h2 className="text-lg font-extrabold text-[#313C55] dark:text-white">Motoristas</h2>
            <p className="mb-3 text-sm text-slate-500 dark:text-[#AEB9CF]">Km de cada pessoa pelo cartão do motorista (RFID). Toque em Detalhar para ver os veículos usados.</p>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[1040px] text-[13px]">
                    <thead className="text-left text-slate-500 dark:text-[#AEB9CF]">
                        <tr>
                            <th className={th}>Motorista</th>
                            <th className={`${th} text-right`}>Km total</th>
                            <th className={`${th} w-[22%]`}>Atendimento × fora</th>
                            <th className={`${th} text-right`}>Em atend.</th>
                            <th className={`${th} text-right`}>Fora</th>
                            <th className={`${th} text-right`}>% fora</th>
                            <th className={`${th} text-right`}>Viagens</th>
                            <th className={`${th} text-right`}>Vel. máx.</th>
                            <th className={`${th} text-right`}>{r.limite_vel}+ km/h</th>
                            <th className={th} aria-label="Ações"></th>
                        </tr>
                    </thead>
                    <tbody>
                        {r.motoristas.map((m) => {
                            const fora = m.km.fora;
                            const pf = m.km_total > 0 ? fora / m.km_total : 0;
                            return (
                                <tr key={m.nome} className="border-t dark:border-white/10">
                                    <td className="px-2 py-1.5 font-bold text-[#313C55] dark:text-white">{m.nome}</td>
                                    <td className={`${td} text-right font-extrabold text-[#313C55] dark:text-white`}>{pfKm(m.km_total)}</td>
                                    <td className="px-2 py-1.5"><BarraEtapas km={m.km} total={m.km_total} /></td>
                                    <td className={`${td} text-right`}>{m.km_atendimento ? pfKm(m.km_atendimento) : "—"}</td>
                                    <td className={`${td} text-right`}>{pfKm(fora)}</td>
                                    <td className={`${td} text-right`}>
                                        <span className={pf >= 0.7 && m.km_total > 0 ? "rounded-full bg-[#FFF1DB] px-2.5 py-0.5 font-extrabold text-[#8A4B00]" : "font-bold text-[#313C55] dark:text-white"}>
                                            {pfPct(fora, m.km_total)}
                                        </span>
                                    </td>
                                    <td className={`${td} text-right`}>{m.viagens}</td>
                                    <td className={`${td} text-right`}>{m.vmax ? `${m.vmax} km/h` : "—"}</td>
                                    <td className={`${td} text-right`}>
                                        {m.excessos ? (
                                            <span className={`rounded-full px-2.5 py-0.5 font-extrabold ${corVel(m.excessos_vermelho ? VEL_VERMELHO : r.limite_vel)}`} title={`${m.excessos_vermelho || 0} de ${VEL_VERMELHO} km/h ou mais`}>
                                                {m.excessos}
                                                {m.excessos_vermelho ? ` (${m.excessos_vermelho} vermelho)` : ""}
                                            </span>
                                        ) : (
                                            "—"
                                        )}
                                    </td>
                                    <td className="px-2 py-1 text-right">
                                        <button type="button" onClick={() => setAberto(m)} className="inline-flex h-9 items-center justify-center rounded-xl bg-[#E9EFF6] px-4 text-[13px] font-bold text-[#313C55] dark:bg-[#3D6A99]/30 dark:text-white">
                                            Detalhar
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <div className="mt-5 flex flex-col gap-2 border-t pt-4 dark:border-white/10">
                <h3 className="text-base font-extrabold text-[#313C55] dark:text-white">Participação no km rodado</h3>
                <p className="text-[13px] text-slate-500 dark:text-[#AEB9CF]">Parte de cada motorista no km total do período ({pfKm(totalKm)}).</p>
                {r.motoristas.map((m) => (
                    <div key={m.nome} className="grid grid-cols-[140px_minmax(0,1fr)_120px] items-center gap-3 py-0.5 sm:grid-cols-[190px_minmax(0,1fr)_150px]">
                        <span className="text-[13px] font-bold text-[#313C55] dark:text-white">{m.nome}</span>
                        <div className="h-4 overflow-hidden rounded-md bg-[#F6F8FB] dark:bg-[#1C2334]">
                            <div className="h-4 rounded-md bg-[#3D6A99]" style={{ width: `${totalKm > 0 ? (m.km_total / totalKm) * 100 : 0}%` }} />
                        </div>
                        <span className="whitespace-nowrap text-[13px] text-slate-500 dark:text-[#AEB9CF]">
                            <b className="text-[#313C55] dark:text-white">{totalKm > 0 ? `${((m.km_total / totalKm) * 100).toFixed(1).replace(".", ",")}%` : "—"}</b> · {pfKm(m.km_total)}
                        </span>
                    </div>
                ))}
            </div>

            {aberto ? <ModalMotorista m={aberto} de={r.periodo.de} ate={r.periodo.ate} onFechar={() => setAberto(null)} /> : null}
        </section>
    );
}

type MotEtapa = {
    id: number; sepultamento_id: number; falecido: string; tipo: string; inicio: string; fim: string | null; duracao_seg: number;
    km: number; veiculo: string; placa: string | null; pelo: "cartao" | "agente"; custo: number; ajuste?: string | null;
};
type MotFora = {
    placa: string; veiculo: string; inicio: string; fim: string; km: number; duracao_seg: number; mov_seg: number;
    vmax: number | null; de: string; para: string; custo: number;
};
type MotDetalhe = { motorista: string; etapas: MotEtapa[]; fora: MotFora[]; dias: { dia: string; viagens: number; km: number; duracao_seg: number }[] };
// 02/12/2026: guarda o detalhe já buscado (mesmo motorista e período) para reabrir na hora
const CACHE_MOTORISTA = new Map<string, MotDetalhe>();

function ModalMotorista({ m, de, ate, onFechar }: { m: FrotaMotorista; de: string; ate: string; onFechar: () => void }) {
    const [aba, setAba] = useState<"veiculos" | "atendimentos" | "fora">("veiculos");
    const chave = `${m.nome}|${de}|${ate}`;
    const [det, setDet] = useState<MotDetalhe | null>(() => CACHE_MOTORISTA.get(chave) ?? null);
    const [carregando, setCarregando] = useState(false);
    const [erroDet, setErroDet] = useState<string | null>(null);
    const [rotaIdsM, setRotaIdsM] = useState<number[] | null>(null);
    const [trechoM, setTrechoM] = useState<{ placa: string; ini: string; fim: string } | null>(null);

    // Só busca quando abre a aba Atendimentos ou Fora de atendimento (o painel continua leve)
    useEffect(() => {
        if (aba === "veiculos" || det || carregando) return;
        let vivo = true;
        setCarregando(true);
        setErroDet(null);
        const qs = new URLSearchParams({ action: "motorista", nome: m.nome, de, ate, _t: String(Date.now()) });
        fetch(`${TELEMETRIA_01_URL}?${qs}`, { credentials: "include", cache: "no-store" })
            .then((r) => r.json())
            .then((j) => {
                if (!vivo) return;
                if (!j || j.erro) throw new Error(j?.msg || "Falha ao carregar.");
                CACHE_MOTORISTA.set(chave, j.dados);
                setDet(j.dados);
            })
            .catch((e) => vivo && setErroDet(e?.message || "Falha ao carregar."))
            .finally(() => vivo && setCarregando(false));
        return () => { vivo = false; };
    }, [aba, det, chave]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !rotaIdsM && !trechoM) onFechar(); };
        window.addEventListener("keydown", esc);
        const corpo = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = corpo; };
    }, [onFechar, rotaIdsM, trechoM]);

    if (typeof document === "undefined") return null;
    const fora = m.km.fora;
    const abaBtn = (on: boolean) =>
        `inline-flex h-10 items-center justify-center rounded-xl px-4 text-[13px] font-bold ${on ? "bg-[#313C55] text-white dark:bg-[#3D6A99]" : "border bg-white text-[#313C55] dark:bg-[#1C2334] dark:text-[#D6DCE8]"}`;
    const thM = "px-2 py-2 text-[11.5px] font-extrabold uppercase";
    const corEt: Record<string, string> = { remocao: "bg-[#313C55]", para_velorio: "bg-[#F2CB3F]", para_sepultamento: "bg-[#6E9A12]", retorno: "bg-[#3D6A99]" };
    const hora = (v?: string | null) => (v ? String(v).slice(11, 16) : "—");
    const diaFmt = (v: string) => { const [y, mo, d] = v.slice(0, 10).split("-"); return `${d}/${mo}`; };
    const box = "flex flex-col gap-0.5 rounded-xl bg-[#F1F4F8] p-3 dark:bg-[#1C2334]";
    const rot = "text-[12px] font-extrabold uppercase text-slate-500 dark:text-[#AEB9CF]";

    return createPortal(
        <div data-pai-overlay className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 lg:items-center lg:p-4" onClick={onFechar}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={`Detalhe de ${m.nome}`}
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white lg:max-w-[1100px] lg:rounded-2xl dark:bg-[#232B3F]"
            >
                <div className="flex items-center justify-between gap-3 border-b px-5 py-4 dark:border-white/10">
                    <div>
                        <div className={rot}>Motorista</div>
                        <div className="text-xl font-extrabold text-[#313C55] dark:text-white">{m.nome}</div>
                    </div>
                    <button type="button" aria-label="Fechar" onClick={onFechar} className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1F4F8] text-lg font-bold text-[#313C55] dark:bg-[#1C2334] dark:text-white">
                        ×
                    </button>
                </div>
                <div className="flex flex-col gap-4 overflow-y-auto p-5">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                        <div className={box}><span className={rot}>Km total</span><span className="text-lg font-extrabold text-[#313C55] dark:text-white">{pfKm(m.km_total)}</span></div>
                        <div className={box}><span className={rot}>Em atendimento</span><span className="text-lg font-extrabold text-[#313C55] dark:text-white">{pfKm(m.km_atendimento)}</span></div>
                        <div className={box}><span className={rot}>Fora</span><span className="text-lg font-extrabold text-[#313C55] dark:text-white">{pfKm(fora)}</span></div>
                        <div className={box}><span className={rot}>% fora</span><span className="text-lg font-extrabold text-[#B42318] dark:text-[#FF9C92]">{pfPct(fora, m.km_total)}</span></div>
                        <div className={box}><span className={rot}>Viagens</span><span className="text-lg font-extrabold text-[#313C55] dark:text-white">{m.viagens}</span></div>
                    </div>
                    <BarraEtapas km={m.km} total={m.km_total} alto />
                    <div className="flex flex-wrap gap-2" role="tablist">
                        <button type="button" className={abaBtn(aba === "veiculos")} onClick={() => setAba("veiculos")}>Veículos</button>
                        <button type="button" className={abaBtn(aba === "atendimentos")} onClick={() => setAba("atendimentos")}>
                            Atendimentos{det ? ` · ${det.etapas.length}` : ""}
                        </button>
                        <button type="button" className={abaBtn(aba === "fora")} onClick={() => setAba("fora")}>
                            Fora de atendimento{det ? ` · ${det.fora.length}` : ""}
                        </button>
                    </div>
                    {aba !== "veiculos" && carregando ? <EmptyState title="Carregando..." text="Buscando as etapas e as viagens do período." /> : null}
                    {aba !== "veiculos" && erroDet ? <div className="rounded-xl bg-[#FDECEA] p-3 text-sm font-bold text-[#B42318]">{erroDet}</div> : null}
                    {aba === "atendimentos" && det ? (
                        det.etapas.length === 0 ? (
                            <EmptyState title="Nenhuma etapa no período" text="Etapas de remoção, velório e sepultamento feitas por este motorista aparecem aqui." />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[820px] text-sm">
                                    <thead className="text-left text-slate-500 dark:text-[#AEB9CF]">
                                        <tr>
                                            <th className={thM}>Atendimento</th>
                                            <th className={thM}>Etapa</th>
                                            <th className={thM}>Data e horário</th>
                                            <th className={thM}>Veículo</th>
                                            <th className={`${thM} text-right`}>Km</th>
                                            <th className={`${thM} text-right`}>Duração</th>
                                            <th className={`${thM} text-right`}>Custo</th>
                                            <th className={thM} aria-label="Rota"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {det.etapas.map((e) => (
                                            <tr key={e.id} className="border-t dark:border-white/10">
                                                <td className="px-2 py-2">
                                                    <div className="font-bold text-[#313C55] dark:text-white">#{e.sepultamento_id} · {e.falecido || "Sem nome"}</div>
                                                    {e.pelo === "agente" ? <div className="text-xs text-slate-500 dark:text-[#AEB9CF]">sem cartão lido: pela fase registrada</div> : null}
                                                </td>
                                                <td className="px-2 py-2">
                                                    <span className="inline-flex items-center gap-1.5 font-bold">
                                                        <span className={`size-2.5 rounded-full ${corEt[e.tipo] ?? "bg-slate-400"}`} aria-hidden="true" />
                                                        {tipoLabel(e.tipo)}
                                                    </span>
                                                </td>
                                                <td className="whitespace-nowrap px-2 py-2">
                                                    {diaFmt(e.inicio)} {hora(e.inicio)} → {hora(e.fim)}
                                                    {e.ajuste ? <div className="text-[11px] font-bold text-[#7A5D00] dark:text-[#F2CB3F]" title={e.ajuste}>horário pelo rastreador</div> : null}
                                                </td>
                                                <td className="px-2 py-2">{e.veiculo}{e.placa ? ` · ${e.placa}` : ""}</td>
                                                <td className="whitespace-nowrap px-2 py-2 text-right font-extrabold text-[#313C55] dark:text-white">{e.km.toLocaleString("pt-BR")} km</td>
                                                <td className="whitespace-nowrap px-2 py-2 text-right">{pfDur(e.duracao_seg)}</td>
                                                <td className="whitespace-nowrap px-2 py-2 text-right">{pfRs(e.custo)}</td>
                                                <td className="px-2 py-1.5 text-right">
                                                    <button type="button" onClick={() => setRotaIdsM([e.id])} className="inline-flex h-9 items-center justify-center rounded-xl bg-[#E9EFF6] px-3 text-[13px] font-bold text-[#313C55] dark:bg-[#3D6A99]/30 dark:text-white">Rota</button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )
                    ) : null}
                    {aba === "fora" && det ? (
                        det.fora.length === 0 ? (
                            <EmptyState title="Nenhuma viagem fora de atendimento" text="Viagens de 500 m ou mais com o cartão deste motorista, fora das etapas, aparecem aqui." />
                        ) : (
                            <>
                                <div className="flex flex-wrap gap-2">
                                    {det.dias.map((d) => (
                                        <span key={d.dia} className="inline-flex flex-col rounded-xl bg-[#F1F4F8] px-3 py-2 text-[12.5px] dark:bg-[#1C2334]">
                                            <span className="font-extrabold text-[#313C55] dark:text-white">{diaFmt(d.dia)}</span>
                                            <span className="text-slate-500 dark:text-[#AEB9CF]">{d.km.toLocaleString("pt-BR")} km · {pfDur(d.duracao_seg)} · {d.viagens} viag.</span>
                                        </span>
                                    ))}
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[900px] text-sm">
                                        <thead className="text-left text-slate-500 dark:text-[#AEB9CF]">
                                            <tr>
                                                <th className={thM}>Dia</th>
                                                <th className={thM}>Saída → chegada</th>
                                                <th className={thM}>Veículo</th>
                                                <th className={thM}>De → para</th>
                                                <th className={`${thM} text-right`}>Km</th>
                                                <th className={`${thM} text-right`}>Em movimento</th>
                                                <th className={`${thM} text-right`}>Vel. máx.</th>
                                                <th className={thM} aria-label="Rota"></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {det.fora.map((f, i) => (
                                                <tr key={`${f.placa}-${f.inicio}-${i}`} className="border-t dark:border-white/10">
                                                    <td className="whitespace-nowrap px-2 py-2 font-bold text-[#313C55] dark:text-white">{diaFmt(f.inicio)}</td>
                                                    <td className="whitespace-nowrap px-2 py-2">{hora(f.inicio)} → {hora(f.fim)} <span className="text-xs text-slate-500 dark:text-[#AEB9CF]">({pfDur(f.duracao_seg)})</span></td>
                                                    <td className="whitespace-nowrap px-2 py-2">{f.veiculo}</td>
                                                    <td className="max-w-[320px] px-2 py-2 text-xs text-slate-600 dark:text-[#AEB9CF]">
                                                        <div className="truncate" title={f.de}>{f.de || "—"}</div>
                                                        <div className="truncate" title={f.para}>→ {f.para || "—"}</div>
                                                    </td>
                                                    <td className="whitespace-nowrap px-2 py-2 text-right font-extrabold text-[#313C55] dark:text-white">{f.km.toLocaleString("pt-BR")} km</td>
                                                    <td className="whitespace-nowrap px-2 py-2 text-right">{pfDur(f.mov_seg)}</td>
                                                    <td className="whitespace-nowrap px-2 py-2 text-right">
                                                        {f.vmax ? <span className={f.vmax >= LIMITE_VELOCIDADE_ALERTA ? `rounded-full px-2 py-0.5 font-extrabold ${corVel(f.vmax)}` : ""}>{f.vmax} km/h</span> : "—"}
                                                    </td>
                                                    <td className="px-2 py-1.5 text-right">
                                                        <button type="button" onClick={() => setTrechoM({ placa: f.placa, ini: f.inicio, fim: f.fim })} className="inline-flex h-9 items-center justify-center rounded-xl bg-[#E9EFF6] px-3 text-[13px] font-bold text-[#313C55] dark:bg-[#3D6A99]/30 dark:text-white">Rota</button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )
                    ) : null}
                    {aba === "veiculos" ? (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[600px] text-sm">
                            <thead className="text-left text-slate-500 dark:text-[#AEB9CF]">
                                <tr>
                                    <th className="px-2 py-2 text-[12px] font-extrabold uppercase">Veículo</th>
                                    <th className="px-2 py-2 text-right text-[12px] font-extrabold uppercase">Viagens</th>
                                    <th className="px-2 py-2 text-right text-[12px] font-extrabold uppercase">Km total</th>
                                    <th className="px-2 py-2 text-right text-[12px] font-extrabold uppercase">Em atend.</th>
                                    <th className="px-2 py-2 text-right text-[12px] font-extrabold uppercase">Fora</th>
                                    <th className="w-[28%] px-2 py-2 text-[12px] font-extrabold uppercase">Atendimento × fora</th>
                                </tr>
                            </thead>
                            <tbody>
                                {m.veiculos.map((v) => (
                                    <tr key={v.placa} className="border-t dark:border-white/10">
                                        <td className="px-2 py-2.5">
                                            <div className="font-bold text-[#313C55] dark:text-white">{v.nome}</div>
                                            <div className="text-xs text-slate-500 dark:text-[#AEB9CF]">{v.placa}</div>
                                        </td>
                                        <td className="px-2 py-2.5 text-right">{v.viagens}</td>
                                        <td className="whitespace-nowrap px-2 py-2.5 text-right font-extrabold text-[#313C55] dark:text-white">{pfKm(v.km)}</td>
                                        <td className="whitespace-nowrap px-2 py-2.5 text-right">{v.km_atendimento ? pfKm(v.km_atendimento) : "—"}</td>
                                        <td className="whitespace-nowrap px-2 py-2.5 text-right">{pfKm(v.km - v.km_atendimento)}</td>
                                        <td className="px-2 py-2.5">
                                            <div className="flex h-3 overflow-hidden rounded-full bg-[#EDF1F6] dark:bg-[#1C2334]">
                                                <div className="bg-[#313C55] dark:bg-[#A9BED6]" style={{ width: `${v.km > 0 ? (v.km_atendimento / v.km) * 100 : 0}%` }} />
                                                <div className="bg-[#D5DCE6] dark:bg-[#4A5570]" style={{ width: `${v.km > 0 ? ((v.km - v.km_atendimento) / v.km) * 100 : 0}%` }} />
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    ) : null}
                </div>
                <div className="flex justify-end gap-2 border-t bg-[#F6F8FB] px-5 py-3 dark:border-white/10 dark:bg-[#1C2334]">
                    <button type="button" onClick={onFechar} className="inline-flex h-11 items-center justify-center rounded-xl bg-[#313C55] px-5 text-sm font-bold text-white dark:bg-[#F2CB3F] dark:text-[#313C55]">
                        Fechar
                    </button>
                </div>
            </div>
            {/* o clique no fundo da rota não pode fechar também o modal do motorista (o evento sobe pelo portal) */}
            <span onClick={(ev) => ev.stopPropagation()}>
                {rotaIdsM ? <ModalRota ids={rotaIdsM} onFechar={() => setRotaIdsM(null)} /> : null}
                {trechoM ? <ModalRota ids={[]} trecho={trechoM} onFechar={() => setTrechoM(null)} /> : null}
            </span>
        </div>,
        document.body
    );
}

function AbaExcessos({ r }: { r: ResumoFrota }) {
    const porMot = new Map<string, { n: number; vmax: number }>();
    const porVeic = new Map<string, number>();
    r.excessos.forEach((e) => {
        const x = porMot.get(e.motorista) || { n: 0, vmax: 0 };
        porMot.set(e.motorista, { n: x.n + 1, vmax: Math.max(x.vmax, e.vmax) });
        porVeic.set(e.veiculo, (porVeic.get(e.veiculo) || 0) + 1);
    });
    const topMot = [...porMot.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 3);
    const topVeic = [...porVeic.entries()].sort((a, b) => b[1] - a[1])[0];
    const th = "px-2 py-2.5 text-[12px] font-extrabold uppercase tracking-wide";

    return (
        <section className="rounded-2xl border bg-white p-4 shadow-sm dark:bg-[#232B3F]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-extrabold text-[#313C55] dark:text-white">Excessos de velocidade</h2>
                    <p className="text-sm text-slate-500 dark:text-[#AEB9CF]">Cada passagem a partir de {r.limite_vel} km/h, com motorista, veículo e local da velocidade máxima.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <span className="inline-flex h-9 items-center rounded-xl bg-[#FCF3CC] px-3 text-sm font-extrabold text-[#7A5D00]">
                        {r.limite_vel} a {(r.limite_vermelho ?? VEL_VERMELHO) - 1} km/h
                    </span>
                    <span className="inline-flex h-9 items-center rounded-xl bg-[#FDECEA] px-3 text-sm font-extrabold text-[#B42318]">{r.limite_vermelho ?? VEL_VERMELHO} km/h ou mais</span>
                </div>
            </div>
            {r.excessos.length === 0 ? (
                <EmptyState title="Nenhum excesso no período" text={`Nenhuma passagem a ${r.limite_vel} km/h ou mais.`} />
            ) : (
                <>
                    <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                        {topMot.map(([nome, x]) => (
                            <div key={nome} className="flex flex-col rounded-xl bg-[#F1F4F8] p-3 dark:bg-[#1C2334]">
                                <span className="text-[12px] font-extrabold uppercase text-slate-500 dark:text-[#AEB9CF]">{nome}</span>
                                <span className={`text-lg font-extrabold ${x.vmax >= VEL_VERMELHO ? "text-[#B42318] dark:text-[#FF9C92]" : "text-[#7A5D00] dark:text-[#F2CB3F]"}`}>{x.n} · até {x.vmax} km/h</span>
                            </div>
                        ))}
                        {topVeic ? (
                            <div className="flex flex-col rounded-xl bg-[#F1F4F8] p-3 dark:bg-[#1C2334]">
                                <span className="text-[12px] font-extrabold uppercase text-slate-500 dark:text-[#AEB9CF]">Veículo mais citado</span>
                                <span className="text-lg font-extrabold text-[#313C55] dark:text-white">{topVeic[0]} · {topVeic[1]}</span>
                            </div>
                        ) : null}
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[960px] text-sm">
                            <thead className="text-left text-slate-500 dark:text-[#AEB9CF]">
                                <tr>
                                    <th className={th}>Data e hora</th>
                                    <th className={th}>Motorista</th>
                                    <th className={th}>Veículo</th>
                                    <th className={`${th} text-right`}>Vel. máx.</th>
                                    <th className={`${th} text-right`}>Duração</th>
                                    <th className={th}>Local</th>
                                    <th className={th}>Atendimento</th>
                                </tr>
                            </thead>
                            <tbody>
                                {r.excessos.map((e, i) => (
                                    <tr key={`${e.placa}-${e.inicio}-${i}`} className="border-t dark:border-white/10">
                                        <td className="whitespace-nowrap px-2 py-3">{pfDataHora(e.inicio)}</td>
                                        <td className="px-2 py-3 font-bold text-[#313C55] dark:text-white">{e.motorista}</td>
                                        <td className="whitespace-nowrap px-2 py-3">{e.veiculo}</td>
                                        <td className="px-2 py-3 text-right">
                                            <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 font-extrabold ${corVel(e.vmax)}`}>{e.vmax} km/h</span>
                                        </td>
                                        <td className="whitespace-nowrap px-2 py-3 text-right text-slate-500 dark:text-[#AEB9CF]">{e.duracao_seg ? pfDur(e.duracao_seg) : "1 leitura"}</td>
                                        <td className="px-2 py-3">
                                            {e.lat != null && e.lng != null ? (
                                                <a href={`https://www.google.com/maps?q=${e.lat},${e.lng}`} target="_blank" rel="noreferrer" className="text-[#3D6A99] underline dark:text-[#A9BED6]">
                                                    {e.local || "Ver no mapa"}
                                                </a>
                                            ) : (
                                                e.local || "—"
                                            )}
                                        </td>
                                        <td className="px-2 py-3 text-slate-500 dark:text-[#AEB9CF]">
                                            {e.sepultamento_id ? `#${e.sepultamento_id} · ${e.falecido || ""} · ${tipoLabel(e.etapa)}` : "—"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </section>
    );
}

function ResumoAtendimentosFrota({
    info,
    resumo,
    loading,
    erro,
    de,
    ate,
    onConsultar,
    onAtualizarItrack,
    onVerRota,
}: {
    resumo: ResumoFrota | null;
    loading: boolean;
    erro: string | null;
    de: string;
    ate: string;
    onConsultar: (de: string, ate: string) => void;
    onAtualizarItrack: () => void;
    onVerRota: (ids: number[]) => void;
    info?: string | null;
}) {
    // 01/12/2026: lista por atendimento; as etapas abrem dentro de cada um (km, tempo em movimento e parado)
    const [busca, setBusca] = useState("");
    const [abertos, setAbertos] = useState<Set<number>>(() => new Set());
    const todos = resumo?.atendimentos ?? [];
    const lista = useMemo(() => {
        const q = busca.trim().toLowerCase();
        if (!q) return todos;
        return todos.filter((a) =>
            [a.sepultamento_id, a.falecido, ...(a.lista ?? []).flatMap((e) => [e.veiculo, e.placa, e.motorista, e.agente])]
                .join(" ")
                .toLowerCase()
                .includes(q)
        );
    }, [todos, busca]);
    const kmTotal = lista.reduce((s, a) => s + a.km_total, 0);
    const custoTotal = lista.reduce((s, a) => s + a.custo, 0);
    const alternar = (id: number) =>
        setAbertos((s) => {
            const n = new Set(s);
            if (n.has(id)) n.delete(id);
            else n.add(id);
            return n;
        });
    const exportar = () =>
        baixarCsv(
            `atendimentos-frota-${de}-a-${ate}.csv`,
            ["Atendimento", "Falecido", "Etapa", "Início", "Fim", "Veículo", "Placa", "Motorista", "Agente", "Km", "Duração (min)", "Em movimento (min)", "Parado (min)", "Vel. máx.", "Custo"],
            lista.flatMap((a) =>
                (a.lista ?? []).map((e) => [
                    a.sepultamento_id, a.falecido, tipoLabel(e.tipo), e.inicio, e.fim, e.veiculo, e.placa ?? "", e.motorista ?? "", e.agente,
                    String(e.km).replace(".", ","), Math.round(e.duracao_seg / 60), e.parado_seg == null ? "" : Math.round(e.mov_seg / 60),
                    e.parado_seg == null ? "" : Math.round(e.parado_seg / 60), e.vmax ?? "", String(e.custo).replace(".", ","),
                ])
            )
        );
    const chip = "rounded-xl bg-[#F1F4F8] px-3 py-2 dark:bg-[#1C2334]";
    const rot = "text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-[#AEB9CF]";
    const corEtapa: Record<string, string> = { remocao: "bg-[#313C55]", para_velorio: "bg-[#F2CB3F]", para_sepultamento: "bg-[#6E9A12]", retorno: "bg-[#3D6A99]" };

    return (
        <div className="mb-5 flex flex-col gap-4">
            <PeriodoFrota de={de} ate={ate} loading={loading} ultima={resumo?.ultima_posicao ?? null} info={info} onConsultar={onConsultar} onAtualizarItrack={onAtualizarItrack} />
            {erro ? <div className="rounded-xl border border-[#B42318]/30 bg-[#FDECEA] p-3 text-sm text-[#B42318]">{erro}</div> : null}
            <section className="rounded-2xl border bg-white p-4 shadow-sm dark:bg-[#232B3F]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-lg font-extrabold text-[#313C55] dark:text-white">Atendimentos</h2>
                        <p className="text-sm text-slate-500 dark:text-[#AEB9CF]">Km de todas as etapas somado, duração, tempo em movimento e parado. Abra o atendimento para ver cada etapa.</p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[13px] font-bold text-[#313C55] dark:text-white">
                        <span className={chip}>{lista.length} atendimentos</span>
                        <span className={chip}>Média: {pfKm(lista.length ? kmTotal / lista.length : 0)} e {pfRs(lista.length ? custoTotal / lista.length : 0)}</span>
                        <span className={chip}>Custo total: {pfRs(custoTotal)}</span>
                    </div>
                </div>
                <div className="mb-3 flex flex-wrap gap-2">
                    <input
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                        placeholder="Buscar por falecido, nº, veículo, placa, motorista..."
                        className="h-10 min-w-[240px] flex-1 rounded-xl border-0 bg-[#F1F4F8] px-3 text-[15px] dark:bg-[#1C2334]"
                    />
                    <button type="button" onClick={exportar} disabled={!lista.length} className="inline-flex h-10 items-center justify-center rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-60 dark:bg-[#232B3F]">
                        Exportar CSV
                    </button>
                </div>
                {lista.length === 0 ? (
                    <EmptyState title={loading ? "Carregando..." : "Nenhum atendimento no período"} text="Escolha outro período acima (ex.: Mês passado)." />
                ) : (
                    <div className="divide-y rounded-xl border dark:divide-white/10 dark:border-white/10">
                        {lista.map((a) => {
                            const aberto = abertos.has(a.sepultamento_id);
                            const etapas = a.lista ?? [];
                            const semRastreio = etapas.length > 0 && etapas.every((e) => e.sem_rastreador);
                            return (
                                <div key={a.sepultamento_id}>
                                    <div className="flex flex-col gap-3 px-3 py-3 xl:flex-row xl:items-center">
                                        <button type="button" onClick={() => alternar(a.sepultamento_id)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={aberto}>
                                            <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#F1F4F8] text-sm font-extrabold text-[#313C55] transition-transform dark:bg-[#1C2334] dark:text-white ${aberto ? "rotate-90" : ""}`} aria-hidden="true">›</span>
                                            <div className="min-w-0">
                                                <div className="truncate font-extrabold text-[#313C55] dark:text-white">#{a.sepultamento_id} · {a.falecido || "Sem nome"}</div>
                                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#AEB9CF]">
                                                    <span>{pfDataHora(a.inicio)} → {a.fim ? pfDataHora(a.fim) : "—"}</span>
                                                    <span>·</span>
                                                    {etapas.map((e) => (
                                                        <span key={e.id} className="inline-flex items-center gap-1">
                                                            <span className={`size-2 rounded-full ${corEtapa[e.tipo] ?? "bg-slate-400"}`} aria-hidden="true" />
                                                            {FROTA_ROTULO[e.tipo as FrotaEtapaKey] ?? tipoLabel(e.tipo)}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        </button>
                                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 xl:w-[560px]">
                                            <div><div className={rot}>Distância</div><div className="font-extrabold text-[#313C55] dark:text-white">{semRastreio ? <span title={etapas[0]?.motivo || ""}>não identificado</span> : pfKm(a.km_total)}</div></div>
                                            <div><div className={rot}>Duração</div><div className="font-bold">{pfDur(a.duracao_seg)}</div></div>
                                            <div><div className={rot}>Em movimento</div><div className="font-bold">{semRastreio ? "—" : pfDur(a.mov_seg)}</div></div>
                                            <div><div className={rot}>Parado</div><div className="font-bold">{semRastreio ? "—" : pfDur(a.parado_seg)}</div></div>
                                            <div><div className={rot}>Custo</div><div className="font-bold">{pfRs(a.custo)}</div></div>
                                        </div>
                                        <button type="button" onClick={() => onVerRota(a.telemetria_ids)} className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-[#E9EFF6] px-4 text-[13px] font-bold text-[#313C55] dark:bg-[#3D6A99]/30 dark:text-white">
                                            Ver rota
                                        </button>
                                    </div>
                                    {aberto ? (
                                        <div className="overflow-x-auto bg-[#F6F8FB] px-3 pb-3 dark:bg-[#1C2334]">
                                            <table className="w-full min-w-[960px] text-sm">
                                                <thead className="text-left text-slate-500 dark:text-[#AEB9CF]">
                                                    <tr>
                                                        {["Etapa", "Veículo", "Motorista / agente", "Horário", "Km", "Duração", "Em movimento", "Parado", "Vel. máx.", "Custo", ""].map((h, i) => (
                                                            <th key={i} className={`px-2 py-2 text-[11px] font-extrabold uppercase tracking-wide ${i >= 4 && i <= 9 ? "text-right" : ""}`}>{h}</th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {etapas.map((e) => (
                                                        <tr key={e.id} className="border-t dark:border-white/10">
                                                            <td className="px-2 py-2">
                                                                <span className="inline-flex items-center gap-1.5 font-bold">
                                                                    <span className={`size-2.5 rounded-full ${corEtapa[e.tipo] ?? "bg-slate-400"}`} aria-hidden="true" />
                                                                    {tipoLabel(e.tipo)}
                                                                </span>
                                                            </td>
                                                            <td className="px-2 py-2">{e.veiculo}{e.placa ? ` · ${e.placa}` : ""}</td>
                                                            <td className="px-2 py-2">{[e.motorista, e.agente].filter(Boolean).join(" / ") || "—"}</td>
                                                            <td className="whitespace-nowrap px-2 py-2">
                                                                {pfDataHora(e.inicio)} → {e.fim ? String(e.fim).slice(11, 16) : "—"}
                                                                {e.ajuste ? <div className="text-[11px] font-bold text-[#7A5D00] dark:text-[#F2CB3F]" title={e.ajuste}>horário pelo rastreador</div> : null}
                                                            </td>
                                                            <td className="whitespace-nowrap px-2 py-2 text-right font-extrabold text-[#313C55] dark:text-white">{e.sem_rastreador ? <span className="text-xs font-bold text-[#B42318]">{e.motivo || "sem rastreador"}</span> : `${e.km.toLocaleString("pt-BR")} km`}</td>
                                                            <td className="whitespace-nowrap px-2 py-2 text-right">{pfDur(e.duracao_seg)}</td>
                                                            <td className="whitespace-nowrap px-2 py-2 text-right">{e.parado_seg == null ? "—" : pfDur(e.mov_seg)}</td>
                                                            <td className="whitespace-nowrap px-2 py-2 text-right">{e.parado_seg == null ? "—" : pfDur(e.parado_seg)}</td>
                                                            <td className="whitespace-nowrap px-2 py-2 text-right">
                                                                {e.vmax ? <span className={e.vmax >= LIMITE_VELOCIDADE_ALERTA ? `rounded-full px-2 py-0.5 font-extrabold ${corVel(e.vmax)}` : ""}>{e.vmax} km/h</span> : "—"}
                                                            </td>
                                                            <td className="whitespace-nowrap px-2 py-2 text-right">{pfRs(e.custo)}</td>
                                                            <td className="px-2 py-1.5 text-right">
                                                                <button type="button" onClick={() => onVerRota([e.id])} className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-xl border bg-white px-3 text-[13px] font-bold text-[#313C55] dark:bg-[#232B3F] dark:text-white">
                                                                    Rota
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>
        </div>
    );
}

/* =======================================================================
   01/12/2026: Ao vivo (lista compacta + mapa menor, escolha do que aparece no mapa)
   e rota da etapa em modal (posições do rastreador, sem GPS inválido).
   ======================================================================= */

function PainelAoVivo({
    veiculos,
    loading,
    lastUpdate,
    resumo,
    onAtualizar,
    onDetalhe,
    onExportar,
}: {
    veiculos: ItrackVeiculo[];
    loading: boolean;
    lastUpdate: Date | null;
    resumo: { veiculos: number; emMovimento: number; ligados: number; semLocalizacao: number; velAlta: number };
    onAtualizar: () => void;
    onDetalhe: (placa: string) => void;
    onExportar: () => void;
}) {
    const [busca, setBusca] = useState("");
    const [filtro, setFiltro] = useState<"todos" | "ligados" | "desligados">("todos");
    const [ocultos, setOcultos] = useState<Set<string>>(() => new Set());

    const ordem = (v: ItrackVeiculo) => {
        const st = statusVeiculo(v).label;
        return st === "Em movimento" ? 0 : st === "Ligado/parado" ? 1 : 2;
    };
    const lista = useMemo(() => {
        const q = busca.trim().toLowerCase();
        return veiculos
            .filter((v) => {
                const ligado = Number(v.ignicao) === 1;
                if (filtro === "ligados" && !ligado) return false;
                if (filtro === "desligados" && ligado) return false;
                if (!q) return true;
                return [v.placa, placaComTraco(v.placa), veiculoDescricao(v), veiculoMotorista(v), v.localizacao].join(" ").toLowerCase().includes(q);
            })
            .sort((a, b) => ordem(a) - ordem(b) || veiculoDescricao(a).localeCompare(veiculoDescricao(b), "pt-BR"));
    }, [veiculos, busca, filtro]);

    const noMapa = useMemo(() => veiculos.filter((v) => !ocultos.has(normalizePlaca(v.placa))), [veiculos, ocultos]);
    const fitKey = useMemo(() => Array.from(ocultos).sort().join(","), [ocultos]);

    const alternar = (placa: string) =>
        setOcultos((s) => {
            const n = new Set(s);
            if (n.has(placa)) n.delete(placa);
            else n.add(placa);
            return n;
        });
    const mostrar = (modo: "todos" | "ligados" | "nenhum") =>
        setOcultos(
            new Set(
                modo === "todos" ? [] : veiculos.filter((v) => modo === "nenhum" || Number(v.ignicao) !== 1).map((v) => normalizePlaca(v.placa))
            )
        );

    const chip = (on: boolean) =>
        `inline-flex h-9 items-center justify-center rounded-full px-3.5 text-[13px] font-bold ${on ? "bg-[#313C55] text-white dark:bg-[#3D6A99]" : "border bg-white text-[#313C55] dark:bg-[#1C2334] dark:text-[#D6DCE8]"}`;

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-5">
                    <KPI label="Veículos" value={String(resumo.veiculos)} />
                    <KPI label="Em movimento" value={String(resumo.emMovimento)} />
                    <KPI label="Ignição ligada" value={String(resumo.ligados)} />
                    <KPI label="Sem localização" value={String(resumo.semLocalizacao)} />
                    <KPI label={`${LIMITE_VELOCIDADE_ALERTA} km/h ou mais`} value={String(resumo.velAlta)} />
                </div>
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={onAtualizar}
                        disabled={loading}
                        className="inline-flex h-11 items-center justify-center rounded-xl bg-[#313C55] px-4 text-sm font-bold text-white disabled:opacity-60 dark:bg-[#F2CB3F] dark:text-[#313C55]"
                    >
                        {loading ? "Consultando..." : "Atualizar agora"}
                    </button>
                    <button type="button" onClick={onExportar} disabled={!veiculos.length} className="inline-flex h-11 items-center justify-center rounded-xl border bg-white px-4 text-sm font-bold disabled:opacity-60 dark:bg-[#232B3F]">
                        Exportar CSV
                    </button>
                </div>
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                <section className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-white p-4 shadow-sm dark:bg-[#232B3F]">
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            value={busca}
                            onChange={(e) => setBusca(e.target.value)}
                            placeholder="Buscar veículo, placa, motorista..."
                            className="h-10 min-w-[200px] flex-1 rounded-xl border-0 bg-[#F1F4F8] px-3 text-[15px] dark:bg-[#1C2334]"
                        />
                        <button type="button" className={chip(filtro === "todos")} onClick={() => setFiltro("todos")}>Todos</button>
                        <button type="button" className={chip(filtro === "ligados")} onClick={() => setFiltro("ligados")}>Ligados</button>
                        <button type="button" className={chip(filtro === "desligados")} onClick={() => setFiltro("desligados")}>Desligados</button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-500 dark:text-[#AEB9CF]">
                        <span>No mapa:</span>
                        <button type="button" className="font-bold text-[#3D6A99] underline dark:text-[#A9BED6]" onClick={() => mostrar("todos")}>todos</button>
                        <button type="button" className="font-bold text-[#3D6A99] underline dark:text-[#A9BED6]" onClick={() => mostrar("ligados")}>só os ligados</button>
                        <button type="button" className="font-bold text-[#3D6A99] underline dark:text-[#A9BED6]" onClick={() => mostrar("nenhum")}>nenhum</button>
                        <span className="ml-auto">Atualizado {lastUpdate ? lastUpdate.toLocaleTimeString("pt-BR") : "-"}</span>
                    </div>
                    {veiculos.length === 0 ? (
                        <EmptyState title={loading ? "Consultando a iTrack..." : "Nenhum veículo carregado"} text="Clique em Atualizar agora para consultar a iTrack." />
                    ) : (
                        <div className="divide-y rounded-xl border dark:divide-white/10 dark:border-white/10">
                            {lista.map((v) => {
                                const placa = normalizePlaca(v.placa);
                                const st = statusVeiculo(v);
                                const cor = st.tone === "emerald" ? "bg-[#6E9A12]" : st.tone === "amber" ? "bg-[#F2CB3F]" : "bg-[#B9C3D1]";
                                const velN = Number(v.velocidade) || 0;
                                return (
                                    <div key={placa} className="flex items-center gap-3 px-3 py-2">
                                        <input
                                            type="checkbox"
                                            className="size-5 shrink-0"
                                            checked={!ocultos.has(placa)}
                                            onChange={() => alternar(placa)}
                                            aria-label={`Mostrar ${veiculoDescricao(v)} no mapa`}
                                        />
                                        <span className={`size-2.5 shrink-0 rounded-full ${cor}`} aria-hidden="true" />
                                        <div className="min-w-0 flex-1">
                                            <div className="truncate text-[14px] font-bold text-[#313C55] dark:text-white">{veiculoDescricao(v)}</div>
                                            <div className="truncate text-[12px] text-slate-500 dark:text-[#AEB9CF]">
                                                {placaComTraco(v.placa)} · {st.label}
                                                {Number(v.ignicao) === 1 && veiculoMotorista(v) !== "-" ? ` · ${veiculoMotorista(v)}` : ""}
                                            </div>
                                        </div>
                                        <span className={`shrink-0 rounded-full px-2 text-[13px] font-bold ${velN >= LIMITE_VELOCIDADE_ALERTA ? corVel(velN) : "text-slate-600 dark:text-[#D6DCE8]"}`}>{fmtKmH(v.velocidade)}</span>
                                        <button
                                            type="button"
                                            onClick={() => onDetalhe(v.placa)}
                                            className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-[#E9EFF6] px-3 text-[13px] font-bold text-[#313C55] dark:bg-[#3D6A99]/30 dark:text-white"
                                        >
                                            Detalhes
                                        </button>
                                    </div>
                                );
                            })}
                            {lista.length === 0 ? <div className="px-3 py-4 text-center text-sm text-slate-500">Nenhum veículo neste filtro.</div> : null}
                        </div>
                    )}
                </section>
                <section className="min-w-0 rounded-2xl border bg-white p-3 shadow-sm dark:bg-[#232B3F]">
                    <LiveVehiclesMap
                        veiculos={noMapa}
                        loading={loading}
                        lastUpdate={lastUpdate}
                        fitKey={fitKey}
                        onSelect={(v) => onDetalhe(v.placa)}
                        height={440}
                    />
                </section>
            </div>
        </div>
    );
}

type RotaEtapa = {
    id: number; sepultamento_id: number; tipo: string; falecido: string; agente: string; veiculo: string; placa: string | null;
    inicio: string | null; fim: string | null; km: number | null; vmax: number | null; origem: "rastreador" | "gravado" | "sem_dados";
    pontos: { lat: number; lng: number; t: number | null; v: number | null }[];
    motorista?: string | null; vmed?: number | null; mov_seg?: number; motivo?: string | null; ajuste?: string | null;
};

function ModalRota({ ids, trecho, onFechar }: { ids: number[]; trecho?: { placa: string; ini: string; fim: string } | null; onFechar: () => void }) {
    const [dados, setDados] = useState<RotaEtapa[] | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const [sel, setSel] = useState(0);

    useEffect(() => {
        let vivo = true;
        (async () => {
            try {
                // 02/12/2026: trecho = viagem fora de atendimento (placa + horário); sem trecho, as etapas pelos ids
                const url = trecho
                    ? `${TELEMETRIA_01_URL}?${new URLSearchParams({ action: "trecho", placa: trecho.placa, ini: trecho.ini, fim: trecho.fim, _t: String(Date.now()) })}`
                    : `${TELEMETRIA_01_URL}?action=rota&ids=${ids.join(",")}&_t=${Date.now()}`;
                const r = await fetch(url, { credentials: "include", cache: "no-store" });
                if (r.status === 401) {
                    window.location.href = "/login";
                    return;
                }
                const j = await r.json().catch(() => null);
                if (!j || j.erro) throw new Error(j?.msg || `Falha ao carregar a rota (HTTP ${r.status}).`);
                if (!vivo) return;
                const lista = (j.dados || []) as RotaEtapa[];
                setDados(lista);
                const primeira = lista.findIndex((e) => e.pontos.length > 1);
                setSel(primeira >= 0 ? primeira : 0);
            } catch (e: any) {
                if (vivo) setErro(e?.message || "Falha ao carregar a rota.");
            }
        })();
        return () => {
            vivo = false;
        };
    }, [ids, trecho]);

    useEffect(() => {
        const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
        window.addEventListener("keydown", esc);
        const corpo = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => { window.removeEventListener("keydown", esc); document.body.style.overflow = corpo; };
    }, [onFechar]);

    // 01/12/2026: o mapa ocupa a altura que sobra na tela, sem barra de rolagem no modal
    // 01/12/2026: modal na altura da tela, por cima do aplicativo; o mapa ocupa todo o espaço que sobra
    const [alturaMapa, setAlturaMapa] = useState(0);
    const caixaMapaRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const el = caixaMapaRef.current;
        if (!el) return;
        const medir = () => setAlturaMapa(Math.max(240, Math.floor(el.clientHeight)));
        medir();
        const ro = new ResizeObserver(medir);
        ro.observe(el);
        return () => ro.disconnect();
    }, [dados, sel]);

    if (typeof document === "undefined") return null;
    const e = dados ? dados[sel] : null;
    const origem = e?.origem === "rastreador" ? "trajeto do rastreador" : e?.origem === "gravado" ? "pontos gravados pelo app" : "sem trajeto";

    return createPortal(
        <div data-pai-overlay className="fixed inset-0 z-[9998] flex items-end justify-center bg-black/50 lg:items-center lg:p-3" onClick={onFechar}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Rota do atendimento"
                onClick={(ev) => ev.stopPropagation()}
                className="flex h-[96dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white lg:max-w-[1400px] lg:rounded-2xl dark:bg-[#232B3F]"
            >
                <div className="flex items-center justify-between gap-3 border-b px-5 py-4 dark:border-white/10">
                    <div className="min-w-0">
                        <div className="text-[12px] font-extrabold uppercase text-slate-500 dark:text-[#AEB9CF]">
                            {e?.tipo === "fora" ? "Trajeto fora de atendimento" : `Rota do atendimento${e ? ` · ${tipoLabel(e.tipo)}` : ""}`}
                        </div>
                        <div className="truncate text-xl font-extrabold text-[#313C55] dark:text-white">
                            {!e ? "Carregando..." : e.tipo === "fora" ? `${e.veiculo}${e.placa ? ` · ${e.placa}` : ""}` : `#${e.sepultamento_id} · ${e.falecido || "Sem nome"}`}
                        </div>
                    </div>
                    <button type="button" aria-label="Fechar" onClick={onFechar} className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#F1F4F8] text-lg font-bold text-[#313C55] dark:bg-[#1C2334] dark:text-white">
                        ×
                    </button>
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-5">
                    {erro ? <div className="rounded-xl bg-[#FDECEA] p-3 text-sm font-bold text-[#B42318]">{erro}</div> : null}
                    {dados && dados.length > 1 ? (
                        <div className="flex flex-wrap gap-2">
                            {dados.map((x, i) => (
                                <button
                                    key={x.id}
                                    type="button"
                                    onClick={() => setSel(i)}
                                    className={`inline-flex h-10 items-center justify-center rounded-xl px-4 text-[13px] font-bold ${i === sel ? "bg-[#313C55] text-white dark:bg-[#3D6A99]" : "border bg-white text-[#313C55] dark:bg-[#1C2334] dark:text-[#D6DCE8]"}`}
                                >
                                    {tipoLabel(x.tipo)} · {x.km != null ? pfKm(x.km) : "—"}
                                </button>
                            ))}
                        </div>
                    ) : null}
                    {e ? (
                        <>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                <div className="rounded-xl bg-[#F1F4F8] p-3 dark:bg-[#1C2334]">
                                    <div className="text-[12px] font-extrabold uppercase text-slate-500 dark:text-[#AEB9CF]">Motorista</div>
                                    <div className="truncate font-extrabold text-[#313C55] dark:text-white">{e.motorista || (e.placa ? "Sem cartão" : "—")}</div>
                                </div>
                                <div className="rounded-xl bg-[#F1F4F8] p-3 dark:bg-[#1C2334]">
                                    <div className="text-[12px] font-extrabold uppercase text-slate-500 dark:text-[#AEB9CF]">Veículo</div>
                                    <div className="truncate font-extrabold text-[#313C55] dark:text-white">{e.veiculo}{e.placa ? ` · ${e.placa}` : ""}</div>
                                </div>
                                <div className="rounded-xl bg-[#F1F4F8] p-3 dark:bg-[#1C2334]">
                                    <div className="text-[12px] font-extrabold uppercase text-slate-500 dark:text-[#AEB9CF]">Km rodado</div>
                                    <div className="font-extrabold text-[#313C55] dark:text-white">{e.km != null ? pfKm(e.km) : "—"}</div>
                                    <div className="text-[12.5px] font-bold text-slate-500 dark:text-[#AEB9CF]">
                                        {e.vmed ? `média ${e.vmed} km/h` : "média —"}{e.vmax ? ` · máx. ${e.vmax} km/h` : ""}
                                    </div>
                                </div>
                                <div className="rounded-xl bg-[#F1F4F8] p-3 dark:bg-[#1C2334]">
                                    <div className="text-[12px] font-extrabold uppercase text-slate-500 dark:text-[#AEB9CF]">Horário</div>
                                    <div className="font-extrabold text-[#313C55] dark:text-white">{pfDataHora(e.inicio)} → {e.fim ? String(e.fim).slice(11, 16) : "—"}</div>
                                </div>
                            </div>
                            <div ref={caixaMapaRef} className="min-h-0 flex-1">
                                {e.pontos.length > 1 ? (
                                    alturaMapa > 0 && <MapRoute key={e.id} pontos={e.pontos.map((p) => ({ lat: p.lat, lng: p.lng, t: p.t ?? undefined, v: p.v ?? undefined }))} height={alturaMapa} smoothRoute={false} showSummary={false} />
                                ) : (
                                    <EmptyState title="Sem trajeto para esta etapa" text={e.placa ? "O rastreador não mandou posições válidas no horário da etapa." : `Veículo não identificado: ${e.motivo || "sem rastreador"}.`} />
                                )}
                            </div>
                            <span className="text-[12.5px] text-slate-500 dark:text-[#AEB9CF]">
                                {e.ajuste ? <b className="text-[#7A5D00] dark:text-[#F2CB3F]">{e.ajuste}. </b> : null}
                                {e.pontos.length} pontos · {origem} · agente {e.agente || "—"}. Média = km ÷ tempo em movimento. Pontos sem GPS válido e saltos impossíveis ficam fora.
                            </span>
                        </>
                    ) : !erro ? (
                        <EmptyState title="Carregando a rota..." text="Buscando as posições do rastreador." />
                    ) : null}
                </div>
                <div className="flex justify-end gap-2 border-t bg-[#F6F8FB] px-5 py-3 dark:border-white/10 dark:bg-[#1C2334]">
                    <button type="button" onClick={onFechar} className="inline-flex h-11 items-center justify-center rounded-xl bg-[#313C55] px-5 text-sm font-bold text-white dark:bg-[#F2CB3F] dark:text-[#313C55]">
                        Fechar
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}
