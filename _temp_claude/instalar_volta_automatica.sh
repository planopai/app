#!/bin/bash
# 22/12/2026: VOLTA AUTOMATICA PC -> HostGator. Instala /opt/pai-reserva/volta_automatica.sh + timer de 1 em 1 min.
# So age com o app no PC (modo reserva) e VOLTA_AUTO=1 no vigia.conf. Exige 15 min seguidos de HostGator saudavel,
# roda a volta_segura.sh --confirmar; se falhar, espera 30 min; depois de 3 falhas seguidas para e avisa.
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/instalar_volta_automatica.sh
set -u
O=/opt/pai-reserva
CONF=/etc/pai-reserva/vigia.conf
[ -f $O/volta_segura.sh ] || { echo "ERRO: falta $O/volta_segura.sh"; exit 1; }
cat > $O/volta_automatica.sh <<'VA'
#!/bin/bash
# Volta automatica (22/12/2026). Uso: volta_automatica.sh [testar|status]
. /opt/pai-reserva/comum.sh
CONF=/etc/pai-reserva/vigia.conf
D=$L/volta_auto; mkdir -p $D
MIN_OK=${VOLTA_MIN_OK:-15}        # minutos seguidos de HostGator saudavel
ESPERA=${VOLTA_ESPERA:-1800}      # depois de uma falha, espera 30 min
MAX_FALHAS=${VOLTA_MAX_FALHAS:-3} # depois disso, para e pede voce
LOGV=/var/log/pai-reserva-volta-auto.log
lg() { echo "$(date '+%F %T') $*" >> $LOGV; }
ligado() { grep -q '^VOLTA_AUTO=1' $CONF 2>/dev/null; }
em_reserva() { grep -q reserva /var/lib/pai-reserva/modo_dns.json 2>/dev/null; }
# decide(modo, saude, seguidos, falhas, segundos_desde_falha) -> acao
decide() {
  local m=$1 h=$2 n=$3 f=$4 dt=$5
  [ "$m" = reserva ] || { echo "nada: app na HostGator"; return; }
  [ "$h" = saudavel ] || { echo "zera: HostGator $h"; return; }
  [ $f -ge $MAX_FALHAS ] && { echo "parado: $f falhas seguidas, precisa de voce"; return; }
  [ $n -lt $MIN_OK ] && { echo "conta: $n de $MIN_OK min saudavel"; return; }
  [ $f -gt 0 ] && [ $dt -lt $ESPERA ] && { echo "espera: falhou ha $((dt/60)) min, tenta de novo aos $((ESPERA/60))"; return; }
  echo "VOLTAR"
}
case "${1:-}" in
  testar)
    t() { printf '%-62s -> %s\n' "$1" "$(decide $2 $3 $4 $5 $6)"; }
    echo "TESTE (so simula, nao faz nada):"
    t "A) App na HostGator (normal)" hostgator saudavel 99 0 0
    t "B) No PC, HostGator ainda fora" reserva sem_conexao 0 0 0
    t "C) No PC, HostGator voltou ha 5 min" reserva saudavel 5 0 0
    t "D) No PC, HostGator lenta (429) no meio da contagem" reserva sobrecarregada 9 0 0
    t "E) No PC, HostGator saudavel ha 15 min" reserva saudavel 15 0 0
    t "F) 1 falha ha 10 min" reserva saudavel 40 1 600
    t "G) 1 falha ha 31 min" reserva saudavel 50 1 1860
    t "H) 3 falhas seguidas" reserva saudavel 99 3 9999
    echo "AGORA DE VERDADE: VOLTA_AUTO=$(ligado && echo 1 || echo 0) | modo: $(em_reserva && echo reserva || echo hostgator) | saude: $(termometro)"
    echo "TESTE OK"; exit 0;;
  status)
    echo "VOLTA_AUTO=$(ligado && echo 1 || echo 0) seguidos=$(cat $D/seguidos 2>/dev/null || echo 0) falhas=$(cat $D/falhas 2>/dev/null || echo 0)"
    tail -n 5 $LOGV 2>/dev/null; exit 0;;
esac
ligado || exit 0
if ! em_reserva; then rm -f $D/seguidos $D/falhas $D/ult_falha $D/parado_avisado; exit 0; fi
[ -f /etc/pai-reserva/PAUSAR_VOLTA ] && exit 0
H=$(termometro)
N=$(cat $D/seguidos 2>/dev/null || echo 0); F=$(cat $D/falhas 2>/dev/null || echo 0)
U=$(cat $D/ult_falha 2>/dev/null || echo 0); DT=$(( $(date +%s) - U ))
[ "$H" = saudavel ] && N=$((N + 1)) || N=0
echo $N > $D/seguidos
A=$(decide reserva "$H" $N $F $DT)
lg "$A"
case "$A" in
  parado*) [ -f $D/parado_avisado ] || { avisar "VOLTA AUTOMATICA PARADA: $F tentativas falharam. O app segue no PC. Rode a volta_segura.sh manualmente ou me chame." urgent; touch $D/parado_avisado; };;
  VOLTAR)
    avisar "HostGator estavel ha $N min: voltando o app para a HostGator agora (congela ~20 s)." high
    lg "rodando volta_segura.sh --confirmar --forcar"
    OUT=$(bash /opt/pai-reserva/volta_segura.sh --confirmar --forcar 2>&1); echo "$OUT" >> $LOGV
    if echo "$OUT" | grep -q 'VOLTA SEGURA: OK'; then
      lg "VOLTA OK"; rm -f $D/seguidos $D/falhas $D/ult_falha $D/parado_avisado
    else
      F=$((F + 1)); echo $F > $D/falhas; date +%s > $D/ult_falha; echo 0 > $D/seguidos
      MOT=$(echo "$OUT" | grep -a 'PAROU:' | tail -n 1)
      avisar "VOLTA AUTOMATICA falhou (tentativa $F de $MAX_FALHAS): ${MOT:-ver log}. O app segue no PC; nova tentativa em $((ESPERA/60)) min." urgent
    fi;;
esac
VA
chmod 700 $O/volta_automatica.sh
bash -n $O/volta_automatica.sh || { echo "ERRO de sintaxe"; exit 1; }
cat > /etc/systemd/system/pai-reserva-volta-auto.service <<'S'
[Unit]
Description=PAI reserva - volta automatica para a HostGator
[Service]
Type=oneshot
ExecStart=/bin/bash /opt/pai-reserva/volta_automatica.sh
TimeoutStartSec=1800
S
cat > /etc/systemd/system/pai-reserva-volta-auto.timer <<'T'
[Unit]
Description=PAI reserva - volta automatica (1 em 1 min)
[Timer]
OnCalendar=*:*:30
AccuracySec=1s
[Install]
WantedBy=timers.target
T
grep -q '^VOLTA_AUTO=' $CONF && sed -i 's/^VOLTA_AUTO=.*/VOLTA_AUTO=1/' $CONF || echo 'VOLTA_AUTO=1' >> $CONF
systemctl daemon-reload
systemctl enable --now pai-reserva-volta-auto.timer >/dev/null 2>&1
echo "instalado. vigia.conf: $(grep -E '^(AUTOMATICO|VOLTA_AUTO)=' $CONF | tr '\n' ' ')"
systemctl list-timers pai-reserva-volta-auto.timer --no-pager | head -n 2
bash $O/volta_automatica.sh testar
