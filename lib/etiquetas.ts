/**
 * Etiquetas de produtos (15/12/2026) — layouts aprovados no canvas "Etiquetas de produtos PAI" (10/12/2026).
 *
 *  01 · Showroom de urnas: cartão 75 × 135 mm com cordão, frente e verso, 4 por folha A4 (impressora comum).
 *       Frente: nome de vitrine, frase de inspiração e a linha embaixo. Verso: código de barras e o fabricante embaixo.
 *  02 · Mostruário (roupas e coroas): adesiva 80 × 40 mm (Elgin L42 Pro Full, ribbon). Nome, variação, frase e código.
 *  03 · Depósito: adesiva 80 × 40 mm. Nome do estoque, valor de venda e código de barras grande.
 *
 * Só preto. A impressão abre a janela do navegador numa página escondida (iframe) com o tamanho de papel certo;
 * no driver da Elgin o papel fica configurado em 80 × 40 mm e no navegador as margens em "Nenhuma".
 * O código de barras é Code 128 (subconjunto C para números de tamanho par, B para o resto), desenhado em vetor.
 */

export type EtqDeposito = { nome: string; codigo: string; valor: number | null };
export type EtqMostruario = { nome: string; variacao: string; frase: string; codigo: string };
export type EtqShowroom = { nome: string; linha: string; frase: string; codigo: string; fabricante: string };
export type TipoEtiqueta = "showroom" | "mostruario" | "deposito";

/* ============================================================ Code 128 */

const C128 = "11011001100,11001101100,11001100110,10010011000,10010001100,10001001100,10011001000,10011000100,10001100100,11001001000,11001000100,11000100100,10110011100,10011011100,10011001110,10111001100,10011101100,10011100110,11001110010,11001011100,11001001110,11011100100,11001110100,11101101110,11101001100,11100101100,11100100110,11101100100,11100110100,11100110010,11011011000,11011000110,11000110110,10100011000,10001011000,10001000110,10110001000,10001101000,10001100010,11010001000,11000101000,11000100010,10110111000,10110001110,10001101110,10111011000,10111000110,10001110110,11101110110,11010001110,11000101110,11011101000,11011100010,11011101110,11101011000,11101000110,11100010110,11101101000,11101100010,11100011010,11101111010,11001000010,11110001010,10100110000,10100001100,10010110000,10010000110,10000101100,10000100110,10110010000,10110000100,10011010000,10011000010,10000110100,10000110010,11000010010,11001010000,11110111010,11000010100,10001111010,10100111100,10010111100,10010011110,10111100100,10011110100,10011110010,11110100100,11110010100,11110010010,11011011110,11011110110,11110110110,10101111000,10100011110,10001011110,10111101000,10111100010,11110101000,11110100010,10111011110,10111101110,11101011110,11110101110,11010000100,11010010000,11010011100".split(",");

/** Sequência de módulos ("1" barra, "0" espaço) do Code 128, sem as zonas brancas. */
export function code128(valor: string): string {
    const s = String(valor ?? "").trim();
    const numerico = /^\d+$/.test(s) && s.length >= 2 && s.length % 2 === 0;
    const vals: number[] = [];
    if (numerico) {
        vals.push(105); // start C
        for (let i = 0; i < s.length; i += 2) vals.push(Number(s.slice(i, i + 2)));
    } else {
        vals.push(104); // start B
        for (const ch of s) {
            const k = ch.charCodeAt(0) - 32;
            if (k >= 0 && k <= 94) vals.push(k);
        }
    }
    let soma = vals[0];
    for (let i = 1; i < vals.length; i++) soma += vals[i] * i;
    return vals.map((v) => C128[v]).join("") + C128[soma % 103] + "1100011101011";
}

const ZONA = 10; // módulos brancos de cada lado

/**
 * SVG do código de barras em milímetros. O módulo vai até maxModulo e cabe em larguraMax (zonas brancas incluídas),
 * sempre em múltiplos de 0,125 mm (o ponto da Elgin a 203 dpi), para as barras saírem iguais.
 */
export function svgCodigo(valor: string, larguraMax: number, altura: number, maxModulo = 0.5): string {
    const mods = code128(valor);
    const total = mods.length + ZONA * 2;
    let m = Math.floor((larguraMax / total) / 0.125) * 0.125;
    m = Math.max(0.25, Math.min(maxModulo, m || 0.25));
    const rects: string[] = [];
    let i = 0;
    while (i < mods.length) {
        let j = i;
        while (j < mods.length && mods[j] === mods[i]) j++;
        if (mods[i] === "1") rects.push(`<rect x="${ZONA + i}" y="0" width="${j - i}" height="1"/>`);
        i = j;
    }
    const w = +(total * m).toFixed(3);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${altura}mm" viewBox="0 0 ${total} 1" preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Código ${esc(valor)}"><g fill="#000">${rects.join("")}</g></svg>`;
}

/* ============================================================ Textos */

export function esc(t: unknown): string {
    return String(t ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

export function valorBRL(v: number | null | undefined): string {
    if (v == null || !Number.isFinite(Number(v))) return "";
    return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/* ============================================================ Layouts */

const FONTES = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;1,400&family=Inter:wght@500;600;700&display=block" rel="stylesheet">';

const CSS_BASE = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Inter,Arial,sans-serif}
.pg{break-after:page;page-break-after:always;overflow:hidden;position:relative}
.pg:last-child{break-after:auto;page-break-after:auto}
.serif{font-family:'Cormorant Garamond',Georgia,serif}
.num{font-family:Inter,Arial,sans-serif;font-weight:500;letter-spacing:.2em;text-align:center}
`;

/** 03 · Depósito, 80 × 40 mm: nome à esquerda e valor à direita em cima, fio, código grande embaixo. */
function htmlDeposito(e: EtqDeposito): string {
    return `<div class="pg et3">
<div class="top"><div class="nome">${esc(e.nome)}</div><div class="valor">${esc(valorBRL(e.valor))}</div></div>
<div class="fio"></div>
<div class="cb">${svgCodigo(e.codigo, 68, 12.5)}<div class="num" style="font-size:9.5px;margin-top:.6mm">${esc(e.codigo)}</div></div>
</div>`;
}
const CSS_DEPOSITO = `
.et3{width:80mm;height:40mm;padding:3.2mm 4mm 2.6mm;display:flex;flex-direction:column;justify-content:space-between}
.et3 .top{display:flex;justify-content:space-between;align-items:flex-start;gap:3mm}
.et3 .nome{flex:1;min-width:0;height:7mm;font-size:10.5px;font-weight:700;line-height:1.22;letter-spacing:.01em;text-transform:uppercase;overflow:hidden}
.et3 .valor{font-size:15px;font-weight:700;line-height:1.1;white-space:nowrap}
.et3 .fio{border-top:.2mm solid #000;margin-top:2mm}
.et3 .cb{display:flex;flex-direction:column;align-items:center}
`;

/** 02 · Mostruário, 80 × 40 mm (opção B): nome, variação e frase à esquerda; fio; código à direita. */
function htmlMostruario(e: EtqMostruario): string {
    return `<div class="pg et2">
<div class="txt"><div class="nome serif">${esc(e.nome)}</div>${e.variacao ? `<div class="var">${esc(e.variacao)}</div>` : ""}${e.frase ? `<div class="frase serif">${esc(e.frase)}</div>` : ""}</div>
<div class="fio"></div>
<div class="cb">${svgCodigo(e.codigo, 30, 13, 0.375)}<div class="num" style="font-size:8.5px;margin-top:.6mm">${esc(e.codigo)}</div></div>
</div>`;
}
const CSS_MOSTRUARIO = `
.et2{width:80mm;height:40mm;padding:3.7mm 3.7mm 3.7mm 4.8mm;display:flex;align-items:center;gap:3.7mm}
.et2 .txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:1.6mm;max-height:32mm;overflow:hidden}
.et2 .nome{font-size:21px;font-weight:500;line-height:1.05}
.et2 .var{font-size:8px;font-weight:500;letter-spacing:.2em;text-transform:uppercase}
.et2 .frase{font-size:12.5px;font-style:italic;line-height:1.25}
.et2 .fio{align-self:stretch;border-left:.2mm solid #000}
.et2 .cb{display:flex;flex-direction:column;align-items:center}
`;

/** 01 · Showroom: frente e verso do cartão (75 × 135 mm, cantos de cima chanfrados, furo para o cordão). */
function cartao(lado: "frente" | "verso", e: EtqShowroom | null): string {
    if (!e) return '<div class="tag vazio"></div>';
    const moldura = `<svg class="corte" viewBox="0 0 283 510" preserveAspectRatio="none" aria-hidden="true"><polygon points="24.5,0.5 258.5,0.5 282.5,24.5 282.5,509.5 0.5,509.5 0.5,24.5" fill="none" stroke="#000" stroke-width=".6" stroke-dasharray="3 4"/></svg><div class="furo"></div><div class="m1"></div><div class="m2"></div>`;
    if (lado === "frente") {
        const tam = e.nome.length > 10 ? 36 : 46;
        return `<div class="tag">${moldura}<div class="cx"><div class="meio"><div class="nome serif" style="font-size:${tam}px">${esc(e.nome)}</div><div class="orn"><i></i><b></b><i></i></div>${e.frase ? `<p class="frase serif">${esc(e.frase)}</p>` : ""}</div>${e.linha ? `<div class="rod">Linha ${esc(e.linha)}</div>` : ""}</div></div>`;
    }
    return `<div class="tag">${moldura}<div class="cx"><div class="meio">${svgCodigo(e.codigo, 48, 19, 0.5)}<div class="num" style="font-size:12px;margin-top:.8mm">${esc(e.codigo)}</div></div>${e.fabricante ? `<div class="rod">${esc(e.fabricante)}</div>` : ""}</div></div>`;
}
/**
 * Opções da impressão do showroom (16/12/2026). A impressora do PAI não vira papel grosso sozinha,
 * então o frente e verso é manual: primeiro só as frentes, a pessoa vira as folhas e depois só os versos.
 *  lado: "ambos" (frente e verso automático), "frentes" ou "versos".
 *  espelhar: versos com as colunas trocadas, para virar a folha pela borda longa (padrão).
 *  girar: versos de cabeça para baixo (quando a folha entra invertida na segunda passada).
 *  inverter: versos na ordem contrária (quando a pilha sai da impressora invertida).
 */
export type OpcoesShowroom = { lado?: "ambos" | "frentes" | "versos"; espelhar?: boolean; girar?: boolean; inverter?: boolean };

function htmlShowroom(lista: EtqShowroom[], o: OpcoesShowroom = {}): string {
    const lado = o.lado ?? "ambos";
    const espelhar = o.espelhar ?? true;
    const frentes: string[] = [];
    const versos: string[] = [];
    const total = Math.ceil(lista.length / 4);
    for (let i = 0; i < lista.length; i += 4) {
        const n = i / 4 + 1;
        const g = [lista[i], lista[i + 1], lista[i + 2], lista[i + 3]].map((x) => x ?? null);
        frentes.push(`<div class="pg a4"><div class="grade">${g.map((x) => cartao("frente", x)).join("")}</div><div class="obs">Folha ${n} de ${total} · frentes · cortar na linha tracejada</div></div>`);
        // espelhado: na mesma linha as colunas trocam de lugar, para casar com a frente ao virar pela borda longa
        const v = espelhar ? [g[1], g[0], g[3], g[2]] : g;
        versos.push(`<div class="pg a4"><div class="grade${o.girar ? " girada" : ""}">${v.map((x) => cartao("verso", x)).join("")}</div><div class="obs">Folha ${n} de ${total} · versos</div></div>`);
    }
    if (o.inverter) versos.reverse();
    if (lado === "frentes") return frentes.join("");
    if (lado === "versos") return versos.join("");
    return frentes.map((f, k) => f + versos[k]).join("");
}
const CSS_SHOWROOM = `
/* 288 mm e não 297: a folha tem de caber na área de impressão, senão o navegador abre uma página a mais em branco */
.a4{width:210mm;height:288mm}
.a4 .grade{position:absolute;top:9.5mm;left:25mm;width:160mm;display:grid;grid-template-columns:75mm 75mm;column-gap:10mm;row-gap:8mm}
/* girada: 180° em torno do centro do papel A4 (105 × 148,5 mm), para a folha que entra invertida; a grade cai no mesmo lugar */
.a4 .grade.girada{transform:rotate(180deg);transform-origin:80mm 139mm}
.a4 .obs{position:absolute;left:0;right:0;top:3mm;text-align:center;font-size:8px;color:#000}
.tag{position:relative;width:75mm;height:135mm;background:#fff;clip-path:polygon(6.35mm 0,68.65mm 0,75mm 6.35mm,75mm 135mm,0 135mm,0 6.35mm)}
.tag.vazio{clip-path:none}
.tag .corte{position:absolute;inset:0;width:100%;height:100%}
.tag .furo{position:absolute;top:5.3mm;left:35.5mm;width:4mm;height:4mm;border-radius:50%;border:.26mm solid #000}
.tag .m1{position:absolute;top:14.3mm;left:4.2mm;right:4.2mm;bottom:4.2mm;border:.26mm solid #000}
.tag .m2{position:absolute;top:15.35mm;left:5.3mm;right:5.3mm;bottom:5.3mm;border:.13mm solid #000}
.tag .cx{position:absolute;top:15.35mm;left:5.3mm;right:5.3mm;bottom:5.3mm;padding:8mm 5.8mm 6.9mm;display:flex;flex-direction:column;align-items:center;text-align:center}
.tag .meio{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5.3mm}
.tag .nome{font-weight:500;line-height:1;letter-spacing:.01em}
.tag .orn{display:flex;align-items:center;gap:2.1mm}
.tag .orn i{width:9mm;border-top:.2mm solid #000}
.tag .orn b{width:1.3mm;height:1.3mm;border:.2mm solid #000;transform:rotate(45deg)}
.tag .frase{max-width:50mm;font-size:19px;font-style:italic;line-height:1.35}
.tag .rod{font-size:9px;font-weight:500;letter-spacing:.34em;text-transform:uppercase}
`;

/** Documento completo de uma impressão (cada etiqueta ou folha numa página). */
export function documentoEtiquetas(tipo: TipoEtiqueta, itens: Array<EtqDeposito | EtqMostruario | EtqShowroom>, opcoes: OpcoesShowroom = {}): string {
    let corpo = "";
    let pagina = "";
    let css = CSS_BASE;
    if (tipo === "deposito") {
        corpo = (itens as EtqDeposito[]).map(htmlDeposito).join("");
        pagina = "@page{size:80mm 40mm;margin:0}";
        css += CSS_DEPOSITO;
    } else if (tipo === "mostruario") {
        corpo = (itens as EtqMostruario[]).map(htmlMostruario).join("");
        pagina = "@page{size:80mm 40mm;margin:0}";
        css += CSS_MOSTRUARIO;
    } else {
        corpo = htmlShowroom(itens as EtqShowroom[], opcoes);
        pagina = "@page{size:A4 portrait;margin:0}";
        css += CSS_SHOWROOM;
    }
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Etiquetas</title>${FONTES}<style>${pagina}${css}</style></head><body>${corpo}</body></html>`;
}

/** Abre a janela de impressão do navegador com as etiquetas (página escondida, removida depois). */
export async function imprimirEtiquetas(tipo: TipoEtiqueta, itens: Array<EtqDeposito | EtqMostruario | EtqShowroom>, opcoes: OpcoesShowroom = {}): Promise<void> {
    if (!itens.length) return;
    const html = documentoEtiquetas(tipo, itens, opcoes);
    const ifr = document.createElement("iframe");
    ifr.setAttribute("aria-hidden", "true");
    ifr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(ifr);
    await new Promise<void>((ok) => {
        ifr.onload = () => ok();
        ifr.srcdoc = html;
    });
    const w = ifr.contentWindow;
    const d = ifr.contentDocument;
    if (!w || !d) {
        ifr.remove();
        throw new Error("O navegador não abriu a impressão.");
    }
    try {
        await Promise.race([d.fonts?.ready, new Promise((r) => setTimeout(r, 2500))]);
    } catch {
        /* segue com as fontes do sistema */
    }
    await new Promise((r) => setTimeout(r, 150));
    const remover = () => setTimeout(() => ifr.remove(), 500);
    w.addEventListener("afterprint", remover, { once: true });
    w.focus();
    w.print();
    setTimeout(() => ifr.isConnected && ifr.remove(), 60000);
}
