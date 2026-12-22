#!/bin/bash
# 22/12/2026: vigia a prova de reinicio do Linux (gatilho de relogio a cada 15 s).
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/consertar_vigia.sh
set -u
D=/etc/systemd/system
B=/var/backups/pai-reserva
mkdir -p $B
# arquivo principal volta a ser o original (antes da tentativa com OnActiveSec)
[ -f $B/vigia.timer.antes_onactive ] && cp -p $B/vigia.timer.antes_onactive $D/pai-reserva-vigia.timer
rm -f /pai-reserva-vigia.timer   # sobra do comando anterior que caiu na raiz
mkdir -p $D/pai-reserva-vigia.timer.d
[ -f $B/intervalo.conf.antes_relogio ] || cp -p $D/pai-reserva-vigia.timer.d/intervalo.conf $B/intervalo.conf.antes_relogio
cat > $D/pai-reserva-vigia.timer.d/intervalo.conf <<'CONF'
[Timer]
OnBootSec=
OnActiveSec=
OnUnitActiveSec=
OnCalendar=*:*:00/15
AccuracySec=1s
CONF
echo "--- configuracao final:"
cat $D/pai-reserva-vigia.timer
cat $D/pai-reserva-vigia.timer.d/intervalo.conf
systemctl daemon-reload
systemctl restart pai-reserva-vigia.timer
echo "--- esperando o vigia rodar (40 s)..."
sleep 40
systemctl list-timers pai-reserva-vigia.timer --no-pager | head -2
echo "estado do vigia atualizado as: $(date -r /var/lib/pai-reserva/vigia_estado/falhas +%T)  | agora: $(date +%T)"
echo "falhas contadas agora: $(cat /var/lib/pai-reserva/vigia_estado/falhas)"
