#!/bin/bash
# 22/12/2026: instala /opt/pai-reserva/volta_segura.sh (a volta PC -> HostGator em um comando, com o PC congelado)
# e faz a emergencia descongelar o PC ao ligar a reserva. Nao troca nada agora.
# Uso: wsl -d Ubuntu -u root bash /mnt/c/PAI-Reserva/instalar_volta_segura.sh
set -u
O=/opt/pai-reserva
cat > $O/volta_segura.sh <<'VOLTA'
#!/bin/bash
# VOLTA SEGURA PC 1 -> HostGator (22/12/2026). Uso: volta_segura.sh [verificar] [--confirmar] [--forcar]
#   verificar   : so confere as condicoes e roda o planejar (nao congela, nao grava, nao troca)
#   --confirmar : nao pergunta SIM (para a aprovacao pelo celular, no futuro)
#   --forcar    : nao exige a HostGator estavel ha 10 min (decisao sua)
# Passos: condicoes -> ensaio -> CONGELA o PC -> aplicar -> troca o endereco -> confere sobras -> desmonta a reserva.
# Se algo falhar ANTES da troca do endereco: descongela e o app segue no PC, como estava.
# Depois da troca o PC fica congelado (quem ainda chegar nele recebe "atualizando" e tenta de novo, ja na HostGator);
# a proxima emergencia descongela.
. /opt/pai-reserva/comum.sh
FLAG=/run/pai-reserva-congelado
VERIF=0; CONF=0; FORCA=0
for a in "$@"; do case "$a" in verificar) VERIF=1;; --confirmar) CONF=1;; --forcar) FORCA=1;; esac; done
exec 9>/run/pai-reserva-troca.lock; flock -n 9 || { echo "outra troca em andamento"; exit 1; }
falha() { echo "PAROU: $1"; log "VOLTA SEGURA PAROU: $1"; exit 1; }
soma_plano() { awk 'NF==7 && $2 ~ /^[0-9]+$/ {s += $2 + $3 + $4} END {print s+0}'; }
echo "=== 1) condicoes"
grep -q reserva /var/lib/pai-reserva/modo_dns.json 2>/dev/null || falha "o Cloudflare nao esta em modo reserva: nao ha volta a fazer."
H=$(termometro); echo "   HostGator agora: $H"
[ "$H" = saudavel ] || falha "a HostGator nao esta saudavel agora ($H)."
V=$(cat $L/vigia_estado/voltou 2>/dev/null || echo 0); echo "   HostGator respondendo ha $V checagens do vigia (40 = 10 min)"
[ $V -ge 40 ] || [ $FORCA = 1 ] || falha "a HostGator ainda nao esta estavel ha 10 min (use --forcar se decidir voltar mesmo assim)."
mysql --defaults-file=/etc/pai-reserva/hg_mysql.cnf -N -e 'SELECT 1' >/dev/null 2>&1 || falha "sem conexao com o banco da HostGator."
echo "   banco da HostGator: ok"
echo "=== 2) planejar (so le)"
P=$(php $O/volta_auto.php planejar 2>&1); echo "$P" | sed 's/^/   /'
echo "$P" | grep -q 'PLANEJAR: OK' || falha "o planejar nao terminou OK."
[ $VERIF = 1 ] && { echo "VERIFICAR: tudo pronto para a volta ($(echo "$P" | soma_plano) linhas a levar). Nada foi alterado."; exit 0; }
if [ $CONF = 0 ]; then
  read -r -p "Fazer a volta para a HostGator agora (o PC fica congelado por cerca de 1 min)? Digite SIM: " R < /dev/tty
  [ "$R" = SIM ] || { echo "Cancelado."; exit 1; }
fi
log "VOLTA SEGURA: iniciando"
echo "=== 3) ensaio (grava, confere e desfaz)"
EN=$(php $O/volta_auto.php ensaio 2>&1); echo "$EN" | tail -n 3 | sed 's/^/   /'
echo "$EN" | grep -q 'ENSAIO: OK' || falha "o ensaio falhou: nada foi alterado, o app segue no PC."
TROCADO=0
trap '[ $TROCADO = 0 ] && rm -f $FLAG' EXIT
echo "=== 4) congelando o PC (gravacoes recebem 'atualizando')"
touch $FLAG; sleep 5
echo "=== 5) aplicar"
AP=$(php $O/volta_auto.php aplicar --confirmar 2>&1); echo "$AP" | tail -n 3 | sed 's/^/   /'
echo "$AP" | grep -q 'APLICAR: OK' || falha "o aplicar falhou e desfez tudo: o PC foi descongelado e o app segue nele."
echo "=== 6) trocando o endereco para a HostGator"
TR=$(php $O/troca.php hostgator 2>&1); echo "$TR" | sed 's/^/   /'
echo "$TR" | grep -q 'VOLTOU PARA A HOSTGATOR' || falha "a troca do endereco falhou: os dados ja estao na HostGator, mas o app segue no PC (descongelado). Rode a volta de novo."
TROCADO=1
echo "=== 7) conferindo sobras (tem que dar zero)"
P2=$(php $O/volta_auto.php planejar 2>&1); S=$(echo "$P2" | soma_plano); echo "   linhas a levar: $S"
if [ "$S" != 0 ]; then
  echo "   aplicando a sobra..."; A2=$(php $O/volta_auto.php aplicar --confirmar 2>&1); echo "$A2" | tail -n 2 | sed 's/^/   /'
  echo "$A2" | grep -q 'APLICAR: OK' || avisar "VOLTA: a sobra de $S linhas nao foi aplicada. Conferir com o planejar." urgent
fi
echo "=== 8) desmontando a reserva"
php $O/diario.php desligar
rm -f /etc/pai-reserva/ATIVO /home2/pla48587/pai-logs/PAUSAR_ROTINAS
rm -f $L/vigia_estado/voltou
systemctl enable --now pai-reserva-sync.timer pai-reserva-arquivos.timer >/dev/null 2>&1
systemctl start pai-reserva-sync.service >/dev/null 2>&1 &
echo "   diario: $(php $O/diario.php status | head -n 1 | sed 's/^ *//')"
echo "   marca ativo/quarentena: $(ls /etc/pai-reserva/ATIVO /home2/pla48587/pai-logs/PAUSAR_ROTINAS 2>/dev/null | wc -l) (tem que ser 0)"
log "VOLTA SEGURA: concluida"
avisar "VOLTA CONCLUIDA: o app voltou para a HostGator. Dados do PC levados e conferidos; copias religadas." high
echo "VOLTA SEGURA: OK. O PC fica congelado ate a proxima emergencia (quem ainda chegar nele recebe 'atualizando')."
VOLTA
chmod 700 $O/volta_segura.sh
bash -n $O/volta_segura.sh || { echo "ERRO de sintaxe no volta_segura.sh"; exit 1; }
# a emergencia descongela o PC ao ligar a reserva
E=$O/emergencia.sh
if grep -q pai-reserva-congelado $E; then echo "emergencia.sh: ja descongela (nada a fazer)"; else
  cp -p $E $E.antes_congelar
  A='touch /etc/pai-reserva/ATIVO /home2/pla48587/pai-logs/PAUSAR_ROTINAS'
  [ "$(grep -c -F "$A" $E)" = 1 ] || { echo "ERRO: emergencia.sh nao esta como esperado; nada alterado nela."; exit 1; }
  sed -i "\\#^$A\$#a rm -f /run/pai-reserva-congelado" $E
  bash -n $E || { cp -p $E.antes_congelar $E; echo "ERRO: emergencia.sh voltou ao original."; exit 1; }
  echo "emergencia.sh: agora descongela o PC ao ligar a reserva (backup: $E.antes_congelar)"
  grep -n -A1 -F "$A" $E
fi
echo "--- instalado. Teste sem mexer em nada:"
bash $O/volta_segura.sh verificar
