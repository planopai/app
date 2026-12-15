# Reserva (PC 1) — situação em 15/12/2026 e próximos passos

## Já está funcionando
- PC 1 (DESKTOP-VFG26GK, WSL Ubuntu) copia os dados da HostGator a cada 15 min (sem erros). Conferência: `wsl -d Ubuntu -u root bash /opt/pai-reserva/saude.sh` e `.../conferir.sh`.
- Troca automática DESLIGADA (`AUTOMATICO=0` em /etc/pai-reserva/vigia.conf). Troca só manual.
- Vigia novo (15/12): a cada 15 s, termômetro `https://origem.planoassistencialintegrado.com.br/pai_saude.php` (DNS cinza, sempre HostGator). 3 falhas → pergunta a Vercel (`/api/reserva/observar`) e o Cloudflare (Worker `pai-observador.planoassistencialintegrado.workers.dev`). Só confirma queda se os 3 virem falha; 429 = viva. Teste: `wsl -d Ubuntu -u root bash /opt/pai-reserva/vigia.sh testar`. Desfazer: backup em /var/backups/pai-reserva/vigia_20261215_1107.
- Login nos dois servidores: `pai_sessao.php` recria a sessão pelo cookie assinado `pai_session` (PC e HostGator atualizados em 15/12; original da HostGator em `pai_sessao.php.antes_restaurar_20261215`).

## Falta publicar no app (VS Code: `node conferir-imports.mjs --git` → commit → push)
- `components/reserva/VigiaServidor.tsx` e `app/api/auth/servidor/route.ts` (tiram o aviso "O sistema trocou de servidor" e o logout forçado).
- Conferir se já subiram: `app/api/reserva/observar/route.ts`, Quadros (`app/quadrotv/page.tsx`, `app/quadro-acompanhamento/page.tsx`).

## Próximos passos (nesta ordem)
1. **Diário / folga de numeração** — pronto e testado em 10/12 (`/opt/pai-reserva/diario.php`, pacote da "etapa 2": emergência que liga o diário). Falta instalar no PC 1 e rodar `php /opt/pai-reserva/diario.php testar` de novo.
2. **Trava no Cloudflare ("quem é o ativo")** — KV no Worker `pai-observador` com "ativo = hostgator|pc"; HostGator (pai_sessao.php, webhooks WhatsApp/Pix/Multipag, trava de rotinas) recusa gravações quando ativo = pc (resposta guardada 30 s). Emergência marca "pc" antes de trocar o DNS; a volta marca "hostgator" por último.
3. **Volta automática** — motor `/opt/pai-reserva/volta_auto.php` (testado). Falta: gravar na HostGator por um PHP de importação com chave (o MySQL remoto falha por certificado), casos do Messenger (chat_atendimentos, janela_ate, atendimento_atual_id, última mensagem), fotos por FTP, botão "Aprovar volta" no ntfy, teste completo fora do horário.
4. Trocar as chaves dos observadores de `v1` para `v2` (apareceram em print) e cadastrar como **Segredo** no Cloudflare.

## Outros pendentes
- Chamado HostGator #26916 (OPcache 128→256 MB, 429 do IP 138.36.100.10, Entry Processes): cobrar por chat/telefone.
- Medir o Messenger por ação (raio-x) antes de mexer nele.
- Lição de 12/12: numa troca, a volta manual precisa levar também atendimentos/estoque (não só o Messenger), refazer `janela_ate` e religar mensagens ao atendimento certo.

## Regras ao usar comandos no PC 1 (pelo AnyDesk)
- Colar só o comando, sem o `PS C:\...>` da frente; não clicar na janela enquanto roda.
- Comandos longos: mandar como arquivo para `C:\PAI-Reserva` e conferir o md5 (texto longo colado corrompe).
- Evitar aspas duplas dentro de `bash -c '...'` (o PowerShell remove).
