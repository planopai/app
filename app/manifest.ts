import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
    return {
        id: "/",                       // ✅ fixa identidade do app
        name: "App Plano PAI 2.0",
        short_name: "Plano PAI",
        description: "Aplicação WEB Plano PAI 2.0",
        start_url: "/",                // ✅ mantenha igual ao id (e com mesma barra)
        scope: "/",                    // ✅ combine com o SW scope "/"
        display: "standalone",
        display_override: ["standalone"],
        background_color: "#ffffff",
        theme_color: "#313C55",
        orientation: "any",            // vertical e horizontal
        icons: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
            { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png", purpose: "any" }, // ✅ iOS
        ],
        // 16/12/2026: atalho ao segurar o ícone do app (Android): abre a Consulta de produtos já lendo o código de barras.
        // O iPhone não mostra esse menu; lá o atalho é o ícone de código de barras no Início.
        shortcuts: [
            {
                name: "Ler código de barras",
                short_name: "Código de barras",
                description: "Abre a câmera para consultar um produto pelo código de barras",
                url: "/produtos?ler=1",
                icons: [{ src: "/atalho-codigo-barras.png", sizes: "192x192", type: "image/png" }],
            },
        ],
    };
}
