#!/bin/bash
# 22/12/2026: ESTUDO para ligar a troca automatica. SO LE: nao muda nada.
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/estudo_automatico.sh
O=/opt/pai-reserva
SAIDA=/mnt/c/PAI-Reserva/estudo_$(date +%Y%m%d_%H%M).txt
{
echo "================ ESTUDO TROCA AUTOMATICA - $(hostname) - $(date '+%d/%m/%Y %H:%M:%S')"

echo "--- 1) ESTADO AGORA (tem que estar tudo de volta ao normal)"
echo "  modo no Cloudflare: $(cat /var/lib/pai-reserva/modo_dns.json 2>/dev/null)"
echo "  marca ATIVO no PC: $([ -f /etc/pai-reserva/ATIVO ] && echo SIM-PRECISA-TIRAR || echo nao)"
echo "  quarentena rotinas: $([ -f /home2/pla48587/pai-logs/PAUSAR_ROTINAS ] && echo SIM-PRECISA-TIRAR || echo nao)"
echo "  diario: $(php $O/diario.php status 2>/dev/null | head -n1 | sed 's/^ *//')"
for t in pai-reserva-sync pai-reserva-arquivos pai-reserva-sync-completa pai-reserva-vigia pai-reserva-codigo; do
  echo "  timer $t: $(systemctl is-enabled $t.timer 2>/dev/null)/$(systemctl is-active $t.timer 2>/dev/null)"
done
echo "  vigia.conf (sem chaves):"; grep -v -i -e key -e senha -e token -e secret /etc/pai-reserva/vigia.conf 2>/dev/null | sed 's/^/     /'

echo "--- 2) LOGS DA RESERVA"
ls -l /var/log/pai-reserva*.log 2>/dev/null | awk '{print "  "$5" bytes  "$6" "$7" "$8"  "$9}'

echo "--- 3) VIGIA: o que ele viu por dia (ultimos 14 dias)"
printf '  %-10s %8s %8s %8s %8s %8s %8s %8s\n' dia falha1 falha3 veto semconf queda sobrec semnet
for i in $(seq 13 -1 0); do
  d=$(date -d "-$i day" +%Y-%m-%d)
  L=$(cat /var/log/pai-reserva*.log 2>/dev/null | grep -a "^$d")
  c() { echo "$L" | grep -a -c -e "$1"; }
  printf '  %-10s %8s %8s %8s %8s %8s %8s %8s\n' "$d" "$(c '(1 de 3)')" "$(c '(3 de 3)')" "$(c 'VETO')" "$(c 'SEM CONFIRMACAO')" "$(c 'QUEDA CONFIRMADA')" "$(c 'sobrecarregada')" "$(c 'internet do PC fora')"
done
echo "  (falha1 = PC viu 1 falha; falha3 = 3 seguidas; veto = observadores viram a HostGator viva;"
echo "   semconf = observadores nao responderam; queda = os 3 confirmaram; sobrec = 429; semnet = PC sem internet)"
echo "  ultimas 15 linhas importantes do vigia:"
cat /var/log/pai-reserva*.log 2>/dev/null | grep -a -e '3 de 3' -e VETO -e 'SEM CONFIRMACAO' -e 'QUEDA CONFIRMADA' -e EMERGENCIA -e 'internet do PC fora' | sort | tail -n 15 | sed 's/^/     /'

echo "--- 4) COPIAS DE DADOS (o quanto o PC fica atrasado)"
printf '  %-10s %6s %6s %10s %12s\n' dia ok erro lentas maior_buraco
for i in $(seq 13 -1 0); do
  d=$(date -d "-$i day" +%Y-%m-%d)
  L=$(grep -a "^$d" /var/log/pai-reserva-sync.log 2>/dev/null)
  ok=$(echo "$L" | grep -a -c ' ok:'); er=$(echo "$L" | grep -a -c 'ERRO')
  lent=$(echo "$L" | grep -a ' ok:' | awk '{for(i=1;i<=NF;i++) if($i=="em"){s=$(i+1); sub(/s/,"",s); if(s+0>120) n++}} END{print n+0}')
  bur=$(echo "$L" | grep -a ' ok:' | awk '{split($2,h,":"); t=h[1]*60+h[2]; if(p!="" && t-p>m) m=t-p; p=t} END{print (m+0)" min"}')
  printf '  %-10s %6s %6s %10s %12s\n' "$d" "$ok" "$er" "$lent" "$bur"
done
echo "  (lentas = copias com mais de 2 min; maior_buraco = maior intervalo entre duas copias boas no dia)"
echo "  ultimos erros de copia:"; grep -a ERRO /var/log/pai-reserva-sync.log 2>/dev/null | tail -n 6 | cut -c1-150 | sed 's/^/     /'

echo "--- 5) PC 1 LIGADO E COM INTERNET?"
echo "  ligado desde: $(uptime -s)   | agora: $(date '+%F %T')"
echo "  inicios do Linux (ultimos): "; journalctl --list-boots --no-pager 2>/dev/null | tail -n 8 | sed 's/^/     /'
echo "  tunel cloudflared - erros por dia (7 dias):"
for i in $(seq 6 -1 0); do d=$(date -d "-$i day" +%F); n=$(journalctl -u cloudflared --since "$d 00:00" --until "$d 23:59:59" --no-pager 2>/dev/null | grep -a -c -i -e ERR -e 'failed' -e 'lost'); echo "     $d: $n"; done
echo "  inicio automatico no Windows (tarefas com wsl ou PAI):"
timeout 20 cmd.exe /c 'schtasks /query /fo LIST' 2>/dev/null | tr -d '\r' | grep -a -i -B1 -A3 -e 'wsl' -e 'pai' | grep -a -i -e 'Nome da tarefa' -e 'TaskName' -e 'Status' | head -n 10 | sed 's/^/     /'
ls '/mnt/c/ProgramData/Microsoft/Windows/Start Menu/Programs/StartUp/' 2>/dev/null | sed 's/^/     inicializar (todos): /'

echo "--- 6) CAPACIDADE DO PC"
echo "  memoria livre: $(free -m | awk '/Mem/{print $7" de "$2" MB"}')  | disco livre: $(df -h / | awk 'NR==2{print $4}')"
echo "  banco no PC: $(mysql -N -e "SELECT ROUND(SUM(data_length+index_length)/1048576,1) FROM information_schema.tables WHERE table_schema='pla48587_mensagens'" 2>/dev/null) MB"
echo "  apache: $(systemctl is-active apache2) | mariadb: $(systemctl is-active mariadb) | cloudflared: $(systemctl is-active cloudflared) | cron: $(systemctl is-active cron)"

echo "--- 7) HISTORICO DE TROCAS"
grep -a -e 'EMERGENCIA: iniciando' -e 'VOLTOU PARA A HOSTGATOR' -e 'RESERVA LIGADA' /var/log/pai-reserva*.log 2>/dev/null | sort | tail -n 10 | sed 's/^/     /'

echo "================ FIM (copia salva em $SAIDA)"
} 2>&1 | tee "$SAIDA"
