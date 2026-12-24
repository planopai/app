import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getWC } from "@/lib/woocommerce";
import { exigirAcessoPedidosLoja } from "@/lib/wcSessao"; // 12/11/2026: pedidos da loja só com login
import { pagamentoDoPedido } from "@/lib/wcPagamento"; // 12/11/2026: forma, NSU e TID para o Financeiro

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Meta = {
    key?: string;
    value?: unknown;
};

type WcLineItem = {
    id: number;
    name?: string;
    quantity?: number;
    total?: string | number;
    product_id?: number;
    variation_id?: number;
    sku?: string;
    meta_data?: Meta[];
    image?: {
        id?: number | string;
        src?: string;
    };
};

type WcOrderForProduction = {
    id: number;
    number?: string;
    status?: string;
    /** Total pago no site (com frete) e o frete — vão para o pedido de coroa e para a OS Cor (09/10/2026). */
    total?: string | number;
    shipping_total?: string | number;
    customer_note?: string;
    date_created?: string;
    date_created_gmt?: string;
    billing?: {
        first_name?: string;
        last_name?: string;
        phone?: string;
        email?: string;
    };
    shipping?: {
        first_name?: string;
        last_name?: string;
        address_1?: string;
        address_2?: string;
        city?: string;
        state?: string;
        postcode?: string;
    };
    meta_data?: Meta[];
    line_items?: WcLineItem[];
    /** Método de entrega escolhido no checkout (ex.: "Retirada no local"). */
    shipping_lines?: Array<{ method_id?: string; method_title?: string }>;
    /** 12/11/2026 (Financeiro): forma de pagamento e data em que o pedido foi pago. */
    payment_method?: string;
    payment_method_title?: string;
    date_paid?: string | null;
    /** 23/12/2026: última alteração do pedido na loja (para reenviar só o que mudou). */
    date_modified_gmt?: string;
};

const COROAS_API = "https://api.planoassistencialintegrado.com.br/coroas.php";
const STATUS_CONFECCAO = new Set(["processing", "completed"]);

const FRASE_KEYS = [
    "frase_para_a_faixa",
    "frase da coroa",
    "frase da faixa",
    "frase_faixa",
    "texto da faixa",
    "texto_faixa",
    "mensagem",
    "faixa",
];

const FALECIDO_KEYS = [
    "shipping_falecido_nome",
    "falecido_nome",
    "nome_falecido",
    "nome_do_falecido",
    "falecido",
];

function webhookSecret(): string {
    return String(process.env.WC_WEBHOOK_SECRET || "").trim();
}

function metaToString(value: unknown): string {
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (value == null) return "";

    try {
        const json = JSON.stringify(value);
        return json === "{}" || json === "[]" ? "" : json;
    } catch {
        return "";
    }
}

function findMetaValue(metas: Meta[] | undefined, keys: string[]): string {
    if (!Array.isArray(metas) || metas.length === 0) return "";

    const needles = keys.map((key) => key.toLocaleLowerCase("pt-BR"));

    for (const meta of metas) {
        const key = String(meta?.key || "").toLocaleLowerCase("pt-BR");
        if (!needles.some((needle) => key.includes(needle))) continue;

        const value = metaToString(meta?.value);
        if (value) return value;
    }

    return "";
}

/**
 * 22/10/2026: a loja vende também a adesão dos planos (SKU adesao-*). Só pedidos de coroa vão para a
 * Confecção, para a lista de Pedidos Online e para a notificação. O plugin "PAI · Formulários do Checkout"
 * grava pai_tipo_pedido (coroas, planos...) em cada pedido; pedidos antigos, sem esse campo, são coroa,
 * a não ser que tenham produto com SKU adesao-*.
 */
function ehPedidoDeCoroa(order: { meta_data?: Array<{ key?: string; value?: unknown }>; line_items?: Array<{ sku?: string }> } | null | undefined): boolean {
    const tipo = (order?.meta_data || []).find((m) => String(m?.key || "") === "pai_tipo_pedido");
    const valor = String(tipo?.value ?? "").trim().toLowerCase();
    if (valor) return valor === "coroas";
    return !(order?.line_items || []).some((i) => /^adesao-/i.test(String(i?.sku || "")));
}

function pedidoLiberadoParaConfeccao(order: WcOrderForProduction): boolean {
    return STATUS_CONFECCAO.has(String(order?.status || "").trim().toLowerCase());
}

function nomeCliente(order: WcOrderForProduction): string {
    return [order.billing?.first_name, order.billing?.last_name]
        .map((value) => String(value || "").trim())
        .filter(Boolean)
        .join(" ");
}

function falecido(order: WcOrderForProduction): string {
    return (
        findMetaValue(order.meta_data, FALECIDO_KEYS) ||
        String(order.shipping?.first_name || "").trim()
    );
}

/** 11/11/2026: cliente escolheu "Retirada no local" no checkout (método local_pickup ou título com "retirada"). */
function ehRetiradaNoLocal(order: WcOrderForProduction): boolean {
    return (order.shipping_lines || []).some(
        (l) => /local_pickup|pickup/i.test(String(l?.method_id || "")) || /retirad/i.test(String(l?.method_title || "")),
    );
}

/** Endereço digitado no checkout. Se for retirada, o texto começa com "Retirada no local" (é o que o quadro usa). */
function localEntrega(order: WcOrderForProduction): string {
    const endereco = enderecoEntrega(order);
    if (ehRetiradaNoLocal(order)) return endereco ? `Retirada no local (destino: ${endereco})` : "Retirada no local";
    return endereco;
}

function enderecoEntrega(order: WcOrderForProduction): string {
    return [
        order.shipping?.address_1,
        order.shipping?.address_2,
        order.shipping?.city,
        order.shipping?.state,
        order.shipping?.postcode,
    ]
        .map((value) => String(value || "").trim())
        .filter(Boolean)
        .join(", ");
}

function itensParaConfeccao(order: WcOrderForProduction) {
    const frasePedido = findMetaValue(order.meta_data, FRASE_KEYS);

    return (order.line_items || []).map((item) => ({
        wc_line_item_id: item.id,
        wc_product_id: item.product_id || null,
        wc_variation_id: item.variation_id || null,
        sku: String(item.sku || "").trim(),
        nome: String(item.name || "").trim(),
        quantidade: Math.max(1, Number(item.quantity || 1)),
        total: Number(item.total || 0),
        frase: findMetaValue(item.meta_data, FRASE_KEYS) || frasePedido,
        foto_url: String(item.image?.src || "").trim() || null,
    }));
}

function assinaturaBase64(payload: string, secret: string): string {
    return createHmac("sha256", secret).update(payload, "utf8").digest("base64");
}

function assinaturaValida(payload: string, recebida: string, secret: string): boolean {
    if (!payload || !recebida || !secret) return false;

    const esperada = assinaturaBase64(payload, secret);
    const a = Buffer.from(esperada, "utf8");
    const b = Buffer.from(recebida.trim(), "utf8");

    return a.length === b.length && timingSafeEqual(a, b);
}

function positiveInt(value: string | null, fallback: number): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
}

function payloadImportacao(order: WcOrderForProduction): Record<string, unknown> {
    const itens = itensParaConfeccao(order);

    if (!itens.length) {
        throw new Error(`Pedido WooCommerce #${order.id} não possui itens.`);
    }

    return {
        acao: "importar_online",
        woocommerce_order_id: String(order.id),
        solicitante: nomeCliente(order) || "Cliente Online",
        telefone: String(order.billing?.phone || "").trim(),
        local_entrega: localEntrega(order),
        observacoes: String(order.customer_note || "").trim(),
        falecido: falecido(order),
        status_pagamento: "pago",
        total_pago: Number(order.total || 0) || null,
        frete: Number(order.shipping_total || 0) || null,
        // 09/11/2026: o coroas.php usa a data do pedido para não reimportar pedidos antigos recusados.
        wc_criado_em_gmt: String(order.date_created_gmt || "").trim() || null,
        // 12/11/2026: forma de pagamento, NSU (cartão e Pix), TID e autorização, para o Contas a receber.
        pagamento: pagamentoDoPedido(order),
        itens,
    };
}

async function enviarPedidoParaConfeccao(order: WcOrderForProduction, requestOrigin: string) {
    if (!order?.id) throw new Error("Pedido WooCommerce sem ID.");

    if (!ehPedidoDeCoroa(order)) {
        return { sincronizado: false, ignorado: true, motivo: "nao_e_pedido_de_coroa" };
    }

    if (!pedidoLiberadoParaConfeccao(order)) {
        return {
            sincronizado: false,
            ignorado: true,
            motivo: `status_${String(order.status || "desconhecido")}_nao_liberado`,
        };
    }

    const secret = webhookSecret();
    if (!secret) {
        throw new Error("WC_WEBHOOK_SECRET não configurado no Next.js.");
    }

    const body = JSON.stringify(payloadImportacao(order));
    const signature = assinaturaBase64(body, secret);
    const verifyUrl = new URL("/api/wc/orders?verify_internal=1", requestOrigin).toString();

    const res = await fetch(COROAS_API, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "X-PAI-Internal-Signature": signature,
            "X-PAI-Verify-Url": verifyUrl,
        },
        cache: "no-store",
        body,
    });

    const json = await res.json().catch(() => null);

    if (!res.ok || !json?.sucesso) {
        // 09/11/2026: o motivo vai completo para a tela (antes só aparecia no console do navegador).
        const naoMapeados = Array.isArray(json?.itens_nao_mapeados)
            ? (json.itens_nao_mapeados as Array<{ nome?: string; sku?: string }>)
                  .map((i) => `${String(i?.nome || "sem nome")}${i?.sku ? ` (SKU ${i.sku})` : " (sem SKU)"}`)
                  .join("; ")
            : "";
        const detalhe = [json?.msg || json?.message || `HTTP ${res.status}`, naoMapeados ? `Produto(s): ${naoMapeados}` : ""]
            .filter(Boolean)
            .join(" ");
        throw new Error(detalhe);
    }

    return { sincronizado: true, resultado: json };
}

/**
 * 23/12/2026: quais pedidos da loja já estão no PAI (coroas.php?online_existentes=...).
 * Antes, toda abertura da página Coroa de Flores reenviava TODOS os pedidos desde o marco
 * (30+ POSTs de uma vez no coroas.php, cada um ainda validando a assinatura aqui).
 * Usa o login de quem abriu a página (cookies). Se a consulta falhar, devolve null
 * e a reconciliação segue como antes (envia todos).
 */
async function pedidosJaNoPai(ids: number[], cookie: string | null): Promise<Set<string> | null> {
    if (!ids.length) return new Set();
    try {
        const existentes = new Set<string>();
        for (let i = 0; i < ids.length; i += 200) {
            const url = new URL(COROAS_API);
            url.searchParams.set("online_existentes", ids.slice(i, i + 200).join(","));
            url.searchParams.set("_ts", String(Date.now()));
            const res = await fetch(url.toString(), {
                method: "GET",
                cache: "no-store",
                headers: { Accept: "application/json", ...(cookie ? { Cookie: cookie } : {}) },
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || !json?.sucesso || !Array.isArray(json?.existentes)) return null;
            for (const id of json.existentes) existentes.add(String(id));
        }
        return existentes;
    } catch {
        return null;
    }
}

/** Pedido já no PAI só é reenviado se a loja o alterou nos últimos 30 minutos. */
const REENVIO_ALTERADO_MS = 30 * 60 * 1000;
function alteradoRecentemente(order: WcOrderForProduction): boolean {
    const txt = String(order.date_modified_gmt || "");
    if (!txt) return false;
    const t = Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(txt) ? txt : `${txt}Z`);
    return Number.isFinite(t) && Date.now() - t < REENVIO_ALTERADO_MS;
}

async function obterInicioIntegracaoOnlineISO(): Promise<string> {
    const url = new URL(COROAS_API);
    url.searchParams.set("integracao_online_inicio", "1");
    url.searchParams.set("_ts", String(Date.now()));

    const res = await fetch(url.toString(), {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
    });

    const json = await res.json().catch(() => null);
    const inicioUnix = Number(json?.inicio_unix || 0);

    if (!res.ok || !json?.sucesso || !Number.isFinite(inicioUnix) || inicioUnix <= 0) {
        throw new Error(
            json?.msg || "Não foi possível obter o marco inicial da integração online.",
        );
    }

    return new Date(inicioUnix * 1000).toISOString();
}

async function listarStatusCompleto(
    wc: ReturnType<typeof getWC>,
    status: "processing" | "completed",
    after?: string,
): Promise<WcOrderForProduction[]> {
    const out: WcOrderForProduction[] = [];
    let page = 1;
    const maxPages = 5;

    while (page <= maxPages) {
        const params: Record<string, unknown> = {
            status,
            page,
            per_page: 100,
        };
        if (after) params.after = after;

        const { data, headers } = await wc.get("orders", params);

        if (Array.isArray(data)) out.push(...(data as WcOrderForProduction[]));

        const totalPages = Math.max(1, Number(headers["x-wp-totalpages"] || 1));
        if (page >= totalPages) break;
        page += 1;
    }

    return out;
}

/**
 * GET normal: lista para a aba Pedidos Online.
 * GET ?sync_confeccao=1: reconcilia pedidos processing/completed com coroas.php.
 */
export async function GET(req: Request) {
    // 12/11/2026 (segurança): a lista de pedidos tem dados pessoais dos compradores; só com login e a página coroa-de-flores.
    const bloqueio = await exigirAcessoPedidosLoja(req);
    if (bloqueio) return bloqueio;

    try {
        const wc = getWC();
        const url = new URL(req.url);
        const { searchParams } = url;

        if (searchParams.get("sync_confeccao") === "1") {
            // Reconciliação de segurança, mas SOMENTE a partir do marco gravado
            // no coroas.php. Assim não trazemos pedidos históricos antigos.
            const integrationAfter = await obterInicioIntegracaoOnlineISO();

            const [processing, completed] = await Promise.all([
                listarStatusCompleto(wc, "processing", integrationAfter),
                listarStatusCompleto(wc, "completed", integrationAfter),
            ]);

            const pedidos = Array.from(
                new Map([...processing, ...completed].map((order) => [Number(order.id), order])).values(),
            );

            // 23/12/2026: só envia ao coroas.php o pedido que ainda não está no PAI
            // (ou que a loja alterou há pouco). Os demais contam como já existentes.
            const jaNoPai = await pedidosJaNoPai(
                pedidos.map((o) => Number(o.id)).filter((id) => id > 0),
                req.headers.get("cookie"),
            );
            const paraEnviar = jaNoPai
                ? pedidos.filter((o) => !jaNoPai.has(String(o.id)) || alteradoRecentemente(o))
                : pedidos;
            const pulados = pedidos.length - paraEnviar.length;

            const resultados = await Promise.allSettled(
                paraEnviar.map((order) => enviarPedidoParaConfeccao(order, url.origin)),
            );

            const erros: Array<{ order_id: number; numero: string; cliente: string; criado_em: string; message: string }> = [];
            let sincronizados = pulados;
            let duplicadosOuExistentes = pulados;

            resultados.forEach((resultado, index) => {
                const orderId = Number(paraEnviar[index]?.id || 0);

                if (resultado.status === "fulfilled") {
                    sincronizados += 1;
                    if ((resultado.value as any)?.resultado?.duplicado) {
                        duplicadosOuExistentes += 1;
                    }
                    return;
                }

                const pedido = paraEnviar[index];
                erros.push({
                    order_id: orderId,
                    numero: String(pedido?.number || orderId),
                    cliente: pedido ? nomeCliente(pedido) : "",
                    criado_em: String(pedido?.date_created || ""),
                    message: resultado.reason?.message || "Falha ao sincronizar pedido.",
                });
            });

            return NextResponse.json({
                ok: erros.length === 0,
                encontrados: pedidos.length,
                sincronizados,
                duplicados_ou_existentes: duplicadosOuExistentes,
                enviados_ao_pai: paraEnviar.length,
                erros,
            });
        }

        const page = positiveInt(searchParams.get("page"), 1);
        const per_page = Math.min(positiveInt(searchParams.get("per_page"), 20), 100);
        const status = searchParams.get("status") || undefined;
        const search = searchParams.get("search") || undefined;
        const after = searchParams.get("after") || undefined;
        const before = searchParams.get("before") || undefined;

        const params: Record<string, unknown> = { page, per_page };
        if (status) params.status = status;
        if (search) params.search = search;
        if (after) params.after = after;
        if (before) params.before = before;

        const { data, headers } = await wc.get("orders", params);
        const total = Number(headers["x-wp-total"] || 0);
        const totalPages = Number(headers["x-wp-totalpages"] || 0);
        // Só pedidos de coroa na aba Pedidos Online (adesões de plano ficam na tela Novos planos).
        const pedidos = Array.isArray(data) ? data.filter((o: any) => ehPedidoDeCoroa(o)) : data;

        return NextResponse.json({
            data: pedidos,
            meta: { page, per_page, total, totalPages },
        });
    } catch (err: any) {
        const status = err?.response?.status || 500;
        const data = err?.response?.data;

        console.error("WC orders error:", status, data || err?.message);

        return NextResponse.json(
            {
                error: true,
                status,
                message: data?.message || err?.message || "Falha ao consultar WooCommerce.",
                details: data || null,
            },
            { status },
        );
    }
}

/**
 * POST ?verify_internal=1 é usado pelo coroas.php apenas para validar
 * a assinatura interna do JSON. O segredo nunca sai do Next.js.
 * POST normal continua sendo o webhook do WooCommerce.
 */
export async function POST(req: Request) {
    const url = new URL(req.url);
    const secret = webhookSecret();

    if (!secret) {
        console.error("WC integration: WC_WEBHOOK_SECRET não configurado.");
        return NextResponse.json(
            { error: true, message: "WC_WEBHOOK_SECRET não configurado no servidor." },
            { status: 500 },
        );
    }

    if (url.searchParams.get("verify_internal") === "1") {
        const body = await req.json().catch(() => null) as
            | { payload?: unknown; signature?: unknown }
            | null;

        const payload = typeof body?.payload === "string" ? body.payload : "";
        const signature = typeof body?.signature === "string" ? body.signature : "";
        const valid = assinaturaValida(payload, signature, secret);

        return NextResponse.json({ valid }, { status: valid ? 200 : 401 });
    }

    const rawBody = await req.text();
    const assinaturaWoo = req.headers.get("x-wc-webhook-signature") || "";

    if (!assinaturaValida(rawBody, assinaturaWoo, secret)) {
        return NextResponse.json(
            { error: true, message: "Assinatura do webhook WooCommerce inválida." },
            { status: 401 },
        );
    }

    let order: WcOrderForProduction;

    try {
        order = JSON.parse(rawBody) as WcOrderForProduction;
    } catch {
        return NextResponse.json(
            { error: true, message: "JSON inválido no webhook WooCommerce." },
            { status: 400 },
        );
    }

    if (!order?.id) {
        return NextResponse.json(
            { error: true, message: "Pedido WooCommerce sem ID." },
            { status: 400 },
        );
    }

    if (!pedidoLiberadoParaConfeccao(order) || !ehPedidoDeCoroa(order)) {
        return NextResponse.json({
            ok: true,
            ignorado: true,
            order_id: order.id,
            status: order.status || null,
            motivo: ehPedidoDeCoroa(order) ? undefined : "nao_e_pedido_de_coroa",
        });
    }

    try {
        const resultado = await enviarPedidoParaConfeccao(order, url.origin);
        return NextResponse.json({ ok: true, order_id: order.id, ...resultado });
    } catch (err: any) {
        console.error(
            `Falha ao sincronizar pedido WooCommerce #${order.id} com Confecção:`,
            err?.message || err,
        );

        return NextResponse.json(
            {
                error: true,
                order_id: order.id,
                message: err?.message || "Falha ao enviar pedido para Confecção.",
            },
            { status: 500 },
        );
    }
}