# Reserva (PC 1) — situação em 22/12/2026 e próximos passos

## Já está funcionando
- PC 1 (DESKTOP-VFG26GK, WSL Ubuntu) copia os dados da HostGator a cada 15 min. Conferência: `wsl -d Ubuntu -u root bash /opt/pai-reserva/saude.sh`, `.../agora.sh`; estudo completo: `bash /mnt/c/PAI-Reserva/estudo_automatico.sh`.
- Troca automática LIGADA desde 22/12/2026 (`AUTOMATICO=1` em /etc/pai-reserva/vigia.conf). Troca sozinha só com queda confirmada pelos 3 observadores e cópia boa de até 30 min; a volta também é automática desde 22/12 (`VOLTA_AUTO=1`): o timer `pai-reserva-volta-auto` (1 em 1 min, `/opt/pai-reserva/volta_automatica.sh`) espera 15 min seguidos de HostGator saudável e roda `volta_segura.sh --confirmar --forcar`; se falhar, o app segue no PC e tenta de novo em 30 min; após 3 falhas para e avisa. Desligar só a volta: `sed -i s/^VOLTA_AUTO=1/VOLTA_AUTO=0/ /etc/pai-reserva/vigia.conf` (ou criar /etc/pai-reserva/PAUSAR_VOLTA). Ver: `volta_automatica.sh status`, log /var/log/pai-reserva-volta-auto.log. Desligar: `sed -i s/^AUTOMATICO=1/AUTOMATICO=0/ /etc/pai-reserva/vigia.conf`.
- Vigia (consertado em 22/12): roda nos segundos 00/15/30/45 por gatilho de relógio (drop-in `pai-reserva-vigia.timer.d/intervalo.conf`, `OnCalendar=*:*:00/15`); não para mais quando o Linux reinicia. Antes ficava parado após cada reinício (parado de 21/12 17h26 a 22/12 09h59).
- Vigia melhorado (22/12, backup `vigia.sh.antes_melhorias`): 429 por 2 min seguidos passa a perguntar aos observadores; não troca sozinho com cópia boa de mais de 30 min (só avisa); cada checagem vira uma linha em `/var/log/pai-reserva-vigia-checagens.log`. Teste: `vigia.sh testar` (cenários A a K).
- Diário de mudanças: o `emergencia.sh` liga o diário no passo 2b (folga de numeração) e desliga se a troca falhar (backup `emergencia.sh.antes_diario`).
- Volta: `volta_auto.php planejar | ensaio | aplicar --confirmar`. A conferência compara JSON pelo conteúdo (o MySQL 5.7 da HostGator reformata JSON; backup `volta_auto.php.antes_json`).
- Congelar o PC: `touch /run/pai-reserva-congelado` → o PC recusa gravações (503 "Sistema atualizando"); `rm` descongela. /run some a cada reinício. Instalado no Apache (`conf-available/pai-congelar.conf`, `/usr/local/lib/pai-reserva/congelar.php`). A emergência descongela ao ligar a reserva (backup `emergencia.sh.antes_congelar`).
- **Volta segura em um comando**: `wsl -d Ubuntu -u root bash /opt/pai-reserva/volta_segura.sh` (pede SIM). Confere HostGator saudável há 10 min (`--forcar` ignora), planeja, ensaia, congela, aplica, troca o endereço, confere sobras, desmonta a reserva, limpa o diário (cópia em /var/backups/pai-reserva) e avisa. `volta_segura.sh verificar` só confere. Testada de verdade em 22/12 (reserva 10h59–11h25, PC congelado ~18 s).
- Volta dos ARQUIVOS (22/12): `/opt/pai-reserva/voltar_arquivos.sh` envia por FTP com criptografia (conta reserva@, raiz = api.../uploads, senha em /etc/pai-reserva/hg_ftp.netrc) as fotos, comprovantes, assinaturas e documentos criados no PC desde o início da reserva; nunca sobrescreve (mesmo tamanho = pula; tamanho diferente = não mexe e registra em /var/log/pai-reserva-arquivos-volta.log). A volta segura roda isso antes de congelar (passo 3b) e congelado (5b). Testes: `voltar_arquivos.sh testar` e `bash /mnt/c/PAI-Reserva/teste_arquivos.sh` (foto real de 61 KB enviada, conferida, pulada na 2ª vez e apagada: TESTE OK).
- Melhorias de 22/12 (backups `.antes_ordem`, `.antes_folga`, `.antes_limpeza`): o motor apaga e altera antes de inserir; folga de 20 números a partir do maior número real (antes 100, e acumulava: o atendimento de teste pegou 1525 e a sequência real seguiu em 1526); a volta limpa o diário no fim. Teste local: `php volta_auto.php testar` (14 OK) e `php diario.php testar`.
- Trava das rotinas na HostGator (22/12): `/home2/pla48587/pai_trava_ativo.php` com o cron `conferir` a cada minuto (grava `pai-logs/trava_ativo.json`) e as 15 rotinas do cron com `pai_trava_ativo.php pode NOME &&` na frente: só deixam de rodar com certeza recente (até 5 min) de que o PC é o ativo. Log: `pai-logs/trava_ativo.log`. A trava das PÁGINAS (auto_prepend_file) continua DESLIGADA: o .user.ini da api aponta para o pai_medidor.php (a troca do arquivo em uso, em 21/12, causou ~10 erros 500).
- Cron corrigido em 22/12: aurora_19 avisos de coroa (nunca tinha rodado; agora */5, log `logs_pai/aurora19_avisos.log`); fin_multipag_rotina (caminho `<pasta da api>` corrigido, */5, modo real, log `logs/fin_multipag.log`); as 2 linhas da aurora_20 criar apagadas (ferramenta de uso único).

## Primeiro uso real (21/12/2026)
- Relatório: https://claude.ai/artifact/TUGYSanbAk6vGyx2kFZbko
- HostGator fora ~17h04–17h50; reserva ligada à mão às 17h29 (51 s); volta aplicada 18h04, endereço de volta 18h05; nenhum dado perdido. Sobras: edição da Maria no atendimento 1323 às 18h04m49 (hora de fim corrigida à mão) e aviso 1439 (não levado, vencido).

## Para ligar a troca automática (nesta ordem)
1. PC 1 ligado 24 h: BIOS "Restore on AC Power Loss = Power On", Windows sem suspensão, login automático, tarefa "PAI Reserva - Linux" rodando sem usuário logado, nobreak. Conferir desligando da tomada.
2. ~7 dias de medição pelo log de checagens; rodar o estudo de novo.
3. Teste combinado da volta segura fora do expediente (ligar a reserva, gravar algo no PC, `volta_segura.sh`).
4. Aprovação da volta pelo celular (ntfy) — opcional.
5. `AUTOMATICO=1`.

## Outros pendentes
- Túnel cloudflared com ~35 mil erros/dia em 17 e 18/12: investigar.
- Chamado HostGator #26916: liberar o IP 138.36.100.10 no limitador/Imunify; queda de 21/12 ~17h04–17h50.
- Trocar as chaves dos observadores de `v1` para `v2` e cadastrar como Segredo no Cloudflare.

## Regras ao usar comandos no PC 1 (pelo AnyDesk)
- Colar só o comando, sem o `PS C:\...>` da frente; não clicar na janela enquanto roda (o clique pausa a saída; Esc retoma). Nunca Ctrl+Z (congela); para cancelar, Ctrl+C.
- O PowerShell come aspas duplas, `|` entre aspas e `$variavel` dentro de `bash -c '...'`. Comandos com isso: mandar como arquivo para `C:\PAI-Reserva` e conferir o md5.
- IP da HostGator: 69.49.241.34 (para apontar o DNS à mão no Cloudflare se o PC morrer com a reserva ligada).
