#!/bin/bash
# 22/12/2026: vigia com 3 melhorias (NAO liga a troca automatica: AUTOMATICO continua como esta).
#  1) nao troca sozinho se a ultima copia boa do PC tiver mais de 30 min (so avisa)
#  2) 429 por 2 min seguidos passa a perguntar aos observadores (eles decidem se e queda)
#  3) cada checagem vira uma linha em /var/log/pai-reserva-vigia-checagens.log (para medir alarmes)
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/melhorar_vigia.sh
set -u
F=${VIGIA_ARQ:-/opt/pai-reserva/vigia.sh}
[ -f $F.antes_melhorias ] && { echo "JA INSTALADO antes (existe $F.antes_melhorias). Nada feito."; exit 0; }
cp -p $F $F.antes_melhorias || { echo "ERRO: backup falhou"; exit 1; }
cat > /tmp/melhorar_vigia.php <<'PHP'
<?php
$f = $argv[1];
$s = file_get_contents($f);
$t = [];
// helpers
$t[] = ["SEMNET_AVISO=20   # 20 checagens de 15 s = 5 min\n",
"LIM429=\${LIMITE_429:-8}                    # 22/12: 8 checagens de 15 s = 2 min de 429 seguidos -> pergunta aos observadores
MAX_IDADE_COPIA=\${MAX_IDADE_COPIA:-1800}   # 22/12: troca automatica so com copia boa de ate 30 min
CHK=/var/log/pai-reserva-vigia-checagens.log
checagem() { [ \$SIM = 1 ] && return 0; [ -f \$CHK ] && [ \$(stat -c %s \$CHK) -gt 3000000 ] && mv -f \$CHK \$CHK.1; echo \"\$(date '+%F %T') \$*\" >> \$CHK; }
idade_copia() { [ -n \"\${PAI_SIM_IDADE:-}\" ] && { echo \$PAI_SIM_IDADE; return; }; local u; u=\$(grep -a ' ok:' /var/log/pai-reserva-sync.log 2>/dev/null | tail -n 1 | cut -c1-19); [ -z \"\$u\" ] && { echo 999999; return; }; echo \$(( \$(date +%s) - \$(date -d \"\$u\" +%s) )); }
SEMNET_AVISO=20   # 20 checagens de 15 s = 5 min\n"];
// sem internet tambem fica registrado
$t[] = ["  echo 0 > \$E/falhas\n  S=\$(( \$(cat \$E/sem_internet",
"  echo 0 > \$E/falhas\n  checagem sem_internet_no_PC\n  S=\$(( \$(cat \$E/sem_internet"];
// 429 longo + registro de cada checagem
$t[] = ["  H=\$(termometro)\n  if [ \"\$H\" = saudavel ] || [ \"\$H\" = sobrecarregada ]; then\n",
"  H=\$(termometro)
  checagem \"\$H\"
  if [ \"\$H\" = sobrecarregada ]; then
    Q=\$(( \$(cat \$E/s429 2>/dev/null || echo 0) + 1 )); echo \$Q > \$E/s429
    if [ \$Q -ge \$LIM429 ]; then H=sobrecarregada_longa; [ \$Q -eq \$LIM429 ] && log \"vigia: 429 ha \$Q checagens seguidas: passa a perguntar aos observadores\"; fi
  else echo 0 > \$E/s429; fi
  if [ \"\$H\" = saudavel ] || [ \"\$H\" = sobrecarregada ]; then\n"];
// observadores registrados
$t[] = ["  log \"vigia: observadores: vercel=\$OV cloudflare=\$OC (PC: \$H)\"\n",
"  log \"vigia: observadores: vercel=\$OV cloudflare=\$OC (PC: \$H)\"\n  checagem \"observadores vercel=\$OV cloudflare=\$OC (PC: \$H)\"\n"];
// simulacao mostra a idade da copia
$t[] = ["    if [ \$SIM = 1 ]; then echo \"QUEDA CONFIRMADA pelos 3 (PC=\$H, vercel=\$OV, cloudflare=\$OC) -> aqui o vigia LIGARIA a reserva\"; exit 0; fi\n",
"    if [ \$SIM = 1 ]; then I=\$(idade_copia); if [ \$I -le \$MAX_IDADE_COPIA ]; then echo \"QUEDA CONFIRMADA pelos 3 (PC=\$H, vercel=\$OV, cloudflare=\$OC) -> aqui o vigia LIGARIA a reserva (copia de \$((I/60)) min)\"; else echo \"QUEDA CONFIRMADA pelos 3 (PC=\$H, vercel=\$OV, cloudflare=\$OC), mas a copia e de \$((I/60)) min -> NAO troca sozinho, so avisa\"; fi; exit 0; fi\n"];
// trava da copia velha
$t[] = ["    if [ \"\$AUTOMATICO\" = 1 ]; then\n      avisar \"QUEDA CONFIRMADA pelos 3 observadores (PC: \$H). O PC 1 esta assumindo agora.\" urgent\n      bash \$O/emergencia.sh --confirmar\n    else\n      avisar \"QUEDA CONFIRMADA pelos 3 observadores (PC: \$H). Troca automatica DESLIGADA: rode a emergencia manualmente.\" urgent\n",
"    IDADE=\$(idade_copia); IMIN=\$(( IDADE / 60 ))
    checagem \"QUEDA CONFIRMADA (ultima copia ha \$IMIN min)\"
    if [ \"\$AUTOMATICO\" = 1 ] && [ \$IDADE -le \$MAX_IDADE_COPIA ]; then
      avisar \"QUEDA CONFIRMADA pelos 3 observadores (PC: \$H). O PC 1 esta assumindo agora (ultima copia ha \$IMIN min).\" urgent
      bash \$O/emergencia.sh --confirmar
    elif [ \"\$AUTOMATICO\" = 1 ]; then
      avisar \"QUEDA CONFIRMADA pelos 3 observadores (PC: \$H), mas a ultima copia boa do PC e de \$IMIN min atras: troca automatica SUSPENSA. Decida: se for ligar, rode a emergencia manualmente.\" urgent
    else
      avisar \"QUEDA CONFIRMADA pelos 3 observadores (PC: \$H). Troca automatica DESLIGADA: rode a emergencia manualmente (ultima copia ha \$IMIN min).\" urgent\n"];
// cenarios usam copia de 5 min (o K usa 2 h); o H, de verdade, usa a copia real
$t[] = ["  N=\$((SUSPEITA + 1))\n", "  N=\$((SUSPEITA + 1))\n  export PAI_SIM_IDADE=300\n"];
// novos cenarios no testar
$t[] = ["  cenario \"G) So um observador confirma, o outro nao responde\" 1 sem_conexao falha sem_resposta \$N\n",
"  cenario \"G) So um observador confirma, o outro nao responde\" 1 sem_conexao falha sem_resposta \$N
  N429=\$(( \${LIMITE_429:-8} + SUSPEITA ))
  cenario \"I) 429 por mais de 2 min e os observadores veem a HostGator fora (o caso de 21/12)\" 1 sobrecarregada falha falha \$N429
  cenario \"J) 429 por mais de 2 min, observadores veem a HostGator viva (bloqueio so do IP do escritorio)\" 1 sobrecarregada ok ok \$N429
  export PAI_SIM_IDADE=7200
  cenario \"K) Queda real, mas a ultima copia do PC e de 2 h atras\" 1 sem_conexao falha falha \$N
  unset PAI_SIM_IDADE\n"];
foreach ($t as $i => [$a, $b]) {
    if (substr_count($s, $a) !== 1) { fwrite(STDERR, "ERRO: trecho " . ($i + 1) . " do vigia.sh nao esta como esperado. Nada alterado.\n"); exit(1); }
}
foreach ($t as [$a, $b]) $s = str_replace($a, $b, $s);
file_put_contents($f, $s);
echo "vigia.sh alterado (" . count($t) . " trechos)\n";
PHP
php /tmp/melhorar_vigia.php $F || { cp -p $F.antes_melhorias $F; rm -f $F.antes_melhorias; echo "Desfeito: vigia.sh voltou ao original."; exit 1; }
bash -n $F || { cp -p $F.antes_melhorias $F; rm -f $F.antes_melhorias; echo "ERRO de sintaxe: vigia.sh voltou ao original."; exit 1; }
echo "Sintaxe OK. Backup: $F.antes_melhorias"
echo "AUTOMATICO continua: $(grep -o 'AUTOMATICO=.' /etc/pai-reserva/vigia.conf 2>/dev/null)"
echo "=================== TESTE DOS CENARIOS (so simula, nao troca nada):"
bash $F testar
